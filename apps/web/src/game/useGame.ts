/**
 * Match state for the play screen: each human's plan for this turn (one in solo, several in pass and play),
 * submitting against the computer parties, the recap, the summary, election night and the results.
 * The whole match is autosaved after every change.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  createMatch,
  electionCalls,
  headlinesForTurn,
  meterOf,
  planComputers,
  playOut as playOutMatch,
  playTurn,
  summarizeTurn,
  validatePlan,
  type AiLevel,
  type ElectionCall,
  type ElectionResult,
  type GameState,
  type Headline,
  type Plan,
  type TurnEvent,
  type TurnSummary,
} from "@majority-map/core";
import { candidateName, groupName, money, news, pack, playerOf, scenarioGame, trackName, type Scenario } from "./model";
import { saveMatch, type SavedMatch } from "./saves";
import { defaultConfig, playersOf, type MatchConfig } from "./setup";
import { afterMatch, afterTurn, type Table } from "./achievements";
import { loadProfile, record } from "./profile";
import { nudge } from "./notify";
import { configOf, type MatchLink, type RoomView, type TurnLog } from "./online";


/** Everything about the turn just played, for the recap, the summary and the ticker. */
export interface TurnReport {
  before: GameState;
  /** The board right after the turn resolved (before any election count). */
  after: GameState;
  events: TurnEvent[];
  summary: TurnSummary;
  headlines: Headline[];
}

/** "handoff" is the pass-and-play screen between players, which keeps each plan private. */
export type Stage = "planning" | "handoff" | "recap" | "summary" | "election" | "results";

/** The count after the final turn: every call in order, the result, and whether it was a tie. */
export interface ElectionNight {
  /** The board the votes were counted on. */
  state: GameState;
  calls: ElectionCall[];
  result: ElectionResult;
  tie: boolean;
  /** Presidential: the campaign goes on after this count (someone was eliminated and no one has won yet). */
  continues?: boolean;
  turn: number;
}

function makeHeadlines(state: GameState, summary: TurnSummary, you: string, rng: number, secondRound = false) {
  return headlinesForTurn(news, { summary, you, partyName: (id) => playerOf(state, id).party.name, regionName: trackName, groupName, candidateName, money, secondRound }, rng);
}

/** Opening headlines before anything has happened: campaign-world filler. */
function openingHeadlines(state: GameState, you: string): Headline[] {
  const empty: TurnSummary = { turn: 0, parties: [], changedRegions: [], newlyContended: [], finalTurnNext: false, electionNext: false };
  return makeHeadlines(state, empty, you, state.rng ^ 0x5bd1e995).headlines;
}

export interface GameStart {
  config?: MatchConfig;
  seed?: number;
  scenario?: Scenario;
  /** Resume a saved match instead of starting one. */
  save?: SavedMatch;
  /** A private online match: the live link and the server's view when the play screen opened. */
  online?: { link: MatchLink; view: RoomView };
}

/** Online: where this device stands in the turn. */
export interface OnlineInfo {
  /** This turn's plan has gone to the server. */
  sent: boolean;
  /** People still to send a plan this turn. */
  waitingFor: string[];
  /** This device's candidate is out of the race (Presidential), or its player resigned: watching the rest. */
  spectating: boolean;
  /** This device's player resigned; the computer plays their party. */
  resigned: boolean;
  connected: boolean;
  error: string | null;
  /** When this turn's plans are due, on this device's clock (with a turn timer). */
  deadline: number | null;
  /** Seats the computer is playing for after missed turns. */
  autopilot: string[];
  /** Names of the people watching without a seat. */
  watchers: string[];
  /** This device is a spectator, with no seat at the table. */
  seatless: boolean;
  /** A ranked quick match: the result moves the players' ratings. */
  ranked: boolean;
  /** Turns missed in a row, by seat. */
  missed: Record<string, number>;
}

