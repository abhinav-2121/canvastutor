import OpenAI from "openai";

let client = null;
function getClient() {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not set.");
  if (!client) client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return client;
}

export async function callOpenAI({ model, system, user, images = [], maxTokens, effort, schema, schemaName }) {
  const content = [
    { type: "input_text", text: user },
    ...images.map((url) => ({ type: "input_image", image_url: url, detail: "high" })),
  ];

  const response = await getClient().responses.create({
    model,
    instructions: system,
    input: [{ role: "user", content }],
    // Reasoning tokens count toward the output budget, so give headroom.
    max_output_tokens: Math.max(maxTokens * 3, 1500),
    // Only reasoning models (gpt-5*, o-series) accept a reasoning effort.
    reasoning: effort && /^(gpt-5|o\d)/.test(model) ? { effort } : undefined,
    text: schema
      ? { format: { type: "json_schema", name: schemaName || "result", schema, strict: true } }
      : { format: { type: "json_object" } },
  });

  const text = (response.output_text || "").trim();
  if (!text) throw new Error(`OpenAI ${model} returned no text (${response.status}).`);
  return { text, usage: response.usage?.total_tokens || 0 };
}
