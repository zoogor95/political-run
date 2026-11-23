import { expect, test } from "@playwright/test";

type HookWindow = { __game?: { ready: boolean; game: { state: { packId: string } } } };

test("choose India in setup: its leaders, 543 seats, rupees and 272 for a majority", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("new-solo").click();
  await page.getByTestId("map-in").click();
  await expect(page.getByTestId("map-in")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("setup")).toContainText("India · Parliamentary · 543 seats");
  await expect(page.getByTestId("pick-leader-you")).toHaveAttribute("data-leader", "rahul-gandhi");
  await page.getByTestId("start-match").click();
  await page.waitForFunction(() => Boolean((window as unknown as HookWindow).__game?.ready), null, { timeout: 30_000 });
  expect(await page.evaluate(() => (window as unknown as HookWindow).__game!.game.state.packId)).toBe("in");
  await expect(page.getByTestId("turn")).toContainText("India");
  await expect(page.locator(".topbar")).toContainText("272 FOR A MAJORITY");
  await expect(page.locator("body")).toContainText("₹");
});
