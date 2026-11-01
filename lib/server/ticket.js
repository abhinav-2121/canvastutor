import crypto from "node:crypto";

// A "ticket" is the generated question's answer key (answer, hints,
// worked solution) sealed with AES-256-GCM. The client only ever holds
// the opaque token, so the answer can't be read from devtools, and the
// API stays stateless — no database needed.

function key() {
  const secret =
    process.env.TUTOR_SECRET ||
    // Dev fallback: stable per machine and still secret, because it is
    // derived from the API keys that only the server knows.
    `${process.env.GEMINI_API_KEY || ""}|${process.env.OPENAI_API_KEY || ""}|canvas-tutor`;
  return crypto.createHash("sha256").update(secret).digest();
}

export function sealTicket(data) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function openTicket(token) {
  try {
    const raw = Buffer.from(String(token || ""), "base64url");
    if (raw.length < 29) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    return JSON.parse(text);
  } catch {
    return null;
  }
}
