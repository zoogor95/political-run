import { baseIncomeFor, createMatch, planAi, playTurn, type GameState } from "@majority-map/core";
import { describe, expect, it } from "vitest";
import { inviteCode } from "../src/api.js";
import { checkSetup, join, leave, newQuickRoom, newRoom, packFor, pick, quickSetup, resign, seated, setReady, start, submit, timeout, view, waitingOn, type MatchSetup, type RoomData } from "../src/room.js";

const seat = (id: string, kind: "human" | "ai", leaderId: string, color: string, emblem: string) => ({
  id,
  kind,
  label: id,
  level: "normal" as const,
  party: { name: `${id} party`, color, emblem },
  leaderId,
});

const SETUP: MatchSetup = {
  map: "uk",
  seats: [seat("p1", "human", "keir-starmer", "#6a3fc8", "owl"), seat("p2", "human", "angela-rayner", "#0f8a7e", "acorn"), seat("cpu", "ai", "wes-streeting", "#e8604c", "compass")],
};

const HOST = { accountId: "host", name: "Zoogor" };
const lobby = () => newRoom("ABC123", "match-1", structuredClone(SETUP), HOST, 4242, 0);

/** A person's plan: what a Normal computer would do in their place, so the match is a real one. */
const planFor = (room: RoomData, seatId: string) => planAi(packFor(room.setup), room.state!, seatId, "normal", room.state!.turn * 7919).plan;

describe("the lobby", () => {
  it("seats the host, then friends in the free seats, and refuses anyone once it's full", () => {
    const room = lobby();
    expect(view(room, "host")).toMatchObject({ you: "p1", youHost: true, status: "lobby" });
    expect(join(room, "friend", "Ali").id).toBe("p2");
    expect(join(room, "friend", "Ali B").id).toBe("p2"); // a reload keeps the seat
    expect(() => join(room, "stranger", "Sam")).toThrow("full");
    expect(view(room, "stranger").you).toBeNull();
    leave(room, "friend");
    expect(join(room, "stranger", "Sam").id).toBe("p2");
  });

  it("starts only when the host says so and every friend's seat is taken", () => {
    const room = lobby();
    expect(() => start(room, "host")).toThrow("every friend");
    join(room, "friend", "Ali");
    expect(() => start(room, "friend")).toThrow("Only the host");
    setReady(room, "friend", true);
    start(room, "host");
    expect(room.status).toBe("active");
    expect(room.state!.players.map((p) => p.id)).toEqual(["p1", "p2", "cpu"]);
    expect(() => join(room, "late", "Kim")).toThrow("already started");
  });

  it("refuses setups that can't be played", () => {
    expect(() => checkSetup({ ...SETUP, map: "mars" })).toThrow("Unknown map");
    const indonesia: MatchSetup = { map: "id", seats: [seat("p1", "human", "prabowo-subianto", "#6a3fc8", "owl"), seat("p2", "human", "anies-baswedan", "#0f8a7e", "acorn")] };
    expect(() => checkSetup(indonesia)).not.toThrow();
    expect(() => checkSetup({ ...SETUP, seats: SETUP.seats.map((s, i) => (i === 1 ? { ...s, kind: "ai" as const } : s)) })).toThrow("friend");
    expect(() => checkSetup({ ...SETUP, seats: SETUP.seats.map((s) => ({ ...s, party: { ...s.party, color: "#000000" } })) })).toThrow("colour");
    expect(() => checkSetup({ ...SETUP, seats: SETUP.seats.map((s, i) => (i === 0 ? { ...s, leaderId: "nobody" } : s)) })).toThrow();
  });

  it("keeps the host's choice of when party members come, and refuses turns that make no sense", () => {
    const room = newRoom("ABC123", "match-1", { ...structuredClone(SETUP), memberEvery: 3 }, HOST, 4242, 0);
    join(room, "friend", "Sam");
    setReady(room, "friend", true);
    start(room, "host");
    expect(room.state!.memberEvery).toBe(3);
    for (const bad of [1, 21, 2.5]) expect(() => checkSetup({ ...SETUP, memberEvery: bad })).toThrow("Party members");
  });

  it("makes six-character codes that are easy to read out", () => {
    for (let i = 0; i < 50; i++) expect(inviteCode()).toMatch(/^[0-9A-HJKMNP-TV-Z]{6}$/);
  });
});

