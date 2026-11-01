"use client";

import { useEffect, useRef, useState } from "react";
import MarkdownMath, { InlineMath } from "./MarkdownMath";
import {
  IconAlert, IconBook, IconBulb, IconCheck, IconChevron, IconClose,
  IconKeyboard, IconRefresh, IconTarget, Spinner,
} from "./icons";

function useElapsed(startedAt, stoppedAt) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt || stoppedAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt, stoppedAt]);
  const seconds = Math.max(0, Math.round(((stoppedAt || now) - (startedAt || now)) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

const DIFFICULTY_LABEL = { easy: "Easy", medium: "Medium", hard: "Hard" };

export default function QuestionCard({ tutor, onChangeTopic }) {
  const { question, phase, hints, solution, result, flag, activity } = tutor;
  const [collapsed, setCollapsed] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [confirmReveal, setConfirmReveal] = useState(false);
  const typedRef = useRef(null);
  const elapsed = useElapsed(question?.startedAt, question?.solvedAt);

  const solved = phase === "solved";
  const generating = phase === "generating";
  const checking = activity === "checking";
  const hintsLeft = Math.max(0, (question?.hintCount || 0) - hints.length);
  const wrong = result && !result.correct;

  useEffect(() => {
    if (typing) typedRef.current?.focus();
  }, [typing]);

  // A fresh question resets the card's local UI.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- reset local UI per question */
    setTyping(false);
    setTyped("");
    setConfirmReveal(false);
    setCollapsed(false);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [question?.id]);

  if (!question) return null;

  const submitTyped = (e) => {
    e.preventDefault();
    if (typed.trim()) tutor.check(typed.trim());
  };

  return (
    <div className="qcard-wrap">
      <article className={`qcard anim-slide-down ${solved ? "qcard--solved" : ""}`} aria-busy={generating}>
        <header className="qcard__head">
          <span className={`qcard__dot ${solved ? "is-solved" : ""}`} />
          <span className="eyebrow qcard__topic">{solved ? "Solved" : question.topic}</span>
          <span className="qcard__meta">{DIFFICULTY_LABEL[question.difficulty]}</span>
          <span className="qcard__meta mono" title="Time on this question">{elapsed}</span>
          <span className="qcard__spacer" />
          <button className="btn btn--ghost btn--sm" onClick={onChangeTopic} disabled={generating}>
            Change topic
          </button>
          <button
            className="btn btn--ghost btn--icon"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Expand question" : "Collapse question"}
            title={collapsed ? "Expand" : "Collapse"}
          >
            <IconChevron size={14} up={!collapsed} />
          </button>
        </header>

        {!collapsed && (
          <>
            <div className={`qcard__body ${generating ? "is-dim" : ""}`}>
              <MarkdownMath className="qcard__problem">{question.problem}</MarkdownMath>

              {hints.length > 0 && (
                <ol className="qcard__hints">
                  {hints.map((hint, i) => (
                    <li key={i} className="anim-fade-up">
                      <IconBulb size={14} />
                      <MarkdownMath>{hint}</MarkdownMath>
                    </li>
                  ))}
                </ol>
              )}

              {solution && (
                <section className="qcard__solution anim-fade-up thin-scroll">
                  <span className="eyebrow">Worked solution</span>
                  <MarkdownMath>{solution.solution || `Answer: $${solution.answer}$`}</MarkdownMath>
                </section>
              )}
            </div>

            {solved && (
              <div className="qcard__success anim-correct" role="status">
                <span className="qcard__success-icon"><IconCheck size={18} /></span>
                <div>
                  <strong>Correct!</strong>
                  <span>
                    {elapsed} · {hints.length ? `${hints.length} hint${hints.length > 1 ? "s" : ""}` : "no hints"}
                  </span>
                </div>
                {result?.readAs && <InlineMath latex={result.readAs} />}
              </div>
            )}

            {flag && !solved && (
              <div className="callout callout--warn anim-fade-up" role="status">
                <IconAlert size={15} />
                <div className="callout__text">
                  {flag.label && <span className="eyebrow">{flag.label}</span>}
                  <p>{flag.feedback}</p>
                </div>
                <div className="callout__actions">
                  {flag.bounds && (
                    <button className="btn btn--ghost btn--sm" onClick={tutor.focusFlag}>
                      <IconTarget size={13} /> Show me
                    </button>
                  )}
                  <button className="btn btn--ghost btn--icon" onClick={tutor.dismissFlag} aria-label="Dismiss">
                    <IconClose size={12} />
                  </button>
                </div>
              </div>
            )}

            {wrong && !solved && (
              <div className="callout callout--danger anim-fade-up" role="status">
                <IconClose size={15} />
                <div className="callout__text">
                  {result.readAs ? (
                    <p className="callout__read">
                      Not quite. I read your answer as <InlineMath latex={result.readAs} />
                    </p>
                  ) : null}
                  {result.feedback && <p>{result.feedback}</p>}
                </div>
                {!typing && (
                  <button className="btn btn--ghost btn--sm" onClick={() => setTyping(true)}>
                    Misread? Type it
                  </button>
                )}
              </div>
            )}

            <footer className="qcard__actions">
              {solved || phase === "revealed" ? (
                <>
                  <span className="qcard__spacer" />
                  {phase === "revealed" && (
                    <button className="btn" onClick={() => tutor.check()} disabled={checking || generating}>
                      {checking ? <Spinner /> : <IconCheck size={14} />} Check my answer
                    </button>
                  )}
                  <button className="btn btn--primary" onClick={tutor.next} disabled={generating}>
                    {generating ? <Spinner /> : <IconRefresh size={14} />}
                    {generating ? "Writing…" : "Next question"}
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="btn"
                    onClick={tutor.requestHint}
                    disabled={!hintsLeft || activity === "hint" || generating}
                    title={hintsLeft ? `${hintsLeft} hint${hintsLeft > 1 ? "s" : ""} left` : "No hints left"}
                  >
                    {activity === "hint" ? <Spinner /> : <IconBulb size={14} />}
                    Hint{hintsLeft ? ` · ${hintsLeft}` : ""}
                  </button>
                  {confirmReveal ? (
                    <span className="qcard__confirm anim-fade-up">
                      Show the full solution?
                      <button className="btn btn--sm" onClick={tutor.revealSolution} disabled={activity === "solution"}>
                        {activity === "solution" ? <Spinner size={12} /> : null} Show
                      </button>
                      <button className="btn btn--ghost btn--sm" onClick={() => setConfirmReveal(false)}>
                        Keep trying
                      </button>
                    </span>
                  ) : (
                    <button className="btn btn--ghost" onClick={() => setConfirmReveal(true)} disabled={generating}>
                      <IconBook size={14} /> Solution
                    </button>
                  )}
                  <span className="qcard__spacer" />
                  {typing ? (
                    <form className="qcard__typed anim-fade-up" onSubmit={submitTyped}>
                      <input
                        ref={typedRef}
                        className="input"
                        value={typed}
                        onChange={(e) => setTyped(e.target.value)}
                        placeholder="Your answer, e.g. x = 3/2"
                        maxLength={200}
                        onKeyDown={(e) => e.key === "Escape" && setTyping(false)}
                        aria-label="Type your answer"
                      />
                      <button className="btn btn--primary" type="submit" disabled={!typed.trim() || checking}>
                        {checking ? <Spinner /> : <IconCheck size={14} />} Check
                      </button>
                    </form>
                  ) : (
                    <>
                      <button className="btn btn--ghost btn--icon" onClick={() => setTyping(true)} title="Type your answer instead" aria-label="Type answer">
                        <IconKeyboard size={15} />
                      </button>
                      <button className="btn btn--primary" onClick={() => tutor.check()} disabled={checking || generating}>
                        {checking ? <Spinner /> : <IconCheck size={14} />}
                        {checking ? "Checking…" : "Check answer"}
                      </button>
                    </>
                  )}
                </>
              )}
            </footer>
          </>
        )}
      </article>
    </div>
  );
}
