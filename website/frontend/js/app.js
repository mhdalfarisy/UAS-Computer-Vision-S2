import { computed, createApp, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, shallowRef, watch } from '../vendor/vue.js'
import { ApBars, ClassBars } from './charts.js'
import { Block, ConfSlider, DataTable, Explanation, Icon, InteractivePlot, ObjectTable, PhotoInput, ResultImage, StepAnimation, WorkerTable,
  closeCamera, drawBoxes, openCamera } from './components.js'
import { pickEngine } from './engines.js'
import { AP, COMPLIANT, METRICS, VIOLATING, YOLO } from './metrics.js'
import { STATUS_CLASS, analyse } from './rules.js'

const MAX_SIDE = 1920
const SAMPLES = [
  ['contoh-1.jpg', 'Tiga orang di depan forklift'],
  ['contoh-2.jpg', 'Empat pekerja di tepi sungai'],
  ['contoh-3.jpg', 'Tiga pekerja menggali tanah'],
  ['contoh-4.jpg', 'Tiga pekerja di gerbang proyek'],
  ['contoh-5.jpg', 'Gudang dari kamera pengawas'],
  ['contoh-6.jpg', 'Pekerja di meja perkakas'],
].map(([file, label]) => ({ url: 'samples/' + file, label }))

const engine = shallowRef(null)
const download = reactive({ active: false, progress: 0 })
const photo = shallowRef(null)          // { canvas, url, name }

async function setPhoto(blob, name) {
  let bitmap
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('File ini tidak bisa dibuka sebagai gambar. Gunakan JPG, PNG, atau WebP.')
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const preview = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.92))
  photo.value = { canvas, name, url: URL.createObjectURL(preview) }
}
watch(photo, (_, old) => { if (old) URL.revokeObjectURL(old.url) })

async function runModel(canvas) {
  if (engine.value.kind === 'browser') {
    download.active = true
    try {
      engine.value.where = `browser Anda (${await engine.value.prepare((p) => { download.progress = p })})`
    } finally {
      download.active = false
    }
  }
  return { model: 'YOLO11s', ...(await engine.value.detect(canvas)) }
}

// Jalankan ulang saat masukan berubah. Tab yang sedang tidak dibuka menunggu sampai dibuka lagi.
function runWhenOpen(sources, run) {
  let open = false
  let stale = true
  const go = () => { stale = !open; if (open) run() }
  watch(sources, go)
  onActivated(() => { open = true; if (stale) go() })
  onDeactivated(() => { open = false })
}

// Kolom kiri tab Deteksi: foto, ambang confidence, dan contoh.
const InputColumn = {
  components: { PhotoInput, ConfSlider, Icon },
  props: { conf: Number, action: String, busy: Boolean },
  emits: ['update:conf', 'run', 'error'],
  setup(props, { emit }) {
    async function pick(blob, name) {
      emit('error', '')
      try { await setPhoto(blob, name) } catch (err) { emit('error', err.message) }
    }
    const sample = async (s) => pick(await (await fetch(s.url)).blob(), s.label)
    const clear = () => { photo.value = null }
    return { SAMPLES, photo, pick, sample, clear }
  },
  template: `
    <div class="col-in">
      <photo-input :photo="photo" @pick="pick" @clear="clear" @error="$emit('error', $event)"/>
      <div class="block fields">
        <conf-slider :model-value="conf" @update:model-value="$emit('update:conf', $event)"/>
      </div>
      <button type="button" class="btn btn--main btn--big" :disabled="!photo || busy" @click="$emit('run')">{{ action }}</button>
      <div>
        <p class="caption"><icon name="list"/>Contoh</p>
        <div class="block examples"><table>
          <thead><tr><th scope="col">Foto area konstruksi</th><th scope="col">Keterangan</th></tr></thead>
          <tbody><tr v-for="s in SAMPLES" :key="s.url" :class="{ 'is-on': photo?.name === s.label }" @click="sample(s)">
            <td><button type="button" :aria-label="'Pakai contoh: ' + s.label"><img :src="s.url" alt=""></button></td><td>{{ s.label }}</td>
          </tr></tbody>
        </table></div>
      </div>
    </div>`,
}

const ErrorNote = {
  props: { text: String },
  template: '<p v-if="text" class="error" role="alert">{{ text }}</p>',
}

const DownloadNote = {
  setup: () => ({ download }),
  template: `<p v-if="download.active && download.progress < 1" class="download" role="status">Mengunduh model YOLO11s (38 MB), hanya saat pertama kali
    <progress :value="download.progress" max="1"></progress></p>`,
}

