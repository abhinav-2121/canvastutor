import { TASKS, providerFor, geminiModels, openaiModels } from "./config";
import { SCHEMAS, SYSTEM } from "./prompts";
import { parseModelJson } from "./json";
import { callGemini } from "./providers/gemini";
import { callOpenAI } from "./providers/openai";
import { callMock } from "./providers/mock";

/**
 * Run one AI task and return its parsed JSON.
 * Tries each configured model for the task's tier in order (cheapest first)
 * and stops at the first one that returns valid JSON.
 */
export async function runTask(task, { user, images = [] }) {
  const spec = TASKS[task];
  if (!spec) throw new Error(`Unknown AI task: ${task}`);
  const provider = providerFor(spec.tier);
  const models =
    provider === "mock" ? ["mock"] : provider === "openai" ? openaiModels(spec.tier) : geminiModels(spec.tier);
  const call = provider === "mock" ? callMock : provider === "openai" ? callOpenAI : callGemini;

  const errors = [];
  for (const model of models) {
    const started = Date.now();
    try {
      const { text, usage } = await call({
        model,
        tier: spec.tier,
        system: SYSTEM[task],
        user,
        images,
        maxTokens: spec.maxTokens,
        temperature: spec.temperature,
        effort: spec.effort,
        schema: SCHEMAS[task],
        schemaName: task,
      });
      const parsed = parseModelJson(text);
      if (!parsed) throw new Error(`${model} returned invalid JSON.`);
      if (process.env.NODE_ENV !== "production") {
        console.info(`[ai] ${task} via ${provider}/${model} · ${usage} tok · ${Date.now() - started}ms`);
      }
      return parsed;
    } catch (error) {
      errors.push(error?.message || String(error));
    }
  }
  throw new Error(`All models failed for ${task}: ${errors.join(" | ")}`);
}
