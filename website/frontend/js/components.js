// Komponen dengan susunan seperti Gradio: blok berbingkai dengan label di pojok kiri atas dan tombol di kanan atas.

import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from '../vendor/vue.js'
import { explain } from './report.js'
import { ITEMS, KINDS, STATUS_CLASS, byKind, classInfo, countBy, thresholds } from './rules.js'

const ICONS = {
  image: 'M4 4h16v16H4zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M4 17l5-5 4 4 3-3 4 4',
  chart: 'M4 4v16h16M8 16l8-9M8 8h.01M12 15h.01M16 12h.01M18 17h.01',
  table: 'M4 5h16v14H4zM4 10h16M10 5v14',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  download: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  close: 'M6 6l12 12M18 6 6 18',
  upload: 'M12 16V4M7 8l5-5 5 5M4 15v5h16v-5',
  camera: 'M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6M12 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14M8 21h8',
  paste: 'M9 4H6v17h12V4h-3M9 3h6v4H9z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  check: 'M5 13l4 4L19 7',
  play: 'M7 5l11 7-11 7z',
  pause: 'M8 5v14M16 5v14',
  reset: 'M4 12a8 8 0 1 0 3-6.2M4 4v4h4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
}
export const Icon = {
  props: { name: String },
  setup: () => ({ ICONS }),
  template: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="ICONS[name]"/></svg>',
}

export const ToolButton = {
  components: { Icon },
  props: { icon: String, label: String },
  template: '<button type="button" class="tool" :title="label" :aria-label="label"><icon :name="icon"/></button>',
}

export const Block = {
  components: { Icon, ToolButton },
  props: { label: String, icon: { type: String, default: 'image' }, empty: Boolean, busy: Boolean, plain: Boolean, full: { type: Boolean, default: true } },
  setup() {
    const el = ref(null)
    const toggle = () => (document.fullscreenElement ? document.exitFullscreen() : el.value.requestFullscreen())
    return { el, toggle }
  },
  template: `
    <section ref="el" class="block" :class="{ 'block--empty': empty || busy, 'block--plain': plain }" :aria-label="label">
      <header class="block__label"><icon :name="icon"/><span :title="label">{{ label }}</span></header>
      <div v-if="!empty && !busy && (full || $slots.tools)" class="block__tools">
        <slot name="tools"/><tool-button v-if="full" icon="full" label="Layar penuh" @click="toggle"/>
      </div>
      <busy-timer v-if="busy"/>
      <icon v-else-if="empty" :name="icon"/>
      <div v-else class="block__body"><slot/></div>
    </section>`,
}

// Penghitung waktu saat model bekerja, seperti di Gradio.
const BusyTimer = {
  setup() {
    const start = performance.now()
    const seconds = ref('0.0')
    const timer = setInterval(() => { seconds.value = ((performance.now() - start) / 1000).toFixed(1) }, 100)
    onBeforeUnmount(() => clearInterval(timer))
    return { seconds }
  },
  template: '<p class="busy"><i></i>Memproses {{ seconds }} detik</p>',
}
Block.components.BusyTimer = BusyTimer

/** Gambar kotak dan label ke canvas. Pekerja lebih dulu supaya kotak APD ada di atasnya. */
export function drawBoxes(ctx, dets, { width, height }) {
  const size = Math.max(12, Math.round(Math.min(width, height) / 40))
  ctx.lineWidth = Math.max(2, Math.round(Math.min(width, height) / 250))
  ctx.font = `600 ${size}px "Source Sans Pro", sans-serif`
  ctx.textBaseline = 'middle'
  const worker = (d) => d.kind === 'pekerja'
  const order = [...dets].sort((a, b) => worker(b) - worker(a))
  for (const { kind, box: [x1, y1, x2, y2] } of order) {
    ctx.strokeStyle = KINDS[kind].color
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1)
  }
  // Label digambar terakhir supaya tidak tertimpa garis kotak lain.
  for (const d of order) {
    const [x1, y1, , y2] = d.box
    const text = worker(d) ? `Pekerja ${d.worker}` : `${d.kelas} ${d.conf.toFixed(2)}`
    const w = ctx.measureText(text).width + 8
    const h = size + 5
    const x = Math.min(Math.max(0, x1), Math.max(0, width - w))
    const y = worker(d) ? (y2 + h <= height ? y2 : y2 - h) : y1 - h >= 0 ? y1 - h : y1
    ctx.fillStyle = KINDS[d.kind].color
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = '#fff'
    ctx.fillText(text, x + 4, y + h / 2 + 1)
  }
}

