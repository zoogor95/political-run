import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handle, type Env } from "../src/api.js";

/** A fresh local D1 database (Miniflare) with every migration applied, as on Cloudflare. */
async function freshEnv(): Promise<{ env: Env; mf: Miniflare }> {
  const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response(\"\") } }", d1Databases: ["DB"] });
  const db = (await mf.getD1Database("DB")) as unknown as D1Database;
  const dir = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(dir).sort()) {
    const sql = readFileSync(new URL(file, dir), "utf8")
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n");
    for (const stmt of sql.split(";").map((s) => s.trim()).filter(Boolean)) await db.prepare(stmt).run();
  }
  return { env: { DB: db, ALLOWED_ORIGINS: "https://majoritymap.example" }, mf };
}

const KEY = "k".repeat(43);
const T0 = 1_800_000_000_000;

let env: Env;
let mf: Miniflare;
beforeEach(async () => ({ env, mf } = await freshEnv()));
afterEach(async () => mf?.dispose());

async function call(method: string, path: string, opts: { token?: string; body?: unknown; now?: number; origin?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.origin) headers.origin = opts.origin;
  const req = new Request(`https://api.example${path}`, { method, headers, ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}) });
  const res = await handle(req, env, opts.now ?? T0);
  // Responses are read loosely here; the API's own code checks their shape.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, headers: res.headers, data: (res.status === 204 ? null : await res.json()) as Record<string, any> };
}

const signIn = (key = KEY, extra: Record<string, unknown> = {}) => call("POST", "/api/accounts/device", { body: { key, ...extra } });

describe("device accounts", () => {
  it("creates an account the first time and signs the same account in after, as a recovery code does", async () => {
    const first = await signIn(KEY, { displayName: "Zoogor" });
    expect(first.status).toBe(201);
    expect(first.data.created).toBe(true);
    expect(first.data.account.displayName).toBe("Zoogor");
    expect(first.data.account.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/); // UUIDv7
    const again = await signIn(KEY);
    expect(again.status).toBe(200);
    expect(again.data.created).toBe(false);
    expect(again.data.account.id).toBe(first.data.account.id);
    expect(again.data.token).not.toBe(first.data.token); // a new session for the new device
    const other = await signIn("z".repeat(43));
    expect(other.data.account.id).not.toBe(first.data.account.id);
    expect(other.data.account.displayName).toMatch(/^Player \d{4}$/);
  });

  it("stores only hashes of the device key and the session token", async () => {
    const { data } = await signIn();
    const idRow = await env.DB.prepare("SELECT provider_user_id FROM identities").first<{ provider_user_id: string }>();
    const sRow = await env.DB.prepare("SELECT token_hash FROM sessions").first<{ token_hash: string }>();
    expect(idRow!.provider_user_id).not.toContain(KEY);
    expect(idRow!.provider_user_id).toMatch(/^[0-9a-f]{64}$/);
    expect(sRow!.token_hash).not.toBe(data.token);
  });

  it("restores only an account that exists when asked not to create one", async () => {
    expect((await signIn(KEY, { create: false })).status).toBe(404);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first("n")).toBe(0);
    const first = await signIn();
    const back = await signIn(KEY, { create: false });
    expect(back.status).toBe(200);
    expect(back.data.account.id).toBe(first.data.account.id);
  });

  it("refuses short or malformed keys", async () => {
    expect((await signIn("short")).status).toBe(400);
    expect((await signIn("!".repeat(50))).status).toBe(400);
    expect((await call("POST", "/api/accounts/device", { body: { displayName: "x" } })).data.error.code).toBe("bad_key");
  });
});

describe("the profile", () => {
  it("needs a valid session", async () => {
    expect((await call("GET", "/api/me")).status).toBe(401);
    expect((await call("GET", "/api/me", { token: "nope" })).status).toBe(401);
  });

  it("keeps name, home region, settings, party, stats and achievements, and gives them back on another device", async () => {
    const { data } = await signIn();
    const token = data.token as string;
    expect((await call("PUT", "/api/me", { token, body: { displayName: "  The   Zoogor ", homeCountry: "pk", homeRegion: "Lahore" } })).data.account).toMatchObject({
      displayName: "The Zoogor",
      homeCountry: "PK",
      homeRegion: "Lahore",
    });
    await call("PUT", "/api/me/settings", { token, body: { settings: { music: 0.4, showTicker: false } } });
    await call("PUT", "/api/me/party", { token, body: { name: "Zoogor Party", color: "#6A3FC8", emblem: "owl" } });
    await call("PUT", "/api/me/stats", { token, body: { stats: { matches: 3, wins: 1 } } });
    await call("POST", "/api/me/achievements", { token, body: { achievements: [{ code: "first-win", unlockedAt: T0 - 5000 }, { code: "majority" }] } });
    // Achievements only add up, keeping the earliest unlock time.
    await call("POST", "/api/me/achievements", { token, body: { achievements: [{ code: "first-win", unlockedAt: T0 - 1000 }] } });

    const restored = await signIn(); // a reinstall: the recovery code signs the same account in
    expect(restored.data).toMatchObject({
      created: false,
      settings: { music: 0.4, showTicker: false },
      party: { name: "Zoogor Party", color: "#6a3fc8", emblem: "owl" },
      stats: { matches: 3, wins: 1 },
      achievements: [
        { code: "first-win", unlockedAt: T0 - 5000 },
        { code: "majority", unlockedAt: T0 },
      ],
    });
  });

  it("checks what it stores", async () => {
    const { data } = await signIn();
    const token = data.token as string;
    expect((await call("PUT", "/api/me", { token, body: { displayName: "" } })).status).toBe(400);
    expect((await call("PUT", "/api/me", { token, body: { displayName: "x".repeat(29) } })).status).toBe(400);
    expect((await call("PUT", "/api/me/party", { token, body: { name: "A", color: "red", emblem: "owl" } })).status).toBe(400);
    expect((await call("PUT", "/api/me/settings", { token, body: { settings: [1, 2] } })).status).toBe(400);
    expect((await call("PUT", "/api/me/stats", { token, body: { stats: { blob: "x".repeat(20_000) } } })).status).toBe(413);
    expect((await call("POST", "/api/me/achievements", { token, body: { achievements: [{ code: "Bad Code" }] } })).status).toBe(400);
  });
});

