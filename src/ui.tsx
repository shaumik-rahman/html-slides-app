import { type ReactNode, useEffect, useRef, useState } from 'react'

const PATHS = {
  tools: 'M3 21l3-9 9-9 6 6-9 9zM3 21l5-5',
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18',
  roomLeft: 'M10 5h11v14H10zM2 12h5M5 9.5L7.500 12 5 14.500', roomRight: 'M3 5h11v14H3zM22 12h-5M19 9.500L16.500 12l2.500 2.500',
  pointer: 'M6 3l13 8-6 1.5L10 19z', pen: 'M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4',
  highlighter: 'M4 21h16M7 17l-1-4 9-9 5 5-9 9zM11 8l5 5', eraser: 'M9 20h11M4 14l9-9 7 7-8 8H9zM8.5 9.5l7 7',
  shapes: 'M3 4h9v9H3zM16 21a5 5 0 1 0 0-10 5 5 0 0 0 0 10z', undo: 'M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3', board: 'M3 4h18v13H3zM8 21l4-4 4 4M12 8v5M9.500 10.500h5',
  more: 'M5 12h.01M12 12h.01M19 12h.01', up: 'M5 15l7-7 7 7', down: 'M5 9l7 7 7-7', plus: 'M12 5v14M5 12h14',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', restart: 'M5 12a7 7 0 1 0 2.500-5.400M4 4v5h5',
  minus: 'M5 12h14', corner: 'M20 8v12H8M20 14l-6 6', line: 'M5 19L19 5', arrow: 'M5 19L19 5M10 5h9v9', rect: 'M4 6h16v12H4z', ellipse: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z',
  laser: 'M12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2 2M16.400 16.400l2 2M18.400 5.600l-2 2M7.600 16.400l-2 2',
  clear: 'M3 8c2-4 4-4 5-1s2 3 4-1 4-2 3 1M13 14l7 7M20 14l-7 7', eye: 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff: 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 21L20 3',
  calculator: 'M6 3h12v18H6zM9 6.500h6M9 11h.01M12 11h.01M15 11h.01M9 14.500h.01M12 14.500h.01M15 14.500h.01M9 18h.01M12 18h3', timer: 'M12 6a7.500 7.500 0 1 0 0 15 7.500 7.500 0 0 0 0-15zM12 10v4l2.500 1.500M10 3h4',
  finger: 'M9 12V5a1.800 1.800 0 0 1 3.600 0v6l5 1c1.400.300 2 1.200 1.800 2.600L18.500 21h-8L6 15.500c-1-1.500.800-3 2-1.800z', toLeft: 'M4 4v16M20 12H9M13 8l-4 4 4 4', toRight: 'M20 4v16M4 12h11M11 8l4 4-4 4',
  pencil: 'M12 3l4 6v12H8V9zM8 9h8M12 3v2.500', geometry: 'M3 20V5l15 15zM7 16v-3l3 3zM14 4h6v6', ruler: 'M2 8h20v8H2zM6 8v3M10 8v4M14 8v3M18 8v4',
  square45: 'M4 20V4l16 16zM8 16v-3l3 3z', square30: 'M2 19V8l20 11zM5 16v-3l5 3z', protractor: 'M2 18a10 10 0 0 1 20 0zM8 18a4 4 0 0 1 8 0M12 8v2.500M5.500 11l1.500 1.500M18.500 11L17 12.500',
  compass: 'M12 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM11 6L6 20M13 6l5 14M4 13c5 4 11 4 16 0', resize: 'M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4',
  palm: 'M7 12V6a1.500 1.500 0 0 1 3 0V4a1.500 1.500 0 0 1 3 0v1a1.500 1.500 0 0 1 3 0v3a1.500 1.500 0 0 1 3 0v7c0 4-2.500 6.500-6 6.500S8 20 6.500 18L4 14c-.700-1.500 1-2.600 2-1.500zM10 6v5M13 5v6M16 8v3',
  palmSize: 'M9 13V8a1.200 1.200 0 0 1 2.400 0V7a1.200 1.200 0 0 1 2.400 0v1a1.200 1.200 0 0 1 2.400 0v6c0 3-1.700 4.500-4 4.500S9 17.500 8 16l-1.300-2.300c-.500-1 .800-1.700 1.500-.900zM3 7V3h4M21 7V3h-4M3 17v4h4M21 17v4h-4',
  eraseStroke: 'M3 19c3-9 6-9 7-4s4 4 6-2M16 4l5 5M21 4l-5 5', erasePixel: 'M3 16h5M16 16h5M12 11.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9z', resizeDown: 'M5 5l14 14M5 11V5h6M19 13v6h-6', resizeUp: 'M19 5L5 19M13 5h6v6M11 19H5v-6',
  select: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M8 14c2-6 4-6 4-2s2 3 4-2', sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
}
export type IconName = keyof typeof PATHS

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" data-name={name} viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
)

export interface MenuItem {
  name: string
  /** Shown at the right, such as a key to press. */
  hint?: string
  act: () => void
  disabled?: boolean
}

/** A button that opens a short list. A null entry draws a line. */
export function Menu({ label, name, items, className }: {
  label: ReactNode
  /** Spoken name, for a button that shows only an icon. */
  name?: string
  items: (MenuItem | null)[]
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useDismiss(root, open, () => setOpen(false))
  return (
    <div className={`menu ${className ?? ''}`} ref={root}>
      <button aria-haspopup="menu" aria-expanded={open} aria-label={name} title={name} onClick={() => setOpen(!open)}>{label}</button>
      {open && (
        <div role="menu">
          {items.map((item, i) =>
            item ? (
              <button key={i} role="menuitem" disabled={item.disabled} onClick={() => { setOpen(false); item.act() }}>
                {item.name}{item.hint && <kbd>{item.hint}</kbd>}
              </button>
            ) : <hr key={i} />,
          )}
        </div>
      )}
    </div>
  )
}

/** Close something when the person presses Escape or touches anything else. */
export function useDismiss(root: { current: HTMLElement | null }, open: boolean, close: () => void) {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!open) return
    const press = (e: Event) => { if (!e.composedPath().includes(root.current!)) latest.current() }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      e.preventDefault()
      latest.current()
    }
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('keydown', key, true)
    }
  }, [open, root])
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current!.showModal(), [])
  return (
    <dialog ref={dialog} onClose={onClose} aria-label={title}>
      <h2>{title}</h2>
      {children}
    </dialog>
  )
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function CopyButton({ text, children }: { text: string | (() => string); children: string }) {
  const [state, setState] = useState('')
  const copy = async () => {
    setState((await copyText(typeof text === 'string' ? text : text())) ? 'Copied' : 'Copying was blocked')
    setTimeout(() => setState(''), 2000)
  }
  return <button onClick={copy} aria-live="polite">{state || children}</button>
}

/** Ask for one file. Resolves to undefined if the person closes the dialog. */
export function askFile(accept: string): Promise<File | undefined> {
  return new Promise((done) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => done(input.files?.[0])
    input.oncancel = () => done(undefined)
    input.click()
  })
}

/** True where letters belong to a text field, not to the app's own keys. */
export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.matches('textarea, select, input:not([type=checkbox], [type=radio], [type=color], [type=range]), [contenteditable="true"]')
