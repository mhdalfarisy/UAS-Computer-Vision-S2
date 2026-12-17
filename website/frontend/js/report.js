// Penjelasan otomatis untuk satu hasil deteksi dan kesimpulan perbandingan antar model.

import { ITEMS, LOW_CONF, countBy, iou } from './rules.js'

const BOBOT = { kepercayaan: 0.5, cakupan: 0.3, kecepatan: 0.2 }
const AMBANG_TINGGI = 0.75

const round3 = (v) => Math.round(v * 1000) / 1000
const pct = (n, total) => (total ? Math.round((100 * n) / total) : 100)
const mostCommon = (counts) => [...counts].sort((a, b) => b[1] - a[1])
const item = (key) => ITEMS.find((i) => i.key === key)

export function explain(a) {
  const { dets, workers, conf, model } = a
  const out = { ringkasan: '', pekerja: [], alasan: [], catatan: [] }
  if (!dets.length) {
    out.ringkasan = `Model ${model} tidak mendeteksi objek apa pun dengan confidence ≥ ${conf.toFixed(2)}. ` +
      'Coba turunkan ambang confidence atau gunakan foto yang lebih terang dan tidak terlalu jauh.'
    return out
  }

  const missing = mostCommon(countBy(dets.filter((d) => d.kind === 'pelanggaran'), (d) => d.item.key))
  out.ringkasan = `Gambar dinilai ${a.status}. Model ${model} menemukan ${dets.length} objek: ${workers.length} pekerja, ` +
    `${a.worn} APD yang dipakai, ${a.others ? a.others + ' objek lain, ' : ''}dan ${a.violations} indikasi pelanggaran. ` +
    (missing.length
      ? `Pelanggaran yang ditemukan: ${missing.map(([k, n]) => `tanpa ${item(k).name} (${n}x)`).join(', ')}.`
      : 'Tidak ada pelanggaran APD yang terdeteksi.')

  for (const w of workers) {
    const names = (ok) => ITEMS.filter((i) => w.items[i.key]?.ok === ok).map((i) => i.name)
    const [on, off] = [names(true), names(false)]
    if (!on.length && !off.length) {
      out.pekerja.push(`Pekerja ${w.no}: belum ada APD atau pelanggaran yang terdeteksi di area tubuhnya ` +
        '(bisa karena tertutup, terlalu kecil, atau di bawah ambang confidence).')
      continue
    }
    const parts = []
    if (on.length) parts.push('memakai ' + on.join(', '))
    if (off.length) parts.push('TIDAK memakai ' + off.join(', '))
    out.pekerja.push(`Pekerja ${w.no}: ${parts.join('; ')} (${off.length ? 'TIDAK PATUH' : 'PATUH'}).`)
  }

  out.alasan = missing.map(([k, n]) => `Tanpa ${item(k).name} (${n}x): ${item(k).why}`)

  for (const w of workers) {
    const mixed = ITEMS.filter((i) => w.items[i.key]?.mixed).map((i) => i.name)
    if (mixed.length) out.catatan.push(`Pekerja ${w.no}: ${mixed.join(', ')} terdeteksi dipakai sekaligus tidak dipakai, perlu dicek manual.`)
  }
  const low = dets.filter((d) => d.conf < LOW_CONF)
  if (low.length) {
    const names = [...new Set(low.map((d) => d.kelas))].sort().join(', ')
    out.catatan.push(`${low.length} deteksi memiliki confidence di bawah ${LOW_CONF.toFixed(2)} (${names}), sebaiknya dicek manual.`)
  }
  if (a.orphans && workers.length) {
    out.catatan.push(`${a.orphans} objek APD/pelanggaran tidak berada di dalam kotak pekerja mana pun, ` +
      'sehingga tidak dimasukkan ke ringkasan per pekerja (tetap dihitung untuk status).')
  }
  if (!workers.length && (a.worn || a.violations)) {
    out.catatan.push('Tidak ada kotak "Person" yang terdeteksi, jadi ringkasan per pekerja tidak dapat dibuat.')
  }
  out.catatan.push('Penjelasan ini dibuat otomatis dari hasil deteksi model, bukan pengganti pemeriksaan K3 oleh petugas.')
  return out
}

// Pasangan kotak dengan kelas sama dan IoU minimal 0.5. Setiap kotak hanya dipakai sekali.
function agreement(a, b) {
  const used = new Set()
  for (const d of a.dets) {
    let best = null
    let bestIou = 0
    for (const e of b.dets) {
      if (used.has(e) || e.kelas !== d.kelas) continue
      const v = iou(d.box, e.box)
      if (v > bestIou) { best = e; bestIou = v }
    }
    if (bestIou >= 0.5) used.add(best)
  }
  return { a: a.model, b: b.model, match: used.size, total: Math.max(a.dets.length, b.dets.length) }
}

