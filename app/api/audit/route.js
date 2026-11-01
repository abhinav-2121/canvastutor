import { runTask } from "@/lib/ai";
import { str } from "@/lib/ai/json";
import { route, readSteps, formatSteps } from "@/lib/server/http";

const SILENT = { status: "ok", step: "", feedback: "" };

// Mid-solve audit. The client only calls this after the student pauses
// and their OCR'd working has actually changed. The model sees the
// reference solution (from the sealed ticket) so it can tell a real slip
// from a valid alternative method, and returns a step label — the client
// maps that label to canvas coordinates itself.
export const POST = route("audit", { limit: 20, needsTicket: true }, async (body, ticket) => {
  const steps = readSteps(body?.steps);
  if (!steps.length) return Response.json(SILENT);

  const result = await runTask("audit", {
    user: [
      `Problem: ${ticket.problem}`,
      `Reference answer: ${ticket.answer}`,
      `Reference solution (one valid method; others are fine):\n${ticket.solution || "(none)"}`,
      `Student working so far:\n${formatSteps(steps)}`,
    ].join("\n\n"),
  });

  const labels = new Set(steps.map((step) => step.label));
  const step = str(result?.step, 20);
  const feedback = str(result?.feedback, 300);
  if (result?.status !== "mistake" || !feedback) return Response.json(SILENT);
  return Response.json({ status: "mistake", step: labels.has(step) ? step : "", feedback });
});
