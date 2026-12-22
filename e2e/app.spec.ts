import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Loads the real 129 MB model (from the local preview server) and runs it on the CPU.
test.setTimeout(180_000);

async function ready(page: Page, url = "/") {
  await page.goto(url);
  // A fresh page has an empty cache, so it asks before the download; a second visit in the same test loads from the cache without asking.
  const ask = page.locator("#download");
  await expect(ask.or(page.locator("#status-chip", { hasText: "Ready" })).first()).toBeVisible({ timeout: 30_000 });
  if (await ask.isVisible()) {
    await expect(page.locator("#status-text")).toContainText("129 MB download");
    await ask.click();
  }
  await expect(page.locator("#status-chip")).toHaveText("Ready", { timeout: 150_000 });
  await expect(page.locator("#preds li")).toHaveCount(10, { timeout: 60_000 });
}

test("predicts the indirect object and shows every head", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ready(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("#preds li").first()).toContainText("Mary");
  await expect(page.locator("#tokens .tok")).toHaveCount(14);

  // L9H9 (default) attends from " to" mostly to " Mary".
  await expect(page.locator("#attn-text .w").nth(1)).toHaveAttribute("title", /^\d+(\.\d)?% of L9H9/);

  // Click a head in the overview grid and the pickers follow.
  const grid = page.locator("#grid");
  // Re-measure on each try: late layout shifts (fonts, panels filling in) move the canvas after the first box.
  await expect(async () => {
    const box = (await grid.boundingBox())!;
    await grid.click({ position: { x: box.width - 4, y: box.height - 4 } });
    await expect(page.locator("#layer")).toHaveValue("11", { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await expect(page.locator("#head")).toHaveValue("11");
  // ...and arrow keys move the pick.
  await grid.focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#grid-readout")).toHaveText("Layer 10, head 10");
  await expect(page.locator("#layer")).toHaveValue("10");

  // Picking a prediction appends it and predicts again.
  await page.locator("#preds .pred").first().click();
  await expect(page.locator("#tokens .tok")).toHaveCount(15, { timeout: 60_000 });
  await expect(page.locator("#prompt")).toHaveValue(/drink to Mary$/);

  // Logit lens: one row per depth, ending on the final guess.
  await expect(page.locator("#lens tr")).toHaveCount(13, { timeout: 60_000 });

  // Switching off the name-mover heads knocks " Mary" off the top.
  await page.getByRole("button", { name: "Names" }).click();
  await expect(page.locator("#preds li").first()).toContainText("Mary", { timeout: 60_000 });
  await page.getByRole("button", { name: "Switch off name movers" }).click();
  await expect(page.locator("#run-info")).toContainText("with interventions", { timeout: 60_000 });
  await expect(page.locator("#preds li").first()).not.toContainText("Mary");
  await expect(page.locator("#ablated .hs-chip")).toHaveCount(3);
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator("#preds li").first()).toContainText("Mary", { timeout: 60_000 });

  // Presets run new prompts.
  await page.getByRole("button", { name: "Count" }).click();
  await expect(page.locator("#preds li").first()).toContainText("5", { timeout: 60_000 });
  expect(errors).toEqual([]);
});

test("keeps writing, side by side with interventions, and stops", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ready(page);
  await page.getByRole("button", { name: "Write 20 tokens" }).click();
  await expect(page.locator("#gen-info")).toHaveText(/^Done/, { timeout: 90_000 });
  await expect(page.locator(".gen__col")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Stop" })).toBeHidden();
  await expect(page.locator(".gen__new")).toHaveText(/^ Mary/);

  // Using it as the prompt runs the longer text.
  await page.getByRole("button", { name: "Use as prompt" }).click();
  await expect(page.locator("#tokens .tok")).not.toHaveCount(14, { timeout: 60_000 });
  await expect(page.locator(".gen__col")).toHaveCount(0);

  // With a head switched off, the untouched model writes alongside; Stop ends it early.
  await page.getByRole("button", { name: "Names" }).click();
  await expect(page.locator("#tokens .tok")).toHaveCount(14, { timeout: 60_000 });
  await page.getByRole("button", { name: "Switch off name movers" }).click();
  await expect(page.locator("#run-info")).toContainText("with interventions", { timeout: 60_000 });
  await page.getByRole("button", { name: "Write 20 tokens" }).click();
  await expect(page.locator(".gen__col h3")).toHaveText(["Original", "With your changes"]);
  await expect(page.locator(".gen__col--changed .gen__new")).not.toBeEmpty({ timeout: 60_000 });
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator("#gen-info")).toHaveText("Stopped.", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Write 20 tokens" })).toBeEnabled();
  expect(errors).toEqual([]);
});

test("finds the known induction heads", async ({ page }) => {
  await ready(page);
  const induction = page.getByRole("group", { name: "Induction heads" });
  await page.getByRole("button", { name: "Find induction heads" }).click();
  await expect(page.locator("#tokens .tok")).toHaveCount(18, { timeout: 60_000 });
  // Induction heads reported for GPT-2 small (Olsson et al. 2022 and follow-ups).
  const known = ["5:1", "5:5", "6:9", "7:2", "7:10"];
  const found = await induction.locator("[data-head]").evaluateAll((bs) => bs.map((b) => (b as HTMLElement).dataset.head!));
  expect(found.filter((h) => known.includes(h)).length).toBeGreaterThanOrEqual(2);
  await induction.locator("[data-head]").first().click();
  await expect(page.locator("#layer")).toHaveValue(found[0].split(":")[0]);
  await expect(induction.locator("[data-head]").first()).toHaveAttribute("aria-pressed", "true");
});

test("a link restores the prompt, interventions and picked head", async ({ page }) => {
  await ready(page, "/#p=1%2C+2%2C+3%2C+4%2C&off=9.6,10.0&to=Love&from=Hate&at=6&x=4&head=5.1");
  await expect(page.locator("#prompt")).toHaveValue("1, 2, 3, 4,");
  await expect(page.locator("#ablated .hs-chip")).toHaveCount(2);
  await expect(page.locator("#steer-alpha-out")).toHaveText("4");
  await expect(page.locator("#layer")).toHaveValue("5");
  await expect(page.locator("#run-info")).toContainText("with interventions");

  // The address follows what is on screen.
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator("#run-info")).toContainText("with interventions", { timeout: 60_000 }); // steering is still on
  await expect(page).not.toHaveURL(/off=/);
  await expect(page).toHaveURL(/head=5\.1/);
  await expect(page.getByRole("button", { name: "Copy link" })).toBeEnabled();

  // Malformed links fall back to defaults without errors.
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ready(page, "/#p=%E0%A4%A&off=%&head=99.99");
  expect(errors).toEqual([]);
});

test("asks before downloading the model", async ({ page }) => {
  const chunks: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/model/chunks/")) chunks.push(r.url());
  });
  await page.goto("/");
  await expect(page.locator("#status-chip")).toHaveText("Download needed");
  await expect(page.locator("#download")).toHaveText("Download 129 MB");
  await page.waitForTimeout(1000);
  expect(chunks).toEqual([]);
  // The empty panels say what they are waiting for.
  await expect(page.locator("#preds .empty")).toHaveText("Download the model above to start.");
});

