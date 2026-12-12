import assert from "node:assert/strict";
import { localProof } from "./local-proof.mjs";

const input = {
  url: process.env.MIDNIGHT_PROOF_SERVER_URL ?? "http://127.0.0.1:6300",
  taxHash: "aa".repeat(32),
  rfq: "bb".repeat(32),
  min: 80,
  score: 80,
  active: true,
};
assert.match(await localProof(input), /^[a-f0-9]{64}$/);
await assert.rejects(localProof({ ...input, score: 79 }), /Insufficient score/);
await assert.rejects(
  localProof({ ...input, active: false }),
  /Inactive registration/,
);
await assert.rejects(
  localProof(input, true),
  /Native Midnight verification failed: Error: Midnight rejected the proof transaction/,
);
console.log(
  "PASS valid proof, invalid witnesses and invalid cryptographic proof",
);
