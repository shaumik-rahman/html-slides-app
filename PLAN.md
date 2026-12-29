# HTML slides app: build plan

A PowerPoint alternative. An AI writes the slides as HTML; this app edits, presents, annotates and exports them, and hosts add-ons.

**Who it is for:** Shaumik and colleagues, presenting from a Windows smart board. Claude or Gemini writes the decks, in Bangla, English or both.

## What we are building

**One web app, separate deck files, plug-in add-ons.**

| Part | What it is | Why it is separate |
|---|---|---|
| App | One static web app with an Edit mode and a Present mode | Editing and annotation share the same slide view, undo and save code |
| Deck | One `.html` file per presentation, following `SLIDE_SPEC.md` | Any AI can write it, and it stays small and portable |
| Add-on | One mini page per tool, shown in an iframe | A broken add-on cannot break the slides, and new ones need no change to the app |

The app is a set of static files on an HTTPS web address that colleagues open in a browser, with nothing to install. There is no account and no database: decks stay on the user's own computer or drive, and colleagues share a deck by sending its file. The AI step is copy and paste: the app copies the instructions, the user pastes the AI's HTML back.

## Fixed decisions

- **Stack:** Vite, TypeScript, React for panels and toolbars. The slide itself is plain DOM, never rendered by React.
- **Slide size:** always 1920 × 1080, scaled to the screen with one CSS transform. Store every position in slide pixels, never screen pixels.
- **Deck safety:** collect the deck's CSS first, then clean the HTML with DOMPurify. DOMPurify deletes a whole `<style>` tag for something as harmless as `<main>` in a comment.
- **Style isolation:** show the deck inside a Shadow DOM, so deck and app styles cannot affect each other. Rewrite `:root`, `html` and `body` selectors to `.deck` on import, because they match nothing useful there. Change the rules in place and keep the original CSS text for saving, because browsers lose values when they write rules back out. Load the KaTeX stylesheet inside the shadow root too. Selection handles and ink sit in layers outside it.
- **Fonts:** bundle the fonts listed in `SLIDE_SPEC.md` and register them on the main page, because `@font-face` does not work inside a Shadow DOM. Remove web font links on import and say so. A missing font would reflow text and shift it away from the ink.
- **Bangla:** Unicode text only, with Noto Sans Bengali and Noto Serif Bengali bundled next to the Latin fonts, and Hind Siliguri and Kalpurush for lecture decks. All are under the Open Font License. Times New Roman may not be bundled; Windows and macOS have it. Give KaTeX the same Bangla font as a fallback, because its own fonts have no Bangla letters. Text in the old Bijoy (non-Unicode) encoding turns into gibberish, so warn when pasted text looks like it.
- **Browser:** Chrome or Edge on Windows first. Saving in place uses the File System Access API; where that is missing, fall back to download.
- **Shared computers:** several colleagues may use the same smart board. Label autosaved copies with deck name and time, never open one without asking, and provide **Clear decks from this computer**.
- **Hosting:** Vercel for now, project `html-slides-app`, at https://html-slides-app.vercel.app. Every push to `main` in the private GitHub repository `shaumik-rahman/html-slides-app` publishes the site. Vercel builds with `npm run build` and serves `dist`.
- **Offline:** every library is bundled, and `sw.js` (written by `vite.config.ts`) keeps the whole app on the computer after the first visit. A new version loads when every open page is closed, or from the link on the home page.
- **Room for the teacher:** while presenting, two buttons move the slide left or right in steps of 5% of the screen. The slide shrinks just enough that nothing is cut off, and stays there until moved back.

| Need | Library |
|---|---|
| Smooth ink | `perfect-freehand` |
| Equations | `katex` |
| Calculator engine | Own reader in `addons/calculator/engine.js`: textbook entry, exact answers, no `eval` |
| 3D models | `@google/model-viewer` with `three` |
| HTML cleaning | `dompurify` |
| Tests | `playwright` |

Dragging, resizing, turning and snapping are our own code in `src/editor/`. `moveable` was planned, but it has had no release since 2023 and does not know about the Shadow DOM.

Check each library's current docs and licence when installing it.

## Folder layout

