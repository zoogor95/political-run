/**
 * The game running as a Discord Activity: the same web game, opened inside Discord. Discord adds frame_id, instance_id
 * and platform to the address; with those present the game signs the player in with their Discord account and sends its
 * network calls through Discord's proxy (an Activity can't reach any other address).
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { API_URL, CloudError, signInWithDiscord, startCloud } from "./cloud";
import { LegalNote } from "./LegalLinks";

/** The path under the Activity's own address that Discord forwards to the game's server (set in the Discord Developer Portal). */
export const API_PREFIX = "/mm";

const hasDiscordAddress = (search: string): boolean => {
  const p = new URLSearchParams(search);
  return p.has("frame_id") && p.has("instance_id") && p.has("platform");
};
/** Decided once, from the address the game was opened with: the game later changes the address (an invite code), and Discord's parameters go with it. */
const openedInDiscord = typeof location !== "undefined" && hasDiscordAddress(location.search);

/** True inside a Discord Activity (or, given an address, whether that address is Discord's). */
export function inDiscord(search?: string): boolean {
  return search === undefined ? openedInDiscord : hasDiscordAddress(search);
}

/** The Discord application's id: an Activity is always served from <application id>.discordsays.com. */
export function applicationId(host: string = location.hostname): string | null {
  return /^(\d{5,25})\.discordsays\.com$/.exec(host)?.[1] ?? null;
}

/** What Discord's SDK is told so calls to the game's server go through the proxy: the server's host, under API_PREFIX. */
export function urlMappings(apiUrl: string = API_URL): { prefix: string; target: string }[] {
  return [{ prefix: API_PREFIX, target: new URL(apiUrl).host }];
}

/** Tests run the game "inside Discord" on this computer with the SDK's stand-in; never on a real site. */
function standIn(): boolean {
  try {
    return /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && localStorage.getItem("mm.discordMock") === "1";
  } catch {
    return false;
  }
}

/** A value the test stand-in is given through local storage (never read outside it). */
function testValue(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

let instance: string | null = null;
/** The SDK once it is set up, to open links outside Discord. */
let sdkRef: { commands: { openExternalLink: (args: { url: string }) => Promise<unknown> } } | null = null;

/** Opens a link in the player's browser (an Activity can't navigate by itself; Discord asks the player first). */
export async function openExternal(url: string): Promise<void> {
  try {
    await sdkRef?.commands.openExternalLink({ url });
  } catch {
    // Nothing to do: the link is on screen to copy.
  }
}
/** The Discord Activity session this game is running in: everyone who opens the game in the same voice channel session shares it. */
export const discordInstance = (): string | null => instance;

let signingIn: Promise<void> | null = null;

/** Sets the game up for Discord and signs the player in with their Discord account. Safe to call twice; a failure can be retried. */
export function startDiscord(): Promise<void> {
  signingIn ??= connect().catch((e: unknown) => {
    signingIn = null;
    throw e;
  });
  return signingIn;
}

async function connect(): Promise<void> {
  const sdk = await import("@discord/embedded-app-sdk");
  const mock = standIn();
  const clientId = mock ? "1234567890" : applicationId();
  if (!clientId) throw new CloudError("This isn't running inside Discord.");
  // Before anything else asks the server for something.
  if (!mock) sdk.patchUrlMappings(urlMappings());
  const discord = mock ? new sdk.DiscordSDKMock(clientId, null, null, null) : new sdk.DiscordSDK(clientId);
  instance = (mock ? testValue("mm.discordInstance") : null) ?? discord.instanceId;
  sdkRef = discord;
  // The stand-in can sign in as different people, so two test devices aren't the same Discord user.
  const code = mock ? testValue("mm.discordCode") : null;
  if (code) discord.commands.authorize = (() => Promise.resolve({ code })) as typeof discord.commands.authorize;
  let step = "ready";
  try {
    await discord.ready();
    step = "authorize";
    const { code: loginCode } = await discord.commands.authorize({ client_id: clientId, response_type: "code", state: "", prompt: "none", scope: ["identify"] });
    step = "server";
    const accessToken = await signInWithDiscord(loginCode);
    step = "authenticate";
    await discord.commands.authenticate({ access_token: accessToken });
  } catch (e) {
    if (e instanceof CloudError) throw e;
    console.error(`Discord sign-in failed at ${step}`, e);
    throw new CloudError(failureText(step, e));
  }
}

/** What went wrong inside Discord's own SDK, short enough to read off the screen: which step, and the error Discord gave. */
export function failureText(step: string, e: unknown): string {
  const o = typeof e === "object" && e !== null ? (e as { message?: unknown; code?: unknown }) : null;
  const message = e instanceof Error ? e.message : typeof o?.message === "string" ? o.message : typeof e === "string" ? e : "";
  const detail = [typeof o?.code === "number" || typeof o?.code === "string" ? `code ${String(o.code)}` : "", message].filter(Boolean).join(": ").slice(0, 160);
  return `Discord didn't finish signing you in. Try again.${detail ? ` (${step}: ${detail})` : ` (${step})`}`;
}

/**
 * Wraps the game: outside Discord it just shows the game; inside, it signs the player in first. If that fails (Discord
 * or the game's server is down) the player can try again or play without signing in.
 */
export function DiscordGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ step: "signing" } | { step: "ready" } | { step: "failed"; message: string }>(inDiscord() ? { step: "signing" } : { step: "ready" });
  const attempt = useCallback(() => {
    setState({ step: "signing" });
    startDiscord().then(
      () => {
        startCloud();
        setState({ step: "ready" });
      },
      (e: unknown) => setState({ step: "failed", message: e instanceof CloudError ? e.message : "Couldn't sign in with Discord." }),
    );
  }, []);
  useEffect(() => {
    if (inDiscord()) attempt();
  }, [attempt]);
  if (state.step === "ready") return <>{children}</>;
  return (
    <main className="discord-boot" data-testid="discord-boot" role="status">
      <img src="icons/icon.svg" alt="" width="96" height="96" />
      {state.step === "signing" ? (
        <p>Signing in with Discord…</p>
      ) : (
        <>
          <p role="alert" data-testid="discord-failed">
            {state.message}
          </p>
          <div className="discord-boot-actions">
            <button type="button" className="primary" onClick={attempt} data-testid="discord-retry">
              Try again
            </button>
            <button
              type="button"
              onClick={() => {
                startCloud();
                setState({ step: "ready" });
              }}
              data-testid="discord-offline"
            >
              Play without signing in
            </button>
          </div>
        </>
      )}
      <LegalNote action="signing in with Discord" />
    </main>
  );
}
