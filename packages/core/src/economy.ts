import { groupModifier, roundMoney } from "./costs.js";
import { meterOf, regionLeader, regionRanking } from "./standing.js";
import type { GameState, GroupDef, MapPack, PlayerState, TurnEvent } from "./types.js";

/** Every meter on the board: regions first, then national groups, in pack order. Payments follow this order. */
export function trackIds(pack: MapPack): string[] {
  return [...pack.regions.map((r) => r.id), ...pack.groups.filter((g) => g.kind === "national").map((g) => g.id)];
}

export function isRegion(pack: MapPack, trackId: string): boolean {
  return pack.regions.some((r) => r.id === trackId);
}

export function nationalGroup(pack: MapPack, trackId: string): GroupDef | undefined {
  return pack.groups.find((g) => g.id === trackId && g.kind === "national");
}

/** Group wallets that can pay for steps on a track: the region's state groups and every national group. Base money always can. */
export function eligibleWallets(pack: MapPack, trackId: string): string[] {
  const region = isRegion(pack, trackId);
  return pack.groups.filter((g) => g.kind === "national" || (region && g.regions.includes(trackId))).map((g) => g.id);
}

/** The order wallets pay for a step: eligible group wallets with money, smallest balance first, then base money. */
export function paymentOrder(pack: MapPack, player: PlayerState, trackId: string): string[] {
  const groupOrder = pack.groups.map((g) => g.id);
  const groups = eligibleWallets(pack, trackId)
    .filter((id) => (player.wallets[id] ?? 0) > 0)
    .sort((a, b) => (player.wallets[a] ?? 0) - (player.wallets[b] ?? 0) || groupOrder.indexOf(a) - groupOrder.indexOf(b));
  return [...groups, "base"];
}

/** Money a player can put into a track this turn, across every eligible wallet. */
export function spendable(pack: MapPack, player: PlayerState, trackId: string): number {
  return eligibleWallets(pack, trackId).reduce((a, id) => a + (player.wallets[id] ?? 0), player.money);
}

/** A player's money in every wallet. */
export function totalMoney(player: PlayerState): number {
  return Object.values(player.wallets).reduce((a, b) => a + b, player.money);
}

/**
 * Takes a cost from the player's wallets in payment order, changing the player. Returns how much came from each wallet
 * ("base" for base money), or null without changing anything if the eligible wallets can't cover it.
 */
export function pay(pack: MapPack, player: PlayerState, trackId: string, amount: number): Record<string, number> | null {
  if (spendable(pack, player, trackId) < amount) return null;
  const paidFrom: Record<string, number> = {};
  let left = amount;
  for (const id of paymentOrder(pack, player, trackId)) {
    if (left === 0) break;
    const balance = id === "base" ? player.money : (player.wallets[id] ?? 0);
    const take = Math.min(balance, left);
    if (take === 0) continue;
    if (id === "base") player.money -= take;
    else player.wallets[id] = balance - take;
    paidFrom[id] = take;
    left -= take;
  }
  return paidFrom;
}

/** Takes an allocation made by payPlan (wallet id, or "base", to amount) out of the player's money, changing the player. */
export function applyPayment(player: PlayerState, paidFrom: Record<string, number>): void {
  for (const [id, amount] of Object.entries(paidFrom)) {
    if (id === "base") player.money -= amount;
    else player.wallets[id] = (player.wallets[id] ?? 0) - amount;
  }
}

/**
 * How a whole turn's moves are paid, or null when they can't be. Each track is first paid in the usual order (pay):
 * pack order, smallest group wallet first, then base money. That order can strand money, though: a region may use up a
 * national group's wallet that only a national meter could have spent, and the plan then looks unaffordable although
 * every wallet could have been spent somewhere. When that happens the moves are shared out exactly instead, spending as
 * much group money as possible (so the least base money), by the largest flow from wallets to the tracks they may pay.
 */
export function payPlan(pack: MapPack, player: PlayerState, costs: [string, number][]): Record<string, Record<string, number>> | null {
  const trial = structuredClone(player);
  const sequential: Record<string, Record<string, number>> = {};
  let ok = true;
  for (const [track, cost] of costs) {
    const paid = pay(pack, trial, track, cost);
    if (paid === null) {
      ok = false;
      break;
    }
    sequential[track] = paid;
  }
  if (ok) return sequential;
  return exactPayment(pack, player, costs);
}

function exactPayment(pack: MapPack, player: PlayerState, costs: [string, number][]): Record<string, Record<string, number>> | null {
  const wallets = Object.keys(player.wallets).filter((id) => (player.wallets[id] ?? 0) > 0);
  const n = 2 + wallets.length + costs.length;
  const SRC = 0, SINK = 1;
  const wallet = (i: number) => 2 + i;
  const track = (j: number) => 2 + wallets.length + j;
  const cap: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  wallets.forEach((id, i) => (cap[SRC]![wallet(i)] = player.wallets[id]!));
  costs.forEach(([t, cost], j) => {
    cap[track(j)]![SINK] = cost;
    const eligible = eligibleWallets(pack, t);
    wallets.forEach((id, i) => {
      if (eligible.includes(id)) cap[wallet(i)]![track(j)] = Number.MAX_SAFE_INTEGER;
    });
  });
  const flow: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  // Augmenting paths (breadth first, in a fixed order, so the answer is always the same).
  for (;;) {
    const prev = new Array<number>(n).fill(-1);
    prev[SRC] = SRC;
    const queue = [SRC];
    while (queue.length > 0 && prev[SINK] === -1) {
      const u = queue.shift()!;
      for (let v = 0; v < n; v++) if (prev[v] === -1 && cap[u]![v]! - flow[u]![v]! > 0) { prev[v] = u; queue.push(v); }
    }
    if (prev[SINK] === -1) break;
    let push = Infinity;
    for (let v = SINK; v !== SRC; v = prev[v]!) push = Math.min(push, cap[prev[v]!]![v]! - flow[prev[v]!]![v]!);
    for (let v = SINK; v !== SRC; v = prev[v]!) { flow[prev[v]!]![v]! += push; flow[v]![prev[v]!]! -= push; }
  }
  const out: Record<string, Record<string, number>> = {};
  let base = 0;
  costs.forEach(([t, cost], j) => {
    const paid: Record<string, number> = {};
    let got = 0;
    wallets.forEach((id, i) => {
      const f = flow[wallet(i)]![track(j)]!;
      if (f > 0) { paid[id] = f; got += f; }
    });
    if (got < cost) { paid["base"] = cost - got; base += cost - got; }
    out[t] = paid;
  });
  return base <= player.money ? out : null;
}

