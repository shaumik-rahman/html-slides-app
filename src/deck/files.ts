/** Where a deck was opened from or last saved to. */
export interface FileSpot {
  name: string
  handle?: FileSystemFileHandle
  /** The file's own time stamp when the app last read or wrote it. */
  modified?: number
}

type Picker = (options: object) => Promise<FileSystemFileHandle[] | FileSystemFileHandle>
type AskingHandle = FileSystemFileHandle & {
  queryPermission(o: object): Promise<PermissionState>
  requestPermission(o: object): Promise<PermissionState>
}
const win = window as unknown as { showOpenFilePicker?: Picker; showSaveFilePicker?: Picker }
const HTML = { types: [{ description: 'Slide deck', accept: { 'text/html': ['.html', '.htm'] } }] }

const cancelled = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'

export const canPick = () => !!win.showOpenFilePicker

/** Returns undefined if the person closes the dialog. */
export async function pickFile(): Promise<{ file: File; handle: FileSystemFileHandle } | undefined> {
  try {
    const [handle] = (await win.showOpenFilePicker!(HTML)) as FileSystemFileHandle[]
    return { file: await handle.getFile(), handle }
  } catch (e) {
    if (cancelled(e)) return undefined
    throw e
  }
}

/** Save to the deck's own file, or ask for one. Returns undefined if the person says no. */
export async function saveFile(html: string, spot: FileSpot): Promise<FileSpot | undefined> {
  let { handle } = spot
  try {
    if (handle) {
      const asking = handle as AskingHandle
      const mode = { mode: 'readwrite' }
      if ((await asking.queryPermission(mode)) !== 'granted' && (await asking.requestPermission(mode)) !== 'granted') return undefined
      const onDisk = await handle.getFile().catch(() => undefined) // moved or deleted: ask for a new place
      if (!onDisk) handle = undefined
      else if (
        spot.modified !== undefined && onDisk.lastModified !== spot.modified &&
        !confirm(`"${handle.name}" was changed outside this app after you opened it. Replace it with this version?`)
      ) return undefined
    }
    if (!handle && !win.showSaveFilePicker) return download(html, spot)
    handle ??= (await win.showSaveFilePicker!({ ...HTML, suggestedName: spot.name })) as FileSystemFileHandle
    const out = await handle.createWritable()
    await out.write(html)
    await out.close()
    return { name: handle.name, handle, modified: (await handle.getFile()).lastModified }
  } catch (e) {
    if (cancelled(e)) return undefined
    throw e
  }
}

function download(html: string, spot: FileSpot): FileSpot {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
  link.download = spot.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  return spot
}

const MAX_WIDTH = 1920

/** Read a picture as a data URL, no wider than a slide. */
export async function readPicture(file: File): Promise<string> {
  const asIs = () =>
    new Promise<string>((done, fail) => {
      const reader = new FileReader()
      reader.onload = () => done(reader.result as string)
      reader.onerror = () => fail(reader.error)
      reader.readAsDataURL(file)
    })
  if (/svg|gif/.test(file.type)) return asIs()
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`"${file.name}" could not be read as a picture. Use a JPG, PNG, WebP, GIF or SVG file.`)
  })
  if (bitmap.width <= MAX_WIDTH && file.size < 1_000_000) return asIs()
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, MAX_WIDTH / bitmap.width)
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  // PNG and WebP may be see-through, which JPEG would turn black.
  return file.type === 'image/jpeg' ? canvas.toDataURL('image/jpeg', 0.88) : canvas.toDataURL('image/webp', 0.9)
}