const DetectView = {
  components: { InputColumn, ErrorNote, DownloadNote, Block, ResultImage, StepAnimation, InteractivePlot, ClassBars, Explanation, WorkerTable, ObjectTable },
  setup() {
    const conf = ref(0.25)
    const raw = shallowRef(null)
    const shown = shallowRef(null)      // foto yang hasilnya sedang tampil
    const busy = ref(false)
    const error = ref('')
    let turn = 0
    const analysis = computed(() => raw.value && analyse(raw.value, conf.value))
    async function run() {
      const mine = ++turn
      raw.value = null
      shown.value = photo.value
      error.value = ''
      busy.value = !!photo.value
      if (!photo.value) return
      try {
        const result = await runModel(photo.value.canvas)
        if (mine === turn) raw.value = result
      } catch (err) {
        if (mine === turn) error.value = err.message
      } finally {
        if (mine === turn) busy.value = false
      }
    }
    runWhenOpen(photo, run)
    return { STATUS_CLASS, shown, conf, raw, busy, error, analysis, run }
  },
  template: `
    <div class="split">
      <input-column v-model:conf="conf" action="Deteksi" :busy="busy" @run="run" @error="error = $event"/>
      <div class="col-out">
        <error-note :text="error"/><download-note/>
        <p v-if="analysis" class="headline" aria-live="polite"><strong :class="STATUS_CLASS[analysis.status]">{{ analysis.status }}</strong>
          {{ analysis.dets.length }} objek, {{ analysis.workers.length }} pekerja, {{ analysis.violations }} pelanggaran (YOLO11s, {{ Math.round(raw.ms) }} ms)</p>
        <result-image label="Hasil deteksi" :photo="shown" :analysis="analysis" :busy="busy"/>
        <step-animation label="Animasi deteksi" :photo="shown" :analysis="analysis" :busy="busy"/>
        <interactive-plot label="Grafik interaktif (tunjuk / perbesar / slider threshold)" :photo="shown" :analysis="analysis" :busy="busy"/>
        <div class="pair">
          <block label="Grafik jumlah objek per kelas" icon="chart" :empty="!analysis" :busy="busy"><class-bars :analysis="analysis"/></block>
          <explanation v-if="analysis" :analysis="analysis"/>
        </div>
      </div>
    </div>
    <div v-if="analysis" class="stack">
      <worker-table :analysis="analysis"/>
      <object-table label="Daftar objek" :analysis="analysis"/>
    </div>`,
}

const CameraView = {
  name: 'CameraView',
  components: { Block, ConfSlider, ErrorNote, DownloadNote, ClassBars, Explanation },
  setup() {
    const video = ref(null)
    const overlay = ref(null)
    const state = ref('mati')       // mati | menyiapkan | jalan
    const error = ref('')
    const conf = ref(0.4)
    const raw = shallowRef(null)
    const frame = document.createElement('canvas')
    let stream = null
    const analysis = computed(() => raw.value && analyse(raw.value, conf.value))
    watch(analysis, (a) => {
      const c = overlay.value
      if (!c) return
      Object.assign(c, { width: frame.width, height: frame.height })
      if (a) drawBoxes(c.getContext('2d'), a.dets, c)
    })

    async function start() {
      error.value = ''
      state.value = 'menyiapkan'
      try {
        stream = await openCamera(video)
      } catch (err) {
        error.value = err.message
        state.value = 'mati'
        return
      }
      if (stream) loop(stream)
    }
    async function loop(mine) {
      Object.assign(frame, { width: video.value.videoWidth, height: video.value.videoHeight })
      while (stream === mine) {
        frame.getContext('2d').drawImage(video.value, 0, 0)
        try {
          const result = await runModel(frame)
          if (stream !== mine) return
          raw.value = result
          state.value = 'jalan'
        } catch (err) {
          if (stream !== mine) return
          error.value = err.message
          stop()
        }
        await new Promise(requestAnimationFrame)
      }
    }
    function stop() {
      closeCamera(stream)
      stream = null
      state.value = 'mati'
      raw.value = null
    }
    onBeforeUnmount(stop)
    return { STATUS_CLASS, engine, video, overlay, state, error, conf, raw, analysis, start, stop }
  },
  template: `
    <div class="split">
      <div class="col-in">
        <div class="block fields"><p>YOLO11s memeriksa gambar kamera satu per satu. {{ engine.kind === 'browser' ? 'Gambar diproses di perangkat ini dan tidak dikirim ke mana pun.' : 'Gambar diproses di server dan tidak disimpan.' }}</p>
          <conf-slider v-model="conf" :initial="0.4"/></div>
        <button v-if="state === 'mati'" type="button" class="btn btn--main btn--big" @click="start">Nyalakan kamera</button>
        <button v-else type="button" class="btn btn--big" @click="stop">Matikan kamera</button>
      </div>
      <div class="col-out">
        <error-note :text="error"/><download-note/>
        <p v-if="analysis" class="headline"><strong :class="STATUS_CLASS[analysis.status]">{{ analysis.status }}</strong>
          {{ analysis.dets.length }} objek, {{ analysis.workers.length }} pekerja, {{ analysis.violations }} pelanggaran (YOLO11s, {{ Math.round(raw.ms) }} ms per gambar)</p>
        <block label="Kamera langsung" :empty="state === 'mati'">
          <div class="live"><video ref="video" muted playsinline></video><canvas ref="overlay"></canvas><p v-if="state === 'menyiapkan'">Menyiapkan kamera dan model</p></div>
        </block>
        <div v-if="analysis" class="pair">
          <block label="Grafik jumlah objek per kelas" icon="chart"><class-bars :analysis="analysis"/></block>
          <explanation :analysis="analysis"/>
        </div>
      </div>
    </div>`,
}

