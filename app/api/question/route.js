import { runTask } from "@/lib/ai";
import { str } from "@/lib/ai/json";
import { route, fail } from "@/lib/server/http";
import { sealTicket } from "@/lib/server/ticket";

const DIFFICULTIES = ["easy", "medium", "hard"];

// One reasoning call produces the problem AND its answer key (answer,
// 3 progressive hints, worked solution). Hints and the solution are then
// served from the sealed ticket by /api/reveal with zero further AI cost.
export const POST = route("question", { limit: 12 }, async (body) => {
  const topic = str(body?.topic, 200);
  if (!topic) return fail("Tell me what you'd like to practise.");
  const difficulty = DIFFICULTIES.includes(body?.difficulty) ? body.difficulty : "medium";
  const avoid = Array.isArray(body?.avoid) ? body.avoid.map((item) => str(item, 160)).filter(Boolean).slice(0, 4) : [];

  const result = await runTask("question", {
    user: [
      `Topic request: ${topic}`,
      `Difficulty: ${difficulty}`,
      avoid.length ? `Do not repeat these recent problems:\n- ${avoid.join("\n- ")}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  });

  const problem = str(result?.problem);
  const answer = str(result?.answer, 400);
  if (!problem || !answer) return fail("The tutor wrote an incomplete question. Try again.", 502);
  const hints = (Array.isArray(result?.hints) ? result.hints : []).map((hint) => str(hint, 600)).filter(Boolean).slice(0, 3);
  const solution = str(result?.solution, 6000);
  const resolvedTopic = str(result?.topic, 60) || topic.slice(0, 60);

  return Response.json({
    ticket: sealTicket({ v: 1, topic: resolvedTopic, difficulty, problem, answer, hints, solution }),
    topic: resolvedTopic,
    difficulty,
    problem,
    hintCount: hints.length,
  });
});
