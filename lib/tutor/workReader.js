// Reads the student's working off the canvas as ordered, labelled steps.
//
// The expensive part is OCR, so results are cached per cluster content
// key: a step is only re-read when one of its strokes changes. All
// changed steps are batched into ONE labelled image → ONE OCR call.

import { clusterSteps, studentElements } from "../canvas/clustering";
import { buildOcrImage } from "../canvas/ocrImage";
import { post } from "./api";

export class WorkReader {
  constructor() {
    this.cache = new Map(); // cluster key → latex
    this.inflight = null;
    this.lastDebug = null;
  }

  reset() {
    this.cache.clear();
    this.lastDebug = null;
  }

  /**
   * @returns {Promise<{steps: Array<{label, latex, key, bounds, elementIds}>, ocrCalls: number}>}
   */
  read(api) {
    // Coalesce concurrent reads (auto-audit + Check pressed together).
    if (!this.inflight) this.inflight = this.#read(api).finally(() => (this.inflight = null));
    return this.inflight;
  }

  async #read(api) {
    const elements = studentElements(api.getSceneElements());
    const clusters = clusterSteps(elements, api.getAppState().zoom?.value);
    const dirty = clusters.filter((cluster) => !this.cache.has(cluster.key));
    let ocrCalls = 0;

    if (dirty.length) {
      const { image, crops } = await buildOcrImage(dirty.map((c) => c.elements), api.getFiles());
      ocrCalls = 1;
      const { parts } = await post("ocr", { image, partCount: dirty.length });
      dirty.forEach((cluster, i) => this.cache.set(cluster.key, parts?.[i]?.latex || ""));
      this.lastDebug = { image, crops, at: Date.now(), parts: dirty.length };
      // Keep the cache bounded to what's on the page now (+ some history
      // so undo doesn't trigger a re-read).
      if (this.cache.size > 200) {
        const live = new Set(clusters.map((c) => c.key));
        for (const key of this.cache.keys()) if (!live.has(key) && this.cache.size > 120) this.cache.delete(key);
      }
    }

    const steps = clusters
      .map((cluster) => ({
        latex: this.cache.get(cluster.key) || "",
        key: cluster.key,
        bounds: cluster.bounds,
        elementIds: cluster.elements.map((el) => el.id),
      }))
      .filter((step) => step.latex)
      .map((step, i) => ({ ...step, label: `Step ${i + 1}` }));

    return { steps, ocrCalls };
  }
}

/** Fingerprint of what the model would see — skip audits when unchanged. */
export const workFingerprint = (steps) => steps.map((s) => s.latex).join("\n");
