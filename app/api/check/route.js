import { runTask } from "@/lib/ai";
import { str } from "@/lib/ai/json";
import { route, readSteps, formatSteps } from "@/lib/server/http";
import { answersMatch, extractFinalAnswer } from "@/lib/math/answers";

// Final-answer check. Logic first: normalised / numeric / set matching
// settles most correct answers with no AI call. Only a miss goes to the
// model, which in the same call decides equivalence (OCR misreads,
// alternative forms) and, if wrong, points at the first faulty step.
export const POST = route("check", { limit: 20, needsTicket: true }, async (body, ticket) => {
  const steps = readSteps(body?.steps);
  const typed = str(body?.answer, 400);
  const readAs = typed || extractFinalAnswer(steps);

  if (!readAs) {
    return Response.json({
      correct: false,
      readAs: "",
      step: "",
      feedback: "I couldn't find a final answer yet. Draw a box around it, or type it in.",
    });
  }

  if (answersMatch(readAs, ticket.answer)) {
    return Response.json({ correct: true, readAs, step: "", feedback: "", answer: ticket.answer });
  }

  const result = await runTask("grade", {
    user: [
      `Problem: ${ticket.problem}`,
      `Reference answer: ${ticket.answer}`,
      `Student final answer${typed ? " (typed)" : " (OCR)"}: ${readAs}`,
      `Student working:\n${formatSteps(steps)}`,
    ].join("\n\n"),
  });

  const correct = result?.correct === true;
  const labels = new Set(steps.map((step) => step.label));
  const step = str(result?.step, 20);
  return Response.json({
    correct,
    readAs,
    step: !correct && labels.has(step) ? step : "",
    feedback: correct ? "" : str(result?.feedback, 300) || "Not quite — re-check your working.",
    answer: correct ? ticket.answer : undefined,
  });
});
