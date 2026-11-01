"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import "@excalidraw/excalidraw/index.css";
import { isTutorMark } from "@/lib/canvas/clustering";
import { isEraseScribble, scribbleTouches } from "@/lib/canvas/scribble";
import { boundsOf } from "@/lib/canvas/geometry";
import { usePersistentState } from "@/hooks/usePersistentState";
import ColorWheelPicker from "./ColorWheelPicker";

const Excalidraw = dynamic(async () => (await import("@excalidraw/excalidraw")).Excalidraw, { ssr: false });

const ERASE_MS = 280;
const GRID_STEP = 20;
const smartInkFor = (dark) => (dark ? "#ffffff" : "#1e1e1e");

/**
 * The drawing surface. Owns everything that is purely about ink:
 * Excalidraw setup, gridlines, scribble-to-erase, Intelligent Contrast
 * ink and the colour wheel. Reports ink activity upward via `onInk`.
 */
export default function CanvasStage({ isDark, showGrid, onApi, onInk, stateRef }) {
  const apiRef = useRef(null);
  const gridRef = useRef(null);
  const prevIds = useRef(null);
  const erasing = useRef(false);
  const pendingScribble = useRef(null);
  const smartInkIds = useRef(new Set());
  const useSmartInk = useRef(true);
  const [ready, setReady] = useState(false);
  const [sparkles, setSparkles] = useState([]);
  const [ink, setInk] = useState({ smart: true, color: "#1e1e1e" });
  const [recent, setRecent] = usePersistentState("tutor.recentColors", []);

  useEffect(() => {
    useSmartInk.current = ink.smart;
  }, [ink.smart]);

  const syncGrid = useCallback((appState) => {
    const grid = gridRef.current;
    if (!grid || !appState) return;
    // scrollX/Y are scene units; convert to screen px before the modulo.
    const zoom = appState.zoom?.value ?? 1;
    const step = GRID_STEP * zoom;
    const mod = (v) => (((v * zoom) % step) + step) % step;
    grid.style.backgroundSize = `${step}px ${step}px`;
    grid.style.backgroundPosition = `${mod(appState.scrollX ?? 0)}px ${mod(appState.scrollY ?? 0)}px`;
  }, []);

  // Theme flip for Intelligent Contrast strokes only — custom colours are
  // left exactly as the student picked them.
  useEffect(() => {
    const api = apiRef.current;
    if (!ready || !api) return;
    const resolved = smartInkFor(isDark);
    const ids = smartInkIds.current;
    if (ids.size) {
      let changed = false;
      const next = api.getSceneElements().map((el) => {
        if (!ids.has(el.id) || el.strokeColor === resolved) return el;
        changed = true;
        return { ...el, strokeColor: resolved };
      });
      if (changed) api.updateScene({ elements: next, captureUpdate: "NEVER" });
    }
    if (useSmartInk.current) {
      api.updateScene({ appState: { currentItemStrokeColor: resolved }, captureUpdate: "NEVER" });
    }
  }, [isDark, ready]);

  useEffect(() => {
    if (showGrid && apiRef.current) syncGrid(apiRef.current.getAppState());
  }, [showGrid, syncGrid]);

  const applyScribbleErase = useCallback(() => {
    const api = apiRef.current;
    const id = pendingScribble.current;
    pendingScribble.current = null;
    if (!api || !id || erasing.current) return;
    const scene = api.getSceneElements();
    const live = scene.filter((el) => !el.isDeleted && !isTutorMark(el));
    const scribble = live.find((el) => el.id === id);
    if (!scribble || !isEraseScribble(scribble)) return;
    const touched = new Set(live.filter((el) => el.id !== id && scribbleTouches(scribble, el)).map((el) => el.id));
    if (!touched.size) return;
    touched.add(id);

    const bounds = boundsOf(live.filter((el) => touched.has(el.id)));
    const appState = api.getAppState();
    if (bounds) {
      const zoom = appState.zoom?.value || 1;
      const pad = 16;
      const effect = {
        id: `${Date.now()}`,
        left: (bounds.minX + appState.scrollX - pad) * zoom,
        top: (bounds.minY + appState.scrollY - pad) * zoom,
        width: (bounds.maxX - bounds.minX + pad * 2) * zoom,
        height: (bounds.maxY - bounds.minY + pad * 2) * zoom,
      };
      setSparkles((prev) => [...prev, effect]);
      setTimeout(() => setSparkles((prev) => prev.filter((s) => s.id !== effect.id)), ERASE_MS + 300);
    }

    erasing.current = true;
    const steps = 8;
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      const done = step >= steps;
      const ratio = 1 - step / steps;
      api.updateScene({
        elements: api.getSceneElements().map((el) =>
          !touched.has(el.id) ? el : done ? { ...el, isDeleted: true } : { ...el, opacity: Math.round((el.opacity ?? 100) * ratio) },
        ),
        captureUpdate: done ? "IMMEDIATELY" : "NEVER",
      });
      if (done) {
        clearInterval(timer);
        erasing.current = false;
      }
    }, ERASE_MS / steps);
  }, []);

  useEffect(() => {
    const down = () => stateRef.current && (stateRef.current.pointerDown = true);
    const up = () => {
      if (stateRef.current) stateRef.current.pointerDown = false;
      onInk(0); // a stroke just finished: restart the idle clock
      applyScribbleErase();
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [applyScribbleErase, onInk, stateRef]);

  const handleChange = useCallback(
    (elements, appState) => {
      const api = apiRef.current;
      if (!api) return;
      if (!appState.zenModeEnabled) api.updateScene({ appState: { zenModeEnabled: true }, captureUpdate: "NEVER" });
      syncGrid(appState);
      if (erasing.current) return;

      const live = elements.filter((el) => !el.isDeleted && !isTutorMark(el));
      const ids = new Set(live.map((el) => el.id));
      if (!prevIds.current) {
        prevIds.current = ids;
        return;
      }
      const added = live.filter((el) => !prevIds.current.has(el.id));
      let removed = 0;
      for (const id of prevIds.current) if (!ids.has(id)) removed++;
      if (!added.length && !removed) return;
      prevIds.current = ids;

      // Remember Intelligent Contrast strokes by id only. Never mutate the
      // scene here: the student may be mid-stroke, and replacing
      // Excalidraw's in-progress element collapses it to a single point.
      const colours = [];
      for (const el of added) {
        if (!el.strokeColor || el.strokeColor === "transparent") continue;
        if (useSmartInk.current) smartInkIds.current.add(el.id);
        else colours.push(el.strokeColor.toLowerCase());
      }
      if (colours.length) {
        setRecent((prev) => [...new Set([...colours, ...(prev || [])])].slice(0, 6));
      }
      const scribble = [...added].reverse().find((el) => el.type === "freedraw");
      if (scribble) pendingScribble.current = scribble.id;
      onInk(added.length + removed);
    },
    [onInk, setRecent, syncGrid],
  );

  const setApi = useCallback(
    (api) => {
      apiRef.current = api;
      onApi(api);
      if (api) {
        setReady(true);
        // Students want to write immediately: start on the pen.
        setTimeout(() => api.setActiveTool?.({ type: "freedraw" }), 0);
      }
    },
    [onApi],
  );

  function pickColor(color) {
    setInk({ smart: false, color });
    apiRef.current?.updateScene({ appState: { currentItemStrokeColor: color }, captureUpdate: "NEVER" });
  }
  function pickSmart() {
    setInk({ smart: true, color: smartInkFor(isDark) });
    apiRef.current?.updateScene({ appState: { currentItemStrokeColor: smartInkFor(isDark) }, captureUpdate: "NEVER" });
  }

  return (
    <section className="stage">
      {showGrid && <div ref={gridRef} className="stage__grid" />}
      <Excalidraw
        theme={isDark ? "dark" : "light"}
        excalidrawAPI={setApi}
        onChange={handleChange}
        UIOptions={{
          canvasActions: {
            loadScene: false, saveToActiveFile: false, export: false, saveAsImage: false,
            toggleTheme: false, changeViewBackgroundColor: false, clearCanvas: false,
          },
          tools: { image: false },
        }}
        initialData={{
          appState: {
            viewBackgroundColor: "transparent",
            zenModeEnabled: true,
            currentItemStrokeColor: smartInkFor(isDark),
            currentItemRoughness: 0,
            currentItemStrokeWidth: 1,
          },
        }}
      />
      {sparkles.map((s) => (
        <div key={s.id} className="sparkles" style={{ left: s.left, top: s.top, width: s.width, height: s.height }}>
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            const ox = Math.max(12, s.width * 0.46), oy = Math.max(10, s.height * 0.46);
            return (
              <span
                key={i}
                style={{
                  "--sx": `${s.width / 2 + Math.cos(a) * ox}px`,
                  "--sy": `${s.height / 2 + Math.sin(a) * oy}px`,
                  "--dx": `${s.width / 2 + Math.cos(a) * (ox + 16)}px`,
                  "--dy": `${s.height / 2 + Math.sin(a) * (oy + 16)}px`,
                  animationDelay: `${i * 18}ms`,
                }}
              />
            );
          })}
        </div>
      ))}
      <ColorWheelPicker
        color={ink.color}
        useDefaultInk={ink.smart}
        recent={recent || []}
        isDark={isDark}
        onPick={pickColor}
        onPickDefault={pickSmart}
      />
    </section>
  );
}
