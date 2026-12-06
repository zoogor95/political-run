/**
 * Achievements and the stats behind them, as pure functions of what happened: a resolved turn, or a finished match.
 * The profile (profile.ts) stores the results. Ids are stable so store achievements (Steam, Google Play) can map to them.
 */
import { controllers, majority, totalSeats, type AiLevel, type ElectionResult, type GameState, type MapPack, type TurnEvent } from "@majority-map/core";

/** The headings the profile groups achievements under. */
export const ACHIEVEMENT_GROUPS = ["Winning", "Maps", "Online", "Campaign"] as const;
export type AchievementGroup = (typeof ACHIEVEMENT_GROUPS)[number];

export interface Achievement {
  id: string;
  name: string;
  /** How to earn it, shown while it's locked too. */
  about: string;
  group: AchievementGroup;
}

/** Winning a match on each map earns that map's own achievement, named after where its government sits. */
const MAP_WINS: { map: string; id: string; name: string; place: string }[] = [
  { map: "uk", id: "won-uk", name: "Downing Street", place: "the United Kingdom" },
  { map: "pk", id: "won-pk", name: "Islamabad", place: "Pakistan" },
  { map: "my", id: "won-my", name: "Putrajaya", place: "Malaysia" },
  { map: "in", id: "won-in", name: "Raisina Hill", place: "India" },
  { map: "id", id: "won-id", name: "Merdeka Palace", place: "Indonesia" },
  { map: "us", id: "won-us", name: "The Oval Office", place: "the United States" },
];

export const ACHIEVEMENTS: Achievement[] = [
  // Winning
  { id: "first-win", name: "Elected", about: "Win a match: most seats on election night.", group: "Winning" },
  { id: "majority", name: "Majority rules", about: "Win with an outright majority.", group: "Winning" },
  { id: "landslide", name: "Landslide", about: "Win 60% of the seats.", group: "Winning" },
  { id: "coalition", name: "Coalition builder", about: "Win a hung parliament: most seats, no majority.", group: "Winning" },
  { id: "photo-finish", name: "Photo finish", about: "Win by 10 seats or fewer.", group: "Winning" },
  { id: "second-round", name: "Dead heat", about: "Win a match that went to a second round.", group: "Winning" },
  { id: "beat-hard", name: "Giant killer", about: "Win against a Hard computer party.", group: "Winning" },
  { id: "full-house", name: "Full house", about: "Win against four computer parties at once.", group: "Winning" },
  { id: "crowded-field", name: "Crowded field", about: "Win a match with eight parties at the table.", group: "Winning" },
  { id: "clean-campaign", name: "Clean campaign", about: "Win without a single clash.", group: "Winning" },
  { id: "serial-winner", name: "Serial winner", about: "Win 10 matches.", group: "Winning" },
  // Maps
  ...MAP_WINS.map((m): Achievement => ({ id: m.id, name: m.name, about: `Win a match on ${m.place}.`, group: "Maps" })),
  { id: "two-maps", name: "Well travelled", about: "Win on the United Kingdom and on Pakistan.", group: "Maps" },
  { id: "globetrotter", name: "Globetrotter", about: "Win a match on every map.", group: "Maps" },
  { id: "dynasty", name: "Dynasty", about: "Win 5 matches on the same map.", group: "Maps" },
  { id: "reserved", name: "Seats on reserve", about: "On Pakistan, win the most reserved seats.", group: "Maps" },
  // Online, against other people
  { id: "online-debut", name: "Face to face", about: "Finish an online match against another person.", group: "Online" },
  { id: "online-win", name: "Head to head", about: "Win an online match against another person.", group: "Online" },
  { id: "online-rivals", name: "Table of rivals", about: "Win an online match with three or more other people at the table.", group: "Online" },
  { id: "online-ranked", name: "Ranked and rising", about: "Win a ranked match.", group: "Online" },
  { id: "online-streak", name: "On a roll", about: "Win 3 online matches in a row.", group: "Online" },
  { id: "online-five", name: "Reputation", about: "Win 5 online matches against other people.", group: "Online" },
  { id: "online-ten", name: "Regular at the table", about: "Finish 10 online matches against other people.", group: "Online" },
  { id: "never-late", name: "Never late", about: "Finish a timed online match without missing a turn.", group: "Online" },
  { id: "tournament-entry", name: "Tournament entrant", about: "Play a tournament match.", group: "Online" },
  { id: "tournament-win", name: "Bracket breaker", about: "Win a tournament match.", group: "Online" },
  // Campaign
  { id: "first-steps", name: "First steps", about: "Finish Learn to play.", group: "Campaign" },
  { id: "pass-the-phone", name: "Pass the phone", about: "Finish a pass-and-play match.", group: "Campaign" },
  { id: "locked-in", name: "Locked in", about: "Fill a region's meter to lock it for good.", group: "Campaign" },
  { id: "voter-group", name: "Friends in high places", about: "Win control of a voter group.", group: "Campaign" },
  { id: "four-groups", name: "Regional powerhouse", about: "Hold four region groups at once.", group: "Campaign" },
  { id: "own-candidate", name: "Self-made", about: "Lead a party with a candidate you created.", group: "Campaign" },
  { id: "veteran", name: "Campaign veteran", about: "Finish 10 matches.", group: "Campaign" },
  { id: "lifer", name: "Lifer", about: "Finish 50 matches.", group: "Campaign" },
];

