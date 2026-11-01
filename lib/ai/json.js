// Models occasionally wrap JSON in code fences or add a stray sentence.
// Pull out the first top-level JSON object and parse it.
export function parseModelJson(text) {
  if (!text) return null;
  const trimmed = String(text).trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

export const str = (value, max = 4000) => (typeof value === "string" ? value.trim().slice(0, max) : "");
