// Shared helpers for API routes: JSON parsing, a tiny in-memory rate
// limiter (protects API credits from runaway clients), and uniform errors.

import { openTicket } from "./ticket";

const buckets = new Map();

function clientId(request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local"
  );
}

/** Fixed-window limiter: `limit` requests per `windowMs` per client per route. */
export function rateLimited(request, route, limit, windowMs = 60_000) {
  const now = Date.now();
  const id = `${route}:${clientId(request)}`;
  const bucket = buckets.get(id);
  if (!bucket || now - bucket.start > windowMs) {
    buckets.set(id, { start: now, count: 1 });
    if (buckets.size > 5000) {
      for (const [k, b] of buckets) if (now - b.start > windowMs) buckets.delete(k);
    }
    return false;
  }
  bucket.count += 1;
  return bucket.count > limit;
}

export const fail = (message, status = 400) => Response.json({ error: message }, { status });

/** Wraps a route handler with JSON parsing, rate limiting and error handling. */
export function route(name, { limit = 30, needsTicket = false } = {}, handler) {
  return async function POST(request) {
    if (rateLimited(request, name, limit)) return fail("Too many requests — slow down a little.", 429);
    let body;
    try {
      body = await request.json();
    } catch {
      return fail("Invalid JSON body.");
    }
    let ticket = null;
    if (needsTicket) {
      ticket = openTicket(body?.ticket);
      if (!ticket) return fail("This question has expired. Generate a new one.", 410);
    }
    try {
      return await handler(body, ticket);
    } catch (error) {
      console.error(`[api/${name}]`, error);
      return fail("The tutor is unavailable right now. Try again in a moment.", 502);
    }
  };
}

/** Normalise the `steps` array clients send: [{ label, latex }]. */
export function readSteps(raw, max = 24) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, max)
    .map((step, index) => ({
      label: String(step?.label || `Step ${index + 1}`).slice(0, 20),
      latex: String(step?.latex || "").trim().slice(0, 1500),
    }))
    .filter((step) => step.latex);
}

export const formatSteps = (steps) =>
  steps.length ? steps.map((step) => `${step.label}: ${step.latex}`).join("\n") : "(no working written yet)";