```
SLIDE_SPEC.md          format given to the AI
PLAN.md                this file
ADDON_SPEC.md          format given to the AI for simulations
src/App.tsx            home page, opening decks
src/DeckScreen.tsx     the editor screen: menus, saving, exports
src/deck/              load, clean, check, edit, merge, save, tidy
src/stage/             drawing slides, presenting, notes window
src/editor/            selection, handles, text editing, side panel
src/ink/               pen tools and stroke drawing
src/addons-host/       runs add-ons in closed frames
src/print/             PDF, and the file that opens without the app
src/history.ts         one shared undo stack
addons/<name>/         each add-on, built into one HTML file by scripts/build-addons.mjs
addons/_template/      starting point for new add-ons
samples/               test decks
tests/                 Playwright tests
```

Run it with `npm install`, then `npm run dev`. `npm test` builds the app and checks it in Chrome.

## How a deck stores extra data

Slides stay clean. Everything the app adds lives in one block at the end of the deck file:

```html
<script type="application/json" id="deck-data">
{
  "version": 1,
  "ink":    { "s1": [ { "tool": "pen", "color": "#e33", "size": 6, "points": [[120, 340, 0.5]] } ] },
  "addons": { "s2-calc": { "state": {}, "snapshot": "data:image/png;base64,..." } },
  "files":  { "s3-model": { "name": "pump.glb", "data": "base64..." } }
}
</script>
```

- Read this block before cleaning the HTML, because cleaning removes scripts.
- Escape `<` as `\u003c` when writing it.
- Ink is keyed by slide ID and add-on data by block ID, so both can be carried over when the AI revises a deck.
- `files` holds what the user attaches to an add-on: a GLB model or a simulation's HTML. Warn when a deck passes 20 MB.
- A blank board page is an ordinary slide with `data-board="true"`. It needs no special handling for ink or PDF.

## Sending slides to the AI and back

The AI never sees `deck-data` or image contents, so its reply never contains them. The app must put them back.

- **Copying out:** remove `deck-data`. Replace each embedded image with `src="" data-asset="img-…"`. The name is made from the picture itself, so the app needs no list to put it back. Include the deck's styles when copying one slide.
- **Pasting back:** restore images by their `data-asset` name. If the AI dropped or invented a name, show an image placeholder and list it.
- **Update this deck from AI:** match slides and blocks by ID, then carry over ink, add-on state and files. Keep blank board pages, which the AI may leave out, after the slide they followed.
- Before applying, show what was added, changed and removed. If a removed slide had ink, let the user keep that slide. If a changed slide has ink, mark it for checking, because the content under the ink may have moved.
- If the AI restyles one slide, that slide gets its own copy of the CSS with every selector limited to it, so the others keep their look.
- The whole update is one undo step.
- Duplicating a slide or block gives the copy new IDs, and copies its ink and add-on data to them.

## Add-on contract

Each add-on builds to one self-contained HTML file and runs through `srcdoc` in `<iframe sandbox="allow-scripts">`. It cannot reach the app or fetch app files, so the host passes in any data it needs, such as a 3D model as an ArrayBuffer.

`src/addons-host/bridge.js` is put at the start of every page. It handles the messages below, so an add-on only calls `HtmlSlides.start`, `HtmlSlides.save` and `HtmlSlides.snapshot`. It also takes a picture of any page drawn on a canvas or in SVG, and answers a regular check. If the answers stop, the app offers to start the add-on again. A content policy blocks all network access.

| Direction | Message | Purpose |
|---|---|---|
| add-on → host | `ready` | Loaded |
| host → add-on | `init` with `params`, `state`, `files` | Start or restore |
| add-on → host | `state` with `state` | Save this |
| host → add-on | `snapshot` with `requestId` | Request an image for the PDF |
| add-on → host | `snapshotResult` with `requestId`, `dataUrl` | PNG image |

The sandbox must never include `allow-same-origin`. Without it, desktop Chrome kept the app running while an add-on looped forever; a plain iframe froze the app.

Sandboxed frames report their origin as `"null"`, so check `event.source` against the known iframe instead. If no snapshot arrives within a few seconds, use a labelled placeholder.

An add-on can sit **on a slide** (saved, under the ink, printed) or **float** from the toolbar (above the ink, not printed).

---

## Phases

**Status:** all phases are built and pass the automatic checks (`npm test`, in Chrome). The checks still open need a person, the smart board or real decks.