export interface GameApi {
  config: MatchConfig;
  state: GameState;
  /** The human whose turn view is on screen (the one planning, or the first human between turns). */
  viewer: string;
  humans: string[];
  /** True when one human plays: then the viewer is called "You". */
  solo: boolean;
  /** How to name a party on screen: "You" for the solo player, otherwise the party name. */
  label(id: string): string;
  levelOf(id: string): AiLevel | null;
  plan: Plan;
  issues: ReturnType<typeof validatePlan>;
  lastEvents: TurnEvent[];
  report: TurnReport | null;
  stage: Stage;
  ticker: Headline[];
  matchHeadline: Headline | null;
  result: ElectionResult | null;
  election: ElectionNight | null;
  boards: GameState[];
  summaries: TurnSummary[];
  secondRound: boolean;
  /** Presidential: the candidate eliminated at the last count, while the campaign goes on. */
  eliminated: string | null;
  /** Difficulty of the computer parties, for the rematch picker (the first computer seat's level). */
  level: AiLevel;
  /** Online matches only. */
  online: OnlineInfo | null;
  setTarget(trackId: string, target: number | null): void;
  setPick(candidateId: string | null): void;
  setAssign(candidateId: string, regionId: string | null): void;
  submit(): void;
  /** Pass and play: the next player has the device and is ready to plan. */
  ready(): void;
  endRecap(): void;
  /** `watch`: every person here is out of the race, and they'd like to watch the computers play on turn by turn. */
  endElection(watch?: boolean): void;
  backToPlanning(): void;
  showSummary(): void;
  restart(level?: AiLevel): void;
  /** Whether the player on screen can resign now (planning, still in the race, not resigned already). */
  canResign: boolean;
  /** Seats whose person resigned. */
  resignedSeats: string[];
  /** The player on screen resigns: the computer (Normal) plays their party for the rest of the match. With `watch`, when
   * nobody else is left planning, the match goes on turn by turn to watch instead of jumping to the result. */
  resign(watch?: boolean): void;
  /** Nobody on this device is planning: a spectator online, or everyone here resigned, is out, or it's computers only. */
  watching: boolean;
  /** Whether resigning now leaves nobody planning on this device (so it could be watched to the end). */
  lastToResign: boolean;
}

function startState(start: GameStart, config: MatchConfig): GameState {
  if (start.scenario) return { ...scenarioGame(start.scenario), ...(config.luck ? { luck: true } : {}), ...(config.calmStart ? { calmStart: true } : {}), ...(config.memberEvery !== undefined ? { memberEvery: config.memberEvery } : {}) };
  return createMatch(pack, { seed: start.seed ?? Date.now() % 1_000_000, players: playersOf(config), ...(config.luck ? { luck: true } : {}), ...(config.calmStart ? { calmStart: true } : {}), ...(config.memberEvery !== undefined ? { memberEvery: config.memberEvery } : {}) });
}

/** The computers' levels by seat, including seats whose person resigned (played at Normal). */
const levelsOf = (config: MatchConfig) =>
  Object.fromEntries(config.seats.filter((s) => s.kind === "ai" || s.resigned).map((s) => [s.id, s.kind === "ai" ? s.level : "normal"])) as Record<string, AiLevel>;

/** True when a plan costs more than the money the player can spend on it (group money only goes so far). */
export const overspends = (state: GameState, playerId: string, plan: Plan) => validatePlan(pack, state, playerId, plan).some((i) => i.code === "not_enough_money");

