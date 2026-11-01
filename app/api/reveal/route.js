import { route, fail } from "@/lib/server/http";

// Hints and the worked solution were generated with the question and live
// in the sealed ticket — revealing them costs nothing.
export const POST = route("reveal", { limit: 60, needsTicket: true }, async (body, ticket) => {
  if (body?.kind === "solution") {
    return Response.json({ solution: ticket.solution || "", answer: ticket.answer });
  }
  const index = Number(body?.index);
  const hint = Number.isInteger(index) ? ticket.hints?.[index] : undefined;
  if (!hint) return fail("No more hints for this question.", 404);
  return Response.json({ hint, index });
});