describe("sessions and deletion", () => {
  it("ends a session on sign-out and when it expires, and extends one in use", async () => {
    const { data } = await signIn();
    const token = data.token as string;
    const day = 24 * 60 * 60 * 1000;
    // Used on day 100 (under 90 days left): extended to day 280.
    expect((await call("GET", "/api/me", { token, now: T0 + 100 * day })).status).toBe(200);
    expect((await call("GET", "/api/me", { token, now: T0 + 250 * day })).status).toBe(200);
    expect((await call("GET", "/api/me", { token, now: T0 + 500 * day })).status).toBe(401);
    const fresh = (await signIn()).data.token as string;
    expect((await call("POST", "/api/sessions/end", { token: fresh })).status).toBe(200);
    expect((await call("GET", "/api/me", { token: fresh })).status).toBe(401);
  });

  it("deletes an account: the profile goes, the device key no longer signs it in, and the row is anonymized", async () => {
    const { data } = await signIn(KEY, { displayName: "Zoogor" });
    const token = data.token as string;
    await call("PUT", "/api/me/settings", { token, body: { settings: { music: 1 } } });
    expect((await call("DELETE", "/api/me", { token })).status).toBe(200);
    expect((await call("GET", "/api/me", { token })).status).toBe(401);
    const row = await env.DB.prepare("SELECT display_name, status FROM accounts").first<{ display_name: string; status: string }>();
    expect(row).toEqual({ display_name: "Deleted player", status: "deleted" });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM account_settings").first("n")).toBe(0);
    const again = await signIn();
    expect(again.data.created).toBe(true); // the old key is no longer linked to anything
  });
});

