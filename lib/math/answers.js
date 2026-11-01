// Pure-JS answer matching. This runs before any AI grading call: most
// correct answers are settled here for free (string equality after LaTeX
// normalisation, numeric equality, sensible rounding, unordered sets).
// Anything this can't settle goes to the model.

/** Replace `\cmd{A}{B}` style groups brace-aware. */
function replaceCommand(input, name, arity, render) {
  let out = input;
  for (let guard = 0; guard < 50; guard++) {
    const index = out.indexOf(`\\${name}`);
    if (index === -1) return out;
    let cursor = index + name.length + 1;
    let option = null;
    if (out[cursor] === "[") {
      const close = out.indexOf("]", cursor);
      if (close === -1) return out;
      option = out.slice(cursor + 1, close);
      cursor = close + 1;
    }
    const args = [];
    for (let a = 0; a < arity; a++) {
      while (out[cursor] === " ") cursor++;
      if (out[cursor] !== "{") {
        // Bare single-token argument, e.g. \frac12 or \sqrt2
        if (cursor < out.length) {
          args.push(out[cursor]);
          cursor++;
          continue;
        }
        return out;
      }
      let depth = 0;
      let end = cursor;
      for (; end < out.length; end++) {
        if (out[end] === "{") depth++;
        else if (out[end] === "}" && --depth === 0) break;
      }
      if (end >= out.length) return out;
      args.push(out.slice(cursor + 1, end));
      cursor = end + 1;
    }
    out = out.slice(0, index) + render(args, option) + out.slice(cursor);
  }
  return out;
}

/** LaTeX-ish → plain lowercase expression string with no whitespace. */
export function normalizeAnswer(input) {
  if (!input) return "";
  let s = String(input)
    .replace(/[−–—]/g, "-")
    .replace(/[×·∙]/g, "*")
    .replace(/÷/g, "/")
    .replace(/π/g, "\\pi ")
    .replace(/°/g, "deg")
    .replace(/\$/g, "")
    .replace(/\\\\/g, " ")
    .replace(/\\[dt]frac/g, "\\frac");
  for (const wrapper of ["boxed", "text", "mathrm", "mathbf", "mathit", "operatorname", "textbf"]) {
    s = replaceCommand(s, wrapper, 1, ([a]) => ` ${a} `);
  }
  s = replaceCommand(s, "frac", 2, ([a, b]) => `((${a})/(${b}))`);
  s = replaceCommand(s, "sqrt", 1, ([a], n) => (n ? `((${a})^(1/(${n})))` : `sqrt(${a})`));
  s = s
    .replace(/\^\s*\\circ/g, "deg")
    .replace(/\\(left|right|displaystyle|quad|qquad|[,;:!])/g, "")
    .replace(/\\(cdot|times|ast)/g, "*")
    .replace(/\\div/g, "/")
    .replace(/\\infty/g, "inf")
    .replace(/\\(pi|sin|cos|tan|ln|log|exp|theta|alpha|beta|lambda|mu|omega)/g, "$1")
    .replace(/\\[a-zA-Z]+/g, "")
    .replace(/[{[]/g, "(")
    .replace(/[}\]]/g, ")")
    .replace(/\\/g, "")
    .toLowerCase()
    .replace(/\s+/g, "");
  return s;
}

// ── Tiny safe evaluator (numbers, + - * / ^, parentheses, pi, e, sqrt…) ──
function evaluate(expr) {
  let pos = 0;
  const peek = () => expr[pos];
  const fns = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, exp: Math.exp };

  function primary() {
    const ch = peek();
    if (ch === "(") {
      pos++;
      const value = sum();
      if (peek() !== ")") throw new Error("paren");
      pos++;
      return value;
    }
    const num = /^\d*\.?\d+/.exec(expr.slice(pos));
    if (num) {
      pos += num[0].length;
      return parseFloat(num[0]);
    }
    const word = /^[a-z]+/.exec(expr.slice(pos));
    if (word) {
      const name = word[0];
      if (name === "pi") { pos += 2; return Math.PI; }
      if (name === "e") { pos += 1; return Math.E; }
      for (const fn of Object.keys(fns)) {
        if (name.startsWith(fn)) {
          pos += fn.length;
          return fns[fn](power());
        }
      }
    }
    throw new Error("token");
  }
  function power() {
    const base = primary();
    if (peek() === "^") {
      pos++;
      return base ** unary();
    }
    return base;
  }
  function unary() {
    if (peek() === "-") { pos++; return -unary(); }
    if (peek() === "+") { pos++; return unary(); }
    return power();
  }
  function product() {
    let value = unary();
    for (;;) {
      const ch = peek();
      if (ch === "*") { pos++; value *= unary(); }
      else if (ch === "/") { pos++; value /= unary(); }
      else if (ch && /[\d.(a-z]/.test(ch)) value *= power(); // implicit ×
      else return value;
    }
  }
  function sum() {
    let value = product();
    for (;;) {
      if (peek() === "+") { pos++; value += product(); }
      else if (peek() === "-") { pos++; value -= product(); }
      else return value;
    }
  }
  const result = sum();
  if (pos !== expr.length) throw new Error("trailing");
  return result;
}

