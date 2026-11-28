/**
 * The match a Discord voice channel is playing. The Activity session (instance) is shared by everyone who opens the game
 * there, so the person who opens a match tells the server which session it's for, and everyone else is shown it.
 */
import { API_URL, sessionToken } from "./cloud";
import { discordInstance } from "./discord";

export interface VoiceMatch {
  code: string;
  status: "lobby" | "active";
  map: string;
  host: string;
  /** People sitting in it so far. */
  people: number;
  /** This player already has a seat. */
  youIn: boolean;
}

/** The live match in this voice channel, or null (none yet, not in Discord, or the server can't be reached). */
export async function voiceMatch(): Promise<VoiceMatch | null> {
  const id = discordInstance();
  const token = sessionToken();
  if (!id || !token) return null;
  try {
    const res = await fetch(`${API_URL}/api/discord/instance?id=${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    return ((await res.json()) as { match: VoiceMatch | null }).match;
  } catch {
    return null;
  }
}

/** Says this match (one the player opened) is the one this voice channel is playing. Best effort: the match works with its code either way. */
export async function registerVoiceMatch(code: string): Promise<void> {
  const id = discordInstance();
  const token = sessionToken();
  if (!id || !token) return;
  try {
    await fetch(`${API_URL}/api/discord/instance`, {
      method: "PUT",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ instanceId: id, code }),
    });
  } catch {
    // The invite code still works.
  }
}
