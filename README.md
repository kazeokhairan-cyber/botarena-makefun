# botarena-makefun

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/kazeokhairan-cyber/botarena-makefun/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/kazeokhairan-cyber/botarena-makefun/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a replayable duel arena for autonomous bots. Two bot strategies bid in
secret on delivery orders; you watch the duel live, replay a loss order by order with the
reason each order was won or lost, run a round-robin leaderboard, and compare two versions
of your bot on identical seeds against the same opponents.

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity units** and pays at most **8–28 points** (the price ceiling).
- Each bot starts **each of the two playings** with **24 capacity units**.
- On every order both bots see the order size, the price ceiling and their own remaining capacity. Each submits one hidden integer bid, or passes.
- A bid is valid only if it is **above the bot's cost (3 points per capacity unit)**, **not above the ceiling**, and the bot has enough capacity left.
- The **lowest valid bid wins**. On equal bids the fixed seat priority decides: **Seat 1**.
- An order with **no valid bid goes to nobody** (a large order with a low ceiling can leave no bid above cost).
- The winner spends the capacity and earns **its own bid minus its cost**.
- Every order sequence is played **twice with the seats swapped**. The higher total score wins the duel; equal totals are a draw.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080. No build step, no network requests, no dependencies:
`game/` is plain static files (readable ES modules under `game/src/`). Any static file
server works too.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step forward and back through all 60 orders (30 × 2 playings), with both bids, the winner, capacity left and running score visible. Click any order in the strip to jump to it.
2. **Replay** — open any finished duel from its seed and step through every order; each step shows *why* the order was won or lost. The seed and the duel-log hash are shown large, and "Rebuild & verify hash" re-runs the duel from the seed alone and compares hashes.
3. **Leaderboard** — round-robin of all built-in bots (each pair duels on four seeds; every duel already plays both seat orders), with wins, draws, losses, league points (3 per win, 1 per draw), average score and a head-to-head matrix.
4. **Version comparison** — run bot version X and version Y against the same three opponents on the same seeds; see the total difference, per-opponent and per-seed scores, and the list of orders where the result changed.
5. **Developer page** — the bot interface, a parameter-based custom-bot tester, and JSON export/import of a full duel log (import recomputes the hash and flags tampering).

## Built-in bots

Eight deterministic reference bots: **Sprint 1.0/2.0** (bids low to win volume),
**Marge 1.0/2.0** (bids for margin), **Taktik 1.0/2.0** (adapts to remaining capacity and
orders left; 2.0 keeps a margin share and spends down in the endgame), **Zufall-fix**
(seeded pseudo-random) and **Knauser** (miser: small rich orders only).

## Determinism

The same seed and the same two bots always produce exactly the same duel log. Order
generation and each bot's private random stream are seeded (mulberry32); bots must use
`state.random()`, never `Math.random()`. The log hash is FNV-1a over the canonical JSON
of the log (keys sorted, hash field excluded), shown on the arena and replay screens.

## The bot interface — how to add a bot

A bot is a plain object with one function. `bid(state)` receives only what a bot may see
and returns one hidden integer bid, or `null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'My Bot', version: '1.0',
  bid(state) {
    // state.orderIndex  1..30      state.ordersLeft  30..1
    // state.size        1..5       state.ceiling     8..28
    // state.cost        3 * size   state.myCapacity  0..24
    // state.seat        1 | 2      state.playing     1 | 2
    // state.random()    seeded stream (deterministic!)
    if (state.myCapacity < state.size) return null;
    if (state.ceiling <= state.cost) return null; // no valid bid exists
    return state.cost + 2; // valid: above cost, at/under ceiling
  },
};
```

Add it to `BUILT_IN_BOTS` in `game/src/bot-interface-and-reference-bots.js` and it joins
the arena, the leaderboard and version comparison automatically. The engine validates
every bid, so an invalid bid simply loses that order (the replay explains why).

## Source map

- `game/src/duel-engine-sealed-bid-rules.js` — order generation, bid judging, order resolution, `runDuel`
- `game/src/bot-interface-and-reference-bots.js` — the bot interface and the eight reference bots
- `game/src/duel-log-export-import-hash.js` — canonical JSON, log hash, export/import with validation
- `game/src/leaderboard-round-robin.js` — round-robin league table and head-to-head matrix
- `game/src/version-comparison-same-seeds.js` — X-vs-Y comparison and changed-order diff
- `game/src/arena-ui.js` — the five screens, all driven by the engine above

## License

MIT — see `LICENSE`. No third-party libraries are used.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
