"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "@excalidraw/excalidraw/index.css";
import "katex/dist/katex.min.css";

const Excalidraw = dynamic(
  async () => (await import("@excalidraw/excalidraw")).Excalidraw,
  { ssr: false }
);

// â"€â"€â"€ OCR / Auto-erase tuning constants (unchanged) â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
const OCR_CLUSTER_GAP_TUNING = 1.5;
const OCR_CLUSTER_SIZE_WEIGHT = 0.62;
const OCR_CLUSTER_MERGE_TUNING = 0.85;
const ERASE_ANIMATION_MS = 1000;
const AUTO_ERASE_SENSITIVITY = 0.75;
const AUTO_ERASE_CLOSED_SHAPE_GUARD = true;
const OCR_CULL_MAX_DIM_RATIO = 0.18;
const OCR_CULL_AREA_RATIO = 0.05;
const RAIL_WIDTH = 52;

// â"€â"€â"€ Small reusable components â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
function MarkdownMath({ children }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
      {children}
    </ReactMarkdown>
  );
}

function RailButton({ active, onClick, icon, tooltip, badge, pulse, uiTheme }) {
  return (
    <button
      onClick={onClick}
      title={tooltip}
      style={{
        position: "relative",
        width: 38,
        height: 38,
        borderRadius: 11,
        display: "grid",
        placeItems: "center",
        background: active ? uiTheme.railButtonActiveBg : "transparent",
        color: active ? uiTheme.railButtonActiveText : uiTheme.railButtonText,
        border: active ? `1px solid ${uiTheme.railButtonActiveBorder}` : "1px solid transparent",
        cursor: "pointer",
        transition: "all 0.18s ease",
        flexShrink: 0,
      }}
    >
      {icon}
      {badge > 0 && (
        <span style={{
          position: "absolute", top: -4, right: -4,
          width: 15, height: 15, borderRadius: "50%",
          background: "#EF4444", color: "#fff",
          fontSize: 8, fontWeight: 700,
          display: "grid", placeItems: "center",
          fontFamily: "IBM Plex Mono, monospace",
        }}>
          {badge > 9 ? "9+" : badge}
        </span>
      )}
      {pulse && (
        <span style={{
          position: "absolute", bottom: 2, right: 2,
          width: 6, height: 6, borderRadius: "50%",
          background: pulse === "amber" ? "#F59E0B" : "#10B981",
        }} />
      )}
    </button>
  );
}

