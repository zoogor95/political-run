/** The main menu's voice-channel card, and taking a player straight to the match their voice channel is playing. */
import { useEffect, useState } from "react";
import { inDiscord } from "./discord";
import { MAPS, isMapId } from "./model";
import { voiceMatch, type VoiceMatch } from "./voice";

let opened = false;

/** Once per launch inside Discord: if the voice channel's match is waiting for players (or this player is in it), open it. */
export function useAutoJoinVoiceMatch(onOpen: (code: string) => void) {
  useEffect(() => {
    if (!inDiscord() || opened) return;
    opened = true;
    void voiceMatch().then((m) => {
      if (m && (m.status === "lobby" || m.youIn)) onOpen(m.code);
    });
    // Runs once: later visits to the menu show the card instead.
  }, []);
}

export function VoiceChannelCard({ onJoin, onWatch }: { onJoin: (code: string) => void; onWatch: (code: string) => void }) {
  const [match, setMatch] = useState<VoiceMatch | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const look = () => void voiceMatch().then((m) => live && setMatch(m));
    look();
    const timer = setInterval(look, 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  if (match === undefined) return null;
  if (!match)
    return (
      <section className="voice-card" data-testid="voice-card" aria-label="This voice channel">
        <b>This voice channel</b>
        <small data-testid="voice-empty">No match yet. Start one with Play with friends and everyone here is taken to it when they open Majority Map.</small>
      </section>
    );
  const map = isMapId(match.map) ? MAPS[match.map].name : match.map;
  const people = `${match.people} ${match.people === 1 ? "player" : "players"}`;
  const text = match.youIn ? (match.status === "lobby" ? `Your match is waiting for players · ${map} · ${people}` : `Your match is in play · ${map}`) : match.status === "lobby" ? `${match.host} is setting up a match · ${map} · ${people} so far` : `A match is in progress · ${map} · ${people}`;
  return (
    <section className="voice-card live" data-testid="voice-card" aria-label="This voice channel">
      <b>This voice channel</b>
      <small data-testid="voice-match">{text}</small>
      <div className="voice-actions">
        {(match.status === "lobby" || match.youIn) && (
          <button type="button" className="primary" onClick={() => onJoin(match.code)} data-testid="voice-join">
            {match.youIn ? (match.status === "lobby" ? "Back to the lobby" : "Back to the match") : "Join"}
          </button>
        )}
        {!match.youIn && (
          <button type="button" onClick={() => onWatch(match.code)} data-testid="voice-watch">
            Watch
          </button>
        )}
      </div>
    </section>
  );
}
