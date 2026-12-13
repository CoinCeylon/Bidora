import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const useLocalProofs = process.argv.includes("--local-proofs");
const usePreprodProofs = process.argv.includes("--preprod-proofs");
const testUnavailablePreprod = process.argv.includes("--preprod-unavailable");
const usePreprod = usePreprodProofs || testUnavailablePreprod;
if (usePreprodProofs)
  assert.match(process.env.MIDNIGHT_CONTRACT_ADDRESS ?? "", /^[a-f0-9]{64}$/i);
const name = randomUUID() + ".db",
  env = {
    ...process.env,
    DATABASE_URL: "file:./" + name,
    DEMO_MODE: "true",
    MIDNIGHT_PROOF_SERVER_URL:
      (useLocalProofs || usePreprodProofs) && !testUnavailablePreprod
        ? "http://127.0.0.1:6300"
        : "http://127.0.0.1:1",
    MIDNIGHT_CONTRACT_ADDRESS: usePreprodProofs
      ? process.env.MIDNIGHT_CONTRACT_ADDRESS
      : testUnavailablePreprod
        ? "01".repeat(32)
        : "",
  };
const file = "prisma/" + name;
writeFileSync(file, "", { flag: "wx" });
const node = (...args) =>
  execFileSync(process.execPath, args, { env, stdio: "inherit" });
