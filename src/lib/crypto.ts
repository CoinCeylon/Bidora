import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  privateDecrypt,
  randomBytes,
} from "node:crypto";
import { readFileSync } from "node:fs";
const pem = () =>
  readFileSync(process.env.BIDORA_PRIVATE_KEY_PATH || "bidora.pem");
export const publicKey = () =>
  createPublicKey(pem())
    .export({ format: "der", type: "spki" })
    .toString("base64");
export const hash = (v: Buffer | string) =>
  createHash("sha256").update(v).digest("hex");
type Box = { encryptedPayload: string; wrappedKey: string; iv: string };
const key = (b: Box) =>
  privateDecrypt(
    { key: pem(), oaepHash: "sha256" },
    Buffer.from(b.wrappedKey, "base64"),
  );
export function open(b: Box) {
  const raw = Buffer.from(b.encryptedPayload, "base64");
  const d = createDecipheriv(
    "aes-256-gcm",
    key(b),
    Buffer.from(b.iv, "base64"),
  );
  d.setAuthTag(raw.subarray(-16));
  const data = JSON.parse(
    Buffer.concat([d.update(raw.subarray(0, -16)), d.final()]).toString(),
  );
  const pdf = Buffer.from(data.pdf, "base64");
  if (
    !Number.isSafeInteger(data.amount) ||
    data.amount <= 0 ||
    pdf.subarray(0, 5).toString() !== "%PDF-" ||
    pdf.length > 3000000
  )
    throw Error("Invalid quotation");
  return { pdf, amount: data.amount as number };
}
export function alter(b: Box) {
  const { pdf, amount } = open(b);
  pdf[pdf.length - 1] ^= 1;
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key(b), iv);
  return {
    iv: iv.toString("base64"),
    encryptedPayload: Buffer.concat([
      c.update(JSON.stringify({ amount, pdf: pdf.toString("base64") })),
      c.final(),
      c.getAuthTag(),
    ]).toString("base64"),
  };
}
