import { db } from "@/lib/prisma";
import { alter } from "@/lib/crypto";
import { demo, check, route, integrity, str } from "@/lib/api";
export const POST = route(async (r) => {
  const { id, simulate } = await r.json();
  if (simulate) {
    check(demo, "Demo only");
    const b = await db.bid.findUniqueOrThrow({
      where: { id: str(id), cardanoTxHash: null },
    });
    await db.bid.update({ where: { id: b.id }, data: alter(b) });
    return { changed: true };
  }
  return integrity(id);
});
