import { useState, useEffect } from "react";
import type { BrowserWallet } from "@meshsdk/core";
import { inspectWallet } from "@/lib/cardano";
import { ExternalLink } from "lucide-react";
export default function PreprodSetup({
  wallet,
  close,
}: {
  wallet: BrowserWallet;
  close: () => void;
}) {
  const [addr, address] = useState(""),
    [ready, report] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [copied, copy] = useState(false);
  useEffect(() => {
    let live = true;
    wallet
      .getChangeAddress()
      .then((a) => {
        if (live && a.startsWith("addr_test1")) address(a);
      })
      .catch(() => {
        if (live) fail("Reconnect your wallet to read its address.");
      });
    return () => {
      live = false;
    };
  }, [wallet]);
  async function check() {
    wait(true);
    fail("");
    report("");
    try {
      const result = await inspectWallet(wallet);
      address(result.address);
      report(
        result.provider +
          " matched " +
          result.amount.toLocaleString("en", { maximumFractionDigits: 6 }) +
          " tADA in eligible Preprod inputs.",
      );
    } catch (e) {
      fail(
        e instanceof Error ? e.message : "Reconnect your wallet and try again.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <div className="grid gap-3">
      <strong>1. Select Preprod in your wallet settings</strong>
      <small>
        Preview and Preprod share a testnet ID. Check the network name before
        requesting funds.
      </small>
      {addr && (
        <>
          <code className="break-all rounded-lg bg-slate-50 p-3">{addr}</code>
          <button
            className="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(addr);
                copy(true);
              } catch {
                fail("Select and copy the address above.");
              }
            }}
          >
            {copied ? "Address copied" : "Copy testnet address"}
          </button>
        </>
      )}
      <a
        className="link"
        target="_blank"
        rel="noreferrer"
        href="https://docs.cardano.org/cardano-testnet/tools/faucet/"
      >
        2. Open the Cardano faucet <ExternalLink size={15} />
      </a>
      <small>
        Choose Pre-production and Receive test ada. Paste your address and
        request funds. Skip this if already funded.
      </small>
      <button disabled={busy} onClick={check}>
        {busy ? "Checking Preprod…" : "3. Check Preprod funds"}
      </button>
      <small>
        Checks public transaction references with the configured Preprod
        provider. No signature required.
      </small>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {ready && (
        <>
          <div className="notice" role="status">
            {ready}
          </div>
          <button
            onClick={() => {
              close();
              window.dispatchEvent(new Event("bidora-test-rfq"));
            }}
          >
            Prepare test RFQ
          </button>
        </>
      )}
    </div>
  );
}
