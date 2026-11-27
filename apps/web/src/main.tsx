import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { initAudio } from "./game/audio";
import { startCloud } from "./game/cloud";
import { DiscordGate, inDiscord } from "./game/discord";
import { Game } from "./game/Game";
import { SettingsPanel, SetupScreen } from "./game/Menu";
import { MainMenu } from "./game/MainMenu";
import { AchievementToast, ProfileScreen } from "./game/Profile";
import { CreatePartyScreen } from "./game/CreateParty";
import { QuickMatchScreen } from "./game/Quick";
import { LoginScreen } from "./game/Login";
import { LeaderboardsScreen } from "./game/Leaderboards";
import { TournamentsScreen } from "./game/Tournaments";
import { registerServiceWorker } from "./game/push";
import { loadMatch, clearSave } from "./game/saves";
import { aiSeat, defaultConfig, MAX_SEATS, type Mode } from "./game/setup";
import { isMapId, preferredMap, selectMap } from "./game/model";
import { restartTutorial, tutorialConfig } from "./game/tutorial";
import { useSettings } from "./game/settings";
import type { GameStart } from "./game/useGame";
import { Lab } from "./Lab";
import { RotateNotice } from "./game/Rotate";
import { LobbyScreen, OngoingScreen, OnlineHub } from "./game/Online";
import { VoiceChannelCard, useAutoJoinVoiceMatch } from "./game/VoiceChannel";
import { registerVoiceMatch } from "./game/voice";
import { MatchLink, normalizeInvite, openLobby, type RoomView } from "./game/online";
import "./fonts.css";
import "./styles.css";
import "./game/game.css";

type Screen =
  | { name: "menu" }
  | { name: "profile" }
  | { name: "login" }
  | { name: "party" }
  | { name: "quick" }
  | { name: "leaderboards" }
  | { name: "tournaments" }
  | { name: "online" }
  | { name: "ongoing" }
  | { name: "lobby"; link: MatchLink }
  | { name: "setup"; mode: Mode }
  | { name: "game"; start: GameStart; key: number };

/** A shared invite link (?join=CODE) opens the lobby straight away; a watch link (?watch=CODE) opens it to spectate. */
function joinCode(): { code: string; watch: boolean } | null {
  const params = new URLSearchParams(location.search);
  const watch = params.get("watch");
  const code = normalizeInvite(watch ?? params.get("join") ?? "");
  return code ? { code, watch: watch !== null } : null;
}

/** Links with ?seed=, ?ai=, ?map= or ?scenario= go straight into a solo match (used by tests and shared links); &luck turns on the luck factor; &players=N seats N parties. */
function directStart(): GameStart | null {
  const params = new URLSearchParams(location.search);
  if (!params.has("seed") && !params.has("ai") && !params.has("scenario") && !params.has("map")) return null;
  const ai = params.get("ai");
  const level = ai === "easy" || ai === "hard" ? ai : "normal";
  const scenario = params.get("scenario");
  // The scenarios are set up on the UK board.
  selectMap(scenario ? "uk" : (params.get("map") ?? "uk"));
  const config = defaultConfig("solo", level);
  if (params.has("luck")) config.luck = true;
  // &players=N fills the table with computer parties up to N (3 to 8).
  const players = Math.min(MAX_SEATS, Number(params.get("players")) || 0);
  while (config.seats.length < players) config.seats.push(aiSeat(config.seats, config.seats.length, level));
  const start: GameStart = { config };
  const seed = Number(params.get("seed"));
  if (seed) start.seed = seed;
  if (scenario === "hung" || scenario === "tie") start.scenario = scenario;
  return start;
}

