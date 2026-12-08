/**
 * Open-redirect guard for `callbackUrl`-style parameters.
 *
 * Only same-origin relative paths are allowed. Besides `//host`, browsers also
 * treat `/\host` (and tabs/newlines inside it) as a protocol-relative URL, so
 * backslashes and control characters are rejected too.
 */
export function safeRelativePath(value: string | null | undefined, fallback = "/"): string {
    if (!value) return fallback;
    if (!value.startsWith("/") || value.startsWith("//")) return fallback;
    if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
    return value;
}
