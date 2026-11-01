// AI routing configuration.
//
// Every AI call in the app is one of four *tasks*. Each task belongs to a
// *tier*, and each tier is served by a provider chosen with env vars:
//
//   reasoning  → question generation, working audits, answer grading
//   vision     → handwriting OCR
//
// Production intent: reasoning on OpenAI (stronger model), vision on
// Gemini (cheap, good OCR). For prototyping everything defaults to Gemini
// so no OpenAI credits are spent. Flip with:
//
//   AI_PROVIDER=gemini            # default for every tier
//   AI_REASONING_PROVIDER=openai  # override just the reasoning tier
//   AI_VISION_PROVIDER=gemini     # override just the vision tier

const list = (value, fallback) =>
  (value || fallback)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

export const TASKS = {
  question: { tier: "reasoning", maxTokens: 1800, effort: "medium", temperature: 0.8 },
  audit: { tier: "reasoning", maxTokens: 400, effort: "low", temperature: 0 },
  grade: { tier: "reasoning", maxTokens: 400, effort: "low", temperature: 0 },
  ocr: { tier: "vision", maxTokens: 1500, effort: "minimal", temperature: 0 },
};

export function providerFor(tier) {
  const base = (process.env.AI_PROVIDER || "gemini").toLowerCase();
  const override =
    tier === "reasoning" ? process.env.AI_REASONING_PROVIDER : process.env.AI_VISION_PROVIDER;
  return (override || base).toLowerCase();
}

// Gemini: cheapest model first, stop at the first success.
export function geminiModels(tier) {
  return tier === "reasoning"
    ? list(process.env.GEMINI_REASONING_MODELS, "gemini-2.5-flash,gemini-3.1-flash-lite,gemini-2.0-flash")
    : list(process.env.GEMINI_VISION_MODELS, "gemini-3.1-flash-lite,gemini-2.0-flash,gemini-2.5-flash");
}

export function openaiModels(tier) {
  return tier === "reasoning"
    ? list(process.env.OPENAI_REASONING_MODELS, "gpt-5-mini")
    : list(process.env.OPENAI_VISION_MODELS, "gpt-5-mini");
}
