// Tutor annotations drawn *into* the scene (so they pan/zoom with the
// work): a soft red highlight around the flagged step and an arrow
// pointing at it. Tagged with customData.tutorMark so clustering, OCR
// and stroke counting ignore them.

export async function drawMistakeMark(api, bounds, markId) {
  const { convertToExcalidrawElements } = await import("@excalidraw/excalidraw");
  const pad = 14;
  const arrowFrom = { x: bounds.maxX + 120, y: bounds.minY - 90 };
  const arrowTo = { x: bounds.maxX + pad - 2, y: bounds.minY - pad + 6 };
  const built = convertToExcalidrawElements([
    {
      type: "rectangle",
      x: bounds.minX - pad,
      y: bounds.minY - pad,
      width: bounds.maxX - bounds.minX + pad * 2,
      height: bounds.maxY - bounds.minY + pad * 2,
      strokeColor: "#ef4444",
      backgroundColor: "#fecaca",
      fillStyle: "hachure",
      strokeWidth: 2,
      roughness: 1,
      opacity: 45,
      roundness: { type: 3 },
    },
    {
      type: "arrow",
      x: arrowFrom.x,
      y: arrowFrom.y,
      points: [[0, 0], [arrowTo.x - arrowFrom.x, arrowTo.y - arrowFrom.y]],
      strokeColor: "#ef4444",
      strokeWidth: 2.5,
      roughness: 1,
      endArrowhead: "arrow",
    },
  ]).map((el) => ({ ...el, locked: true, customData: { tutorMark: markId } }));

  api.updateScene({ elements: [...api.getSceneElements(), ...built], captureUpdate: "NEVER" });
  return built;
}

export function removeMarks(api, markId) {
  if (!api) return;
  let changed = false;
  const next = api.getSceneElements().map((el) => {
    if (!el.customData?.tutorMark || (markId && el.customData.tutorMark !== markId)) return el;
    changed = true;
    return { ...el, isDeleted: true };
  });
  if (changed) api.updateScene({ elements: next, captureUpdate: "NEVER" });
}
