import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { demo, check } from "./api";
import { hash } from "./crypto";
import { db } from "./prisma";

type Proof = { verified: boolean; commitment: string; midnightTxHash?: string };
let preprodCallInProgress = false;

async function restoreCheckpoint(path: string, key: Buffer) {
  const saved = await db.hostedWalletCheckpoint.findUnique({ where: { id: "preprod" } });
  if (!saved) return;
  const encrypted = Buffer.from(saved.encrypted);
  const cipher = createDecipheriv("aes-256-gcm", key, encrypted.subarray(0, 12));
  cipher.setAuthTag(encrypted.subarray(12, 28));
  const snapshot = Buffer.concat([cipher.update(encrypted.subarray(28)), cipher.final()]);
  await writeFile(path, snapshot, { mode: 0o600 });
}

async function persistCheckpoint(path: string, key: Buffer) {
  try {
    const snapshot = await readFile(path);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const ciphertext = Buffer.concat([cipher.update(snapshot), cipher.final()]);
    const encrypted = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
    await db.hostedWalletCheckpoint.upsert({
      where: { id: "preprod" },
      create: { id: "preprod", encrypted },
      update: { encrypted },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("Could not persist hosted Midnight checkpoint.");
    }
  }
}
export async function prove(
  id: string,
  min: number,
  score: number,
  active: boolean,
  tax: string,
): Promise<Proof> {
  check(
    active === true && Number.isInteger(score) && score >= min && score <= 100,
    "Supplier does not meet eligibility requirements",
  );
  const url = process.env.MIDNIGHT_PROOF_SERVER_URL || "http://localhost:6300";
  const taxHash = createHmac("sha256", process.env.ENCRYPTION_SECRET!)
    .update(tax)
    .digest("hex");
  const rfq = hash(id);
  if (process.env.BIDORA_HOSTED === "true" && process.env.BIDORA_INVITE_ONLY === "false") {
    check(demo, "Public eligibility requires demo mode");
    return { verified: false, commitment: hash(taxHash + rfq) };
  }
  const onChain = Boolean(process.env.MIDNIGHT_CONTRACT_ADDRESS?.trim());
  if (onChain && process.env.BIDORA_HOSTED === "true") {
    check(
      process.env.MIDNIGHT_OPERATOR_SEED && process.env.MIDNIGHT_PREPROD_PROJECT_ID,
      "The hosted Midnight Preprod operator wallet is not configured yet.",
    );
  }
  const checkpoint = process.env.BIDORA_HOSTED === "true"
    ? process.env.MIDNIGHT_OPERATOR_CHECKPOINT
    : undefined;
  const checkpointKey = checkpoint
    ? createHmac("sha256", process.env.ENCRYPTION_SECRET!).update("midnight-wallet-checkpoint").digest()
    : undefined;
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000), cache: "no-store" });
  } catch {
    check(demo && !onChain, "Midnight proof server unavailable");
    return { verified: false, commitment: hash(taxHash + rfq) };
  }
  if (onChain) {
    check(
      !preprodCallInProgress,
      "A Midnight verification is in progress. Wait for it to finish before trying again.",
    );
    preprodCallInProgress = true;
  }
  let canPersistCheckpoint = false;
  try {
    if (checkpoint && checkpointKey) {
      await restoreCheckpoint(checkpoint, checkpointKey);
      canPersistCheckpoint = true;
    }
    return await new Promise<Proof>((resolve, reject) => {
      const runner = onChain
        ? "tools/midnight-preprod/prove.mjs"
        : "scripts/prove-local.mjs";
      const child = spawn(process.execPath, [runner], {
        windowsHide: true,
        timeout: onChain ? 360000 : 180000,
      });
      let result = "";
      child.stderr.resume();
      child.stdout.on("data", (chunk) => (result += chunk));
      child.on("error", reject);
      child.on("close", (code) => {
        const match = result.match(
          /^BIDORA:([a-f0-9]{64})(?: ([a-f0-9]{64}))?$/m,
        );
        if (code === 0 && match && (!onChain || match[2])) {
          resolve({
            verified: true,
            commitment: match[1],
            midnightTxHash: match[2],
          });
          return;
        }
        const submitted = result.match(/^BIDORA_SUBMITTED:([a-f0-9]{64,68})$/m);
        const detail = result.match(/^BIDORA_ERROR:([^\r\n]{1,140})$/m);
        reject(
          Error(
            submitted
              ? `Check Midnight transaction ${submitted[1]} before retrying. No receipt was issued.`
              : (detail?.[1] ??
                  "Midnight proof failed. Check the proof server, verifier and deployment configuration."),
          ),
        );
      });
      child.stdin.on("error", reject);
      child.stdin.end(
        JSON.stringify({ url, taxHash, rfq, min, score, active }),
      );
    });
  } finally {
    if (canPersistCheckpoint && checkpoint && checkpointKey) {
      await persistCheckpoint(checkpoint, checkpointKey);
    }
    if (onChain) preprodCallInProgress = false;
  }
}
