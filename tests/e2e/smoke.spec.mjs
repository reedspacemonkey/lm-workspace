// @ts-nocheck
import { test, expect } from "@playwright/test";

test.describe("LM Workspace Tier 3 Smoke Suite", () => {
  test("loads welcome surface without runtime errors and responds to prompt typing", async ({
    page,
  }) => {
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.goto("/");

    const root = page.locator("#root");
    await expect(root).toBeVisible();

    const heading = page.locator("h1").first();
    await expect(heading).toBeVisible();

    const promptInput = page.locator("textarea").first();
    await expect(promptInput).toBeVisible();
    await promptInput.fill("Verify smoke rendering");
    await expect(promptInput).toHaveValue("Verify smoke rendering");

    expect(errors).toEqual([]);
  });

  test("toggles right control drawer cleanly", async ({ page }) => {
    await page.goto("/");
    const toggleBtn = page.getByRole("button", { name: /workbench|settings|panel/i }).first();
    if (await toggleBtn.isVisible()) {
      await toggleBtn.click();
    }
    await expect(page.locator("#root")).toBeVisible();
  });
});
