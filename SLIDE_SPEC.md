# Slide format, version 1

Instructions for the AI that writes the slides. The app loads any deck that follows these rules, and rejects or repairs one that does not.

## Output

Return one complete HTML file and nothing else. It must contain no JavaScript, no `on...` attributes and no external files. Do not link to web fonts, scripts, stylesheets or images on other websites.

## Rules

1. Wrap all slides in `<main class="deck">`. Each slide is `<section class="slide" id="s1">`, 1920 × 1080 px.
2. Everything on a slide sits in a **block**: a direct child of the section with `class="block"`, a unique `id`, and a `data-type`.
3. Place every block with inline styles in px: `left`, `top`, `width`, and `height`. Leave `height` out for text blocks so they can grow.
4. Do not use flexbox, grid or normal flow to place blocks relative to each other. Inside a single block, any layout is fine.
5. Make each thing a person may want to move its own block. A title, a paragraph, an image and its caption are four blocks, not one.
6. Keep blocks within the slide, at least 60 px from the edges, and do not let text blocks overlap.
7. Body text is at least 32 px and titles at least 64 px, because slides are read from across a room.
8. Put shared styles in one `<style>` tag. Start every selector with `.deck`. Define colours and fonts as variables on `.deck`, not on `:root` or `body`.
9. IDs are permanent. When you revise a deck, keep the ID of every slide and block that still exists. Handwritten notes are attached to those IDs. Never reuse an old ID for something new.
10. Use only the fonts listed below. The app includes them, except Times New Roman, which Windows and macOS have, so they work without internet.
11. If an image has a `data-asset` attribute, the app is holding the real picture. Keep `src=""` and the `data-asset` value exactly as they are, and never invent a `data-asset` value yourself.

## Fonts

| Use | `font-family` |
|---|---|
| Sans-serif | `"Inter", "Noto Sans Bengali", sans-serif` |
| Serif | `"Source Serif 4", "Noto Serif Bengali", serif` |
| Code | `"JetBrains Mono", "Noto Sans Bengali", monospace` |
| Lecture body text | `"Times New Roman", "Kalpurush", "Noto Sans Bengali", serif` |
| Lecture headings | `"Times New Roman", "Hind Siliguri", "Noto Sans Bengali", serif`, with `font-weight` 600 or 700 |

Copy the whole `font-family` value, including the Bangla fonts, even for an English deck. Kalpurush has no bold, so do not make its Bangla text bold; use colour instead. Equations use their own font automatically.

## Bangla

- Write the deck in the language the user asks for. Set `lang="bn"` on `<html>` for a Bangla deck. In a mixed deck, set `lang="bn"` or `lang="en"` on any block that differs from the deck's language.
- Use Unicode Bangla only, never Bijoy or another older encoding.
- Bangla letters extend further above and below the line than Latin ones. Use a `line-height` of at least 1.3 for Bangla titles and 1.6 for Bangla body text, and leave extra room below.
- Do not use `letter-spacing`, italics or `text-transform` on Bangla.
- Keep numbers in one style within a deck: Bangla digits (১২৩) or Latin digits (123). Equations always use Latin digits.
- Keep Bangla out of `data-math` where you can. Put the explanation in its own text block. If a label is needed inside an equation, wrap it in `\text{...}`.

## Block types

| `data-type` | Contents |
|---|---|
| `text` | Headings, paragraphs, lists |
| `image` | One `<img>` with `alt`. If you have no image, use `src=""` and describe the wanted image in `alt` |
| `shape` | A box, line or panel, drawn with CSS or inline SVG |
| `chart` | Inline SVG with real text labels |
| `math` | Empty element with the LaTeX in `data-math`, e.g. `data-math="E = mc^2"`. The app draws it |
| `addon` | Empty element with `data-addon` and optional `data-params` (JSON) |

## Add-ons

| `data-addon` | `data-params` |
|---|---|
| `calculator` | A scientific calculator, a little more than twice as tall as wide, e.g. 256px by 544px. Optional: `{"angle":"deg"}` or `{"angle":"rad"}` |
| `model3d` | `{"describe":"cutaway of a centrifugal pump","autoRotate":true}`. Describe the model wanted; the user attaches the file in the app |
| `simulation` | `{"src":"gas-box"}` for the built-in one. For any other, `{"describe":"what it should show"}`; the user attaches it in the app |
| `phet` | `{"url":"https://phet.colorado.edu/sims/html/..."}`. Only if the user gives the address. Never make one up |

Use no other add-on names or parameters.

## Optional

- `data-step="1"`, `"2"` and so on: the block appears on that click. Without it, the block is visible from the start.
- `<aside class="notes">` inside a section: speaker notes, never shown on the slide.

## Example

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Ideal gases</title>
<style>
.deck { --bg: #10231f; --ink: #f4f1e8; --accent: #f2b84b; font-family: "Source Serif 4", "Noto Serif Bengali", serif; color: var(--ink); }
.deck .slide { position: relative; width: 1920px; height: 1080px; overflow: hidden; background: var(--bg); }
.deck .block { position: absolute; margin: 0; box-sizing: border-box; }
.deck .title { font-size: 96px; line-height: 1.05; }
.deck .body { font-size: 38px; line-height: 1.45; }
.deck .panel { background: #1b3a33; border-radius: 24px; }
.deck .equation { font-size: 88px; color: var(--accent); }
.deck .notes { display: none; }
</style>
</head>
<body>
<main class="deck">
  <section class="slide" id="s1">
    <h1 class="block title" id="s1-title" data-type="text"
        style="left:120px; top:110px; width:1200px">Pressure rises with temperature</h1>
    <p class="block body" id="s1-body" data-type="text"
       style="left:120px; top:380px; width:760px">Heat a sealed container and the molecules hit the walls harder and more often.</p>
    <div class="block panel" id="s1-panel" data-type="shape"
         style="left:980px; top:340px; width:820px; height:560px"></div>
    <div class="block equation" id="s1-eq" data-type="math" data-math="PV = nRT"
         style="left:1060px; top:540px; width:660px; height:140px" data-step="1"></div>
    <aside class="notes">Ask what happens if the volume can change.</aside>
  </section>

  <section class="slide" id="s2">
    <h1 class="block title" id="s2-title" data-type="text"
        style="left:120px; top:110px; width:1200px">Try it yourself</h1>
    <div class="block" id="s2-calc" data-type="addon" data-addon="calculator"
         style="left:240px; top:260px; width:380px; height:760px"></div>
    <div class="block" id="s2-sim" data-type="addon" data-addon="simulation"
         data-params='{"src":"gas-box"}'
         style="left:840px; top:300px; width:960px; height:680px"></div>
  </section>
</main>
</body>
</html>
```
