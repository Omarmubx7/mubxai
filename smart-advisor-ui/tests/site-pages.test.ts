import { describe, expect, it } from "vitest";
import { checkContent } from "@/lib/content-schemas";
import {
    DEFAULT_ABOUT,
    DEFAULT_FAQ,
    DEFAULT_FOOTER,
    DEFAULT_HOME,
    DEFAULT_PRIVACY,
    DEFAULT_TERMS,
    formatPageDate,
    homeFaq,
    isSafeHref,
    plainText,
} from "@/lib/site-pages";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe("site pages: bundled text passes its own checks", () => {
    it.each([
        ["pages.home", DEFAULT_HOME],
        ["pages.faq", DEFAULT_FAQ],
        ["pages.about", DEFAULT_ABOUT],
        ["pages.terms", DEFAULT_TERMS],
        ["pages.privacy", DEFAULT_PRIVACY],
        ["site.footer", DEFAULT_FOOTER],
    ] as const)("%s", (key, value) => {
        const r = checkContent(key, value);
        expect(r.errors).toEqual([]);
        expect(r.warnings).toEqual([]);
    });
});

describe("site pages: checks", () => {
    it("refuses javascript: and other unsafe links", () => {
        const doc = clone(DEFAULT_TERMS);
        doc.sections[0].blocks = [{ kind: "text", text: "Click [here](javascript:alert(1))" }];
        expect(checkContent("pages.terms", doc).errors.join(" ")).toMatch(/not allowed/);
    });
    it("refuses raw HTML-only fields that are unknown (strict shape)", () => {
        const doc = { ...clone(DEFAULT_ABOUT), html: "<script>" };
        expect(checkContent("pages.about", doc).errors.length).toBeGreaterThan(0);
    });
    it("refuses an impossible date", () => {
        const doc = clone(DEFAULT_TERMS);
        doc.updated = "2026-02-31";
        expect(checkContent("pages.terms", doc).errors.join(" ")).toMatch(/real date/);
    });
    it("refuses an empty box and an empty section", () => {
        const doc = clone(DEFAULT_TERMS);
        doc.sections[0].blocks = [{ kind: "box" }];
        expect(checkContent("pages.terms", doc).errors.join(" ")).toMatch(/box needs/);
        doc.sections[0].blocks = [];
        expect(checkContent("pages.terms", doc).errors.length).toBeGreaterThan(0);
    });
    it("warns when privacy loses the #analytics section the cookie banner links to", () => {
        const doc = clone(DEFAULT_PRIVACY);
        for (const s of doc.sections) delete s.anchor;
        expect(checkContent("pages.privacy", doc).warnings.join(" ")).toMatch(/analytics/);
    });
    it("refuses duplicate FAQ questions and warns when none is on the home page", () => {
        const doc = clone(DEFAULT_FAQ);
        doc.groups[0].items.push({ ...doc.groups[0].items[0] });
        expect(checkContent("pages.faq", doc).errors.join(" ")).toMatch(/twice/);
        const none = clone(DEFAULT_FAQ);
        none.groups.forEach((g) => g.items.forEach((i) => delete i.home));
        expect(checkContent("pages.faq", none).warnings.join(" ")).toMatch(/home page/);
    });
    it("home page needs exactly three feature cards", () => {
        const doc = clone(DEFAULT_HOME);
        doc.features.pop();
        expect(checkContent("pages.home", doc).errors.join(" ")).toMatch(/3 feature/);
    });
    it("footer link must be https", () => {
        expect(checkContent("site.footer", { ...DEFAULT_FOOTER, creditUrl: "javascript:x" }).errors.length).toBe(1);
    });
});

describe("site pages: helpers", () => {
    it("isSafeHref", () => {
        expect(isSafeHref("https://mubx.dev")).toBe(true);
        expect(isSafeHref("mailto:a@b.c")).toBe(true);
        expect(isSafeHref("/faq")).toBe(true);
        expect(isSafeHref("//evil.com")).toBe(false);
        expect(isSafeHref("javascript:alert(1)")).toBe(false);
        expect(isSafeHref("data:text/html,x")).toBe(false);
    });
    it("plainText strips markup and fills the email", () => {
        expect(plainText("**Hi** `x` [MUBX](https://mubx.dev) at {email}", "a@b.c")).toBe("Hi x MUBX at a@b.c");
    });
    it("formatPageDate", () => {
        expect(formatPageDate("2026-10-15")).toBe("October 15, 2026");
        expect(formatPageDate("2026-02-30")).toBeNull();
        expect(formatPageDate("")).toBeNull();
    });
    it("home FAQ keeps the 7 questions the home page showed before", () => {
        expect(homeFaq(DEFAULT_FAQ).map((i) => i.question)).toHaveLength(7);
    });
});
