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
                  'Audit intermediate working only. Do not treat it as a final answer and do not suggest next steps. Check only inherent mistakes or inaccuracies (sign swaps, algebra errors, wrong substitutions, inconsistent approach with the question). Return ONLY JSON: {"needsAttention":true|false,"feedback":"short specific issue if needed, else empty"}',
              },
              { text: `Question: ${question || "(not provided)"}` },
              { text: `Expected final answer: ${expectedAnswer}` },
              { text: `Whole-page OCR: ${workingLatex || detectedAnswer || "(none)"}` },
            ]
          : mode === "working_check"
          ? [
              {
                text:
                  'You are checking an intermediate handwritten math step. Use question and expected final answer as the objective. Return ONLY JSON: {"needsAttention":true|false,"feedback":"short tip if needed, else empty","contextEntry":"very short normalized summary of this step for memory"}. If no clear issue, set needsAttention false and keep feedback empty.',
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
