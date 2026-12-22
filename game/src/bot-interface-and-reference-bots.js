// The BotArena bot interface and the built-in reference bots.
// A bot is a plain object { id, name, version, blurb, bid(state) } where bid returns
// one hidden integer bid, or null to pass. The state holds only what a bot may see:
// the order size, the price ceiling and its own remaining capacity (plus the clock).

export function defineBot({ id, name, version, blurb, color, bid }) {
  return Object.freeze({ id, name, version, blurb, color, bid });
}

// Helper every bot shares: the lowest bid that is still valid (above cost).
export function lowestValidBid(state) {
  return state.cost + 1;
}

// Helper: clamp a wanted bid into the valid window, or pass when no valid bid exists.
export function bidWithinRules(state, wanted) {
  if (state.myCapacity < state.size) return null;
  const bid = Math.round(wanted);
  if (bid <= state.cost || bid > state.ceiling) return null;
  return bid;
}

// Sprint: bids as low as it dares to win volume, spending capacity early and often.
export const sprintV1 = defineBot({
  id: 'sprint-v1', name: 'Sprint', version: '1.0', color: '#ff7847',
  blurb: 'Bids cost+1 on almost everything to win volume before its 24 capacity runs out.',
  bid(state) {
    if (state.ceiling <= state.cost) return null;
    return bidWithinRules(state, state.cost + 1);
  },
});

// Sprint 2.0: still hungry, but skips thin orders when capacity is getting scarce.
export const sprintV2 = defineBot({
  id: 'sprint-v2', name: 'Sprint', version: '2.0', color: '#ffb347',
  blurb: 'Volume bidder with a scarcity brake: saves its last capacity for richer orders.',
  bid(state) {
    if (state.ceiling <= state.cost) return null;
    const margin = state.ceiling - state.cost;
    if (state.myCapacity <= 8 && state.ordersLeft > 6 && margin < 6) return null;
    const shade = state.size >= 4 ? 2 : 1;
    return bidWithinRules(state, state.cost + shade);
  },
});

// Marge: bids for margin. She only plays when the ceiling leaves real profit per unit,
// and asks for a healthy slice of it instead of racing to the bottom.
export const margeV1 = defineBot({
  id: 'marge-v1', name: 'Marge', version: '1.0', color: '#4cc9f0',
  blurb: 'Margin hunter: passes on thin orders, bids mid-way between cost and ceiling.',
  bid(state) {
    const headroom = state.ceiling - state.cost;
    if (headroom < 4) return null;
    return bidWithinRules(state, state.cost + Math.max(2, Math.round(headroom * 0.45)));
  },
});

// Marge 2.0: margin per capacity unit decides, and she loosens up late in the sequence.
export const margeV2 = defineBot({
  id: 'marge-v2', name: 'Marge', version: '2.0', color: '#4361ee',
  blurb: 'Prices profit per capacity unit; discounts when orders are running out.',
  bid(state) {
    const headroom = state.ceiling - state.cost;
    if (headroom < 3) return null;
    const lateDiscount = state.ordersLeft <= 8 ? 0.22 : 0.4;
    if (state.myCapacity > state.ordersLeft * 1.2) return bidWithinRules(state, state.cost + 2);
    return bidWithinRules(state, state.cost + Math.max(2, Math.round(headroom * lateDiscount)));
  },
});

// Taktik 1.0: adapts to remaining capacity and orders left. Rich capacity -> bid low
// and take the order; scarce capacity -> only bid when the margin per unit is strong.
export const taktikV1 = defineBot({
  id: 'taktik-v1', name: 'Taktik', version: '1.0', color: '#80ed99',
  blurb: 'Adapts to capacity and orders left: aggressive when rich, picky when scarce.',
  bid(state) {
    const headroom = state.ceiling - state.cost;
    if (headroom < 1) return null;
    const capacityPerOrder = state.myCapacity / Math.max(1, state.ordersLeft);
    if (capacityPerOrder > 1.4) return bidWithinRules(state, state.cost + 1);
    if (capacityPerOrder > 0.8) return bidWithinRules(state, state.cost + Math.max(1, Math.round(headroom * 0.25)));
    if (headroom / state.size < 2.2) return null;
    return bidWithinRules(state, state.cost + Math.max(2, Math.round(headroom * 0.35)));
  },
});

