// Thin client for the tutor API. Every call is counted so the debug panel
// can show exactly how much AI traffic a session generates.

export const usage = { question: 0, ocr: 0, audit: 0, check: 0, reveal: 0 };
const listeners = new Set();
export const onUsage = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export class TutorApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function post(endpoint, body) {
  usage[endpoint] = (usage[endpoint] || 0) + 1;
  listeners.forEach((fn) => fn({ ...usage }));
  let response;
  try {
    response = await fetch(`/api/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new TutorApiError("You're offline — check your connection.", 0);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new TutorApiError(data?.error || "Something went wrong.", response.status);
  return data;
}
