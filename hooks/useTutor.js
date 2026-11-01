"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { post } from "@/lib/tutor/api";
import { WorkReader, workFingerprint } from "@/lib/tutor/workReader";
import { drawMistakeMark, removeMarks } from "@/lib/canvas/marks";
import { studentElements } from "@/lib/canvas/clustering";
import { usePersistentState } from "./usePersistentState";

// ── Auto-check budget ─────────────────────────────────────────────────
// The tutor audits only when the student has *paused* after writing
// enough new ink, never more often than MIN_GAP, and at most MAX_AUDITS
// per question. Unchanged OCR text never triggers a reasoning call.
const IDLE_MS = 5000;
const MIN_NEW_STROKES = 4;
const MIN_GAP_MS = 20000;
const MAX_AUDITS = 24;
const TICK_MS = 1500;

const HISTORY_LIMIT = 60;
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const slim = (steps) => steps.map(({ label, latex }) => ({ label, latex }));

export function useTutor({ apiRef, canvasRef, autoCheck }) {
  const [phase, setPhase] = useState("idle"); // idle | generating | solving | solved | revealed
  const [question, setQuestion] = useState(null);
  const [request, setRequest] = usePersistentState("tutor.request", { topic: "", difficulty: "medium" });
  const [hints, setHints] = useState([]);
  const [solution, setSolution] = useState(null);
  const [result, setResult] = useState(null);
  const [flag, setFlag] = useState(null);
  const [activity, setActivity] = useState(null); // null | reading | auditing | checking | hint | solution
  const [notice, setNotice] = useState(null);
  const [history, setHistory] = usePersistentState("tutor.history", []);
  const [debug, setDebug] = useState({ steps: [], ocr: null, events: [] });

  const reader = useRef(new WorkReader());
  const ink = useRef({ lastAt: 0, strokes: 0 });
  const audit = useRef({ busy: false, lastAt: 0, count: 0, fingerprint: "", dismissed: new Set() });
  const live = useRef({ question: null, phase: "idle", flag: null, hints: 0 });
  const recorded = useRef(false);

  useEffect(() => {
    live.current = { question, phase, flag, hints: hints.length };
  }, [question, phase, flag, hints.length]);

  const log = useCallback((message) => {
    setDebug((d) => ({ ...d, events: [{ id: uid(), at: Date.now(), message }, ...d.events].slice(0, 80) }));
  }, []);

  const notify = useCallback((text, kind = "info") => setNotice({ id: uid(), text, kind }), []);

  // ── Flags (mistake callouts + canvas marks) ───────────────────────────
  const clearFlag = useCallback(() => {
    removeMarks(apiRef.current);
    setFlag(null);
  }, [apiRef]);

  const raiseFlag = useCallback(
    async (step, feedback, source) => {
      const api = apiRef.current;
      removeMarks(api);
      const id = uid();
      if (api && step?.bounds) {
        try {
          await drawMistakeMark(api, step.bounds, id);
        } catch (error) {
          console.error("mark failed", error);
        }
      }
      setFlag({ id, label: step?.label || "", key: step?.key || "", bounds: step?.bounds || null, feedback, source });
    },
    [apiRef],
  );

  const focusFlag = useCallback(() => {
    const api = apiRef.current;
    const marks = api?.getSceneElements().filter((el) => el.customData?.tutorMark && !el.isDeleted);
    if (marks?.length) api.scrollToContent(marks, { fitToViewport: false, animate: true, duration: 300 });
  }, [apiRef]);

  const dismissFlag = useCallback(() => {
    if (live.current.flag?.key) audit.current.dismissed.add(live.current.flag.key);
    clearFlag();
  }, [clearFlag]);

  // ── History ───────────────────────────────────────────────────────────
  const finishAttempt = useCallback(
    (outcome) => {
      const q = live.current.question;
      if (!q || recorded.current) return;
      recorded.current = true;
      setHistory((prev) =>
        [
          {
            id: q.id,
            topic: q.topic,
            difficulty: q.difficulty,
            problem: q.problem.slice(0, 220),
            outcome,
            hints: live.current.hints,
            seconds: Math.round((Date.now() - q.startedAt) / 1000),
            at: Date.now(),
          },
          ...(Array.isArray(prev) ? prev : []),
        ].slice(0, HISTORY_LIMIT),
      );
    },
    [setHistory],
  );

  // ── Question lifecycle ────────────────────────────────────────────────
  const resetWork = useCallback(() => {
    const api = apiRef.current;
    if (api) {
      api.updateScene({ elements: [], captureUpdate: "IMMEDIATELY" });
      api.history?.clear?.();
    }
    reader.current.reset();
    ink.current = { lastAt: 0, strokes: 0 };
    audit.current = { busy: false, lastAt: 0, count: 0, fingerprint: "", dismissed: new Set() };
    setHints([]);
    setSolution(null);
    setResult(null);
    setFlag(null);
    setDebug((d) => ({ ...d, steps: [], ocr: null }));
  }, [apiRef]);

  const start = useCallback(
    async (topic, difficulty) => {
      const cleanTopic = String(topic || "").trim();
      if (!cleanTopic) return;
      const prevPhase = live.current.phase;
      if (live.current.question && prevPhase === "solving") finishAttempt("skipped");
      if (live.current.question && prevPhase === "revealed") finishAttempt("revealed");
      setRequest({ topic: cleanTopic, difficulty });
      setPhase("generating");
      try {
        const avoid = [live.current.question?.problem, ...(history || []).slice(0, 3).map((h) => h.problem)]
          .filter(Boolean)
          .map((p) => p.slice(0, 140));
        const data = await post("question", { topic: cleanTopic, difficulty, avoid });
        resetWork();
        recorded.current = false;
        setQuestion({ ...data, id: uid(), startedAt: Date.now() });
        setPhase("solving");
        log(`New question · ${data.topic} (${data.difficulty})`);
      } catch (error) {
        setPhase(live.current.question ? (prevPhase === "generating" ? "solving" : prevPhase) : "idle");
        notify(error.message || "Couldn't write a question.", "error");
      }
    },
    [finishAttempt, history, log, notify, resetWork, setRequest],
  );

  const next = useCallback(() => start(request.topic, request.difficulty), [request, start]);

  const requestHint = useCallback(async () => {
    const q = live.current.question;
    if (!q || hints.length >= q.hintCount) return;
    setActivity("hint");
    try {
      const { hint } = await post("reveal", { ticket: q.ticket, kind: "hint", index: hints.length });
      setHints((prev) => [...prev, hint]);
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setActivity(null);
    }
  }, [hints.length, notify]);

  const revealSolution = useCallback(async () => {
    const q = live.current.question;
    if (!q) return;
    setActivity("solution");
    try {
      const data = await post("reveal", { ticket: q.ticket, kind: "solution" });
      setSolution(data);
      clearFlag();
      if (live.current.phase === "solving") setPhase("revealed");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setActivity(null);
    }
  }, [clearFlag, notify]);

  // ── Final answer check ────────────────────────────────────────────────
  const check = useCallback(
    async (typedAnswer = "") => {
      const api = apiRef.current;
      const q = live.current.question;
      if (!api || !q || activity === "checking") return;
      setActivity("checking");
      setResult(null);
      try {
        const hasInk = studentElements(api.getSceneElements()).length > 0;
        const { steps } = hasInk ? await reader.current.read(api) : { steps: [] };
        setDebug((d) => ({ ...d, steps, ocr: reader.current.lastDebug }));
        const res = await post("check", { ticket: q.ticket, steps: slim(steps), answer: typedAnswer });
        if (live.current.question?.id !== q.id) return;
        log(`Check · read "${res.readAs}" → ${res.correct ? "correct" : "incorrect"}`);
        if (res.correct) {
          clearFlag();
          setResult(res);
          setQuestion((prev) => (prev ? { ...prev, solvedAt: Date.now() } : prev));
          setPhase((p) => (p === "revealed" ? p : "solved"));
          if (live.current.phase === "solving") finishAttempt("solved");
          return;
        }
        const step = res.step ? steps.find((s) => s.label === res.step) : null;
        if (step && res.feedback) {
          await raiseFlag(step, res.feedback, "check");
          setResult({ ...res, feedback: "" });
        } else {
          setResult(res);
        }
      } catch (error) {
        notify(error.message || "Couldn't check that.", "error");
      } finally {
        setActivity(null);
      }
    },
    [activity, apiRef, clearFlag, finishAttempt, log, notify, raiseFlag],
  );

  // ── Background audit ──────────────────────────────────────────────────
  const runAudit = useCallback(async () => {
    const api = apiRef.current;
    const q = live.current.question;
    if (!api || !q) return;
    const a = audit.current;
    a.busy = true;
    ink.current.strokes = 0;
    setActivity("reading");
    try {
      const { steps, ocrCalls } = await reader.current.read(api);
      setDebug((d) => ({ ...d, steps, ocr: ocrCalls ? reader.current.lastDebug : d.ocr }));
      const fingerprint = workFingerprint(steps);
      if (!steps.length || fingerprint === a.fingerprint) {
        log(`Audit skipped · ${steps.length ? "working unchanged" : "nothing readable"}`);
        return;
      }
      a.fingerprint = fingerprint;
      a.lastAt = Date.now();
      a.count += 1;
      setActivity("auditing");
      const res = await post("audit", { ticket: q.ticket, steps: slim(steps) });
      if (live.current.question?.id !== q.id || live.current.phase !== "solving") return;

      const current = live.current.flag;
      const keys = new Set(steps.map((s) => s.key));
      if (res.status === "mistake") {
        const step = steps.find((s) => s.label === res.step) || null;
        log(`Audit · mistake at ${res.step || "?"}`);
        if (step && (a.dismissed.has(step.key) || current?.key === step.key)) return;
        await raiseFlag(step, res.feedback, "audit");
      } else {
        log("Audit · looks fine");
        if (current?.source === "audit" && current.key && !keys.has(current.key)) {
          clearFlag();
          notify("Nice — that step looks fixed.", "success");
        }
      }
    } catch (error) {
      log(`Audit failed · ${error.message}`);
    } finally {
      a.busy = false;
      setActivity((value) => (value === "reading" || value === "auditing" ? null : value));
    }
  }, [apiRef, clearFlag, log, notify, raiseFlag]);

  useEffect(() => {
    if (!autoCheck || phase !== "solving") return;
    const timer = setInterval(() => {
      const a = audit.current;
      const now = Date.now();
      if (a.busy || canvasRef.current?.pointerDown) return;
      if (ink.current.strokes < MIN_NEW_STROKES) return;
      if (now - ink.current.lastAt < IDLE_MS) return;
      if (now - a.lastAt < MIN_GAP_MS || a.count >= MAX_AUDITS) return;
      runAudit();
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [autoCheck, phase, runAudit, canvasRef]);

  /** Canvas reports student ink changes (strokes added/erased). */
  const onInk = useCallback((changed) => {
    ink.current.lastAt = Date.now();
    ink.current.strokes += changed;
  }, []);

  const clearCanvas = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    api.updateScene({ elements: [], captureUpdate: "IMMEDIATELY" });
    reader.current.reset();
    audit.current.fingerprint = "";
    setFlag(null);
    setResult(null);
  }, [apiRef]);

  const clearHistory = useCallback(() => setHistory([]), [setHistory]);

  return {
    phase, question, request, hints, solution, result, flag, activity, notice, history, debug,
    start, next, requestHint, revealSolution, check, focusFlag, dismissFlag, onInk, clearCanvas,
    clearHistory, setNotice,
  };
}
