import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { runTracked, withActivity } from "@/lib/activity";

// Each serverless instance keeps its own small pool. Vercel can run many
// instances at once, so a large per-instance pool quickly uses up the
// database's connection limit ("max clients reached"). Keep it small and
// release idle connections quickly.
const POOL_MAX = Number(process.env.DB_POOL_MAX) || 3;

function connectionString(): string {
  const url = process.env.DATABASE_URL!;
  // Supabase's pooler on port 5432 is "session mode": one database connection
  // per client, capped at the pool size (15 on small plans). The app must use
  // transaction mode on 6543. Migrations use DIRECT_URL instead, so switching
  // the port here is safe.
  try {
    const u = new URL(url);
    if (u.hostname.endsWith(".pooler.supabase.com") && u.port === "5432") {
      console.warn("[db] DATABASE_URL points at the Supabase session pooler (5432); using transaction mode (6543) instead.");
      u.port = "6543";
      return u.toString();
    }
  } catch {
    // Not a parseable URL; hand it to the driver unchanged.
  }
  return url;
}

function createPrismaClient() {
  const adapter = new PrismaPg({
    connectionString: connectionString(),
    max: POOL_MAX,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  const base = new PrismaClient({ adapter } as any);
  // Every add / change / removal on tracked models is written to the
  // account's activity history (lib/activity.ts). Same connection pool.
  const tracked = base.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          return withActivity(base, { model, operation, args: args as Record<string, unknown>, query: query as (a: unknown) => Promise<unknown> });
        },
      },
    },
  });
  // Interactive transactions: history is written after commit (and dropped
  // on rollback), reading "before" values through the transaction itself.
  const trackedTx = tracked.$transaction.bind(tracked) as (...a: unknown[]) => Promise<unknown>;
  const client = new Proxy(tracked, {
    get(target, prop, receiver) {
      if (prop === "$transaction") {
        return (arg: unknown, opts?: unknown) =>
          typeof arg === "function"
            ? runTracked(base, (inner) => trackedTx(inner, opts) as Promise<unknown>, arg as (tx: unknown) => Promise<unknown>)
            : trackedTx(arg, opts);
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  return client as unknown as PrismaClient;
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// Reuse one client per instance in every environment, so a warm instance
// never opens a second pool.
export const prisma = globalForPrisma.prisma ?? createPrismaClient();
globalForPrisma.prisma = prisma;
