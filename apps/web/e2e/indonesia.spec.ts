import { expect, test } from "@playwright/test";

type HookWindow = {
  __game?: { ready: boolean; game: { state: { packId: string } } };
  __board?: { boardId: string; ready: boolean; view: { piecePoint(id: string): { x: number; y: number }; app: { canvas: HTMLCanvasElement } } };
};

test("choose Indonesia in setup: its leaders, 580 seats, rupiah and 291 for a majority", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("new-solo").click();
  await page.getByTestId("map-id").click();
  await expect(page.getByTestId("map-id")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("setup")).toContainText("Indonesia · Parliamentary · 580 seats");
  await expect(page.getByTestId("pick-leader-you")).toHaveAttribute("data-leader", "prabowo-subianto");
  await page.getByTestId("start-match").click();
  await page.waitForFunction(() => Boolean((window as unknown as HookWindow).__game?.ready), null, { timeout: 30_000 });
  expect(await page.evaluate(() => (window as unknown as HookWindow).__game!.game.state.packId)).toBe("id");
  await expect(page.getByTestId("turn")).toContainText("Indonesia");
  await expect(page.locator(".topbar")).toContainText("291 FOR A MAJORITY");
  await expect(page.locator("body")).toContainText("Rp");
});

test("the Indonesia board puts West Java on screen, inside the board", async ({ page }) => {
  await page.goto("/?lab&board=id");
  await page.waitForFunction(() => { const h = (window as unknown as HookWindow).__board; return Boolean(h?.ready && h.boardId === "id"); }, null, { timeout: 30_000 });
  const inside = await page.evaluate(() => {
    const v = (window as unknown as HookWindow).__board!.view;
    const r = v.app.canvas.getBoundingClientRect();
    const p = v.piecePoint("jb");
    return r.width > 0 && r.height > 0 && p.x > 0 && p.y > 0 && p.x < r.width && p.y < r.height;
  });
  expect(inside).toBe(true);
});
