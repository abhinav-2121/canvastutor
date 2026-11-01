# Canvas Tutor

Practise maths and science by hand. Pick a topic, get one question at a
time, and work it out on an infinite pen-friendly canvas (Excalidraw).
While you write, the tutor quietly reads your working and flags a step
only when it spots a concrete mistake.

## Run it

```bash
npm install
cp .env.example .env.local   # add GEMINI_API_KEY
npm run dev
```

To work on the UI without any API key or cost, set `AI_PROVIDER=mock`.

## How a session works

1. **Question.** One reasoning call writes the problem *and* its answer
   key: final answer, 3 progressive hints and a worked solution. The key
   is sealed (AES-GCM) into an opaque `ticket` held by the client, so the
   answer isn't visible in devtools and the server needs no database.
2. **Working.** Strokes are grouped into lines ("steps") with geometry
   alone. When you pause (5s) after writing new ink, only the *changed*
   lines are rendered black-on-white, batched into one image and OCR'd in
   **one** cheap vision call. Unchanged lines come from a cache.
3. **Audit.** If the transcribed working actually changed, one reasoning
   call compares it to the reference solution and either stays silent or
   names a step. The client draws the highlight and arrow on the canvas.
   Audits are throttled (≥20s apart, ≤24 per question).
4. **Check.** Box your answer and press **Check answer** (or type it).
   Normalised, numeric and set matching settle most correct answers with
   **no AI call**. Only a miss goes to the model, which decides
   equivalence/misreads *and* points at the faulty step in the same call.
5. **Hints / solution** are served from the ticket. Free.

## Providers

| Tier | Tasks | Default | Production intent |
|---|---|---|---|
| reasoning | question, audit, grade | Gemini | `AI_REASONING_PROVIDER=openai` |
| vision | OCR | Gemini | Gemini |

Each tier tries a comma-separated model cascade, cheapest first, and stops
at the first success. See `.env.example`.

## Layout

```
app/api/{question,ocr,audit,check,reveal}/route.js   thin routes
lib/ai/            provider routing, prompts + schemas, Gemini/OpenAI/mock
lib/server/        sealed tickets, rate limiting, route helper
lib/math/answers.js  free answer matching (LaTeX normalise, numeric, sets)
lib/canvas/        geometry, line clustering, scribble-erase, OCR image, marks
lib/tutor/         API client + WorkReader (OCR cache)
hooks/useTutor.js  question lifecycle, audit scheduler, check, history
components/        TutorApp, CanvasStage, QuestionCard, StartComposer, Rail, Panels
```
