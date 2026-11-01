const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

function toInlineData(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || "");
  return match ? { inline_data: { mime_type: match[1], data: match[2] } } : null;
}

// Thinking tokens count toward maxOutputTokens on Gemini 2.5+/3.x, so cap
// them explicitly per model family rather than letting a small output
// budget get swallowed by hidden reasoning.
function thinkingConfigFor(model, tier) {
  if (/gemini-2\.5/.test(model)) return { thinkingBudget: tier === "reasoning" ? 1024 : 0 };
  if (/gemini-3/.test(model)) return { thinkingLevel: tier === "reasoning" ? "low" : "minimal" };
  return undefined;
}

export async function callGemini({ model, tier, system, user, images = [], maxTokens, temperature }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set.");

  const thinkingConfig = thinkingConfigFor(model, tier);
  const parts = [{ text: user }, ...images.map(toInlineData).filter(Boolean)];
  const response = await fetch(`${BASE_URL}/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens + (thinkingConfig?.thinkingBudget || (thinkingConfig ? 1024 : 0)),
        responseMimeType: "application/json",
        ...(thinkingConfig ? { thinkingConfig } : {}),
      },
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Gemini ${model} failed (${response.status}).`);
  }
  const text = (payload?.candidates?.[0]?.content?.parts || [])
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .join("")
    .trim();
  if (!text) throw new Error(`Gemini ${model} returned no text.`);
  return { text, usage: payload?.usageMetadata?.totalTokenCount || 0 };
}
