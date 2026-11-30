import { expect, test } from "@playwright/test";

test("demo mode shows the full flow from URL to ready file", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Offline");

  await page.getByRole("button", { name: "Demo mode" }).click();
  await page.getByLabel("YouTube video or playlist link").fill("https://www.youtube.com/playlist?list=PL1234567890");
  await page.getByRole("button", { name: "Analyze link" }).click();

  await expect(page.getByText("Playlist found")).toBeVisible();
  await expect(page.getByText("3 selected")).toBeVisible();
  await page.getByRole("button", { name: /Start download/ }).click();

  await expect(page.getByLabel("Live processing log")).toBeVisible();
  await expect(page.getByText("worker", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ready to download" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Demo mode: this is a simulated result", { exact: false })).toBeVisible();
});

test("rejects an empty link", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Analyze link" })).toBeDisabled();
});
