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
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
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
