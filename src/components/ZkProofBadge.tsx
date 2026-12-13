import { Copy, Check, ShieldCheck } from "lucide-react";
import { useState } from "react";
export function Hash({ value }: { value: string }) {
  const [ok, set] = useState(false);
  return (
    <button
      type="button"
      className="plain hash"
      title={value}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        set(true);
        setTimeout(() => set(false), 1600);
      }}
    >
      {value.slice(0, 9)}…{value.slice(-6)}
      {ok ? <Check size={14} /> : <Copy size={14} />}
    </button>
  );
}
export default function ZkProofBadge({
  verified,
  hash,
  midnightTxHash,
  local,
}: {
  verified: boolean;
  hash: string;
  midnightTxHash?: string | null;
  local?: boolean;
}) {
  const label = midnightTxHash
    ? "Midnight Preprod verified"
    : local
      ? "Midnight local verified"
      : verified
        ? "Midnight verified"
        : "Demo proof";
  return (
    <div className="actions">
      <span className={verified ? "pill" : "pill amber"}>
        <ShieldCheck size={15} />
        {label}
      </span>
      <Hash value={hash} />
      {midnightTxHash && (
        <span className="actions">
          <span>Midnight transaction</span>
          <Hash value={midnightTxHash} />
          <a
            href="https://preprod.midnightexplorer.com/"
            target="_blank"
            rel="noreferrer"
          >
            Preprod explorer
          </a>
        </span>
      )}
    </div>
  );
}
