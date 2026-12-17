// Grafik SVG kecil tanpa pustaka tambahan. Lebar mengikuti wadah supaya teks tidak ikut mengecil.

import { computed, onBeforeUnmount, onMounted, ref } from '../vendor/vue.js'
import { KINDS, byKind, classInfo, countBy, thresholds } from './rules.js'

export const MODEL_COLORS = { 'RT-DETR-L': '#2563eb', YOLO11s: '#ea580c', 'Faster R-CNN': '#7c3aed' }

function useWidth() {
  const el = ref(null)
  const width = ref(600)
  const observer = new ResizeObserver(([e]) => { if (e.contentRect.width) width.value = e.contentRect.width })
  onMounted(() => observer.observe(el.value))
  onBeforeUnmount(() => observer.disconnect())
  return { el, width }
}

// Angka sumbu yang bulat: langkah 1, 2, 5, 10, dan seterusnya.
function ticks(max, target = 5) {
  max = Math.max(max, 1)
  const raw = max / target
  const base = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max(1, [1, 2, 5, 10].find((m) => m * base >= raw) * base)
  const list = []
  for (let v = 0; v < max + step; v += step) list.push(v)
  return list
}

/** Batang mendatar: jumlah objek per kelas untuk satu hasil deteksi. */
export const ClassBars = {
  props: { analysis: Object },
  setup(props) {
    const rows = computed(() => {
      const counts = countBy(props.analysis.dets, (d) => d.kelas)
      return [...counts].map(([kelas, n]) => ({ kelas, n, kind: classInfo(kelas).kind }))
        .sort((a, b) => Object.keys(KINDS).indexOf(a.kind) - Object.keys(KINDS).indexOf(b.kind) || b.n - a.n || (a.kelas < b.kelas ? -1 : 1))
    })
    const axis = computed(() => ticks(Math.max(0, ...rows.value.map((r) => r.n))))
    const top = computed(() => axis.value.at(-1))
    const kinds = computed(() => Object.entries(KINDS).filter(([k]) => rows.value.some((r) => r.kind === k)).map(([, v]) => v))
    return { rows, axis, top, kinds, KINDS }
  },
  template: `
    <p v-if="!rows.length" class="empty-text">Tidak ada objek terdeteksi</p>
    <div v-else class="hbars">
      <div class="hbars__plot">
        <div class="hbars__grid" aria-hidden="true"><i v-for="t in axis" :key="t" :style="{ left: t / top * 100 + '%' }"><span>{{ t }}</span></i></div>
        <div v-for="r in rows" :key="r.kelas" class="hbars__row" :title="r.kelas + ': ' + r.n + ' objek'">
          <span class="hbars__name">{{ r.kelas }}</span>
          <span class="hbars__track"><i :style="{ width: r.n / top * 100 + '%', background: KINDS[r.kind].color }"></i><b>{{ r.n }}</b></span>
        </div>
      </div>
      <p class="hbars__title">Jumlah</p>
      <ul class="legend"><li v-for="k in kinds" :key="k.label"><i :style="{ background: k.color }"></i>{{ k.label }}</li></ul>
    </div>`,
}