### Phase 1: Load and present

- Load a deck by file picker, drag and drop, or pasting HTML.
- Clean and validate it. Measure each slide after rendering, to catch text that overflows the slide or overlaps other text. List problems in plain words, with a **Copy fix request** button that produces a message to paste back to the AI.
- **Copy AI instructions** button that copies `SLIDE_SPEC.md`.
- Present full screen: arrow keys, on-screen buttons, `data-step` reveals, slide thumbnails.
- Draw `data-math` blocks with KaTeX. Show placeholders for add-ons.
- Publish the app to its web address from the start, so every phase can be tried on the smart board.
- **Pen test page:** a bare page that draws strokes and shows the pointer type, pressure and contact size. It is throwaway; its purpose is to learn how the board reports pen, finger and palm before Phase 3.

**Done when**
- [x] The example in `SLIDE_SPEC.md` loads and presents correctly at 1366 × 768 and 3840 × 2160.
- [x] A deck containing a script or an `onclick` loads with both removed and its styling intact.
- [x] Deck styles do not change the app's toolbar, and app styles do not change the slide.
- [ ] **Three or four real decks, from both Claude and Gemini and at least one in Bangla, load without manual repair.** If they do not, fix `SLIDE_SPEC.md` before going on. Everything later depends on this.
- [ ] Bangla conjuncts (যুক্তবর্ণ) such as ক্ষু, দ্ধি and র্থী draw correctly on the smart board with the internet off once the page is open, and vowel signs are not cut off or touching the line above.
- [ ] The pen test page has been tried on the smart board with pen, finger and palm, and the results are written into this file.

### Phase 2: Essential editing and save

The edits needed to fix a deck before class. The rest are in Phase 5.

- Click to select. Drag, resize, nudge with arrow keys, delete.
- Double-click to edit text. Paste as plain text. Bold and italic.
- Bangla typing with the Windows Bangla keyboard and Avro. Do not save, undo or re-render in the middle of composing a letter.
- Replace an image. Shrink to 1920 px wide and embed in the file.
- Slides: add, duplicate, delete, reorder.
- One undo stack for everything, ink included.
- Autosave to IndexedDB, and save to the original file.
- **Update this deck from AI**, **Copy slide for AI** and **Replace slide from AI**, as described above.

**Done when**
- [x] At any zoom level, a dragged block stays under the pointer.
- [x] Save, reload and compare: every position and text is identical.
- [x] Twenty mixed edits followed by twenty undos restore the original deck.
- [ ] A Bangla sentence typed with each keyboard is stored exactly as typed, and undo never leaves a broken letter. (Passes with simulated input; try Avro and the Windows keyboard on the board.)
- [x] A slide with a large photo copies to the AI as a short message, and the photo is back after pasting the reply.

### Phase 3: Annotate

- Tools: pen, highlighter, eraser (whole strokes or only the part rubbed, adjustable size), timer, line, arrow, rectangle, ellipse, laser pointer (never saved).
- Draw the live stroke on a canvas for speed, then store it as an SVG path in slide coordinates.
- Use Pointer Events with `getCoalescedEvents()` and `touch-action: none`.
- Follow what the pen test page showed. Many smart boards report a pen as touch, so unless the test says otherwise, let fingers draw by default. After a real pen is detected, ignore touch while drawing.
- A clear switch between **Pointer** (use add-ons, change slides) and **Pen** (draw over everything).
- Insert a blank board page: white, black, grid or lined.
- Clear slide, hide ink, undo.
- Toolbar buttons at least 56 px, and a toolbar that can move to either side of the board.

**Done when**
- [x] Ink stays in exactly the same place on the slide after resizing the window and after reloading.
- [ ] It has been tried on the actual smart board, with pen, finger and palm.
- [x] After **Update this deck from AI**, ink on slides that kept their IDs is still there, and ink on removed slides is offered back, not lost.

### Phase 4: PDF export

- A print view with every slide on its own page: `@page { size: 1920px 1080px; margin: 0 }` and `print-color-adjust: exact`.
- Show all `data-step` blocks. Ink prints as SVG on top. Add-ons print as labelled placeholders until Phase 6.
- Options: with or without ink, with or without board pages, slide range.
- Wait for fonts and images before calling `window.print()`.

