import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { demo, check } from "./api";
import { hash } from "./crypto";
export async function prove(
  id: string,
  min: number,
  score: number,
  active: boolean,
  tax: string,
) {
  check(
    active === true && Number.isInteger(score) && score >= min && score <= 100,
    "Supplier does not meet eligibility requirements",
  );
  const url = process.env.MIDNIGHT_PROOF_SERVER_URL || "http://localhost:6300";
  const taxHash = createHmac("sha256", process.env.ENCRYPTION_SECRET!)
    .update(tax)
    .digest("hex");
  const rfq = hash(id);
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000), cache: "no-store" });
  } catch {
    check(demo, "Midnight proof server unavailable");
    return { verified: false, commitment: hash(taxHash + rfq) };
  }
  const commitment = await new Promise<string>((resolve, reject) => {
    const runner = process.env.MIDNIGHT_CONTRACT_ADDRESS
      ? "scripts/prove.mjs"
      : "scripts/prove-local.mjs";
    const child = spawn(process.execPath, [runner], {
      windowsHide: true,
      timeout: 180000,
    });
    let result = "";
    child.stderr.resume();
    child.stdout.on("data", (chunk) => (result += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      const match = result.match(/BIDORA:([a-f0-9]{64})/);
      if (code === 0 && match) resolve(match[1]);
      else
        reject(
          Error(
            "Midnight proof failed. Check the compiled contract and proof server, then check the verifier or deployment configuration.",
          ),
        );
    });
    child.stdin.on("error", reject);
    child.stdin.end(JSON.stringify({ url, taxHash, rfq, min, score, active }));
  });
  return { verified: true, commitment };
}
