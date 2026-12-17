// Menjalankan YOLO11s (ONNX) di Web Worker supaya halaman tetap responsif selama deteksi.
// Pesan masuk : { id, type: 'load' } atau { id, type: 'detect', bitmap }
// Pesan keluar: { id, ok, result | error } dan { progress } selama model diunduh.

import * as ort from '../vendor/ort/ort.webgpu.min.mjs'
import { iou } from './rules.js'

const SIZE = 640
const MIN_CONF = 0.05
const NMS_IOU = 0.7       // sama dengan bawaan Ultralytics
const MAX_DET = 300
const CLASS_NAMES = ['helmet', 'gloves', 'vest', 'boots', 'goggles', 'Person',
  'no_helmet', 'no_goggle', 'no_gloves', 'no_boots', 'forklift', 'no_vest']

ort.env.wasm.wasmPaths = new URL('../vendor/ort/', import.meta.url).href
let session = null

self.onmessage = async ({ data: { id, type, bitmap } }) => {
  try {
    const result = type === 'load' ? await load() : await detect(bitmap)
    self.postMessage({ id, ok: true, result })
  } catch (err) {
    self.postMessage({ id, ok: false, error: err.message })
  }
}

async function load() {
  const bytes = await download(new URL('../models/yolo11s.onnx', import.meta.url), (progress) => self.postMessage({ progress }))
  // WebGPU jauh lebih cepat. Kalau tidak tersedia, pakai WASM di CPU.
  const gpu = await navigator.gpu?.requestAdapter().catch(() => null)
  for (const ep of gpu ? ['webgpu', 'wasm'] : ['wasm']) {
    try {
      session = await ort.InferenceSession.create(bytes, { executionProviders: [ep] })
      await run(new Float32Array(3 * SIZE * SIZE))     // pemanasan
      return ep === 'webgpu' ? 'GPU' : 'CPU'
    } catch (err) {
      console.warn(`Mesin ${ep} gagal`, err)
    }
  }
  throw new Error('Browser ini tidak bisa menjalankan model. Coba Chrome atau Edge versi terbaru.')
}

async function run(input) {
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) })
  return out[session.outputNames[0]]
}

async function detect(bitmap) {
  const start = performance.now()
  const { tensor, scale, padX, padY } = letterbox(bitmap)
  const detections = decode(await run(tensor), scale, padX, padY, bitmap)
  bitmap.close()
  return { ms: performance.now() - start, detections }
}

async function download(url, onProgress) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Model tidak bisa diunduh (${res.status}).`)
  const total = Number(res.headers.get('content-length')) || 0
  const chunks = []
  let got = 0
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    got += value.length
    if (total) onProgress?.(Math.min(1, got / total))
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer())
}

// Perkecil ke 640 px dan isi sisanya dengan abu-abu 114, sama seperti praproses Ultralytics.
function letterbox(src) {
  const scale = Math.min(SIZE / src.width, SIZE / src.height)
  const w = Math.round(src.width * scale)
  const h = Math.round(src.height * scale)
  const padX = Math.floor((SIZE - w) / 2)
  const padY = Math.floor((SIZE - h) / 2)
  const canvas = new OffscreenCanvas(SIZE, SIZE)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = 'rgb(114,114,114)'
  ctx.fillRect(0, 0, SIZE, SIZE)
  ctx.drawImage(src, padX, padY, w, h)
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE)
  const n = SIZE * SIZE
  const tensor = new Float32Array(3 * n)
  for (let i = 0; i < n; i++) {
    tensor[i] = data[i * 4] / 255
    tensor[i + n] = data[i * 4 + 1] / 255
    tensor[i + 2 * n] = data[i * 4 + 2] / 255
  }
  return { tensor, scale, padX, padY }
}

// Keluaran YOLO11: [1, 4 + jumlah kelas, 8400] berisi cx, cy, w, h, lalu skor tiap kelas.
function decode(output, scale, padX, padY, { width, height }) {
  const { data, dims: [, , n] } = output
  const found = []
  for (let i = 0; i < n; i++) {
    let cls = 0
    let conf = 0
    for (let c = 0; c < CLASS_NAMES.length; c++) {
      const s = data[(4 + c) * n + i]
      if (s > conf) { conf = s; cls = c }
    }
    if (conf < MIN_CONF) continue
    const [cx, cy, w, h] = [data[i], data[n + i], data[2 * n + i], data[3 * n + i]]
    const x = (v) => Math.min(width, Math.max(0, (v - padX) / scale))
    const y = (v) => Math.min(height, Math.max(0, (v - padY) / scale))
    found.push({ kelas: CLASS_NAMES[cls], conf, box: [x(cx - w / 2), y(cy - h / 2), x(cx + w / 2), y(cy + h / 2)] })
  }
  found.sort((a, b) => b.conf - a.conf)
  const kept = []
  for (const d of found) {
    if (kept.length >= MAX_DET) break
    if (!kept.some((k) => k.kelas === d.kelas && iou(k.box, d.box) > NMS_IOU)) kept.push(d)
  }
  return kept
}
