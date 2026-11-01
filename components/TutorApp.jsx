"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "katex/dist/katex.min.css";
import "./ui.css";
import CanvasStage from "./CanvasStage";
import QuestionCard from "./QuestionCard";
import StartComposer from "./StartComposer";
import Rail from "./Rail";
import Toast from "./Toast";
import { DebugPanel, Panel, ProgressPanel, SettingsPanel } from "./Panels";
import { useTutor } from "@/hooks/useTutor";
import { usePersistentState } from "@/hooks/usePersistentState";

const DEFAULT_SETTINGS = { theme: null, grid: false, autoCheck: true, debug: false };
const PANEL_TITLES = { progress: "Progress", settings: "Settings", debug: "Debug" };

function useSystemDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read media query after mount
    setDark(mq.matches);
    const on = (e) => setDark(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return dark;
}

export default function TutorApp() {
  const [stored, setSettings] = usePersistentState("tutor.settings", DEFAULT_SETTINGS);
  const settings = { ...DEFAULT_SETTINGS, ...stored };
  const systemDark = useSystemDark();
  const isDark = settings.theme ? settings.theme === "dark" : systemDark;

  const apiRef = useRef(null);
  const canvasRef = useRef({ pointerDown: false });
  const [panel, setPanel] = useState(null);
  const [composerOpen, setComposerOpen] = useState(false);

  const tutor = useTutor({ apiRef, canvasRef, autoCheck: settings.autoCheck });

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
  }, [isDark]);

  const onApi = useCallback((api) => {
    apiRef.current = api;
  }, []);

  const togglePanel = useCallback((id) => setPanel((p) => (p === id ? null : id)), []);
  const closePanel = useCallback(() => setPanel(null), []);
  const { setNotice } = tutor;
  const clearNotice = useCallback(() => setNotice(null), [setNotice]);

  const recentTopics = useMemo(
    () => [...new Set((tutor.history || []).map((h) => h.topic))].slice(0, 3),
    [tutor.history],
  );

  const start = async (topic, difficulty) => {
    await tutor.start(topic, difficulty);
    setComposerOpen(false);
  };

  const status = tutor.activity === "reading" || tutor.activity === "auditing" || tutor.activity === "checking"
    ? tutor.activity
    : tutor.phase === "solving"
      ? settings.autoCheck ? "watching" : "paused"
      : "idle";

  const hasQuestion = Boolean(tutor.question);
  const firstGeneration = tutor.phase === "generating" && !hasQuestion;

  return (
    <main className="app">
      <CanvasStage
        isDark={isDark}
        showGrid={settings.grid}
        onApi={onApi}
        onInk={tutor.onInk}
        stateRef={canvasRef}
      />

      {hasQuestion ? (
        <QuestionCard tutor={tutor} onChangeTopic={() => setComposerOpen(true)} />
      ) : (
        <StartComposer
          initial={tutor.request}
          busy={firstGeneration}
          recentTopics={recentTopics}
          onStart={start}
        />
      )}

      {composerOpen && hasQuestion && (
        <StartComposer
          asDialog
          initial={tutor.request}
          busy={tutor.phase === "generating"}
          recentTopics={recentTopics}
          onStart={start}
          onClose={() => setComposerOpen(false)}
        />
      )}

      <Toast notice={tutor.notice} onDone={clearNotice} />

      <Panel title={PANEL_TITLES[panel] || ""} open={Boolean(panel)} onClose={closePanel}>
        {panel === "progress" && <ProgressPanel history={tutor.history || []} onClear={tutor.clearHistory} />}
        {panel === "settings" && (
          <SettingsPanel
            settings={settings}
            isDark={isDark}
            onChange={setSettings}
            onClearCanvas={() => {
              tutor.clearCanvas();
              closePanel();
            }}
          />
        )}
        {panel === "debug" && <DebugPanel debug={tutor.debug} />}
      </Panel>

      <Rail active={panel} onToggle={togglePanel} showDebug={settings.debug} status={status} />
    </main>
  );
}