export interface Stats {
  matches: number;
  wins: number;
  majorities: number;
  /** Matches finished and won, by map id. */
  maps: Record<string, { played: number; won: number }>;
  /** Wins against computer parties, by the hardest level in the match. */
  winsVs: Partial<Record<AiLevel, number>>;
  passAndPlay: number;
  /** Largest share of the seats in a win, 0 to 1. */
  bestShare: number;
  /** The share of the seats this player's party took in each finished match, added up (0 to 1 each), and how many matches that covers: the average is the first over the second. Matches from before this was counted aren't in either. */
  shareSum: number;
  shareMatches: number;
  regionsLocked: number;
  groupsWon: number;
  clashes: number;
  turns: number;
  /** Matches finished against at least one other person online, and how many of them were won. */
  online: { played: number; won: number };
  /** Online matches won in a row, counting back from the latest. */
  onlineStreak: number;
}

export const EMPTY_STATS: Stats = { matches: 0, wins: 0, majorities: 0, maps: {}, winsVs: {}, passAndPlay: 0, bestShare: 0, shareSum: 0, shareMatches: 0, regionsLocked: 0, groupsWon: 0, clashes: 0, turns: 0, online: { played: 0, won: 0 }, onlineStreak: 0 };

/** Who is playing on this device, and against what. */
export interface Table {
  pack: MapPack;
  /** The people's parties: the solo player, or everyone in pass and play. */
  humans: string[];
  /** Computer parties' levels. */
  ai: AiLevel[];
  passAndPlay: boolean;
  /** A person leads a party with a custom candidate. */
  ownCandidate: boolean;
  /** An online match: how many people sit at the table (this player included), how it started, whether it had a turn timer, and the turns this player missed. */
  online?: { people: number; mode: "private" | "quick" | "ranked" | "tournament"; timed: boolean; missedTurns: number };
}

export interface Outcome {
  stats: Stats;
  earned: string[];
}

const LEVELS: AiLevel[] = ["easy", "normal", "hard"];

/** A resolved turn: counts for the stats, and the achievements it earns. */
export function afterTurn(t: Table, after: GameState, events: TurnEvent[], stats: Stats): Outcome {
  const mine = (id: string) => t.humans.includes(id);
  const s: Stats = { ...stats, turns: stats.turns + 1 };
  const earned: string[] = [];
  for (const e of events) {
    if (e.type === "locked" && mine(e.playerId)) {
      s.regionsLocked++;
      earned.push("locked-in");
    }
    if (e.type === "control_gained" && mine(e.playerId)) {
      s.groupsWon++;
      if (t.pack.groups.find((g) => g.id === e.groupId)?.kind === "national") earned.push("voter-group");
    }
    if (e.type === "conflict" && e.playerIds.some(mine)) s.clashes++;
  }
  const ctrl = controllers(t.pack, after);
  for (const h of t.humans) {
    const held = t.pack.groups.filter((g) => g.kind === "state" && ctrl[g.id] === h).length;
    if (held >= 4) earned.push("four-groups");
  }
  if (t.ownCandidate) earned.push("own-candidate");
  return { stats: s, earned: [...new Set(earned)] };
}

/**
 * A finished match (after any second round). `clashed` says whether a person's party clashed at any point in the
 * match; `secondRound` whether it went to one.
 */
