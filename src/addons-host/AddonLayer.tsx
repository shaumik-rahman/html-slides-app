import { useEffect, useMemo, useRef, useState } from 'react'
import { blocksOf, type Deck } from '../deck/load'
import { ADDON_NAMES } from '../stage/stage'
import { Icon } from '../ui'
import { AddonRunner, type AddonSetup, canRun, pageFor, phetUrl } from './runner'

export function setupOf(deck: Deck, block: HTMLElement): AddonSetup {
  let params = {}
  try {
    params = JSON.parse(block.dataset.params ?? '{}') ?? {}
  } catch { /* already reported when the deck was loaded */ }
  return {
    kind: block.dataset.addon ?? '', params,
    state: deck.data.addons[block.id]?.state, file: deck.data.files[block.id],
  }
}

export function AddonFrame({ setup, onState }: { setup: AddonSetup; onState?: (state: unknown) => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [page, setPage] = useState<string>()
  const [stuck, setStuck] = useState(false)
  const [round, setRound] = useState(0)
  const latest = useRef({ setup, onState })
  latest.current = { setup, onState }
  const { kind, file } = setup
  const params = JSON.stringify(setup.params)
  const phet = kind === 'phet' ? phetUrl(setup.params.url) : undefined

  useEffect(() => {
    let current = true
    pageFor(latest.current.setup).then((p) => { if (current) setPage(p) }, () => {})
    return () => { current = false }
  }, [kind, params, file])

  useEffect(() => {
    if (!page) return
    // The state is read only here: what the add-on saves must not start it again.
    const runner = new AddonRunner(frame.current!, page, latest.current.setup, {
      state: (state) => latest.current.onState?.(state),
      stuck: setStuck,
    })
    return () => runner.stop()
  }, [page, params, round])

  if (phet) {
    return (
      <>
        <iframe title={ADDON_NAMES.phet} src={phet} sandbox="allow-scripts allow-same-origin allow-popups" allow="fullscreen" />
        <p className="credit">PhET Interactive Simulations, University of Colorado Boulder, https://phet.colorado.edu</p>
      </>
    )
  }
  if (!page) return null
  return (
    <>
      <iframe key={round} ref={frame} title={ADDON_NAMES[kind]} />
      {stuck && (
        <div className="stuck">
          <p>This {(ADDON_NAMES[kind] ?? 'add-on').toLowerCase()} stopped responding. Your slides and writing are safe.</p>
          <button onClick={() => { setStuck(false); setRound((r) => r + 1) }}>Start it again</button>
        </div>
      )}
    </>
  )
}

interface Props {
  deck: Deck
  index: number
  onState: (id: string, state: unknown) => void
  /** Show a tab to move each one by, because the add-on itself takes the pointer. */
  movable?: boolean
}

function useAddons(deck: Deck, index: number) {
  const slide = deck.slides[index]
  return useMemo(() => blocksOf(slide).filter((b) => b.dataset.type === 'addon'), [slide])
}

/** While a writing tool is on, the writing covers the add-ons. A button on each gives the pointer back. */
export function AddonHands({ deck, index, onUse }: { deck: Deck; index: number; onUse: () => void }) {
  return useAddons(deck, index).filter((block) => canRun(setupOf(deck, block))).map((block) => (
    <div className="hand" data-for={block.id} data-runs="true" key={block.id} hidden>
      <button onClick={onUse} aria-label="Use this" title="Use this"><Icon name="finger" /></button>
    </div>
  ))
}

/** The add-ons of one slide, running. `placeAddons` puts them over their blocks. */
export function AddonLayer({ deck, index, onState, movable }: Props) {
  const blocks = useAddons(deck, index)
  return blocks.map((block) => (
    <div className="addon" data-for={block.id} data-runs={canRun(setupOf(deck, block))} key={block.id} hidden>
      <AddonFrame setup={setupOf(deck, block)} onState={(state) => onState(block.id, state)} />
      {movable && canRun(setupOf(deck, block)) && <div className="tab"><Icon name="move" />Move</div>}
    </div>
  ))
}
