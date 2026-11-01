"use client";

import { useEffect, useState } from "react";
import { onUsage, usage } from "@/lib/tutor/api";
import { IconClose, IconTrash } from "./icons";

export function Panel({ title, open, onClose, children }) {
  useEffect(() => {
    if (!open) return;
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, onClose]);

  return (
    <>
      {open && <div className="panel-backdrop" onClick={onClose} />}
      <aside className={`panel ${open ? "is-open" : ""}`} aria-hidden={!open} aria-label={title}>
        <header className="panel__head">
          <span className="eyebrow">{title}</span>
          <button className="btn btn--ghost btn--icon" onClick={onClose} aria-label="Close panel">
            <IconClose size={13} />
          </button>
        </header>
        <div className="panel__body thin-scroll">{open && children}</div>
      </aside>
    </>
  );
}

// ── Progress ────────────────────────────────────────────────────────────
const fmt = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
const OUTCOME = { solved: "Solved", revealed: "Viewed solution", skipped: "Skipped" };

function streakOf(history) {
  let n = 0;
  for (const h of history) {
    if (h.outcome !== "solved") break;
    n++;
  }
  return n;
}

export function ProgressPanel({ history, onClear }) {
  const [confirm, setConfirm] = useState(false);
  if (!history.length) {
    return <p className="panel__empty">Questions you finish will show up here, with your time and how many hints you used.</p>;
  }
  const solved = history.filter((h) => h.outcome === "solved");
  const solvedTimes = solved.map((h) => h.seconds).sort((a, b) => a - b);
  const stats = [
    { label: "Solved", value: `${solved.length}/${history.length}` },
    { label: "Streak", value: streakOf(history) },
    { label: "Median time", value: solvedTimes.length ? fmt(solvedTimes[Math.floor(solvedTimes.length / 2)]) : "—" },
    { label: "Unaided", value: solved.filter((h) => !h.hints).length },
  ];
  return (
    <>
      <div className="stats">
        {stats.map((s) => (
          <div key={s.label} className="stat">
            <span className="stat__value">{s.value}</span>
            <span className="stat__label">{s.label}</span>
          </div>
        ))}
      </div>
      <ul className="history">
        {history.map((h) => (
          <li key={h.id} className="history__item">
            <div className="history__top">
              <span className={`history__badge is-${h.outcome}`}>{OUTCOME[h.outcome]}</span>
              <span className="history__topic">{h.topic}</span>
              <span className="history__meta mono">{fmt(h.seconds)}</span>
            </div>
            <p className="history__problem">{h.problem.replace(/\$+/g, "")}</p>
            <span className="history__meta">
              {h.difficulty} · {h.hints ? `${h.hints} hint${h.hints > 1 ? "s" : ""}` : "no hints"} ·{" "}
              {new Date(h.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
            </span>
          </li>
        ))}
      </ul>
      <div className="panel__footer">
        {confirm ? (
          <>
            <span>Clear all progress?</span>
            <button className="btn btn--sm" onClick={() => { onClear(); setConfirm(false); }}>Clear</button>
            <button className="btn btn--ghost btn--sm" onClick={() => setConfirm(false)}>Cancel</button>
          </>
        ) : (
          <button className="btn btn--ghost btn--sm" onClick={() => setConfirm(true)}>
            <IconTrash size={13} /> Clear history
          </button>
        )}
      </div>
    </>
  );
}

// ── Settings ────────────────────────────────────────────────────────────
function Toggle({ label, hint, checked, onChange }) {
  return (
    <label className="setting">
      <span>
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>
      <button type="button" role="switch" aria-checked={checked} className="switch" onClick={() => onChange(!checked)} />
    </label>
  );
}

export function SettingsPanel({ settings, isDark, onChange, onClearCanvas }) {
  const set = (patch) => onChange({ ...settings, ...patch });
  return (
    <div className="settings">
      <span className="eyebrow settings__group">Tutor</span>
      <Toggle
        label="Check my working as I go"
        hint="After you pause, the tutor reads new steps and points out a clear mistake. It stays quiet otherwise."
        checked={settings.autoCheck}
        onChange={(v) => set({ autoCheck: v })}
      />
      <span className="eyebrow settings__group">Canvas</span>
      <Toggle label="Dark mode" hint="Easier on the eyes at night" checked={isDark} onChange={(v) => set({ theme: v ? "dark" : "light" })} />
      <Toggle label="Gridlines" hint="A faint square grid to keep your working neat" checked={settings.grid} onChange={(v) => set({ grid: v })} />
      <button className="btn settings__clear" onClick={onClearCanvas}>
        <IconTrash size={14} /> Clear canvas
      </button>
      <span className="eyebrow settings__group">Developer</span>
      <Toggle label="Debug panel" hint="Shows OCR crops, transcribed steps and AI call counts" checked={settings.debug} onChange={(v) => set({ debug: v })} />
    </div>
  );
}

// ── Debug ───────────────────────────────────────────────────────────────
export function DebugPanel({ debug }) {
  const [counts, setCounts] = useState(() => ({ ...usage }));
  useEffect(() => onUsage(setCounts), []);
  return (
    <div className="debug">
      <span className="eyebrow">API calls this session</span>
      <div className="debug__counts">
        {Object.entries(counts).map(([k, v]) => (
          <span key={k} className="mono">
            {k} <strong>{v}</strong>
          </span>
        ))}
      </div>
      <p className="debug__note">reveal and literal-match checks cost no AI tokens.</p>

      <span className="eyebrow">Transcribed steps ({debug.steps.length})</span>
      {debug.steps.length ? (
        debug.steps.map((s) => (
          <pre key={s.key} className="debug__pre">
            <b>{s.label}</b> {s.latex}
          </pre>
        ))
      ) : (
        <p className="debug__note">Nothing read yet.</p>
      )}

      {debug.ocr?.image && (
        <>
          <span className="eyebrow">Last OCR image ({debug.ocr.parts} part{debug.ocr.parts > 1 ? "s" : ""})</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL preview */}
          <img src={debug.ocr.image} alt="Image sent to OCR" className="debug__img" />
        </>
      )}

      <span className="eyebrow">Events</span>
      <ul className="debug__log mono">
        {debug.events.map((e) => (
          <li key={e.id}>
            <time>{new Date(e.at).toLocaleTimeString([], { hour12: false })}</time> {e.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
