// Dua mesin deteksi dengan antarmuka yang sama: detect(gambar, model) -> { ms, detections }.
//   Server  : FastAPI menjalankan ketiga model PyTorch.
//   Browser : YOLO11s (ONNX) berjalan di perangkat pengguna. Dipakai di GitHub Pages.

export async function pickEngine() {
  const forced = new URLSearchParams(location.search).get('mesin')
  if (forced !== 'browser') {
    try {
      const res = await fetch('api/health', { signal: AbortSignal.timeout(4000) })
      const info = res.ok ? await res.json() : null
      if (info?.models?.length) return serverEngine(info)
    } catch { /* tidak ada server, lanjut ke mesin browser */ }
  }
  return browserEngine()
}

function serverEngine(info) {
  return {
    kind: 'server',
    models: info.models,
    where: `server FastAPI (${info.device})`,
    async prepare() {},
    async detect(canvas, model) {
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.95))
      const form = new FormData()
      form.append('file', blob, 'gambar.jpg')
      form.append('model', model)
      let res
      try {
        res = await fetch('api/detect', { method: 'POST', body: form })
      } catch {
        throw new Error('Server tidak menjawab. Pastikan FastAPI masih berjalan, lalu coba lagi.')
      }
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(typeof body.detail === 'string' ? body.detail : `Server gagal memproses gambar (${res.status}).`)
      return { ms: body.ms, detections: body.detections }
    },
  }
}

function browserEngine() {
  let worker = null
  let ready = null
  let nextId = 0
  let onProgress = null
  const waiting = new Map()

  function ask(type, bitmap) {
    if (!worker) {
      worker = new Worker(new URL('./yolo-worker.js', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => {
        if ('progress' in data) return onProgress?.(data.progress)
        const { resolve, reject } = waiting.get(data.id)
        waiting.delete(data.id)
        data.ok ? resolve(data.result) : reject(new Error(data.error))
      }
      worker.onerror = () => {
        for (const { reject } of waiting.values()) reject(new Error('Mesin deteksi di browser gagal dimuat. Muat ulang halaman ini.'))
        waiting.clear()
      }
    }
    return new Promise((resolve, reject) => {
      const id = nextId++
      waiting.set(id, { resolve, reject })
      worker.postMessage({ id, type, bitmap }, bitmap ? [bitmap] : [])
    })
  }

  return {
    kind: 'browser',
    models: ['YOLO11s'],
    where: 'browser Anda',
    prepare(progress) {
      onProgress = progress
      ready ??= ask('load').catch((err) => { ready = null; throw err })
      return ready
    },
    async detect(canvas) {
      await ready
      return ask('detect', await createImageBitmap(canvas))
    },
  }
}
