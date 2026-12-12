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
}: {
  verified: boolean;
  hash: string;
}) {
  return (
    <div className="actions">
      <span className={verified ? "pill" : "pill amber"}>
        <ShieldCheck size={15} />
        {verified ? "Midnight verified" : "Demo proof"}
      </span>
      <Hash value={hash} />
    </div>
  );
}
