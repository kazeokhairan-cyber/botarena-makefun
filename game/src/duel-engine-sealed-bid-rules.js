// BotArena duel engine: the sealed-bid delivery-order rules, exactly as briefed.
// 30 orders (size 1-5, ceiling 8-28) - 24 capacity per bot per playing - cost 3/unit -
// lowest valid bid wins, equal bids go to Seat 1 - the sequence is played twice, seats swapped.
import { hashDuelLog } from './duel-log-export-import-hash.js';

export const RULES = Object.freeze({
  ordersPerSequence: 30,
  minOrderSize: 1,
  maxOrderSize: 5,
  minCeiling: 8,
  maxCeiling: 28,
  startingCapacity: 24,
  costPerUnit: 3,
  playingsPerDuel: 2,
  tiePrioritySeat: 1, // fixed and shown in the UI: Seat 1 wins equal valid bids
});

// Deterministic PRNG (mulberry32): the same seed always deals the same order sequence.
export function seededRandom(seed) {
  let a = (seed >>> 0) || 1;
  return function nextRandom() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 delivery orders for a seed: size 1-5 capacity units, price ceiling 8-28 points.
export function generateOrderSequence(seed) {
  const rand = seededRandom(seed);
  const orders = [];
  for (let i = 0; i < RULES.ordersPerSequence; i++) {
    const size = RULES.minOrderSize + Math.floor(rand() * (RULES.maxOrderSize - RULES.minOrderSize + 1));
    const ceiling = RULES.minCeiling + Math.floor(rand() * (RULES.maxCeiling - RULES.minCeiling + 1));
    orders.push({ index: i + 1, size, ceiling, cost: size * RULES.costPerUnit });
  }
  return orders;
}

// Why a bid counts or not. A bid is valid only above cost, at or under the ceiling,
// an integer, and only while the bot still has enough capacity for the order.
export function judgeBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer bid' };
  if (capacityLeft < order.size) return { valid: false, reason: 'not enough capacity left' };
  if (bid <= order.cost) return { valid: false, reason: `bid ${bid} is not above cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: 'valid bid' };
}

// Resolve one order from the two sealed bids. Lowest valid bid wins; equal valid bids
// go to Seat 1 (the fixed seat priority); no valid bid means nobody wins the order.
export function resolveOrder(order, bids, capacities) {
  const judged = bids.map((bid, seat) => judgeBid(bid, order, capacities[seat]));
  const validSeats = [0, 1].filter((seat) => judged[seat].valid);
  let winnerSeat = null;
  let why;
  if (validSeats.length === 0) {
    why = order.ceiling <= order.cost
      ? `No valid bid is possible: ceiling ${order.ceiling} never beats cost ${order.cost}, so nobody wins this order.`
      : 'No valid bid was made, so nobody wins this order.';
  } else if (validSeats.length === 1) {
    winnerSeat = validSeats[0];
    why = `Only Seat ${winnerSeat + 1} bid validly (${bids[winnerSeat]}); the other bid ${describeBid(bids[1 - winnerSeat])} (${judged[1 - winnerSeat].reason}).`;
  } else if (bids[0] === bids[1]) {
    winnerSeat = RULES.tiePrioritySeat - 1;
    why = `Equal valid bids of ${bids[0]}: fixed seat priority gives the order to Seat ${RULES.tiePrioritySeat}.`;
  } else {
    winnerSeat = bids[0] < bids[1] ? 0 : 1;
    why = `Lowest valid bid wins: ${bids[winnerSeat]} beats ${bids[1 - winnerSeat]}.`;
  }
  const profit = winnerSeat === null ? 0 : bids[winnerSeat] - order.cost;
  return { judged, winnerSeat, profit, why };
}

export function describeBid(bid) {
  return bid === null || bid === undefined ? 'passed' : `bid ${bid}`;
}

// One playing of the sequence: seats[0] sits in Seat 1, seats[1] in Seat 2.
// Each bot starts this playing with 24 capacity units, whatever happened before.
export function playSequence(orders, seats, seed, playingNumber) {
  const capacities = [RULES.startingCapacity, RULES.startingCapacity];
  const scores = [0, 0];
  const wins = [0, 0];
  // Each bot gets its own seeded stream, so pseudo-random bots stay deterministic.
  const botRandom = seats.map((bot, seat) => seededRandom((seed ^ (playingNumber * 0x9e3779b9) ^ ((seat + 1) * 0x85ebca6b) ^ hashString(bot.id)) >>> 0));
  const events = orders.map((order, i) => {
    const bids = seats.map((bot, seat) => {
      const state = {
        orderIndex: order.index,
        ordersTotal: RULES.ordersPerSequence,
        ordersLeft: RULES.ordersPerSequence - i,
        size: order.size,
        ceiling: order.ceiling,
        costPerUnit: RULES.costPerUnit,
        cost: order.cost,
        myCapacity: capacities[seat],
        seat: seat + 1,
        playing: playingNumber,
        random: botRandom[seat],
      };
      const bid = bot.bid(state);
      return bid === undefined ? null : bid;
    });
    const before = { capacities: [...capacities], scores: [...scores] };
    const { judged, winnerSeat, profit, why } = resolveOrder(order, bids, capacities);
    if (winnerSeat !== null) {
      capacities[winnerSeat] -= order.size;
      scores[winnerSeat] += profit;
      wins[winnerSeat] += 1;
    }
    return {
      order: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bids, valid: judged.map((j) => j.valid), bidReasons: judged.map((j) => j.reason),
      winnerSeat: winnerSeat === null ? null : winnerSeat + 1,
      winnerBotId: winnerSeat === null ? null : seats[winnerSeat].id,
      profit, why,
      capacityBefore: before.capacities, capacityAfter: [...capacities],
      scoreBefore: before.scores, scoreAfter: [...scores],
    };
  });
  return {
    playing: playingNumber,
    seats: seats.map((bot) => bot.id),
    events,
    scores: [...scores],
    wins: [...wins],
    capacityLeft: [...capacities],
  };
}

// A full duel: the same 30-order sequence played twice with the seats swapped.
// Bot A is Seat 1 in playing 1 and Seat 2 in playing 2. Higher total wins; equal is a draw.
export function runDuel(botA, botB, seed) {
  const orders = generateOrderSequence(seed);
  const playing1 = playSequence(orders, [botA, botB], seed, 1);
  const playing2 = playSequence(orders, [botB, botA], seed, 2);
  const totals = [
    playing1.scores[0] + playing2.scores[1],
    playing1.scores[1] + playing2.scores[0],
  ];
  const winnerBotId = totals[0] === totals[1] ? null : (totals[0] > totals[1] ? botA.id : botB.id);
  const log = {
    app: 'BotArena',
    logVersion: 1,
    seed,
    bots: { A: botA.id, B: botB.id },
    rules: {
      orders: RULES.ordersPerSequence,
      startingCapacityPerPlaying: RULES.startingCapacity,
      costPerUnit: RULES.costPerUnit,
      tiePriority: 'Seat 1 wins equal valid bids',
      noValidBid: 'nobody wins the order',
      format: 'same sequence twice, seats swapped',
    },
    orders,
    playings: [playing1, playing2],
    totals: { [botA.id]: totals[0], [botB.id]: totals[1] },
    winnerBotId,
    result: winnerBotId === null ? 'draw' : `${winnerBotId} wins ${Math.max(...totals)}-${Math.min(...totals)}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Small stable string hash, used to seed each bot's private random stream.
export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
