import { mkdir, writeFile } from "node:fs/promises";

const output = new URL("../output/bidoraweb/", import.meta.url);
const origin = "https://bidora-preprod-app.onrender.com";

await mkdir(output, { recursive: true });
await writeFile(new URL("robots.txt", output), "User-agent: *\nDisallow: /\n");
await writeFile(new URL("vercel.json", output), JSON.stringify({
  framework: null,
  redirects: [{ source: "/workspace", destination: "/", permanent: false }],
  rewrites: [
    { source: "/", destination: origin + "/" },
    { source: "/:path*", destination: origin + "/:path*" },
  ],
}, null, 2) + "\n");
console.log(output.href);
