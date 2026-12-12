import { useState } from "react";
import { api, digest } from "@/lib/client";
import type { Bid } from "./Workspace";
import { Hash } from "./ZkProofBadge";
export default function TamperVerifier({
  bids,
  demo,
}: {
  bids: Bid[];
  demo: boolean;
}) {
  const [id, select] = useState(""),
    [file, setFile] = useState<File>(),
    [result, set] = useState<{ original: string; current: string }>(),
    [msg, say] = useState("");
  const b = bids.find((x) => x.id === id) || bids[0];
  if (!b) return <p>No quotations to verify yet.</p>;
  async function run(simulate: boolean) {
    set(undefined);
    say("Checking…");
    try {
      const r = await api("bids/tamper", { id: b.id, simulate });
      if (simulate) {
        say(
          "One byte changed. Verify the stored file to see the result. Repeat to restore.",
        );
        return;
      }
      set({
        ...r,
        current: file ? await digest(await file.arrayBuffer()) : r.current,
      });
      say("");
    } catch (e) {
      say((e as Error).message);
    }
  }
  return (
    <div className="stack">
      <h2>Document integrity</h2>
      <label>
        Quotation
        <select
          value={b.id}
          onChange={(e) => {
            select(e.target.value);
            set(undefined);
            say("");
          }}
        >
          {bids.map((x) => (
            <option key={x.id} value={x.id}>
              {x.supplierName} · {x.documentHash.slice(0, 10)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Optional PDF to check instead of the stored file
        <input
          type="file"
          accept="application/pdf"
          onChange={(e) => {
            setFile(e.target.files?.[0]);
            set(undefined);
          }}
        />
      </label>
      <div className="actions">
        <button onClick={() => run(false)}>
          {b.cardanoTxHash
            ? "Verify Integrity against Cardano"
            : "Verify local integrity"}
        </button>
        {demo && !b.cardanoTxHash && (
          <button
            disabled={!!file}
            className="secondary"
            onClick={() => run(true)}
          >
            Simulate File Tampering
          </button>
        )}
      </div>
      {msg && <p>{msg}</p>}
      {result && (
        <>
          <strong>
            {b.cardanoTxHash
              ? "Original On-Chain Cardano Hash"
              : "Original local commitment"}
          </strong>
          <Hash value={result.original} />
          <code>{result.original}</code>
          <strong>Recomputed Current Document Hash</strong>
          <code>{result.current}</code>
          <div
            className={
              result.original === result.current ? "notice" : "notice error"
            }
          >
            {result.original === result.current
              ? "VERIFIED AUTHENTIC"
              : "TAMPER DETECTED — HASH MISMATCH"}
          </div>
        </>
      )}
    </div>
  );
}
