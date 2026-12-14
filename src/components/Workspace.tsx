"use client";
import { useState, useEffect, useContext, FormEvent, MouseEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  LockKeyhole,
  FileText,
  ShieldCheck,
  Layers3,
  Plus,
  Play,
  Monitor,
  Armchair,
  Cloud,
  Sun,
  Printer,
  Clock3,
  X,
  Search,
  CheckCircle2,
} from "lucide-react";
import { WalletContext } from "./WalletConnect";
import TamperVerifier from "./TamperVerifier";
import ZkProofBadge, { Hash } from "./ZkProofBadge";
import { api, digest, seal } from "@/lib/client";
import { commitHashToCardano, explorer, Metadata } from "@/lib/cardano";
type RFQ = {
  id: string;
  title: string;
  description: string;
  deadline: string;
  budgetRange: string;
  minComplianceScore: number;
  status: string;
  awardedBidId: string;
  cardanoCreateTxHash: string;
  _count: { bids: number };
};
export type Bid = {
  id: string;
  supplierName: string;
  documentHash: string;
  midnightProofHash: string;
  midnightTxHash?: string | null;
  cardanoTxHash: string;
  zkVerified: boolean;
  quotedAmountLKR: number | string;
  pdf: string;
  valid: boolean;
};
type Data = {
  rfqs: RFQ[];
  key: string;
  demo: boolean;
  events: (Metadata & { txHash: string; createdAt: string; id: string })[];
};
const closed = (r: RFQ) => Date.parse(r.deadline) <= Date.now();
const date = (s: string) =>
  new Date(s).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