export function afterMatch(t: Table, result: ElectionResult, stats: Stats, opts: { clashed: boolean; secondRound: boolean }): Outcome {
  const winner = result.ranking[0]!;
  const won = t.humans.includes(winner);
  const seats = result.seats[winner] ?? 0;
  const total = totalSeats(t.pack);
  const runnerUp = result.seats[result.ranking[1]!] ?? 0;
  const s: Stats = { ...stats, maps: { ...stats.maps }, winsVs: { ...stats.winsVs }, online: { ...stats.online } };
  s.matches++;
  // The best-placed person's party at a pass-and-play table; nothing when only computers played.
  if (t.humans.length > 0) {
    s.shareSum += Math.max(...t.humans.map((h) => (result.seats[h] ?? 0) / total));
    s.shareMatches++;
  }
  const map = s.maps[t.pack.id] ?? { played: 0, won: 0 };
  s.maps[t.pack.id] = { played: map.played + 1, won: map.won + (won ? 1 : 0) };
  if (t.passAndPlay) s.passAndPlay++;
  const earned: string[] = [];
  if (t.passAndPlay) earned.push("pass-the-phone");
  if (s.matches >= 10) earned.push("veteran");
  if (s.matches >= 50) earned.push("lifer");
  // Against other people online (a private match with only this player and computers isn't one).
  const o = t.online && t.online.people >= 2 ? t.online : null;
  if (o) {
    s.online.played++;
    s.onlineStreak = won ? s.onlineStreak + 1 : 0;
    if (won) s.online.won++;
    earned.push("online-debut");
    if (o.mode === "tournament") earned.push("tournament-entry");
    if (o.timed && o.missedTurns === 0) earned.push("never-late");
    if (won) {
      earned.push("online-win");
      if (o.people >= 4) earned.push("online-rivals");
      if (o.mode === "ranked") earned.push("online-ranked");
      if (o.mode === "tournament") earned.push("tournament-win");
    }
  }
  if (s.online.played >= 10) earned.push("online-ten");
  if (s.online.won >= 5) earned.push("online-five");
  if (s.onlineStreak >= 3) earned.push("online-streak");
  if (won) {
    s.wins++;
    s.bestShare = Math.max(s.bestShare, seats / total);
    const hardest = [...t.ai].sort((a, b) => LEVELS.indexOf(b) - LEVELS.indexOf(a))[0];
    if (hardest) s.winsVs[hardest] = (s.winsVs[hardest] ?? 0) + 1;
    earned.push("first-win");
    if (seats >= majority(t.pack)) {
      s.majorities++;
      earned.push("majority");
    } else earned.push("coalition");
    if (seats >= 0.6 * total) earned.push("landslide");
    if (seats - runnerUp <= 10) earned.push("photo-finish");
    if (opts.secondRound) earned.push("second-round");
    if (t.ai.includes("hard")) earned.push("beat-hard");
    if (t.ai.length >= 4) earned.push("full-house");
    if (!opts.clashed) earned.push("clean-campaign");
    if ((s.maps.uk?.won ?? 0) > 0 && (s.maps.pk?.won ?? 0) > 0) earned.push("two-maps");
    if (result.ranking.length >= 8) earned.push("crowded-field");
  }
  // From the totals, so wins from before an achievement existed count the next time a match finishes.
  if (s.wins >= 10) earned.push("serial-winner");
  for (const m of MAP_WINS) if ((s.maps[m.map]?.won ?? 0) > 0) earned.push(m.id);
  if (MAP_WINS.every((m) => (s.maps[m.map]?.won ?? 0) > 0)) earned.push("globetrotter");
  if (Object.values(s.maps).some((m) => m.won >= 5)) earned.push("dynasty");
  // Most reserved seats: a person's party takes more of them than any other.
  if (Object.keys(result.reserved).length > 0) {
    const reserved = (id: string) => Object.values(result.reserved).reduce((a, set) => a + (set[id] ?? 0), 0);
    const best = Object.keys(result.seats).sort((a, b) => reserved(b) - reserved(a));
    if (best[0] && t.humans.includes(best[0]) && reserved(best[0]) > reserved(best[1] ?? "")) earned.push("reserved");
  }
  return { stats: s, earned: [...new Set(earned)] };
}
