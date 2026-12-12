import { db } from "@/lib/prisma";
import { record, route, check, str } from "@/lib/api";
import { open, hash } from "@/lib/crypto";
export const POST = route(async (r) => {
  const { id, tx } = await r.json();
  const bid = await db.bid.findUniqueOrThrow({ where: { id: str(id) } });
  const event = await record(
    "TENDER_AWARDED",
    bid.rfqId,
    bid.documentHash,
    tx,
    bid.midnightProofHash || "",
  );
  return db.$transaction(async (t) => {
    const b = await t.bid.findUniqueOrThrow({ where: { id } });
    check(
      hash(open(b).pdf) === b.documentHash,
      "Cannot award an altered quotation",
    );
    await t.auditEvent.create({ data: event });
    return t.rFQ.update({
      where: { id: b.rfqId, status: "OPEN", deadline: { lte: new Date() } },
      data: {
        status: "AWARDED",
        awardedBidId: id,
        cardanoAwardTxHash: event.txHash,
      },
    });
  });
});
