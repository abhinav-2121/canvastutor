// Scene-space geometry helpers. All rects are { minX, minY, maxX, maxY }.

export function elementRect(el) {
  const x2 = el.x + (el.width || 0);
  const y2 = el.y + (el.height || 0);
  return { minX: Math.min(el.x, x2), minY: Math.min(el.y, y2), maxX: Math.max(el.x, x2), maxY: Math.max(el.y, y2) };
}

export function boundsOf(elements) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const el of elements) {
    const r = elementRect(el);
    minX = Math.min(minX, r.minX);
    minY = Math.min(minY, r.minY);
    maxX = Math.max(maxX, r.maxX);
    maxY = Math.max(maxY, r.maxY);
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

export function rectDistance(a, b) {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const dy = Math.max(0, a.minY - b.maxY, b.minY - a.maxY);
  return Math.hypot(dx, dy);
}

export const rectsTouch = (a, b, pad = 0) =>
  !(a.maxX < b.minX - pad || a.minX > b.maxX + pad || a.maxY < b.minY - pad || a.minY > b.maxY + pad);

export const pointInRect = (p, r, pad = 0) =>
  p.x >= r.minX - pad && p.x <= r.maxX + pad && p.y >= r.minY - pad && p.y <= r.maxY + pad;

function orientation(a, b, c) {
  const v = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
  return Math.abs(v) < 1e-6 ? 0 : v > 0 ? 1 : 2;
}
const onSegment = (a, b, c) =>
  b.x <= Math.max(a.x, c.x) + 1e-6 && b.x + 1e-6 >= Math.min(a.x, c.x) &&
  b.y <= Math.max(a.y, c.y) + 1e-6 && b.y + 1e-6 >= Math.min(a.y, c.y);

export function segmentsIntersect(p1, q1, p2, q2) {
  const o1 = orientation(p1, q1, p2), o2 = orientation(p1, q1, q2);
  const o3 = orientation(p2, q2, p1), o4 = orientation(p2, q2, q1);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && onSegment(p1, p2, q1)) || (o2 === 0 && onSegment(p1, q2, q1)) ||
         (o3 === 0 && onSegment(p2, p1, q2)) || (o4 === 0 && onSegment(p2, q1, q2));
}

export function segmentHitsRect(a, b, r, pad) {
  const e = { minX: r.minX - pad, minY: r.minY - pad, maxX: r.maxX + pad, maxY: r.maxY + pad };
  if (pointInRect(a, e) || pointInRect(b, e)) return true;
  const c = [
    { x: e.minX, y: e.minY }, { x: e.maxX, y: e.minY },
    { x: e.maxX, y: e.maxY }, { x: e.minX, y: e.maxY },
  ];
  return [0, 1, 2, 3].some((i) => segmentsIntersect(a, b, c[i], c[(i + 1) % 4]));
}

export function polyline(el) {
  if (!Array.isArray(el?.points)) return [];
  return el.points.map(([px = 0, py = 0]) => ({ x: el.x + px, y: el.y + py }));
}

export const median = (values, fallback = 0) => {
  if (!values.length) return fallback;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** Cheap string hash (djb2) for cache keys. */
export function hash(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
