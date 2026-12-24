import '@google/model-viewer/dist/model-viewer-module.min.js'

const view = document.getElementById('view')
const turn = document.getElementById('turn')
const error = document.getElementById('error')

const spin = (on) => {
  view.autoRotate = on
  turn.textContent = on ? 'Stop turning' : 'Turn'
}
let timer
const save = () => {
  clearTimeout(timer)
  timer = setTimeout(() => {
    const { theta, phi, radius } = view.getCameraOrbit()
    HtmlSlides.save({ orbit: `${theta}rad ${phi}rad ${radius}m`, spin: view.autoRotate })
  }, 400)
}
turn.onclick = () => { spin(!view.autoRotate); save() }
view.addEventListener('camera-change', (e) => { if (e.detail.source === 'user-interaction') save() })
view.addEventListener('error', () => {
  error.hidden = false
  error.textContent = 'This 3D model could not be shown. Use a GLB file saved without Draco or KTX2 compression.'
})

HtmlSlides.start(({ params, state, files }) => {
  spin(state ? !!state.spin : params.autoRotate !== false)
  if (state?.orbit) view.cameraOrbit = state.orbit
  if (files.model) view.src = URL.createObjectURL(new Blob([files.model], { type: 'model/gltf-binary' }))
})

HtmlSlides.snapshot(async () => {
  if (!view.loaded) await new Promise((done) => view.addEventListener('load', done, { once: true }))
  await new Promise((done) => setTimeout(done, 300))
  return view.toDataURL('image/png')
})