/** Batang berkelompok: satu batang per model untuk tiap kategori. */
export const GroupedBars = {
  props: { groups: Array, series: Array, yTitle: String, max: Number, digits: { type: Number, default: 0 } },
  // groups: ['helmet', ...]; series: [{ name, values: [...] }]
  setup(props) {
    const { el, width } = useWidth()
    const hover = ref(null)
    const H = 300
    const plot = computed(() => {
      const left = 46
      const band = (width.value - left - 8) / Math.max(1, props.groups.length)
      const tilt = props.groups.some((g) => g.length * 7.2 > band)
      const bottom = H - (tilt ? 74 : 30)
      const axis = props.max ? [0, 0.2, 0.4, 0.6, 0.8, 1] : ticks(Math.max(0, ...props.series.flatMap((s) => s.values)))
      const top = props.max ?? axis.at(-1)
      const y = (v) => bottom - (v / top) * (bottom - 26)
      const barW = Math.min(24, (band * 0.8) / props.series.length)
      const bars = props.groups.flatMap((g, gi) => props.series.map((s, si) => {
        const x = left + band * gi + (band - barW * props.series.length) / 2 + barW * si
        const h = bottom - y(s.values[gi])
        const r = Math.min(4, h)
        const w = barW - 2
        return { key: g + s.name, g, s: s.name, v: s.values[gi], color: MODEL_COLORS[s.name], cx: x + w / 2, y: y(s.values[gi]),
          d: `M${x} ${bottom}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z` }
      }))
      const labels = props.groups.map((g, i) => ({ g, x: left + band * (i + 0.5) }))
      return { left, bottom, axis, y, bars, labels, tilt, roomy: barW >= (props.digits ? 22 : 9) }
    })
    const show = (v) => v.toFixed(props.digits)
    return { el, width, H, plot, hover, show, MODEL_COLORS }
  },
  template: `
    <div class="chart" ref="el">
      <p v-if="!groups.length" class="empty-text">Tidak ada objek terdeteksi</p>
      <template v-else>
        <svg :width="width" :height="H" role="img" :aria-label="yTitle + ' per model'">
          <g class="grid"><template v-for="t in plot.axis" :key="t">
            <line :x1="plot.left" :x2="width" :y1="plot.y(t)" :y2="plot.y(t)"/>
            <text :x="plot.left - 8" :y="plot.y(t) + 4" text-anchor="end">{{ max ? t.toFixed(1) : t }}</text>
          </template></g>
          <text class="axis-title" :transform="'translate(12 ' + (plot.bottom + 26) / 2 + ') rotate(-90)'" text-anchor="middle">{{ yTitle }}</text>
          <g v-for="b in plot.bars" :key="b.key" @pointerenter="hover = b" @pointerleave="hover = null">
            <rect :x="b.cx - 12" y="10" width="24" :height="plot.bottom - 10" fill="transparent"/>
            <path :d="b.d" :fill="b.color" :opacity="hover && hover.key !== b.key ? .45 : 1"/>
            <text v-if="plot.roomy && b.v" :x="b.cx" :y="b.y - 5" text-anchor="middle" class="value">{{ show(b.v) }}</text>
          </g>
          <text v-for="l in plot.labels" :key="l.g" class="cat" :text-anchor="plot.tilt ? 'end' : 'middle'"
                :transform="'translate(' + (l.x + (plot.tilt ? 6 : 0)) + ' ' + (plot.bottom + 18) + ')' + (plot.tilt ? ' rotate(-38)' : '')">{{ l.g }}</text>
        </svg>
        <div v-if="hover" class="tip" :style="{ left: Math.min(width - 150, Math.max(0, hover.cx - 70)) + 'px', top: Math.max(0, hover.y - 64) + 'px' }">
          <b>{{ show(hover.v) }}</b> {{ hover.g }}<br><i :style="{ background: hover.color }"></i>{{ hover.s }}
        </div>
        <ul class="legend"><li v-for="s in series" :key="s.name"><i :style="{ background: MODEL_COLORS[s.name] }"></i>{{ s.name }}</li></ul>
      </template>
    </div>`,
}