// AI feedback overlay layer. Renders floating cards (with optional arrows
// to scene-space targets) over the canvas. Keeps the card sized to its
// content so feedback is fully visible and never bleeds off-screen.
function AiFeedbackLayer({ cards, viewport, railWidth, isDarkMode, onDismiss }) {
  if (!cards?.length) return null;
  const viewportWidth = typeof window === "undefined" ? 1280 : window.innerWidth;
  const viewportHeight = typeof window === "undefined" ? 720 : window.innerHeight;
  const canvasRight = viewportWidth - railWidth;
  const cardMaxWidth = Math.min(380, Math.max(260, canvasRight * 0.32));
  const margin = 18;
  const topOffset = 92; // leave room for the question card banner

  return (
    <div style={{ position: "fixed", inset: 0, right: railWidth, pointerEvents: "none", zIndex: 25 }}>
      {cards.map((card, index) => {
        const screenLeft = canvasRight - cardMaxWidth - margin;
        const screenTop = topOffset + index * 16;
        const isWarn = card.kind === "warn";

        // Compute target point in screen space (centre of target rect)
        let arrowPath = null;
        if (card.targetSceneRect) {
          const zoom = Math.max(0.05, viewport.zoom || 1);
          const scrollX = viewport.scrollX || 0;
          const scrollY = viewport.scrollY || 0;
          const tx = ((card.targetSceneRect.minX + card.targetSceneRect.maxX) / 2 + scrollX) * zoom;
          const ty = ((card.targetSceneRect.minY + card.targetSceneRect.maxY) / 2 + scrollY) * zoom;
          // Clamp to visible canvas area so the arrow head stays on screen.
          const clampedTx = Math.max(8, Math.min(canvasRight - 8, tx));
          const clampedTy = Math.max(8, Math.min(viewportHeight - 8, ty));
          // Arrow start: bottom-left corner area of the card
          const sx = screenLeft + 18;
          const sy = screenTop + 70;
          arrowPath = { sx, sy, tx: clampedTx, ty: clampedTy };
        }

        return (
          <div key={card.id}>
            {arrowPath && (
              <svg
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
                aria-hidden
              >
                <defs>
                  <marker id={`arrowhead-${card.id}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="9" markerHeight="9" orient="auto">
                    <path d="M0,0 L10,5 L0,10 z" fill={isWarn ? "#f59e0b" : "#10b981"} />
                  </marker>
                </defs>
                <path
                  d={`M ${arrowPath.sx} ${arrowPath.sy} Q ${(arrowPath.sx + arrowPath.tx) / 2} ${arrowPath.sy + (arrowPath.ty - arrowPath.sy) * 0.15}, ${arrowPath.tx} ${arrowPath.ty}`}
                  stroke={isWarn ? "#f59e0b" : "#10b981"}
                  strokeWidth="2"
                  strokeDasharray="6 4"
                  fill="none"
                  opacity="0.85"
                  markerEnd={`url(#arrowhead-${card.id})`}
                  style={{ animation: "fadeUp 0.32s ease both" }}
                />
                <circle cx={arrowPath.tx} cy={arrowPath.ty} r="14" fill="none" stroke={isWarn ? "#f59e0b" : "#10b981"} strokeWidth="1.5" opacity="0.6" />
              </svg>
            )}
            <div
              className="anim-slide-down"
              style={{
                position: "absolute",
                left: screenLeft,
                top: screenTop,
                width: cardMaxWidth,
                maxHeight: `min(60vh, ${viewportHeight - topOffset - 24}px)`,
                overflowY: "auto",
                pointerEvents: "auto",
                background: isWarn
                  ? (isDarkMode ? "linear-gradient(135deg, rgba(58,38,12,0.97), rgba(48,30,8,0.97))" : "linear-gradient(135deg, rgba(255,251,243,0.98), rgba(254,243,224,0.98))")
                  : (isDarkMode ? "linear-gradient(135deg, rgba(14,40,28,0.97), rgba(10,32,22,0.97))" : "linear-gradient(135deg, rgba(240,253,244,0.98), rgba(225,247,233,0.98))"),
                color: isWarn
                  ? (isDarkMode ? "#f4d28a" : "#7c4a05")
                  : (isDarkMode ? "#9ae5be" : "#0f5132"),
                border: `1px solid ${isWarn ? (isDarkMode ? "#5b4222" : "#facc15") : (isDarkMode ? "#1f5239" : "#86efac")}`,
                borderRadius: 14,
                padding: "12px 14px 12px 14px",
                fontFamily: "inherit",
                fontSize: 13,
                lineHeight: 1.55,
                boxShadow: isDarkMode
                  ? "0 10px 28px rgba(0,0,0,0.55)"
                  : "0 8px 24px rgba(40,40,30,0.14)",
                backdropFilter: "blur(10px)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 14 }}>{isWarn ? "âš " : "âœ"}</span>
                <span style={{
                  fontSize: 9, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase",
                  fontFamily: "IBM Plex Mono, monospace", opacity: 0.85,
                }}>
                  {isWarn ? "Check this step" : "Looks right"}
                </span>
                <button
                  onClick={() => onDismiss?.(card.id)}
                  style={{
                    marginLeft: "auto", width: 22, height: 22, borderRadius: 6,
                    background: "transparent", border: "none", cursor: "pointer",
                    color: "currentColor", opacity: 0.55,
                    display: "grid", placeItems: "center",
                  }}
                  title="Dismiss"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M18 6L6 18M6 6l12 12"/>
                  </svg>
                </button>
              </div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{card.message}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// â"€â"€â"€ Helper: pure math utilities (all unchanged) â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
function toComparableMathString(input) {
  if (!input) return "";
  return String(input)
    .toLowerCase()
    .replace(/\$+/g, "")
    .replace(/\\left|\\right|\\cdot|\\times|\\displaystyle|\\text/g, "")
    .replace(/\\frac\s*\{([^}]*)\}\s*\{([^}]*)\}/g, "$1/$2")
    .replace(/[{}()[\]\\,\s]/g, "")
    .replace(/[^a-z0-9+\-*/=.^]/g, "");
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function parseHexColor(color) {
  if (!color || typeof color !== "string") return null;
  const raw = color.trim().toLowerCase();
  if (raw === "transparent") return null;
  const hex = raw.startsWith("#") ? raw.slice(1) : raw;
  if (!/^[0-9a-f]{3}$|^[0-9a-f]{6}$/.test(hex)) return null;
  if (hex.length === 3) {
    return {
      r: parseInt(hex[0] + hex[0], 16),
      g: parseInt(hex[1] + hex[1], 16),
      b: parseInt(hex[2] + hex[2], 16),
    };
  }
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }) {
  const toChannel = (value) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0");
  return `#${toChannel(r)}${toChannel(g)}${toChannel(b)}`;
}

function mixRgb(source, target, amount) {
  return {
    r: source.r + (target.r - source.r) * amount,
    g: source.g + (target.g - source.g) * amount,
    b: source.b + (target.b - source.b) * amount,
  };
}

function getLuminance(rgb) {
  const channel = (value) => {
    const normalized = value / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  const r = channel(rgb.r);
  const g = channel(rgb.g);
  const b = channel(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function remapColorForDarkMode(color, role = "stroke") {
  if (!color || color === "transparent") return color;
  const normalized = String(color).trim().toLowerCase();
  const preset = {
    "#000000": role === "fill" ? "#2e2e2e" : "#ffffff",
    "#1e1e1e": role === "fill" ? "#333333" : "#ffffff",
    "#1c1917": role === "fill" ? "#333333" : "#ffffff",
    "#111827": role === "fill" ? "#2c2c2c" : "#ffffff",
    "#ffffff": role === "fill" ? "#3d3d3d" : "#f0f0f0",
    "#fff":    role === "fill" ? "#3d3d3d" : "#f0f0f0",
  };
  if (preset[normalized]) return preset[normalized];

  const rgb = parseHexColor(normalized);
  if (!rgb) return color;
  const luminance = getLuminance(rgb);

  if (role === "stroke") {
    const liftAmount = luminance < 0.25 ? 0.95 : luminance < 0.5 ? 0.75 : 0.35;
    return rgbToHex(mixRgb(rgb, { r: 255, g: 255, b: 255 }, liftAmount));
  }

  if (luminance > 0.82) return rgbToHex(mixRgb(rgb, { r: 48, g: 48, b: 48 }, 0.76));
  if (luminance > 0.55) return rgbToHex(mixRgb(rgb, { r: 44, g: 44, b: 44 }, 0.56));
  if (luminance < 0.13) return rgbToHex(mixRgb(rgb, { r: 56, g: 56, b: 56 }, 0.45));
  return rgbToHex(mixRgb(rgb, { r: 52, g: 52, b: 52 }, 0.32));
}

function remapColorForLightMode(color, role = "stroke") {
  if (!color || color === "transparent") return color;
  const normalized = String(color).trim().toLowerCase();
  const preset = {
    "#ffffff": role === "fill" ? "#f0f0ee" : "#1e1e1e",
    "#f0f0f0": role === "fill" ? "#f5f2ee" : "#1e1e1e",
    "#d8d8d8": role === "fill" ? "#eeeae4" : "#1c1917",
    "#d2d2d2": role === "fill" ? "#eeeae4" : "#1c1917",
  };
  if (preset[normalized]) return preset[normalized];

  const rgb = parseHexColor(normalized);
  if (!rgb) return color;
  const luminance = getLuminance(rgb);

  if (role === "stroke") {
    if (luminance > 0.82) return rgbToHex(mixRgb(rgb, { r: 38, g: 32, b: 26 }, 0.78));
    if (luminance > 0.62) return rgbToHex(mixRgb(rgb, { r: 46, g: 38, b: 30 }, 0.55));
    return rgbToHex(mixRgb(rgb, { r: 28, g: 24, b: 20 }, 0.18));
  }

  if (luminance < 0.12) return rgbToHex(mixRgb(rgb, { r: 245, g: 242, b: 238 }, 0.7));
  if (luminance < 0.25) return rgbToHex(mixRgb(rgb, { r: 238, g: 234, b: 228 }, 0.48));
  return rgbToHex(mixRgb(rgb, { r: 255, g: 253, b: 250 }, 0.12));
}

// Returns true if the stroke color would be invisible / too low-contrast on
// the current canvas background. We use this to intercept colors coming
// from Excalidraw's built-in color picker (which is not theme aware) and
// flip them to a readable shade.
function strokeNeedsThemeFlip(color, darkMode) {
  if (!color || color === "transparent") return false;
  const rgb = parseHexColor(color);
  if (!rgb) return false;
  const luminance = getLuminance(rgb);
  if (darkMode && luminance < 0.35) return true;
  if (!darkMode && luminance > 0.7) return true;
  return false;
}

function remapSceneElementForTheme(element, darkMode) {
  if (!element || element.isDeleted) return element;
  const customData = element.customData || {};
  const themeMemory = customData.themeMemory || {};
  const hasThemeMemory = Boolean(themeMemory.lightStroke || themeMemory.lightBackground || themeMemory.darkStroke || themeMemory.darkBackground);
  if (!darkMode && !hasThemeMemory) {
    const newLightStroke = remapColorForLightMode(element.strokeColor, "stroke");
    const newLightBg = element.backgroundColor === "transparent"
      ? "transparent"
      : remapColorForLightMode(element.backgroundColor, "fill");
    return {
      ...element,
      strokeColor: newLightStroke,
      backgroundColor: newLightBg,
      customData: {
        ...customData,
        themeMemory: {
          lightStroke: newLightStroke,
          lightBackground: newLightBg,
          darkStroke: element.strokeColor,
          darkBackground: element.backgroundColor,
        },
      },
    };
  }
  const lightStroke = themeMemory.lightStroke || element.strokeColor;
  const lightBackground = themeMemory.lightBackground || element.backgroundColor;
  const darkStroke = themeMemory.darkStroke || remapColorForDarkMode(lightStroke, "stroke");
  const darkBackground = themeMemory.darkBackground || remapColorForDarkMode(lightBackground, "fill");
  const nextStrokeColor = darkMode ? darkStroke : lightStroke;
  const nextBackgroundColor = lightBackground === "transparent"
    ? "transparent"
    : (darkMode ? darkBackground : lightBackground);
  return {
    ...element,
    strokeColor: nextStrokeColor,
    backgroundColor: nextBackgroundColor,
    customData: {
      ...customData,
      themeMemory: {
        lightStroke,
        lightBackground,
        darkStroke,
        darkBackground,
      },
    },
  };
}

async function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = dataUrl;
  });
}

function getElementBounds(elements) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const element of elements) {
    const x1 = element.x, y1 = element.y;
    const x2 = element.x + (element.width || 0);
    const y2 = element.y + (element.height || 0);
    minX = Math.min(minX, x1, x2);
    minY = Math.min(minY, y1, y2);
    maxX = Math.max(maxX, x1, x2);
    maxY = Math.max(maxY, y1, y2);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return { minX, minY, maxX, maxY };
}

function getElementRect(element) {
  const x1 = element.x, y1 = element.y;
  const x2 = element.x + (element.width || 0);
  const y2 = element.y + (element.height || 0);
  return { minX: Math.min(x1,x2), minY: Math.min(y1,y2), maxX: Math.max(x1,x2), maxY: Math.max(y1,y2) };
}

function rectsOverlapOrTouch(a, b, margin = 0) {
  return !(a.maxX < b.minX - margin || a.minX > b.maxX + margin ||
           a.maxY < b.minY - margin || a.minY > b.maxY + margin);
}

function getClusterTrackingKey(elements) {
  const bounds = getElementBounds(elements);
  if (!bounds) return "";
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  const bucketSize = 220;
  return `${Math.round(centerX / bucketSize)}:${Math.round(centerY / bucketSize)}`;
}

function isAiAuditNoteElement(element) {
  return Boolean(element?.customData?.aiAuditNote);
}

function getStrokePolyline(element) {
  if (!element || !Array.isArray(element.points)) return [];
  return element.points.map((point) => ({ x: element.x + (point[0] || 0), y: element.y + (point[1] || 0) }));
}

function polylineLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i-1].x, points[i].y - points[i-1].y);
  return total;
}

function turningCount(points) {
  let turns = 0;
  for (let i = 2; i < points.length; i++) {
    const a = points[i-2], b = points[i-1], c = points[i];
    const v1x = b.x-a.x, v1y = b.y-a.y, v2x = c.x-b.x, v2y = c.y-b.y;
    const cross = v1x*v2y - v1y*v2x, dot = v1x*v2x + v1y*v2y;
    const norm = Math.hypot(v1x,v1y) * Math.hypot(v2x,v2y);
    if (norm < 1e-6) continue;
    if (Math.abs(Math.atan2(cross, dot)) > 0.55) turns++;
  }
  return turns;
}

function countSelfIntersections(points) {
  let intersections = 0;
  for (let i = 1; i < points.length; i++) {
    const a1 = points[i-1], a2 = points[i];
    for (let j = i+2; j < points.length; j++) {
      if (i === j-1) continue;
      if (segmentsIntersect(a1, a2, points[j-1], points[j])) intersections++;
    }
  }
  return intersections;
}

function isEraseScribble(element) {
  if (!element || element.type !== "freedraw") return false;
  const points = getStrokePolyline(element);
  const minPoints = Math.max(6, Math.round(10 / AUTO_ERASE_SENSITIVITY));
  if (points.length < minPoints) return false;
  const rect = getElementRect(element);
  const width = Math.max(1, rect.maxX - rect.minX), height = Math.max(1, rect.maxY - rect.minY);
  const bboxPerimeter = width + height;
  const length = polylineLength(points);
  const density = length / Math.max(1, bboxPerimeter);
  const turns = turningCount(points);
  const aspectRatio = Math.max(width,height) / Math.max(1, Math.min(width,height));
  const start = points[0], end = points[points.length-1];
  const endDistance = Math.hypot(end.x-start.x, end.y-start.y);
  const shortSide = Math.max(1, Math.min(width,height));
  const isNearClosed = endDistance < shortSide * 0.45;
  const intersections = countSelfIntersections(points);
  const minLength = Math.max(60, 120 / AUTO_ERASE_SENSITIVITY);
  const minTurns = Math.max(2, Math.round(4 / AUTO_ERASE_SENSITIVITY));
  const minDensity = Math.max(1.05, 1.6 / AUTO_ERASE_SENSITIVITY);
  const minAspectRatio = Math.max(1.35, 1.85 / AUTO_ERASE_SENSITIVITY);
  const matchesScribbleShape = length > minLength && turns >= minTurns && density > minDensity && aspectRatio >= minAspectRatio;
  if (!matchesScribbleShape) return false;
  if (AUTO_ERASE_CLOSED_SHAPE_GUARD && isNearClosed && intersections <= 1) return false;
  return true;
}

function pointInExpandedRect(point, rect, pad) {
  return point.x >= rect.minX-pad && point.x <= rect.maxX+pad && point.y >= rect.minY-pad && point.y <= rect.maxY+pad;
}

function orientation(a, b, c) {
  const value = (b.y-a.y)*(c.x-b.x) - (b.x-a.x)*(c.y-b.y);
  if (Math.abs(value) < 1e-6) return 0;
  return value > 0 ? 1 : 2;
}

function onSegment(a, b, c) {
  return b.x <= Math.max(a.x,c.x)+1e-6 && b.x+1e-6 >= Math.min(a.x,c.x) && b.y <= Math.max(a.y,c.y)+1e-6 && b.y+1e-6 >= Math.min(a.y,c.y);
}

function segmentsIntersect(p1, q1, p2, q2) {
  const o1 = orientation(p1,q1,p2), o2 = orientation(p1,q1,q2);
  const o3 = orientation(p2,q2,p1), o4 = orientation(p2,q2,q1);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(p1,p2,q1)) return true;
  if (o2 === 0 && onSegment(p1,q2,q1)) return true;
  if (o3 === 0 && onSegment(p2,p1,q2)) return true;
  if (o4 === 0 && onSegment(p2,q1,q2)) return true;
  return false;
}

function segmentIntersectsExpandedRect(a, b, rect, pad) {
  const expanded = { minX: rect.minX-pad, minY: rect.minY-pad, maxX: rect.maxX+pad, maxY: rect.maxY+pad };
  if (pointInExpandedRect(a, expanded, 0) || pointInExpandedRect(b, expanded, 0)) return true;
  const edges = [
    [{x: expanded.minX, y: expanded.minY},{x: expanded.maxX, y: expanded.minY}],
    [{x: expanded.maxX, y: expanded.minY},{x: expanded.maxX, y: expanded.maxY}],
    [{x: expanded.maxX, y: expanded.maxY},{x: expanded.minX, y: expanded.maxY}],
    [{x: expanded.minX, y: expanded.maxY},{x: expanded.minX, y: expanded.minY}],
  ];
  return edges.some(([r1, r2]) => segmentsIntersect(a, b, r1, r2));
}

function elementTouchedByScribble(scribble, target) {
  const scribbleRect = getElementRect(scribble), targetRect = getElementRect(target);
  const pad = Math.max(8, (target.strokeWidth || 1) * 2);
  const separated = scribbleRect.maxX < targetRect.minX-pad || scribbleRect.minX > targetRect.maxX+pad ||
                    scribbleRect.maxY < targetRect.minY-pad || scribbleRect.minY > targetRect.maxY+pad;
  if (separated) return false;
  const points = getStrokePolyline(scribble);
  for (let i = 0; i < points.length; i++) {
    if (pointInExpandedRect(points[i], targetRect, pad)) return true;
    if (i > 0 && segmentIntersectsExpandedRect(points[i-1], points[i], targetRect, pad)) return true;
  }
  return false;
}

function partitionClustersByStandaloneTiny(clusters, allElements) {
  if (!clusters.length) return { significantClusters: [], ignoredClusters: [] };
  const metrics = allElements.map((el) => {
    const rect = getElementRect(el);
    const width = Math.max(1, rect.maxX-rect.minX), height = Math.max(1, rect.maxY-rect.minY);
    return { maxDim: Math.max(width,height), area: width*height };
  });
  const sortedDims = metrics.map(m=>m.maxDim).sort((a,b)=>a-b);
  const sortedAreas = metrics.map(m=>m.area).sort((a,b)=>a-b);
  const medianDim = sortedDims[Math.floor(sortedDims.length/2)] || 1;
  const medianArea = sortedAreas[Math.floor(sortedAreas.length/2)] || 1;
  const significantClusters = [], ignoredClusters = [];
  const singleStrokeTypes = new Set(["freedraw","line","arrow"]);
  for (const cluster of clusters) {
    if (cluster.length === 1 && singleStrokeTypes.has(cluster[0]?.type)) { ignoredClusters.push(cluster); continue; }
    if (cluster.length > 1) { significantClusters.push(cluster); continue; }
    const rect = getElementRect(cluster[0]);
    const width = Math.max(1, rect.maxX-rect.minX), height = Math.max(1, rect.maxY-rect.minY);
    const maxDim = Math.max(width,height), area = width*height;
    if (maxDim < medianDim*OCR_CULL_MAX_DIM_RATIO && area < medianArea*OCR_CULL_AREA_RATIO) ignoredClusters.push(cluster);
    else significantClusters.push(cluster);
  }
  return { significantClusters, ignoredClusters };
}

function rectDistance(a, b) {
  const dx = Math.max(0, Math.max(a.minX-b.maxX, b.minX-a.maxX));
  const dy = Math.max(0, Math.max(a.minY-b.maxY, b.minY-a.maxY));
  return Math.hypot(dx, dy);
}

function getAdaptiveSceneGapThreshold(elements, appState) {
  const zoom = Math.max(0.05, Number(appState?.zoom?.value) || 1);
  const strokeWidths = elements.map(el=>Number(el.strokeWidth)||1).filter(v=>v>0).sort((a,b)=>a-b);
  const medianStrokeWidth = strokeWidths.length > 0 ? strokeWidths[Math.floor(strokeWidths.length/2)] : 2;
  const visualStrokePx = medianStrokeWidth * zoom;
  const desiredScreenGapPx = Math.max(34, 24 + visualStrokePx*16) * OCR_CLUSTER_GAP_TUNING;
  const sceneGap = desiredScreenGapPx / zoom;
  const heights = elements.map(el=>Math.abs(Number(el.height)||0)).filter(v=>v>0).sort((a,b)=>a-b);
  const widths = elements.map(el=>Math.abs(Number(el.width)||0)).filter(v=>v>0).sort((a,b)=>a-b);
  const medianHeight = heights.length > 0 ? heights[Math.floor(heights.length/2)] : 0;
  const medianWidth = widths.length > 0 ? widths[Math.floor(widths.length/2)] : 0;
  const sizeAwareSceneGap = Math.max(medianHeight, medianWidth) * OCR_CLUSTER_SIZE_WEIGHT;
  return Math.max(36, sceneGap, sizeAwareSceneGap);
}

function clusterTextElements(elements, appState) {
  const gapThreshold = getAdaptiveSceneGapThreshold(elements, appState);
  const rects = elements.map(el=>({ element: el, rect: getElementRect(el) }));
  const visited = new Array(rects.length).fill(false);
  const clusters = [];
  for (let i = 0; i < rects.length; i++) {
    if (visited[i]) continue;
    visited[i] = true;
    const queue = [i], cluster = [];
    while (queue.length > 0) {
      const current = queue.shift();
      cluster.push(rects[current].element);
      for (let next = 0; next < rects.length; next++) {
        if (visited[next]) continue;
        if (rectDistance(rects[current].rect, rects[next].rect) <= gapThreshold) { visited[next] = true; queue.push(next); }
      }
    }
    clusters.push(cluster);
  }
  return clusters;
}

function getClusterRect(elements) {
  const bounds = getElementBounds(elements);
  if (!bounds) return null;
  return { minX: bounds.minX, minY: bounds.minY, maxX: bounds.maxX, maxY: bounds.maxY };
}

function mergeNearbyClusters(clusters, elements, appState) {
  if (clusters.length <= 1) return clusters;
  const zoom = Math.max(0.05, Number(appState?.zoom?.value) || 1);
  const strokeWidths = elements.map(el=>Number(el.strokeWidth)||1).filter(v=>v>0).sort((a,b)=>a-b);
  const medianStrokeWidth = strokeWidths.length > 0 ? strokeWidths[Math.floor(strokeWidths.length/2)] : 2;
  const visualStrokePx = medianStrokeWidth * zoom;
  const mergeScreenGapPx = Math.max(30, 24 + visualStrokePx*18) * OCR_CLUSTER_MERGE_TUNING;
  const mergeSceneGap = mergeScreenGapPx / zoom;
  const rects = clusters.map(c=>getClusterRect(c));
  const used = new Array(clusters.length).fill(false);
  const merged = [];
  for (let i = 0; i < clusters.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    let currentCluster = [...clusters[i]], changed = true;
    while (changed) {
      changed = false;
      let currentRect = getClusterRect(currentCluster);
      for (let j = 0; j < clusters.length; j++) {
        if (used[j]) continue;
        const candidateRect = rects[j];
        if (!currentRect || !candidateRect) continue;
        if (rectDistance(currentRect, candidateRect) <= mergeSceneGap) {
          used[j] = true;
          currentCluster = [...currentCluster, ...clusters[j]];
          currentRect = getClusterRect(currentCluster);
          changed = true;
        }
      }
    }
    merged.push(currentCluster);
  }
  return merged;
}

async function combineCropsIntoSingleImage(dataUrls) {
  if (!dataUrls?.length) return "";
  const images = await Promise.all(dataUrls.map(url=>dataUrlToImage(url)));
  const margin = 18, labelHeight = 20, gap = 14, separatorHeight = 8;
  const maxInnerWidth = images.reduce((max,img)=>Math.max(max,img.width), 0);
  const totalHeight = margin + images.reduce((sum,img,i)=>sum+labelHeight+img.height+(i<images.length-1?gap+separatorHeight+gap:0),0) + margin;
  const canvas = document.createElement("canvas");
  canvas.width = maxInnerWidth + margin*2;
  canvas.height = totalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create 2D canvas context.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let cursorY = margin;
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    ctx.fillStyle = "#475569";
    ctx.font = "600 12px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto";
    ctx.fillText(`Part ${i+1}`, margin, cursorY+13);
    cursorY += labelHeight;
    ctx.drawImage(img, Math.round((canvas.width-img.width)/2), cursorY);
    cursorY += img.height;
    if (i < images.length-1) {
      cursorY += gap;
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(margin, cursorY+Math.floor(separatorHeight/2), canvas.width-margin*2, 1);
      cursorY += separatorHeight + gap;
    }
  }
  const combinedBlob = await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
  if (!combinedBlob) throw new Error("Could not build combined OCR image.");
  return blobToDataUrl(combinedBlob);
}

function getInkBoundsFromImageData(imageData, width, height, threshold = 245) {
  const pixels = imageData.data;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y*width+x)*4;
      const r=pixels[i], g=pixels[i+1], b=pixels[i+2], a=pixels[i+3];
      if (a > 0 && (r < threshold || g < threshold || b < threshold)) {
        minX=Math.min(minX,x); minY=Math.min(minY,y); maxX=Math.max(maxX,x); maxY=Math.max(maxY,y);
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { minX, minY, maxX, maxY };
}

async function prepareOcrImageDataUrl(blob, maxSize = 1024) {
  const imageBitmap = await createImageBitmap(blob);
  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = imageBitmap.width; baseCanvas.height = imageBitmap.height;
  const baseCtx = baseCanvas.getContext("2d");
  if (!baseCtx) throw new Error("Could not create 2D canvas context.");
  baseCtx.fillStyle = "#ffffff";
  baseCtx.fillRect(0, 0, baseCanvas.width, baseCanvas.height);
  baseCtx.drawImage(imageBitmap, 0, 0);
  imageBitmap.close();
  const baseImageData = baseCtx.getImageData(0, 0, baseCanvas.width, baseCanvas.height);
  const inkBounds = getInkBoundsFromImageData(baseImageData, baseCanvas.width, baseCanvas.height);
  const pad = 14;
  const cropMinX = inkBounds ? Math.max(0, inkBounds.minX-pad) : 0;
  const cropMinY = inkBounds ? Math.max(0, inkBounds.minY-pad) : 0;
  const cropMaxX = inkBounds ? Math.min(baseCanvas.width-1, inkBounds.maxX+pad) : baseCanvas.width-1;
  const cropMaxY = inkBounds ? Math.min(baseCanvas.height-1, inkBounds.maxY+pad) : baseCanvas.height-1;
  const cropWidth = Math.max(1, cropMaxX-cropMinX+1), cropHeight = Math.max(1, cropMaxY-cropMinY+1);
  const scale = Math.min(1, maxSize/Math.max(cropWidth,cropHeight));
  const targetWidth = Math.max(1, Math.round(cropWidth*scale)), targetHeight = Math.max(1, Math.round(cropHeight*scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth; canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create 2D canvas context.");
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(baseCanvas, cropMinX, cropMinY, cropWidth, cropHeight, 0, 0, targetWidth, targetHeight);
  const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const pixels = imageData.data;
  for (let i = 0; i < pixels.length; i+=4) {
    const gray = Math.round(pixels[i]*0.299 + pixels[i+1]*0.587 + pixels[i+2]*0.114);
    const bw = gray < 185 ? 0 : 255;
    pixels[i]=bw; pixels[i+1]=bw; pixels[i+2]=bw; pixels[i+3]=255;
  }
  ctx.putImageData(imageData, 0, 0);
  const compressedBlob = await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
  if (!compressedBlob) throw new Error("Could not compress image.");
  return blobToDataUrl(compressedBlob);
}

const DARK_THEME = {
  pageBg: "#161616",
  canvasBg: "#1c1c1c",
  panelBg: "#242424",
  panelBorder: "rgba(255,255,255,0.08)",
  panelShadow: "-4px 0 32px rgba(0,0,0,0.6)",
  text: "#f0f0f0",
  textSoft: "#c2c2c2",
  muted: "#888888",
  subtle: "#555555",
  overlayBg: "rgba(0,0,0,0.54)",
  railBg: "#161616",
  railBorder: "rgba(255,255,255,0.07)",
  railDivider: "rgba(255,255,255,0.1)",
  railButtonText: "#666666",
  railButtonActiveText: "#e8e8e8",
  railButtonActiveBg: "rgba(99,148,255,0.2)",
  railButtonActiveBorder: "rgba(99,148,255,0.4)",
  cardBg: "rgba(36,36,36,0.97)",
  cardBorder: "rgba(255,255,255,0.09)",
  questionText: "#e8e8e8",
  successBg: "linear-gradient(135deg,#0b1e14,#091c12)",
  successText: "#4ade80",
  successSubtext: "#22c55e",
  surface: "#1e1e1e",
  surfaceRaised: "#2c2c2c",
  warningBg: "#221808",
  warningBorder: "#453214",
  warningText: "#f0b456",
  inputBg: "#1e1e1e",
  inputFocusBg: "#272727",
  inputBorder: "rgba(255,255,255,0.13)",
  inputText: "#f0f0f0",
  neutralBadgeBg: "#2c2c2c",
  neutralBadgeText: "#888888",
  neutralBadgeBorder: "rgba(255,255,255,0.08)",
  idleStatus: "#606060",
  logRowBorder: "rgba(255,255,255,0.06)",
  closeHoverBg: "rgba(255,255,255,0.06)",
  gridColor: "rgba(255,255,255,0.048)",
  islandShadow: "0 8px 28px rgba(0,0,0,0.52)",
  islandBorder: "rgba(255,255,255,0.08)",
};

const LIGHT_THEME = {
  pageBg: "#f6f6f4",
  canvasBg: "#f4f4f2",
  panelBg: "#ffffff",
  panelBorder: "rgba(160,160,150,0.2)",
  panelShadow: "-4px 0 28px rgba(80,80,70,0.08)",
  text: "#1c1c1a",
  textSoft: "#42403c",
  muted: "#72706b",
  subtle: "#a4a29e",
  overlayBg: "rgba(40,40,36,0.14)",
  railBg: "#efefed",
  railBorder: "rgba(160,160,150,0.22)",
  railDivider: "rgba(160,160,150,0.24)",
  railButtonText: "#807e78",
  railButtonActiveText: "#4f7fff",
  railButtonActiveBg: "rgba(79,127,255,0.1)",
  railButtonActiveBorder: "rgba(79,127,255,0.3)",
  cardBg: "rgba(255,255,255,0.97)",
  cardBorder: "rgba(160,160,150,0.2)",
  questionText: "#1c1c1a",
  successBg: "linear-gradient(135deg,#f0fdf4,#ecfdf5)",
  successText: "#059669",
  successSubtext: "#34d399",
  surface: "#f2f2f0",
  surfaceRaised: "#e9e9e6",
  warningBg: "#fffbf0",
  warningBorder: "#e8d090",
  warningText: "#8a5e00",
  inputBg: "#f6f6f4",
  inputFocusBg: "#ffffff",
  inputBorder: "rgba(160,160,150,0.3)",
  inputText: "#1c1c1a",
  neutralBadgeBg: "#ececea",
  neutralBadgeText: "#72706b",
  neutralBadgeBorder: "rgba(160,160,150,0.22)",
  idleStatus: "#a4a29e",
  logRowBorder: "rgba(160,160,150,0.14)",
  closeHoverBg: "#f0f0ee",
  gridColor: "rgba(120,120,112,0.13)",
  islandShadow: "0 8px 28px rgba(60,60,54,0.09)",
  islandBorder: "rgba(160,160,150,0.2)",
};

// â"€â"€â"€ Main page component â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
export default function Home() {
  // â"€â"€ Existing state (all preserved) â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
  const [chatInput, setChatInput] = useState("");
  const [lastPrompt, setLastPrompt] = useState("");
  const [topic, setTopic] = useState("Current Question");
  const [question, setQuestion] = useState("");
  const [finalAnswer, setFinalAnswer] = useState("");
  const [chatMessages, setChatMessages] = useState([
    { role: "ai", text: "Enter a topic and difficulty level to get started." },
  ]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [visionLatex, setVisionLatex] = useState("");
  const [visionStatus, setVisionStatus] = useState("Draw on the canvas, then press Read.");
  const [periodicStatus, setPeriodicStatus] = useState("");
  const [isVisionReading, setIsVisionReading] = useState(false);
  const [workingContextEntries, setWorkingContextEntries] = useState([]);
  const [periodicDebug, setPeriodicDebug] = useState({
    activeSignature: "", activeStrokeCount: 0,
    lastSwitchFrom: "", lastSwitchTo: "", lastSwitchCount: 0, lastTriggered: false,
  });
  const [isAnswerCorrect, setIsAnswerCorrect] = useState(false);
  const [answerFeedback, setAnswerFeedback] = useState("");
  const [ocrDebugImages, setOcrDebugImages] = useState([]);
  const [ocrIgnoredImages, setOcrIgnoredImages] = useState([]);
  const [ocrCombinedImage, setOcrCombinedImage] = useState("");
  const [isPreparingCombinedPreview, setIsPreparingCombinedPreview] = useState(false);
  const [eraseSparkles, setEraseSparkles] = useState([]);

  // â"€â"€ New UI state â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
  const [activePanel, setActivePanel] = useState(null); // 'chat' | 'debug' | null
  const [debugTab, setDebugTab] = useState("log");
  const [statusLog, setStatusLog] = useState([
    { id: 0, time: formatTime(new Date()), message: "System ready." },
  ]);
  const [aiNotes, setAiNotes] = useState([]);
  const [showGridlines, setShowGridlines] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isCanvasReady, setIsCanvasReady] = useState(false);

  // Floating AI feedback cards (rendered as a React overlay on top of the
  // canvas instead of inserted as Excalidraw text elements).
  const [aiFeedbackOverlays, setAiFeedbackOverlays] = useState([]);
  // Tracks the canvas viewport (scrollX, scrollY, zoom) so overlays and the
  // arrows pointing to scene-space targets stay anchored when the user pans
  // or zooms.
  const [canvasViewport, setCanvasViewport] = useState({ scrollX: 0, scrollY: 0, zoom: 1 });

  // â"€â"€ Refs (all preserved) â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
  const dragStateRef = useRef(null);
  const isApplyingAutoEraseRef = useRef(false);
  const processedScribbleIdsRef = useRef(new Set());
  const pendingScribbleIdRef = useRef(null);
  const previousElementIdsRef = useRef(new Set());
  const hasSeenInitialSceneRef = useRef(false);
  const pendingRectangleIdRef = useRef(null);
  const pendingRectangleQueueRef = useRef([]);
  const processedRectangleIdsRef = useRef(new Set());
  const isProcessingRectangleAnswerRef = useRef(false);
  const rectangleUiPriorityUntilRef = useRef(0);
  const workingContextRef = useRef([]);
  const processedPeriodicClusterSignaturesRef = useRef(new Set());
  const lastActiveClusterSignatureRef = useRef("");
  const clusterStrokeCountsRef = useRef(new Map());
  const lastCheckedStrokeCountsRef = useRef(new Map());
  const isPeriodicCheckRunningRef = useRef(false);
  const isPointerDownRef = useRef(false);
  const periodicStrokeCounterRef = useRef(0);
  const previousLiveFreedrawIdsRef = useRef(new Set());
  const undoPendingRef = useRef(false);
  const isFullAuditRunningRef = useRef(false);
  const eraseEffectIdRef = useRef(1);
  const excalidrawApiRef = useRef(null);
  const lastAppliedThemeModeRef = useRef(false);
  const pendingThemeSwitchRef = useRef(null);
  const canvasGridRef = useRef(null);
  const applyStrokeOnNextChange = useRef(false);
  const chatEndRef = useRef(null);

  const uiTheme = isDarkMode ? DARK_THEME : LIGHT_THEME;

  // â"€â"€ Helpers â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
  function formatTime(d) {
    return d.toLocaleTimeString("en-US", { hour12: false });
  }

  function pushLog(message) {
    setStatusLog(prev => [
      { id: Date.now() + Math.random(), time: formatTime(new Date()), message },
      ...prev,
    ].slice(0, 120));
  }

  function inRectangleUiPriorityWindow() {
    return Date.now() < rectangleUiPriorityUntilRef.current || isProcessingRectangleAnswerRef.current;
  }

  function setVisionStatusWithPriority(message, source = "normal") {
    pushLog(message);
    if (source === "rectangle") {
      setVisionStatus(message);
      return;
    }
    if (inRectangleUiPriorityWindow()) return;
    setVisionStatus(message);
  }

  useEffect(() => {
    if (localStorage.getItem("aiTutorDarkMode") === "1") {
      applyStrokeOnNextChange.current = true;
      setIsDarkMode(true);
    }
    if (localStorage.getItem("aiTutorGridlines") === "1") setShowGridlines(true);
  }, []);

  useEffect(() => {
    window.localStorage.setItem("aiTutorDarkMode", isDarkMode ? "1" : "0");
  }, [isDarkMode]);

  useEffect(() => {
    const api = excalidrawApiRef.current;
    if (!api) return;
    const strokeColor = pendingThemeSwitchRef.current?.currentItemStrokeColor
      ?? (isDarkMode ? "#ffffff" : "#1e1e1e");
    api.updateScene({
      appState: { currentItemStrokeColor: strokeColor },
      captureUpdate: "NEVER",
    });
  }, [isDarkMode, isCanvasReady]);

  useEffect(() => {
    window.localStorage.setItem("aiTutorGridlines", showGridlines ? "1" : "0");
    if (!showGridlines || !canvasGridRef.current) return;
    const api = excalidrawApiRef.current;
    if (!api) return;
    const appState = api.getAppState();
    const zoom = appState.zoom?.value ?? 1;
    const step = 20 * zoom;
    const bgX = (((appState.scrollX ?? 0) % step) + step) % step;
    const bgY = (((appState.scrollY ?? 0) % step) + step) % step;
    canvasGridRef.current.style.backgroundSize = `${step}px ${step}px`;
    canvasGridRef.current.style.backgroundPosition = `${bgX}px ${bgY}px`;
  }, [showGridlines, isCanvasReady]);

  function resetStudyState() {
    workingContextRef.current = [];
    setWorkingContextEntries([]);
    processedPeriodicClusterSignaturesRef.current = new Set();
    lastActiveClusterSignatureRef.current = "";
    clusterStrokeCountsRef.current = new Map();
    lastCheckedStrokeCountsRef.current = new Map();
    periodicStrokeCounterRef.current = 0;
    previousLiveFreedrawIdsRef.current = new Set();
    setPeriodicStatus("");
    setPeriodicDebug({ activeSignature:"", activeStrokeCount:0, lastSwitchFrom:"", lastSwitchTo:"", lastSwitchCount:0, lastTriggered:false });
  }

  // â"€â"€ API: AI audit â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
  async function runFullPeriodicAudit(wholePageOcrText, partLabels = []) {
    const response = await fetch("/api/answer-check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "full_audit",
        question,
        expectedAnswer: finalAnswer,
        detectedAnswer: wholePageOcrText,
        workingLatex: wholePageOcrText,
        workingContext: [],
        partLabels,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error || "Full audit failed.");
    return {
      needsAttention: Boolean(data?.needsAttention),
      feedback: String(data?.feedback||"").trim(),
      mistakePart: typeof data?.mistakePart === "string" ? data.mistakePart.trim() : "",
    };
  }

  // Push an AI feedback bubble onto the screen. `targetSceneRect`, if
  // provided, is the bounding box (in Excalidraw scene coordinates) of the
  // section of work the feedback refers to — used to draw an arrow from the
  // card to that area. Pass null for global feedback (no arrow).
  function pushAiFeedback(message, kind = "ok", targetSceneRect = null) {
    if (!message?.trim()) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setAiNotes(prev => [
      { id, kind, message, time: formatTime(new Date()) },
      ...prev,
    ].slice(0, 30));
    setAiFeedbackOverlays(prev => {
      // Replace any older overlay of the same kind so we don't pile up
      // duplicate "everything good" cards. Keep at most 2 overlays on
      // screen at a time (newest first).
      const filtered = kind === "ok"
        ? prev.filter(card => card.kind !== "ok")
        : prev;
      return [
        { id, kind, message, targetSceneRect, createdAt: Date.now() },
        ...filtered,
      ].slice(0, 2);
    });
    setVisionStatusWithPriority(kind === "warn" ? "AI flagged a possible issue." : "AI check complete.");
  }

  function dismissAiFeedback(id) {
    setAiFeedbackOverlays(prev => prev.filter(card => card.id !== id));
  }

  async function runTimedWholePageAudit() {
    if (!question?.trim() || !finalAnswer?.trim()) return;
    if (isFullAuditRunningRef.current || isVisionReading || isProcessingRectangleAnswerRef.current) return;
    if (periodicStrokeCounterRef.current < 20) return;
    const api = excalidrawApiRef.current;
    if (!api) return;
    const elements = api.getSceneElements().filter(el=>!el.isDeleted && !isAiAuditNoteElement(el));
    if (elements.length === 0) return;
    isFullAuditRunningRef.current = true;
    setVisionStatusWithPriority("30s audit: OCR scanning whole page...");
    try {
      const { exportToBlob } = await import("@excalidraw/excalidraw");
      const appState = api.getAppState();
      const initialClusters = clusterTextElements(elements, appState);
      const mergedClusters = mergeNearbyClusters(initialClusters, elements, appState);
      const { significantClusters: clusters } = partitionClustersByStandaloneTiny(mergedClusters, elements);
      const dataUrls = [];
      // Build a map from Part label -> scene bounding box so the AI can
      // point at a specific region and we can render an arrow.
      const partBoundsByLabel = new Map();
      const partLabels = [];
      for (let i = 0; i < clusters.length; i++) {
        const clusterElements = clusters[i];
        const partLabel = `Part ${i + 1}`;
        const bounds = getElementBounds(clusterElements);
        if (bounds) {
          partBoundsByLabel.set(partLabel, bounds);
          partLabels.push(partLabel);
        }
        const blob = await exportToBlob({ elements:clusterElements, appState:{...appState, exportBackground:true, viewBackgroundColor:"#ffffff"}, files:api.getFiles(), mimeType:"image/png", exportPadding:44 });
        dataUrls.push(await prepareOcrImageDataUrl(blob, 1024));
      }
      if (!dataUrls.length) return;
      const combinedImage = await combineCropsIntoSingleImage(dataUrls);
      setOcrDebugImages(dataUrls);
      setOcrCombinedImage(combinedImage);
      setVisionStatusWithPriority("30s audit: sending OCR to AI...");
      const ocrResponse = await fetch("/api/vision-ocr", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ image:combinedImage, segmented:true, partCount:dataUrls.length }) });
      const ocrData = await ocrResponse.json();
      if (!ocrResponse.ok) throw new Error(ocrData?.error || "OCR failed");
      const wholeText = Array.isArray(ocrData.parts)
        ? ocrData.parts.map(p=>`${p?.id||""}: ${(p?.latex||"").trim()}`.trim()).filter(Boolean).join("\n")
        : String(ocrData?.latex||"").trim();
      if (!wholeText) {
        workingContextRef.current=[];
        setWorkingContextEntries([]);
        return;
      }
      workingContextRef.current = [wholeText];
      setWorkingContextEntries([wholeText]);
      const audit = await runFullPeriodicAudit(wholeText, partLabels);
      if (audit.needsAttention && audit.feedback) {
        const targetBounds = audit.mistakePart && partBoundsByLabel.get(audit.mistakePart);
        const targetRect = targetBounds ? {
          minX: targetBounds.minX,
          minY: targetBounds.minY,
          maxX: targetBounds.maxX,
          maxY: targetBounds.maxY,
        } : null;
        pushAiFeedback(audit.feedback, "warn", targetRect);
      }
      // No "everything good" card — the user explicitly asked us to
      // suppress non-actionable feedback. The debug rail still shows
      // status if they want it.
    } catch (error) {
      console.error(error);
      pushLog("Timed audit failed: " + (error?.message || error));
    } finally {
      periodicStrokeCounterRef.current = 0;
      isFullAuditRunningRef.current = false;
    }
  }

  // â"€â"€ Effects â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
  useEffect(() => {
    function onKeyDown(e) {
      const isUndo = (e.ctrlKey||e.metaKey) && String(e.key||"").toLowerCase()==="z" && !e.shiftKey;
      if (isUndo) undoPendingRef.current = true;
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const id = setInterval(() => { runTimedWholePageAudit(); }, 30000);
    return () => clearInterval(id);
  }, [question, finalAnswer, isVisionReading]);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  useEffect(() => {
    function enqueuePendingRectanglesFromScene() {
      if (isPointerDownRef.current || !excalidrawApiRef.current) return;
      const liveElements = excalidrawApiRef.current.getSceneElements().filter(el=>!el.isDeleted);
      const candidates = liveElements.filter(el =>
        el.type==="rectangle" && !processedRectangleIdsRef.current.has(el.id) &&
        Math.abs(Number(el.width)||0)>10 && Math.abs(Number(el.height)||0)>10
      );
      for (const rect of candidates) {
        if (!pendingRectangleQueueRef.current.includes(rect.id)) {
          pendingRectangleQueueRef.current.push(rect.id);
          pendingRectangleIdRef.current = rect.id;
          setVisionStatusWithPriority("Answer box detected. Queued for checking...","rectangle");
        }
      }
    }

    async function processPendingRectangleAnswer() {
      if (!excalidrawApiRef.current || isProcessingRectangleAnswerRef.current) return;
      const rectangleId = pendingRectangleQueueRef.current.shift() || pendingRectangleIdRef.current;
      if (!rectangleId) { enqueuePendingRectanglesFromScene(); return; }
      const resolvedId = rectangleId || pendingRectangleQueueRef.current.shift() || pendingRectangleIdRef.current;
      if (!resolvedId) return;
      pendingRectangleIdRef.current = null;
      processedRectangleIdsRef.current.add(resolvedId);
      if (!question?.trim() || !finalAnswer?.trim()) return;
      const api = excalidrawApiRef.current;
      const sceneElements = api.getSceneElements();
      const liveElements = sceneElements.filter(el=>!el.isDeleted && !isAiAuditNoteElement(el));
      const rectangle = liveElements.find(el=>el.id===resolvedId);
      if (!rectangle || rectangle.type!=="rectangle") return;
      isProcessingRectangleAnswerRef.current = true;
      rectangleUiPriorityUntilRef.current = Date.now() + 6000;
      setIsVisionReading(true);
      try {
        const { exportToBlob } = await import("@excalidraw/excalidraw");
        const rectangleRect = getElementRect(rectangle);
        const protrusionMargin = Math.max(8, Math.min(Math.max(rectangleRect.maxX-rectangleRect.minX,rectangleRect.maxY-rectangleRect.minY)*0.08, 26));
        const candidateElements = liveElements.filter(el => {
          if (el.id===rectangle.id) return false;
          return rectsOverlapOrTouch(rectangleRect, getElementRect(el), protrusionMargin);
        });
        if (candidateElements.length === 0) { setVisionStatusWithPriority("Rectangle contained no detectable answer content.","rectangle"); return; }
        const appState = api.getAppState();
        const answerBlob = await exportToBlob({ elements:candidateElements, appState:{...appState, exportBackground:true, viewBackgroundColor:"#ffffff"}, files:api.getFiles(), mimeType:"image/png", exportPadding:44 });
        const answerImage = await prepareOcrImageDataUrl(answerBlob, 1024);
        setOcrDebugImages([answerImage]); setOcrIgnoredImages([]); setOcrCombinedImage(answerImage);
        setVisionStatusWithPriority("Sending boxed work to OCR...","rectangle");
        const response = await fetch("/api/vision-ocr", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ image:answerImage, segmented:false, partCount:1 }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Vision OCR failed.");
        const detectedLatex = (data?.latex||"").trim();
        setVisionLatex(detectedLatex);
        setVisionStatusWithPriority("Sending OCR result to answer checker...","rectangle");
        await evaluateDetectedAnswer(detectedLatex, { fromRectangle:true });
      } catch (error) {
        console.error(error);
        setVisionStatusWithPriority("Rectangle answer check failed.","rectangle");
      } finally {
        const updated = api.getSceneElements().map(el=>el.id===resolvedId ? {...el, isDeleted:true} : el);
        api.updateScene({ elements:updated });
        isProcessingRectangleAnswerRef.current = false;
        rectangleUiPriorityUntilRef.current = Date.now() + 4000;
        setIsVisionReading(false);
        if (pendingRectangleQueueRef.current.length > 0) setTimeout(()=>processPendingRectangleAnswer(), 0);
      }
    }

    async function applyPendingScribbleErase() {
      if (!excalidrawApiRef.current || isApplyingAutoEraseRef.current) return;
      const pendingId = pendingScribbleIdRef.current;
      if (!pendingId) return;
      const sceneElements = excalidrawApiRef.current.getSceneElements();
      const liveElements = sceneElements.filter(el=>!el.isDeleted && !isAiAuditNoteElement(el));
      const scribble = liveElements.find(el=>el.id===pendingId);
      pendingScribbleIdRef.current = null;
      if (!scribble || processedScribbleIdsRef.current.has(scribble.id)) return;
      if (!isEraseScribble(scribble)) return;
      const touchedIds = new Set();
      for (const el of liveElements) {
        if (el.id===scribble.id) continue;
        if (elementTouchedByScribble(scribble, el)) touchedIds.add(el.id);
      }
      if (touchedIds.size === 0) return;
      touchedIds.add(scribble.id);
      processedScribbleIdsRef.current.add(scribble.id);
      try {
        const touchedElements = liveElements.filter(el=>touchedIds.has(el.id));
        const touchedBounds = getElementBounds(touchedElements);
        if (touchedBounds) {
          const appState = excalidrawApiRef.current.getAppState();
          const zoom = Math.max(0.05, Number(appState?.zoom?.value)||1);
          const pad = 18;
          const left = (touchedBounds.minX+(appState.scrollX||0)-pad)*zoom;
          const top = (touchedBounds.minY+(appState.scrollY||0)-pad)*zoom;
          const width = (touchedBounds.maxX-touchedBounds.minX+pad*2)*zoom;
          const height = (touchedBounds.maxY-touchedBounds.minY+pad*2)*zoom;
          const effectId = eraseEffectIdRef.current++;
          setEraseSparkles(prev=>[...prev, { id:effectId, left, top, width, height }]);
          setTimeout(()=>setEraseSparkles(prev=>prev.filter(e=>e.id!==effectId)), ERASE_ANIMATION_MS+250);
        }
      } catch (error) { console.error(error); }
      const baseElements = sceneElements.map(el=>({...el}));
      const fadeSteps = 12, stepDuration = Math.max(16, Math.floor(ERASE_ANIMATION_MS/fadeSteps));
      let step = 0;
      isApplyingAutoEraseRef.current = true;
      const timer = setInterval(()=>{
        step++;
        const ratio = Math.max(0, 1-step/fadeSteps);
        if (step < fadeSteps) {
          const faded = baseElements.map(el=>{
            if (!touchedIds.has(el.id)) return el;
            const baseOpacity = typeof el.opacity==="number" ? el.opacity : 100;
            return {...el, opacity: Math.max(0, Math.round(baseOpacity*ratio))};
          });
          excalidrawApiRef.current?.updateScene({ elements:faded });
          return;
        }
        clearInterval(timer);
        const deleted = baseElements.map(el=>touchedIds.has(el.id) ? {...el, isDeleted:true, opacity:typeof el.opacity==="number"?el.opacity:100} : el);
        excalidrawApiRef.current?.updateScene({ elements:deleted });
        isApplyingAutoEraseRef.current = false;
      }, stepDuration);
    }

    function onPointerDown() { isPointerDownRef.current = true; }
    async function onPointerUp() {
      isPointerDownRef.current = false;
      await applyPendingScribbleErase();
      enqueuePendingRectanglesFromScene();
      await processPendingRectangleAnswer();
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    const queueDrain = setInterval(()=>{
      enqueuePendingRectanglesFromScene();
      if (pendingRectangleQueueRef.current.length > 0 && !isProcessingRectangleAnswerRef.current) processPendingRectangleAnswer();
    }, 180);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      clearInterval(queueDrain);
    };
  }, [question, finalAnswer]);

  // â"€â"€ AI & OCR functions â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
  async function generateQuestion(promptText) {
    const cleanPrompt = promptText.trim();
    if (!cleanPrompt || isGenerating) return;
    setLastPrompt(cleanPrompt);
    setIsGenerating(true);
    setChatMessages(prev=>[...prev, { role:"user", text:cleanPrompt }, { role:"ai", text:"On it..." }]);
    setChatInput("");
    try {
      const response = await fetch("/api/tutor", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ message:cleanPrompt }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI request failed.");
      setTopic(data.topic || "Current Question");
      setQuestion(data.problemLatex || "");
      setFinalAnswer(data.finalAnswer || "");
      setIsAnswerCorrect(false);
      setAnswerFeedback("");
      resetStudyState();
      setChatMessages(prev=>[...prev.slice(0,-1), { role:"ai", text:`Question generated! Topic: ${data.topic||"STEM"}` }]);
    } catch (error) {
      setTopic("Error");
      setQuestion(`Could not generate a question: ${error.message}`);
      setFinalAnswer("");
      setIsAnswerCorrect(false);
      setAnswerFeedback("");
      resetStudyState();
    } finally {
      setIsGenerating(false);
    }
  }

  function generateNewQuestion() {
    if (!lastPrompt || isGenerating) return;
    generateQuestion(lastPrompt);
  }

  async function runWorkingPeriodicCheck(workingLatex) {
    try {
      const response = await fetch("/api/answer-check", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ mode:"working_check", question, expectedAnswer:finalAnswer, detectedAnswer:workingLatex, workingLatex, workingContext:workingContextRef.current }) });
      const data = await response.json();
      if (!response.ok) return null;
      return { needsAttention:Boolean(data?.needsAttention), feedback:typeof data?.feedback==="string"?data.feedback.trim():"", contextEntry:typeof data?.contextEntry==="string"?data.contextEntry.trim():"" };
    } catch (error) { console.error(error); return null; }
  }

  async function ocrSingleCluster(clusterElements) {
    const api = excalidrawApiRef.current;
    if (!api || !clusterElements?.length) return "";
    try {
      const { exportToBlob } = await import("@excalidraw/excalidraw");
      const appState = api.getAppState();
      const blob = await exportToBlob({ elements:clusterElements, appState:{...appState, exportBackground:true, viewBackgroundColor:"#ffffff"}, files:api.getFiles(), mimeType:"image/png", exportPadding:44 });
      const image = await prepareOcrImageDataUrl(blob, 1024);
      const response = await fetch("/api/vision-ocr", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ image, segmented:false, partCount:1 }) });
      const data = await response.json();
      if (!response.ok) return { latex:"", image };
      return { latex:(data?.latex||"").trim(), image };
    } catch (error) { console.error(error); return { latex:"", image:"" }; }
  }

  async function analyzePeriodicCluster(clusterElements, signature, strokeCountAtSwitch) {
    if (!question?.trim() || !finalAnswer?.trim() || !clusterElements?.length) return;
    if (isPeriodicCheckRunningRef.current || processedPeriodicClusterSignaturesRef.current.has(signature)) return;
    const strokeCount = clusterElements.filter(el=>el.type==="freedraw").length;
    if (strokeCount <= 5) return;
    isPeriodicCheckRunningRef.current = true;
    setPeriodicStatus("Checking previous section...");
    setVisionStatusWithPriority("Checking previous step...");
    try {
      const ocrResult = await ocrSingleCluster(clusterElements);
      if (ocrResult?.image) { setOcrDebugImages([ocrResult.image]); setOcrCombinedImage(ocrResult.image); setOcrIgnoredImages([]); }
      const workingLatex = ocrResult?.latex || "";
      if (!workingLatex) return;
      setVisionStatusWithPriority("Sending previous step OCR to checker...");
      const result = await runWorkingPeriodicCheck(workingLatex);
      if (!result) return;
      const contextEntry = result.contextEntry || workingLatex;
      if (contextEntry) {
        const nextContext = [...workingContextRef.current, contextEntry].slice(-12);
        workingContextRef.current = nextContext;
        setWorkingContextEntries(nextContext);
      }
      if (result.needsAttention && result.feedback) {
        setVisionStatusWithPriority("Potential issue found in your previous step.");
        const clusterBounds = getElementBounds(clusterElements);
        pushAiFeedback(result.feedback, "warn", clusterBounds ? { ...clusterBounds } : null);
        setPeriodicStatus("Issue found in previous section.");
      } else {
        setVisionStatusWithPriority("Previous step added to context.");
        setPeriodicStatus("Previous section added to context.");
      }
      processedPeriodicClusterSignaturesRef.current.add(signature);
      if (typeof strokeCountAtSwitch === "number") lastCheckedStrokeCountsRef.current.set(signature, strokeCountAtSwitch);
    } finally { isPeriodicCheckRunningRef.current = false; }
  }

  async function evaluateDetectedAnswer(detectedLatex, options = {}) {
    const { fromRectangle = false } = options;
    if (!question?.trim() || !finalAnswer?.trim() || !detectedLatex?.trim()) return false;
    const detectedComparable = toComparableMathString(detectedLatex);
    const answerComparable = toComparableMathString(finalAnswer);
    const isMatch = detectedComparable && answerComparable &&
      (detectedComparable.includes(answerComparable) || answerComparable.includes(detectedComparable));
    if (isMatch) {
      setIsAnswerCorrect(true); setAnswerFeedback("");
      setVisionStatusWithPriority("Correct answer detected.", fromRectangle?"rectangle":"normal");
      resetStudyState(); return true;
    }
    let aiVerified = false;
    try {
      const checkResponse = await fetch("/api/answer-check", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ question, expectedAnswer:finalAnswer, detectedAnswer:detectedLatex }) });
      const checkData = await checkResponse.json();
      if (checkResponse.ok && checkData?.isCorrect) aiVerified = true;
    } catch (error) { console.error(error); }
    if (aiVerified) {
      setIsAnswerCorrect(true); setAnswerFeedback("");
      setVisionStatusWithPriority("Correct answer detected (ambiguity check).", fromRectangle?"rectangle":"normal");
      resetStudyState(); return true;
    }
    if (fromRectangle) {
      setIsAnswerCorrect(false); setAnswerFeedback("Incorrect");
      setVisionStatusWithPriority("Answer check: incorrect. Try again.","rectangle");
    } else { setVisionStatusWithPriority("Read complete."); }
    return false;
  }

  async function readCanvasWithVision() {
    const api = excalidrawApiRef.current;
    if (!api || isVisionReading) return;
    const elements = api.getSceneElements().filter(el=>!el.isDeleted && !isAiAuditNoteElement(el));
    if (elements.length === 0) { setVisionStatus("Nothing on the canvas to read."); return; }
    setIsVisionReading(true);
    setVisionStatus("Reading handwriting...");
    setVisionLatex(""); setOcrDebugImages([]); setOcrIgnoredImages([]); setOcrCombinedImage("");
    try {
      const { exportToBlob } = await import("@excalidraw/excalidraw");
      const appState = api.getAppState();
      if (!getElementBounds(elements)) { setVisionStatus("Nothing readable on the canvas."); return; }
      const initialClusters = clusterTextElements(elements, appState);
      const mergedClusters = mergeNearbyClusters(initialClusters, elements, appState);
      const { significantClusters: clusters, ignoredClusters } = partitionClustersByStandaloneTiny(mergedClusters, elements);
      const dataUrls = [];
      for (const clusterElements of clusters) {
        const clusterBounds = getElementBounds(clusterElements);
        if (!clusterBounds) continue;
        const blob = await exportToBlob({ elements:clusterElements, appState:{...appState, exportBackground:true, viewBackgroundColor:"#ffffff"}, files:api.getFiles(), mimeType:"image/png", exportPadding:44 });
        const contentWidth = Math.max(1, Math.ceil(clusterBounds.maxX-clusterBounds.minX));
        const contentHeight = Math.max(1, Math.ceil(clusterBounds.maxY-clusterBounds.minY));
        const maxSize = Math.max(contentWidth,contentHeight) > 760 ? 1024 : 768;
        dataUrls.push(await prepareOcrImageDataUrl(blob, maxSize));
      }
      const ignoredDataUrls = [];
      for (const ignoredCluster of ignoredClusters) {
        const blob = await exportToBlob({ elements:ignoredCluster, appState:{...appState, exportBackground:true, viewBackgroundColor:"#ffffff"}, files:api.getFiles(), mimeType:"image/png", exportPadding:44 });
        ignoredDataUrls.push(await prepareOcrImageDataUrl(blob, 512));
      }
      if (dataUrls.length === 0) { setVisionStatus("Nothing readable on the canvas."); return; }
      setOcrDebugImages(dataUrls); setOcrIgnoredImages(ignoredDataUrls);
      const combinedImage = await combineCropsIntoSingleImage(dataUrls);
      setOcrCombinedImage(combinedImage);
      setVisionStatus("Sending canvas crops to OCR...");
      const response = await fetch("/api/vision-ocr", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ image:combinedImage, segmented:true, partCount:dataUrls.length }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Vision OCR failed.");
      const detectedLatex = Array.isArray(data.parts)
        ? data.parts.map(p=>`${p?.id||""}: ${(p?.latex||"").trim()}`.trim()).filter(Boolean).join("\n")
        : (data.latex||"").trim();
      if (!detectedLatex) { setVisionStatus("Read complete, but no text was detected."); return; }
      setVisionLatex(detectedLatex);
      setVisionStatus("Sending OCR result to checker...");
      await evaluateDetectedAnswer(detectedLatex, { fromRectangle:false });
    } catch (error) {
      console.error(error);
      setVisionStatus("Vision OCR failed. Check terminal error.");
    } finally { setIsVisionReading(false); }
  }

  function handleSceneChange(sceneElements) {
    if (isApplyingAutoEraseRef.current || !excalidrawApiRef.current) return;

    // Normalize stroke colors so dark strokes in dark mode (and very light
    // strokes in light mode) get auto-flipped to a readable shade. This
    // catches the case where Excalidraw's color picker hands the user a
    // theme-naive color like "#1e1e1e" while they are drawing on a dark
    // canvas.
    const api = excalidrawApiRef.current;
    let flipPatch = null;
    for (const el of sceneElements) {
      if (el.isDeleted || isAiAuditNoteElement(el)) continue;
      if (el.customData?.themeNormalized === (isDarkMode ? "dark" : "light")) continue;
      if (!strokeNeedsThemeFlip(el.strokeColor, isDarkMode)) continue;
      const flipped = isDarkMode
        ? remapColorForDarkMode(el.strokeColor, "stroke")
        : remapColorForLightMode(el.strokeColor, "stroke");
      if (!flipPatch) flipPatch = new Map();
      flipPatch.set(el.id, flipped);
    }
    if (flipPatch && flipPatch.size > 0) {
      const next = sceneElements.map(el => flipPatch.has(el.id)
        ? { ...el, strokeColor: flipPatch.get(el.id), customData: { ...(el.customData || {}), themeNormalized: isDarkMode ? "dark" : "light" } }
        : el);
      api.updateScene({ elements: next, captureUpdate: "NEVER" });
      sceneElements = next;
    }

    // Also keep the active stroke color in sync with the theme — if the
    // user picks a dark color from Excalidraw's picker while in dark mode,
    // flip the active color too so the NEXT stroke is light.
    const appState = api.getAppState?.();
    const activeStroke = appState?.currentItemStrokeColor;
    if (activeStroke && strokeNeedsThemeFlip(activeStroke, isDarkMode)) {
      const flipped = isDarkMode
        ? remapColorForDarkMode(activeStroke, "stroke")
        : remapColorForLightMode(activeStroke, "stroke");
      api.updateScene({ appState: { currentItemStrokeColor: flipped }, captureUpdate: "NEVER" });
    }

    const liveElements = sceneElements.filter(el=>!el.isDeleted && !isAiAuditNoteElement(el));
    const liveFreedrawIds = new Set(liveElements.filter(el=>el.type==="freedraw").map(el=>el.id));
    const previousFreedrawIds = previousLiveFreedrawIdsRef.current;
    let addedFreedraw = 0, removedFreedraw = 0;
    for (const id of liveFreedrawIds) { if (!previousFreedrawIds.has(id)) addedFreedraw++; }
    for (const id of previousFreedrawIds) { if (!liveFreedrawIds.has(id)) removedFreedraw++; }
    if (addedFreedraw > 0) periodicStrokeCounterRef.current += addedFreedraw;
    if (removedFreedraw > 0) {
      if (undoPendingRef.current) periodicStrokeCounterRef.current = Math.max(0, periodicStrokeCounterRef.current-removedFreedraw);
      else periodicStrokeCounterRef.current += removedFreedraw;
    }
    previousLiveFreedrawIdsRef.current = liveFreedrawIds;
    if (addedFreedraw > 0 || removedFreedraw > 0) undoPendingRef.current = false;

    const currentIds = new Set(liveElements.map(el=>el.id));
    if (!hasSeenInitialSceneRef.current) { previousElementIdsRef.current = currentIds; hasSeenInitialSceneRef.current = true; return; }
    const previousIds = previousElementIdsRef.current;
    const newElements = liveElements.filter(el=>!previousIds.has(el.id));
    previousElementIdsRef.current = currentIds;

    if (question?.trim() && finalAnswer?.trim() && newElements.length > 0) {
      const appState = excalidrawApiRef.current.getAppState();
      const initialClusters = clusterTextElements(liveElements, appState);
      const { significantClusters } = partitionClustersByStandaloneTiny(initialClusters, liveElements);
      const keyToCluster = new Map();
      for (const cluster of significantClusters) {
        const k = getClusterTrackingKey(cluster);
        if (k) keyToCluster.set(k, cluster);
      }
      const newestFreedraw = [...newElements].reverse().find(el=>el.type==="freedraw");
      const newestElementId = newestFreedraw?.id || newElements[newElements.length-1]?.id;
      let activeSignature = "";
      for (const [sig, cluster] of keyToCluster.entries()) {
        if (cluster.some(el=>el.id===newestElementId)) { activeSignature = sig; break; }
      }
      const previousActive = lastActiveClusterSignatureRef.current;
      if (previousActive && activeSignature && previousActive !== activeSignature) {
        const prevCount = clusterStrokeCountsRef.current.get(previousActive) || 0;
        const prevChecked = lastCheckedStrokeCountsRef.current.get(previousActive) || 0;
        const delta = prevCount - prevChecked;
        let triggered = false;
        if (delta >= 5) {
          const prevCluster = keyToCluster.get(previousActive);
          if (prevCluster?.length) { triggered = true; void analyzePeriodicCluster(prevCluster, previousActive, prevCount); }
        }
        setPeriodicDebug(prev=>({...prev, lastSwitchFrom:previousActive, lastSwitchTo:activeSignature, lastSwitchCount:prevCount, lastTriggered:triggered}));
      }
      if (activeSignature) {
        const newFreedrawInActive = newElements.filter(el=>el.type==="freedraw" && keyToCluster.get(activeSignature)?.some(ce=>ce.id===el.id)).length;
        if (newFreedrawInActive > 0) {
          const prevCount = clusterStrokeCountsRef.current.get(activeSignature) || 0;
          clusterStrokeCountsRef.current.set(activeSignature, prevCount + newFreedrawInActive);
        }
        setPeriodicDebug(prev=>({...prev, activeSignature, activeStrokeCount:clusterStrokeCountsRef.current.get(activeSignature)||0}));
        lastActiveClusterSignatureRef.current = activeSignature;
      }
    }

    const newRectangle = [...newElements].reverse().find(el=>el.type==="rectangle" && !processedRectangleIdsRef.current.has(el.id) && Math.abs(Number(el.width)||0)>10 && Math.abs(Number(el.height)||0)>10);
    if (newRectangle) {
      pendingRectangleIdRef.current = newRectangle.id;
      if (!pendingRectangleQueueRef.current.includes(newRectangle.id)) {
        pendingRectangleQueueRef.current.push(newRectangle.id);
        setVisionStatusWithPriority("Answer box detected. Queued for checking...","rectangle");
      }
    }

    const scribble = [...liveElements].reverse().find(el=>el.type==="freedraw" && !processedScribbleIdsRef.current.has(el.id) && isEraseScribble(el));
    if (!scribble) return;
    pendingScribbleIdRef.current = scribble.id;
  }

  // â"€â"€ Render â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
  return (
    <main
      style={{
        position: "relative", height: "100dvh", overflow: "hidden",
        fontFamily: "'IBM Plex Sans', 'SF Pro Display', system-ui, sans-serif",
        background: uiTheme.pageBg,
        color: uiTheme.text,
      }}
    >
      {/* â"€â"€ Global styles â"€â"€ */}
      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@300;400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');

        *, *::before, *::after { box-sizing: border-box; }

        /* â"€â"€ Excalidraw overrides â"€â"€ */
        .excalidraw {
          --color-primary: #4f7fff;
          --color-primary-darker: #3a6de0;
          --color-primary-darkest: #2857c8;
          --color-primary-light: ${isDarkMode ? "rgba(79,127,255,0.18)" : "#eef3ff"};
          --island-bg-color: ${isDarkMode ? "rgba(36,36,36,0.97)" : "rgba(255,255,255,0.98)"};
          --popup-bg-color: ${isDarkMode ? "rgba(44,44,44,0.99)" : "rgba(255,255,255,0.99)"};
          --default-bg-color: ${isDarkMode ? "#1c1c1c" : "#f4f4f2"};
          --input-bg-color: ${isDarkMode ? "#1e1e1e" : "#f6f6f4"};
          --button-gray-1: ${isDarkMode ? "#2c2c2c" : "#f2f2f0"};
          --button-gray-2: ${isDarkMode ? "#363636" : "#e8e8e6"};
          --button-gray-3: ${isDarkMode ? "#404040" : "#dcdcda"};
          --text-primary-color: ${isDarkMode ? "#f0f0f0" : "#1c1917"};
        }
        /* Anchor the entire top container to the bottom of the viewport and
           keep its grid cells aligned to the bottom so adding the
           selected-shape style panel on the left never pushes the centre
           toolbar upward. */
        .excalidraw .FixedSideContainer_side_top {
          top: auto !important;
          bottom: 18px !important;
        }
        .excalidraw .App-menu_top {
          align-items: end !important;
        }
        .excalidraw .App-menu_top__left {
          flex-direction: column-reverse !important;
          justify-content: flex-end !important;
        }
        .excalidraw .App-toolbar {
          position: relative !important;
        }
        .excalidraw .App-menu_top .dropdown-menu,
        .excalidraw .App-menu_top .dropdown-menu-container {
          top: auto !important;
          bottom: calc(100% + 10px) !important;
        }
        .excalidraw .footer,
        .excalidraw .help-icon,
        .excalidraw .scroll-back-to-content,
        .excalidraw .zoom-actions,
        .excalidraw .undo-redo-buttons,
        .excalidraw .App-bottom-bar,
        .excalidraw .layer-ui__wrapper__footer-left,
        .excalidraw .layer-ui__wrapper__footer-right,
        .excalidraw .layer-ui__wrapper__footer-center {
          display: none !important;
        }
        .excalidraw .Island {
          border-radius: 16px !important;
          box-shadow: ${uiTheme.islandShadow} !important;
          border: 1px solid ${uiTheme.islandBorder} !important;
        }
        .excalidraw button { border-radius: 10px !important; }
        .excalidraw .interactiveCanvas,
        .excalidraw .interactiveCanvas canvas { cursor: crosshair !important; }
        .excalidraw .App-menu, .excalidraw .Island,
        .excalidraw input, .excalidraw textarea, .excalidraw button { cursor: auto; }

        .q-math { width: 100%; text-align: center; }
        .q-math p { margin: 0.28rem 0; }
        .q-math .katex-display { margin: 0.6rem auto; overflow-x: auto; overflow-y: hidden; }
        .q-math .katex { font-size: 1.14em; }

        .thin-scroll::-webkit-scrollbar { width: 3px; height: 3px; }
        .thin-scroll::-webkit-scrollbar-track { background: transparent; }
        .thin-scroll::-webkit-scrollbar-thumb {
          background: ${isDarkMode ? "rgba(255,255,255,0.18)" : "rgba(160,140,120,0.28)"};
          border-radius: 99px;
        }

        @keyframes regionSparkleFloat {
          0%   { opacity:0; transform:translate(var(--sx),var(--sy)) scale(0.45); }
          18%  { opacity:0.58; }
          100% { opacity:0; transform:translate(var(--dx),var(--dy)) scale(0.1); }
        }
        @keyframes slideDown {
          from { opacity:0; transform:translateY(-10px); }
          to   { opacity:1; transform:translateY(0); }
        }
        @keyframes correctBounce {
          0%,100% { transform:scale(1); }
          40%     { transform:scale(1.06); }
        }
        @keyframes spinOnce {
          from { transform:rotate(0deg); }
          to   { transform:rotate(360deg); }
        }
        @keyframes fadeUp {
          from { opacity:0; transform:translateY(6px); }
          to   { opacity:1; transform:translateY(0); }
        }
        .anim-slide-down  { animation: slideDown 0.26s cubic-bezier(0.4,0,0.2,1) both; }
        .anim-correct     { animation: correctBounce 0.5s ease-in-out; }
        .anim-fade-up     { animation: fadeUp 0.22s ease both; }
      `}</style>

      {/* â"€â"€ Erase sparkles (preserved exactly) â"€â"€ */}
      {eraseSparkles.map((effect) => (
        <div
          key={effect.id}
          className="pointer-events-none"
          style={{ position:"fixed", zIndex:40, left:effect.left, top:effect.top, width:effect.width, height:effect.height }}
        >
          <span style={{ position:"absolute", inset:0, borderRadius:8, background:"rgba(200,220,255,0.08)" }} />
          {[0,1,2,3,4,5,6,7].map((index) => {
            const colors = ["#8ab4f8","#7dd3fc","#a5b4fc","#67e8f9","#93c5fd"];
            const orbitX = Math.max(12, effect.width*0.46), orbitY = Math.max(10, effect.height*0.46);
            const angle = (index/8)*Math.PI*2;
            const sx = `${effect.width/2+Math.cos(angle)*orbitX}px`;
            const sy = `${effect.height/2+Math.sin(angle)*orbitY}px`;
            const dx = `${effect.width/2+Math.cos(angle)*(orbitX+16)}px`;
            const dy = `${effect.height/2+Math.sin(angle)*(orbitY+16)}px`;
            return (
              <span
                key={`${effect.id}-${index}`}
                style={{
                  position:"absolute", width:8, height:8, borderRadius:"50%", filter:"blur(0.2px)",
                  backgroundColor: colors[index%colors.length],
                  boxShadow:`0 0 8px ${colors[index%colors.length]}`,
                  animation:`regionSparkleFloat ${ERASE_ANIMATION_MS}ms ease-out forwards`,
                  animationDelay:`${index*35}ms`,
                  left:0, top:0,
                  "--sx":sx, "--dx":dx, "--sy":sy, "--dy":dy,
                }}
              />
            );
          })}
        </div>
      ))}

      {/* â"€â"€ AI feedback overlays (floating cards with optional arrows) â"€â"€ */}
      <AiFeedbackLayer
        cards={aiFeedbackOverlays}
        viewport={canvasViewport}
        railWidth={RAIL_WIDTH}
        isDarkMode={isDarkMode}
        onDismiss={dismissAiFeedback}
      />

      {/* â"€â"€ Full-screen canvas â"€â"€ */}
      <section style={{
        position:"absolute", inset:0, right:RAIL_WIDTH, zIndex:0,
        background: uiTheme.canvasBg,
      }}>
        {showGridlines && (
          <div
            ref={canvasGridRef}
            style={{
              position:"absolute", inset:0, pointerEvents:"none", zIndex:0,
              backgroundImage: `linear-gradient(${uiTheme.gridColor} 1px, transparent 1px), linear-gradient(90deg, ${uiTheme.gridColor} 1px, transparent 1px)`,
              backgroundSize: "20px 20px",
            }}
          />
        )}
        <Excalidraw
          key={isDarkMode ? "dark" : "light"}
          theme={isDarkMode ? "dark" : "light"}
          excalidrawAPI={(api) => {
            excalidrawApiRef.current = api;
            setIsCanvasReady(Boolean(api));
          }}
          onChange={(elements, appState) => {
            handleSceneChange(elements);
            // Keep viewport state in sync so overlay arrows track the canvas.
            const nextZoom = appState.zoom?.value ?? 1;
            const nextScrollX = appState.scrollX ?? 0;
            const nextScrollY = appState.scrollY ?? 0;
            setCanvasViewport(prev => (
              prev.zoom === nextZoom && prev.scrollX === nextScrollX && prev.scrollY === nextScrollY
                ? prev
                : { zoom: nextZoom, scrollX: nextScrollX, scrollY: nextScrollY }
            ));
            if (applyStrokeOnNextChange.current) {
              applyStrokeOnNextChange.current = false;
              const targetStroke = isDarkMode ? "#ffffff" : "#1e1e1e";
              const api = excalidrawApiRef.current;
              if (api) {
                api.updateScene({
                  appState: { currentItemStrokeColor: targetStroke },
                  captureUpdate: "NEVER",
                });
              }
            }
            if (canvasGridRef.current) {
              const zoom = appState.zoom?.value ?? 1;
              const step = 20 * zoom;
              const bgX = (((appState.scrollX ?? 0) % step) + step) % step;
              const bgY = (((appState.scrollY ?? 0) % step) + step) % step;
              canvasGridRef.current.style.backgroundSize = `${step}px ${step}px`;
              canvasGridRef.current.style.backgroundPosition = `${bgX}px ${bgY}px`;
            }
          }}
          UIOptions={{
            canvasActions: {
              loadScene:false, saveToActiveFile:false, export:false,
              saveAsImage:false, toggleTheme:false, changeViewBackgroundColor:false, clearCanvas:false,
            },
          }}
          initialData={{
            elements: pendingThemeSwitchRef.current?.elements,
            appState: {
              viewBackgroundColor: "transparent",
              gridModeEnabled: false,
              zenModeEnabled: true,
              scrollX: pendingThemeSwitchRef.current?.scrollX ?? 0,
              scrollY: pendingThemeSwitchRef.current?.scrollY ?? 0,
              zoom: pendingThemeSwitchRef.current?.zoom ?? { value: 1 },
              currentItemStrokeColor: pendingThemeSwitchRef.current?.currentItemStrokeColor
                ?? (isDarkMode ? "#ffffff" : "#1e1e1e"),
            },
          }}
        />
      </section>

      {/* â"€â"€ Question banner (top center of canvas area) â"€â"€ */}
      <section
        style={{
          position:"absolute", top:16, left:0, right:RAIL_WIDTH, zIndex:20,
          pointerEvents:"none",
        }}
      >
        <div style={{ maxWidth:820, margin:"0 auto", padding:"0 16px", pointerEvents:"auto" }}>
          {!question ? (
            /* Empty state: minimal pill */
            <div style={{ display:"flex", justifyContent:"center" }}>
              <button
                onClick={() => setActivePanel("chat")}
                style={{
                  display:"flex", alignItems:"center", gap:8,
                  padding:"9px 18px", borderRadius:99,
                  background:uiTheme.cardBg, backdropFilter:"blur(12px)",
                  border:`1px solid ${uiTheme.cardBorder}`,
                  boxShadow:isDarkMode ? "0 4px 20px rgba(0,0,0,0.38)" : "0 2px 12px rgba(0,0,0,0.06)",
                  fontSize:13, color:uiTheme.muted, cursor:"pointer",
                  transition:"all 0.18s ease",
                  fontFamily:"inherit",
                }}
                onMouseEnter={e=>{e.currentTarget.style.background=uiTheme.surfaceRaised; e.currentTarget.style.color=uiTheme.text;}}
                onMouseLeave={e=>{e.currentTarget.style.background=uiTheme.cardBg; e.currentTarget.style.color=uiTheme.muted;}}
              >
                <span style={{ color:"#4F7FFF", fontSize:15, lineHeight:1 }}>✦</span>
                <span>Ask a question to start studying</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ opacity:0.4 }}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/>
                </svg>
              </button>
            </div>
          ) : (
            /* Active question card */
            <div
              className="anim-slide-down"
              style={{
                borderRadius:20, overflow:"hidden",
                background:uiTheme.cardBg, backdropFilter:"blur(16px)",
                border:`1px solid ${uiTheme.cardBorder}`,
                boxShadow:isDarkMode ? "0 10px 32px rgba(0,0,0,0.42)" : "0 4px 24px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.04)",
              }}
            >
              {/* Card header */}
              <div style={{
                display:"flex", alignItems:"center", justifyContent:"space-between", gap:12,
                padding:"10px 16px",
                borderBottom: isAnswerCorrect ? "none" : `1px solid ${uiTheme.panelBorder}`,
              }}>
                <div style={{ display:"flex", alignItems:"center", gap:8, minWidth:0 }}>
                  <div style={{
                    width:8, height:8, borderRadius:"50%", flexShrink:0,
                    background: isAnswerCorrect ? "#10B981" : "#4F7FFF",
                    transition:"background 0.3s ease",
                  }} />
                  <span style={{
                    fontSize:10, fontWeight:600, letterSpacing:"0.16em", textTransform:"uppercase",
                    color:uiTheme.subtle, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                  }}>
                    {isAnswerCorrect ? "Solved ✓" : topic}
                  </span>
                </div>

                <div style={{ display:"flex", alignItems:"center", gap:8, flexShrink:0 }}>
                  {answerFeedback && !isAnswerCorrect && (
                    <span style={{
                      fontSize:10, fontWeight:600, padding:"3px 10px", borderRadius:7,
                      background:isDarkMode ? "#2c1a1e" : "#FEF2F2",
                      color:isDarkMode ? "#fca5a5" : "#EF4444",
                      border:isDarkMode ? "1px solid #4a2828" : "1px solid #FECACA",
                      letterSpacing:"0.06em", textTransform:"uppercase",
                    }}>
                      {answerFeedback}
                    </span>
                  )}
                  <button
                    onClick={generateNewQuestion}
                    disabled={!lastPrompt || isGenerating}
                    style={{
                      display:"flex", alignItems:"center", gap:6,
                      padding:"6px 14px", borderRadius:10,
                      background: isGenerating ? uiTheme.neutralBadgeBg : "linear-gradient(135deg,#4F7FFF,#06B6D4)",
                      color: isGenerating ? uiTheme.neutralBadgeText : "#fff",
                      fontSize:11, fontWeight:600, border:"none", cursor: (!lastPrompt||isGenerating)?"not-allowed":"pointer",
                      opacity: (!lastPrompt||isGenerating) ? 0.45 : 1,
                      transition:"all 0.18s ease",
                      fontFamily:"inherit", letterSpacing:"0.02em",
                    }}
                  >
                    {isGenerating ? (
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
                        style={{ animation:"spinOnce 1s linear infinite" }}>
                        <path d="M21 12a9 9 0 11-6.219-8.56"/>
                      </svg>
                    ) : (
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
                      </svg>
                    )}
                    {isGenerating ? "Generating…" : "New Question"}
                  </button>
                </div>
              </div>

              {/* Card body */}
              {isAnswerCorrect ? (
                <div
                  className="anim-correct"
                  style={{
                    padding:"18px 24px 20px", textAlign:"center",
                    background:uiTheme.successBg,
                    display:"flex", flexDirection:"column", alignItems:"center", gap:4,
                  }}
                >
                  <span style={{ fontSize:28 }}>✓</span>
                  <p style={{ fontSize:18, fontWeight:700, color:uiTheme.successText, margin:0 }}>Correct!</p>
                  <p style={{ fontSize:12, color:uiTheme.successSubtext, margin:0 }}>Generate a new question when you&apos;re ready.</p>
                </div>
              ) : (
                <div className="q-math" style={{ padding:"14px 24px 18px", fontSize:16, lineHeight:1.7, color:uiTheme.questionText }}>
                  <MarkdownMath>{question}</MarkdownMath>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* â"€â"€ Backdrop when a panel is open â"€â"€ */}
      {activePanel && (
        <div
          onClick={() => setActivePanel(null)}
          style={{
            position:"fixed", inset:0, zIndex:30,
            right:RAIL_WIDTH,
            background:uiTheme.overlayBg,
          }}
        />
      )}

      {/* â"€â"€ Slide-in panel â"€â"€ */}
      <div
        style={{
          position:"fixed", top:0, height:"100%", width:"min(380px, calc(100vw - 68px))", right:RAIL_WIDTH, zIndex:40,
          background:uiTheme.panelBg,
          borderLeft:`1px solid ${uiTheme.panelBorder}`,
          boxShadow: activePanel ? uiTheme.panelShadow : "none",
          transform: activePanel ? "translateX(0)" : "translateX(calc(100% + 52px))",
          transition:"transform 0.28s cubic-bezier(0.4,0,0.2,1), box-shadow 0.28s ease",
          display:"flex", flexDirection:"column",
          fontFamily:"inherit",
        }}
      >
        {/* â"€â"€ CHAT PANEL â"€â"€ */}
        {activePanel === "chat" && (
          <div style={{ display:"flex", flexDirection:"column", height:"100%" }}>
            {/* Header */}
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"14px 16px", borderBottom:`1px solid ${uiTheme.panelBorder}` }}>
              <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                <div style={{ width:8, height:8, borderRadius:"50%", background:"#06B6D4" }} />
                <span style={{ fontSize:10, fontWeight:600, letterSpacing:"0.16em", textTransform:"uppercase", color:uiTheme.subtle }}>
                  AI Tutor
                </span>
              </div>
              <button
                onClick={() => setActivePanel(null)}
                style={{ width:28, height:28, borderRadius:8, display:"grid", placeItems:"center", background:"transparent", border:`1px solid ${uiTheme.panelBorder}`, cursor:"pointer", transition:"background 0.15s" }}
                onMouseEnter={e=>e.currentTarget.style.background=uiTheme.closeHoverBg}
                onMouseLeave={e=>e.currentTarget.style.background="transparent"}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={uiTheme.subtle} strokeWidth="2.5">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </button>
            </div>

            {/* Messages */}
            <div
              className="thin-scroll"
              style={{ flex:1, overflowY:"auto", padding:"14px 14px 8px", display:"flex", flexDirection:"column", gap:10 }}
            >
              {chatMessages.map((msg, i) => (
                <div key={i} className="anim-fade-up" style={{ display:"flex", justifyContent: msg.role==="user" ? "flex-end" : "flex-start" }}>
                  {msg.role === "ai" && (
                    <div style={{
                      width:24, height:24, borderRadius:"50%", flexShrink:0, marginRight:8, marginTop:2,
                      background:"linear-gradient(135deg,#4F7FFF,#06B6D4)",
                      display:"grid", placeItems:"center",
                    }}>
                      <span style={{ fontSize:10, color:"#fff", fontWeight:700 }}>−</span>
                    </div>
                  )}
                  <div style={{
                    maxWidth:"78%", padding:"10px 13px", borderRadius:14,
                    ...(msg.role==="user"
                      ? { background:"linear-gradient(135deg,#4F7FFF,#06B6D4)", color:"#fff", borderBottomRightRadius:4 }
                      : { background:uiTheme.surface, color:uiTheme.textSoft, border:`1px solid ${uiTheme.panelBorder}`, borderBottomLeftRadius:4 }
                    ),
                    fontSize:13, lineHeight:1.55,
                  }}>
                    {msg.text}
                  </div>
                </div>
              ))}
              {isGenerating && (
                <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                  <div style={{ width:24, height:24, borderRadius:"50%", background:"linear-gradient(135deg,#4F7FFF,#06B6D4)", display:"grid", placeItems:"center", flexShrink:0 }}>
                    <span style={{ fontSize:10, color:"#fff", fontWeight:700 }}>−</span>
                  </div>
                  <div style={{ display:"flex", gap:4, padding:"10px 13px", background:uiTheme.surface, borderRadius:14, border:`1px solid ${uiTheme.panelBorder}` }}>
                    {[0,1,2].map(i=>(
                      <span key={i} style={{
                        width:6, height:6, borderRadius:"50%", background:uiTheme.subtle,
                        animation:"correctBounce 1s ease infinite",
                        animationDelay:`${i*0.18}s`,
                        display:"inline-block",
                      }}/>
                    ))}
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Hint */}
            {!question && (
              <div style={{ margin:"0 14px 6px", padding:"8px 12px", borderRadius:10, background:uiTheme.warningBg, border:`1px solid ${uiTheme.warningBorder}`, fontSize:11, color:uiTheme.warningText }}>
                Try: <em>&quot;hard integration problems&quot;</em> or <em>&quot;kinematics, medium&quot;</em>
              </div>
            )}

            {/* Input */}
            <div style={{ padding:"10px 14px 14px", borderTop:`1px solid ${uiTheme.panelBorder}` }}>
              <div style={{ display:"flex", gap:8 }}>
                <input
                  value={chatInput}
                  onChange={e=>setChatInput(e.target.value)}
                  onKeyDown={e=>{ if (e.key==="Enter" && !isGenerating && chatInput.trim()) generateQuestion(chatInput); }}
                  placeholder="Topic + difficulty…"
                  style={{
                    flex:1, padding:"9px 13px", borderRadius:11,
                    border:`1px solid ${uiTheme.inputBorder}`, background:uiTheme.inputBg,
                    fontSize:13, color:uiTheme.inputText, outline:"none",
                    fontFamily:"inherit", transition:"border-color 0.15s, box-shadow 0.15s",
                  }}
                  onFocus={e=>{ e.target.style.borderColor="#4F7FFF"; e.target.style.boxShadow="0 0 0 3px rgba(79,127,255,0.18)"; e.target.style.background=uiTheme.inputFocusBg; }}
                  onBlur={e=>{ e.target.style.borderColor=uiTheme.inputBorder; e.target.style.boxShadow="none"; e.target.style.background=uiTheme.inputBg; }}
                />
                <button
                  onClick={()=>{ if (!isGenerating && chatInput.trim()) generateQuestion(chatInput); }}
                  disabled={isGenerating || !chatInput.trim()}
                  style={{
                    width:38, height:38, borderRadius:11, flexShrink:0,
                    display:"grid", placeItems:"center",
                    background: (isGenerating||!chatInput.trim()) ? uiTheme.neutralBadgeBg : "linear-gradient(135deg,#4F7FFF,#06B6D4)",
                    border:"none", cursor: (isGenerating||!chatInput.trim()) ? "not-allowed" : "pointer",
                    transition:"all 0.18s ease", opacity: (isGenerating||!chatInput.trim()) ? 0.5 : 1,
                  }}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7"/>
                  </svg>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* â"€â"€ DEBUG PANEL â"€â"€ */}
        {activePanel === "debug" && (
          <div style={{ display:"flex", flexDirection:"column", height:"100%" }}>
            {/* Header */}
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"14px 16px", borderBottom:`1px solid ${uiTheme.panelBorder}` }}>
              <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                <div style={{ width:8, height:8, borderRadius:"50%", background: isVisionReading ? "#F59E0B" : "#10B981", transition:"background 0.3s" }} />
                <span style={{ fontSize:10, fontWeight:600, letterSpacing:"0.16em", textTransform:"uppercase", color:uiTheme.subtle }}>
                  Debug
                </span>
                {isVisionReading && (
                  <span style={{ fontSize:10, padding:"2px 7px", borderRadius:5, background:uiTheme.warningBg, color:uiTheme.warningText, border:`1px solid ${uiTheme.warningBorder}`, fontFamily:"IBM Plex Mono, monospace" }}>
                    OCR Running
                  </span>
                )}
              </div>
              <button
                onClick={() => setActivePanel(null)}
                style={{ width:28, height:28, borderRadius:8, display:"grid", placeItems:"center", background:"transparent", border:`1px solid ${uiTheme.panelBorder}`, cursor:"pointer", transition:"background 0.15s" }}
                onMouseEnter={e=>e.currentTarget.style.background=uiTheme.closeHoverBg}
                onMouseLeave={e=>e.currentTarget.style.background="transparent"}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={uiTheme.subtle} strokeWidth="2.5">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </button>
            </div>

            {/* Tabs */}
            <div style={{ display:"flex", borderBottom:`1px solid ${uiTheme.panelBorder}`, padding:"0 6px", background:uiTheme.surfaceRaised }}>
              {[
                { id:"log",   label:"Log",       icon:"≡" },
                { id:"ocr",   label:"OCR Crops",  icon:"📷" },
                { id:"latex", label:"LaTeX",      icon:"−" },
                { id:"ai",    label:"AI Notes",   icon:"✦" },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setDebugTab(tab.id)}
                  style={{
                    padding:"10px 12px 9px", fontSize:11, fontWeight: debugTab===tab.id ? 600 : 400,
                    color: debugTab===tab.id ? "#4F7FFF" : uiTheme.subtle,
                    background:"transparent", border:"none", cursor:"pointer",
                    position:"relative", transition:"color 0.15s",
                    fontFamily:"inherit", display:"flex", alignItems:"center", gap:5,
                  }}
                >
                  <span style={{ fontSize:12 }}>{tab.icon}</span>
                  {tab.label}
                  {debugTab===tab.id && (
                    <div style={{ position:"absolute", bottom:0, left:6, right:6, height:2, borderRadius:"2px 2px 0 0", background:"#4F7FFF" }} />
                  )}
                  {tab.id==="ai" && aiNotes.length>0 && (
                    <span style={{ width:14, height:14, borderRadius:"50%", background:"#EF4444", color:"#fff", fontSize:8, fontWeight:700, display:"grid", placeItems:"center", fontFamily:"IBM Plex Mono, monospace" }}>
                      {aiNotes.length>9?"9+":aiNotes.length}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Tab content */}
            <div className="thin-scroll" style={{ flex:1, overflowY:"auto" }}>

              {/* â"€â"€ LOG TAB â"€â"€ */}
              {debugTab==="log" && (
                <div style={{ padding:"12px" }}>
                  {/* Status badges row */}
                  <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:12 }}>
                    {[
                      {
                        label:`Strokes: ${periodicDebug.activeStrokeCount}`,
                        color:isDarkMode ? "#1a2a3a" : "#EFF6FF",
                        text:isDarkMode ? "#93c5fd" : "#1D4ED8",
                        border:isDarkMode ? "#325f8a" : "#BFDBFE",
                      },
                      periodicDebug.activeSignature && {
                        label:`Cluster: ${periodicDebug.activeSignature}`,
                        color:isDarkMode ? "#322248" : "#FDF4FF",
                        text:isDarkMode ? "#c4b5fd" : "#7C3AED",
                        border:isDarkMode ? "#5b3d88" : "#E9D5FF",
                      },
                      periodicDebug.lastTriggered && {
                        label:"Auto-check triggered",
                        color:isDarkMode ? "#173529" : "#F0FDF4",
                        text:isDarkMode ? "#86efac" : "#15803D",
                        border:isDarkMode ? "#2b7b52" : "#BBF7D0",
                      },
                    ].filter(Boolean).map((badge, i) => (
                      <span key={i} style={{
                        fontSize:9, fontFamily:"IBM Plex Mono, monospace", fontWeight:500,
                        padding:"3px 8px", borderRadius:6,
                        background:badge.color, color:badge.text, border:`1px solid ${badge.border}`,
                      }}>
                        {badge.label}
                      </span>
                    ))}
                  </div>

                  {/* Current status */}
                  {visionStatus && (
                    <div style={{ padding:"8px 10px", borderRadius:8, background:uiTheme.surface, border:`1px solid ${uiTheme.panelBorder}`, marginBottom:10, fontSize:11, color:uiTheme.textSoft, fontFamily:"IBM Plex Mono, monospace", lineHeight:1.5 }}>
                      {visionStatus}
                    </div>
                  )}

                  {/* Log entries */}
                  {statusLog.length === 0 ? (
                    <p style={{ fontSize:11, color:uiTheme.subtle, textAlign:"center", padding:"32px 0", fontFamily:"IBM Plex Mono, monospace" }}>No events yet.</p>
                  ) : (
                    <div style={{ display:"flex", flexDirection:"column", gap:2 }}>
                      {statusLog.map(entry => (
                        <div key={entry.id} style={{ display:"flex", gap:10, padding:"4px 0", borderBottom:`1px solid ${uiTheme.logRowBorder}` }}>
                          <span style={{ fontSize:9, fontFamily:"IBM Plex Mono, monospace", color:uiTheme.subtle, flexShrink:0, marginTop:1, minWidth:62, letterSpacing:"-0.02em" }}>
                            {entry.time}
                          </span>
                          <span style={{ fontSize:11, color:uiTheme.textSoft, lineHeight:1.5, fontFamily:"IBM Plex Mono, monospace" }}>
                            {entry.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* â"€â"€ OCR CROPS TAB â"€â"€ */}
              {debugTab==="ocr" && (
                <div style={{ padding:"14px" }}>
                  {ocrCombinedImage ? (
                    <>
                      <p style={{ fontSize:9, fontWeight:600, letterSpacing:"0.14em", textTransform:"uppercase", color:uiTheme.subtle, marginBottom:8, fontFamily:"IBM Plex Mono, monospace" }}>
                        Combined Crop
                      </p>
                      <img src={ocrCombinedImage} alt="Combined OCR" style={{ width:"100%", borderRadius:8, border:`1px solid ${uiTheme.panelBorder}`, marginBottom:16 }} />

                      {ocrDebugImages.length > 0 && (
                        <>
                          <p style={{ fontSize:9, fontWeight:600, letterSpacing:"0.14em", textTransform:"uppercase", color:uiTheme.subtle, marginBottom:8, fontFamily:"IBM Plex Mono, monospace" }}>
                            Parts ({ocrDebugImages.length})
                          </p>
                          <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                            {ocrDebugImages.map((src, i) => (
                              <div key={i}>
                                <p style={{ fontSize:9, fontFamily:"IBM Plex Mono, monospace", color:uiTheme.subtle, marginBottom:4 }}>Part {i+1}</p>
                                <img src={src} alt={`Part ${i+1}`} style={{ width:"100%", borderRadius:7, border:`1px solid ${uiTheme.panelBorder}` }} />
                              </div>
                            ))}
                          </div>
                        </>
                      )}

                      {ocrIgnoredImages.length > 0 && (
                        <>
                          <p style={{ fontSize:9, fontWeight:600, letterSpacing:"0.14em", textTransform:"uppercase", color:uiTheme.subtle, margin:"16px 0 8px", fontFamily:"IBM Plex Mono, monospace" }}>
                            Ignored / Culled ({ocrIgnoredImages.length})
                          </p>
                          <div style={{ display:"flex", flexDirection:"column", gap:8, opacity:0.45 }}>
                            {ocrIgnoredImages.map((src, i) => (
                              <img key={i} src={src} alt={`Ignored ${i+1}`} style={{ width:"100%", borderRadius:7, border:`1px solid ${uiTheme.panelBorder}` }} />
                            ))}
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <div style={{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"48px 0", gap:12 }}>
                      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke={uiTheme.subtle} strokeWidth="1.5">
                        <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                        <path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                      </svg>
                      <p style={{ fontSize:12, color:uiTheme.subtle, fontFamily:"IBM Plex Mono, monospace" }}>No crops yet</p>
                      <button
                        onClick={readCanvasWithVision}
                        disabled={isVisionReading}
                        style={{
                          padding:"7px 16px", borderRadius:9, fontSize:12, fontWeight:600, color:"#fff", border:"none", cursor: isVisionReading ? "not-allowed" : "pointer",
                          background:"linear-gradient(135deg,#4F7FFF,#06B6D4)", opacity: isVisionReading ? 0.5 : 1,
                          fontFamily:"inherit",
                        }}
                      >
                        Read Canvas Now
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* â"€â"€ LATEX TAB â"€â"€ */}
              {debugTab==="latex" && (
                <div style={{ padding:"14px" }}>
                  {visionLatex ? (
                    <>
                      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:8 }}>
                        <p style={{ fontSize:9, fontWeight:600, letterSpacing:"0.14em", textTransform:"uppercase", color:uiTheme.subtle, fontFamily:"IBM Plex Mono, monospace", margin:0 }}>
                          Detected LaTeX
                        </p>
                        <button
                          onClick={()=>navigator.clipboard?.writeText(visionLatex)}
                          style={{ fontSize:10, color:"#4F7FFF", background:"none", border:"none", cursor:"pointer", fontFamily:"IBM Plex Mono, monospace", padding:"2px 6px", borderRadius:4, transition:"background 0.15s" }}
                          onMouseEnter={e=>e.currentTarget.style.background=uiTheme.surfaceRaised}
                          onMouseLeave={e=>e.currentTarget.style.background="none"}
                        >
                          copy
                        </button>
                      </div>
                      <pre style={{
                        fontSize:11, lineHeight:1.65, fontFamily:"IBM Plex Mono, monospace",
                        background:uiTheme.surface, borderRadius:10, padding:"10px 12px",
                        border:`1px solid ${uiTheme.panelBorder}`, color:uiTheme.textSoft,
                        whiteSpace:"pre-wrap", wordBreak:"break-all", overflowX:"auto", margin:0,
                      }}>
                        {visionLatex}
                      </pre>

                      {workingContextEntries.length > 0 && (
                        <>
                          <p style={{ fontSize:9, fontWeight:600, letterSpacing:"0.14em", textTransform:"uppercase", color:uiTheme.subtle, margin:"16px 0 8px", fontFamily:"IBM Plex Mono, monospace" }}>
                            Context Memory ({workingContextEntries.length})
                          </p>
                          <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                            {workingContextEntries.map((entry, i) => (
                              <pre key={i} style={{
                                fontSize:10, lineHeight:1.55, fontFamily:"IBM Plex Mono, monospace",
                                background:uiTheme.surface, borderRadius:8, padding:"8px 10px",
                                border:`1px solid ${uiTheme.panelBorder}`, color:uiTheme.muted,
                                whiteSpace:"pre-wrap", wordBreak:"break-all", margin:0,
                              }}>
                                {entry}
                              </pre>
                            ))}
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <div style={{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"48px 0", gap:10 }}>
                      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke={uiTheme.subtle} strokeWidth="1.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"/>
                      </svg>
                      <p style={{ fontSize:12, color:uiTheme.subtle, fontFamily:"IBM Plex Mono, monospace" }}>No LaTeX detected yet</p>
                      <p style={{ fontSize:10, color:uiTheme.muted, fontFamily:"IBM Plex Mono, monospace", textAlign:"center", maxWidth:200, lineHeight:1.6 }}>Draw on the canvas and use OCR Crops â†’ Read Canvas Now</p>
                    </div>
                  )}
                </div>
              )}

              {/* â"€â"€ AI NOTES TAB â"€â"€ */}
              {debugTab==="ai" && (
                <div style={{ padding:"14px", display:"flex", flexDirection:"column", gap:10 }}>
                  {periodicStatus && (
                    <div style={{ padding:"8px 11px", borderRadius:9, background:uiTheme.warningBg, border:`1px solid ${uiTheme.warningBorder}`, fontSize:11, color:uiTheme.warningText, fontFamily:"IBM Plex Mono, monospace", lineHeight:1.5 }}>
                      {periodicStatus}
                    </div>
                  )}
                  {aiNotes.length > 0 ? aiNotes.map(note => (
                    <div key={note.id} className="anim-fade-up" style={{
                      borderRadius:12, padding:"11px 13px", border:"1px solid",
                      ...(note.kind==="warn"
                        ? { background: isDarkMode ? "#241a0e" : "#FFF7ED", borderColor: isDarkMode ? "#4a3018" : "#FED7AA", color: isDarkMode ? "#e8c070" : "#92400E" }
                        : { background: isDarkMode ? "#0e2018" : "#F0FDF4", borderColor: isDarkMode ? "#1e4834" : "#BBF7D0", color: isDarkMode ? "#70c8a0" : "#14532D" }
                      ),
                    }}>
                      <div style={{ display:"flex", alignItems:"center", gap:7, marginBottom:6 }}>
                        <span style={{ fontSize:13 }}>{note.kind==="warn" ? "⚠" : "✓"}</span>
                        <span style={{ fontSize:9, fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", fontFamily:"IBM Plex Mono, monospace" }}>
                          {note.kind==="warn" ? "Attention" : "Good"}
                        </span>
                        <span style={{ marginLeft:"auto", fontSize:9, opacity:0.55, fontFamily:"IBM Plex Mono, monospace" }}>{note.time}</span>
                      </div>
                      <p style={{ fontSize:12, lineHeight:1.6, margin:0 }}>{note.message}</p>
                    </div>
                  )) : (
                    <div style={{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"48px 0", gap:10 }}>
                      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke={uiTheme.subtle} strokeWidth="1.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/>
                      </svg>
                      <p style={{ fontSize:12, color:uiTheme.subtle, fontFamily:"IBM Plex Mono, monospace" }}>No AI feedback yet</p>
                      <p style={{ fontSize:10, color:uiTheme.muted, fontFamily:"IBM Plex Mono, monospace", textAlign:"center", maxWidth:200, lineHeight:1.6 }}>
                        Notes appear here after periodic canvas audits (every 30s)
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Debug footer: OCR read button */}
            <div style={{ padding:"12px 14px", borderTop:`1px solid ${uiTheme.panelBorder}` }}>
              <button
                onClick={readCanvasWithVision}
                disabled={isVisionReading}
                style={{
                  width:"100%", display:"flex", alignItems:"center", justifyContent:"center", gap:8,
                  padding:"10px", borderRadius:11, border:"none", cursor: isVisionReading ? "not-allowed" : "pointer",
                  background: isVisionReading ? uiTheme.neutralBadgeBg : "linear-gradient(135deg,#4F7FFF,#06B6D4)",
                  color: isVisionReading ? uiTheme.neutralBadgeText : "#fff",
                  fontSize:13, fontWeight:600, transition:"all 0.18s ease",
                  opacity: isVisionReading ? 0.65 : 1,
                  fontFamily:"inherit",
                }}
              >
                {isVisionReading ? (
                  <>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
                      style={{ animation:"spinOnce 1s linear infinite" }}>
                      <path d="M21 12a9 9 0 11-6.219-8.56"/>
                    </svg>
                    Reading Canvas…
                  </>
                ) : (
                  <>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                      <path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                    </svg>
                    Read Canvas (OCR)
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {activePanel === "menu" && (
          <div style={{ display:"flex", flexDirection:"column", height:"100%" }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"14px 16px", borderBottom:`1px solid ${uiTheme.panelBorder}` }}>
              <span style={{ fontSize:11, fontWeight:700, letterSpacing:"0.16em", textTransform:"uppercase", color:uiTheme.muted }}>Menu</span>
              <button onClick={() => setActivePanel(null)} style={{ width:28, height:28, borderRadius:8, border:`1px solid ${uiTheme.panelBorder}`, background:"transparent", color:uiTheme.muted, cursor:"pointer" }}>x</button>
            </div>
            <div style={{ padding:16, display:"flex", flexDirection:"column", gap:12 }}>
              <p style={{ margin:0, fontSize:11, color:uiTheme.subtle, lineHeight:1.55 }}>
                Configure canvas visibility and comfort settings.
              </p>

              <button onClick={() => setShowGridlines(v => !v)} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", border:`1px solid ${uiTheme.panelBorder}`, borderRadius:12, background:uiTheme.surface, color:uiTheme.text, padding:"12px 14px", cursor:"pointer" }}>
                <span style={{ display:"flex", flexDirection:"column", alignItems:"flex-start", gap:2 }}>
                  <span style={{ fontWeight:600 }}>Gridlines</span>
                  <span style={{ fontSize:11, color:uiTheme.muted }}>Show alignment grid on canvas</span>
                </span>
                <span style={{ color: showGridlines ? "#22c55e" : uiTheme.muted, fontWeight:700, fontSize:11, letterSpacing:"0.08em", textTransform:"uppercase" }}>{showGridlines ? "On" : "Off"}</span>
              </button>
              <button onClick={() => {
                const api = excalidrawApiRef.current;
                const newDark = !isDarkMode;
                if (api) {
                  const appState = api.getAppState();
                  const currentStroke = appState.currentItemStrokeColor || (isDarkMode ? "#ffffff" : "#1e1e1e");
                  pendingThemeSwitchRef.current = {
                    elements: api.getSceneElements().map(el => remapSceneElementForTheme(el, newDark)),
                    scrollX: appState.scrollX ?? 0,
                    scrollY: appState.scrollY ?? 0,
                    zoom: appState.zoom ?? { value: 1 },
                    currentItemStrokeColor: newDark
                      ? remapColorForDarkMode(currentStroke, "stroke")
                      : remapColorForLightMode(currentStroke, "stroke"),
                  };
                }
                lastAppliedThemeModeRef.current = newDark;
                applyStrokeOnNextChange.current = true;
                setIsDarkMode(newDark);
              }} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", border:`1px solid ${uiTheme.panelBorder}`, borderRadius:12, background:uiTheme.surface, color:uiTheme.text, padding:"12px 14px", cursor:"pointer" }}>
                <span style={{ display:"flex", flexDirection:"column", alignItems:"flex-start", gap:2 }}>
                  <span style={{ fontWeight:600 }}>Dark mode</span>
                  <span style={{ fontSize:11, color:uiTheme.muted }}>Remap UI and drawing colors</span>
                </span>
                <span style={{ color: isDarkMode ? "#4F7FFF" : uiTheme.muted, fontWeight:700, fontSize:11, letterSpacing:"0.08em", textTransform:"uppercase" }}>{isDarkMode ? "On" : "Off"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* â"€â"€ Right icon rail â"€â"€ */}
      <div style={{
        position:"fixed", right:0, top:0, height:"100%", width:RAIL_WIDTH, zIndex:50,
        background:uiTheme.railBg,
        borderLeft:`1px solid ${uiTheme.railBorder}`,
        display:"flex", flexDirection:"column", alignItems:"center",
        padding:"16px 0 20px",
        gap:6,
      }}>
        {/* Logo mark */}
        <div style={{
          width:30, height:30, borderRadius:9, display:"grid", placeItems:"center", marginBottom:8,
          background:"linear-gradient(135deg,#4F7FFF,#06B6D4)",
          flexShrink:0,
        }}>
          <span style={{ fontSize:14, color:"#fff", fontWeight:700 }}>−</span>
        </div>

        {/* Divider */}
        <div style={{ width:20, height:1, background:uiTheme.railDivider, marginBottom:4 }} />

        {/* Chat button */}
        <RailButton
          uiTheme={uiTheme}
          active={activePanel==="menu"}
          onClick={() => setActivePanel(prev => prev==="menu" ? null : "menu")}
          tooltip="Menu"
          icon={
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16"/>
            </svg>
          }
        />

        <RailButton
          uiTheme={uiTheme}
          active={activePanel==="chat"}
          onClick={() => setActivePanel(prev => prev==="chat" ? null : "chat")}
          tooltip="AI Tutor"
          icon={
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/>
            </svg>
          }
        />

        {/* Debug button */}
        <RailButton
          uiTheme={uiTheme}
          active={activePanel==="debug"}
          onClick={() => setActivePanel(prev => prev==="debug" ? null : "debug")}
          tooltip="Debug Panel"
          pulse={isVisionReading ? "amber" : undefined}
          icon={
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"/>
            </svg>
          }
        />

        {/* Spacer */}
        <div style={{ flex:1 }} />

        {/* Divider */}
        <div style={{ width:20, height:1, background:uiTheme.railDivider, marginBottom:8 }} />

        {/* Status dot + label */}
        <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:4 }}>
          <div style={{
            width:7, height:7, borderRadius:"50%", transition:"background 0.4s",
            background: isVisionReading ? "#F59E0B" : isAnswerCorrect ? "#10B981" : uiTheme.idleStatus,
          }} />
          <span style={{
            fontSize:8, fontFamily:"IBM Plex Mono, monospace",
            color: isVisionReading ? "#F59E0B" : isAnswerCorrect ? "#10B981" : uiTheme.idleStatus,
            letterSpacing:"0.06em", textTransform:"uppercase", transition:"color 0.4s",
          }}>
            {isVisionReading ? "OCR" : isAnswerCorrect ? "OK" : "..."}
          </span>
        </div>
      </div>
    </main>
  );
}


