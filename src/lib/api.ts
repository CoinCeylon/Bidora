import { db } from "./prisma";
import { hash } from "./crypto";
export const demo = process.env.DEMO_MODE === "true";
export function check(test: unknown, message: string): asserts test {
  if (!test) throw Error(message);
}
export function str(v: unknown, max = 150) {
  check(
    typeof v === "string" && v.trim() && v.length <= max,
    "Invalid or missing field",
  );
  return v.trim();
}
export const route =
  (fn: (r: Request) => Promise<unknown>) => async (r: Request) => {
    try {
      if (r.method === "POST")
        check(
          r.headers.get("content-type")?.startsWith("application/json"),
          "Expected JSON",
        );
      return Response.json(await fn(r), {
        headers: { "Cache-Control": "no-store" },
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Request failed";
      return Response.json(
        {
          error:
            message.length > 180 || /prisma|openssl|oaep/i.test(message)
              ? "Invalid or duplicate request"
              : message,
        },
        { status: 400 },
      );
    }
  };
import { metadata as lookup } from "./preprod";
export async function record(
  event: string,
  rfqId: string,
  docHash: string,
  txHash: string | null = null,
  midnightProof = "",
) {
  if (txHash) {
    const m = await lookup(txHash);
    check(
      m?.app === "Bidora-UniHack2026" &&
        m.event === event &&
        m.rfqId === rfqId &&
        m.docHash === docHash &&
        m.midnightProof === midnightProof &&
        Number.isFinite(Date.parse(m.timestamp)),
      "Cardano metadata mismatch",
    );
  } else check(demo, "Confirmed Preprod transaction required");
  return { event, rfqId, docHash, midnightProof, txHash };
}
export const requestById = async (id: string) =>
  db.rFQ.findUniqueOrThrow({ where: { id: str(id) } });
export async function integrity(id: string) {
  const bid = await db.bid.findUniqueOrThrow({ where: { id: str(id) } });
  const event = await db.auditEvent.findFirstOrThrow({
    where: { event: "BID_SEALED", rfqId: bid.rfqId, docHash: bid.documentHash },
  });
  const original = event.txHash
    ? (await lookup(event.txHash))?.docHash
    : event.docHash;
  check(original === bid.documentHash, "Commitment mismatch");
  const { open } = await import("./crypto");
  return { original, current: hash(open(bid).pdf), tx: event.txHash };
}
