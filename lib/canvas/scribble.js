// Scribble-to-erase: a dense zig-zag freedraw stroke deletes whatever it
// crosses. Pure geometry heuristics; tuned on real pen input.

import { elementRect, pointInRect, polyline, segmentHitsRect, segmentsIntersect } from "./geometry";

const SENSITIVITY = 0.75;

function length(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return total;
}

function turns(points) {
  let count = 0;
  for (let i = 2; i < points.length; i++) {
    const a = points[i - 2], b = points[i - 1], c = points[i];
    const v1x = b.x - a.x, v1y = b.y - a.y, v2x = c.x - b.x, v2y = c.y - b.y;
    if (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) < 1e-6) continue;
    if (Math.abs(Math.atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y)) > 0.55) count++;
  }
  return count;
}

function selfIntersections(points) {
  let count = 0;
  for (let i = 1; i < points.length; i++) {
    for (let j = i + 2; j < points.length; j++) {
      if (segmentsIntersect(points[i - 1], points[i], points[j - 1], points[j])) count++;
    }
  }
  return count;
}

export function isEraseScribble(el) {
  if (el?.type !== "freedraw") return false;
  const points = polyline(el);
  if (points.length < Math.max(6, Math.round(10 / SENSITIVITY))) return false;
  const r = elementRect(el);
  const w = Math.max(1, r.maxX - r.minX), h = Math.max(1, r.maxY - r.minY);
  const len = length(points);
  const shortSide = Math.max(1, Math.min(w, h));
  const shapeOk =
    len > Math.max(60, 120 / SENSITIVITY) &&
    turns(points) >= Math.max(2, Math.round(4 / SENSITIVITY)) &&
    len / (w + h) > Math.max(1.05, 1.6 / SENSITIVITY) &&
    Math.max(w, h) / shortSide >= Math.max(1.35, 1.85 / SENSITIVITY);
  if (!shapeOk) return false;
  // A near-closed loop that barely crosses itself is a circle, not a scribble.
  const start = points[0], end = points[points.length - 1];
  const nearClosed = Math.hypot(end.x - start.x, end.y - start.y) < shortSide * 0.45;
  return !(nearClosed && selfIntersections(points) <= 1);
}

export function scribbleTouches(scribble, target) {
  const sr = elementRect(scribble), tr = elementRect(target);
  const pad = Math.max(8, (target.strokeWidth || 1) * 2);
  if (sr.maxX < tr.minX - pad || sr.minX > tr.maxX + pad || sr.maxY < tr.minY - pad || sr.minY > tr.maxY + pad) return false;
  const points = polyline(scribble);
  return points.some((p, i) => pointInRect(p, tr, pad) || (i > 0 && segmentHitsRect(points[i - 1], p, tr, pad)));
}
