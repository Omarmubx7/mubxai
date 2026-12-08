interface RateLimitEntry {
    count: number;
    resetTime: number;
}

const rateLimitStore = new Map<string, RateLimitEntry>();
let lastCleanupAt = 0;

function cleanupExpiredEntries(now: number) {
    for (const [key, entry] of rateLimitStore.entries()) {
        if (now > entry.resetTime) {
            rateLimitStore.delete(key);
        }
    }
}

export function stopRateLimitCleanup() {
    lastCleanupAt = 0;
}

export interface RateLimitOptions {
    maxRequests: number;
    windowMs: number;
    keyGenerator?: (req: Request) => string;
    /** Counter namespace; defaults to the request's path. */
    bucket?: string;
}

function routeBucket(req: Request): string {
    try {
        return new URL(req.url).pathname;
    } catch {
        return "default";
    }
}

export function checkRateLimit(
    req: Request,
    options: RateLimitOptions
): { allowed: boolean; remaining: number; resetTime: number } {
    // Counters are kept per route (or per explicit bucket). One shared counter
    // per IP let a few uploads lock a student out of sign-in.
    const bucket = options.bucket ?? routeBucket(req);
    const client = options.keyGenerator
        ? options.keyGenerator(req)
        : getClientIp(req) || "anonymous";
    const key = `${bucket}:${client}`;

    const now = Date.now();
    if (now - lastCleanupAt > 5 * 60 * 1000) {
        cleanupExpiredEntries(now);
        lastCleanupAt = now;
    }
    const entry = rateLimitStore.get(key);

    if (!entry || now > entry.resetTime) {
        // First request or window expired
        const resetTime = now + options.windowMs;
        rateLimitStore.set(key, { count: 1, resetTime });
        return {
            allowed: true,
            remaining: options.maxRequests - 1,
            resetTime
        };
    }

    if (entry.count >= options.maxRequests) {
        return {
            allowed: false,
            remaining: 0,
            resetTime: entry.resetTime
        };
    }

    entry.count++;
    return {
        allowed: true,
        remaining: options.maxRequests - entry.count,
        resetTime: entry.resetTime
    };
}

export function getClientIp(req: Request): string | null {
    // On Cloudflare this header is set by the edge and cannot be forged by the
    // client, unlike X-Forwarded-For, which anyone can send to dodge limits.
    const cfIp = req.headers.get("cf-connecting-ip");
    if (cfIp) {
        return cfIp.trim();
    }
    const forwarded = req.headers.get("x-forwarded-for");
    if (forwarded) {
        return forwarded.split(",")[0].trim();
    }
    const realIp = req.headers.get("x-real-ip");
    if (realIp) {
        return realIp;
    }
    return null;
}

// Pre-configured rate limiters
export const authRateLimit = (req: Request) =>
    checkRateLimit(req, { maxRequests: 5, windowMs: 60 * 1000 }); // 5 requests per minute

export const apiRateLimit = (req: Request) =>
    checkRateLimit(req, { maxRequests: 100, windowMs: 60 * 1000 }); // 100 requests per minute

export const aiRateLimit = (req: Request) =>
    checkRateLimit(req, { maxRequests: 10, windowMs: 60 * 1000 }); // 10 requests per minute
