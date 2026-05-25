# AI Canvas Tutor — Working agreement for Claude

You are helping iterate on a Next.js (App Router) web app that turns Excalidraw
into an AI-assisted STEM tutor. A student picks a topic, gets a generated
maths/physics/etc. question, solves it on an infinite pen-friendly canvas,
and a reasoning model periodically OCRs and audits their working in the
background — drawing red highlights and arrows directly onto the canvas
when it spots a concrete mistake. Dark mode, gridlines, and a curated
floating colour-wheel are all part of the study UX.

The two non-negotiable goals are **aesthetic polish for student
experience** and **disciplined, minimal AI spend**. Every change must
serve both.

## Where things live

- [`app/page.js`](app/page.js) — the entire client. Excalidraw canvas, right
  rail, slide-in panels (chat / debug / menu), AI feedback overlays,
  OCR/clustering pipeline, periodic auditor, colour-wheel picker, dark-mode
  handling. It is intentionally one file; read it before assuming
  structure.
- [`app/api/tutor/route.js`](app/api/tutor/route.js) — question generator
  (OpenAI). Returns `{ topic, problemLatex, finalAnswer }`.
- [`app/api/vision-ocr/route.js`](app/api/vision-ocr/route.js) — Gemini
  vision OCR. Reads handwriting → LaTeX. Supports a segmented mode that
  reads multiple `Part N` crops in one call.
- [`app/api/answer-check/route.js`](app/api/answer-check/route.js) — text
  grader (Gemini). Three modes that share a model-cascade fallback:
  `ambiguity` (default — final-answer match check), `working_check`
  (per-cluster step audit), `full_audit` (30-second whole-page audit).
- **Dark mode + colours**: Excalidraw's `.theme--dark canvas` rule
  applies a `filter: invert(93%) hue-rotate(180deg)` that modulates
  every stored stroke colour. We **explicitly disable** that filter
  (CSS override in the global `<style jsx global>` block) so that
  user-picked custom colours render literally and don't shift between
  themes. The only thing that should change on theme toggle is the
  "Intelligent Contrast" ink — when a new element appears while
  `useDefaultInkRef.current === true`, `handleSceneChange` records its
  id in the in-memory `intelligentInkIdsRef` Set (no `customData`, no
  `api.updateScene` — that would race Excalidraw's in-progress
  freedraw reference and collapse the stroke into a single point). A
  `useEffect` on `isDarkMode` walks elements whose ids are in that Set
  and flips their strokeColor between `#1e1e1e` (light theme) and
  `#ffffff` (dark theme), and also resets `currentItemStrokeColor` so
  subsequent intelligent-ink strokes pick up the right shade. Never
  mass-remap untagged elements; that fights the user's deliberate
  colour choices.

## Aesthetic standards

This is a tool students will spend hours inside. Every surface must look
calm, modern, and considered.

- Match the existing visual language: IBM Plex Sans + Mono, 14px / 16px
  type, 10–16px radii, soft shadows, the `#4F7FFF → #06B6D4` brand
  gradient for primary actions, monochrome rail icons.
- Pull colours from the existing `LIGHT_THEME` / `DARK_THEME` token
  objects in `app/page.js`. Don't hardcode greys, borders, or shadows.
- Animations are short (≤ 0.3s) and meaningful — never decorative. Reuse
  `anim-slide-down`, `anim-fade-up`, `anim-correct`, `spinOnce` from the
  global `<style jsx global>` block.
- Both themes are first-class. Anything you build must look right in light
  AND dark; check both before reporting done.
- Never expose half-built UI to the student. If a slot is incomplete or
  there's nothing to show, hide it entirely — empty placeholders erode
  trust in a tutoring product.
- The right rail is the only top-level navigation. Avoid adding more
  global chrome.

## API + cost discipline

The API surface is small on purpose. Before adding or changing any AI
call, apply these rules in order:

1. **Try logic first.** Most "AI" tasks are actually normalisation,
   regex, hashing, or geometry in disguise. The ambiguity check is the
   canonical example: `toComparableMathString` strips LaTeX noise so the
   vast majority of correct answers never touch the API at all. If a
   feature can be built without an AI call, build it that way.
2. **Pick the cheapest model that works.** The existing pattern cascades
   `gemini-3.1-flash-lite` → `gemini-2.0-flash` → `gemini-2.5-flash` and
   stops at the first success. Keep that pattern for new calls.
3. **Cheap model first, expensive model only on miss.** When a check
   has two tiers (e.g. literal string match → AI tiebreaker), do the
   literal match in JS, only call the model if it fails. Never call the
   model first.
4. **Tightly scoped prompts.** Strict JSON output. Small
   `maxOutputTokens`. Explicit "stay silent unless flagged" instructions
   so the model returns empty strings most of the time. See the
   `full_audit` and `working_check` prompts for the tone.
5. **No redundant calls.** OCR is the expensive step. Dedupe by cluster
   signature, gate on `periodicStrokeCounterRef`, and skip when the
   canvas hasn't changed enough. Do not re-OCR what we already have.
6. **Send the AI only what it needs.** Crop to the relevant cluster
   instead of the whole canvas. If you can hand the model a label
   (`Part 2`) and look the coordinates up client-side, do that instead
   of asking the model for coordinates.
7. **Localisation belongs in the client.** When an audit flags a mistake,
   the API returns a part label; the client looks up the bounds, draws
   the red highlight and arrow into the canvas, and binds the
   dismissal. Never round-trip graphics through the API.
8. **OCR sees pure black-on-white.** Every `exportToBlob` call goes
   through `ocrSafeElements(...)` and forces `theme:"light"`,
   `viewBackgroundColor:"#ffffff"`, `exportWithDarkMode:false`,
   `gridModeEnabled:false`. Dark mode and gridlines are user-only
   concerns — the model must not see them.

If a feature can be done with no API call, do it with none. If it can be
done with one cheap call instead of three, do that.

## Things that have repeatedly bitten us

- Excalidraw applies `filter: invert(93%) hue-rotate(180deg)` to
  `<canvas>` when `.theme--dark`. Storing colours pre-inverted (e.g.
  swapping `#1e1e1e` for `#ffffff` on dark toggle) results in dark-grey
  strokes. Always store the natural, light-mode colour and let the
  filter handle dark.
- `appState.scrollX` / `scrollY` are in **scene** coordinates;
  `zoom.value` converts to **screen** pixels. The gridlines overlay must
  use `(scrollX * zoom) % step` — using `scrollX % step` directly drifts
  visibly at non-default zoom.
- The Excalidraw shapes-section (centre toolbar) shares its row with
  the selected-shape style panel (left). Pinning the container to the
  bottom requires `align-items: end` on `App-menu_top`, otherwise the
  taller-on-tool-select left column lifts the toolbar.