function App() {
  useSettings();
  const direct = directStart();
  const [screen, setScreen] = useState<Screen>(() => {
    if (direct) return { name: "game", start: direct, key: 0 };
    const link = joinCode();
    return link ? { name: "lobby", link: new MatchLink(link.code, link.watch) } : { name: "menu" };
  });
  const toMenu = () => {
    if (screen.name === "game" && screen.start.online) screen.start.online.link.close();
    // Drop ?join= (or ?watch=) so a reload goes to the menu, not back into the lobby.
    if (!inDiscord() && /(join|watch)=/.test(location.search)) history.replaceState(null, "", location.pathname);
    setScreen({ name: "menu" });
  };
  // While in an online match the address carries its code, so a reload rejoins it.
  const link = screen.name === "lobby" ? screen.link : screen.name === "game" ? screen.start.online?.link : undefined;
  const code = link?.code;
  const param = link?.watching ? "watch" : "join";
  useEffect(() => {
    // Not inside Discord: its address carries what the Activity needs (a reload would lose it).
    if (code && !inDiscord() && !location.search.includes(`${param}=${code}`)) history.replaceState(null, "", `?${param}=${code}`);
  }, [code, param]);
  const play = useCallback((link: MatchLink, view: RoomView) => {
    selectMap(view.setup.map, view.setup.customs ?? []);
    setScreen({ name: "game", start: { online: { link, view } }, key: Date.now() });
  }, []);
  // A quick match found: open it like a friend's lobby (it has already started, so it goes straight to the game).
  const quickMatched = useCallback((code: string) => setScreen({ name: "lobby", link: new MatchLink(code) }), []);
  // Inside Discord, opening the game takes the player to the match their voice channel is playing.
  useAutoJoinVoiceMatch((code) => setScreen((s) => (s.name === "menu" ? { name: "lobby", link: new MatchLink(code) } : s)));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const openSettings = () => setSettingsOpen(true);
  return (
    <>
      {screen.name === "menu" && (
        <MainMenu
          onContinue={() => {
            const save = loadMatch();
            if (!save) return;
            selectMap(isMapId(save.state.packId) ? save.state.packId : "uk", save.config.customs ?? []);
            setScreen({ name: "game", start: { save }, key: Date.now() });
          }}
          onProfile={() => setScreen({ name: "profile" })}
          onQuick={() => setScreen({ name: "quick" })}
          onLeaderboards={() => setScreen({ name: "leaderboards" })}
          onTournaments={() => setScreen({ name: "tournaments" })}
          onOnline={() => setScreen({ name: "online" })}
          onOngoing={() => setScreen({ name: "ongoing" })}
          onTutorial={() => {
            selectMap("uk");
            restartTutorial();
            clearSave();
            setScreen({ name: "game", start: { config: tutorialConfig() }, key: Date.now() });
          }}
          onNew={(mode) => {
            selectMap(preferredMap()); // the map chosen on the menu, with its own leaders
            setScreen({ name: "setup", mode });
          }}
          onSettings={openSettings}
          voice={inDiscord() ? <VoiceChannelCard onJoin={(code) => setScreen({ name: "lobby", link: new MatchLink(code) })} onWatch={(code) => setScreen({ name: "lobby", link: new MatchLink(code, true) })} /> : undefined}
        />
      )}
      {screen.name === "profile" && <ProfileScreen onBack={() => setScreen({ name: "menu" })} onParty={() => setScreen({ name: "party" })} onLogin={() => setScreen({ name: "login" })} />}
      {screen.name === "login" && <LoginScreen onBack={() => setScreen({ name: "profile" })} />}
      {screen.name === "party" && <CreatePartyScreen onBack={() => setScreen({ name: "profile" })} />}
      {screen.name === "tournaments" && <TournamentsScreen onBack={toMenu} onOpenMatch={quickMatched} />}
      {screen.name === "leaderboards" && <LeaderboardsScreen onBack={toMenu} />}
      {screen.name === "quick" && <QuickMatchScreen onBack={toMenu} onMatched={quickMatched} />}
      {screen.name === "online" && (
        <OnlineHub
          onBack={toMenu}
          onCreate={() => {
            selectMap(preferredMap());
            setScreen({ name: "setup", mode: "online" });
          }}
          onJoin={(code) => setScreen({ name: "lobby", link: new MatchLink(code) })}
          onWatch={(code) => setScreen({ name: "lobby", link: new MatchLink(code, true) })}
        />
      )}
      {screen.name === "ongoing" && <OngoingScreen onBack={toMenu} onOpen={(code) => setScreen({ name: "lobby", link: new MatchLink(code) })} />}
      {screen.name === "lobby" && <LobbyScreen link={screen.link} onBack={toMenu} onPlay={(view) => play(screen.link, view)} />}
      {screen.name === "setup" && (
        <SetupScreen
          mode={screen.mode}
          onBack={() => setScreen(screen.mode === "online" ? { name: "online" } : { name: "menu" })}
          onStart={(config) => {
            if (config.mode === "online") {
              // Inside Discord the match is registered to the voice channel first, so everyone there is taken to it.
              return openLobby(config).then(async (code) => {
                await registerVoiceMatch(code);
                setScreen({ name: "lobby", link: new MatchLink(code) });
              });
            }
            selectMap(config.map ?? "uk", config.customs ?? []);
            clearSave();
            setScreen({ name: "game", start: { config }, key: Date.now() });
          }}
        />
      )}
      {screen.name === "game" && <Game key={screen.key} start={screen.start} onMenu={toMenu} onSettings={openSettings} />}
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
      <AchievementToast />
      <RotateNotice />
    </>
  );
}

initAudio();
const lab = new URLSearchParams(location.search).has("lab");
// Inside Discord the game signs in with Discord first (DiscordGate), then starts the online backup.
if (!lab && !inDiscord()) startCloud();
registerServiceWorker();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {lab ? (
      <Lab />
    ) : (
      <DiscordGate>
        <App />
      </DiscordGate>
    )}
  </StrictMode>,
);