const ResultsView = {
  components: { ApBars, Block, DataTable },
  setup() {
    const metrics = {
      columns: [{ key: 'metrik', label: 'Metrik' }, { key: 'nilai', label: 'Nilai' }, { key: 'arti', label: 'Artinya' }],
      rows: METRICS.map(([metrik, nilai, arti]) => ({ metrik, nilai, arti })),
    }
    return { AP, COMPLIANT, VIOLATING, YOLO, metrics }
  },
  template: `
    <p class="intro">Hasil YOLO11s dari notebook pada 200 foto test: {{ VIOLATING }} berisi pelanggaran dan {{ COMPLIANT }} patuh.</p>
    <div class="stack">
      <block label="Foto pelanggaran: tertangkap dan lolos" :full="false" icon="chart">
        <div class="caught"><article>
          <p>{{ YOLO.caught }} tertangkap, <strong>{{ VIOLATING - YOLO.caught }} lolos</strong>, {{ YOLO.falseAlarm }} alarm palsu</p>
          <div class="dots" role="img" :aria-label="YOLO.caught + ' dari ' + VIOLATING + ' tertangkap'"><i v-for="n in VIOLATING" :key="n" :class="{ miss: n > YOLO.caught }"></i></div>
        </article></div>
        <p class="caught__note">YOLO11s jarang salah alarm, tetapi {{ VIOLATING - YOLO.caught }} foto pelanggaran masih lolos. Karena itu hasilnya tetap perlu diperiksa petugas K3.</p>
      </block>
      <data-table label="Akurasi dan efisiensi" v-bind="metrics"/>
      <block label="AP@0.5:0.95 per kelas" icon="chart"><ap-bars :rows="AP"/></block>
    </div>`,
}

// Urutan mengikuti bab laporan: hasil uji dulu, lalu implementasi website.
const TABS = [
  { key: 'hasil', label: 'Hasil Uji', view: ResultsView },
  { key: 'deteksi', label: 'Deteksi', view: DetectView },
  { key: 'kamera', label: 'Kamera Langsung', view: CameraView },
]
// Slide presentasi ada di situs alfarisy_hse, supaya hanya ada satu sumber slide.
const DECK = 'https://mhdalfarisy.github.io/alfarisy_hse/#presentasi'

const App = {
  setup() {
    const hash = ref(location.hash.slice(1))
    const tab = computed(() => TABS.find((t) => t.key === hash.value) ?? TABS[0])
    addEventListener('hashchange', () => { hash.value = location.hash.slice(1) })
    onMounted(async () => { engine.value = reactive(await pickEngine()) })
    return { engine, tab, TABS, DECK }
  },
  template: `
    <header>
      <div class="header__top"><h1>Deteksi Alat Pelindung Diri (APD)</h1>
        <a class="btn btn--main" :href="DECK" target="_blank" rel="noopener" title="Buka 16 slide presentasi di tab baru">Presentasi</a></div>
      <p>YOLO11s, dataset Construction-PPE. Hijau = APD dipakai, merah = pelanggaran, biru = pekerja.</p>
    </header>
    <template v-if="engine">
      <nav class="tabs" aria-label="Bagian"><a v-for="t in TABS" :key="t.key" :href="'#' + t.key" :aria-current="tab.key === t.key ? 'page' : null">{{ t.label }}</a></nav>
      <main><keep-alive exclude="CameraView"><component :is="tab.view"/></keep-alive></main>
    </template>
    <footer>
      <p>© 2026 MUHAMMAD AL FARISY | DIGITAL ANALYTIC ENGINEER</p>
      <p v-if="engine">Model berjalan di {{ engine.where }}. Foto contoh: <a href="https://docs.ultralytics.com/datasets/detect/construction-ppe" rel="noopener">Construction-PPE, Ultralytics</a></p>
    </footer>`,
}

createApp(App).mount('#app')
