import type { AttachedFile } from '../deck/load'
import bridge from './bridge.js?raw'
import { pace } from './pace'

/** Everything an add-on is started with. */
export interface AddonSetup {
  kind: string
  params: Record<string, unknown>
  state?: unknown
  file?: AttachedFile
}

// No add-on may contact another website, so nothing on a slide can leak out or need the internet.
const POLICY = [
  "default-src 'none'", "script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data:", "style-src 'unsafe-inline'",
  'img-src data: blob:', 'media-src data: blob:', 'font-src data:', 'connect-src data: blob:', 'worker-src blob: data:',
].join('; ')

export const canRun = ({ kind, params, file }: AddonSetup): boolean =>
  kind === 'calculator' || (kind === 'phet' ? !!phetUrl(params.url) : !!file || (kind === 'simulation' && params.src === 'gas-box'))

/** The page to run, or undefined while something still has to be attached. */
export async function pageFor({ kind, params, file }: AddonSetup): Promise<string | undefined> {
  if (kind === 'calculator') return (await import('./built/calculator.html?raw')).default
  if (kind === 'model3d') return file && (await import('./built/model3d.html?raw')).default
  if (kind === 'simulation') {
    if (file) return file.data
    if (params.src === 'gas-box') return (await import('./built/gas-box.html?raw')).default
  }
  return undefined
}

/**
 * On a 4K board Windows enlarges everything, and the slide is scaled as well. A
 * page that trusts devicePixelRatio would then draw far more dots than the
 * board has, on every frame. This is how many it needs, within reason.
 */
const SHARPEST = 1.5
function sharpness(frame: HTMLIFrameElement): string {
  const space = frame.closest<HTMLElement>('.slide-space')
  if (!space) return ''
  const wanted = (devicePixelRatio * space.getBoundingClientRect().width) / space.offsetWidth
  return `Object.defineProperty(window, 'devicePixelRatio', { value: ${Math.max(1, Math.min(SHARPEST, devicePixelRatio, wanted)).toFixed(2)} });`
}

const wrap = (page: string, before: string) =>
  `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><script>${before}${bridge}</script>${page.replace(/^\s*<!doctype[^>]*>/i, '')}`

/** The address of a PhET simulation, or undefined if it is anything else. */
export function phetUrl(address: unknown): string | undefined {
  try {
    const url = new URL(String(address))
    return url.protocol === 'https:' && url.hostname === 'phet.colorado.edu' && /\.html$/.test(url.pathname) ? url.href : undefined
  } catch {
    return undefined
  }
}

const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer
const MAX_STATE = 1_000_000
const PING_MS = 2000

/** Runs one add-on page in a frame that cannot reach the app, and talks to it by messages. */
export class AddonRunner {
  private waiting = new Map<number, (dataUrl?: string) => void>()
  private timer = 0
  private unwatch: () => void
  private answered = performance.now()
  private isReady!: () => void
  readonly ready = new Promise<void>((done) => { this.isReady = done })

  constructor(
    private frame: HTMLIFrameElement,
    page: string,
    private setup: AddonSetup,
    private on: { state?: (state: unknown) => void; stuck?: (stuck: boolean) => void } = {},
  ) {
    window.addEventListener('message', this.receive)
    // Never add allow-same-origin: it would let the page reach the app and freeze it.
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.srcdoc = wrap(page, sharpness(frame))
    this.unwatch = pace.watch(this.tellPace)
    if (on.stuck) this.timer = window.setInterval(this.check, PING_MS)
  }

  private check = () => {
    if (document.hidden) {
      this.answered = performance.now()
      return
    }
    this.on.stuck!(performance.now() - this.answered > PING_MS * 3)
    this.send({ type: 'ping' })
  }

  private tellPace = () => this.send({ type: 'pace', pace: pace.get() })

  private send(message: object, transfer: Transferable[] = []) {
    this.frame.contentWindow?.postMessage({ slides: 1, ...message }, '*', transfer)
  }

  private receive = ({ source, data }: MessageEvent) => {
    // Sandboxed frames all report the origin "null", so the window itself is the only proof.
    if (source !== this.frame.contentWindow || data?.slides !== 1) return
    this.answered = performance.now()
    if (data.type === 'ready') {
      const { params, state, file, kind } = this.setup
      const model = kind === 'model3d' && file ? bytes(file.data) : undefined
      this.send({ type: 'init', params, state, files: model ? { model } : {} }, model ? [model] : [])
      if (pace.get() !== 'run') this.tellPace()
      this.isReady()
    } else if (data.type === 'state') {
      const text = JSON.stringify(data.state)
      if (text && text.length <= MAX_STATE) this.on.state?.(JSON.parse(text))
    } else if (data.type === 'snapshotResult') {
      const url = typeof data.dataUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(data.dataUrl) ? data.dataUrl : undefined
      this.waiting.get(data.requestId)?.(url)
      this.waiting.delete(data.requestId)
    }
  }

  snapshot(): Promise<string | undefined> {
    const requestId = Math.random()
    return new Promise((done) => {
      this.waiting.set(requestId, done)
      this.send({ type: 'snapshot', requestId })
    })
  }

  stop() {
    clearInterval(this.timer)
    this.unwatch()
    window.removeEventListener('message', this.receive)
  }
}

const SETTLE_MS = 700
const GIVE_UP_MS = 4000

/** A picture of an add-on as it would look on its slide, for the PDF. */
export async function pictureOf(setup: AddonSetup, width: number, height: number): Promise<string | undefined> {
  const page = await pageFor(setup)
  if (!page) return undefined
  const frame = document.createElement('iframe')
  // Behind the app but inside the window: browsers slow down frames that are out of sight.
  frame.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;z-index:-1;border:0;pointer-events:none`
  const runner = new AddonRunner(frame, page, setup)
  document.body.append(frame)
  const wait = (ms: number) => new Promise<undefined>((done) => setTimeout(done, ms))
  try {
    return await Promise.race([
      runner.ready.then(() => wait(SETTLE_MS)).then(() => runner.snapshot()),
      wait(setup.kind === 'model3d' ? GIVE_UP_MS * 3 : GIVE_UP_MS),
    ])
  } finally {
    runner.stop()
    frame.remove()
  }
}
