"use client";
import { createContext, useEffect, useState } from "react";
import PreprodSetup from "./PreprodSetup";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Wallet,
  LayoutGrid,
  BriefcaseBusiness,
  Store,
  ScanSearch,
  ExternalLink,
  ArrowRight,
  X,
} from "lucide-react";
import type { BrowserWallet } from "@meshsdk/core";
const wallets = [
  {
    name: "Lace",
    id: "lace",
    url: "https://chromewebstore.google.com/detail/lace/gafhhkghbfjjkeiendhlofajokpaflmk",
  },
  {
    name: "Eternl",
    id: "eternl",
    url: "https://chromewebstore.google.com/detail/eternl/kmhcihpebfmpgmihbkipmjlmmioameka",
  },
] as const;
type Choice = (typeof wallets)[number];
function detected(id: string) {
  const { cardano } = window as Window & {
    cardano?: Record<string, { enable?: unknown }>;
  };
  return typeof cardano?.[id]?.enable === "function";
}
function scan() {
  return wallets
    .filter((w) => detected(w.id))
    .map((w) => w.id)
    .join(",");
}
export const WalletContext = createContext<BrowserWallet | null>(null);
export default function WalletConnect({
  children,
}: {
  children: React.ReactNode;
}) {
  const path = usePathname(),
    [wallet, setWallet] = useState<BrowserWallet | null>(null),
    [modal, show] = useState(false),
    [msg, message] = useState("");
  const [available, setAvailable] = useState("");
  const [pending, setPending] = useState("");
  const [connected, setConnected] = useState("");
  const [sdk, setSdk] = useState<typeof BrowserWallet>();
  useEffect(() => {
    if (!modal || wallet) return;
    const update = () => setAvailable(scan());
    const timer = window.setInterval(update, 750);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [modal, wallet]);
  useEffect(() => {
    if (modal && available && !sdk)
      import("@meshsdk/core")
        .then((m) => setSdk(() => m.BrowserWallet))
        .catch(() =>
          message(
            "Wallet connector could not load. Refresh this page and try again.",
          ),
        );
  }, [modal, available, sdk]);
  async function connect({ name, id, url }: Choice) {
    if (!detected(id)) {
      window.open(url, "_blank", "noopener,noreferrer");
      message(
        "After installing " + name + ", unlock it and refresh this page.",
      );
      return;
    }
    setAvailable(scan());
    setPending(name);
    try {
      message("Approve the connection in " + name + ".");
      const connector = sdk ?? (await import("@meshsdk/core")).BrowserWallet;
      const w = await connector.enable(id);
      if ((await w.getNetworkId()) !== 0) {
        message("Switch " + name + " to Cardano Preprod, then connect again.");
        return;
      }
      setConnected(name);
      setWallet(w);
      show(false);
      message("");
    } catch (error) {
      message(
        /"code":-3|refused|reject/i.test(String(error))
          ? name + " connection declined. You can try again."
          : "Could not connect to " +
              name +
              ". Unlock the wallet and allow this site in its dApp settings.",
      );
    } finally {
      setPending("");
    }
  }
  return (
    <WalletContext.Provider value={wallet}>
      <header>
        <div className="wrap bar">
          <Link className="brand" href="/">
            <svg width="36" height="38" viewBox="0 0 36 38" fill="#275bf3">
              <path d="M2 8L18 0l16 8-16 8zM2 13l16 8 16-8v8l-16 8-16-8z" />
              <path d="M2 25l16 8 16-8v5l-16 8-16-8z" fill="#7099ff" />
            </svg>
            Bidora
          </Link>
          <nav>
            {(
              [
                ["/", "Overview", LayoutGrid],
                ["/buyer", "Buyer", BriefcaseBusiness],
                ["/supplier", "Supplier", Store],
                ["/audit", "Audit explorer", ScanSearch],
              ] as const
            ).map(([url, title, Icon]) => (
              <Link
                key={url}
                href={url}
                className={path === url ? "active" : ""}
              >
                <Icon size={17} />
                {title}
              </Link>
            ))}
          </nav>
          <button
            onClick={() => {
              setAvailable(scan());
              if (!pending) message("");
              show(true);
            }}
          >
            <Wallet size={17} />
            {wallet ? connected + " connected" : "Connect wallet"}
          </button>
        </div>
      </header>
      {modal && (
        <div className="overlay" onClick={() => show(false)}>
          <section
            className="panel dialog"
            role="dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="plain float-right"
              aria-label="Close"
              onClick={() => show(false)}
            >
              <X />
            </button>
            <h2>Cardano Preprod</h2>
            <p>
              {wallet
                ? connected + " is connected."
                : "Select Preprod in your wallet before connecting."}
            </p>
            {wallet && (
              <PreprodSetup wallet={wallet} close={() => show(false)} />
            )}{" "}
            <div className="grid gap-3 mt-3">
              {wallet ? (
                <button
                  className="secondary"
                  onClick={() => {
                    setWallet(null);
                    show(false);
                  }}
                >
                  Disconnect
                </button>
              ) : (
                wallets.map((choice) => {
                  const installed = available.split(",").includes(choice.id);
                  return (
                    <button
                      className="secondary !justify-between !py-3"
                      key={choice.id}
                      disabled={!!pending}
                      onClick={() => connect(choice)}
                    >
                      <span className="flex items-center gap-2">
                        <Wallet size={18} />
                        {choice.name}
                      </span>
                      <span className="link">
                        {pending === choice.name
                          ? "Connecting…"
                          : installed
                            ? "Connect"
                            : "Install"}
                        {installed ? (
                          <ArrowRight size={16} />
                        ) : (
                          <ExternalLink size={15} />
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            {msg && <p role="status">{msg}</p>}
            {!wallet && available !== "lace,eternl" && (
              <small className="mt-4">
                Already installed? Allow extension access to this site in your
                browser and refresh.
              </small>
            )}
          </section>
        </div>
      )}
      {children}
    </WalletContext.Provider>
  );
}
