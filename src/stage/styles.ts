export const SLIDE_W = 1920
export const SLIDE_H = 1080

// Defaults a deck may override. :where() keeps them weaker than any rule of the deck.
export const baseText = `
  :host { all: initial; display: block; }
  :where(.deck) { font-family: "Inter", "Noto Sans Bengali", sans-serif; }
  :where(.slide) { background: #fff; }
  :where(.block) { margin: 0; box-sizing: border-box; }
  :where([data-type="math"]) { text-align: center; }
  .app-placeholder {
    width: 100%; height: 100%; min-height: 120px; box-sizing: border-box; padding: 32px;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
    border: 4px dashed currentColor; border-radius: 16px; opacity: .65; text-align: center;
    font: 400 32px/1.6 "Inter", "Noto Sans Bengali", sans-serif;
  }
  .app-placeholder b { font-size: 40px; }
`

// Rules a deck may not break, whatever its own CSS says.
export const guardText = `
  .deck {
    display: block !important; position: relative !important; margin: 0 !important; padding: 0 !important;
    width: ${SLIDE_W}px !important; height: ${SLIDE_H}px !important; min-height: 0 !important;
    max-width: none !important; transform: none !important; overflow: hidden !important;
  }
  .slide {
    position: absolute !important; inset: 0 !important; margin: 0 !important;
    width: ${SLIDE_W}px !important; height: ${SLIDE_H}px !important; min-height: 0 !important;
    max-width: none !important; box-sizing: border-box !important; overflow: hidden !important;
    transform: none !important; opacity: 1 !important; visibility: inherit !important;
  }
  .slide[data-app-show] { display: block !important; }
  .slide[data-app-off] { display: none !important; }
  .slide > .block { position: absolute !important; pointer-events: auto !important; }
  [data-app-live] > .app-placeholder { visibility: hidden; }
  .notes { display: none !important; }
  [data-app-gone] { display: none !important; }
  [contenteditable="true"] { user-select: text; cursor: text; outline: none; }
  [data-app-wait] { visibility: hidden !important; }
  .katex-display { margin: 0 !important; text-align: inherit !important; }
  .katex-display > .katex { text-align: inherit !important; }
  .katex .brahmic_fallback { font-family: "Noto Serif Bengali", serif !important; }
`
