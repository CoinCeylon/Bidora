import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => console.error(e.message));
  await p.addInitScript(() => {
    const addr = "60" + "ab".repeat(28);
    window.cardano = {
      lace: {
        enable: async () => ({
          getNetworkId: async () => 0,
          getChangeAddress: async () => addr,
          getUtxos: async () => [
            "82825820" + "aa".repeat(32) + "0082581d" + addr + "1a004c4b40",
          ],
          signTx: async (tx) => {
            window.unsigned = tx;
            throw Error("Test stops before signature");
          },
        }),
      },
    };
  });
  await p.route("**/api/preprod", (route) => {
    const { refs } = route.request().postDataJSON();
    return route.fulfill({
      json: {
        provider: "Fixture",
        available: refs,
        params: {
          minFeeA: 44,
          minFeeB: 155381,
          maxTxSize: 16384,
          coinsPerUtxoSize: 4310,
        },
      },
    });
  });
  await p.goto("http://127.0.0.1:3000/");
  await p.locator("footer").waitFor();
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Connect wallet");
  await click("Lace Connect");
  await click("Lace connected");
  await click("3. Check Preprod funds");
  await click("Prepare test RFQ");
  await click("Review in wallet");
  await p.waitForFunction(() => !!window.unsigned);
  const tx = await p.evaluate(() => window.unsigned);
  assert(tx.includes("581d60" + "ab".repeat(28)));
  assert(tx.includes("1907ea"));
  assert(Buffer.from(tx, "hex").includes("RFQ_CREATED"));
  console.log("PASS unsigned Preprod RFQ, label 2026 and wallet change");
} finally {
  await browser.close();
}
