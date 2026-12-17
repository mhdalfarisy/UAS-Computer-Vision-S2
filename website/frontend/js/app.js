import { computed, createApp, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, shallowRef, watch } from '../vendor/vue.js'
import { ClassBars, GroupedBars, MODEL_COLORS, ThresholdLines, classGroups } from './charts.js'
import { Block, ConfSlider, DataTable, Explanation, Icon, InteractivePlot, ObjectTable, PhotoInput, ResultImage, StepAnimation, WorkerTable,
  closeCamera, drawBoxes, openCamera } from './components.js'
import { pickEngine } from './engines.js'
import { AP, COMPLIANT, METRICS, MODELS, VIOLATING } from './metrics.js'
import { compare } from './report.js'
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
// Foto dipakai bersama oleh tab Deteksi dan Bandingkan Model, jadi tidak perlu diunggah dua kali.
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

async function runModel(canvas, model) {
  if (engine.value.kind === 'browser') {
    download.active = true
    try {
      engine.value.where = `browser Anda (${await engine.value.prepare((p) => { download.progress = p })})`
    } finally {
      download.active = false
    }
  }
  return { model, ...(await engine.value.detect(canvas, model)) }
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

// Kolom kiri yang sama untuk tab Deteksi dan Bandingkan Model.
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
        <slot/>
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
    const model = ref(engine.value.models[0])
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
        const result = await runModel(photo.value.canvas, model.value)
        if (mine === turn) raw.value = result
      } catch (err) {
        if (mine === turn) error.value = err.message
      } finally {
        if (mine === turn) busy.value = false
      }
    }
    runWhenOpen([photo, model], run)
    return { STATUS_CLASS, engine, shown, model, conf, raw, busy, error, analysis, run }
  },
  template: `
    <div class="split">
      <input-column v-model:conf="conf" action="Deteksi" :busy="busy" @run="run" @error="error = $event">
        <fieldset class="radios"><legend>Model</legend>
          <label v-for="m in engine.models" :key="m"><input type="radio" name="model" v-model="model" :value="m">{{ m }}</label>
        </fieldset>
      </input-column>
      <div class="col-out">
        <error-note :text="error"/><download-note/>
        <p v-if="analysis" class="headline" aria-live="polite"><strong :class="STATUS_CLASS[analysis.status]">{{ analysis.status }}</strong>
          {{ analysis.dets.length }} objek, {{ analysis.workers.length }} pekerja, {{ analysis.violations }} pelanggaran ({{ model }}, {{ Math.round(raw.ms) }} ms)</p>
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

const METRIC_ROWS = [
  ['status', 'Status'], ['objek', 'Jumlah objek'], ['yakin', 'Objek yakin (conf ≥ 0.50)', 'max'], ['pekerja', 'Pekerja'],
  ['pelanggaran', 'Pelanggaran'], ['kepercayaan', 'Confidence rata-rata', 'max', 3], ['latensi', 'Latensi (ms)', 'min'], ['fps', 'FPS', 'max', 1],
  ['cakupan', 'Skor cakupan', 'max', 3], ['kecepatan', 'Skor kecepatan', 'max', 3], ['skor', 'Skor total', 'max', 3],
]
const CRITERIA = [['kepercayaan', 'Confidence'], ['cakupan', 'Cakupan'], ['kecepatan', 'Kecepatan'], ['skor', 'Skor total']]
const BENCHMARK = {
  columns: [{ key: 'name', label: 'Model' }, { key: 'ms', label: 'Latensi (ms)' }, { key: 'fps', label: 'Kecepatan (FPS)' }],
  rows: MODELS.map((m) => ({ name: m.name, ms: m.ms, fps: m.fps })),
}

const CompareView = {
  components: { InputColumn, ErrorNote, Block, ResultImage, StepAnimation, InteractivePlot, Explanation, ObjectTable, DataTable, ThresholdLines, GroupedBars },
  setup() {
    const conf = ref(0.25)
    const raws = reactive({})
    const shown = shallowRef(null)
    const busy = ref(false)
    const error = ref('')
    let turn = 0
    async function run() {
      const mine = ++turn
      error.value = ''
      for (const m of engine.value.models) delete raws[m]
      shown.value = photo.value
      busy.value = !!photo.value
      if (!photo.value) return
      try {
        for (const m of engine.value.models) {
          const result = await runModel(photo.value.canvas, m)
          if (mine !== turn) return
          raws[m] = result
        }
      } catch (err) {
        if (mine === turn) error.value = err.message
      }
      if (mine === turn) busy.value = false
    }
    runWhenOpen(photo, run)

    const results = computed(() => Object.fromEntries(Object.entries(raws).map(([m, raw]) => [m, analyse(raw, conf.value)])))
    const list = computed(() => engine.value.models.map((m) => results.value[m]).filter(Boolean))
    const cmp = computed(() => (list.value.length === engine.value.models.length ? compare(list.value) : null))
    const metricTable = computed(() => cmp.value && {
      columns: [{ key: 'metrik', label: 'Metrik' }, ...cmp.value.rows.map((m) => ({ key: m.model, label: m.model }))],
      rows: METRIC_ROWS.map(([key, label, better, digits]) => {
        const values = cmp.value.rows.map((m) => m[key])
        const top = better && new Set(values).size > 1 ? Math[better](...values) : null
        return { metrik: label, ...Object.fromEntries(cmp.value.rows.map((m) => [m.model, (digits ? m[key].toFixed(digits) : m[key]) + (m[key] === top ? ' ★' : '')])) }
      }),
    })
    const counts = computed(() => classGroups(list.value))
    const scores = computed(() => cmp.value && {
      groups: CRITERIA.map(([, label]) => label),
      series: cmp.value.rows.map((m) => ({ name: m.model, values: CRITERIA.map(([key]) => m[key]) })),
    })
    return { engine, shown, conf, busy, error, results, list, cmp, metricTable, counts, scores, BENCHMARK, MODEL_COLORS, run }
  },
  template: `
    <p class="intro">Gambar yang sama dijalankan ke semua model dengan threshold yang sama, lalu dibandingkan hasil, kecepatan, dan skornya. Di CPU bisa belasan detik karena Faster R-CNN paling berat.</p>
    <div class="split split--top">
      <input-column v-model:conf="conf" action="Bandingkan" :busy="busy" @run="run" @error="error = $event"/>
      <div class="col-out">
        <error-note :text="error"/>
        <div v-if="cmp" class="prose" aria-live="polite">
          <h2>Model terbaik untuk gambar ini: {{ cmp.best.model }}</h2>
          <p>skor {{ cmp.best.skor.toFixed(2) }}, kesepakatan antar model {{ cmp.pairs.map(p => p.a + ' vs ' + p.b + ' ' + p.pct + '%').join(', ') }}</p>
          <h3>Kesimpulan</h3>
          <ul><li v-for="x in cmp.kesimpulan" :key="x">{{ x }}</li></ul>
        </div>
        <p v-else class="placeholder">{{ busy ? 'Model selesai ' + list.length + ' dari ' + engine.models.length + '. Kesimpulan muncul setelah semuanya selesai.' : 'Pilih foto untuk melihat model terbaik dan kesimpulannya di sini.' }}</p>
      </div>
    </div>
    <div class="trio">
      <div v-for="m in engine.models" :key="m" class="trio__col">
        <h3><i :style="{ background: MODEL_COLORS[m] }"></i>{{ m }}</h3>
        <result-image :label="m + ' – hasil deteksi'" :photo="shown" :analysis="results[m]" :busy="busy && !results[m]"/>
        <step-animation :label="m + ' – tahapan deteksi'" :photo="shown" :analysis="results[m]" :busy="busy && !results[m]"/>
        <interactive-plot :label="m + ' – naik-turun confidence'" :photo="shown" :analysis="results[m]" :busy="busy && !results[m]"/>
        <explanation v-if="results[m]" :analysis="results[m]"/>
        <object-table v-if="results[m]" :label="m + ' – daftar objek'" :analysis="results[m]" short/>
      </div>
    </div>
    <div class="stack">
      <data-table v-if="metricTable" label="Metrik (★ = terbaik per baris)" v-bind="metricTable"/>
      <block label="Pengaruh threshold confidence" icon="chart" :empty="!cmp" :busy="busy"><threshold-lines :list="list" :conf="conf"/></block>
      <div class="pair">
        <block label="Jumlah objek per kelas" icon="chart" :empty="!cmp" :busy="busy"><grouped-bars v-bind="counts" y-title="Jumlah"/></block>
        <block label="Skor per kriteria" icon="chart" :empty="!cmp" :busy="busy"><grouped-bars v-bind="scores" y-title="Skor (0–1)" :max="1" :digits="2"/></block>
      </div>
      <data-table label="Benchmark dari notebook utama (GPU Tesla T4)" v-bind="BENCHMARK"/>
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
          const result = await runModel(frame, 'YOLO11s')     // paling cepat, cocok untuk video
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
        <div class="block fields"><p>YOLO11s dipakai di sini karena paling cepat. {{ engine.kind === 'browser' ? 'Gambar diproses di perangkat ini dan tidak dikirim ke mana pun.' : 'Gambar diproses di server dan tidak disimpan.' }}</p>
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
  components: { Block, DataTable, GroupedBars },
  setup() {
    const metrics = {
      columns: [{ key: 'metrik', label: 'Metrik' }, ...MODELS.map((m) => ({ key: m.name, label: m.name }))],
      rows: METRICS.map((k) => {
        const top = Math[k.best](...MODELS.map((m) => m[k.key]))
        return { metrik: k.label, ...Object.fromEntries(MODELS.map((m) => [m.name, m[k.key].toFixed(k.digits) + (m[k.key] === top ? ' ★' : '')])) }
      }),
    }
    const ap = { groups: AP.map(([kelas]) => kelas), series: MODELS.map((m, i) => ({ name: m.name, values: AP.map((row) => row[i + 1]) })) }
    return { COMPLIANT, MODELS, VIOLATING, metrics, ap, engine }
  },
  template: `
    <p class="intro">Hasil resmi dari notebook utama pada 200 foto test: {{ VIOLATING }} berisi pelanggaran dan {{ COMPLIANT }} patuh.</p>
    <div class="stack">
      <block label="Foto pelanggaran: tertangkap dan lolos" :full="false" icon="chart">
        <div class="caught"><article v-for="m in MODELS" :key="m.name">
          <h3>{{ m.name }}</h3>
          <p>{{ m.caught }} tertangkap, <strong>{{ VIOLATING - m.caught }} lolos</strong>, {{ m.falseAlarm }} alarm palsu</p>
          <div class="dots" role="img" :aria-label="m.caught + ' dari ' + VIOLATING + ' tertangkap'"><i v-for="n in VIOLATING" :key="n" :class="{ miss: n > m.caught }"></i></div>
        </article></div>
        <p class="caught__note">RT-DETR-L paling aman untuk K3 karena paling sedikit meloloskan pelanggaran. YOLO11s paling ringan dan paling jarang salah alarm.</p>
      </block>
      <data-table label="Akurasi dan efisiensi (★ = terbaik per baris)" v-bind="metrics"/>
      <block label="AP@0.5:0.95 per kelas" icon="chart"><grouped-bars v-bind="ap" y-title="AP" :max="1" :digits="2"/></block>
      <p v-if="engine.kind === 'browser'" class="intro">Versi ini hanya menjalankan YOLO11s. RT-DETR-L, Faster R-CNN, dan tab Bandingkan Model tersedia saat website dijalankan dengan FastAPI.</p>
    </div>`,
}