function Status({ r }: { r: RFQ }) {
  return (
    <span
      className={"pill " + (r.awardedBidId ? "blue" : closed(r) ? "amber" : "")}
    >
      <i />
      {r.awardedBidId ? "Awarded" : closed(r) ? "Closed" : "Open"}
    </span>
  );
}
function Tx({ tx }: { tx: string }) {
  return tx ? (
    <a className="link" href={explorer(tx)} target="_blank" rel="noreferrer">
      Preprod <ArrowUpRight size={15} />
    </a>
  ) : (
    <small>Local demo</small>
  );
}
export default function Workspace({ role }: { role: string }) {
  const home = role === "overview",
    buyer = role === "buyer",
    supplier = role === "supplier",
    audit = role === "audit";
  const wallet = useContext(WalletContext);
  const router = useRouter();
  const [data, set] = useState<Data>(),
    [id, select] = useState(""),
    [bids, list] = useState<Bid[]>([]),
    [modal, show] = useState(""),
    [msg, say] = useState(""),
    [busy, wait] = useState(false),
    [search, filter] = useState(""),
    [proof, save] = useState<{
      id: string;
      commitment: string;
      verified: boolean;
      verification: "demo" | "local" | "on-chain";
      midnightTxHash?: string | null;
    }>(),
    [tick, refresh] = useState(0);
  const rows = data?.rfqs || [],
    r = rows.find((x) => x.id === id) || rows[0];
  const due = r && closed(r);
  useEffect(() => {
    select(new URLSearchParams(location.search).get("id") || "");
    const timer = setInterval(() => refresh((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    api("rfqs")
      .then(set)
      .catch((e) => say(e.message));
  }, [tick]);
  useEffect(() => {
    let live = true;
    if (r && !home && !supplier)
      api("bids?rfqId=" + encodeURIComponent(r.id))
        .then((x) => {
          if (live) list(x);
        })
        .catch((e) => say(e.message));
    return () => {
      live = false;
    };
  }, [r?.id, tick, due, home, supplier]);
  function choose(v: string) {
    select(v);
    list([]);
    save(undefined);
    say("");
  }
  function openBuyerRfq(event: MouseEvent<HTMLAnchorElement>, rfqId: string) {
    if (!buyer || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (r?.id !== rfqId) choose(rfqId);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function job(fn: () => Promise<string>) {
    wait(true);
    say("");
    try {
      say(await fn());
      show("");
      refresh((n) => n + 1);
    } catch (e) {
      say("Error · " + (e as Error).message);
    } finally {
      wait(false);
    }
  }
  const [test, setTest] = useState(false);
  useEffect(() => {
    const launch = () => {
      say("");
      setTest(true);
      show("create");
    };
    window.addEventListener("bidora-test-rfq", launch);
    return () => window.removeEventListener("bidora-test-rfq", launch);
  }, []);
  useEffect(() => {
    if (!modal) setTest(false);
  }, [modal]);
  async function anchor(m: Metadata) {
    if (!wallet) {
      if (
        test ||
        !data?.demo ||
        (m.event !== "RFQ_CREATED" && r?.cardanoCreateTxHash)
      )
        throw Error("Connect a Preprod wallet first.");
      return null;
    }
    say("Checking Preprod funds. Review the fee and approve in your wallet.");
    const tx = await commitHashToCardano(wallet, m);
    say("Waiting for Cardano confirmation · " + tx);
    for (let i = 0; i < 60; i++) {
      await new Promise((ok) => setTimeout(ok, 5000));
      try {
        if ((await api("preprod", { tx })).confirmed) return tx;
      } catch {
        /* transient indexer error */
      }
    }
    throw Error(
      "Confirmation pending. Check the explorer before retrying · " + tx,
    );
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form),
      field = (n: string) => String(f.get(n) || "").trim();
    job(async () => {
      if (modal === "create") {
        const body = {
          id: "RFQ-" + crypto.randomUUID().slice(0, 8),
          title: field("title"),
          description: field("description"),
          budgetRange: field("budget"),
          deadline: new Date(field("deadline")).toISOString(),
          minComplianceScore: Number(field("min")),
        };
        const tx = await anchor({
          event: "RFQ_CREATED",
          rfqId: body.id,
          docHash: await digest(JSON.stringify(body)),
          midnightProof: "",
        });
        await api("rfqs", { ...body, tx });
        choose(body.id);
        if (home || test) router.push("/buyer?id=" + body.id);
        return "RFQ published.";
      }
      if (!proof) {
        const receipt = await api("zk-verify", {
          rfqId: r.id,
          tax: field("tax"),
          score: Number(field("score")),
          active: f.has("active"),
        });
        save(receipt);
        if (receipt.verification === "local")
          return "Eligibility proof generated and verified by Midnight’s local verifier.";
        if (receipt.verification === "on-chain")
          return "Eligibility transaction confirmed on Midnight Preprod.";
        return "Eligibility check complete. Demo proof.";
      }
      const box = await seal(
        f.get("file") as File,
        Number(field("amount")),
        data!.key,
      );
      if (
        data?.events.some(
          (x) =>
            x.rfqId === r.id &&
            x.event === "BID_SEALED" &&
            x.docHash === box.documentHash,
        )
      )
        throw Error("This PDF is already sealed. Use the existing bid above.");
      const tx = await anchor({
        event: "BID_SEALED",
        rfqId: r.id,
        docHash: box.documentHash,
        midnightProof: proof.commitment,
      });
      await api("bids", {
        ...box,
        rfqId: r.id,
        supplierName: field("name"),
        wallet: await wallet?.getChangeAddress(),
        proofId: proof.id,
        tx,
      });
      form.reset();
      save(undefined);
      return "Quotation sealed · " + box.documentHash;
    });
  }
  const notice = msg && (
    <div
      role="status"
      className={"notice " + (msg.startsWith("Error") ? "error" : "")}
    >
      {msg}
    </div>
  );
  if (!data)
    return <main className="wrap">{notice || "Loading workspace…"}</main>;
  const open = rows.filter((x) => !closed(x)),
    sealed = open.reduce((s, x) => s + x._count.bids, 0);
  const stats = [
    ["Open RFQs", open.length, FileText],
    ["Sealed bids", sealed, LockKeyhole],
    ["Total bids", rows.reduce((s, x) => s + x._count.bids, 0), Layers3],
    ["Audit events", data.events.length, ShieldCheck],
  ] as const;
  const table = (
    <section className="panel tablePanel">
      <div className="heading">
        <h2>{home ? "Recent RFQs" : "All RFQs"}</h2>
        {home ? (
          <Link className="link" href="/buyer">
            View all <ArrowRight size={16} />
          </Link>
        ) : (
          <label className="search">
            <Search size={16} />
            <input
              value={search}
              placeholder="Search RFQs"
              onChange={(e) => filter(e.target.value)}
            />
          </label>
        )}
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Request for quotation",
                "Budget range",
                "Deadline",
                "Bids",
                "Status",
                "",
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows
              .filter((x) =>
                x.title.toLowerCase().includes(search.toLowerCase()),
              )
              .slice(0, home ? 5 : undefined)
              .map((x) => {
                const Icon =
                  (
                    {
                      "RFQ-2026-005": Monitor,
                      "RFQ-2026-004": Armchair,
                      "RFQ-2026-003": Cloud,
                      "RFQ-2026-002": Sun,
                      "RFQ-2026-001": Printer,
                    } as Record<string, typeof Monitor>
                  )[x.id] || FileText;
                return (
                  <tr key={x.id}>
                    <td>
                      <Link
                        className="rowlink"
                        onClick={(event) => openBuyerRfq(event, x.id)}
                        href={"/buyer?id=" + encodeURIComponent(x.id)}
                      >
                        <span className="tile">
                          <Icon size={20} />
                        </span>
                        <span>
                          {x.title}
                          <small>{x.id}</small>
                        </span>
                      </Link>
                    </td>
                    <td>{x.budgetRange}</td>
                    <td>{date(x.deadline)}</td>
                    <td>{x._count.bids}</td>
                    <td>
                      <Status r={x} />
                    </td>
                    <td>
                      <Link
                        className="rfq-arrow"
                        aria-label={"Open RFQ: " + x.title}
                        href={"/buyer?id=" + encodeURIComponent(x.id)}
                        onClick={(event) => openBuyerRfq(event, x.id)}
                      >
                        <ChevronRight size={17} aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      {!rows.some((x) =>
        x.title.toLowerCase().includes(search.toLowerCase()),
      ) && <p className="p-6">No matching RFQs.</p>}
    </section>
  );
  return (
    <main className="wrap">
      {home ? (
        <>
          <section className="hero">
            <div className="eyebrow">
              <span /> Procurement workspace
            </div>
            <h1>
              Private bids.
              <br />
              <em>Verifiable procurement.</em>
            </h1>
            <p>
              Manage RFQs, seal quotations, and verify every decision
              <br className="desktop" /> with Cardano and Midnight.
            </p>
            <div className="actions">
              <button onClick={() => show("create")}>
                <Plus size={18} />
                Create RFQ
              </button>
              <button className="secondary" onClick={() => show("demo")}>
                <Play size={16} />
                Quick demo
              </button>
            </div>
          </section>
          <div className="stats">
            {stats.map(([name, value, Icon], i) => (
              <section className="panel stat" key={name}>
                <span className={"tile t" + i}>
                  <Icon size={22} />
                </span>
                <div>
                  <small>{name}</small>
                  <strong>{value}</strong>
                </div>
              </section>
            ))}
          </div>
          {table}
        </>
      ) : (
        <>
          <div className="heading">
            <div>
              <div className="eyebrow">
                <span />
                {data.demo ? "Demo workspace" : "Cardano Preprod"}
              </div>
              <h1>
                {buyer
                  ? "Buyer dashboard"
                  : supplier
                    ? "Supplier portal"
                    : "Audit explorer"}
              </h1>
            </div>
            {buyer && (
              <button onClick={() => show("create")}>
                <Plus size={18} />
                Create RFQ
              </button>
            )}
          </div>
          {!modal && notice}
          {r ? (
            <div className="columns">
              <section className="panel stack details">
                <label>
                  Request for quotation
                  <select value={r.id} onChange={(e) => choose(e.target.value)}>
                    {rows.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.title}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="heading">
                  <small>{r.id}</small>
                  <Status r={r} />
                </div>
                <h2>{r.title}</h2>
                <p>{r.description}</p>
                <dl>
                  <dt>Budget range</dt>
                  <dd>{r.budgetRange}</dd>
                  <dt>Deadline</dt>
                  <dd>{new Date(r.deadline).toLocaleString("en-GB")}</dd>
                  <dt>Minimum score</dt>
                  <dd>{r.minComplianceScore} / 100</dd>
                  <dt>Quotations</dt>
                  <dd>{r._count.bids}</dd>
                </dl>
                <Tx tx={r.cardanoCreateTxHash} />
                {buyer &&
                  !due &&
                  data.demo &&
                  !r.cardanoCreateTxHash &&
                  !bids.some((b) => b.cardanoTxHash) && (
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() =>
                        job(async () => {
                          await api("rfqs", { forward: true, id: r.id });
                          return "Deadline reached. Quotations are now open.";
                        })
                      }
                    >
                      <Clock3 size={16} />
                      Fast-Forward Deadline (Demo)
                    </button>
                  )}
                <Link
                  className="link"
                  href={"/" + (buyer ? "supplier" : "buyer") + "?id=" + r.id}
                >
                  {buyer ? "Open supplier view" : "Open buyer view"}{" "}
                  <ArrowRight size={16} />
                </Link>
              </section>
              <section className="panel stack" key={r.id}>
                {buyer ? (
                  <>
                    <h2>{due ? "Compare quotations" : "Sealed quotations"}</h2>
                    {!due && (
                      <p>
                        Prices and documents stay sealed until the deadline.
                      </p>
                    )}
                    {!bids.length && <p>No bids yet.</p>}
                    {bids.map((b) => (
                      <div className="bid stack" key={b.id}>
                        <div className="heading">
                          <strong>{b.supplierName}</strong>
                          {typeof b.quotedAmountLKR === "number" ? (
                            <strong>
                              LKR {b.quotedAmountLKR.toLocaleString("en-US")}
                            </strong>
                          ) : (
                            <span className="pill blue">
                              <LockKeyhole size={14} />
                              Sealed
                            </span>
                          )}
                        </div>
                        <ZkProofBadge
                          hash={b.midnightProofHash}
                          verified={b.zkVerified}
                          midnightTxHash={b.midnightTxHash}
                          local={b.zkVerified && !b.midnightTxHash}
                        />
                        <div className="actions">
                          <Tx tx={b.cardanoTxHash} />
                          {b.pdf && (
                            <a
                              className="link"
                              download="quotation.pdf"
                              href={"data:application/pdf;base64," + b.pdf}
                            >
                              Download PDF
                            </a>
                          )}
                          {b.valid === false ? (
                            <strong className="text-red-700">
                              Hash mismatch
                            </strong>
                          ) : r.awardedBidId === b.id ? (
                            <span className="pill">
                              <CheckCircle2 size={15} />
                              Awarded
                            </span>
                          ) : (
                            b.pdf &&
                            !r.awardedBidId && (
                              <button
                                disabled={busy}
                                onClick={() =>
                                  job(async () => {
                                    const tx = await anchor({
                                      event: "TENDER_AWARDED",
                                      rfqId: r.id,
                                      docHash: b.documentHash,
                                      midnightProof: b.midnightProofHash,
                                    });
                                    await api("award", { id: b.id, tx });
                                    return "Award recorded.";
                                  })
                                }
                              >
                                Award bid
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </>
                ) : audit ? (
                  <TamperVerifier bids={bids} demo={data.demo} />
                ) : due ? (
                  <p>
                    This RFQ has closed. Select an open request to submit a
                    quote.
                  </p>
                ) : (
                  <>
                    {r.cardanoCreateTxHash && !wallet && (
                      <div className="notice">
                        Use Connect wallet at the top of this tab before signing
                        on Preprod.
                      </div>
                    )}
                    {r.cardanoCreateTxHash &&
                      data.events
                        .filter(
                          (x) =>
                            x.rfqId === r.id &&
                            x.event === "BID_SEALED" &&
                            !x.txHash,
                        )
                        .map((x) => (
                          <section
                            className="stack rounded-xl border border-blue-200 bg-blue-50 p-4"
                            key={x.id}
                          >
                            <h2>Step 4 · Sign existing bid</h2>
                            <p>
                              This quotation is sealed locally. Sign its hash on
                              Preprod without uploading it again. Only continue
                              if this is your document.
                            </p>
                            <Hash value={x.docHash} />
                            <button
                              disabled={busy || !wallet}
                              onClick={() =>
                                job(async () => {
                                  if (!wallet)
                                    throw Error("Connect your wallet first.");
                                  const address =
                                    await wallet.getChangeAddress();
                                  const tx = await anchor({
                                    event: "BID_SEALED",
                                    rfqId: r.id,
                                    docHash: x.docHash,
                                    midnightProof: x.midnightProof,
                                  });
                                  await api("bids", {
                                    attach: x.id,
                                    tx,
                                    wallet: address,
                                  });
                                  return (
                                    "Existing bid confirmed on Preprod · " + tx
                                  );
                                })
                              }
                            >
                              Sign existing bid in wallet
                            </button>
                          </section>
                        ))}
                    <form
                      key={proof ? "quotation" : "eligibility"}
                      className="stack"
                      onSubmit={submit}
                      autoComplete="off"
                    >
                      <h2>
                        {proof
                          ? "Submit encrypted quotation"
                          : "Verify supplier eligibility"}
                      </h2>
                      {proof ? (
                        <>
                          <ZkProofBadge
                            hash={proof.commitment}
                            verified={proof.verified}
                            midnightTxHash={proof.midnightTxHash}
                            local={proof.verification === "local"}
                          />
                          <label>
                            Company name
                            <input
                              name="name"
                              required
                              maxLength={150}
                              placeholder="Company shown on the PDF"
                            />
                          </label>
                          <label>
                            Amount (LKR)
                            <input
                              type="number"
                              min="1"
                              name="amount"
                              required
                            />
                          </label>
                          <label>
                            Quotation PDF · up to 3 MB
                            <input
                              type="file"
                              name="file"
                              accept="application/pdf"
                              required
                            />
                          </label>
                          <button
                            disabled={
                              busy || Boolean(r.cardanoCreateTxHash && !wallet)
                            }
                          >
                            <LockKeyhole size={16} />
                            {r.cardanoCreateTxHash
                              ? "Seal and sign in wallet"
                              : "Seal and submit bid"}
                          </button>
                        </>
                      ) : (
                        <>
                          <p>
                            Use test credentials only. The server checks your
                            inputs before requesting a Midnight proof.
                          </p>
                          <label>
                            Tax ID
                            <input type="password" name="tax" required />
                          </label>
                          <label>
                            Compliance score
                            <input
                              type="number"
                              name="score"
                              required
                              min="0"
                              max="100"
                            />
                          </label>
                          <label className="actions">
                            <input type="checkbox" name="active" required />
                            Active business registration
                          </label>
                          <button disabled={busy}>
                            <ShieldCheck size={17} />
                            Generate Midnight proof
                          </button>
                        </>
                      )}
                    </form>
                  </>
                )}
              </section>
            </div>
          ) : (
            <p>Create an RFQ to begin.</p>
          )}
          {buyer && table}
          {audit && (
            <section className="panel stack">
              <h2>Audit history</h2>
              {data.events
                .filter((e) => e.rfqId === r?.id)
                .map((e) => (
                  <div className="heading bid" key={e.id}>
                    <strong>{e.event.replaceAll("_", " ")}</strong>
                    <small>{new Date(e.createdAt).toLocaleString()}</small>
                    <Hash value={e.docHash} />
                    <Tx tx={e.txHash} />
                  </div>
                ))}
            </section>
          )}
        </>
      )}
      {home && !modal && notice}
      <footer>
        Bidora · UniHack 2026{" "}
        <span>
          {data.demo
            ? "Demo mode · Local records unless linked to Preprod"
            : "Cardano Preprod"}
        </span>
      </footer>
      {modal && (
        <div className="overlay">
          <section className="panel stack dialog" role="dialog">
            <div className="heading">
              <h2>{modal === "create" ? "Create RFQ" : "Quick demo"}</h2>
              <button
                className="plain"
                aria-label="Close"
                disabled={busy}
                onClick={() => show("")}
              >
                <X />
              </button>
            </div>
            {notice}
            {modal === "create" ? (
              <form className="stack" onSubmit={submit}>
                <label>
                  RFQ title
                  <input
                    name="title"
                    defaultValue={test ? "Preprod verification · Test RFQ" : ""}
                    required
                    maxLength={150}
                  />
                </label>
                <label>
                  Requirements
                  <textarea
                    name="description"
                    defaultValue={
                      test
                        ? "Test procurement request for checking the Cardano audit trail. No purchase required."
                        : ""
                    }
                    required
                    maxLength={3000}
                  />
                </label>
                <label>
                  Budget range
                  <input
                    name="budget"
                    defaultValue={test ? "Test only" : ""}
                    placeholder="LKR 2M – 4M"
                    required
                  />
                </label>
                <label>
                  Deadline
                  <input
                    type="datetime-local"
                    name="deadline"
                    defaultValue={
                      test
                        ? new Date(
                            Date.now() +
                              86400000 -
                              new Date().getTimezoneOffset() * 60000,
                          )
                            .toISOString()
                            .slice(0, 16)
                        : ""
                    }
                    required
                  />
                </label>
                <label>
                  Minimum compliance score
                  <input
                    type="number"
                    name="min"
                    min="0"
                    max="100"
                    defaultValue={80}
                    required
                  />
                </label>
                <small>
                  {wallet
                    ? "Preprod · Public RFQ ID, document hash and timestamp. Only the testnet fee leaves your wallet."
                    : data.demo
                      ? "Local demo · Connect a wallet to publish on Preprod."
                      : "Connect a Preprod wallet first."}
                </small>
                <button disabled={busy}>
                  {wallet ? "Review in wallet" : "Publish RFQ"}
                </button>
              </form>
            ) : (
              <>
                <p>
                  Use the sample quotations or submit your own test PDF. Local
                  records are labeled throughout.
                </p>
                {[
                  ["supplier", "1. Verify eligibility and seal a bid"],
                  ["buyer", "2. Open bids and award a supplier"],
                  ["audit", "3. Simulate tampering and verify"],
                ].map(([url, label]) => (
                  <Link key={url} className="btn secondary" href={"/" + url}>
                    {label}
                    <ArrowRight size={16} />
                  </Link>
                ))}
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