**Done when**
- [x] Page count matches slide count, with no blank pages.
- [x] English slide text can be selected and searched in the PDF.
- [x] In Safari the app makes the PDF itself (`src/print/pdf.ts`), because Safari prints on A4 whatever page size is asked for. Its pages are pictures, so their text cannot be selected.
- [ ] Bangla looks correct on every page, using the bundled fonts. Searching or copying Bangla from the PDF is not promised: in a Chrome test, stray spaces appeared inside words such as ক্ষুদ্র.
- [x] Ink lines up with the slide content exactly.

### Phase 5: Full editing

- Shift-click, or draw a box, to select several. Rotate. Snap to slide centre and other blocks.
- Superscript and subscript.
- Property panel: font, size, colour, alignment, exact X / Y / W / H, layer order, duplicate.
- Add new text, shape and image blocks. Paste or drop images.
- Double-click an equation to edit its LaTeX.

**Done when**
- [x] The Phase 2 checks still pass with several blocks selected and with rotated blocks.
- [x] Every property panel change can be undone.

### Phase 6: Add-ons

Build the host and `_template` first, then one add-on at a time. Then replace the PDF placeholders with snapshots, and make printing wait for them.

1. **Calculator:** laid out and typed like the scientific calculators students use: fractions and roots as written, exact answers, and modes for complex numbers, base-N, matrices, vectors, statistics, tables and equations. No brand names. Never `eval`.
2. **3D model:** the user attaches a GLB file, which is saved in the deck; rotate, zoom, auto-rotate. Start with GLB files that are not Draco-compressed, because Draco makes the viewer download a decoder.
3. **Simulation:** runs one self-contained HTML file. Write a short `ADDON_SPEC.md` so an AI can produce simulations to order. Build `gas-box` as the first example.
4. **PhET (optional):** embed by web address in a normal iframe. The app cannot take a snapshot of another website, so let the user add a screenshot for the PDF. Needs internet. Terms depend on the simulation's date: those released before 29 March 2026 are CC BY 4.0, with attribution shown. Check newer ones at https://phet.colorado.edu/en/licensing

**Done when**
- [x] An add-on that crashes or loops forever does not lose slide or ink data.
- [x] Add-on state survives save and reload.
- [x] Every built-in add-on appears in the PDF as an image. PhET is the exception: the user adds a picture.

### Phase 7: Finish

- Install as an app (PWA) and work fully offline.
- **One file for everywhere:** every saved deck carries a player (`src/player.ts`) with its fonts and add-ons, so the same file opens in the app, in any browser and in an LMS frame. All of it is marked `data-player`, and the app drops it on opening. `node scripts/portable.mjs deck.html` adds it to a deck that a script wrote.
- **Export a copy to share:** the same kind of file with only the chosen slides, without speaker notes, with or without the writing.
- **Tidy a free-form deck:** measure each element of a deck that ignores the spec and convert it to positioned blocks.
- Presenter view with notes and timer in a second window.

**Done when**
- [x] After one visit, the app opens, presents and runs add-ons with the internet off.
- [x] A saved or exported file opens by itself with steps, equations, writing and working simulations, also on a phone and in a frame of another site.
- [x] A free-form deck keeps its look after tidying, and every piece can be moved.
- [ ] The notes window works with the smart board as a second screen.

### After the first smart board test

- Simulations draw at the board's real sharpness, slow down while a writing tool is on, and wait while the pen is down.
- A touch whose end is lost no longer stops the tools. After a real pen, touches are ignored for 3 seconds, not for the whole show.
- A palm swipe erases, and its size can be measured for each board (eraser menu).
- Geometry box: ruler, two set squares, protractor, compass and pencil. The pen follows their edges. 1 cm is 60 slide pixels on all of them.
- Pressing the chosen pen, pencil or highlighter again opens thickness and line type.
- The Udvash logo is at the top right of the app. In a show it hides when the slide has something in that corner.

**Done when**
- [ ] A lesson with a simulation runs on the board without lag or stopped tools.
- [ ] The palm works on the board.

## Still to decide

- **Smart board:** make and model, and whether its Chrome or Edge is up to date.

## Left out for now

Live collaboration, accounts, cloud storage, PowerPoint import and export, an animation timeline, and calling an AI directly from the app. Each is a project of its own, and nothing above blocks adding them later.