/** Jumlah deteksi yang bertahan di tiap threshold. Garis penuh = semua objek, putus-putus = pelanggaran. */
export const ThresholdLines = {
  props: { list: Array, conf: Number },
  setup(props) {
    const { el, width } = useWidth()
    const at = ref(null)
    const H = 320
    const plot = computed(() => {
      const xs = thresholds(props.conf)
      const [left, right, top, bottom] = [46, width.value - 14, 14, H - 46]
      const lines = props.list.flatMap((a) => [['semua objek', a.dets, null], ['pelanggaran', a.dets.filter((d) => d.kind === 'pelanggaran'), '2 5']]
        .map(([what, dets, dash]) => ({ key: a.model + what, model: a.model, what, dash, color: MODEL_COLORS[a.model], values: xs.map((t) => dets.filter((d) => d.conf >= t).length) })))
      const axis = ticks(Math.max(0, ...lines.flatMap((l) => l.values)))
      const x = (i) => left + (xs.length > 1 ? i / (xs.length - 1) : 0.5) * (right - left)
      const y = (v) => bottom - (v / axis.at(-1)) * (bottom - top)
      for (const l of lines) l.points = l.values.map((v, i) => [x(i), y(v)])
      return { xs, x, y, left, right, top, bottom, axis, lines, every: (right - left) / xs.length < 40 ? 2 : 1 }
    })
    function move(e) {
      const { x, xs } = plot.value
      const px = e.clientX - el.value.getBoundingClientRect().left
      at.value = xs.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0)
    }
    return { el, width, H, plot, at, move }
  },
  template: `
    <div class="chart" ref="el">
      <svg :width="width" :height="H" role="img" aria-label="Jumlah deteksi di tiap threshold confidence" @pointermove="move" @pointerleave="at = null">
        <rect :width="width" :height="H" fill="transparent"/>
        <g class="grid"><template v-for="t in plot.axis" :key="t">
          <line :x1="plot.left" :x2="plot.right" :y1="plot.y(t)" :y2="plot.y(t)"/>
          <text :x="plot.left - 8" :y="plot.y(t) + 4" text-anchor="end">{{ t }}</text>
        </template></g>
        <template v-for="(t, i) in plot.xs" :key="t"><text v-if="i % plot.every === 0" class="cat" :x="plot.x(i)" :y="plot.bottom + 18" text-anchor="middle">{{ t.toFixed(2) }}</text></template>
        <text class="axis-title" :x="(plot.left + plot.right) / 2" :y="H - 6" text-anchor="middle">Threshold confidence</text>
        <text class="axis-title" :transform="'translate(12 ' + (plot.top + plot.bottom) / 2 + ') rotate(-90)'" text-anchor="middle">Jumlah deteksi</text>
        <line v-if="at != null" class="cross" :x1="plot.x(at)" :x2="plot.x(at)" :y1="plot.top" :y2="plot.bottom"/>
        <g v-for="l in plot.lines" :key="l.key">
          <polyline :points="l.points.join(' ')" fill="none" :stroke="l.color" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" :stroke-dasharray="l.dash"/>
          <circle v-for="(p, i) in l.points" :key="i" :cx="p[0]" :cy="p[1]" r="4" :fill="l.color" stroke="#fff" stroke-width="1.5"/>
        </g>
      </svg>
      <div v-if="at != null" class="tip" :style="{ top: '20px', left: (plot.x(at) > width / 2 ? plot.x(at) - 232 : plot.x(at) + 14) + 'px' }">
        <p>Confidence ≥ {{ plot.xs[at].toFixed(2) }}</p>
        <p v-for="l in plot.lines" :key="l.key"><b>{{ l.values[at] }}</b> <i :style="{ background: l.color }"></i>{{ l.model }}, {{ l.what }}</p>
      </div>
      <ul class="legend"><li v-for="l in plot.lines" :key="l.key">
        <svg width="26" height="8" aria-hidden="true"><line x1="1" x2="25" y1="4" y2="4" :stroke="l.color" stroke-width="2" stroke-linecap="round" :stroke-dasharray="l.dash"/></svg>{{ l.model }}, {{ l.what }}
      </li></ul>
    </div>`,
}

/** Data untuk grafik jumlah per kelas semua model. */
export function classGroups(list) {
  const groups = [...new Set(list.flatMap((a) => a.dets.map((d) => d.kelas)))].sort(byKind)
  return { groups, series: list.map((a) => ({ name: a.model, values: groups.map((g) => a.dets.filter((d) => d.kelas === g).length) })) }
}
