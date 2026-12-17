// Penjelasan otomatis untuk satu hasil deteksi.

import { ITEMS, LOW_CONF, countBy } from './rules.js'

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
