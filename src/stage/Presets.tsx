import { useState } from 'react'
import { Icon } from '../ui'

/** The colours and line widths a teacher picks from. Kept on this computer. */
export interface Presets { colors: string[]; widths: number[] }

const COUNT = 5
const WIDTH_MAX = 60
export const USUAL: Presets = { colors: ['#e5383b', '#3a86ff', '#2bb673', '#ffd60a', '#ffffff'], widths: [2, 4, 8, 16, 28] }

/** What a preset can be changed to with one touch. */
export const COLORS: Record<string, string> = {
  '#e5383b': 'Red', '#ff8c1a': 'Orange', '#ffd60a': 'Yellow', '#a4de02': 'Lime', '#2bb673': 'Green', '#14b8a6': 'Teal',
  '#22d3ee': 'Sky', '#3a86ff': 'Blue', '#1e40af': 'Navy', '#8b5cf6': 'Purple', '#d946ef': 'Magenta', '#ff6fa8': 'Pink',
  '#ffc9a3': 'Peach', '#92400e': 'Brown', '#ffffff': 'White', '#cbd5e1': 'Light grey', '#64748b': 'Grey', '#111111': 'Black',
}
export const nameOf = (color: string) => COLORS[color] ?? color

export function readPresets(): Presets {
  try {
    const { colors, widths } = JSON.parse(localStorage.getItem('presets') ?? '') as Presets
    if (
      colors.length === COUNT && colors.every((c) => /^#[0-9a-f]{6}$/i.test(c)) &&
      widths.length === COUNT && widths.every((w) => w >= 1 && w <= WIDTH_MAX)
    ) return { colors, widths }
  } catch { /* nothing kept yet */ }
  return USUAL
}

interface Props {
  presets: Presets
  onPresets: (presets: Presets) => void
  color: string
  size: number
  onColor: (color: string) => void
  onSize: (size: number) => void
  /** Wraps what a button does, to give the focus back to the show. */
  tap: (action: () => void) => () => void
}

/** Five colours and five widths. With the pencil button on, the one that is touched can be changed. */
export function PresetPicker({ presets, onPresets, color, size, onColor, onSize, tap }: Props) {
  const [editing, setEditing] = useState<{ row: 'colors' | 'widths'; at: number }>()
  const { colors, widths } = presets
  const put = <T,>(list: T[], v: T) => list.with(editing!.at, v)
  const setColor = (c: string) => { onPresets({ ...presets, colors: put(colors, c) }); onColor(c) }
  const setWidth = (w: number) => { onPresets({ ...presets, widths: put(widths, w) }); onSize(w) }
  const isAt = (row: 'colors' | 'widths', at: number) => editing?.row === row && editing.at === at
  // Two presets can hold the same value. Only one of them is pressed then.
  const chosen = { colors: editing?.row === 'colors' ? editing.at : colors.indexOf(color), widths: editing?.row === 'widths' ? editing.at : widths.indexOf(size) }
  return (
    <>
      <div className="lines">
        {colors.map((c, i) => (
          <button
            key={i} aria-label={`Colour ${i + 1}: ${nameOf(c)}`} title={nameOf(c)} aria-pressed={chosen.colors === i} data-editing={isAt('colors', i) || undefined}
            onClick={tap(() => { onColor(c); if (editing) setEditing({ row: 'colors', at: i }) })}
          ><i className="dot" style={{ background: c }} /></button>
        ))}
      </div>
      <div className="lines">
        {widths.map((w, i) => (
          <button
            key={i} aria-label={`Width ${i + 1}: ${w}`} title={`${w}`} aria-pressed={chosen.widths === i} data-editing={isAt('widths', i) || undefined}
            onClick={tap(() => { onSize(w); if (editing) setEditing({ row: 'widths', at: i }) })}
          ><i className="weight" style={{ height: Math.min(w, 40) }} /></button>
        ))}
      </div>
      <div className="lines">
        <button
          aria-label="Change these presets" title="Change these presets" aria-pressed={!!editing}
          onClick={tap(() => {
            if (editing) return setEditing(undefined)
            const at = Math.max(0, colors.indexOf(color))
            onColor(colors[at])
            setEditing({ row: 'colors', at })
          })}
        ><Icon name="sliders" /></button>
      </div>
      {editing?.row === 'colors' && (
        <div className="dots">
          {Object.entries(COLORS).map(([c, name]) => (
            <button key={c} aria-label={name} title={name} aria-pressed={colors[editing.at] === c} onClick={tap(() => setColor(c))}><i className="dot" style={{ background: c }} /></button>
          ))}
          <label className="any" title="Any other colour" aria-pressed={!(colors[editing.at] in COLORS)}>
            <input type="color" value={colors[editing.at]} aria-label="Any other colour" onChange={(e) => setColor(e.target.value)} />
          </label>
        </div>
      )}
      {editing?.row === 'widths' && (
        <div className="eraser-size">
          <i style={{ width: 6 }} />
          <input type="range" min={1} max={WIDTH_MAX} value={widths[editing.at]} aria-label="Line width" onChange={(e) => setWidth(Number(e.target.value))} />
          <i style={{ width: 26 }} />
        </div>
      )}
    </>
  )
}
