import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { demo, check } from "./api";
import { hash } from "./crypto";

type Proof = { verified: boolean; commitment: string; midnightTxHash?: string };
let preprodCallInProgress = false;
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
  const onChain = Boolean(process.env.MIDNIGHT_CONTRACT_ADDRESS?.trim());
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
  try {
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
    if (onChain) preprodCallInProgress = false;
  }
}