const Painted = {
  props: { photo: Object, dets: Array, alt: String },
  setup(props) {
    const el = ref(null)
    async function paint() {
      await document.fonts.load('600 16px "Source Sans Pro"')
      if (!el.value) return
      const src = props.photo.canvas
      if (el.value.width !== src.width || el.value.height !== src.height) Object.assign(el.value, { width: src.width, height: src.height })
      const ctx = el.value.getContext('2d')
      ctx.drawImage(src, 0, 0)
      drawBoxes(ctx, props.dets, src)
    }
    onMounted(paint)
    watch(() => [props.photo, props.dets], paint)
    return { el }
  },
  template: '<canvas ref="el" role="img" :aria-label="alt"></canvas>',
}

export const ResultImage = {
  components: { Block, Painted, ToolButton },
  props: { photo: Object, analysis: Object, busy: Boolean, label: String },
  setup(props) {
    function save() {
      const out = document.createElement('canvas')
      Object.assign(out, { width: props.photo.canvas.width, height: props.photo.canvas.height })
      const ctx = out.getContext('2d')
      ctx.drawImage(props.photo.canvas, 0, 0)
      drawBoxes(ctx, props.analysis.dets, out)
      const link = document.createElement('a')
      link.download = `deteksi-apd-${props.analysis.model.toLowerCase().replaceAll(' ', '-')}.png`
      link.href = out.toDataURL('image/png')
      link.click()
    }
    return { save }
  },
  template: `
    <block :label="label" :empty="!analysis" :busy="busy">
      <template #tools><tool-button icon="download" label="Unduh gambar" @click="save"/></template>
      <painted :photo="photo" :dets="analysis.dets" :alt="analysis.dets.length + ' objek terdeteksi, status ' + analysis.status"/>
    </block>`,
}

/** Kotak muncul satu per satu (pekerja dulu, lalu urut confidence) dan jumlah per kelas ikut bertambah. */
export const StepAnimation = {
  components: { Block, Painted, ToolButton },
  props: { photo: Object, analysis: Object, busy: Boolean, label: String },
  setup(props) {
    const MAX_STEPS = 15
    const shown = ref(0)
    const playing = ref(!matchMedia('(prefers-reduced-motion: reduce)').matches)
    let timer = null
    const order = computed(() => {
      const dets = props.analysis?.dets ?? []
      return [...dets.filter((d) => d.kind === 'pekerja'), ...dets.filter((d) => d.kind !== 'pekerja')]
    })
    const step = computed(() => Math.max(1, Math.ceil(order.value.length / MAX_STEPS)))
    const visible = computed(() => order.value.slice(0, shown.value))
    const rows = computed(() => {
      const total = countBy(order.value, (d) => d.kelas)
      const now = countBy(visible.value, (d) => d.kelas)
      const max = Math.max(1, ...total.values())
      return [...total.keys()].sort(byKind).map((kelas) => ({ kelas, n: now.get(kelas) ?? 0, max, color: KINDS[classInfo(kelas).kind].color }))
    })
    function schedule() {
      clearTimeout(timer)
      if (!playing.value || !order.value.length) return
      const done = shown.value >= order.value.length
      timer = setTimeout(() => {
        shown.value = done ? 0 : Math.min(order.value.length, shown.value + step.value)
        schedule()
      }, done ? 3000 : shown.value ? 400 : 800)
    }
    const toggle = () => { playing.value = !playing.value; schedule() }
    watch(order, (list) => { shown.value = playing.value ? 0 : list.length; schedule() }, { immediate: true })
    onActivated(schedule)
    onDeactivated(() => clearTimeout(timer))
    onBeforeUnmount(() => clearTimeout(timer))
    return { shown, order, visible, rows, playing, toggle }
  },
  template: `
    <block :label="label" :empty="!analysis" :busy="busy">
      <template #tools><tool-button :icon="playing ? 'pause' : 'play'" :label="playing ? 'Jeda animasi' : 'Putar animasi'" @click="toggle"/></template>
      <div class="steps">
        <painted :photo="photo" :dets="visible" alt="Tahapan deteksi"/>
        <div class="steps__panel">
          <p>Jumlah deteksi ({{ shown }}/{{ order.length }})</p>
          <p v-if="!rows.length" class="empty-text">Tidak ada objek terdeteksi</p>
          <div v-for="r in rows" :key="r.kelas" class="steps__row"><span>{{ r.kelas }}</span><i><b :style="{ width: r.n / r.max * 100 + '%', background: r.color }"></b></i><em>{{ r.n }}</em></div>
        </div>
      </div>
    </block>`,
}

