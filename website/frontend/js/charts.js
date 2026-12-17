// Grafik batang kecil dengan HTML dan CSS, tanpa pustaka tambahan.

import { computed } from '../vendor/vue.js'
import { KINDS, classInfo, countBy } from './rules.js'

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

/** Batang mendatar: AP per kelas pada data uji. */
export const ApBars = {
  props: { rows: Array },
  setup: () => ({ KINDS, classInfo, axis: [0, 0.2, 0.4, 0.6, 0.8, 1] }),
  template: `
    <div class="hbars">
      <div class="hbars__plot">
        <div class="hbars__grid" aria-hidden="true"><i v-for="t in axis" :key="t" :style="{ left: t * 100 + '%' }"><span>{{ t.toFixed(1) }}</span></i></div>
        <div v-for="[kelas, ap] in rows" :key="kelas" class="hbars__row" :title="kelas + ': AP ' + ap.toFixed(3)">
          <span class="hbars__name">{{ kelas }}</span>
          <span class="hbars__track"><i :style="{ width: ap * 100 + '%', background: KINDS[classInfo(kelas).kind].color }"></i><b>{{ ap.toFixed(3) }}</b></span>
        </div>
      </div>
      <p class="hbars__title">AP@0.5:0.95</p>
      <ul class="legend"><li v-for="k in KINDS" :key="k.label"><i :style="{ background: k.color }"></i>{{ k.label }}</li></ul>
    </div>`,
}
