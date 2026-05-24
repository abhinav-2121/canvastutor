const GEMINI_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/models";
const OCR_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-2.0-flash",
  "gemini-2.5-flash",
];

function dataUrlToInlineData(dataUrl) {
  const matched = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || "");
  if (!matched) return null;
  return {
    mimeType: matched[1] || "image/png",
    data: matched[2],
  };
}

export async function POST(request) {
  try {
    const body = await request.json();
    const image = body.image;
    const segmented = Boolean(body.segmented);
    const partCount = Math.max(1, Number(body.partCount) || 1);

    if (!image) {
      return Response.json({ error: "Image is required." }, { status: 400 });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return Response.json(
        { error: "Missing GEMINI_API_KEY in .env.local." },
        { status: 500 }
      );
    }

    const inlineData = dataUrlToInlineData(image);
    if (!inlineData) {
      return Response.json({ error: "Invalid image payload." }, { status: 400 });
    }

    let payload = null;
    let lastError = null;

    for (const model of OCR_MODELS) {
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
                      segmented
                        ? `The image contains ${partCount} handwritten parts labeled "Part 1", "Part 2", etc. Read each part and convert to LaTeX. Return ONLY valid JSON in this exact format: {"parts":[{"id":"Part 1","latex":"..."},{"id":"Part 2","latex":"..."}]}. If unreadable for a part, use empty latex for that part.`
                        : "Read the handwriting exactly and convert it into LaTeX. Return ONLY valid JSON in this exact format: {\"latex\":\"...\"}. If unreadable return {\"latex\":\"\"}.",
                  },
                  {
                    inline_data: {
                      mime_type: inlineData.mimeType,
                      data: inlineData.data,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
            },
          }),
        }
      );

      const currentPayload = await upstream.json();

      if (upstream.ok) {
        payload = currentPayload;
        lastError = null;
        break;
      }

      lastError =
        currentPayload?.error?.message ||
        currentPayload?.error ||
        `Gemini OCR request failed (${upstream.status}) on ${model}.`;
    }

    if (!payload) {
      return Response.json({ error: lastError || "Vision OCR failed." }, { status: 502 });
    }

    const text =
      payload?.candidates?.[0]?.content?.parts
        ?.map((part) => (typeof part?.text === "string" ? part.text : ""))
        .join("")
        .trim() || "";

    let parsed;
    try {
      parsed = JSON.parse(text || "{}");
    } catch {
      parsed = { latex: text };
    }

    if (segmented) {
      const parts = Array.isArray(parsed?.parts)
        ? parsed.parts.map((part, index) => ({
            id: part?.id || `Part ${index + 1}`,
            latex: part?.latex || "",
          }))
        : [];

      return Response.json({
        parts,
        latex: parts.map((part) => `${part.id}: ${part.latex}`.trim()).join("\n"),
      });
    }

    return Response.json({ latex: parsed?.latex || "" });
  } catch (error) {
    console.error(error);
    return Response.json(
      {
        error: "Vision OCR request failed.",
        detail: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}