describe("the web", () => {
  it("answers the game's own sites and localhost, not others", async () => {
    const ok = await call("GET", "/api/health", { origin: "https://majoritymap.example" });
    expect(ok.headers.get("access-control-allow-origin")).toBe("https://majoritymap.example");
    expect((await call("GET", "/api/health", { origin: "http://localhost:5173" })).headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect((await call("GET", "/api/health", { origin: "https://evil.example" })).headers.get("access-control-allow-origin")).toBeNull();
    expect((await call("OPTIONS", "/api/me", { origin: "https://majoritymap.example" })).status).toBe(204);
    expect((await call("GET", "/api/nowhere")).status).toBe(404);
  });

  it("answers any site when the allowed origins are *", async () => {
    env = { ...env, ALLOWED_ORIGINS: "*" };
    expect((await call("GET", "/api/health", { origin: "https://anywhere.example" })).headers.get("access-control-allow-origin")).toBe("https://anywhere.example");
  });
});

describe("ongoing matches", () => {
  it("lists the player's lobbies and matches, their move first, and recent results, but not other people's", async () => {
    const me = await signIn(KEY, { displayName: "Me" });
    const other = await signIn("o".repeat(43), { displayName: "Other" });
    const myId = me.data.account.id as string;
    const otherId = other.data.account.id as string;
    const day = 24 * 60 * 60 * 1000;
    const match = (id: string, code: string, status: string, by: string, createdAt: number, finishedAt: number | null = null) =>
      env.DB.prepare("INSERT INTO matches (id, mode, game_type, map_pack_id, content_version, engine_version, seed, status, invite_code, created_by, created_at, finished_at) VALUES (?, 'private', 'parliamentary', 'uk', '1', '1', 1, ?, ?, ?, ?, ?)")
        .bind(id, status, code, by, createdAt, finishedAt)
        .run();
    const seat = (matchId: string, n: number, account: string | null, waiting: number) =>
      env.DB.prepare("INSERT INTO match_seats (match_id, seat, account_id, candidate_kind, candidate_ref, party_name, party_color, party_emblem, waiting) VALUES (?, ?, ?, 'roster', 'x', ?, ?, ?, ?)")
        .bind(matchId, n, account, `Party ${n}`, `#00000${n}`, `e${n}`, waiting)
        .run();
    await match("m1", "AAAAAA", "lobby", myId, T0 - 1000);
    await match("m2", "BBBBBB", "active", otherId, T0 - 2000);
    await seat("m2", 0, otherId, 0);
    await seat("m2", 1, myId, 1);
    await match("m3", "CCCCCC", "finished", myId, T0 - 10 * day, T0 - day);
    await seat("m3", 0, myId, 0);
    await match("m4", "DDDDDD", "finished", myId, T0 - 20 * day, T0 - 10 * day);
    await seat("m4", 0, myId, 0);
    await match("m5", "EEEEEE", "lobby", otherId, T0);

    const { data } = await call("GET", "/api/matches/mine", { token: me.data.token as string });
    expect(data.matches.map((m: { code: string }) => m.code)).toEqual(["BBBBBB", "AAAAAA", "CCCCCC"]);
    expect(data.matches[0]).toMatchObject({ yourMove: true, status: "active", party: "Party 1", people: 2 });
    expect(data.matches[1]).toMatchObject({ yourMove: false, status: "lobby" });
    expect((await call("GET", "/api/matches/mine")).status).toBe(401);
  });
});

describe("push notifications", () => {
  const sub = (n: number) => ({ endpoint: `https://push.example/send/${n}`, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } });

  it("gives out the public key only where push is set up", async () => {
    expect((await call("GET", "/api/push/key")).status).toBe(404);
    env.VAPID_PUBLIC_KEY = "P".repeat(87);
    env.VAPID_PRIVATE_KEY = "d".repeat(43);
    expect((await call("GET", "/api/push/key")).data).toEqual({ publicKey: "P".repeat(87) });
  });

  it("stores a device's subscription for its account, once, and removes it on request", async () => {
    const { data } = await signIn();
    expect((await call("POST", "/api/push", { body: sub(1) })).status).toBe(401);
    expect((await call("POST", "/api/push", { token: data.token, body: { endpoint: "http://insecure.example", keys: sub(1).keys } })).status).toBe(400);
    expect((await call("POST", "/api/push", { token: data.token, body: sub(1) })).status).toBe(204);
    expect((await call("POST", "/api/push", { token: data.token, body: sub(1) })).status).toBe(204); // again: still one row
    const rows = await env.DB.prepare("SELECT account_id FROM push_subscriptions").all<{ account_id: string }>();
    expect(rows.results).toEqual([{ account_id: data.account.id }]);
    expect((await call("DELETE", "/api/push", { token: data.token, body: { endpoint: sub(1).endpoint } })).status).toBe(204);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM push_subscriptions").first<{ n: number }>())!.n).toBe(0);
  });

  it("sends to every device of the accounts, and forgets subscriptions the push service says are gone", async () => {
    const { data } = await signIn();
    await call("POST", "/api/push", { token: data.token, body: sub(1) });
    await call("POST", "/api/push", { token: data.token, body: sub(2) });
    // Real keys, so the messages can be encrypted and signed.
    const { createECDH } = await import("node:crypto");
    const { b64url } = await import("../src/webpush.js");
    const browser = createECDH("prime256v1");
    browser.generateKeys();
    await env.DB.prepare("UPDATE push_subscriptions SET p256dh = ?, auth = ?").bind(b64url(browser.getPublicKey()), b64url(new Uint8Array(16).fill(7))).run();
    const vapid = createECDH("prime256v1");
    vapid.generateKeys();
    env.VAPID_PUBLIC_KEY = b64url(vapid.getPublicKey());
    env.VAPID_PRIVATE_KEY = b64url(vapid.getPrivateKey());
    const seen: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      seen.push(`${url} ${(init.headers as Record<string, string>)["content-encoding"]}`);
      return new Response(null, { status: url.endsWith("/2") ? 410 : 201 });
    }) as typeof fetch;
    try {
      const { notifyAccounts } = await import("../src/push.js");
      const sent = await notifyAccounts(env, [data.account.id], { title: "Majority Map", body: "Turn 2 is in. Your move!", url: "https://game.example/?join=ABC123", tag: "mm-ABC123" });
      expect(sent).toBe(1);
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(seen.sort()).toEqual(["https://push.example/send/1 aes128gcm", "https://push.example/send/2 aes128gcm"]);
    const left = await env.DB.prepare("SELECT endpoint FROM push_subscriptions").all<{ endpoint: string }>();
    expect(left.results).toEqual([{ endpoint: "https://push.example/send/1" }]);
  });
});

describe("ranked results", () => {
  it("moves both players' ratings for the map and season, and scores their leaders", async () => {
    const { newQuickRoom, quickSetup } = await import("../src/room.js");
    const { recordRanked } = await import("../src/quick.js");
    const a = (await signIn("a".repeat(43))).data;
    const b = (await signIn("b".repeat(43))).data;
    const people = [
      { accountId: a.account.id, name: "Ali" },
      { accountId: b.account.id, name: "Sam" },
    ];
    const setup = quickSetup("uk", people, true, 3);
    const room = newQuickRoom("RANK01", "m-r", setup, people, 3, T0);
    const result = { ranking: ["p2", "p1"] } as unknown as import("@majority-map/core").ElectionResult;
    const changes = await recordRanked(env, room, result, Date.UTC(2026, 10, 14));
    expect(changes).toEqual({ p2: 16, p1: -16 });
    const rows = await env.DB.prepare("SELECT account_id, season_id, map_pack_id, rating, games, wins FROM ratings ORDER BY rating DESC").all();
    expect(rows.results).toEqual([
      { account_id: b.account.id, season_id: "2026-Q4", map_pack_id: "uk", rating: 1016, games: 1, wins: 1 },
      { account_id: a.account.id, season_id: "2026-Q4", map_pack_id: "uk", rating: 984, games: 1, wins: 0 },
    ]);
    // A second ranked match builds on those ratings.
    await recordRanked(env, room, { ranking: ["p1", "p2"] } as unknown as import("@majority-map/core").ElectionResult, Date.UTC(2026, 10, 15));
    const again = await env.DB.prepare("SELECT rating, games FROM ratings WHERE account_id = ?").bind(a.account.id).first();
    expect(again).toEqual({ rating: 1001, games: 2 });
    const leader = await env.DB.prepare("SELECT candidate_ref, games, wins, score FROM candidate_stats WHERE account_id = ?").bind(b.account.id).first();
    expect(leader).toMatchObject({ candidate_ref: setup.seats[1]!.leaderId, games: 2, wins: 1, score: 1 });
    const me = await call("GET", "/api/ratings/me", { token: a.token, now: Date.UTC(2026, 10, 16) });
    expect(me.data.ratings).toEqual([{ map: "uk", rating: 1001, games: 2, wins: 1 }]);
  });
});