const TABS = [
  { key: 'deteksi', label: 'Deteksi', view: DetectView },
  { key: 'bandingkan', label: 'Bandingkan Model', view: CompareView, needsMany: true },
  { key: 'kamera', label: 'Kamera Langsung', view: CameraView },
  { key: 'hasil', label: 'Hasil Uji', view: ResultsView },
]

const App = {
  setup() {
    const hash = ref(location.hash.slice(1))
    const tabs = computed(() => TABS.filter((t) => !t.needsMany || engine.value.models.length > 1))
    const tab = computed(() => tabs.value.find((t) => t.key === hash.value) ?? tabs.value[0])
    addEventListener('hashchange', () => { hash.value = location.hash.slice(1) })
    onMounted(async () => { engine.value = reactive(await pickEngine()) })
    return { engine, tab, tabs }
  },
  template: `
    <header>
      <h1>Deteksi Alat Pelindung Diri (APD)</h1>
      <p>{{ engine ? new Intl.ListFormat('id').format(engine.models) : 'YOLO11s' }}, dataset Construction-PPE. Hijau = APD dipakai, merah = pelanggaran, biru = pekerja.</p>
    </header>
    <template v-if="engine">
      <nav class="tabs" aria-label="Bagian"><a v-for="t in tabs" :key="t.key" :href="'#' + t.key" :aria-current="tab.key === t.key ? 'page' : null">{{ t.label }}</a></nav>
      <main><keep-alive exclude="CameraView"><component :is="tab.view"/></keep-alive></main>
    </template>
    <footer>
      <p>© 2026 MUHAMMAD AL FARISY | DIGITAL ANALYTIC ENGINEER</p>
      <p v-if="engine">Model berjalan di {{ engine.where }}. Foto contoh: <a href="https://docs.ultralytics.com/datasets/detect/construction-ppe" rel="noopener">Construction-PPE, Ultralytics</a></p>
    </footer>`,
}

createApp(App).mount('#app')
