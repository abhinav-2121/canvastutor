"use client";

import { useEffect, useRef, useState } from "react";

const SIZE = 200;
const R = SIZE / 2;

function hexToHsl(hex) {
  const raw = String(hex || "").trim().toLowerCase().replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/.test(raw)) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(raw.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

function hslChannels(h, s, l) {
  s /= 100;
  l /= 100;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  });
}
const hslToHex = (h, s, l) =>
  `#${hslChannels(h, s, l).map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("")}`;

const polarToHue = (x, y) => ((Math.atan2(y, x) * 180) / Math.PI + 90 + 360) % 360;

/**
 * Floating stroke-colour picker: HSL wheel (hue = angle, saturation =
 * radius), a lightness slider, recent colours, and "Intelligent Contrast"
 * ink that flips between near-black and white with the theme.
 */
export default function ColorWheelPicker({ color, useDefaultInk, recent, isDark, onPick, onPickDefault }) {
  const [open, setOpen] = useState(false);
  const [lightness, setLightness] = useState(50);
  const [dot, setDot] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const rootRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const n = Math.round(SIZE * dpr);
    canvas.width = canvas.height = n;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(n, n);
    const half = n / 2;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const dx = x - half, dy = y - half, dist = Math.hypot(dx, dy), i = (y * n + x) * 4;
        if (dist > half) continue;
        const [r, g, b] = hslChannels(polarToHue(dx, dy), Math.min(100, (dist / half) * 100), lightness);
        img.data[i] = r * 255;
        img.data[i + 1] = g * 255;
        img.data[i + 2] = b * 255;
        img.data[i + 3] = dist > half - 1.5 ? (255 * (half - dist)) / 1.5 : 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [open, lightness]);

  useEffect(() => {
    if (!open) return;
    const hsl = useDefaultInk ? null : hexToHsl(color);
    const rad = hsl ? ((hsl.h - 90) * Math.PI) / 180 : 0;
    const dist = hsl ? (hsl.s / 100) * R : 0;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync indicator to the externally chosen colour
    setDot({ x: Math.cos(rad) * dist, y: Math.sin(rad) * dist });
    if (hsl) setLightness(Math.round(hsl.l));
  }, [open, color, useDefaultInk]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => rootRef.current && !rootRef.current.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  function pickAt(clientX, clientY, l = lightness) {
    const rect = canvasRef.current.getBoundingClientRect();
    let dx = clientX - (rect.left + rect.width / 2);
    let dy = clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);
    if (dist > R) {
      dx *= R / dist;
      dy *= R / dist;
    }
    setDot({ x: dx, y: dy });
    onPick(hslToHex(polarToHue(dx, dy), Math.min(100, (Math.min(dist, R) / R) * 100), l));
  }

  function onPointerDown(e) {
    e.preventDefault();
    setDragging(true);
    pickAt(e.clientX, e.clientY);
    const move = (ev) => pickAt(ev.clientX, ev.clientY);
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function onLightness(value) {
    const l = Number(value);
    setLightness(l);
    if (useDefaultInk) return;
    const dist = Math.min(R, Math.hypot(dot.x, dot.y));
    onPick(hslToHex(polarToHue(dot.x, dot.y), (dist / R) * 100, l));
  }

  const smartInk = isDark ? "#f0f0f0" : "#1e1e1e";

  return (
    <div ref={rootRef} className="colorpick">
      <button type="button" className="colorpick__trigger" onClick={() => setOpen((v) => !v)} title="Ink colour" aria-expanded={open}>
        <span className="colorpick__swatch" style={{ background: useDefaultInk ? smartInk : color }} />
      </button>
      {open && (
        <div className="colorpick__panel anim-fade-up" role="dialog" aria-label="Ink colour">
          <div className="colorpick__wheel" style={{ width: SIZE, height: SIZE }}>
            <canvas
              ref={canvasRef}
              onPointerDown={onPointerDown}
              style={{ width: SIZE, height: SIZE, cursor: dragging ? "grabbing" : "crosshair", opacity: useDefaultInk ? 0.6 : 1 }}
            />
            {!useDefaultInk && (
              <span
                className="colorpick__dot"
                style={{ left: R + dot.x, top: R + dot.y, background: color, transform: dragging ? "scale(1.18)" : "none" }}
              />
            )}
          </div>
          <label className="colorpick__row">
            <span className="eyebrow">Light</span>
            <input type="range" min="0" max="100" value={lightness} onChange={(e) => onLightness(e.target.value)} />
          </label>
          {recent.length > 0 && (
            <div className="colorpick__recent">
              <span className="eyebrow">Recent</span>
              <div>
                {recent.map((c) => (
                  <button
                    key={c}
                    type="button"
                    title={c}
                    onClick={() => onPick(c)}
                    className="colorpick__chip"
                    aria-pressed={!useDefaultInk && color.toLowerCase() === c.toLowerCase()}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </div>
          )}
          <button type="button" className="colorpick__smart" aria-pressed={useDefaultInk} onClick={onPickDefault}>
            <span className="colorpick__swatch" style={{ background: smartInk }} />
            <span>
              <strong>Intelligent Contrast</strong>
              <small>Ink that flips with the theme</small>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