export function useGame(start: GameStart): GameApi {
  const save = start.save;
  const online = start.online;
  const [config, setConfig] = useState<MatchConfig>(() => (online ? configOf(online.view) : (save?.config ?? start.config ?? defaultConfig("solo"))));
  const [state, setState] = useState<GameState>(() => online?.view.state ?? save?.state ?? startState(start, config));
  // Online, this device plays one seat; the other people are like computer parties whose plans come from the server.
  const humanSeats = useMemo(() => (online ? (online.view.you ? [online.view.you] : []) : config.seats.filter((s) => s.kind === "human").map((s) => s.id)), [config, online]);
  // Nobody of this device's own at the table (a spectator online, or computers only): the screen follows the first party.
  const nobody = humanSeats.length === 0;
  const humans = useMemo(
    () => (humanSeats.length ? humanSeats : [(online ? online.view.seats.find((s) => s.kind === "human")?.id : undefined) ?? config.seats[0]!.id]),
    [humanSeats, online, config],
  );
  const onlineHumans = useMemo(() => config.seats.filter((s) => s.kind === "human").map((s) => s.id), [config]);
  // The people still planning on this device: everyone at the table but those who resigned.
  const playing = useMemo(() => (online || nobody ? humanSeats : humans.filter((h) => !config.seats.find((s) => s.id === h)?.resigned)), [online, nobody, humanSeats, humans, config]);
  const [plans, setPlans] = useState<Record<string, Plan>>(() => (online?.view.yourPlan ? { [online.view.you!]: online.view.yourPlan } : (save?.plans ?? {})));
  const [submitted, setSubmitted] = useState<string[]>(() => (online?.view.yourPlan ? [online.view.you!] : (save?.submitted ?? [])));
  const [current, setCurrent] = useState<string>(() => save?.current ?? humans[0]!);
  // Test scenarios start on the final turn with a prepared board; the computer parties sit that one turn out.
  const [idleAi, setIdleAi] = useState(Boolean(start.scenario));
  const [lastEvents, setLastEvents] = useState<TurnEvent[]>([]);
  const [result, setResult] = useState<ElectionResult | null>(() => online?.view.result ?? save?.result ?? null);
  const [secondRound, setSecondRound] = useState(() => save?.secondRound ?? false);
  // Presidential: the candidate eliminated at the last count, shown while the campaign goes on.
  const [eliminated, setEliminated] = useState<string | null>(() => save?.eliminated ?? null);
  const [report, setReport] = useState<TurnReport | null>(() => save?.report ?? null);
  // Pass and play opens on the hand-off screen, so even the first player's plan starts private.
  const [stage, setStage] = useState<Stage>(() => (online ? (online.view.result ? "results" : "planning") : (save?.stage ?? (config.seats.filter((x) => x.kind === "human").length > 1 ? "handoff" : "planning"))));
  const [ticker, setTicker] = useState<Headline[]>(() => save?.ticker ?? openingHeadlines(state, humans[0]!));
  const [matchHeadline, setMatchHeadline] = useState<Headline | null>(() => save?.matchHeadline ?? null);
  const [election, setElection] = useState<ElectionNight | null>(() => {
    // Opening a finished online match: straight to the results, counted on the final board.
    if (online?.view.result && online.view.state) {
      const s = online.view.state;
      return { state: s, calls: electionCalls(pack, s), result: online.view.result, tie: false, turn: s.turn };
    }
    return save?.election ?? null;
  });
  const [boards, setBoards] = useState<GameState[]>(() => save?.boards ?? [state]);
  const [summaries, setSummaries] = useState<TurnSummary[]>(() => save?.summaries ?? []);
  // Headlines have their own random stream, so the news never changes how the match plays.
  const [newsRng, setNewsRng] = useState(() => save?.newsRng ?? (state.rng ^ 0x27d4eb2d) >>> 0);

  const plan = plans[current] ?? {};
  const issues = useMemo(() => validatePlan(pack, state, current, plan), [state, current, plan]);
  const solo = !nobody && humans.length === 1;
  const seatOf = useCallback((id: string) => config.seats.find((s) => s.id === id), [config]);
  const label = useCallback((id: string) => (solo && id === humans[0] ? "You" : playerOf(state, id).party.name), [solo, humans, state]);
  const levelOf = useCallback((id: string) => {
    const seat = seatOf(id);
    if (seat?.resigned || online?.link.view?.resigned?.includes(id)) return "normal";
    return seat && seat.kind === "ai" ? seat.level : null;
  }, [seatOf, online]);
  const level = config.seats.find((s) => s.kind === "ai")?.level ?? "normal";

  // Autosave after every change. Scenarios are test boards and are never saved; online matches live on the server.
  useEffect(() => {
    if (start.scenario || online) return;
    saveMatch({ config, state, plans, submitted, current, stage, report, election, result, secondRound, eliminated, boards, summaries, ticker, matchHeadline, newsRng });
  }, [start.scenario, online, config, state, plans, submitted, current, stage, report, election, result, secondRound, eliminated, boards, summaries, ticker, matchHeadline, newsRng]);

  // Watching (nobody left planning on this device): the computers plan every party, so nothing here changes a plan.
  const watchingLocal = !online && playing.filter((h) => playerOf(state, h).eliminated === undefined).length === 0 && state.phase !== "finished";
  const watchingOnline = Boolean(online && (!online.view.you || online.link.view?.resigned?.includes(online.view.you)));
  const updatePlan = useCallback(
    (fn: (p: Plan) => Plan) => {
      if (watchingLocal || watchingOnline) return;
      setPlans((all) => ({ ...all, [current]: fn(all[current] ?? {}) }));
    },
    [current, watchingLocal, watchingOnline],
  );

  const setTarget = useCallback((trackId: string, target: number | null) => {
    updatePlan((p) => {
      const steps = { ...(p.steps ?? {}) };
      if (target === null) delete steps[trackId];
      else steps[trackId] = target;
      const next = { ...p, steps };
      // A plan can't spend more than you have: a step you can't pay for isn't added (taking steps back always works).
      const raising = target !== null && target > (p.steps?.[trackId] ?? meterOf(state, trackId, current).steps);
      if (raising && overspends(state, current, next) && !overspends(state, current, p)) return p;
      return next;
    });
  }, [updatePlan, state, current]);

  const setPick = useCallback((candidateId: string | null) => {
    updatePlan((p) => {
      const next: Plan = { ...p };
      // Changing or clearing the pick also drops the old pick's assignment.
      if (p.pick && p.pick !== candidateId && next.assign) {
        const rest = { ...next.assign };
        delete rest[p.pick];
        next.assign = rest;
      }
      if (candidateId === null) delete next.pick;
      else next.pick = candidateId;
      return next;
    });
  }, [updatePlan]);

  const setAssign = useCallback((candidateId: string, regionId: string | null) => {
    updatePlan((p) => {
      const assign = { ...(p.assign ?? {}) };
      if (regionId === null) delete assign[candidateId];
      else assign[candidateId] = regionId;
      return { ...p, assign };
    });
  }, [updatePlan]);

  /**
   * Plays a turn from the people's plans. On this device the computers plan here; online, `given` carries every plan
   * and the random stream from the server, so the turn plays exactly as it did there.
   */
  const resolve = useCallback((humanPlans: Record<string, Plan>, given?: { plans: Record<string, Plan>; rng: number }, cfg: MatchConfig = config) => {
    let all: Record<string, Plan>;
    let rng: number;
    if (given) {
      all = given.plans;
      rng = given.rng;
    } else if (idleAi) {
      all = { ...Object.fromEntries(state.players.filter((p) => !humans.includes(p.id)).map((p) => [p.id, {}])), ...humanPlans };
      rng = state.rng;
    } else {
      const ai = planComputers(pack, state, levelsOf(cfg));
      all = { ...ai.plans, ...humanPlans };
      rng = ai.rng;
    }
    const played = playTurn(pack, state, all, rng);
    const resolved = { state: played.resolved, events: played.events };
    const events = resolved.events;
    const summary = summarizeTurn(pack, state, resolved.state, events);
    const next = played.next;
    let tie = false;
    let finalResult: ElectionResult | null = null;
    setSecondRound(false);
    setEliminated(null);
    if (played.election) {
      const done = played.election;
      const calls = electionCalls(pack, done.atCount);
      const continues = !done.result.secondRound && next.phase !== "finished";
      setElection({ state: done.atCount, calls, result: done.result, tie: done.result.secondRound, continues, turn: state.turn });
      tie = done.result.secondRound || continues;
      if (!tie) {
        setResult(done.result);
        finalResult = done.result;
      }
    }
    // Stats and achievements, for real matches only (the scripted scenarios don't count), and only for matches someone
    // here played: spectators and computers-only matches don't count.
    if (!start.scenario && (online ? Boolean(online.view.you) : cfg.seats.some((s) => s.kind === "human"))) {
      const table: Table = {
        pack,
        // Someone who resigned doesn't win with the computer's play.
        humans: online ? humans : humans.filter((h) => !cfg.seats.find((x) => x.id === h)?.resigned),
        ai: config.seats.filter((s) => s.kind === "ai").map((s) => s.level),
        passAndPlay: humans.length > 1,
        ownCandidate: humans.some((h) => pack.candidates.some((c) => c.id === playerOf(state, h).leaderId && "custom" in c)),
        ...(online
          ? {
              online: {
                people: cfg.seats.filter((s) => s.kind === "human").length,
                mode: online.view.setup.mode ?? "private",
                timed: Boolean(online.view.setup.turnSeconds),
                missedTurns: online.link.view?.missedTotal?.[online.view.you!] ?? 0,
              },
            }
          : {}),
      };
      const turn = afterTurn(table, resolved.state, events, loadProfile().stats);
      let stats = turn.stats;
      const earned = [...turn.earned];
      if (finalResult) {
        const clashed = [...summaries, summary].some((s) => s.parties.some((p) => humans.includes(p.playerId) && p.conflicts.length > 0));
        const match = afterMatch(table, finalResult, stats, { clashed, secondRound: pack.gameType === "parliamentary" && next.round > 1 });
        stats = match.stats;
        earned.push(...match.earned);
      }
      record(stats, earned);
    }
    setIdleAi(false);
    setBoards((b) => [...b, resolved.state]);
    setSummaries((x) => [...x, summary]);
    const made = makeHeadlines(next, summary, humans[0]!, newsRng, tie);
    setNewsRng(made.rng);
    setTicker(made.headlines);
    const top = made.headlines[0];
    setMatchHeadline((m) => (top && (!m || top.score > m.score) ? top : m));
    setReport({ before: state, after: resolved.state, events, summary, headlines: made.headlines });
    setStage("recap");
    setState(next);
    setPlans({});
    setSubmitted([]);
    const stillPlaying = online ? humans : humans.filter((h) => !cfg.seats.find((s) => s.id === h)?.resigned);
    setCurrent(stillPlaying.find((h) => playerOf(next, h).eliminated === undefined) ?? humans[0]!);
    setLastEvents(events);
  }, [state, humans, idleAi, newsRng, start.scenario, config, summaries]);

  // Online: the turns the server has resolved, applied one at a time when this device is ready for them.
  const [queue, setQueue] = useState<TurnLog[]>([]);
  const applied = useRef(online?.view.turnsPlayed ?? 0);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!online) return;
    const offTurn = online.link.onTurn((t) => {
      setQueue((q) => [...q, t]);
      nudge(`Turn ${t.turn} is in. Your move!`);
    });
    const offView = online.link.subscribe(bump);
    return () => {
      offTurn();
      offView();
    };
  }, [online]);
  const me = online?.view.you ?? null;
  const resignedOnline = Boolean(me && online?.link.view?.resigned?.includes(me));
  const spectating = Boolean(online && (!me || playerOf(state, me).eliminated !== undefined || resignedOnline) && state.phase !== "finished");
  useEffect(() => {
    if (!online || queue.length === 0 || stage !== "planning") return;
    const t = queue[0]!;
    setQueue((q) => q.slice(1));
    if (t.index < applied.current) return; // already on the board (sent again after a reconnect)
    if (t.index > applied.current) {
      // A turn went missing (this device was away): jump to the server's board.
      const v = online.link.view;
      if (v?.state) {
        applied.current = v.turnsPlayed;
        setState(v.state);
        setBoards((b) => [...b, v.state!]);
        setPlans({});
        setSubmitted([]);
        if (v.result) setResult(v.result);
      }
      return;
    }
    applied.current = t.index + 1;
    resolve(me ? { [me]: t.plans[me] ?? {} } : {}, { plans: t.plans, rng: t.rng });
  }, [online, queue, stage, resolve, me]);
  // Back from a dropped connection with turns missed and none on the way: catch up with the server's board.
  const view = online?.link.view;
  useEffect(() => {
    if (!online || !view?.state || stage !== "planning" || queue.length > 0) return;
    if (view.turnsPlayed > applied.current) {
      applied.current = view.turnsPlayed;
      setState(view.state);
      setBoards((b) => [...b, view.state!]);
      setPlans({});
      setSubmitted([]);
      if (view.result) setResult(view.result);
    }
  }, [online, view, stage, queue.length]);

  const submit = useCallback(() => {
    if (validatePlan(pack, state, current, plan).length > 0) return;
    if (online) {
      if (online.link.submit(state.turn, plan)) setSubmitted([current]);
      return;
    }
    const done = [...submitted, current];
    // Eliminated candidates (Presidential) don't plan any more.
    const waiting = playing.filter((h) => !done.includes(h) && playerOf(state, h).eliminated === undefined);
    if (waiting.length > 0) {
      // Pass and play: hand the device to the next player; nobody sees anyone else's plan.
      setSubmitted(done);
      setCurrent(waiting[0]!);
      setStage("handoff");
      return;
    }
    resolve(plans);
  }, [state, current, plan, submitted, playing, plans, resolve, online]);

  const ready = useCallback(() => setStage("planning"), []);
  // Only from the recap: a recap timer firing after the player already skipped ahead must not reopen the summary.
  const endRecap = useCallback(() => setStage((s) => (s === "recap" ? "summary" : s)), []);
  // After the summary of the final turn, election night comes before planning (or the results).
  const backToPlanning = useCallback(() => setStage(election ? "election" : playing.length > 1 ? "handoff" : "planning"), [election, playing]);
  const showSummary = useCallback(() => setStage((s) => (s === "planning" ? "summary" : s)), []);
  const endElection = useCallback((watch = false) => {
    if (!election) return;
    if (election.tie) {
      setSecondRound(true);
      setElection(null);
      setStage(playing.length > 1 ? "handoff" : "planning");
      return;
    }
    if (!election.continues) {
      setStage("results");
      return;
    }
    // Presidential, no majority: the campaign goes on without the eliminated candidate.
    const out = election.result.eliminated;
    // Online, anyone still in the race keeps the campaign going (this device watches if its candidate is out).
    const left = (online ? onlineHumans : playing).filter((h) => playerOf(state, h).eliminated === undefined);
    // Every person here is out: watch the computers play on turn by turn, or (below) skip to the deciding count.
    if (left.length > 0 || (watch && !online)) {
      setEliminated(out);
      setElection(null);
      setCurrent(online ? (me ?? humans[0]!) : (left[0] ?? humans[0]!));
      setStage(left.length > 1 ? "handoff" : "planning");
      return;
    }
    // Every human is out of the race: the computer candidates play it to the end, and the deciding count is shown.
    const played = playOutMatch(pack, state, levelOf);
    if (!start.scenario) {
      const table: Table = {
        pack,
        humans: playing,
        ai: config.seats.filter((x) => x.kind === "ai").map((x) => x.level),
        passAndPlay: humans.length > 1,
        ownCandidate: humans.some((h) => pack.candidates.some((c) => c.id === playerOf(state, h).leaderId && "custom" in c)),
      };
      const clashed = summaries.some((x) => x.parties.some((p) => humans.includes(p.playerId) && p.conflicts.length > 0));
      const match = afterMatch(table, played.result, loadProfile().stats, { clashed, secondRound: false });
      record(match.stats, match.earned);
    }
    setState(played.state);
    setResult(played.result);
    setElection({ state: played.atCount, calls: electionCalls(pack, played.atCount), result: played.result, tie: false, continues: false, turn: played.atCount.turn - 1 });
    setBoards((b) => [...b, played.atCount]);
    setStage("election");
  }, [election, humans, playing, onlineHumans, online, me, state, levelOf, start.scenario, config, summaries]);

  const restart = useCallback((next?: AiLevel) => {
    if (online) return; // a rematch online is a new lobby
    // A rematch starts afresh: anyone who resigned plays again.
    const base: MatchConfig = { ...config, seats: config.seats.map(({ resigned: _r, ...s }) => s) };
    const nextConfig: MatchConfig = next ? { ...base, seats: base.seats.map((s) => (s.kind === "ai" ? { ...s, level: next } : s)) } : base;
    const fresh = createMatch(pack, { seed: Date.now() % 1_000_000, players: playersOf(nextConfig), ...(nextConfig.luck ? { luck: true } : {}), ...(nextConfig.calmStart ? { calmStart: true } : {}), ...(nextConfig.memberEvery !== undefined ? { memberEvery: nextConfig.memberEvery } : {}) });
    setConfig(nextConfig);
    setState(fresh);
    setPlans({});
    setSubmitted([]);
    setCurrent(humans[0]!);
    setLastEvents([]);
    setResult(null);
    setSecondRound(false);
    setEliminated(null);
    setReport(null);
    setStage(humans.length > 1 ? "handoff" : "planning");
    setTicker(openingHeadlines(fresh, humans[0]!));
    setMatchHeadline(null);
    setElection(null);
    setBoards([fresh]);
    setSummaries([]);
    setIdleAi(false);
  }, [config, humans, online]);

  const canResign =
    stage === "planning" && state.phase !== "finished" && !start.scenario && playerOf(state, current).eliminated === undefined && (online ? !spectating && !submitted.includes(current) : playing.includes(current));
  const resign = useCallback((watch = false) => {
    if (!canResign) return;
    if (online) {
      online.link.resign();
      return;
    }
    const cfg: MatchConfig = { ...config, seats: config.seats.map((s) => (s.id === current ? { ...s, resigned: true } : s)) };
    const left = playing.filter((h) => h !== current && playerOf(state, h).eliminated === undefined);
    const rest = Object.fromEntries(Object.entries(plans).filter(([id]) => id !== current));
    setConfig(cfg);
    if (left.length > 0) {
      // Pass and play: the others play on; the turn resolves once they've all planned.
      const done = submitted.filter((id) => id !== current);
      const waiting = left.filter((h) => !done.includes(h));
      setPlans(rest);
      setSubmitted(done);
      if (waiting.length > 0) {
        setCurrent(waiting[0]!);
        setStage("handoff");
      } else resolve(rest, undefined, cfg);
      return;
    }
    if (watch) {
      // Nobody is left to plan, and they'd like to watch: the computers play this turn now, and every turn after it.
      setPlans({});
      setSubmitted([]);
      resolve({}, undefined, cfg);
      return;
    }
    // Nobody is left to plan: the computers play the match to the end, and the deciding count is shown.
    const levels = levelsOf(cfg);
    const played = playOutMatch(pack, state, (id) => levels[id] ?? null);
    const table: Table = { pack, humans: [], ai: config.seats.filter((x) => x.kind === "ai").map((x) => x.level), passAndPlay: humans.length > 1, ownCandidate: false };
    const match = afterMatch(table, played.result, loadProfile().stats, { clashed: false, secondRound: false });
    record(match.stats, match.earned);
    setPlans({});
    setSubmitted([]);
    setState(played.state);
    setResult(played.result);
    setElection({ state: played.atCount, calls: electionCalls(pack, played.atCount), result: played.result, tie: false, continues: false, turn: played.atCount.turn - 1 });
    setBoards((b) => [...b, played.atCount]);
    setStage("election");
  }, [canResign, online, config, current, playing, state, plans, submitted, resolve, humans]);

  const viewer = stage === "planning" || stage === "handoff" ? current : humans[0]!;

  return {
    config,
    state,
    viewer,
    humans,
    solo,
    label,
    levelOf,
    plan,
    issues,
    lastEvents,
    report,
    stage,
    ticker,
    matchHeadline,
    result,
    election,
    boards,
    summaries,
    secondRound,
    eliminated,
    level,
    online: online
      ? {
          // The server's word counts too: a plan it holds for this turn has been sent, whatever this screen remembers.
          sent: submitted.includes(current) || Boolean(online.link.view?.yourPlan && online.link.view.turnsPlayed === applied.current && online.link.view.state?.turn === state.turn),
          waitingFor: online.link.view ? onlineHumans.filter((h) => playerOf(state, h).eliminated === undefined && !online.link.view!.submitted.includes(h) && h !== me) : [],
          spectating,
          resigned: resignedOnline,
          connected: online.link.status === "open",
          error: online.link.error,
          deadline: online.link.deadline(),
          autopilot: online.link.view?.autopilot ?? [],
          watchers: online.link.view?.watchers ?? [],
          seatless: !online.view.you,
          ranked: online.view.setup.mode === "ranked",
          missed: online.link.view?.missed ?? {},
        }
      : null,
    setTarget,
    setPick,
    setAssign,
    submit,
    ready,
    endRecap,
    endElection,
    backToPlanning,
    showSummary,
    restart,
    canResign,
    resign,
    watching: watchingLocal || watchingOnline,
    lastToResign: !online && playing.filter((h) => h !== current && playerOf(state, h).eliminated === undefined).length === 0,
    resignedSeats: online ? (online.link.view?.resigned ?? []) : config.seats.filter((s) => s.resigned).map((s) => s.id),
  };
}
