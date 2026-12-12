import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(7000);
  p.on("pageerror", (e) => console.error(e.message));
  await p.goto("http://127.0.0.1:3000/");
  await p.locator("footer").waitFor();
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Connect wallet");
  await p.evaluate(() => {
    window.open = (...args) => {
      window.opened = args;
    };
  });
  for (const [name, id] of [
    ["Lace", "gafhhkghbfjjkeiendhlofajokpaflmk"],
    ["Eternl", "kmhcihpebfmpgmihbkipmjlmmioameka"],
  ]) {
    await click(name + " Install");
    const [url, target, features] = await p.evaluate(() => window.opened);
    assert.equal(target, "_blank");
    assert.equal(features, "noopener,noreferrer");
    assert.equal(
      url,
      "https://chromewebstore.google.com/detail/" +
        name.toLowerCase() +
        "/" +
        id,
    );
  }
  await p.evaluate(() => {
    window.calls = [];
    window.cardano = {};
    for (const id of ["lace", "eternl"])
      window.cardano[id] = {
        enable: async () => {
          window.calls.push(id);
          if (window.refuse) throw { code: -3 };
          return { getNetworkId: async () => window.network || 0 };
        },
      };
  });
  await p.getByText("Connect", { exact: true }).first().waitFor();
  for (const name of ["Lace", "Eternl"]) {
    await click(name + " Connect");
    await click(name + " connected");
    await click("Disconnect");
    await click("Connect wallet");
  }
  await p.evaluate(() => (window.refuse = true));
  await click("Lace Connect");
  await p.getByText(/connection declined/).waitFor();
  await p.evaluate(() => {
    window.refuse = false;
    window.network = 1;
  });
  await click("Eternl Connect");
  await p.getByText(/Switch Eternl/).waitFor();
  assert.deepEqual(await p.evaluate(() => window.calls), [
    "lace",
    "eternl",
    "lace",
    "eternl",
  ]);
  console.log(
    "PASS both store links, late injection, requests, disconnect, rejection and mainnet protection",
  );
} finally {
  await browser.close();
}