describe("leaderboards", () => {
  it("ranks players by rating for a map and season, marks you, and ranks leaders by score", async () => {
    const a = (await signIn("a".repeat(43), { displayName: "Ali" })).data;
    const b = (await signIn("b".repeat(43), { displayName: "Sam" })).data;
    const now = Date.UTC(2026, 10, 14);
    await env.DB.prepare("INSERT INTO seasons (id, name, starts_at, ends_at) VALUES ('2026-Q4','Season 2026 Q4',0,1)").run();
    for (const [acc, r, w] of [[a.account.id, 1020, 3], [b.account.id, 1050, 5]] as const) {
      await env.DB.prepare("INSERT INTO ratings (account_id, season_id, map_pack_id, rating, games, wins, updated_at) VALUES (?, '2026-Q4', 'uk', ?, 12, ?, 0)").bind(acc, r, w).run();
      await env.DB.prepare("INSERT INTO candidate_stats (account_id, season_id, map_pack_id, candidate_ref, games, wins, score) VALUES (?, '2026-Q4', 'uk', 'keir-starmer', 6, ?, ?)").bind(acc, w, w * 2).run();
    }
    const board = await call("GET", "/api/leaderboard?map=uk", { token: a.token, now });
    expect(board.data.rows).toEqual([
      { rank: 1, name: "Sam", rating: 1050, games: 12, wins: 5, you: false },
      { rank: 2, name: "Ali", rating: 1020, games: 12, wins: 3, you: true },
    ]);
    expect((await call("GET", "/api/leaderboard?map=xx", { now })).status).toBe(400);
    expect((await call("GET", "/api/leaderboard?map=pk", { now })).data.rows).toEqual([]);
    // One home region per person, where they live: a country and a region of it. It filters the board for that country's map.
    const put = (token: string, body: unknown) => call("PUT", "/api/me/home", { token, now, body });
    expect((await put(a.token, { country: "XX", region: "nw" })).status).toBe(400);
    expect((await put(a.token, { country: "GB", region: "zz" })).status).toBe(400);
    expect((await put(a.token, { country: "GB", region: "lahore" })).status).toBe(400); // a region of another country
    expect((await put(a.token, { country: "GB", region: "nw" })).status).toBe(200);
    expect((await put(b.token, { country: "GB", region: "lon" })).status).toBe(200);
    expect((await call("GET", "/api/ratings/me", { token: a.token, now })).data.home).toEqual({ country: "GB", region: "nw" });
    expect((await call("GET", "/api/me", { token: a.token, now })).data.account).toMatchObject({ homeCountry: "GB", homeRegion: "nw" });
    const nw = await call("GET", "/api/leaderboard?map=uk&region=nw", { token: a.token, now });
    expect(nw.data).toMatchObject({ region: "nw", rows: [{ rank: 1, name: "Ali", you: true }] });
    expect((await call("GET", "/api/leaderboard?map=uk&region=zz", { now })).status).toBe(400);
    // Living in Britain doesn't put anyone on Pakistan's regional boards, and the country alone (no region) is allowed.
    expect((await call("GET", "/api/leaderboard?map=pk&region=lahore", { now })).data.rows).toEqual([]);
    expect((await put(a.token, { country: "GB" })).status).toBe(200);
    expect((await call("GET", "/api/ratings/me", { token: a.token, now })).data.home).toEqual({ country: "GB", region: null });
    expect((await call("GET", "/api/leaderboard?map=uk&region=nw", { now })).data.rows).toEqual([]);
    // Country boards: players who live in that country, with your standing on the board. Any country will do, not only the maps'.
    const gb = await call("GET", "/api/leaderboard?map=uk&country=gb", { token: a.token, now });
    expect(gb.data).toMatchObject({ country: "GB", standing: { rank: 2, of: 2, rating: 1020 }, rows: [{ rank: 1, name: "Sam" }, { rank: 2, name: "Ali", you: true }] });
    expect((await put(a.token, { country: "RU", region: "nw" })).status).toBe(400); // no regions outside the map countries
    expect((await put(a.token, { country: "RU" })).status).toBe(200);
    const ru = await call("GET", "/api/leaderboard?map=uk&country=RU", { token: a.token, now });
    expect(ru.data).toMatchObject({ country: "RU", standing: { rank: 1, of: 1 }, rows: [{ rank: 1, name: "Ali", you: true }] });
    expect((await call("GET", "/api/leaderboard?map=uk&country=GB", { token: a.token, now })).data).toMatchObject({ standing: null, rows: [{ name: "Sam" }] });
    expect((await call("GET", "/api/leaderboard?map=uk&country=ZZ", { now })).status).toBe(400);
    expect((await call("GET", "/api/leaderboard?map=id&country=ID", { now })).status).toBe(200);
    expect((await call("GET", "/api/leaderboard?map=uk&country=RU&region=nw", { now })).status).toBe(400);
    expect((await put(a.token, { country: null })).status).toBe(200);
    expect((await call("GET", "/api/ratings/me", { token: a.token, now })).data.home).toEqual({ country: null, region: null });
    // Ten ranked games on the map before a player is ranked: with fewer they are off the board and told how many they have.
    await env.DB.prepare("UPDATE ratings SET games = 9 WHERE account_id = ?").bind(a.account.id).run();
    const few = await call("GET", "/api/leaderboard?map=uk", { token: a.token, now });
    expect(few.data).toMatchObject({ minGames: 10, standing: null, provisional: { games: 9 }, rows: [{ rank: 1, name: "Sam" }] });
    expect(few.data.rows).toHaveLength(1);
    const cands = await call("GET", "/api/leaderboard?map=uk&board=candidates", { now });
    expect(cands.data.rows).toEqual([{ candidate: "keir-starmer", games: 12, wins: 8, score: 16, players: 2 }]);
  });
});

