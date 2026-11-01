// Prompts + output schemas for every AI task. Keep them tight: strict
// JSON, small outputs, and an explicit bias toward silence for audits.

const obj = (properties) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const s = { type: "string" };

export const SCHEMAS = {
  question: obj({
    topic: s,
    problem: s,
    answer: s,
    hints: { type: "array", items: s },
    solution: s,
  }),
  ocr: obj({
    parts: { type: "array", items: obj({ id: s, latex: s }) },
  }),
  audit: obj({
    status: { type: "string", enum: ["ok", "mistake"] },
    step: s,
    feedback: s,
  }),
  grade: obj({
    correct: { type: "boolean" },
    step: s,
    feedback: s,
  }),
};

export const SYSTEM = {
  question: [
    "You write ONE practice problem for a student who will solve it by hand on a whiteboard.",
    "Follow the requested topic and difficulty strictly; never switch domains. Only interpret the topic if it is ambiguous.",
    "The problem must have a single, short, checkable final answer (a number, expression, or small set of values). No proofs, no multi-part questions.",
    "Solve it yourself carefully and verify the answer (substitute back or use a second method) before writing it.",
    "Return ONLY JSON with keys:",
    'topic: 1-4 word topic name;',
    "problem: the question only, Markdown with $...$ / $$...$$ LaTeX, no answer, no difficulty label;",
    "answer: the final answer only, compact LaTeX, no words (include units if the problem expects them; separate multiple values with commas);",
    "hints: exactly 3 progressive hints (1 = gentle nudge toward the right idea, 2 = the method to use, 3 = the key intermediate step), never revealing the final answer;",
    "solution: a concise worked solution in Markdown, numbered steps, at most 8 steps, ending with the final answer.",
  ].join(" "),

  ocr: [
    "You transcribe a student's handwritten maths/science working into LaTeX.",
    "The image is split into labelled parts (\"Part 1\", \"Part 2\", ...). Transcribe each part separately.",
    "Copy EXACTLY what is written, including mistakes. Never correct, simplify, complete, or solve anything.",
    "Keep line order; separate lines with ' \\\\ '. If a hand-drawn box surrounds an expression, wrap that expression in \\boxed{}.",
    "Ignore doodles and diagram lines; keep any written labels or values. Use an empty string for an unreadable part.",
    'Return ONLY JSON: {"parts":[{"id":"Part 1","latex":"..."}]}',
  ].join(" "),

  audit: [
    "You quietly watch a student's handwritten working while they are mid-solve. Their work is given as numbered steps transcribed by OCR.",
    "Flag ONLY a concrete error in what they HAVE written: a wrong sign, invalid algebra, a wrong substitution, an arithmetic slip, a misapplied rule or formula, or a contradiction with an earlier step.",
    "Never flag: missing or unfinished steps, a missing final answer, missing units, notation style, or a different-but-valid method from the reference.",
    "OCR noise is likely (e.g. 1/l, 5/s, 9/q, x/×, stray symbols). If an apparent error could just be a misread, do not flag it.",
    "When unsure, stay silent: status \"ok\" with empty step and feedback.",
    "If you flag, name the FIRST step containing the error and write one short, kind sentence that points at what is wrong without giving the corrected result or the next step.",
    'Return ONLY JSON: {"status":"ok"|"mistake","step":"Step N or empty","feedback":"one sentence or empty"}',
  ].join(" "),

  grade: [
    "You grade a student's final answer against a reference answer. The student's answer was read from handwriting by OCR.",
    "Mark correct if it is mathematically equivalent to the reference (equivalent forms, notation, ordering of a set, sensible rounding) or differs only by a plausible OCR misread (1/l, 5/s, 9/q, 0/o, x/×).",
    "If it is incorrect, look at the working steps and identify the FIRST step with a concrete error; write one short, kind sentence pointing at it without giving the corrected answer. If no step is clearly wrong, leave step empty and say briefly what to re-check.",
    'Return ONLY JSON: {"correct":true|false,"step":"Step N or empty","feedback":"one sentence, empty when correct"}',
  ].join(" "),
};