export function compare(list) {
  const sure = list.map((a) => a.dets.filter((d) => d.conf >= LOW_CONF).length)
  const maxSure = Math.max(...sure)
  const fastest = Math.min(...list.map((a) => a.ms))
  const rows = list.map((a, i) => {
    const m = {
      model: a.model, status: a.status, objek: a.dets.length, yakin: sure[i], pekerja: a.workers.length, pelanggaran: a.violations,
      kepercayaan: a.dets.length ? round3(a.dets.reduce((s, d) => s + d.conf, 0) / a.dets.length) : 0,
      latensi: Math.round(a.ms), fps: Math.round(10000 / a.ms) / 10,
      cakupan: maxSure ? round3(sure[i] / maxSure) : 0, kecepatan: round3(fastest / a.ms),
    }
    m.skor = round3(Object.entries(BOBOT).reduce((s, [k, w]) => s + w * m[k], 0))
    return m
  })
  const ranked = [...rows].sort((a, b) => b.skor - a.skor)
  const pairs = list.flatMap((a, i) => list.slice(i + 1).map((b) => agreement(a, b)))
  return { rows, best: ranked[0], pairs: pairs.map((p) => ({ ...p, pct: pct(p.match, p.total) })), kesimpulan: conclude(list, rows, ranked, pairs) }
}

function conclude(list, rows, ranked, pairs) {
  const [best, next] = ranked
  if (rows.every((m) => !m.objek)) {
    return [`Tidak ada model yang mendeteksi objek pada confidence ≥ ${list[0].conf.toFixed(2)}, jadi ${best.model} unggul hanya karena paling cepat. ` +
      'Coba turunkan threshold atau pakai foto lain.']
  }
  const out = []
  const f2 = (v) => v.toFixed(2)

  const why = []
  if (best.kepercayaan > next.kepercayaan) why.push(`confidence rata-rata lebih tinggi (${f2(best.kepercayaan)} vs ${f2(next.kepercayaan)})`)
  if (best.yakin > next.yakin) why.push(`lebih banyak objek terdeteksi dengan yakin (${best.yakin} vs ${next.yakin})`)
  if (best.latensi < next.latensi) why.push(`lebih cepat (${best.latensi} ms vs ${next.latensi} ms)`)
  out.push(`${best.model} terbaik untuk gambar ini dengan skor ${f2(best.skor)} vs ${f2(next.skor)} (${next.model})` +
    (why.length ? `: ${why.join(', ')}.` : '.') +
    (best.skor - next.skor < 0.03 ? ` Selisihnya tipis, jadi pada gambar ini ${best.model} dan ${next.model} praktis setara.` : ''))
  out.push(`Urutan skor: ${ranked.map((m) => `${m.model} (${f2(m.skor)})`).join(' > ')}.`)

  const plus = []
  if (next.kepercayaan > best.kepercayaan) plus.push(`confidence rata-rata lebih tinggi (${f2(next.kepercayaan)})`)
  if (next.yakin > best.yakin) plus.push(`lebih banyak objek yakin (${next.yakin})`)
  if (next.latensi < best.latensi) plus.push(`${(best.latensi / next.latensi).toFixed(1)}x lebih cepat (${next.latensi} ms)`)
  if (plus.length) out.push(`Kelebihan ${next.model}: ${plus.join(', ')}.`)

  const differ = pairs.filter((p) => pct(p.match, p.total) < 50).map((p) => `${p.a} vs ${p.b}`)
  out.push('Kesepakatan antar model (kelas sama dan IoU ≥ 0.5): ' +
    pairs.map((p) => `${p.a} vs ${p.b} ${p.match} dari ${p.total} objek (${pct(p.match, p.total)}%)`).join('; ') + '.' +
    (differ.length ? ` Perbedaan besar pada ${differ.join(', ')}, sebaiknya bandingkan gambar hasilnya.` : ''))

  if (list[0].conf < AMBANG_TINGGI) {
    const keep = list.map((a) => {
      const n = a.dets.filter((d) => d.conf >= AMBANG_TINGGI).length
      return { model: a.model, n, all: a.dets.length, pct: a.dets.length ? pct(n, a.dets.length) : 0 }
    })
    const stable = keep.reduce((x, y) => (y.pct > x.pct ? y : x))
    out.push(`Saat threshold dinaikkan ke ${f2(AMBANG_TINGGI)}: ` +
      keep.map((k) => `${k.model} mempertahankan ${k.n} dari ${k.all} objek (${k.pct}%)`).join(', ') + '. ' +
      (new Set(keep.map((k) => k.pct)).size > 1
        ? `${stable.model} lebih stabil karena deteksinya rata-rata lebih yakin.` : 'Semua model sama stabil.'))
  }

  out.push(new Set(rows.map((m) => m.status)).size === 1
    ? `Semua model memberi status kepatuhan yang sama: ${rows[0].status}.`
    : `Status kepatuhan berbeda (${rows.map((m) => `${m.model}: ${m.status}`).join(', ')}), perlu dicek manual.`)

  const fast = rows.reduce((x, y) => (y.latensi < x.latensi ? y : x))
  out.push(fast === best
    ? `${best.model} unggul untuk kebutuhan real-time (CCTV/video) maupun analisis foto pada gambar ini.`
    : `Untuk real-time (CCTV/video) ${fast.model} lebih cocok karena latensinya terendah; untuk analisis foto satu per satu, ${best.model} memberi hasil terbaik pada gambar ini.`)
  out.push('Skor = 0.5 × confidence rata-rata + 0.3 × cakupan objek yakin + 0.2 × kecepatan (relatif antar model), dihitung dari satu gambar tanpa label. ' +
    'Akurasi sebenarnya tetap mengacu ke mAP test set di tab Hasil Uji.')
  return out
}
