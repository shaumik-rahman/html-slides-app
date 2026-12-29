import { AddonRunner, type AddonSetup } from './runner'

/** An add-on page that comes with the app. */
export async function ownPage(name: string): Promise<string> {
  if (name === 'calculator') return (await import('./built/calculator.html?raw')).default
  if (name === 'model3d') return (await import('./built/model3d.html?raw')).default
  return (await import('./built/gas-box.html?raw')).default
}

/** The page to run, or undefined while something still has to be attached. */
export async function pageFor({ kind, params, file }: AddonSetup): Promise<string | undefined> {
  if (kind === 'calculator') return ownPage(kind)
  if (kind === 'model3d') return file && ownPage(kind)
  if (kind === 'simulation') {
    if (file) return file.data
    if (params.src === 'gas-box') return ownPage('gas-box')
  }
  return undefined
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
