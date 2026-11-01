import { runTask } from "@/lib/ai";
import { route, fail } from "@/lib/server/http";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

// Handwriting → LaTeX. The client batches every *changed* cluster into one
// labelled image, so a whole page costs a single cheap vision call.
export const POST = route("ocr", { limit: 40 }, async (body) => {
  const image = typeof body?.image === "string" ? body.image : "";
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(image)) return fail("Expected a PNG/JPEG data URL.");
  if (image.length * 0.75 > MAX_IMAGE_BYTES) return fail("Image too large.", 413);
  const partCount = Math.min(24, Math.max(1, Number(body?.partCount) || 1));

  const result = await runTask("ocr", {
    user: `The image contains ${partCount} labelled part${partCount === 1 ? "" : "s"} (Part 1 … Part ${partCount}).`,
    images: [image],
  });

  const returned = Array.isArray(result?.parts) ? result.parts : [];
  const byId = new Map(returned.map((part, index) => [String(part?.id || `Part ${index + 1}`).trim(), part]));
  const parts = Array.from({ length: partCount }, (_, index) => {
    const id = `Part ${index + 1}`;
    const part = byId.get(id) || returned[index];
    return { id, latex: typeof part?.latex === "string" ? part.latex.trim().slice(0, 2000) : "" };
  });
  return Response.json({ parts });
});
