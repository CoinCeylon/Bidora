import { NextRequest, NextResponse } from "next/server";

export async function middleware(request: NextRequest) {
  if (process.env.BIDORA_HOSTED !== "true") return NextResponse.next();
  if (process.env.BIDORA_INVITE_ONLY !== "false") {
    const pass = process.env.BIDORA_ACCESS_PASSWORD;
    const authorization = request.headers.get("authorization") ?? "";
    const encoder = new TextEncoder();
    const fingerprint = async (value: string) =>
      new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
    const [actual, expected] = await Promise.all([
      fingerprint(authorization),
      fingerprint(`Basic ${btoa(`bidora:${pass}`)}`),
    ]);
    const difference = actual.reduce((value, byte, index) => value | (byte ^ expected[index]), 0);
    if (!pass || difference !== 0) {
      return new NextResponse("Workspace sign-in required", {
        status: 401,
        headers: { "WWW-Authenticate": 'Basic realm="Bidora Preprod"', "Cache-Control": "private, no-store" },
      });
    }
  }
  const fetchSite = request.headers.get("sec-fetch-site");
  if (request.method === "POST" && fetchSite && fetchSite !== "same-origin") {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
