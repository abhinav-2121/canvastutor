// AI_PROVIDER=mock — canned responses for UI work and tests. Costs nothing,
// needs no keys. OCR always "reads" the same working, so the full
// question → audit → check loop can be exercised end to end.

const QUESTION = {
  topic: "Linear equations",
  problem: "Solve for $x$:\n\n$$3(x - 2) + 4 = 2x + 7$$",
  answer: "9",
  hints: [
    "Start by getting rid of the brackets on the left-hand side.",
    "Expand $3(x-2)$, then collect all the $x$ terms on one side.",
    "After expanding you should have $3x - 2 = 2x + 7$.",
  ],
  solution: "1. Expand: $3x - 6 + 4 = 2x + 7$\n2. Simplify: $3x - 2 = 2x + 7$\n3. Subtract $2x$: $x - 2 = 7$\n4. Add $2$: $\\boxed{x = 9}$",
};

export async function callMock({ schemaName, user }) {
  await new Promise((resolve) => setTimeout(resolve, 350));
  const respond = (value) => ({ text: JSON.stringify(value), usage: 0 });
  switch (schemaName) {
    case "question":
      return respond(QUESTION);
    case "ocr": {
      const count = Number(/contains (\d+)/.exec(user)?.[1]) || 1;
      const lines = ["3x - 6 + 4 = 2x + 7", "3x + 2 = 2x + 7", "\\boxed{x = 5}"];
      return respond({ parts: Array.from({ length: count }, (_, i) => ({ id: `Part ${i + 1}`, latex: lines[i % lines.length] })) });
    }
    case "audit":
      return respond(
        /Step 2/.test(user)
          ? { status: "mistake", step: "Step 2", feedback: "Check how you combined -6 and +4 — the sign of the constant looks off." }
          : { status: "ok", step: "", feedback: "" },
      );
    case "grade":
      return respond({ correct: false, step: "Step 2", feedback: "The constant term went wrong when you simplified the left-hand side." });
    default:
      return respond({});
  }
}
