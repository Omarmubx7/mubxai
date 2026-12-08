import { PrismaClient } from "@prisma/client";
import { PrismaNeon, PrismaNeonHTTP } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { buildLocalPostgresUrl } from "./postgres-url";

const globalForPrisma = globalThis as unknown as {
    prisma: PrismaClient | undefined;
};

/**
 * Resolves the database connection at runtime.
 *
 * - Cloudflare Workers cannot open raw TCP sockets, so Neon gets its HTTP
 *   driver adapter (`DATABASE_URL` points at the Neon pooler).
 * - Any other environment (local dev, scripts, CI) uses the regular `pg`
 *   adapter over TCP.
 *
 * The client is created lazily so importing this module during `next build`
 * never needs a reachable database.
 */
function databaseUrl(): string {
    return (
        process.env.DATABASE_URL ||
        process.env.POSTGRES_PRISMA_URL ||
        process.env.POSTGRES_URL ||
        buildLocalPostgresUrl()
    );
}

function isNeonUrl(url: string): boolean {
    return /neon\.tech|neon\.build|neondb/i.test(url);
}

function createPrismaClient(): PrismaClient {
    const url = databaseUrl();
    const isNeon = isNeonUrl(url);

    if (isNeon) {
        return new PrismaClient({ adapter: new PrismaNeonHTTP(url, {}) });
    }

    return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

function getPrismaClient(): PrismaClient {
    if (!globalForPrisma.prisma) {
        globalForPrisma.prisma = createPrismaClient();
    }
    return globalForPrisma.prisma;
}

/**
 * Neon's HTTP driver cannot run transactions: it fails with "Transactions are
 * not supported in HTTP mode" (batch `$transaction([...])` too). Interactive
 * ones (`$transaction(async (tx) => ...)`) run on a short-lived WebSocket
 * client that is closed right after, so nothing is shared between requests
 * on Workers. Use only the callback form in app code.
 */
async function neonInteractiveTransaction(url: string, args: unknown[]): Promise<unknown> {
    const txClient = new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
    try {
        return await (txClient.$transaction as (...a: unknown[]) => Promise<unknown>)(...args);
    } finally {
        await txClient.$disconnect().catch(() => {});
    }
}

/**
 * Proxy so the client is only instantiated on first real query. Route handlers
 * and server components can import this safely during static analysis.
 */
export const prisma = new Proxy({} as PrismaClient, {
    get(_target, prop: string | symbol) {
        const client = getPrismaClient();
        if (prop === "$transaction") {
            const url = databaseUrl();
            if (isNeonUrl(url)) {
                return (...args: unknown[]) =>
                    typeof args[0] === "function"
                        ? neonInteractiveTransaction(url, args)
                        : (client.$transaction as (...a: unknown[]) => Promise<unknown>)(...args);
            }
        }
        const value = Reflect.get(client as object, prop);
        return typeof value === "function" ? value.bind(client) : value;
    },
}) as PrismaClient;