/** Foto dengan kotak yang bisa ditunjuk, diperbesar, dan disaring dengan slider threshold sendiri. */
export const InteractivePlot = {
  components: { Block, ToolButton },
  props: { photo: Object, analysis: Object, busy: Boolean, label: String },
  setup(props) {
    const steps = computed(() => thresholds(props.analysis?.conf ?? 0.25))
    const index = ref(0)
    const zoom = ref(1)
    const pan = ref([0, 0])
    const tip = ref(null)
    const view = ref(null)
    let drag = null
    watch(() => props.analysis, () => { index.value = Math.min(index.value, steps.value.length - 1); tip.value = null })
    watch(() => [props.photo, props.analysis?.conf], () => { index.value = 0; setZoom(1) })

    const limit = computed(() => steps.value[index.value])
    const boxes = computed(() => {
      const { width, height } = props.photo.canvas
      return props.analysis.dets
        .filter((d) => d.conf >= limit.value)
        .sort((a, b) => size(b.box) - size(a.box))       // kotak kecil di atas supaya tetap bisa ditunjuk
        .map((d) => ({ d, style: {
          left: `${(100 * d.box[0]) / width}%`, top: `${(100 * d.box[1]) / height}%`,
          width: `${(100 * (d.box[2] - d.box[0])) / width}%`, height: `${(100 * (d.box[3] - d.box[1])) / height}%`,
          '--c': KINDS[d.kind].color,
        } }))
    })
    const size = (b) => (b[2] - b[0]) * (b[3] - b[1])
    const bad = computed(() => boxes.value.filter((b) => b.d.kind === 'pelanggaran').length)

    const clampPan = ([x, y]) => {
      const { clientWidth: w, clientHeight: h } = view.value ?? { clientWidth: 0, clientHeight: 0 }
      return [Math.min(0, Math.max(w * (1 - zoom.value), x)), Math.min(0, Math.max(h * (1 - zoom.value), y))]
    }
    function setZoom(next, cx, cy) {
      next = Math.min(6, Math.max(1, next))
      const w = view.value?.clientWidth ?? 0
      const h = view.value?.clientHeight ?? 0
      cx ??= w / 2
      cy ??= h / 2
      const k = next / zoom.value
      const [x, y] = pan.value
      zoom.value = next
      pan.value = clampPan([cx - (cx - x) * k, cy - (cy - y) * k])
    }
    const local = (e) => { const r = view.value.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
    const onDouble = (e) => (zoom.value > 1 ? setZoom(1) : setZoom(2.5, ...local(e)))
    function onDown(e) {
      if (zoom.value === 1) return
      drag = [e.clientX - pan.value[0], e.clientY - pan.value[1]]
      view.value.setPointerCapture(e.pointerId)
    }
    function onMove(e) {
      if (drag) pan.value = clampPan([e.clientX - drag[0], e.clientY - drag[1]])
      if (tip.value) tip.value = { ...tip.value, at: local(e) }
    }
    const onUp = () => { drag = null }
    const enter = (d, e) => { tip.value = { d, at: local(e) } }
    return { steps, index, limit, boxes, bad, zoom, pan, tip, view, setZoom, onDouble, onDown, onMove, onUp, enter }
  },
  template: `
    <block :label="label" icon="chart" :empty="!analysis" :busy="busy">
      <template #tools>
        <tool-button icon="plus" label="Perbesar" @click="setZoom(zoom * 1.6)"/>
        <tool-button icon="minus" label="Perkecil" @click="setZoom(zoom / 1.6)"/>
        <tool-button icon="reset" label="Ukuran semula" @click="setZoom(1)"/>
      </template>
      <div class="iplot">
        <p class="iplot__title">{{ boxes.length }} objek, {{ bad }} pelanggaran pada confidence ≥ {{ limit.toFixed(2) }}</p>
        <div class="iplot__wrap">
          <div ref="view" class="iplot__view" :class="{ 'is-zoomed': zoom > 1 }" :style="{ aspectRatio: photo.canvas.width + '/' + photo.canvas.height, '--ratio': photo.canvas.width / photo.canvas.height }"
               @dblclick="onDouble" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp">
            <div class="iplot__layer" :style="{ transform: 'translate(' + pan[0] + 'px,' + pan[1] + 'px) scale(' + zoom + ')', '--z': zoom }">
              <img :src="photo.url" alt="" draggable="false">
              <div v-for="b in boxes" :key="b.d.id" class="ibox" :style="b.style" @pointerenter="enter(b.d, $event)" @pointerleave="tip = null"></div>
            </div>
          </div>
          <div v-if="tip" class="tip" :style="{ left: Math.min(tip.at[0] + 14, (view?.clientWidth ?? 999) - 150) + (view?.offsetLeft ?? 0) + 'px', top: tip.at[1] + 14 + 'px' }">
            <b>{{ tip.d.kind === 'pekerja' ? 'Pekerja ' + tip.d.worker : tip.d.kelas }}</b><br>kelas: {{ tip.d.kelas }}<br>confidence: {{ tip.d.conf.toFixed(2) }}<br>pekerja: {{ tip.d.worker ?? '-' }}
          </div>
        </div>
        <p class="iplot__hint">Geser slider, tunjuk kotak, atau klik dua kali untuk memperbesar</p>
        <label class="iplot__slider"><span>Confidence ≥ {{ limit.toFixed(2) }}</span>
          <input type="range" min="0" :max="steps.length - 1" step="1" v-model.number="index" :style="{ '--fill': (steps.length > 1 ? index / (steps.length - 1) : 0) * 100 + '%' }">
          <span class="iplot__ticks" aria-hidden="true"><i v-for="(t, i) in steps" :key="t">{{ i % 2 ? '' : t.toFixed(2) }}</i></span>
        </label>
      </div>
    </block>`,
}

export const Explanation = {
  props: { analysis: Object },
  setup: (props) => ({ STATUS_CLASS, e: computed(() => explain(props.analysis)) }),
  template: `
    <div class="prose">
      <h3 :class="STATUS_CLASS[analysis.status]">{{ analysis.status }}</h3>
      <p>{{ e.ringkasan }}</p>
      <template v-if="e.pekerja.length"><h4>Ringkasan per pekerja</h4><ul><li v-for="x in e.pekerja" :key="x">{{ x }}</li></ul></template>
      <template v-if="e.alasan.length"><h4>Alasan</h4><ul><li v-for="x in e.alasan" :key="x">{{ x }}</li></ul></template>
      <template v-if="e.catatan.length"><h4>Catatan</h4><ul><li v-for="x in e.catatan" :key="x">{{ x }}</li></ul></template>
    </div>`,
}

/** Tabel data dengan tombol salin. columns: [{ key, label }] */
export const DataTable = {
  components: { Block, ToolButton },
  props: { label: String, columns: Array, rows: Array, rowClass: Function },
  setup(props) {
    const copied = ref(false)
    async function copy() {
      const lines = [props.columns.map((c) => c.label), ...props.rows.map((r) => props.columns.map((c) => r[c.key]))]
      await navigator.clipboard.writeText(lines.map((l) => l.join('\t')).join('\n'))
      copied.value = true
      setTimeout(() => { copied.value = false }, 1500)
    }
    return { copied, copy }
  },
  template: `
    <block :label="label" icon="table" plain>
      <template #tools><tool-button :icon="copied ? 'check' : 'copy'" :label="copied ? 'Tersalin' : 'Salin tabel'" @click="copy"/></template>
      <div class="table-wrap" tabindex="0"><table class="data">
        <thead><tr><th v-for="c in columns" :key="c.key" scope="col">{{ c.label }}</th></tr></thead>
        <tbody>
          <tr v-for="(r, i) in rows" :key="i" :class="rowClass?.(r)"><td v-for="c in columns" :key="c.key">{{ r[c.key] }}</td></tr>
          <tr v-if="!rows.length"><td :colspan="columns.length">Tidak ada objek terdeteksi</td></tr>
        </tbody>
      </table></div>
    </block>`,
}

const OBJECT_COLUMNS = [['id', '#'], ['kelas', 'kelas'], ['kind', 'kategori'], ['conf', 'confidence'], ['worker', 'pekerja'], ['box', 'box (x1,y1,x2,y2)']]
  .map(([key, label]) => ({ key, label }))
export const ObjectTable = {
  components: { DataTable },
  props: { analysis: Object, label: String, short: Boolean },
  setup: (props) => ({
    columns: props.short ? OBJECT_COLUMNS.slice(0, -1) : OBJECT_COLUMNS,
    rows: computed(() => (props.analysis?.dets ?? []).map((d) => ({
      id: d.id, kelas: d.kelas, kind: d.kind, conf: d.conf.toFixed(3), worker: d.worker ?? '-', box: `[${d.box.map(Math.round).join(', ')}]` }))),
    rowClass: (r) => (r.kind === 'pelanggaran' ? 'is-bad' : ''),
  }),
  template: '<data-table :label="label" :columns="columns" :rows="rows" :row-class="rowClass"/>',
}

export const WorkerTable = {
  components: { Block },
  props: { analysis: Object },
  setup() {
    const cell = (s) => (!s ? ['none', 'tidak terlihat'] : s.mixed ? ['mixed', 'cek manual'] : s.ok ? ['ok', 'dipakai'] : ['bad', 'tidak dipakai'])
    return { ITEMS, cell }
  },
  template: `
    <block label="Kelengkapan APD per pekerja" icon="table" plain>
      <div class="table-wrap"><table class="data data--workers">
        <thead><tr><th scope="col">Pekerja</th><th v-for="i in ITEMS" :key="i.key" scope="col">{{ i.label }}</th></tr></thead>
        <tbody>
          <tr v-for="w in analysis.workers" :key="w.no"><th scope="row">Pekerja {{ w.no }}</th>
            <td v-for="i in ITEMS" :key="i.key"><span class="state" :class="'state--' + cell(w.items[i.key])[0]">{{ cell(w.items[i.key])[1] }}</span></td></tr>
          <tr v-if="!analysis.workers.length"><td :colspan="ITEMS.length + 1">Tidak ada pekerja yang terdeteksi</td></tr>
        </tbody>
      </table></div>
    </block>`,
}

export const ConfSlider = {
  components: { Icon },
  props: { modelValue: Number, initial: { type: Number, default: 0.25 } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const set = (v) => { if (Number.isFinite(v)) emit('update:modelValue', Math.min(0.95, Math.max(0.05, Math.round(v * 100) / 100))) }
    return { set }
  },
  template: `
    <div class="field">
      <div class="field__head"><label for="conf">Confidence threshold</label>
        <span class="number"><input type="number" min="0.05" max="0.95" step="0.05" :value="modelValue" aria-label="Nilai confidence threshold" @change="set($event.target.valueAsNumber)"><button type="button" title="Kembalikan" aria-label="Kembalikan ke nilai awal" @click="set(initial)"><icon name="reset"/></button></span>
      </div>
      <div class="field__range"><span>0.05</span>
        <input id="conf" type="range" min="0.05" max="0.95" step="0.05" :value="modelValue" :style="{ '--fill': (modelValue - 0.05) / 0.9 * 100 + '%' }" @input="set($event.target.valueAsNumber)">
        <span>0.95</span></div>
    </div>`,
}

/** Nyalakan kamera dan pasang ke elemen video. Error diubah menjadi pesan yang bisa ditindaklanjuti. */
export async function openCamera(video) {
  const ask = () => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })
  let stream
  try {
    stream = await ask().catch(async (err) => {
      // Kamera yang baru saja ditutup kadang belum siap dibuka lagi, jadi coba sekali lagi.
      if (!['NotReadableError', 'AbortError'].includes(err.name)) throw err
      await new Promise((done) => setTimeout(done, 800))
      return ask()
    })
  } catch (err) {
    throw new Error(err.name === 'NotAllowedError'
      ? 'Izin kamera ditolak. Izinkan kamera lewat ikon di sebelah alamat situs, lalu coba lagi.'
      : 'Kamera tidak ditemukan atau sedang dipakai aplikasi lain.')
  }
  await nextTick()
  const el = video.value
  if (!el) { closeCamera(stream); return null }        // pengguna sudah pindah halaman
  el.srcObject = stream
  await el.play()
  return stream
}
export const closeCamera = (stream) => stream?.getTracks().forEach((t) => t.stop())

