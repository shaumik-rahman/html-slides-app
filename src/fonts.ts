// Every font a deck may use (see SLIDE_SPEC.md), registered on the page itself
// because @font-face has no effect inside a Shadow DOM.
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-400-italic.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/inter/greek-400.css'
import '@fontsource/inter/greek-700.css'
import '@fontsource/source-serif-4/latin-400.css'
import '@fontsource/source-serif-4/latin-400-italic.css'
import '@fontsource/source-serif-4/latin-700.css'
import '@fontsource/source-serif-4/greek-400.css'
import '@fontsource/source-serif-4/greek-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-700.css'
import '@fontsource/noto-sans-bengali/bengali-400.css'
import '@fontsource/noto-sans-bengali/bengali-700.css'
import '@fontsource/noto-serif-bengali/bengali-400.css'
import '@fontsource/noto-serif-bengali/bengali-700.css'
import 'katex/dist/katex.min.css'

export const DECK_FONTS = [
  'Inter', 'Source Serif 4', 'JetBrains Mono', 'Noto Sans Bengali', 'Noto Serif Bengali',
]

/** Fetch every font now, so a deck opened after the internet drops still looks right. */
export const fontsReady = Promise.allSettled([...document.fonts].map((f) => f.load()))
