import { expect, test, type Page } from "@playwright/test";

// A real phone setting that found faults on 29 Dec 2026 (no model needed).

/** Visible elements whose right edge passes the screen's, ignoring ones inside a box that scrolls or clips. */
const cutOff = (page: Page) =>
  page.evaluate(() => {
    const edge = document.documentElement.clientWidth + 1;
    const clipped = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== "visible") return true;
      return false;
    };
    return [...document.querySelectorAll("body *")]
      .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 1)
      .filter((el) => el.getBoundingClientRect().right > edge && !clipped(el))
      .map((el) => `${el.tagName}.${el.getAttribute("class") ?? ""}: ${(el.textContent ?? "").trim().slice(0, 30)}`);
  });

// Android's largest text: 32px instead of 16. The steering fields, the attention panel and its pickers, the title and the
// logo picker used to run past the edge of a 360px screen.
test.use({
  viewport: { width: 360, height: 780 },
  launchOptions: { ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}), args: ["--blink-settings=defaultFontSize=32"] },
});
test("nothing runs off the screen", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#steer, .steer").first()).toBeAttached();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe("32px");
  expect(await cutOff(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