describe("playing the match", () => {
  it("waits for every person's plan, then resolves the turn with the computer's too and keeps plans secret till then", () => {
    const room = lobby();
    join(room, "friend", "Ali");
    setReady(room, "friend", true);
    start(room, "host");
    const first = submit(room, "host", 1, planFor(room, "p1"));
    expect(first.turns).toEqual([]);
    expect(view(room, "friend")).toMatchObject({ submitted: ["p1"], yourPlan: null });
    expect(view(room, "host").yourPlan).not.toBeNull();
    const second = submit(room, "friend", 1, planFor(room, "p2"));
    expect(second.turns).toHaveLength(1);
    expect(Object.keys(second.turns[0]!.plans).sort()).toEqual(["cpu", "p1", "p2"]);
    expect(room.state!.turn).toBe(2);
    expect(view(room, "host")).toMatchObject({ submitted: [], turnsPlayed: 1 });
  });

  it("refuses plans for the wrong turn, plans that break the rules, and people without a seat", () => {
    const room = lobby();
    join(room, "friend", "Ali");
    setReady(room, "friend", true);
    start(room, "host");
    expect(() => submit(room, "host", 2, {})).toThrow("another turn");
    expect(() => submit(room, "host", 1, { steps: { nowhere: 3 } })).toThrow("breaks the rules");
    expect(() => submit(room, "stranger", 1, {})).toThrow("seat");
  });

  it("plays to the end, and every device replaying the sent turns lands on the server's board and result", () => {
    const room = lobby();
    join(room, "friend", "Ali");
    setReady(room, "friend", true);
    start(room, "host");
    const pack = packFor(room.setup);
    // A device starts from the same board and replays each turn it is sent.
    let device: GameState = createMatch(pack, { seed: 4242, players: room.state!.players.map((p) => ({ id: p.id, leaderId: p.leaderId, party: p.party })) });
    let finished = false;
    for (let guard = 0; guard < 60 && !finished; guard++) {
      const turn = room.state!.turn;
      submit(room, "host", turn, planFor(room, "p1"));
      const out = submit(room, "friend", turn, planFor(room, "p2"));
      for (const t of out.turns) device = playTurn(pack, device, t.plans, t.rng).next;
      finished = out.finished;
      expect(device).toEqual(room.state);
    }
    expect(finished).toBe(true);
    expect(room.status).toBe("finished");
    expect(room.result!.ranking).toHaveLength(3);
    expect(() => submit(room, "host", room.state!.turn, {})).toThrow("isn't being played");
  });
});

describe("resigning", () => {
  const begun = () => {
    const room = lobby();
    join(room, "friend", "Ali");
    setReady(room, "friend", true);
    start(room, "host");
    return room;
  };

  it("hands the seat to the computer for good: the turn goes on without waiting for them, and they can't plan again", () => {
    const room = begun();
    submit(room, "host", 1, planFor(room, "p1"));
    const out = resign(room, "friend");
    // The host had already planned, so the turn resolves with the computer playing the friend's seat.
    expect(out.turns).toHaveLength(1);
    expect(Object.keys(out.turns[0]!.plans.p2!).length).toBeGreaterThan(0);
    expect(view(room, "host")).toMatchObject({ resigned: ["p2"], autopilot: ["p2"] });
    expect(waitingOn(room)).toEqual(["p1"]);
    expect(() => submit(room, "friend", room.state!.turn, {})).toThrow("resigned");
    // Missing the clock doesn't bring them back either: the seat stays the computer's.
    expect(room.resigned).toEqual(["p2"]);
  });

  it("waits for the others' plans before resolving", () => {
    const room = begun();
    expect(resign(room, "friend").turns).toEqual([]);
    expect(waitingOn(room)).toEqual(["p1"]);
    expect(submit(room, "host", 1, planFor(room, "p1")).turns).toHaveLength(1);
  });

  it("plays the match to the end once every person has resigned, sending every turn so devices can replay it", () => {
    const room = begun();
    resign(room, "friend");
    const out = resign(room, "host");
    expect(out.finished).toBe(true);
    expect(room.status).toBe("finished");
    expect(out.turns.length).toBeGreaterThan(5);
    expect(out.turns.map((t) => t.index)).toEqual(out.turns.map((_, i) => i));
    const pack = packFor(room.setup);
    let device: GameState = createMatch(pack, { seed: 4242, players: room.state!.players.map((p) => ({ id: p.id, leaderId: p.leaderId, party: p.party })) });
    for (const t of out.turns) device = playTurn(pack, device, t.plans, t.rng).next;
    expect(device).toEqual(room.state);
  });

  it("refuses people without a seat, and matches not being played", () => {
    const room = lobby();
    join(room, "friend", "Ali");
    setReady(room, "friend", true);
    expect(() => resign(room, "host")).toThrow("isn't being played");
    start(room, "host");
    expect(() => resign(room, "stranger")).toThrow("seat");
  });
});

