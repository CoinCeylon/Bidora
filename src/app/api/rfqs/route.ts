import { db } from "@/lib/prisma";
import { publicKey, hash } from "@/lib/crypto";
import { demo, check, route, str, record } from "@/lib/api";
export const dynamic = "force-dynamic";
export const GET = route(async () => ({
  demo,
  key: publicKey(),
  rfqs: await db.rFQ.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { bids: true } } },
  }),
  events: await db.auditEvent.findMany({ orderBy: { createdAt: "desc" } }),
}));
export const POST = route(async (r) => {
  const b = await r.json(),
    id = str(b.id, 48);
  if (b.forward) {
    check(demo, "Demo only");
    return db.rFQ.update({
      where: {
        id,
        status: "OPEN",
        deadline: { gt: new Date() },
        cardanoCreateTxHash: null,
        bids: { none: { cardanoTxHash: { not: null } } },
      },
      data: { deadline: new Date() },
    });
  }
  const title = str(b.title),
    description = str(b.description, 3000),
    budgetRange = str(b.budgetRange),
    deadline = new Date(b.deadline),
    minComplianceScore = b.minComplianceScore;
  check(
    deadline > new Date() &&
      Number.isInteger(minComplianceScore) &&
      minComplianceScore >= 0 &&
      minComplianceScore <= 100,
    "Check deadline and score",
  );
  const data = {
    id,
    title,
    description,
    budgetRange,
    deadline,
    minComplianceScore,
  };
  const event = await record(
    "RFQ_CREATED",
    id,
    hash(JSON.stringify(data)),
    b.tx,
  );
  await db.$transaction([
    db.rFQ.create({ data: { ...data, cardanoCreateTxHash: event.txHash } }),
    db.auditEvent.create({ data: event }),
  ]);
  return { id };
});