describe("tournaments", () => {
  /** Stand-in match rooms: starting one succeeds, which is all the runner needs from it. */
  const fakeRooms = () => ({ idFromName: (n: string) => n, get: () => ({ fetch: async () => new Response(null, { status: 204 }) }) }) as unknown as DurableObjectNamespace;

  /** Finishes every unfinished table match of the cup's current round, the first-listed person winning each. */
  async function finishRound(id: string) {
    const rows = await env.DB.prepare("SELECT match_id, players FROM tournament_tables WHERE tournament_id = ? AND winner_account_id IS NULL").bind(id).all<{ match_id: string; players: string }>();
    for (const r of rows.results) {
      const ids = JSON.parse(r.players) as string[];
      for (const [i, acc] of ids.entries()) {
        await env.DB.prepare("INSERT INTO match_seats (match_id, seat, account_id, candidate_kind, candidate_ref, party_name, final_rank) VALUES (?, ?, ?, 'roster', 'x', 'P', ?)").bind(r.match_id, i, acc, i + 1).run();
      }
      await env.DB.prepare("UPDATE matches SET status = 'finished' WHERE id = ?").bind(r.match_id).run();
    }
  }

  it("plays a cup from sign-up to champion: sign-up, round one tables, winners into the final, ranks", async () => {
    const { runTournaments } = await import("../src/tournaments-run.js");
    env.MATCHES = fakeRooms();
    const jan = Date.UTC(2027, 0, 3);
    await runTournaments(env, jan);
    const list = await call("GET", "/api/tournaments", { now: jan });
    expect(list.data.tournaments.map((t: { id: string; status: string }) => `${t.id}:${t.status}`).sort()).toEqual(["id-2027-winter:open", "in-2027-winter:open", "my-2027-winter:open", "pk-2027-winter:open", "uk-2027-winter:open", "us-2027-winter:open"]);

    const people = [];
    for (let i = 0; i < 5; i++) people.push((await signIn(String(i).repeat(43), { displayName: `P${i}` })).data);
    for (const p of people) expect((await call("POST", "/api/tournaments/uk-2027-winter/join", { token: p.token, now: jan })).status).toBe(204);
    expect((await call("DELETE", "/api/tournaments/uk-2027-winter/join", { token: people[4]!.token, now: jan })).status).toBe(204);
    expect((await call("POST", "/api/tournaments/uk-2027-winter/join", { token: people[4]!.token, now: jan })).status).toBe(204);
    expect((await call("POST", "/api/tournaments/nope-1/join", { token: people[0]!.token, now: jan })).status).toBe(404);

    // Sign-up closes: five people make two tables.
    const start = Date.UTC(2027, 0, 16);
    await runTournaments(env, start);
    let tables = (await call("GET", "/api/tournaments/uk-2027-winter", { now: start })).data.rounds;
    expect(tables.map((t: { players: string[] }) => t.players.length).sort()).toEqual([2, 3]);
    expect((await call("POST", "/api/tournaments/uk-2027-winter/join", { token: people[0]!.token, now: start })).status).toBe(409);
    // The pk and us cups had nobody: cancelled.
    expect((await env.DB.prepare("SELECT cancelled FROM tournaments WHERE id = 'pk-2027-winter'").first<{ cancelled: number }>())!.cancelled).toBe(1);

    // Round one ends: the two winners go to the final.
    await finishRound("uk-2027-winter");
    await runTournaments(env, start + 86_400_000 * 20);
    tables = (await call("GET", "/api/tournaments/uk-2027-winter", { now: start })).data.rounds;
    expect(tables.filter((t: { round: number }) => t.round === 2)).toHaveLength(1);
    expect(tables.find((t: { round: number }) => t.round === 2).players).toHaveLength(2);

    // The final ends: a champion and ranks.
    await finishRound("uk-2027-winter");
    await runTournaments(env, start + 86_400_000 * 40);
    const done = (await call("GET", "/api/tournaments", { now: start })).data.tournaments.find((t: { id: string }) => t.id === "uk-2027-winter");
    expect(done).toMatchObject({ status: "finished", entrants: 5 });
    expect(done.champion).toMatch(/^P\d$/);
    const ranks = await env.DB.prepare("SELECT rank FROM tournament_entries WHERE tournament_id = 'uk-2027-winter' AND rank IS NOT NULL ORDER BY rank").all<{ rank: number }>();
    expect(ranks.results.map((r) => r.rank)).toEqual([1, 2]);

    // Titles show on the profile: the champion's has rank 1, the finalist's rank 2, everyone else's is empty.
    const mine = await Promise.all(people.map(async (p) => (await call("GET", "/api/ratings/me", { token: p.token, now: start })).data.titles as { id: string; rank: number }[]));
    expect(mine.flat().map((t) => `${t.id}:${t.rank}`).sort()).toEqual(["uk-2027-winter:1", "uk-2027-winter:2"]);
    expect(mine.filter((t) => t.length === 0)).toHaveLength(3);
  });
});

