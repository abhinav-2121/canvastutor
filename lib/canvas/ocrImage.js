// Turns canvas clusters into one compact, high-contrast image for OCR.
// The model always sees pure black ink on white — no theme, no grid, no
// user colours — cropped tight to the ink and labelled "Part N".

const toDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

const canvasToBlob = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Canvas encode failed."))), "image/png"),
  );

function inkBounds(data, width, height) {
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return maxX < minX ? null : { minX, minY, maxX, maxY };
}

/** Force every stroke to black so light/custom colours survive thresholding. */
const ocrSafe = (elements) =>
  elements.map((el) =>
    !el.strokeColor || el.strokeColor === "transparent"
      ? el
      : { ...el, strokeColor: "#1e1e1e", backgroundColor: "transparent", opacity: 100 },
  );

/** Export one cluster → binarised canvas, cropped to ink, ≤ maxSize px. */
async function renderCluster(elements, files, maxSize) {
  const { exportToBlob } = await import("@excalidraw/excalidraw");
  const blob = await exportToBlob({
    elements: ocrSafe(elements),
    appState: {
      exportBackground: true,
      viewBackgroundColor: "#ffffff",
      exportWithDarkMode: false,
      theme: "light",
      gridModeEnabled: false,
    },
    files,
    mimeType: "image/png",
    exportPadding: 24,
  });
  const bitmap = await createImageBitmap(blob);
  const base = document.createElement("canvas");
  base.width = bitmap.width;
  base.height = bitmap.height;
  const bctx = base.getContext("2d", { willReadFrequently: true });
  bctx.fillStyle = "#fff";
  bctx.fillRect(0, 0, base.width, base.height);
  bctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  const ink = inkBounds(bctx.getImageData(0, 0, base.width, base.height).data, base.width, base.height);
  const pad = 12;
  const sx = ink ? Math.max(0, ink.minX - pad) : 0;
  const sy = ink ? Math.max(0, ink.minY - pad) : 0;
  const sw = ink ? Math.min(base.width, ink.maxX + pad) - sx : base.width;
  const sh = ink ? Math.min(base.height, ink.maxY + pad) - sy : base.height;
  const scale = Math.min(1, maxSize / Math.max(sw, sh));

  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(sw * scale));
  out.height = Math.max(1, Math.round(sh * scale));
  const ctx = out.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(base, sx, sy, sw, sh, 0, 0, out.width, out.height);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const px = img.data;
  for (let i = 0; i < px.length; i += 4) {
    const v = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114 < 185 ? 0 : 255;
    px[i] = px[i + 1] = px[i + 2] = v;
    px[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/**
 * Render clusters (arrays of elements) into a single labelled image.
 * Returns { image, crops } — crops are per-part data URLs for debugging.
 */
export async function buildOcrImage(clusters, files) {
  const canvases = [];
  for (const elements of clusters) canvases.push(await renderCluster(elements, files, 900));

  const margin = 16, label = 22, gap = 18;
  const width = Math.max(240, ...canvases.map((c) => c.width)) + margin * 2;
  const height = margin * 2 + canvases.reduce((sum, c, i) => sum + label + c.height + (i ? gap : 0), 0);
  const sheet = document.createElement("canvas");
  sheet.width = width;
  sheet.height = height;
  const ctx = sheet.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  let y = margin;
  canvases.forEach((c, i) => {
    if (i) {
      y += gap;
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(margin, y - gap / 2, width - margin * 2, 1);
    }
    ctx.fillStyle = "#475569";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.fillText(`Part ${i + 1}`, margin, y + 14);
    y += label;
    ctx.drawImage(c, margin, y);
    y += c.height;
  });

  const image = await toDataUrl(await canvasToBlob(sheet));
  const crops = process.env.NODE_ENV === "production" ? [] : await Promise.all(canvases.map(async (c) => toDataUrl(await canvasToBlob(c))));
  return { image, crops };
}