node("node_modules/prisma/build/index.js", "db", "push", "--skip-generate");
node("scripts/seed.mjs");
const port = 3100 + Math.floor(Math.random() * 1000),
  url = "http://127.0.0.1:" + port;
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    String(port),
  ],
  { env, stdio: "inherit", windowsHide: true },
);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(7000);
  p.on("pageerror", (e) => console.log(e.message));
  const go = async (path) => {
    await p.goto(url + path);
    await p.locator("footer").waitFor();
  };
  const btn = (name) => p.getByRole("button", { name, exact: true }).click();
  const fill = (name, value) =>
    p.locator("form [name=" + name + "]").fill(value);
  const see = (t) => p.getByText(t, { exact: false }).first().waitFor();
  let index = 0;
  mkdirSync("test-results", { recursive: true });
  async function frame(caption) {
    await p.waitForTimeout(300);
    await p.evaluate(
      ({ caption, index }) => {
        const tag = document.createElement("div");
        tag.id = "caption";
        Object.assign(tag.style, {
          position: "fixed",
          bottom: 0,
          left: 0,
          width: "100%",
          zIndex: 200,
          background: "#101e3c",
          padding: "22px 4%",
          fontSize: "21px",
          color: "white",
          fontWeight: "600",
        });
        tag.innerText =
          "BIDORA     /     " +
          String(index).padStart(2, "0") +
          "      ·      " +
          caption;
        document.body.appendChild(tag);
      },
      { caption, index: ++index },
    );
    await p.screenshot({ path: "test-results/" + index + ".png" });
    await p.locator("#caption").evaluate((x) => x.remove());
  }
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(url)).ok) break;
    } catch {}
    await p.waitForTimeout(200);
  }
  await go("/");
  await p.screenshot({ path: "test-results/home.png" });
  await frame(
    "One workspace for private quotations, fair opening and document verification.",
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: "test-results/mobile.png" });
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.setViewportSize({ width: 1440, height: 960 });
  await btn("Create RFQ");
  await fill("title", "Network equipment supply");
  await fill(
    "description",
    "Supply and deliver 20 managed switches to our Colombo office.",
  );
  await fill("budget", "LKR 1M – 2M");
  await fill(
    "deadline",
    new Date(Date.now() + 864000000).toISOString().slice(0, 16),
  );
  await frame(
    "The buyer sets the budget, deadline and minimum supplier compliance score.",
  );
  await btn("Publish RFQ");
  await p.waitForURL(/buyer\?id=/);
  await see("No bids yet");
  const id = new URL(p.url()).searchParams.get("id");
  await frame(
    "The new RFQ is open. Its creation is recorded in the local demo audit history.",
  );
  await go("/supplier?id=" + id);
  await fill("tax", "TEST-ONLY");
  await fill("score", "79");
  await p.getByRole("checkbox").check();
  await btn("Generate Midnight proof");
  await see("does not meet");
  await frame("A score below the required threshold prevents submission.");
  await fill("score", "89");
  if (testUnavailablePreprod) {
    const failure = await p.request.post(url + "/api/zk-verify", {
      data: { rfqId: id, tax: "TEST-ONLY", score: 89, active: true },
    });
    assert.equal(failure.status(), 400);
    const response = await failure.json();
    assert.deepEqual(response, { error: "Midnight proof server unavailable" });
  } else {
    const badge = usePreprod
      ? "Midnight Preprod verified"
      : useLocalProofs
        ? "Midnight local verified"
        : "Demo proof";
    const pendingReceipt =
      usePreprod || useLocalProofs
        ? p.waitForResponse(
            (response) =>
              response.url().endsWith("/api/zk-verify") &&
              response.request().method() === "POST",
            { timeout: usePreprod ? 370000 : 185000 },
          )
        : undefined;
    await btn("Generate Midnight proof");
    let midnightTxHash;
    if (pendingReceipt) {
      const receipt = await pendingReceipt;
      assert.equal(receipt.status(), 200, JSON.stringify(await receipt.json()));
      await p.getByText(badge, { exact: true }).waitFor({ timeout: 370000 });
      if (usePreprod) {
        ({ midnightTxHash } = await receipt.json());
        assert.match(midnightTxHash, /^[a-f0-9]{64}$/);
      }
    } else {
      await see(badge);
    }
    assert.equal(await p.locator('form [name="name"]').inputValue(), "");
    assert.equal(await p.locator('form [name="amount"]').inputValue(), "");
    if (useLocalProofs || usePreprod) {
      await p.locator("form").screenshot({
        path: `test-results/${usePreprod ? "midnight-preprod" : "midnight-local"}-receipt.png`,
      });
    }
    await fill("name", "Harbour Networks");
    await fill("amount", "1450000");
    const sample = (
      await (await fetch(url + "/api/bids?rfqId=RFQ-2026-002")).json()
    )[0].pdf;
    await p.locator("[type=file]").setInputFiles({
      name: "quotation.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(sample, "base64"),
    });
    await frame(
      usePreprod
        ? "The Midnight Preprod transaction confirmed and the supplier can seal the quotation."
        : useLocalProofs
          ? "The proof server generated a real proof. Midnight verified it on the local ledger."
          : "The proof server is offline. This eligibility check is explicitly labeled as a demo.",
    );
    await btn("Seal and submit bid");
    await see("Quotation sealed");
    await frame(
      "The browser encrypts the quotation and computes a SHA-256 commitment.",
    );
    const bids = async () =>
      await (await fetch(url + "/api/bids?rfqId=" + id)).json();
    const b = (await bids())[0];
    assert.equal(b.quotedAmountLKR, "SEALED_UNTIL_DEADLINE");
    assert.equal(b.encryptedPayload, b.quotedAmountLKR);
    assert(!b.pdf && !b.wrappedKey);
    assert.equal(b.zkVerified, usePreprod || useLocalProofs);
    assert.equal(b.midnightTxHash, midnightTxHash ?? null);
    const award = () =>
      fetch(url + "/api/award", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: b.id }),
      });
    assert.equal((await award()).status, 400);
    await go("/buyer?id=" + id);
    await see("Harbour Networks");
    if (midnightTxHash) {
      await p
        .getByRole("button")
        .filter({ visible: true })
        .and(p.locator(`[title="${midnightTxHash}"]`))
        .waitFor();
      console.log("Confirmed Midnight Preprod transaction", midnightTxHash);
    }
    await frame(
      "Before the deadline, even the buyer API withholds prices and PDFs.",
    );
    await btn("Fast-Forward Deadline (Demo)");
    await see("1,450,000");
    assert.equal((await bids())[0].quotedAmountLKR, 1450000);
    await frame(
      "Fast-forwarding the demo deadline reveals the amount and downloadable quotation.",
    );
    await go("/audit?id=" + id);
    await btn("Verify local integrity");
    await see("VERIFIED AUTHENTIC");
    await frame("The stored document matches the original local commitment.");
    await btn("Simulate File Tampering");
    await see("One byte changed");
    await frame(
      "The demo changes a single byte in the stored PDF and encrypts it again.",
    );
    await btn("Verify local integrity");
    await see("TAMPER DETECTED");
    assert.equal((await award()).status, 400);
    await frame(
      "The hash mismatch exposes the change. The award API rejects this bid.",
    );
    await btn("Simulate File Tampering");
    await see("One byte changed");
    await btn("Verify local integrity");
    await see("VERIFIED AUTHENTIC");
    await frame(
      "Reversing that byte restores the original PDF. Both hashes match again.",
    );
    await go("/buyer?id=" + id);
    await btn("Award bid");
    await see("Award recorded");
    assert.equal((await award()).status, 400);
    await frame(
      "The buyer records the winning bid. A second award is blocked.",
    );
    await go("/audit?id=" + id);
    await see("TENDER AWARDED");
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await frame(
      "The history links creation, submission and award. Live records link to Cardano Preprod.",
    );
    console.log("PASS", index, "frames");
  }
} finally {
  await browser?.close();
  server.kill();
  await new Promise((r) => setTimeout(r, 600));
  unlinkSync(file);
}
