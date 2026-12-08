/**
 * Shared rules for what the public may see of a shared resource.
 */

interface ResourceVisibilitySettings {
    enabled: boolean;
    reportHideThreshold: number;
    hiddenResourceIds: number[];
    restoredResourceIds: number[];
}

/** Same rule the resource list applies: admin-hidden, or reported past the threshold and not restored. */
export function isResourcePubliclyVisible(
    resource: { id: number; report_count: number | null },
    settings: ResourceVisibilitySettings
): boolean {
    if (!settings.enabled) return false;
    if (settings.hiddenResourceIds.includes(resource.id)) return false;
    if ((resource.report_count ?? 0) >= settings.reportHideThreshold) {
        return settings.restoredResourceIds.includes(resource.id);
    }
    return true;
}

/**
 * The uploader name shown publicly. Older uploads stored the uploader's email
 * when they had no display name; an email is never shown to the public.
 */
export function publicUploaderName(uploadedBy: string | null | undefined): string | null {
    const name = uploadedBy?.trim();
    if (!name || name.includes("@")) return null;
    return name;
}

/** A link that is safe to put in href: only http(s), anything else becomes "#". */
export function safeExternalUrl(url: string | null | undefined): string {
    if (!url) return "#";
    try {
        const parsed = new URL(url);
        return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : "#";
    } catch {
        return "#";
    }
}