// Taktik 2.0: version 1.0 raced to the bottom and won orders too cheaply. 2.0 keeps
// a margin share of the headroom at every capacity level, demands more profit per unit
// when capacity is scarce, and still spends down in the endgame (capacity left after
// order 30 is worthless). Tuned over simulated duels against the whole roster.
export const taktikV2 = defineBot({
  id: 'taktik-v2', name: 'Taktik', version: '2.0', color: '#2ec4b6',
  blurb: 'Taktik that keeps its margin: headroom share at every capacity level, endgame spend-down.',
  bid(state) {
    const headroom = state.ceiling - state.cost;
    if (headroom < 1) return null;
    const capacityPerOrder = state.myCapacity / Math.max(1, state.ordersLeft);
    if (state.ordersLeft <= 4 && state.myCapacity >= state.size) {
      return bidWithinRules(state, state.cost + Math.max(1, Math.round(headroom * 0.15)));
    }
    if (capacityPerOrder > 1.4) return bidWithinRules(state, state.cost + Math.max(1, Math.round(headroom * 0.25)));
    if (capacityPerOrder > 0.8) return bidWithinRules(state, state.cost + Math.max(1, Math.round(headroom * 0.35)));
    if (headroom / state.size < 2.6) return null;
    return bidWithinRules(state, state.cost + Math.max(2, Math.round(headroom * 0.5)));
  },
});

// Zufall-fix: seeded pseudo-random. Wild, but the same seed always replays the same bids.
export const zufallFix = defineBot({
  id: 'zufall-fix', name: 'Zufall-fix', version: '1.0', color: '#f72585',
  blurb: 'Seeded pseudo-random bids between cost and ceiling; chaotic, yet replayable.',
  bid(state) {
    const headroom = state.ceiling - state.cost;
    if (headroom < 1) return null;
    if (state.random() < 0.18) return null;
    const bid = state.cost + 1 + Math.floor(state.random() * headroom);
    return bidWithinRules(state, bid);
  },
});

// Knauser: the miser. Never bids more than cost+2, and only on small, rich orders.
export const knauser = defineBot({
  id: 'knauser-v1', name: 'Knauser', version: '1.0', color: '#ffd166',
  blurb: 'Miser: tiny orders only, never more than cost+2, hoards capacity for bargains.',
  bid(state) {
    if (state.size > 3) return null;
    if (state.ceiling - state.cost < 5) return null;
    return bidWithinRules(state, state.cost + 2);
  },
});

// Every built-in bot shipped with the app. The leaderboard round-robins all of these.
export const BUILT_IN_BOTS = [sprintV1, sprintV2, margeV1, margeV2, taktikV1, taktikV2, zufallFix, knauser];

export function botById(id) {
  return BUILT_IN_BOTS.find((bot) => bot.id === id) || null;
}

export function botLabel(bot) {
  return `${bot.name} ${bot.version}`;
}

// Build a custom bot from developer-page parameters (no code evaluation needed).
export function makeCustomBot({ marginShare, minProfitPerUnit, reserveCapacity }) {
  return defineBot({
    id: 'custom-bot', name: 'My Bot', version: 'custom', color: '#c77dff',
    blurb: 'Your parameters from the developer page.',
    bid(state) {
      const headroom = state.ceiling - state.cost;
      if (headroom < 1) return null;
      if (state.ordersLeft > 5 && state.myCapacity - state.size < reserveCapacity && headroom / state.size < minProfitPerUnit * 1.5) return null;
      if (headroom / state.size < minProfitPerUnit) return null;
      return bidWithinRules(state, state.cost + Math.max(1, Math.round(headroom * marginShare)));
    },
  });
}