describe("username and password accounts", () => {
  const register = (username: string, password = "correct horse", token?: string) => call("POST", "/api/accounts/register", { body: { username, password }, ...(token ? { token } : {}) });

  it("registers a new account, signs in with it, and keeps usernames unique whatever the case", async () => {
    const r = await register("Ali_K");
    expect(r.status).toBe(201);
    expect(r.data.account).toMatchObject({ displayName: "Ali_K", username: "Ali_K" });
    expect((await call("GET", "/api/me", { token: r.data.token })).data.account.username).toBe("Ali_K");
    // The same name in any case is taken, and the answer says so before anyone tries to register it.
    expect((await call("GET", "/api/accounts/username?name=ali_k")).data).toEqual({ valid: true, available: false });
    expect((await call("GET", "/api/accounts/username?name=someone")).data).toEqual({ valid: true, available: true });
    expect((await call("GET", "/api/accounts/username?name=a")).data).toEqual({ valid: false, available: false });
    const dup = await register("ALI_k", "another password");
    expect(dup.status).toBe(409);
    expect(dup.data.error.code).toBe("username_taken");

    const login = await call("POST", "/api/accounts/login", { body: { username: "ali_K", password: "correct horse" } });
    expect(login.status).toBe(200);
    expect(login.data.account.id).toBe(r.data.account.id);
    expect((await call("GET", "/api/me", { token: login.data.token })).status).toBe(200);
  });

  it("rejects bad usernames and passwords, and never stores the password", async () => {
    expect((await register("no spaces")).status).toBe(400);
    expect((await register("ab")).status).toBe(400);
    expect((await register("fine_name", "short")).status).toBe(400);
    await register("storecheck", "my secret phrase");
    const row = await env.DB.prepare("SELECT password_hash, salt FROM credentials WHERE username_key = 'storecheck'").first<{ password_hash: string; salt: string }>();
    expect(JSON.stringify(row)).not.toContain("my secret phrase");
    expect(row!.password_hash.length).toBeGreaterThan(30);
  });

  it("gives the same answer for a wrong password and an unknown name, and locks after five wrong passwords", async () => {
    await register("lockme", "right password");
    const wrongName = await call("POST", "/api/accounts/login", { body: { username: "nobody_here", password: "right password" } });
    const wrongPass = await call("POST", "/api/accounts/login", { body: { username: "lockme", password: "wrong password" } });
    expect([wrongName.status, wrongName.data.error.code]).toEqual([401, "bad_login"]);
    expect([wrongPass.status, wrongPass.data.error.code]).toEqual([401, "bad_login"]);
    for (let i = 0; i < 4; i++) await call("POST", "/api/accounts/login", { body: { username: "lockme", password: "wrong password" } });
    // Now locked, even for the right password, until the lock runs out.
    const locked = await call("POST", "/api/accounts/login", { body: { username: "lockme", password: "right password" } });
    expect([locked.status, locked.data.error.code]).toEqual([429, "locked"]);
    const later = await call("POST", "/api/accounts/login", { body: { username: "lockme", password: "right password" }, now: T0 + 16 * 60_000 });
    expect(later.status).toBe(200);
  });

  it("adds a username to a guest profile without losing it, once", async () => {
    const guest = (await signIn("g".repeat(43), { displayName: "Guesty" })).data;
    const up = await register("upgraded", "a good password", guest.token);
    expect(up.status).toBe(200);
    expect(up.data.account).toMatchObject({ id: guest.account.id, displayName: "Guesty", username: "upgraded" });
    expect((await register("second_try", "a good password", guest.token)).data.error.code).toBe("already_registered");
    const login = await call("POST", "/api/accounts/login", { body: { username: "upgraded", password: "a good password" } });
    expect(login.data.account.id).toBe(guest.account.id);
  });

  it("frees the username when the account is deleted", async () => {
    const r = await register("gone_soon");
    expect((await call("DELETE", "/api/me", { token: r.data.token })).status).toBe(200);
    expect((await call("GET", "/api/accounts/username?name=gone_soon")).data.available).toBe(true);
    expect((await call("POST", "/api/accounts/login", { body: { username: "gone_soon", password: "correct horse" } })).status).toBe(401);
    expect((await register("gone_soon", "new password!")).status).toBe(201);
  });

  it("changes the password with the current one, signs other devices out, and counts wrong guesses toward the lockout", async () => {
    const first = await register("changer", "old password!");
    const other = await call("POST", "/api/accounts/login", { body: { username: "changer", password: "old password!" } });
    const put = (token: string, body: unknown, now?: number) => call("PUT", "/api/me/password", { token, body, ...(now ? { now } : {}) });
    expect((await put(first.data.token, { current: "nope nope nope", next: "new password!" })).data.error.code).toBe("bad_login");
    expect((await put(first.data.token, { current: "old password!", next: "short" })).status).toBe(400);
    expect((await put(first.data.token, { current: "old password!", next: "new password!" })).status).toBe(200);
    // This device stays signed in; the other one is signed out; only the new password works.
    expect((await call("GET", "/api/me", { token: first.data.token })).status).toBe(200);
    expect((await call("GET", "/api/me", { token: other.data.token })).status).toBe(401);
    expect((await call("POST", "/api/accounts/login", { body: { username: "changer", password: "old password!" } })).status).toBe(401);
    expect((await call("POST", "/api/accounts/login", { body: { username: "changer", password: "new password!" } })).status).toBe(200);
    // A guest profile with no password has nothing to change.
    const guest = (await signIn("h".repeat(43))).data;
    expect((await put(guest.token, { current: "x", next: "new password!" })).data.error.code).toBe("no_password");
    // Wrong current passwords lock it like signing in does.
    for (let i = 0; i < 5; i++) await put(first.data.token, { current: "wrong guess!!", next: "new password!" });
    expect((await put(first.data.token, { current: "new password!", next: "another one!!" })).status).toBe(429);
  });
});