export const MAX_PLAYERS = 8;

/**
 * The base income each party gets (and starts with) at a table of this many players. More parties share the same map
 * and the same voters, so each extra player takes 15% off the previous figure, rounded to a round number: starting
 * from the pack's figure for two players, the UK's £175K goes £150K, £130K, £110K, £90K, £80K, £70K for three to eight. Group incomes shrink by the same ratio (groupIncomeFor).
 * The rounding unit is a tenth of the figure's power of ten (10K for the UK and the US, 1M for Pakistan's rupees).
 */
export function baseIncomeFor(pack: MapPack, players: number): number {
  const unit = 10 ** (Math.floor(Math.log10(pack.rules.baseIncome)) - 1);
  let income = pack.rules.baseIncome;
  for (let n = 3; n <= players; n++) income = Math.round((income * 0.85) / unit) * unit;
  return roundMoney(pack, income);
}

/** What a group pays its controller each turn at a table this size: its listed income, cut by the same ratio as the base income. */
export function groupIncomeFor(pack: MapPack, group: GroupDef, players: number): number {
  return roundMoney(pack, (group.income * baseIncomeFor(pack, players)) / pack.rules.baseIncome);
}

/** Sum of the group's regions' campaign costs; control needs leads worth more than half of it. */
export function groupCampaignCost(pack: MapPack, group: GroupDef): number {
  return pack.regions.filter((r) => group.regions.includes(r.id)).reduce((a, r) => a + r.baseCost, 0);
}

/**
 * Who controls a group, or null. State group: the player leading regions worth more than half of the group's total
 * campaign cost (any lead counts, in contention or not; exactly half is nobody). National group: the player leading
 * its meter with at least 3 steps (the contention threshold).
 */
export function groupController(pack: MapPack, state: GameState, groupId: string): string | null {
  const group = pack.groups.find((g) => g.id === groupId);
  if (!group) throw new Error(`Unknown group "${groupId}"`);
  if (group.kind === "national") {
    const top = regionRanking(state, groupId)[0];
    return top !== undefined && meterOf(state, groupId, top).steps >= pack.rules.contentionAt ? top : null;
  }
  const half = groupCampaignCost(pack, group) / 2;
  const led: Record<string, number> = {};
  for (const r of pack.regions) {
    if (!group.regions.includes(r.id)) continue;
    const leader = regionLeader(state, r.id);
    if (leader !== null) led[leader] = (led[leader] ?? 0) + r.baseCost;
  }
  const winner = Object.entries(led).find(([, cost]) => cost > half);
  return winner ? winner[0] : null;
}

export function controllers(pack: MapPack, state: GameState): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const g of pack.groups) out[g.id] = groupController(pack, state, g.id);
  return out;
}

/** Income multiplier from a player's modifier on a group: +25% turns 50K into 62.5K. Clamped like step costs. */
export function incomeMultiplier(pack: MapPack, player: PlayerState, groupId: string): number {
  const m = 1 + groupModifier(pack, player, groupId) / 100;
  return Math.min(pack.rules.costClampMax, Math.max(pack.rules.costClampMin, m));
}

/** Gives every player base money and income from each group they control right now. Unspent money of every kind carries over. */
export function grantIncome(pack: MapPack, state: GameState, events: TurnEvent[]): void {
  const ctrl = controllers(pack, state);
  for (const player of state.players) {
    if (player.eliminated !== undefined) continue;
    player.money += baseIncomeFor(pack, state.players.length);
    const groups: Record<string, number> = {};
    for (const g of pack.groups) {
      if (ctrl[g.id] !== player.id) continue;
      const amount = roundMoney(pack, groupIncomeFor(pack, g, state.players.length) * incomeMultiplier(pack, player, g.id));
      player.wallets[g.id] = (player.wallets[g.id] ?? 0) + amount;
      groups[g.id] = amount;
    }
    events.push({ type: "income", playerId: player.id, base: baseIncomeFor(pack, state.players.length), groups });
  }
}

/** Events for groups that changed hands between two moments. Money already in a wallet stays when control is lost. */
export function controlChanges(before: Record<string, string | null>, after: Record<string, string | null>): TurnEvent[] {
  const events: TurnEvent[] = [];
  for (const [groupId, now] of Object.entries(after)) {
    const was = before[groupId] ?? null;
    if (was === now) continue;
    if (was !== null) events.push({ type: "control_lost", groupId, playerId: was });
    if (now !== null) events.push({ type: "control_gained", groupId, playerId: now });
  }
  return events;
}
