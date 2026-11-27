import { createServer, type Server } from "node:http";
import { expect, test, type Browser } from "@playwright/test";

/** The local game server Playwright starts (packages/server, wrangler dev), set up to ask a stand-in Discord on FAKE. */
const API = "http://127.0.0.1:8787";
const FAKE = 8789;

/** A stand-in for Discord's own servers: accepts the SDK stand-in's login code with the test application's secret. */
function fakeDiscord(user: { id: string; username: string; global_name: string }, reject = false): Promise<{ server: Server; calls: string[] }> {
  const calls: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      calls.push(`${req.method} ${req.url}`);
      res.setHeader("content-type", "application/json");
      const form = new URLSearchParams(body);
      if (req.url === "/oauth2/token") {
        const ok = !reject && form.get("code") === "mock_code" && form.get("client_id") === "1234567890" && form.get("client_secret") === "e2e-secret";
        res.statusCode = ok ? 200 : 400;
        res.end(JSON.stringify(ok ? { access_token: "e2e-access" } : {}));
      } else if (req.url === "/users/@me" && req.headers.authorization === "Bearer e2e-access") {
        res.end(JSON.stringify(user));
      } else {
        res.statusCode = 404;
        res.end("{}");
      }
    });
  });
  return new Promise((resolve) => server.listen(FAKE, "127.0.0.1", () => resolve({ server, calls })));
}

/** A device that opens the game the way Discord does (frame_id, instance_id and platform in the address), with the SDK's stand-in. */
async function inDiscord(browser: Browser) {
  const context = await browser.newContext();
  await context.addInitScript((api) => {
    localStorage.setItem("mm.apiUrl", api);
    localStorage.setItem("mm.discordMock", "1");
  }, API);
  return context.newPage();
}
const ACTIVITY = "/?frame_id=1&instance_id=2&platform=desktop";

test("opened inside Discord, the game signs the player in with their Discord account", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough: it needs the stand-in Discord's port");
  const id = `${Date.now()}0`; // a new Discord user each run, since the local database keeps its accounts
  const { server, calls } = await fakeDiscord({ id, username: "e2e_user", global_name: "Discord Tester" });
  try {
    const page = await inDiscord(browser);
    await page.goto(ACTIVITY);
    await expect(page.getByTestId("main-menu")).toBeVisible();
    expect(calls).toEqual(["POST /oauth2/token", "GET /users/@me"]);

    // The profile is the Discord account: its name, no sign-out, no username and password to make.
    await page.getByTestId("open-profile").click();
    await expect(page.getByTestId("backup-status")).toContainText("Signed in with Discord");
    await expect(page.getByTestId("account-discord")).toBeVisible();
    await expect(page.getByTestId("backup-stop")).toHaveCount(0);
    await expect(page.getByTestId("open-login")).toHaveCount(0);
    await expect(page.getByLabel("Your name")).toHaveValue("Discord Tester");

    // The game now has a session: it's the account the server made for that Discord user.
    const me = async () =>
      page.evaluate(async (api) => {
        const saved = JSON.parse(localStorage.getItem("mm.cloud.v1")!) as { token: string; via?: string };
        const res = await fetch(`${api}/api/me`, { headers: { authorization: `Bearer ${saved.token}` } });
        return { via: saved.via, account: ((await res.json()) as { account: { id: string; displayName: string } }).account };
      }, API);
    const first = await me();
    expect(first.via).toBe("discord");
    expect(first.account.displayName).toBe("Discord Tester");

    // Opening it again signs the same Discord user into the same account.
    await page.goto(ACTIVITY);
    await expect(page.getByTestId("main-menu")).toBeVisible();
    expect((await me()).account.id).toBe(first.account.id);
  } finally {
    server.close();
  }
});

test("when Discord won't sign the player in, they can try again or play without signing in", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough: it needs the stand-in Discord's port");
  const { server } = await fakeDiscord({ id: `${Date.now()}1`, username: "x", global_name: "x" }, true);
  try {
    const page = await inDiscord(browser);
    await page.goto(ACTIVITY);
    await expect(page.getByTestId("discord-failed")).toContainText("Discord didn't accept that sign-in");
    await expect(page.getByTestId("main-menu")).toHaveCount(0);
    await page.getByTestId("discord-retry").click();
    await expect(page.getByTestId("discord-failed")).toBeVisible();
    await page.getByTestId("discord-offline").click();
    await expect(page.getByTestId("main-menu")).toBeVisible();
  } finally {
    server.close();
  }
});

test("outside Discord nothing changes: no sign-in screen, no Discord calls", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("main-menu")).toBeVisible();
  await expect(page.getByTestId("discord-boot")).toHaveCount(0);
});
