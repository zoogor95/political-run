import { afterEach, describe, expect, it, vi } from "vitest";
import { API_PREFIX, applicationId, failureText, inDiscord, urlMappings } from "./discord";

afterEach(() => vi.unstubAllGlobals());

describe("running inside Discord", () => {
  it("is recognised by the address Discord opens the Activity with, and only that", () => {
    expect(inDiscord("?frame_id=a1&instance_id=b2&platform=desktop&guild_id=3&channel_id=4")).toBe(true);
    expect(inDiscord("?frame_id=a1&instance_id=b2&platform=mobile")).toBe(true);
    expect(inDiscord("")).toBe(false);
    expect(inDiscord("?join=ABC123")).toBe(false);
    expect(inDiscord("?frame_id=a1&instance_id=b2")).toBe(false); // no platform: not Discord's address
  });

  it("takes the Discord application's id from the address the Activity is served from", () => {
    expect(applicationId("1234567890123456789.discordsays.com")).toBe("1234567890123456789");
    expect(applicationId("majority-map.muhammademadk.workers.dev")).toBeNull();
    expect(applicationId("evil.discordsays.com")).toBeNull();
    expect(applicationId("1234567890.discordsays.com.evil.example")).toBeNull();
  });

  it("sends calls to the game's server through the prefix set up in the Developer Portal, for fetch and sockets alike", async () => {
    expect(urlMappings("https://majority-map-api.muhammademadk.workers.dev")).toEqual([{ prefix: API_PREFIX, target: "majority-map-api.muhammademadk.workers.dev" }]);
    // The SDK's own rewrite, as Discord's proxy expects it: the server's address becomes our address under the prefix.
    vi.stubGlobal("window", { location: { host: "1234567890.discordsays.com", protocol: "https:" } });
    const { attemptRemap } = await import("@discord/embedded-app-sdk");
    const mappings = urlMappings("https://majority-map-api.muhammademadk.workers.dev");
    const remap = (u: string) => attemptRemap({ url: new URL(u), mappings }).toString();
    expect(remap("https://majority-map-api.muhammademadk.workers.dev/api/matches/mine")).toBe("https://1234567890.discordsays.com/mm/api/matches/mine");
    expect(remap("wss://majority-map-api.muhammademadk.workers.dev/api/matches/ABC123/ws?watch=1")).toBe("wss://1234567890.discordsays.com/mm/api/matches/ABC123/ws?watch=1");
    // Anything else is left alone.
    expect(remap("https://1234567890.discordsays.com/assets/index.js")).toBe("https://1234567890.discordsays.com/assets/index.js");
  });
});

describe("when Discord's own sign-in step fails", () => {
  it("says which step and what Discord answered, so a screenshot is enough to tell what's wrong", () => {
    expect(failureText("authorize", { code: 5000, message: "Invalid redirect" })).toBe("Discord didn't finish signing you in. Try again. (authorize: code 5000: Invalid redirect)");
    expect(failureText("authenticate", new Error("Token expired"))).toBe("Discord didn't finish signing you in. Try again. (authenticate: Token expired)");
    expect(failureText("ready", undefined)).toBe("Discord didn't finish signing you in. Try again. (ready)");
    expect(failureText("authorize", "x".repeat(400)).length).toBeLessThan(240);
  });
});
