import { createServer, type Server } from "node:http";
import { expect, test, type Browser } from "@playwright/test";

/** The local game server Playwright starts (packages/server, wrangler dev), set up to ask a stand-in Discord on FAKE. */
const API = "http://127.0.0.1:8787";
const FAKE = 8789;

type FakeUser = { id: string; username: string; global_name: string };

/** A stand-in for Discord's own servers: a login code (the SDK stand-in's, or one a device is given) is a Discord user. */
function fakeDiscord(users: Record<string, FakeUser>, reject = false): Promise<{ server: Server; calls: string[] }> {
  const calls: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      calls.push(`${req.method} ${req.url}`);
      res.setHeader("content-type", "application/json");
      const form = new URLSearchParams(body);
      if (req.url === "/oauth2/token") {
        const code = form.get("code") ?? "";
        const ok = !reject && code in users && form.get("client_id") === "1234567890" && form.get("client_secret") === "e2e-secret";
        res.statusCode = ok ? 200 : 400;
        res.end(JSON.stringify(ok ? { access_token: `access-${code}` } : {}));
      } else if (req.url === "/users/@me" && req.headers.authorization?.startsWith("Bearer access-") && req.headers.authorization.slice(14) in users) {
        res.end(JSON.stringify(users[req.headers.authorization.slice(14)]));
      } else {
        res.statusCode = 404;
        res.end("{}");
      }
    });
  });
  return new Promise((resolve) => server.listen(FAKE, "127.0.0.1", () => resolve({ server, calls })));
}

/** A device that opens the game the way Discord does (frame_id, instance_id and platform in the address), with the SDK's stand-in. */
async function inDiscord(browser: Browser, as?: { code: string; instance: string }) {
  const context = await browser.newContext();
  await context.addInitScript(
    ([api, who]) => {
      localStorage.setItem("mm.apiUrl", api!);
      localStorage.setItem("mm.discordMock", "1");
      if (who) {
        const [code, instance] = who.split("|");
        localStorage.setItem("mm.discordCode", code!);
        localStorage.setItem("mm.discordInstance", instance!);
      }
    },
    [API, as ? `${as.code}|${as.instance}` : ""] as const,
  );
  return context.newPage();
}
const ACTIVITY = "/?frame_id=1&instance_id=2&platform=desktop";

test("opened inside Discord, the game signs the player in with their Discord account", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough: it needs the stand-in Discord's port");
  const id = `${Date.now()}0`; // a new Discord user each run, since the local database keeps its accounts
  const { server, calls } = await fakeDiscord({ mock_code: { id, username: "e2e_user", global_name: "Discord Tester" } });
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
  const { server } = await fakeDiscord({ mock_code: { id: `${Date.now()}1`, username: "x", global_name: "x" } }, true);
  try {
    const page = await inDiscord(browser);
    await page.goto(ACTIVITY);
    await expect(page.getByTestId("discord-failed")).toContainText("Discord didn't accept that sign-in");
    await expect(page.getByTestId("legal-note")).toContainText("By signing in with Discord you agree to the Terms and the Privacy Policy.");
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

test("everyone who opens the game in the same voice channel is taken to the host's match", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough: it needs the stand-in Discord's port");
  const run = Date.now();
  const instance = `i-${run}-e2e`;
  const { server } = await fakeDiscord({
    "code-alice": { id: `${run}2`, username: "alice", global_name: "Discord Alice" },
    "code-bob": { id: `${run}3`, username: "bob", global_name: "Discord Bob" },
  });
  try {
    // Alice opens the game first: the voice channel has no match yet, so she makes one.
    const alice = await inDiscord(browser, { code: "code-alice", instance });
    await alice.goto(ACTIVITY);
    await expect(alice.getByTestId("voice-empty")).toBeVisible();
    await alice.getByTestId("new-online").click();
    await alice.getByTestId("online-create").click();
    await alice.getByTestId("start-match").click();
    await expect(alice.getByTestId("lobby")).toBeVisible();
    const code = (await alice.getByTestId("invite-code").textContent())!;
    // Inside Discord there's no link to send: the voice channel is the invitation.
    await expect(alice.getByTestId("lobby-discord")).toBeVisible();
    await expect(alice.getByTestId("invite-link")).toHaveCount(0);
    // The address still carries what Discord opened the game with (the game used to put the invite code there).
    expect(alice.url()).toContain("frame_id=1");

    // Bob opens the game in the same voice channel and lands in Alice's lobby without typing anything.
    const bob = await inDiscord(browser, { code: "code-bob", instance });
    await bob.goto(ACTIVITY);
    await expect(bob.getByTestId("lobby")).toBeVisible();
    await expect(bob.getByTestId("invite-code")).toHaveText(code);

    // Back at the menu, the voice channel's card offers the match again.
    await bob.getByTestId("lobby-leave").click();
    await expect(bob.getByTestId("main-menu")).toBeVisible();
    await expect(bob.getByTestId("voice-match")).toContainText("match");
    await bob.getByTestId("voice-join").click();
    await expect(bob.getByTestId("invite-code")).toHaveText(code);

    // Another voice channel knows nothing about it.
    const elsewhere = await inDiscord(browser, { code: "code-bob", instance: `${instance}-other` });
    await elsewhere.goto(ACTIVITY);
    await expect(elsewhere.getByTestId("voice-empty")).toBeVisible();
  } finally {
    server.close();
  }
});
