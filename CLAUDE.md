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

- [`components/TutorApp.jsx`](components/TutorApp.jsx) — top-level client:
  settings, theme, rail + panels, composer vs question card.
- [`hooks/useTutor.js`](hooks/useTutor.js) — the tutor engine: question
  lifecycle, idle-triggered audit scheduler (budget constants at the top),
  answer check, hints/solution, mistake flags, progress history.
- [`components/CanvasStage.jsx`](components/CanvasStage.jsx) — Excalidraw
  wrapper: ink tracking, scribble-to-erase, gridlines, Intelligent
  Contrast ink, colour wheel. Reports ink activity up via `onInk`.
- [`components/QuestionCard.jsx`](components/QuestionCard.jsx),
  [`StartComposer.jsx`](components/StartComposer.jsx),
  [`Panels.jsx`](components/Panels.jsx), [`Rail.jsx`](components/Rail.jsx).
- `lib/canvas/` — pure geometry: line clustering into "steps"
  (`clustering.js`), scribble detection, OCR image builder (`ocrImage.js`),
  canvas mistake marks (`marks.js`, tagged `customData.tutorMark`).
- `lib/tutor/workReader.js` — reads the canvas as labelled steps, OCR
  cached per step content key; only changed steps are OCR'd, batched
  into one image.
- `lib/math/answers.js` — free answer matching (LaTeX normalisation,
  numeric/rounding, unordered sets, units) used before any grading call.
- `lib/ai/` — provider routing (`config.js`), prompts + JSON schemas
  (`prompts.js`), `runTask()` with model cascade; Gemini, OpenAI and
  `mock` providers.
- `lib/server/` — sealed answer-key tickets (AES-GCM), rate limiter,
  `route()` helper.
- API routes (`app/api/*`): `question` (reasoning), `ocr` (vision),
  `audit` (reasoning), `check` (logic first, reasoning on miss),
  `reveal` (no AI — hints/solution from the ticket).
- **Providers**: `AI_PROVIDER` (default `gemini`) with per-tier overrides
  `AI_REASONING_PROVIDER` / `AI_VISION_PROVIDER`. Production intent is
  OpenAI for reasoning; Gemini is used while prototyping. Use
  `AI_PROVIDER=mock` for UI work (no keys, no cost).
- **Colours**: all tokens are CSS variables in
  [`app/globals.css`](app/globals.css) (`:root` and
  `:root[data-theme="dark"]`); component styles live in
  [`components/ui.css`](components/ui.css). Don't hardcode greys,
  borders or shadows.
- **Dark mode + ink**: Excalidraw's `.theme--dark canvas` invert filter
  is disabled so user-picked colours render literally. Only Intelligent
  Contrast ink flips: new elements drawn while it's active have their id
  recorded in `smartInkIds` (no `customData`, no `updateScene` during the
  stroke — that collapses an in-progress freedraw to a point). An effect
  on `isDark` flips those ids between `#1e1e1e` and `#ffffff`.

## Aesthetic standards

This is a tool students will spend hours inside. Every surface must look
calm, modern, and considered.

- Match the existing visual language: IBM Plex Sans + Mono, 14px / 16px
  type, 10–16px radii, soft shadows, the `#4F7FFF → #06B6D4` brand
  gradient for primary actions, monochrome rail icons.
- Pull colours from the CSS variable tokens in `app/globals.css`. Don't
  hardcode greys, borders, or shadows.
- Animations are short (≤ 0.3s) and meaningful — never decorative. Reuse
  `anim-slide-down`, `anim-fade-up`, `anim-correct`, `spin` from
  `app/globals.css`.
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
   models per tier (see `lib/ai/config.js`) and stops at the first
   success. Add new calls as a task in `lib/ai/config.js` + `prompts.js`
   and go through `runTask()`; never call a provider directly.
3. **Cheap model first, expensive model only on miss.** When a check
   has two tiers (e.g. literal string match → AI tiebreaker), do the
   literal match in JS, only call the model if it fails. Never call the
   model first.
4. **Tightly scoped prompts.** Strict JSON output. Small
   output budgets. Explicit "stay silent unless flagged" instructions
   so the model returns empty strings most of the time. See the `audit`
   prompt for the tone.
5. **No redundant calls.** OCR is the expensive step. `WorkReader`
   caches by step content key; the scheduler in `useTutor` gates on
   idle time, new-stroke count, a minimum gap and a per-question cap,
   and skips the audit when the transcribed text is unchanged.
6. **Send the AI only what it needs.** Crop to the relevant cluster
   instead of the whole canvas. If you can hand the model a label
   (`Part 2`) and look the coordinates up client-side, do that instead
   of asking the model for coordinates.
7. **Localisation belongs in the client.** When an audit flags a mistake,
   the API returns a part label; the client looks up the bounds, draws
   the red highlight and arrow into the canvas, and binds the
   dismissal. Never round-trip graphics through the API.
8. **OCR sees pure black-on-white.** All OCR images come from
   `lib/canvas/ocrImage.js`, which forces black strokes, a white light
   background and no grid, then binarises. Dark mode and gridlines are
   user-only concerns — the model must not see them.
9. **Answer keys stay server-side.** The answer, hints and solution live
   in the sealed ticket. Never send them to the client except via
   `/api/reveal` (on request) or a correct `/api/check`.

If a feature can be done with no API call, do it with none. If it can be
done with one cheap call instead of three, do that.

## Things that have repeatedly bitten us

- Excalidraw applies `filter: invert(93%) hue-rotate(180deg)` to
  `<canvas>` when `.theme--dark`. We disable that filter; if it is ever
  re-enabled, the Intelligent Contrast flip will produce dark-grey
  strokes. Keep the two in sync.
- `appState.scrollX` / `scrollY` are in **scene** coordinates;
  `zoom.value` converts to **screen** pixels. The gridlines overlay must
  use `(scrollX * zoom) % step` — using `scrollX % step` directly drifts
  visibly at non-default zoom.
- The Excalidraw shapes-section (centre toolbar) shares its row with
  the selected-shape style panel (left). Pinning the container to the
  bottom requires `align-items: end` on `App-menu_top`, otherwise the
  taller-on-tool-select left column lifts the toolbar.
