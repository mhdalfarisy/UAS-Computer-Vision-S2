// Aturan kepatuhan APD. Sama dengan bagian 13 di notebook: satu saja kelas pelanggaran
// di atas ambang confidence membuat gambar berstatus TIDAK PATUH.

export const LOW_CONF = 0.5                 // di bawah ini ditandai perlu dicek manual
const MIN_IOA = 0.5                         // porsi kotak APD yang harus berada di dalam kotak pekerja

export const ITEMS = [
  { key: 'helmet', bad: 'no_helmet', label: 'Helm', name: 'helm',
    why: 'helm melindungi kepala dari benda jatuh dan benturan.' },
  { key: 'goggles', bad: 'no_goggle', label: 'Kacamata', name: 'kacamata pelindung',
    why: 'kacamata pelindung menahan debu, serpihan, dan percikan yang dapat melukai mata.' },
  { key: 'vest', bad: 'no_vest', label: 'Rompi', name: 'rompi reflektif',
    why: 'rompi reflektif membuat pekerja terlihat jelas oleh operator alat berat dan kendaraan.' },
  { key: 'gloves', bad: 'no_gloves', label: 'Sarung tangan', name: 'sarung tangan',
    why: 'sarung tangan mencegah luka gores, lecet, dan kontak langsung dengan bahan kimia.' },
  { key: 'boots', bad: 'no_boots', label: 'Sepatu', name: 'sepatu safety',
    why: 'sepatu safety melindungi kaki dari paku, benda tajam, dan tertimpa material.' },
]

export const KINDS = {
  pelanggaran: { label: 'Pelanggaran', color: '#c5221f' },
  apd: { label: 'APD dipakai', color: '#188038' },
  pekerja: { label: 'Pekerja', color: '#1a73e8' },
  lain: { label: 'Lainnya', color: '#6b7280' },
}
const RANK = Object.keys(KINDS)

const BY_CLASS = { Person: { kind: 'pekerja' }, forklift: { kind: 'lain' } }
for (const item of ITEMS) {
  BY_CLASS[item.key] = { kind: 'apd', item }
  BY_CLASS[item.bad] = { kind: 'pelanggaran', item }
}
export const STATUS_CLASS = { 'TIDAK PATUH': 'is-bad', PATUH: 'is-ok' }
export const classInfo = (kelas) => BY_CLASS[kelas] ?? { kind: 'lain' }

/** Urutkan nama kelas: pelanggaran, APD, pekerja, lalu lainnya. */
export const byKind = (a, b) =>
  RANK.indexOf(classInfo(a).kind) - RANK.indexOf(classInfo(b).kind) || (a < b ? -1 : a > b ? 1 : 0)

const overlap = (a, b) =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))
const area = (b) => Math.max(1e-6, (b[2] - b[0]) * (b[3] - b[1]))

export function iou(a, b) {
  const inter = overlap(a, b)
  return inter / (area(a) + area(b) - inter)
}

export function countBy(list, key) {
  const counts = new Map()
  for (const x of list) counts.set(key(x), (counts.get(key(x)) ?? 0) + 1)
  return counts
}

/** Ubah deteksi mentah menjadi status kepatuhan dan kelengkapan APD per pekerja. */
export function analyse({ model, ms, detections }, conf) {
  const dets = detections
    .filter((d) => d.conf >= conf)
    .sort((a, b) => b.conf - a.conf)
    .map((d, i) => ({ ...d, id: i + 1, ...classInfo(d.kelas), worker: null }))

  // Pekerja dinomori dari kiri ke kanan.
  const workers = dets
    .filter((d) => d.kind === 'pekerja')
    .sort((a, b) => a.box[0] - b.box[0])
    .map((d, i) => { d.worker = i + 1; return { no: i + 1, box: d.box, items: {} } })

  let orphans = 0
  for (const d of dets) {
    if (!d.item) continue
    let owner = null
    let best = 0
    for (const w of workers) {
      const share = overlap(d.box, w.box) / area(d.box)
      if (share > best) { owner = w; best = share }
    }
    if (best < MIN_IOA) { orphans++; continue }
    d.worker = owner.no
    // Deteksi urut dari yang paling yakin, jadi yang pertama menentukan hasil.
    // `mixed` menandai APD yang terdeteksi dipakai sekaligus tidak dipakai.
    const ok = d.kind === 'apd'
    const seen = owner.items[d.item.key]
    if (!seen) owner.items[d.item.key] = { ok, mixed: false }
    else if (seen.ok !== ok) seen.mixed = true
  }

  const count = (kind) => dets.filter((d) => d.kind === kind).length
  const violations = count('pelanggaran')
  return {
    model, ms, conf, dets, workers, orphans, violations,
    worn: count('apd'), others: count('lain'),
    status: violations ? 'TIDAK PATUH' : dets.length ? 'PATUH' : 'TIDAK ADA OBJEK',
  }
}

/** Langkah threshold 0.05 dari ambang aktif sampai 0.95. */
export function thresholds(conf) {
  const steps = []
  for (let i = Math.ceil(Math.round(conf * 2000) / 100); i <= 19; i++) steps.push(i / 20)
  return steps
}
