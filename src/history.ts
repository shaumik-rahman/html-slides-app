import { useMemo, useRef, useState } from 'react'

interface Entry<T> { value: T; where: number; step: number }

const LIMIT = 200

/** One undo stack for every kind of edit. `where` is the slide an edit was made on. */
export function useHistory<T>(first: T) {
  const [, redraw] = useState(0)
  const past = useRef<Entry<T>[]>([])
  const now = useRef<Entry<T>>({ value: first, where: 0, step: 0 })
  const future = useRef<Entry<T>[]>([])
  const count = useRef(0)
  const lastKey = useRef<string>(undefined)

  const actions = useMemo(() => {
    const changed = (key?: string) => {
      lastKey.current = key
      redraw((n) => n + 1)
    }
    return {
      /** The current value, also right after a change and before React has drawn it. */
      get: () => now.current.value,
      /** Edits in a row with the same key count as one step, such as holding an arrow key. */
      push(value: T, where: number, key?: string) {
        if (value === now.current.value) return
        if (!key || key !== lastKey.current) past.current = [...past.current, now.current].slice(-LIMIT)
        now.current = { value, where, step: ++count.current }
        future.current = []
        changed(key)
      },
      /** Change every step, past and future, without adding one. For what an add-on saves by itself. */
      amend(change: (value: T) => T) {
        const all = (list: Entry<T>[]) => list.map((e) => ({ ...e, value: change(e.value) }))
        past.current = all(past.current)
        future.current = all(future.current)
        now.current = { ...now.current, value: change(now.current.value) }
        redraw((n) => n + 1)
      },
      /** Returns the slide where the undone edit was made. */
      undo(): number | undefined {
        const before = past.current.pop()
        if (!before) return
        const { where } = now.current
        future.current.push(now.current)
        now.current = before
        changed()
        return where
      },
      redo(): number | undefined {
        const after = future.current.pop()
        if (!after) return
        past.current.push(now.current)
        now.current = after
        changed()
        return after.where
      },
    }
  }, [])

  return {
    ...actions,
    value: now.current.value,
    /** Goes up with every edit and back down with undo. */
    step: now.current.step,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  }
}

export type History<T> = ReturnType<typeof useHistory<T>>