function tryNumber(expr) {
  if (!expr) return NaN;
  try {
    const value = evaluate(expr);
    return Number.isFinite(value) ? value : NaN;
  } catch {
    return NaN;
  }
}

function numbersClose(student, expected, studentText) {
  if (student === expected) return true;
  const scale = Math.max(Math.abs(expected), 1e-12);
  if (Math.abs(student - expected) / scale < 1e-9) return true;
  // Accept honest rounding of a decimal answer: ~3 significant figures,
  // or correct to the (≥2) decimal places the student wrote.
  const decimals = /\.(\d+)(?!.*\d)/.exec(studentText)?.[1]?.length || 0;
  if (decimals > 0) {
    if (decimals >= 2 && Math.abs(student - expected) <= 0.5 * 10 ** -decimals + 1e-12) return true;
    if (Math.abs(student - expected) / scale < 0.005) return true;
  }
  return false;
}

const UNIT_SPLIT = /^(.*?[\d)])([a-z%][a-z%/^0-9*-]*)$/;

function scalarMatch(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const na = tryNumber(a);
  const nb = tryNumber(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return numbersClose(na, nb, a);
  // Same unit (or same trailing variable), compare the numeric part.
  const ua = UNIT_SPLIT.exec(a);
  const ub = UNIT_SPLIT.exec(b);
  if (ua && ub && ua[2] === ub[2]) {
    const va = tryNumber(ua[1]);
    const vb = tryNumber(ub[1]);
    if (!Number.isNaN(va) && !Number.isNaN(vb)) return numbersClose(va, vb, ua[1]);
  }
  // Student omitted the unit the reference has.
  if (ub && !ua) {
    const vb = tryNumber(ub[1]);
    if (!Number.isNaN(na) && !Number.isNaN(vb)) return numbersClose(na, vb, a);
  }
  return false;
}

function splitValues(normalized) {
  const parts = [];
  let depth = 0;
  let current = "";
  const text = normalized.replace(/(?<=[\d)a-z])(or|and)(?=[-\d(a-z])/g, ",");
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if ((ch === "," || ch === ";") && depth === 0) {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  parts.push(current);
  return parts
    .map((part) => (part.includes("=") ? part.slice(part.lastIndexOf("=") + 1) : part))
    .filter(Boolean);
}

/** True when the student's answer is certainly equivalent to the expected one. */
export function answersMatch(studentAnswer, expectedAnswer) {
  const student = normalizeAnswer(studentAnswer);
  const expected = normalizeAnswer(expectedAnswer);
  if (!student || !expected) return false;
  if (student === expected) return true;
  const a = splitValues(student);
  const b = splitValues(expected);
  if (!a.length || a.length !== b.length) return false;
  const used = new Array(b.length).fill(false);
  return a.every((value) => {
    const index = b.findIndex((candidate, i) => !used[i] && scalarMatch(value, candidate));
    if (index === -1) return false;
    used[index] = true;
    return true;
  });
}

/** Pull the final answer out of OCR'd working: last \boxed{}, else last line. */
export function extractFinalAnswer(steps) {
  const all = steps.map((step) => step.latex).filter(Boolean);
  for (let i = all.length - 1; i >= 0; i--) {
    const matches = [...all[i].matchAll(/\\boxed\s*\{/g)];
    if (matches.length) {
      const start = matches[matches.length - 1].index + matches[matches.length - 1][0].length;
      let depth = 1;
      let end = start;
      for (; end < all[i].length && depth > 0; end++) {
        if (all[i][end] === "{") depth++;
        else if (all[i][end] === "}") depth--;
      }
      return all[i].slice(start, end - 1).trim();
    }
  }
  const last = all[all.length - 1] || "";
  const lines = last.split(/\\\\|\n/).map((line) => line.trim()).filter(Boolean);
  return lines[lines.length - 1] || "";
}
