import { describe, expect, it } from "vitest";
import { countElection, createMatch, type ElectionResult, type GameState, type MapPack, type TurnEvent } from "@majority-map/core";
import ukJson from "@majority-map/content/packs/uk/pack.json";
import pkJson from "@majority-map/content/packs/pk/pack.json";
import { ACHIEVEMENTS, EMPTY_STATS, afterMatch, afterTurn, type Table } from "./achievements";

const uk = ukJson as unknown as MapPack;
const pk = pkJson as unknown as MapPack;

function match(pack: MapPack, leaders: string[]): GameState {
  return createMatch(pack, { seed: 1, players: leaders.map((leaderId, i) => ({ id: i === 0 ? "you" : `ai${i}`, leaderId, party: { name: `P${i}`, color: `#00000${i}`, emblem: `e${i}` } })) });
}

/** Gives each party these steps in every region, so seats split in proportion. */
function withSteps(state: GameState, pack: MapPack, steps: Record<string, number>): GameState {
  const s = structuredClone(state);
  for (const r of pack.regions) for (const [id, n] of Object.entries(steps)) s.meters[r.id]![id] = { steps: n, reached: Array.from({ length: n }, () => 2), entered: n > 0 };
  return s;
}

const table = (pack: MapPack, ai: Table["ai"] = ["easy"], extra: Partial<Table> = {}): Table => ({ pack, humans: ["you"], ai, passAndPlay: false, ownCandidate: false, ...extra });

describe("achievements after a turn", () => {
  it("counts locked regions, groups won and clashes, and unlocks the matching achievements", () => {
    const s = match(uk, ["keir-starmer", "kemi-badenoch"]);
    const events: TurnEvent[] = [
      { type: "locked", regionId: "lon", playerId: "you" },
      { type: "control_gained", groupId: "unions", playerId: "you" },
      { type: "control_gained", groupId: "london", playerId: "ai1" },
      { type: "conflict", regionId: "nw", step: 2, playerIds: ["you", "ai1"], costs: { you: 1, ai1: 1 } },
    ];
    const out = afterTurn(table(uk), s, events, EMPTY_STATS);
    expect(out.stats).toMatchObject({ turns: 1, regionsLocked: 1, groupsWon: 1, clashes: 1 });
    expect(out.earned.sort()).toEqual(["locked-in", "voter-group"]);
  });
});

describe("achievements after a match", () => {
  const count = (pack: MapPack, steps: Record<string, number>, leaders = ["keir-starmer", "kemi-badenoch"]): ElectionResult =>
    countElection(pack, { ...withSteps(match(pack, leaders), pack, steps), phase: "election" });

  it("a landslide majority win earns the win, majority and landslide, and counts in the stats", () => {
    const r = count(uk, { you: 4, ai1: 1 }); // 80% of the steps everywhere
    const out = afterMatch(table(uk, ["hard"]), r, EMPTY_STATS, { clashed: false, secondRound: false });
    expect(out.earned).toEqual(expect.arrayContaining(["first-win", "majority", "landslide", "beat-hard", "clean-campaign"]));
    expect(out.earned).not.toContain("coalition");
    expect(out.stats).toMatchObject({ matches: 1, wins: 1, majorities: 1, maps: { uk: { played: 1, won: 1 } }, winsVs: { hard: 1 } });
  });

  it("a narrow win without a majority is a coalition and a photo finish; a clash rules out a clean campaign", () => {
    const r = count(uk, { you: 3, ai1: 3, ai2: 2 }, ["keir-starmer", "kemi-badenoch", "ed-davey"]);
    const you = r.seats.you ?? 0;
    expect(r.ranking[0]).toBe("you"); // ties in every region go to seat order
    const out = afterMatch(table(uk, ["easy", "easy"]), r, EMPTY_STATS, { clashed: true, secondRound: true });
    expect(you).toBeLessThan(326);
    expect(out.earned).toEqual(expect.arrayContaining(["first-win", "coalition", "second-round"]));
    expect(out.earned).not.toContain("clean-campaign");
  });

  it("a loss counts as played, and pass and play and ten matches earn their own", () => {
    const r = count(uk, { you: 1, ai1: 4 });
    const out = afterMatch(table(uk, ["easy"], { passAndPlay: true }), r, { ...EMPTY_STATS, matches: 9 }, { clashed: false, secondRound: false });
    expect(out.earned.sort()).toEqual(["pass-the-phone", "veteran"]);
    expect(out.stats).toMatchObject({ matches: 10, wins: 0, passAndPlay: 1, maps: { uk: { played: 1, won: 0 } } });
  });

  it("wins on both maps, and the most reserved seats on Pakistan", () => {
    const r = count(pk, { you: 4, ai1: 1 }, ["maryam-nawaz", "imran-khan"]);
    const out = afterMatch(table(pk), r, { ...EMPTY_STATS, maps: { uk: { played: 1, won: 1 } } }, { clashed: false, secondRound: false });
    expect(out.earned).toEqual(expect.arrayContaining(["two-maps", "reserved"]));
  });
});

