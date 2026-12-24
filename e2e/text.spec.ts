import { expect, test, type Page } from "@playwright/test";

// Bug-hunt checks (Dec 2026). Loads the real model, like app.spec.ts.
test.setTimeout(180_000);

async function ready(page: Page, url = "/") {
  await page.goto(url);
  const ask = page.locator("#download");
  await expect(ask.or(page.locator("#status-chip", { hasText: "Ready" })).first()).toBeVisible({ timeout: 30_000 });
  if (await ask.isVisible()) await ask.click();
  await expect(page.locator("#status-chip")).toHaveText("Ready", { timeout: 150_000 });
  await expect(page.locator("#preds li")).toHaveCount(10, { timeout: 60_000 });
}

async function runPrompt(page: Page, text: string, tokens: number) {
  await page.locator("#prompt").fill(text);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator("#tokens .tok")).toHaveCount(tokens, { timeout: 60_000 });
}

const linkPrompt = (page: Page) => page.evaluate(() => new URLSearchParams(location.hash.slice(1)).get("p"));

test("a prompt with <|endoftext|> runs, with GPT-2's own token for it", async ({ page }) => {
  await ready(page);
  await runPrompt(page, "The end.<|endoftext|>Once upon a", 7);
  await expect(page.locator("#run-info")).not.toContainText("Disallowed");
  await expect(page.locator("#tokens .tok").nth(3)).toHaveText("<|endoftext|>");
  await expect(page.locator("#tokens .tok").nth(3)).toHaveAttribute("title", /id 50256$/);
});

test("Chinese and Japanese text stays whole in the link and the prompt box", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ready(page);
  const prompt = "日本の首都は";
  await page.locator("#prompt").fill(prompt);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator("#run-info")).toContainText("tokens", { timeout: 60_000 });
  await expect.poll(() => linkPrompt(page), { timeout: 10_000 }).toBe(prompt);

  // Picking guesses one after another: the box always matches what the model reads, never a "\uFFFD" pair.
  for (let i = 0; i < 3; i++) {
    const n = await page.locator("#tokens .tok").count();
    await page.locator("#preds .pred").first().click();
    await expect(page.locator("#tokens .tok")).toHaveCount(n + 1, { timeout: 60_000 });
    await expect.poll(() => linkPrompt(page), { timeout: 10_000 }).toBe(await page.locator("#prompt").inputValue());
  }
  expect(await page.locator("#prompt").inputValue()).toMatch(/^日本の首都は/);
  expect(errors).toEqual([]);
});

test("walking the head grid with the arrow keys keeps working when the browser caps address updates", async ({ page }) => {
  await ready(page);
  // Count address writes, and refuse past 100 like Safari (SecurityError after 100 replaceState calls in 30 s).
  await page.evaluate(() => {
    const real = history.replaceState.bind(history);
    const w = window as unknown as { writes: number };
    w.writes = 0;
    history.replaceState = (...args: Parameters<History["replaceState"]>) => {
      if (++w.writes > 100) throw new DOMException("Attempt to use history.replaceState() more than 100 times per 30 seconds", "SecurityError");
      real(...args);
    };
  });
  const grid = page.locator("#grid");
  await grid.focus();
  // 240 key repeats, right then left: the pick sweeps across a row again and again.
  await page.evaluate(() => {
    const g = document.querySelector("#grid")!;
    for (let i = 0; i < 240; i++) g.dispatchEvent(new KeyboardEvent("keydown", { key: Math.floor(i / 11) % 2 ? "ArrowLeft" : "ArrowRight", bubbles: true }));
  });
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#grid-readout")).toHaveText(/^Layer 8, head \d+$/);
  const head = (await page.locator("#head").inputValue()).trim();
  await expect(page.locator("#grid-readout")).toHaveText(`Layer 8, head ${head}`);
  await expect.poll(() => page.evaluate(() => location.hash), { timeout: 5_000 }).toContain(`head=8.${head}`);
  expect(await page.evaluate(() => (window as unknown as { writes: number }).writes)).toBeLessThan(20);
});

test("no sideways scrolling on phones once the logit lens is filled", async ({ page }) => {
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await ready(page);
    await expect(page.locator("#lens tr")).toHaveCount(13, { timeout: 60_000 });
    // The lens table (bar column 9rem wide) used to widen its card and so the whole page by about 10 px.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
});
