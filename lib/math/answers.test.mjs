// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { answersMatch, extractFinalAnswer } from "./answers.js";

const cases = [
  ["x = \\frac{1}{2}", "\\frac12", true],
  ["0.5", "\\frac{1}{2}", true],
  ["12", "2", false],
  ["2", "12", false],
  ["x=3, x=-2", "-2, 3", true],
  ["3 or -2", "x = -2, 3", true],
  ["3.14", "\\pi", true],
  ["3.1", "\\pi", false],
  ["2\\sqrt{3}", "\\sqrt{12}", true],
  ["5 m/s", "5\\text{ m/s}", true],
  ["5", "5\\,\\text{m/s}", true],
  ["4.91", "4.905", true],
  ["\\boxed{7}", "7", true],
  ["2x+3", "3+2x", false], // left to the model
  ["e^{2}", "e^2", true],
  ["-\\frac{3}{4}", "-0.75", true],
  ["\\dfrac{\\sqrt{2}}{2}", "\\frac{1}{\\sqrt{2}}", true],
  ["6", "-6", false],
  ["45^\\circ", "45°", true],
];

for (const [student, expected, want] of cases) {
  test(`${student} vs ${expected} → ${want}`, () => assert.equal(answersMatch(student, expected), want));
}

test("extracts the last boxed answer", () => {
  assert.equal(extractFinalAnswer([{ latex: "a" }, { latex: "so \\boxed{x=\\frac{1}{2}} done" }]), "x=\\frac{1}{2}");
});

test("falls back to the last written line", () => {
  assert.equal(extractFinalAnswer([{ latex: "x^2-1=0 \\\\ x = \\pm 1" }]), "x = \\pm 1");
});
