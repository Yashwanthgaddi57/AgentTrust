import { expect, test } from "@playwright/test";

test("homepage renders the headline and marketing navigation", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Your AI Agents Can Act.");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Make Sure They Act Safely.");
  await expect(page.getByRole("link", { name: "Start Building" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Explore Documentation/i }).first()).toBeVisible();

  await page.getByRole("link", { name: "Pricing", exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Pay for governance");
});

test("public playground evaluates a purchase against the real engine", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "$750 purchase" }).click();

  // This sentence only renders inside the result panel.
  await expect(page.getByText("Evaluated by the deterministic engine.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("REQUIRE_APPROVAL").first()).toBeVisible();
});

test("demo login reaches the authenticated dashboard", async ({ page }) => {
  await page.goto("/login");

  await page.getByRole("button", { name: /Explore the demo workspace/i }).click();
  await page.waitForURL("**/dashboard");

  await expect(page.getByRole("heading", { name: /Welcome back/i })).toBeVisible();
  await expect(page.getByText("Authorization requests", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Agents", exact: true })).toBeVisible();
});
