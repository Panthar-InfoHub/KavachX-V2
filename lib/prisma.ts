// One shared database client for the app (server-side only).
// Uses the pooled Neon connection (DATABASE_URL).
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@/lib/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createClient();

// Reuse the client across hot reloads in dev.
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