export const PhotoInput = {
  components: { Block, Icon, ToolButton },
  props: { photo: Object },
  emits: ['pick', 'clear', 'error'],
  setup(props, { emit }) {
    const over = ref(false)
    const live = ref(false)
    const input = ref(null)
    const video = ref(null)
    let stream = null

    const pick = (blob, name) => { if (blob) { stop(); emit('pick', blob, name) } }
    const onFile = (e) => { const f = e.target.files[0]; pick(f, f?.name); e.target.value = '' }
    const onDrop = (e) => { over.value = false; const f = e.dataTransfer.files[0]; pick(f, f?.name) }
    const onPaste = (e) => pick([...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/')), 'Foto tempelan')
    async function paste() {
      try {
        for (const entry of await navigator.clipboard.read()) {
          const type = entry.types.find((t) => t.startsWith('image/'))
          if (type) return pick(await entry.getType(type), 'Foto tempelan')
        }
        emit('error', 'Tidak ada gambar di clipboard. Salin gambar dulu, lalu coba lagi.')
      } catch {
        emit('error', 'Browser tidak mengizinkan akses clipboard. Tekan Ctrl+V sebagai gantinya.')
      }
    }
    async function start() {
      live.value = true
      try { stream = await openCamera(video) } catch (err) { live.value = false; emit('error', err.message) }
    }
    function snap() {
      const c = document.createElement('canvas')
      Object.assign(c, { width: video.value.videoWidth, height: video.value.videoHeight })
      c.getContext('2d').drawImage(video.value, 0, 0)
      c.toBlob((blob) => pick(blob, 'Foto kamera'), 'image/jpeg', 0.95)
    }
    function stop() { closeCamera(stream); stream = null; live.value = false }
    onMounted(() => addEventListener('paste', onPaste))
    onBeforeUnmount(() => { removeEventListener('paste', onPaste); stop() })
    return { over, live, input, video, onFile, onDrop, paste, start, snap, stop }
  },
  template: `
    <block label="Foto area konstruksi" :full="!!photo && !live" class="photo">
      <template v-if="photo && !live" #tools><tool-button icon="close" label="Hapus foto" @click="$emit('clear')"/></template>
      <div class="photo__area" :class="{ 'is-over': over }" @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="onDrop">
        <div v-if="live" class="photo__live"><video ref="video" muted playsinline></video><button type="button" class="btn btn--main" @click="snap">Ambil foto</button></div>
        <img v-else-if="photo" :src="photo.url" :alt="photo.name">
        <button v-else type="button" class="photo__drop" @click="input.click()"><icon name="upload"/><span>Letakkan foto di sini</span><small>atau</small><span>Klik untuk unggah</span></button>
      </div>
      <input ref="input" type="file" accept="image/*" hidden @change="onFile">
      <div class="photo__bar">
        <tool-button icon="upload" label="Unggah foto" :class="{ 'is-on': !live }" @click="live ? stop() : input.click()"/>
        <tool-button icon="camera" label="Ambil dari kamera" :class="{ 'is-on': live }" @click="live ? stop() : start()"/>
        <tool-button icon="paste" label="Tempel dari clipboard" @click="paste"/>
      </div>
    </block>`,
}
