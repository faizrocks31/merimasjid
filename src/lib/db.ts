import "server-only";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { initNotifications } from "@/lib/notifications-init";

/**
 * PostgreSQL connection.
 *
 * The connection string comes from DATABASE_URL and is never hardcoded or
 * logged. A missing value is a hard error on purpose: silently falling back to
 * a local file would point the app at the wrong database.
 *
 * Backups are taken with `pg_dump` (see scripts/backup.mjs) — the database is
 * no longer a single file that can be copied while the server is running.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaUrl?: string };

function connectionString(): string {
  const url = process.env.DATABASE_URL;
  if (!url || !url.trim()) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env and point it at your PostgreSQL server.",
    );
  }
  if (url.startsWith("file:")) {
    throw new Error(
      "DATABASE_URL still points at a SQLite file. Set it to a postgresql:// connection string.",
    );
  }
  return url;
}

function createClient(): PrismaClient {
  const url = connectionString();
  const adapter = new PrismaPg({ connectionString: url });
  return new PrismaClient({
    adapter,
    // Logging every query slows dev down a lot; opt in with PRISMA_LOG_QUERIES=1.
    log:
      process.env.PRISMA_LOG_QUERIES === "1"
        ? ["warn", "error", "query"]
        : process.env.NODE_ENV === "development"
          ? ["warn", "error"]
          : ["error"],
  });
}

// Re-create client if DATABASE_URL has changed (important for tests)
function shouldRecreateClient(): boolean {
  const currentUrl = process.env.DATABASE_URL;
  return !!(globalForPrisma.prisma && globalForPrisma.prismaUrl !== currentUrl);
}

// Lazy getter - only creates client when actually used
function getPrismaClient(): PrismaClient {
  if (shouldRecreateClient()) {
    globalForPrisma.prisma = undefined;
    globalForPrisma.prismaUrl = undefined;
  }
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createClient();
    globalForPrisma.prismaUrl = process.env.DATABASE_URL;
  }
  return globalForPrisma.prisma;
}

// Export a Proxy that lazily initializes the client
export const prisma = new Proxy({} as PrismaClient, {
  get(target, prop, receiver) {
    const client = getPrismaClient();
    const value = Reflect.get(client, prop, receiver);
    if (typeof value === "function") {
      return value.bind(client);
    }
    return value;
  },
});

// Initialize notifications on server startup
if (typeof window === "undefined") {
  initNotifications();
}

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = getPrismaClient();
