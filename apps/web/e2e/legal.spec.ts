import { expect, test } from "@playwright/test";

const SITE = "https://majority-map.muhammademadk.workers.dev";

test("the Terms and the Privacy Policy are plain pages that link to each other", async ({ page }) => {
  await page.goto("/terms.html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Majority Map Terms of Service");
  await expect(page.getByRole("heading", { name: "6. Fiction, satire and real people" })).toBeVisible();
  await expect(page.locator("main a[href='/privacy']").first()).toBeVisible();
  await page.goto("/privacy.html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Majority Map Privacy Policy");
  await expect(page.getByRole("heading", { name: "6. How long we keep it" })).toBeVisible();
  await expect(page.locator("main a[href='/terms']").first()).toBeVisible();
  // Nothing in the page needs the game to run.
  await expect(page.getByTestId("main-menu")).toHaveCount(0);
});

test("the main menu links to both pages", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("link-terms")).toHaveAttribute("href", `${SITE}/terms`);
  await expect(page.getByTestId("link-privacy")).toHaveAttribute("href", `${SITE}/privacy`);
});

test("every screen that makes or signs in to an account says that continuing means agreeing", async ({ page }) => {
  await page.goto("/");
  // Backing the profile up creates an online account.
  await page.getByTestId("open-profile").click();
  await expect(page.getByTestId("backup").getByTestId("legal-note")).toContainText("By backing up your profile online you agree to the Terms and the Privacy Policy.");
  await expect(page.getByTestId("note-terms")).toHaveAttribute("href", `${SITE}/terms`);
  await expect(page.getByTestId("note-privacy")).toHaveAttribute("href", `${SITE}/privacy`);
  // So does signing in or making a username and password.
  await page.getByTestId("open-login").click();
  await expect(page.getByTestId("login").getByTestId("legal-note")).toContainText("By signing in you agree");
  await page.getByTestId("login-tab-register").click();
  await expect(page.getByTestId("login").getByTestId("legal-note")).toContainText("By creating an account you agree");
});
