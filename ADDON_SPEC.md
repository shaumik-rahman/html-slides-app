# Simulation format, version 1

Instructions for the AI that writes a simulation for the slides app. The app runs the page inside a slide, in a closed frame.

## Output

Return one complete HTML file and nothing else. Put all CSS and JavaScript inside it. The page has no internet: scripts, fonts, styles or pictures from other websites do not load, and neither do `fetch` or `localStorage`.

## Rules

1. Fill the window: `html, body { height: 100%; margin: 0 }`. Read the size from `innerWidth` and `innerHeight`, and draw again on `resize`. Do not scroll.
2. It is used by touch on a large smart board and seen from across a room. Make buttons at least 56 px high, sliders at least 40 px high, and text at least 24 px. Put the controls at the top: while presenting, the app's own buttons lie over the bottom right of the slide.
3. Use Pointer Events (`pointerdown`, `pointermove`, `pointerup`) for dragging, with `touch-action: none` on what is dragged.
4. Label every quantity with its unit. Keep the physics correct, and write the formula used in a comment in the code.
5. Use `requestAnimationFrame` with the real time between frames, so the speed is the same on every screen. Offer Pause and Reset. While the teacher writes on the slide, the app holds back `requestAnimationFrame` and its clock, so do not move things with `setInterval` or `Date`. The app also sets `devicePixelRatio`: size the canvas by it and do not draw at a higher resolution.
6. Draw on a `<canvas>` or in inline SVG, so the app can take a picture of it for the PDF.
7. Use a dark background unless asked otherwise. For fonts write `font-family: Inter, "Noto Sans Bengali", "Nirmala UI", system-ui, sans-serif`. Write labels in the language asked for, in Unicode Bangla if it is Bangla.
8. Do not use `alert`, `confirm`, `prompt`, pop-up windows or links.

## Saving, optional

The app gives the page one object, `HtmlSlides`. Use it so that slider positions are kept in the deck. Check that it exists, so the page also runs by itself in a browser.

```html
<script>
if (window.HtmlSlides) {
  // Called once at the start. `state` is what was last saved, or undefined.
  HtmlSlides.start(({ params, state }) => { if (state) setSpeed(state.speed) })
}
// Call when the person lets go of a control, not on every frame. Plain data only.
function changed() { window.HtmlSlides?.save({ speed }) }
</script>
```

`HtmlSlides.snapshot(() => canvas.toDataURL('image/png'))` is only needed if the page is not drawn on a canvas or in SVG.