describe("sign-in from inside Discord", () => {
  const withDiscord = () => {
    env = { ...env, DISCORD_CLIENT_ID: "1234567890", DISCORD_CLIENT_SECRET: "shh" };
  };
  /** Stands in for Discord's own servers (the account database is local and unaffected). */
  function discord(user: Record<string, unknown> | "reject" | "down" = { id: "80351110224678912", username: "zoogor", global_name: "Zoogor" }) {
    const calls: { url: string; body: string }[] = [];
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.startsWith("https://discord.com/")) return real(input, init);
      calls.push({ url, body: String(init?.body ?? "") });
      if (user === "down") throw new TypeError("network");
      if (url.endsWith("/oauth2/token")) return user === "reject" ? new Response("{}", { status: 400 }) : Response.json({ access_token: "discord-access" });
      return Response.json(user);
    });
    return calls;
  }
  afterEach(() => vi.unstubAllGlobals());
  const login = (code = "a-real-looking-code") => call("POST", "/api/accounts/discord", { body: { code } });

  it("is off until the Discord application is configured", async () => {
    const res = await login();
    expect(res.status).toBe(404);
    expect(res.data.error.code).toBe("no_discord");
  });

  it("makes an account from the Discord name the first time and the same account every time after", async () => {
    withDiscord();
    const calls = discord({ id: "80351110224678912", username: "zoogor", global_name: "Zoogor 🗳️" });
    const first = await login("code-one-xyz");
    expect(first.status).toBe(201);
    expect(first.data.created).toBe(true);
    expect(first.data.account.displayName).toBe("Zoogor 🗳️");
    expect(first.data.discordAccessToken).toBe("discord-access");
    // The code is traded at Discord with the application's id and secret.
    const exchange = new URLSearchParams(calls[0]!.body);
    expect(Object.fromEntries(exchange)).toEqual({ client_id: "1234567890", client_secret: "shh", grant_type: "authorization_code", code: "code-one-xyz" });
    // The new session works like any other.
    expect((await call("GET", "/api/me", { token: first.data.token })).data.account.id).toBe(first.data.account.id);

    await call("PUT", "/api/me", { token: first.data.token, body: { displayName: "Renamed" } });
    const again = await login("code-two-xyz");
    expect(again.status).toBe(200);
    expect(again.data.created).toBe(false);
    expect(again.data.account.id).toBe(first.data.account.id);
    expect(again.data.account.displayName).toBe("Renamed"); // the Discord name is only the starting name
    expect(again.data.token).not.toBe(first.data.token);
  });

  it("keeps only the Discord user id: never the Discord token or the secret", async () => {
    withDiscord();
    discord();
    const { data } = await login();
    const rows = await env.DB.prepare("SELECT provider, provider_user_id FROM identities WHERE account_id = ?").bind(data.account.id).all();
    expect(rows.results).toEqual([{ provider: "discord", provider_user_id: "80351110224678912" }]);
    const dump = JSON.stringify([(await env.DB.prepare("SELECT * FROM sessions").all()).results, (await env.DB.prepare("SELECT * FROM accounts").all()).results]);
    expect(dump).not.toContain("discord-access");
    expect(dump).not.toContain("shh");
  });

  it("falls back to the username, strips control and direction characters, and fits the name limit", async () => {
    withDiscord();
    discord({ id: "111111111111111111", username: "plain_user", global_name: null });
    expect((await login()).data.account.displayName).toBe("plain_user");
    discord({ id: "222222222222222222", username: "x", global_name: "‮Evil\u0000  Name\n" });
    expect((await login()).data.account.displayName).toBe("Evil Name");
    discord({ id: "333333333333333333", username: "x", global_name: "🗳️".repeat(40) });
    const long = (await login()).data.account.displayName as string;
    expect(long.length).toBeLessThanOrEqual(28);
    expect(long.length).toBeGreaterThan(0);
    discord({ id: "444444444444444444", username: "\u0000\u0001", global_name: "   " });
    expect((await login()).data.account.displayName).toMatch(/^Player \d{4}$/);
  });

  it("refuses a code Discord rejects, and says so plainly when Discord is down", async () => {
    withDiscord();
    discord("reject");
    const bad = await login();
    expect(bad.status).toBe(401);
    expect(bad.data.error.code).toBe("bad_code");
    discord("down");
    const down = await login();
    expect(down.status).toBe(502);
    expect(down.data.error.code).toBe("discord_down");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first<{ n: number }>())!.n).toBe(0);
  });

  it("rejects a missing or oversized code before asking Discord anything, and a bad user id from Discord", async () => {
    withDiscord();
    const calls = discord();
    expect((await call("POST", "/api/accounts/discord", { body: {} })).status).toBe(400);
    expect((await login("x".repeat(300))).status).toBe(400);
    expect(calls).toHaveLength(0);
    discord({ id: "not-a-snowflake", username: "x" });
    expect((await login()).status).toBe(502);
  });

  it("won't sign in a suspended account", async () => {
    withDiscord();
    discord();
    const { data } = await login();
    await env.DB.prepare("UPDATE accounts SET status = 'suspended' WHERE id = ?").bind(data.account.id).run();
    const res = await login();
    expect(res.status).toBe(403);
    expect(res.data.error.code).toBe("account_closed");
  });

  it("lets the game's own Discord address call the API when only listed origins are allowed", async () => {
    const origin = "https://1234567890.discordsays.com";
    const before = await call("GET", "/api/health", { origin });
    expect(before.headers.get("access-control-allow-origin")).toBeNull();
    withDiscord();
    expect((await call("GET", "/api/health", { origin })).headers.get("access-control-allow-origin")).toBe(origin);
    // Another Discord application's address is not the game's.
    expect((await call("GET", "/api/health", { origin: "https://999.discordsays.com" })).headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("a Discord voice channel's match", () => {
  const INSTANCE = "i-1234567890-gc-111-222";
  const player = async (key: string) => (await signIn(key)).data as { token: string; account: { id: string } };
  /** A match as the room makes it, without the room: a row for the match and one for the host's seat. */
  async function match(code: string, host: { account: { id: string } }, status = "lobby") {
    const id = `m-${code}`;
    await env.DB.batch([
      env.DB.prepare("INSERT INTO matches (id, mode, game_type, map_pack_id, content_version, engine_version, seed, status, invite_code, created_by, created_at) VALUES (?, 'private', 'parliamentary', 'uk', '1', '1', 1, ?, ?, ?, ?)").bind(id, status, code, host.account.id, T0),
      env.DB.prepare("INSERT INTO match_seats (match_id, seat, account_id, candidate_kind, candidate_ref, party_name) VALUES (?, 0, ?, 'roster', 'x', 'Host party')").bind(id, host.account.id),
    ]);
    return id;
  }
  const where = (token: string, id = INSTANCE) => call("GET", `/api/discord/instance?id=${id}`, { token });
  const register = (token: string, code: string, id = INSTANCE) => call("PUT", "/api/discord/instance", { token, body: { instanceId: id, code } });

  it("shows nothing until the host says which match the voice channel is playing", async () => {
    const host = await player("a".repeat(43));
    await match("ABC123", host);
    expect((await where(host.token)).data.match).toBeNull();
    expect((await register(host.token, "ABC123")).status).toBe(200);
    const seen = (await where(host.token)).data.match;
    expect(seen).toMatchObject({ code: "ABC123", status: "lobby", map: "uk", people: 1, youIn: true });
  });

  it("shows a friend the same match, and whether they already have a seat in it", async () => {
    const host = await player("a".repeat(43));
    const friend = await player("b".repeat(43));
    const id = await match("ABC123", host);
    await register(host.token, "ABC123");
    expect((await where(friend.token)).data.match).toMatchObject({ code: "ABC123", people: 1, youIn: false });
    await env.DB.prepare("INSERT INTO match_seats (match_id, seat, account_id, candidate_kind, candidate_ref, party_name) VALUES (?, 1, ?, 'roster', 'y', 'Friend party')").bind(id, friend.account.id).run();
    expect((await where(friend.token)).data.match).toMatchObject({ people: 2, youIn: true });
  });

  it("only lets the person who opened a match register it, and only while it's still going", async () => {
    const host = await player("a".repeat(43));
    const other = await player("b".repeat(43));
    const id = await match("ABC123", host);
    expect((await register(other.token, "ABC123")).data.error.code).toBe("no_match");
    expect((await register(host.token, "ZZZZZZ")).data.error.code).toBe("no_match");
    await env.DB.prepare("UPDATE matches SET status = 'finished' WHERE id = ?").bind(id).run();
    expect((await register(host.token, "ABC123")).data.error.code).toBe("match_over");
  });

  it("keeps one live match per voice channel, and frees it when that match is over", async () => {
    const host = await player("a".repeat(43));
    const second = await player("b".repeat(43));
    const first = await match("ABC123", host);
    await match("DEF456", second);
    await register(host.token, "ABC123");
    // A second match can't take the channel while the first is going.
    const clash = await register(second.token, "DEF456");
    expect(clash.status).toBe(409);
    expect(clash.data.error.code).toBe("has_match");
    expect((await where(second.token)).data.match.code).toBe("ABC123");
    // Registering the same match again is fine.
    expect((await register(host.token, "ABC123")).status).toBe(200);
    // Once it finishes the channel shows nothing, and the next match can take it.
    await env.DB.prepare("UPDATE matches SET status = 'finished' WHERE id = ?").bind(first).run();
    expect((await where(second.token)).data.match).toBeNull();
    expect((await register(second.token, "DEF456")).status).toBe(200);
    expect((await where(host.token)).data.match.code).toBe("DEF456");
  });

  it("lets a host swap their own waiting lobby for a new one, but not a match in play", async () => {
    const host = await player("a".repeat(43));
    const first = await match("ABC123", host);
    await match("DEF456", host);
    await match("GHJ789", host);
    await register(host.token, "ABC123");
    expect((await register(host.token, "DEF456")).status).toBe(200); // still a lobby, and theirs
    expect((await where(host.token)).data.match.code).toBe("DEF456");
    await env.DB.prepare("UPDATE matches SET status = 'active' WHERE invite_code = 'DEF456'").run();
    expect((await register(host.token, "GHJ789")).data.error.code).toBe("has_match"); // in play now: it stays
    expect(first).toBeTruthy();
  });

  it("keeps different voice channels apart, needs a signed-in player, and refuses a made-up session id", async () => {
    const host = await player("a".repeat(43));
    await match("ABC123", host);
    await register(host.token, "ABC123");
    expect((await where(host.token, "i-9999999999-gc-333-444")).data.match).toBeNull();
    expect((await call("GET", `/api/discord/instance?id=${INSTANCE}`)).status).toBe(401);
    expect((await where(host.token, "x")).data.error.code).toBe("bad_instance");
    expect((await register(host.token, "ABC123", "bad id with spaces")).data.error.code).toBe("bad_instance");
  });
});
