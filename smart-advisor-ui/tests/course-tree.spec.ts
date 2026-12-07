import { test, expect } from "@playwright/test";
import {
  closePreviousHistory,
  enterTracker,
  openTreeTab,
} from "./helpers/enter-tracker";

test.describe.configure({ timeout: 150000 });

test.describe("Course Tree View", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    const reachedTracker = await enterTracker(page, testInfo);
    test.skip(!reachedTracker, "Course tracker is not reachable in this environment");
  });

  test("third tab renders the outline hierarchy", async ({ page }) => {
    await openTreeTab(page);

    const years = page.getByTestId("tree-year");
    await expect(years.first()).toBeVisible();
    expect(await years.count()).toBeGreaterThan(0);

    // Years start expanded, so categories and their courses are visible.
    await expect(page.getByTestId("tree-category").first()).toBeVisible();
    await expect(page.getByTestId("tree-course").first()).toBeVisible();
  });

  test("a year collapses and expands", async ({ page }) => {
    await openTreeTab(page);

    const year = page.getByTestId("tree-year").first();
    const toggle = year.locator("button").first();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  test("toggling a tree course persists across reload", async ({ page }) => {
    await openTreeTab(page);

    // Prefer an unlocked, not-yet-completed course: a locked one is disabled.
    const courses = page.getByTestId("tree-course");
    const count = await courses.count();
    let target = null;

    for (let i = 0; i < count; i++) {
      const candidate = courses.nth(i);
      const toggle = candidate.getByRole("button").first();
      if (await toggle.isEnabled().catch(() => false)) {
        target = candidate;
        break;
      }
    }

    test.skip(!target, "No unlocked course available");
    const code = await target!.getAttribute("data-code");
    expect(code).toBeTruthy();

    await target!.locator("button").first().click();
    await closePreviousHistory(page);

    await page.waitForTimeout(600);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByTestId("course-card").first().waitFor({ state: "visible", timeout: 60000 });
    await openTreeTab(page);

    const restored = page.locator(`[data-testid="tree-course"][data-code="${code}"]`);
    await expect(restored.getByRole("button").first()).toHaveAttribute(
      "aria-label",
      /Completed.*Click to unmark/i
    );
  });

  test("search filters the outline", async ({ page }) => {
    await openTreeTab(page);

    const firstCourse = page.getByTestId("tree-course").first();
    const name = (await firstCourse.locator("span.truncate").first().textContent())?.trim() ?? "";
    test.skip(!name, "Could not read a course name");

    await page.getByLabel("Search courses in the tree").fill(name.slice(0, 12));
    await expect(page.getByTestId("tree-course").first()).toBeVisible();

    const visibleCourses = page.getByTestId("tree-course");
    const names = await visibleCourses.allTextContents();
    expect(names.some((text) => text.includes(name.slice(0, 6)))).toBe(true);
  });

  test("map selects a course, shows its details and clears", async ({ page }) => {
    await openTreeTab(page);
    await page.getByTestId("tree-submode-map").click();

    const map = page.getByTestId("tree-map");
    await expect(map).toBeVisible();
    // On a phone the map sits below the fold; bring it to the top so the
    // course cards clear the fixed bottom navigation.
    await map.evaluate((el) => el.scrollIntoView({ block: "start" }));

    const nodes = page.getByTestId("map-node");
    expect(await nodes.count()).toBeGreaterThan(0);
    // Every course card carries a status in words, not only an icon.
    await expect(nodes.first()).toHaveAttribute("data-status", /done|in-progress|planned|available|locked/);

    await nodes.first().click();
    // The overview names the course in a slim bar; full details open on request.
    await page.getByTestId("map-open-details").click();
    await expect(page.getByTestId("map-details")).toBeVisible();
    await expect(page.getByTestId("map-toggle-course")).toBeVisible();

    await page.getByTestId("map-details").getByRole("button", { name: /Clear course focus/i }).click();
    await expect(page.getByTestId("map-details")).toBeHidden();
  });

  test("map search jumps to a course and selects it", async ({ page }) => {
    await openTreeTab(page);
    await page.getByTestId("tree-submode-map").click();
    await expect(page.getByTestId("tree-map")).toBeVisible();

    // Pick a course from the far end of the map so the jump has to travel.
    const nodes = page.getByTestId("map-node");
    const last = nodes.nth((await nodes.count()) - 1);
    const code = await last.getAttribute("data-code");
    expect(code).toBeTruthy();

    await page.getByTestId("map-search").fill(code!);
    await expect(page.getByTestId("map-search-result").first()).toBeVisible();
    await page.getByTestId("map-search").press("Enter");

    await expect(page.getByTestId("map-details")).toBeVisible();
    await expect(page.getByTestId("map-details")).toContainText(code!);
    await expect(page.locator(`[data-testid="map-node"][data-code="${code}"]`)).toBeInViewport();
  });

  test("map is keyboard navigable", async ({ page }) => {
    await openTreeTab(page);
    await page.getByTestId("tree-submode-map").click();
    await expect(page.getByTestId("tree-map")).toBeVisible();

    const first = page.locator(".react-flow__node[data-id]").filter({ has: page.getByTestId("map-node") }).first();
    await first.focus();
    const startId = await first.getAttribute("data-id");

    await page.keyboard.press("ArrowDown");
    const movedId = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.id);
    expect(movedId).toBeTruthy();
    expect(movedId).not.toBe(startId);

    await page.keyboard.press("Enter");
    await expect(page.getByTestId("map-focus-bar")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("map-focus-bar")).toBeHidden();
  });

  test("map zoom controls change the zoom label", async ({ page }) => {
    await openTreeTab(page);
    await page.getByTestId("tree-submode-map").click();

    await expect(page.getByTestId("tree-map")).toBeVisible();

    const label = page.getByTestId("map-zoom-level");
    const before = (await label.textContent())?.trim();

    await page.getByRole("button", { name: /Zoom out/i }).click();
    await expect(label).not.toHaveText(before ?? "");
  });

  test("year chips move the map to that year", async ({ page }) => {
    await openTreeTab(page);
    await page.getByTestId("tree-submode-map").click();
    await expect(page.getByTestId("tree-map")).toBeVisible();

    // Year chips belong to the Columns view.
    await page.getByTestId("map-variant-columns").click();
    const viewport = page.locator(".react-flow__viewport");
    const chips = page.locator('[data-testid^="map-year-"]');
    test.skip((await chips.count()) < 2, "Only one study year");

    const before = await viewport.getAttribute("style");
    await chips.last().click();
    await expect.poll(() => viewport.getAttribute("style")).not.toBe(before);
    await expect(chips.last()).toHaveAttribute("aria-current", "true");
  });

  test("map lays out landscape tiles in year columns", async ({ page }) => {
    await openTreeTab(page);
    await page.getByTestId("tree-submode-map").click();

    await expect(page.getByTestId("tree-map")).toBeVisible();
    // Phones open on the overview; the year columns are one tap away.
    await page.getByTestId("map-variant-columns").click();
    await expect(page.getByTestId("map-year-header").first()).toBeVisible();

    // Course tiles are landscape rectangles with horizontal names.
    const nodes = page.getByTestId("map-node");
    await expect(nodes.first()).toBeVisible();
    const count = await nodes.count();
    expect(count).toBeGreaterThan(10);

    const node = nodes.first();
    const box = await node.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(box!.height);

    const writingMode = await node
      .getByTestId("map-node-name")
      .evaluate((el) => getComputedStyle(el).writingMode);
    expect(writingMode).toBe("horizontal-tb");
  });

  test("overview shows the whole plan readable, and a tap lights a path in place", async ({ page }) => {
    await openTreeTab(page);
    await page.getByTestId("tree-submode-map").click();
    await expect(page.getByTestId("tree-map")).toBeVisible();

    // Everyone starts on the whole-plan overview.
    await expect(page.getByTestId("map-variant-overview")).toHaveAttribute("aria-pressed", "true");

    // Every course is inside the canvas, and names are big enough to read unzoomed.
    const canvas = await page.locator(".react-flow__pane").boundingBox();
    const boxes = await page.getByTestId("map-node").evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect)
    );
    expect(boxes.length).toBeGreaterThan(10);
    for (const b of boxes) {
      expect(b.left).toBeGreaterThanOrEqual(canvas!.x - 2);
      expect(b.right).toBeLessThanOrEqual(canvas!.x + canvas!.width + 2);
      expect(b.top).toBeGreaterThanOrEqual(canvas!.y - 2);
      expect(b.bottom).toBeLessThanOrEqual(canvas!.y + canvas!.height + 2);
    }
    const fontPx = await page
      .getByTestId("map-node-name")
      .first()
      .evaluate((el) => {
        const scale = new DOMMatrix(getComputedStyle(el.closest(".react-flow__viewport")!).transform).a;
        return parseFloat(getComputedStyle(el).fontSize) * scale;
      });
    expect(fontPx).toBeGreaterThanOrEqual(8.5);

    // A tap keeps the whole plan in view and names the course in a slim bar.
    const viewport = page.locator(".react-flow__viewport");
    const before = await viewport.getAttribute("style");
    await page.getByTestId("map-node").first().click();
    await expect(page.getByTestId("map-focus-bar")).toBeVisible();
    expect(await viewport.getAttribute("style")).toBe(before);
    await page.getByTestId("map-open-details").click();
    await expect(page.getByTestId("map-details")).toBeVisible();
  });

  test("dragging the map pans it without selecting a course", async ({ page }) => {
    await openTreeTab(page);
    await page.getByTestId("tree-submode-map").click();
    await expect(page.getByTestId("tree-map")).toBeVisible();
    await page.getByTestId("tree-map").evaluate((el) => el.scrollIntoView({ block: "start" }));

    const viewport = page.locator(".react-flow__viewport");
    const before = await viewport.getAttribute("style");

    // Dragging from a card must pan, not select the card.
    const node = page.getByTestId("map-node").first();
    const box = await node.boundingBox();
    expect(box).not.toBeNull();

    const startX = box!.x + box!.width / 2;
    const startY = box!.y + box!.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 90, startY + 70, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(200);

    expect(await viewport.getAttribute("style")).not.toBe(before);
    await expect(page.getByTestId("map-details")).toBeHidden();
  });

  test("mouse wheel over the map scrolls the page instead of zooming", async ({ page, isMobile }) => {
    test.skip(isMobile, "Wheel input is a desktop gesture");
    await openTreeTab(page);
    await page.getByTestId("tree-submode-map").click();
    await expect(page.getByTestId("tree-map")).toBeVisible();

    const label = page.getByTestId("map-zoom-level");
    const zoomBefore = await label.textContent();
    const canvas = page.locator(".react-flow__pane");
    const box = await canvas.boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + 40);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollBefore);
    await expect(label).toHaveText(zoomBefore ?? "");
  });

  test("tree mode choice survives a reload", async ({ page }) => {
    await openTreeTab(page);
    await page.getByTestId("tree-submode-map").click();
    await expect(page.getByTestId("tree-map")).toBeVisible();

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByTestId("course-card").first().waitFor({ state: "visible", timeout: 60000 });
    await page.getByTestId("view-mode-tree").click();

    await expect(page.getByTestId("tree-submode-map")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("tree-map")).toBeVisible();
  });
});
