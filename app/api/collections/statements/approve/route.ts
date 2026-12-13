import { handle, jsonBody, str } from "@/lib/collections/http";
import { prisma } from "@/lib/prisma";
import { approveStatements } from "@/lib/collections/statements";

/**
 * Approve several drafts together (advanced billing). Drafts with problems
 * are skipped and listed so they get an individual look.
 */
export async function POST(req: Request) {
  return handle(async (actor) => {
    const body = await jsonBody(req);
    let ids = Array.isArray(body.statementIds) ? body.statementIds.filter((x): x is string => typeof x === "string") : [];
    if (ids.length === 0 && str(body.propertyId) && str(body.periodKey)) {
      const drafts = await prisma.statement.findMany({ where: { accountId: actor.accountId, propertyId: str(body.propertyId), periodKey: str(body.periodKey), status: "DRAFT", approvedAt: null }, select: { id: true } });
      ids = drafts.map((d) => d.id);
    }
    const results = await approveStatements(actor, ids);
    return { approved: results.filter((r) => r.approved).length, skipped: results.filter((r) => r.skipped).length, results };
  });
}