describe("spectators", () => {
  it("see the match without a seat: every seat, the board and who's watching, but nobody's plan", () => {
    const room = lobby();
    join(room, "friend", "Ali");
    setReady(room, "friend", true);
    start(room, "host");
    submit(room, "host", 1, planFor(room, "p1"));
    expect(seated(room, "fan")).toBe(false);
    const seen = view(room, "fan", 5, ["Sam"]);
    expect(seen).toMatchObject({ you: null, status: "active", submitted: ["p1"], yourPlan: null, watchers: ["Sam"] });
    expect(seen.state).not.toBeNull();
    expect(() => submit(room, "fan", 1, {})).toThrow("seat");
    expect(() => resign(room, "fan")).toThrow("seat");
  });
});

describe("turn timers", () => {
  const timed = (seconds: number) => {
    const room = newRoom("TIME01", "match-2", { ...structuredClone(SETUP), turnSeconds: seconds }, HOST, 99, 0);
    join(room, "friend", "Ali");
    setReady(room, "friend", true);
    start(room, "host", 1000);
    return room;
  };

  it("only offers the listed timers", () => {
    expect(() => checkSetup({ ...SETUP, turnSeconds: 7 })).toThrow("timer");
    expect(() => checkSetup({ ...SETUP, turnSeconds: 3600 })).not.toThrow();
    expect(() => checkSetup({ ...SETUP, turnSeconds: null })).not.toThrow();
  });

  it("sets a deadline each turn, and does nothing before it", () => {
    const room = timed(60);
    expect(room.deadline).toBe(61_000);
    expect(timeout(room, 60_999).turns).toEqual([]);
    submit(room, "host", 1, {}, 2000);
    submit(room, "friend", 1, {}, 3000);
    expect(room.deadline).toBe(63_000); // the next turn's clock starts when the last plan arrives
  });

  it("resolves the turn when time runs out; whoever missed it campaigns with nothing new", () => {
    const room = timed(60);
    const plan = planFor(room, "p1");
    submit(room, "host", 1, plan, 2000);
    expect(waitingOn(room)).toEqual(["p2"]);
    const out = timeout(room, 61_000);
    expect(out.turns).toHaveLength(1);
    expect(out.turns[0]!.plans.p2).toEqual({});
    expect(out.turns[0]!.plans.p1).toEqual(plan);
    expect(room.missed).toMatchObject({ p2: 1 });
    expect(room.missedTotal).toEqual({ p2: 1 });
    expect(room.state!.turn).toBe(2);
  });

  it("hands a seat to the computer after three missed turns in a row, until its person sends a plan again", () => {
    const room = timed(60);
    let clock = 1000;
    for (let i = 0; i < 3; i++) {
      submit(room, "host", room.state!.turn, {}, clock);
      clock = room.deadline!;
      timeout(room, clock);
    }
    expect(room.autopilot).toEqual(["p2"]);
    // The third missed turn was already played by the computer.
    expect(Object.keys(room.log[2]!.plans.p2!).length).toBeGreaterThan(0);
    // On autopilot the friend isn't waited for: the host's plan resolves the turn.
    expect(waitingOn(room)).toEqual(["p1"]);
    expect(submit(room, "host", room.state!.turn, {}, clock).turns).toHaveLength(1);
    // Back from a break: one plan and the seat is theirs again.
    submit(room, "friend", room.state!.turn, {}, clock);
    expect(room.autopilot).toEqual([]);
    expect(room.missed.p2).toBe(0);
    // The run of misses is over, but the total is kept (an achievement is for a match with none).
    expect(room.missedTotal).toEqual({ p2: 3 });
    expect(view(room, "friend").missedTotal).toEqual({ p2: 3 });
  });

  it("waits for the clock, not for nobody, when every person is on autopilot", () => {
    const room = timed(60);
    room.autopilot = ["p1", "p2"];
    expect(waitingOn(room)).toEqual([]);
    expect(timeout(room, room.deadline! - 1).turns).toEqual([]);
    expect(timeout(room, room.deadline!).turns).toHaveLength(1);
  });

  it("has no deadline without a timer", () => {
    const room = lobby();
    join(room, "friend", "Ali");
    setReady(room, "friend", true);
    start(room, "host", 1000);
    expect(room.deadline).toBeNull();
    expect(timeout(room, 10 ** 13).turns).toEqual([]);
  });
});

