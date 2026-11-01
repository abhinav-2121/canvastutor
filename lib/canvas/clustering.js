// Groups handwriting into "steps" — in practice, lines of working.
// Pure geometry, no AI. A step is the unit that gets OCR'd, cached,
// audited, and highlighted when the tutor flags a mistake.

import { boundsOf, elementRect, hash, median } from "./geometry";

const GAP_TUNING = 1;

export const isTutorMark = (el) => Boolean(el?.customData?.tutorMark);

/** Live, student-authored elements (excludes deleted + tutor annotations). */
export const studentElements = (elements) => (elements || []).filter((el) => !el.isDeleted && !isTutorMark(el));

const shapeSignature = (el) =>
  `${el.id}:${el.points?.length || 0}:${Math.round(el.width || 0)}x${Math.round(el.height || 0)}:${el.text || ""}`;

/**
 * Connection thresholds, anisotropic: strokes on the same line connect
 * across word-sized horizontal gaps, but lines of working stay separate
 * unless they nearly touch (so fraction numerator / bar / denominator
 * still join). Scaled to the student's own handwriting size.
 */
function thresholds(elements, zoom) {
  const z = Math.max(0.05, zoom || 1);
  const glyph = median(
    elements.filter((el) => el.type === "freedraw").map((el) => Math.abs(el.height || 0)).filter((h) => h > 4),
    median(elements.map((el) => Math.abs(el.height || 0)).filter(Boolean), 24),
  );
  return {
    h: Math.max(28 / z, glyph * 1.4) * GAP_TUNING,
    v: Math.max(6 / z, Math.min(glyph * 0.42, 40)),
  };
}

function connected(a, b, t) {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const dy = Math.max(0, a.minY - b.maxY, b.minY - a.maxY);
  return dx <= t.h && dy <= t.v;
}

/**
 * Cluster elements into steps in reading order (top to bottom). Each
 * step has a content `key` that changes whenever its strokes change —
 * the OCR cache key.
 */
export function clusterSteps(elements, zoom = 1) {
  if (!elements.length) return [];
  const t = thresholds(elements, zoom);
  const items = elements.map((el) => ({ el, rect: elementRect(el) }));
  const seen = new Array(items.length).fill(false);
  const groups = [];

  for (let i = 0; i < items.length; i++) {
    if (seen[i]) continue;
    seen[i] = true;
    const queue = [i];
    const group = [];
    while (queue.length) {
      const current = items[queue.pop()];
      group.push(current);
      for (let j = 0; j < items.length; j++) {
        if (!seen[j] && connected(current.rect, items[j].rect, t)) {
          seen[j] = true;
          queue.push(j);
        }
      }
    }
    groups.push(group);
  }

  return groups
    .map((group) => {
      const els = group.map((item) => item.el);
      const bounds = boundsOf(els);
      const size = bounds ? Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) : 0;
      return {
        elements: els,
        bounds,
        // Shape-based, position-free: dragging a step doesn't re-OCR it,
        // but adding/erasing/resizing strokes or editing text does.
        key: hash(els.map(shapeSignature).sort().join("|")),
        // Stray dots / accidental taps: tiny clusters of 1–2 elements.
        isNoise: els.length <= 2 && size < 8,
      };
    })
    .filter((step) => step.bounds && !step.isNoise)
    .sort((a, b) => a.bounds.minY - b.bounds.minY || a.bounds.minX - b.bounds.minX);
}
