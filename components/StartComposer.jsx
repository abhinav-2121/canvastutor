"use client";

import { useEffect, useRef, useState } from "react";
import { IconArrowRight, IconBox, IconClose, IconPen, IconScribble, Spinner } from "./icons";

const SUGGESTIONS = [
  "Quadratic equations",
  "Integration by parts",
  "Chain rule",
  "Projectile motion",
  "Conditional probability",
  "Simultaneous equations",
  "Circuits (Ohm's law)",
  "Stoichiometry",
];
const LEVELS = ["easy", "medium", "hard"];

/** Topic + difficulty picker. Centred on an empty canvas; a dialog otherwise. */
export default function StartComposer({ initial, busy, recentTopics = [], onStart, onClose, asDialog }) {
  const [topic, setTopic] = useState(initial?.topic || "");
  const [difficulty, setDifficulty] = useState(initial?.difficulty || "medium");
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!asDialog) return;
    const esc = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [asDialog, onClose]);

  const submit = (value = topic) => {
    if (!value.trim() || busy) return;
    onStart(value.trim(), difficulty);
  };

  const chips = [...new Set([...recentTopics, ...SUGGESTIONS])].slice(0, 8);

  const card = (
    <div className={`composer anim-slide-down ${asDialog ? "composer--dialog" : ""}`} role={asDialog ? "dialog" : undefined}>
      {asDialog && (
        <button className="btn btn--ghost btn--icon composer__close" onClick={onClose} aria-label="Close">
          <IconClose size={14} />
        </button>
      )}
      <h1 className="composer__title">What do you want to practise?</h1>
      <p className="composer__lede">You get one question at a time. Work it out by hand, and the tutor checks your steps quietly as you go.</p>

      <form
        className="composer__form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          ref={inputRef}
          className="input composer__input"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="e.g. completing the square, SUVAT, eigenvalues…"
          maxLength={200}
          aria-label="Topic"
        />
        <div className="composer__row">
          <div className="segmented" role="group" aria-label="Difficulty">
            {LEVELS.map((level) => (
              <button key={level} type="button" aria-pressed={difficulty === level} onClick={() => setDifficulty(level)}>
                {level[0].toUpperCase() + level.slice(1)}
              </button>
            ))}
          </div>
          <button className="btn btn--primary composer__go" type="submit" disabled={!topic.trim() || busy}>
            {busy ? <Spinner /> : null}
            {busy ? "Writing question…" : "Start"}
            {!busy && <IconArrowRight size={14} />}
          </button>
        </div>
      </form>

      <div className="composer__chips">
        {chips.map((chip) => (
          <button key={chip} className="chip" type="button" disabled={busy} onClick={() => { setTopic(chip); submit(chip); }}>
            {chip}
          </button>
        ))}
      </div>

      {!asDialog && (
        <ul className="composer__tips">
          <li><IconPen size={15} /> Write your working on the canvas</li>
          <li><IconBox size={15} /> Draw a box around your final answer</li>
          <li><IconScribble size={15} /> Scribble over anything to erase it</li>
        </ul>
      )}
    </div>
  );

  if (!asDialog) return <div className="composer-wrap">{card}</div>;
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>
      {card}
    </div>
  );
}