describe("picks in the lobby", () => {
  it("names a newcomer's placeholder party after them", () => {
    const room = newRoom("PICK01", "m", { ...structuredClone(SETUP), seats: SETUP.seats.map((x, i) => (i === 1 ? { ...x, party: { ...x.party, name: "Friend 1 Party" } } : x)) }, HOST, 1, 0);
    join(room, "friend", "Ali");
    expect(room.seats[1]!.party.name).toBe("Ali Party");
  });

  it("lets each person change their own party, first come first served", () => {
    const room = lobby();
    join(room, "friend", "Ali");
    pick(room, "friend", { name: "  The   Ali  Party ", color: "#D63F8C", emblem: "balloon", leaderId: "andy-burnham" });
    expect(room.seats[1]).toMatchObject({ party: { name: "The Ali Party", color: "#d63f8c", emblem: "balloon" }, leaderId: "andy-burnham" });
    expect(() => pick(room, "host", { color: "#d63f8c" })).toThrow("colour first");
    expect(() => pick(room, "host", { emblem: "balloon" })).toThrow("emblem first");
    expect(() => pick(room, "host", { leaderId: "andy-burnham" })).toThrow("leader");
    expect(() => pick(room, "host", { name: "the ali party" })).toThrow("name");
    expect(() => pick(room, "host", { color: "#123456" })).toThrow("Unknown colour");
    expect(() => pick(room, "stranger", { color: "#7cb518" })).toThrow("seat");
  });

  it("locks picks while ready, and starts only when everyone is", () => {
    const room = lobby();
    join(room, "friend", "Ali");
    expect(() => start(room, "host")).toThrow("everyone is ready");
    setReady(room, "friend", true);
    expect(view(room, "host").seats[1]!.ready).toBe(true);
    expect(() => pick(room, "friend", { color: "#7cb518" })).toThrow("Change my pick");
    setReady(room, "friend", false);
    pick(room, "friend", { color: "#7cb518" });
    setReady(room, "friend", true);
    start(room, "host");
    expect(room.state!.players[1]!.party.color).toBe("#7cb518");
    expect(() => pick(room, "friend", { color: "#d63f8c" })).toThrow("already started");
  });

  it("on Presidential maps, a candidate pick brings its party along", () => {
    const us: MatchSetup = {
      map: "us",
      seats: [seat("p1", "human", "donald-trump", "#c8102e", "megaphone"), seat("p2", "human", "jd-vance", "#e8604c", "owl"), seat("cpu", "ai", "kamala-harris", "#1f4fb4", "lighthouse")],
    };
    const room = newRoom("US0001", "m", us, HOST, 1, 0);
    join(room, "friend", "Ali");
    pick(room, "friend", { leaderId: "ron-desantis" });
    expect(room.seats[1]!.party.name).toBe("Ron DeSantis");
    expect(room.seats[1]!.party.color).not.toBe(room.seats[0]!.party.color);
  });
});

