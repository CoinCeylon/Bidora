import { access } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const technical = process.argv.includes("--technical");
const directory = technical ? "technical-guide" : "user-guide";
const title = technical ? "Bidora-Technical-Guide" : "Bidora-User-Guide";
const root = new URL(`../docs/${directory}/`, import.meta.url);
const source = new URL("guide.html", root);
const output = new URL(`${title}.pdf`, root);
const browser = await chromium.launch({
  channel: process.env.BIDORA_GUIDE_BROWSER ?? "chrome",
});
try {
  const page = await browser.newPage();
  await page.goto(source.href);
  await page.evaluate(() => document.fonts.ready);
  const assets = await page.evaluate(() => ({
    brokenImages: [...document.images]
      .filter((image) => !image.complete || !image.naturalWidth)
      .map((image) => image.src),
    missingSections: [...document.querySelectorAll('a[href^="#"]')]
      .filter((anchor) => !document.getElementById(anchor.hash.slice(1)))
      .map((anchor) => anchor.hash),
    examples: [...document.querySelectorAll('a[href^="examples/"]')].map(
      (anchor) => anchor.href,
    ),
  }));
  if (assets.brokenImages.length || assets.missingSections.length) {
    throw new Error(JSON.stringify(assets));
  }
  await Promise.all(assets.examples.map((url) => access(fileURLToPath(url))));
  await page.pdf({
    path: fileURLToPath(output),
    printBackground: true,
    preferCSSPageSize: true,
    tagged: true,
    outline: true,
  });
  console.log("Exported " + pathToFileURL(fileURLToPath(output)).href);
} finally {
  await browser.close();
}