describe("more achievements", () => {
  const count = (pack: MapPack, steps: Record<string, number>, leaders = ["keir-starmer", "kemi-badenoch"]): ElectionResult =>
    countElection(pack, { ...withSteps(match(pack, leaders), pack, steps), phase: "election" });
  const won = count(uk, { you: 4, ai1: 1 });
  const lost = count(uk, { you: 1, ai1: 4 });
  const quiet = { clashed: false, secondRound: false };
  const online = (people: number, extra: Partial<NonNullable<Table["online"]>> = {}): Partial<Table> => ({ online: { people, mode: "private", timed: false, missedTurns: 0, ...extra } });

  it("has an unambiguous id and a heading for every achievement", () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) expect(["Winning", "Maps", "Online", "Campaign"]).toContain(a.group);
  });

  describe("maps", () => {
    it("a win on a map earns that map's own achievement, and a loss there does not", () => {
      expect(afterMatch(table(uk), won, EMPTY_STATS, quiet).earned).toContain("won-uk");
      expect(afterMatch(table(uk), lost, EMPTY_STATS, quiet).earned).not.toContain("won-uk");
      const pkWin = count(pk, { you: 4, ai1: 1 }, ["maryam-nawaz", "imran-khan"]);
      const out = afterMatch(table(pk), pkWin, EMPTY_STATS, quiet);
      expect(out.earned).toContain("won-pk");
      expect(out.earned).not.toContain("won-uk");
    });

    it("wins from before the achievement existed count the next time a match finishes, even a lost one", () => {
      const before = { ...EMPTY_STATS, matches: 3, wins: 2, maps: { uk: { played: 2, won: 2 }, pk: { played: 1, won: 0 } } };
      const out = afterMatch(table(pk), count(pk, { you: 1, ai1: 4 }, ["maryam-nawaz", "imran-khan"]), before, quiet);
      expect(out.earned).toContain("won-uk");
      expect(out.earned).not.toContain("won-pk");
    });

    it("a win on every map is a globetrotter, and five wins on one map a dynasty", () => {
      const all = { uk: { played: 1, won: 1 }, pk: { played: 1, won: 1 }, my: { played: 1, won: 1 }, in: { played: 1, won: 1 }, id: { played: 1, won: 1 }, us: { played: 1, won: 0 } };
      expect(afterMatch(table(uk), won, { ...EMPTY_STATS, maps: all }, quiet).earned).not.toContain("globetrotter");
      expect(afterMatch(table(uk), won, { ...EMPTY_STATS, maps: { ...all, us: { played: 1, won: 1 } } }, quiet).earned).toContain("globetrotter");
      expect(afterMatch(table(uk), won, { ...EMPTY_STATS, maps: { uk: { played: 4, won: 4 } } }, quiet).earned).toContain("dynasty");
      expect(afterMatch(table(uk), won, { ...EMPTY_STATS, maps: { uk: { played: 3, won: 3 } } }, quiet).earned).not.toContain("dynasty");
    });
  });

  describe("online, against other people", () => {
    it("finishing a match with another person earns the debut, and winning it the head to head", () => {
      const out = afterMatch(table(uk, [], online(2)), won, EMPTY_STATS, quiet);
      expect(out.earned).toEqual(expect.arrayContaining(["online-debut", "online-win"]));
      expect(out.earned).not.toContain("online-rivals");
      expect(out.stats.online).toEqual({ played: 1, won: 1 });
      const loss = afterMatch(table(uk, [], online(2)), lost, EMPTY_STATS, quiet);
      expect(loss.earned).toContain("online-debut");
      expect(loss.earned).not.toContain("online-win");
      expect(loss.stats.online).toEqual({ played: 1, won: 0 });
    });

    it("a private match with only this person and computers isn't against other people", () => {
      const out = afterMatch(table(uk, ["easy"], online(1)), won, EMPTY_STATS, quiet);
      expect(out.earned.filter((id) => id.startsWith("online-") || id === "never-late")).toEqual([]);
      expect(out.stats.online).toEqual({ played: 0, won: 0 });
    });

    it("winning with three or more others at the table, and winning a ranked match, have their own", () => {
      const out = afterMatch(table(uk, [], online(4, { mode: "ranked" })), won, EMPTY_STATS, quiet);
      expect(out.earned).toEqual(expect.arrayContaining(["online-rivals", "online-ranked"]));
      expect(afterMatch(table(uk, [], online(3, { mode: "ranked" })), won, EMPTY_STATS, quiet).earned).not.toContain("online-rivals");
      expect(afterMatch(table(uk, [], online(4, { mode: "ranked" })), lost, EMPTY_STATS, quiet).earned).not.toContain("online-ranked");
    });

    it("three wins in a row is a streak, and a loss starts it over", () => {
      const two = { ...EMPTY_STATS, online: { played: 2, won: 2 }, onlineStreak: 2 };
      const third = afterMatch(table(uk, [], online(2)), won, two, quiet);
      expect(third.earned).toContain("online-streak");
      expect(third.stats.onlineStreak).toBe(3);
      const broken = afterMatch(table(uk, [], online(2)), lost, two, quiet);
      expect(broken.earned).not.toContain("online-streak");
      expect(broken.stats.onlineStreak).toBe(0);
    });

    it("five online wins and ten online matches", () => {
      expect(afterMatch(table(uk, [], online(2)), won, { ...EMPTY_STATS, online: { played: 4, won: 4 }, onlineStreak: 0 }, quiet).earned).toContain("online-five");
      expect(afterMatch(table(uk, [], online(2)), lost, { ...EMPTY_STATS, online: { played: 9, won: 3 } }, quiet).earned).toContain("online-ten");
      expect(afterMatch(table(uk, [], online(2)), lost, { ...EMPTY_STATS, online: { played: 8, won: 3 } }, quiet).earned).not.toContain("online-ten");
    });

    it("never late needs a timed match and no missed turns, win or lose", () => {
      expect(afterMatch(table(uk, [], online(2, { timed: true })), lost, EMPTY_STATS, quiet).earned).toContain("never-late");
      expect(afterMatch(table(uk, [], online(2, { timed: true, missedTurns: 1 })), won, EMPTY_STATS, quiet).earned).not.toContain("never-late");
      expect(afterMatch(table(uk, [], online(2, { timed: false })), won, EMPTY_STATS, quiet).earned).not.toContain("never-late");
    });

    it("a tournament match is an entry, and winning it a win", () => {
      expect(afterMatch(table(uk, [], online(2, { mode: "tournament" })), lost, EMPTY_STATS, quiet).earned).toEqual(expect.arrayContaining(["tournament-entry", "online-debut"]));
      const out = afterMatch(table(uk, [], online(2, { mode: "tournament" })), won, EMPTY_STATS, quiet);
      expect(out.earned).toContain("tournament-win");
      expect(afterMatch(table(uk, [], online(2, { mode: "ranked" })), won, EMPTY_STATS, quiet).earned).not.toContain("tournament-entry");
    });
  });

  describe("campaign totals", () => {
    it("ten wins is a serial winner and fifty matches a lifer", () => {
      expect(afterMatch(table(uk), won, { ...EMPTY_STATS, matches: 9, wins: 9 }, quiet).earned).toContain("serial-winner");
      expect(afterMatch(table(uk), won, { ...EMPTY_STATS, matches: 8, wins: 8 }, quiet).earned).not.toContain("serial-winner");
      expect(afterMatch(table(uk), lost, { ...EMPTY_STATS, matches: 49 }, quiet).earned).toContain("lifer");
    });

    it("a win with eight parties at the table is a crowded field", () => {
      const eight = ["keir-starmer", "kemi-badenoch", "ed-davey", "nigel-farage", "john-swinney", "rhun-ap-iorwerth", "andy-burnham", "angela-rayner"];
      const steps = Object.fromEntries(["you", ...eight.slice(1).map((_, i) => `ai${i + 1}`)].map((id, i) => [id, i === 0 ? 4 : 1]));
      const r = count(uk, steps, eight);
      expect(r.ranking).toHaveLength(8);
      expect(afterMatch(table(uk, Array(7).fill("easy")), r, EMPTY_STATS, quiet).earned).toContain("crowded-field");
      expect(afterMatch(table(uk), won, EMPTY_STATS, quiet).earned).not.toContain("crowded-field");
    });
  });

  describe("average share of seats", () => {
    it("adds the share of seats taken in each finished match, wins and losses alike", () => {
      const a = afterMatch(table(uk), won, EMPTY_STATS, quiet);
      const b = afterMatch(table(uk), lost, a.stats, quiet);
      const total = uk.regions.reduce((n, r) => n + r.seats, 0);
      expect(a.stats.shareMatches).toBe(1);
      expect(a.stats.shareSum).toBeCloseTo((won.seats.you ?? 0) / total, 10);
      expect(b.stats.shareMatches).toBe(2);
      expect(b.stats.shareSum).toBeCloseTo(((won.seats.you ?? 0) + (lost.seats.you ?? 0)) / total, 10);
    });

    it("counts the best-placed person at a pass-and-play table, and nothing when only computers played", () => {
      const r = count(uk, { you: 1, ai1: 4 });
      const both = afterMatch(table(uk, [], { humans: ["you", "ai1"], passAndPlay: true }), r, EMPTY_STATS, quiet);
      const total = uk.regions.reduce((n, reg) => n + reg.seats, 0);
      expect(both.stats.shareSum).toBeCloseTo((r.seats.ai1 ?? 0) / total, 10);
      const none = afterMatch(table(uk, ["easy"], { humans: [] }), r, EMPTY_STATS, quiet);
      expect(none.stats).toMatchObject({ shareSum: 0, shareMatches: 0 });
    });
  });
});
