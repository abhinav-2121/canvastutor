const GEMINI_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/models";
const CHECK_MODELS = ["gemini-3.1-flash-lite", "gemini-2.0-flash"];

export async function POST(request) {
  try {
    const body = await request.json();
    const mode = ["ambiguity", "feedback", "working_check", "full_audit"].includes(body.mode)
      ? body.mode
      : "ambiguity";
    const question = body.question?.trim() || "";
    const expectedAnswer = body.expectedAnswer?.trim() || "";
    const detectedAnswer = body.detectedAnswer?.trim() || "";
    const workingLatex = body.workingLatex?.trim() || "";
    const workingContext = Array.isArray(body.workingContext)
      ? body.workingContext
          .map((item) => String(item || "").trim())
          .filter(Boolean)
          .slice(-10)
      : [];
    const partLabels = Array.isArray(body.partLabels)
      ? body.partLabels.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 16)
      : [];

    if (!expectedAnswer || !detectedAnswer) {
      return Response.json({ isCorrect: false, reason: "Missing answer fields." }, { status: 400 });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return Response.json(
        { error: "Missing GEMINI_API_KEY in .env.local." },
        { status: 500 }
      );
    }

    let payload = null;
    let lastError = "";

    for (const model of CHECK_MODELS) {
      const promptParts =
        mode === "full_audit"
          ? [
              {
                text:
                  [
                    "You audit handwritten intermediate working. The student is mid-solve — they have NOT necessarily finished.",
                    "ONLY raise the alarm for a CONCRETE INHERENT MISTAKE in what they HAVE written: a wrong sign, a bad algebra step, a wrong substitution, an arithmetic slip, an inconsistent approach.",
                    "DO NOT flag missing steps, missing setup, missing the final answer, missing units, things they have yet to write, or things from the question they haven't transcribed. Incompleteness is NOT a mistake.",
                    "DO NOT suggest next steps, give hints, or coach. Stay silent unless they have clearly committed an error.",
                    "If the work so far is plausibly on a correct path (even if incomplete), set needsAttention=false and leave feedback empty.",
                    'When you DO flag something, also return mistakePart equal to the part label (e.g. "Part 2") where the mistake lives, chosen from the provided labels. If you cannot localize it confidently, return mistakePart as empty string.',
                    'Return ONLY JSON: {"needsAttention":true|false,"feedback":"one short specific sentence naming the concrete error, else empty","mistakePart":"Part N or empty"}',
                  ].join(" "),
              },
              { text: `Question: ${question || "(not provided)"}` },
              { text: `Expected final answer: ${expectedAnswer}` },
              { text: `Available part labels (use one of these for mistakePart, if any): ${partLabels.length ? partLabels.join(", ") : "(none)"}` },
              { text: `Whole-page OCR (parts separated by newlines): ${workingLatex || detectedAnswer || "(none)"}` },
            ]
          : mode === "working_check"
          ? [
              {
                text:
                  [
                    "You audit ONE intermediate handwritten math step.",
                    "ONLY flag a CONCRETE INHERENT MISTAKE: sign swap, algebra error, wrong substitution, arithmetic slip, contradiction with prior steps, or a step that demonstrably leads away from the expected answer.",
                    "DO NOT flag missing steps, incompleteness, omitted setup, or anything the student simply hasn't written yet. They are still solving.",
                    "DO NOT give hints, next steps, or stylistic feedback. Silence is the correct response when no concrete error exists.",
                    'Return ONLY JSON: {"needsAttention":true|false,"feedback":"one short specific sentence naming the concrete error, else empty","contextEntry":"very short normalized summary of this step for memory"}',
                  ].join(" "),
              },
              { text: `Question: ${question || "(not provided)"}` },
              { text: `Expected final answer: ${expectedAnswer}` },
              {
                text: `Previous working context: ${workingContext.length ? workingContext.join(" | ") : "(none)"}`,
              },
              { text: `Current working OCR: ${workingLatex || detectedAnswer || "(none)"}` },
            ]
          : mode === "feedback"
          ? [
              {
                text:
                  'You are a concise math tutor. The student final answer is incorrect. Use boxed answer plus nearby working OCR and prior context. If you can identify a likely mistake, set foundMistake true and explain in 1-2 short sentences. If not enough evidence or working appears consistent, set foundMistake false. Return ONLY JSON: {"foundMistake":true|false,"feedback":"..."}',
              },
              { text: `Question: ${question || "(not provided)"}` },
              { text: `Expected final answer: ${expectedAnswer}` },
              { text: `Student boxed answer (OCR): ${detectedAnswer}` },
              {
                text: `Previous working context: ${workingContext.length ? workingContext.join(" | ") : "(none)"}`,
              },
              { text: `Nearby working (OCR): ${workingLatex || "(none)"}` },
            ]
          : [
              {
                text:
                  'You are checking if an OCR-read handwritten math answer should be accepted as correct for the expected final answer. Consider handwriting ambiguity (e.g., q vs 9, m vs rn), LaTeX formatting differences, and equivalent notation. Be conservative: only return true when it is a plausible intended match. Return ONLY JSON: {"isCorrect":true|false,"reason":"short reason"}.',
              },
              { text: `Question: ${question || "(not provided)"}` },
              { text: `Expected final answer: ${expectedAnswer}` },
              {
                text: `Previous working context: ${workingContext.length ? workingContext.join(" | ") : "(none)"}`,
              },
              { text: `OCR detected answer: ${detectedAnswer}` },
            ];

      const upstream = await fetch(
        `${GEMINI_BASE_URL}/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": geminiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: promptParts,
              },
            ],
            generationConfig: {
              temperature: 0,
              maxOutputTokens: mode === "feedback" ? 170 : 120,
              responseMimeType: "application/json",
            },
          }),
        }
      );

      const current = await upstream.json();
      if (upstream.ok) {
        payload = current;
        break;
      }

      lastError =
        current?.error?.message ||
        current?.error ||
        `Gemini answer-check failed (${upstream.status}) on ${model}.`;
    }

    if (!payload) {
      return Response.json({ error: lastError || "Answer-check failed." }, { status: 502 });
    }

    const outputText =
      payload?.candidates?.[0]?.content?.parts
        ?.map((part) => (typeof part?.text === "string" ? part.text : ""))
        .join("")
        .trim() || "{}";

    let parsed = {};
    try {
      parsed = JSON.parse(outputText);
    } catch {
      parsed = { isCorrect: false, reason: "Invalid checker output." };
    }

    if (mode === "full_audit") {
      return Response.json({
        needsAttention: Boolean(parsed?.needsAttention),
        feedback: typeof parsed?.feedback === "string" ? parsed.feedback : "",
        mistakePart: typeof parsed?.mistakePart === "string" ? parsed.mistakePart : "",
      });
    }

    if (mode === "working_check") {
      return Response.json({
        needsAttention: Boolean(parsed?.needsAttention),
        feedback: typeof parsed?.feedback === "string" ? parsed.feedback : "",
        contextEntry: typeof parsed?.contextEntry === "string" ? parsed.contextEntry : "",
      });
    }

    if (mode === "feedback") {
      return Response.json({
        foundMistake: Boolean(parsed?.foundMistake),
        feedback: typeof parsed?.feedback === "string" ? parsed.feedback : "",
      });
    }

    return Response.json({
      isCorrect: Boolean(parsed?.isCorrect),
      reason: typeof parsed?.reason === "string" ? parsed.reason : "",
    });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Answer-check request failed." }, { status: 500 });
  }
}