describe("quick matches", () => {
  const people = [
    { accountId: "a1", name: "Ali", party: { name: "Zara Rising", color: "#d9a21b", emblem: "lighthouse" } },
    { accountId: "a2", name: "Sam", party: { name: "Other Lot", color: "#D9A21B", emblem: "lighthouse" } },
    { accountId: "a3", name: "Kim" },
  ];

  it("seats everyone found with a leader from a different real party and their own party where it's free", () => {
    const setup = quickSetup("uk", people, true, 77);
    expect(() => checkSetup(setup)).not.toThrow();
    expect(setup).toMatchObject({ map: "uk", turnSeconds: 300, mode: "ranked" });
    expect(setup.seats.map((s) => s.kind)).toEqual(["human", "human", "human"]);
    expect(setup.seats[0]!.party).toEqual({ name: "Zara Rising", color: "#d9a21b", emblem: "lighthouse" });
    // Sam's saved colour and emblem are taken by then: Sam's own name's party, in free ones.
    expect(setup.seats[1]!.party.name).toBe("Sam Party");
    expect(setup.seats[1]!.party.color).not.toBe("#d9a21b");
    expect(setup.seats[2]!.party.name).toBe("Kim Party");
    const pack = packFor(setup);
    const parties = setup.seats.map((s) => pack.candidates.find((c) => c.id === s.leaderId)!.affiliation);
    expect(new Set(parties).size).toBe(3);
    // The same seed draws the same leaders; another seed may not.
    expect(quickSetup("uk", people, true, 77).seats.map((s) => s.leaderId)).toEqual(setup.seats.map((s) => s.leaderId));
  });

  it("follows the candidates' parties on the Presidential map", () => {
    const setup = quickSetup("us", people.slice(0, 2), false, 5);
    expect(setup.mode).toBe("quick");
    expect(() => checkSetup(setup)).not.toThrow();
    const pack = packFor(setup);
    expect(setup.seats[0]!.party.name).toBe(pack.candidates.find((c) => c.id === setup.seats[0]!.leaderId)!.name);
  });

  it("starts with everyone seated and ready, the clock running", () => {
    const setup = quickSetup("pk", people, false, 9);
    const room = newQuickRoom("QUICK1", "m-q", setup, people, 9, 1000);
    expect(room.status).toBe("active");
    expect(room.seats.map((s) => s.accountId)).toEqual(["a1", "a2", "a3"]);
    expect(room.seats[0]!.party.name).toBe("Zara Rising");
    expect(room.deadline).toBe(1000 + 300_000);
    expect(view(room, "a3").you).toBe("p3");
  });
});


describe("eight players", () => {
  it("allows up to eight seats, with each party's income lower past five, and refuses nine", () => {
    const eight = quickSetup("uk", Array.from({ length: 8 }, (_, i) => ({ accountId: `a${i}`, name: `P${i}` })), false, 11);
    expect(eight.seats).toHaveLength(8);
    expect(() => checkSetup(eight)).not.toThrow();
    const room = newQuickRoom("EIGHT8", "m-8", eight, Array.from({ length: 8 }, (_, i) => ({ accountId: `a${i}`, name: `P${i}` })), 11, 1000);
    expect(room.status).toBe("active");
    expect(room.state!.players).toHaveLength(8);
    expect(room.state!.players[0]!.money).toBe(baseIncomeFor(packFor(eight), 8));
    expect(room.state!.players[0]!.money).toBeLessThan(packFor(eight).rules.baseIncome * 0.75);
    expect(() => checkSetup({ ...eight, seats: [...eight.seats, { ...eight.seats[0]!, id: "p9" }] })).toThrow("2 to 8");
  });
});
