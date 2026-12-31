import { expect, test } from "@playwright/test";

// Found on 29 Dec 2026 (no model needed): on a short window, Shift+Tab back up the page left the "Find induction heads"
// chip under the sticky section links.
test.use({ viewport: { width: 640, height: 400 }, reducedMotion: "reduce" });

test("Shift+Tab back up the page never leaves a control under the sticky section links", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".jump")).toBeVisible();
  await page.waitForLoadState("networkidle"); // fonts and the panels settle first
  const hidden: string[] = [];
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Shift+Tab");
    const check = () => page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body || el.closest(".jump")) return "";
      // Hidden = none of five points across it reaches the control itself (the bar is on top).
      const r = el.getBoundingClientRect();
      const seen = [[0.5, 0.5], [0.1, 0.2], [0.9, 0.8], [0.1, 0.8], [0.9, 0.2]].some(([x, y]) => {
        const at = document.elementFromPoint(r.left + r.width * x!, r.top + r.height * y!);
        return !!at && (el.contains(at) || at.contains(el));
      });
      return r.height && !seen ? `${el.tagName} ${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}` : "";
    });
    let hit = await check();
    if (hit) { await page.waitForTimeout(300); hit = await check(); } // let a scroll settle first
    if (hit) hidden.push(hit);
    if (await page.evaluate(() => document.activeElement === document.body)) break;
  }
  expect(hidden).toEqual([]);
});