test("explains each panel in plain words", async ({ page }) => {
  await ready(page);
  await expect(page.locator("#pred-summary")).toContainText("top guess is “·Mary”");
  await expect(page.locator("#attn-summary")).toContainText("From “·to”, L9H9 looks mostly at “·Mary”");
  await expect(page.locator("#lens-summary")).toContainText("“·Mary”", { timeout: 60_000 });
  await expect(page.locator("#preds .pred").first()).toHaveAccessibleName(/^Add ·Mary\s*\d+%$/);

  // The zoomed head takes the keyboard too: up picks the token before.
  await page.locator("#heat").focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#tokens .tok").nth(12)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#attn-summary")).toContainText("From “·drink”");

  // With heads switched off, the summary says what the untouched model would have picked.
  await page.getByRole("button", { name: "Switch off name movers" }).click();
  await expect(page.locator("#pred-summary")).toContainText("Without your changes it would have picked “·Mary”", { timeout: 60_000 });
  // Each guess is read as what is on screen, then its change in words.
  await expect(page.locator("#preds .pred").first()).toHaveAccessibleName(/^Add ·\S+\s*\d+(\.\d)?%\s*, (up|down) [\d.]+ points from \d+(\.\d)?%$/);
});

test("remembers a folded intro and keeps the saved theme", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Light theme" }).click();
  const intro = page.locator("#intro");
  await expect(intro).toHaveAttribute("open", "");
  await intro.locator("summary").click();
  await expect(intro).not.toHaveAttribute("open", "");
  await page.reload();
  await expect(page.locator("#intro")).not.toHaveAttribute("open", "");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => [localStorage.getItem("theme"), localStorage.getItem("llmm.intro")])).toEqual(["light", "closed"]);
});

test("theme toggle and credits", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByText("Made by")).toBeAttached();
  await expect(page.locator(".creator__blurb")).toContainText("LLM Microscope");
});

for (const theme of ["dark", "light"] as const) {
  test(`axe clean (${theme})`, async ({ page }) => {
    await ready(page);
    await expect(page.locator("#lens tr")).toHaveCount(13, { timeout: 60_000 });
    if (theme === "light") await page.getByRole("button", { name: "Light theme" }).click();
    // Include the intervention states (deltas, pressed toggle, chips).
    await page.locator("#ablate-toggle").click();
    await expect(page.locator("#run-info")).toContainText("with interventions", { timeout: 60_000 });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}
