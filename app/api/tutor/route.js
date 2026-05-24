const GEMINI_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/models";
const QUESTION_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-2.0-flash",
  "gemini-2.5-flash",
];

export async function POST(request) {
  try {
    const body = await request.json();
    const userMessage = body.message?.trim();

    if (!userMessage) {
      return Response.json({ error: "Message is required." }, { status: 400 });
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

    for (const model of QUESTION_MODELS) {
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
                parts: [
                  {
                    text:
                      'Generate exactly one calculation question that strictly follows the user-requested topic and difficulty. Do not switch domains (for example, do not generate physics if the user asked for arithmetic). Only infer a topic if the user request is ambiguous. Compute the true final answer accurately. Return ONLY valid JSON with this shape: {"topic":"short topic name","problemLatex":"the question only, no topic, no difficulty, no final answer. Use Markdown and $...$ or $$...$$ for LaTeX.","finalAnswer":"the mathematically correct final answer only"}. Do not include solution steps.',
                  },
                  {
                    text: userMessage.slice(0, 300),
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.5,
              maxOutputTokens: 260,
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
        `Gemini request failed (${upstream.status}) on ${model}.`;
    }

    if (!payload) {
      return Response.json({ error: lastError || "Gemini request failed." }, { status: 502 });
    }

    const outputText =
      payload?.candidates?.[0]?.content?.parts
        ?.map((part) => (typeof part?.text === "string" ? part.text : ""))
        .join("")
        .trim() || "";

    let parsed;

    try {
      parsed = JSON.parse(outputText);
    } catch {
      return Response.json({
        topic: "Question",
        problemLatex: outputText,
        finalAnswer: "",
      });
    }

    return Response.json({
      topic: parsed.topic || "Question",
      problemLatex: parsed.problemLatex || "",
      finalAnswer: parsed.finalAnswer || "",
    });
  } catch (error) {
    console.error(error);

    return Response.json({ error: "AI request failed." }, { status: 500 });
  }
}
