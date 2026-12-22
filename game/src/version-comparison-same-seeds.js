// Version comparison: bot version X and version Y face the same three opponents on the
// same seeds, so every difference comes from the version change, never from the deal.
// The report shows the score difference per opponent and lists every order whose result
// changed between the X duel and the Y duel on that seed.
import { runDuel } from './duel-engine-sealed-bid-rules.js';

export function compareBotVersions(botX, botY, opponents, seeds) {
  const perOpponent = opponents.map((opponent) => {
    const rows = seeds.map((seed) => {
      const logX = runDuel(botX, opponent, seed);
      const logY = runDuel(botY, opponent, seed);
      return {
        seed,
        logX, logY,
        scoreX: logX.totals[botX.id],
        scoreY: logY.totals[botY.id],
        opponentScoreX: logX.totals[opponent.id],
        opponentScoreY: logY.totals[opponent.id],
        changedOrders: diffDuelOrders(logX, logY, botX.id, botY.id, opponent.id),
      };
    });
    const totalX = rows.reduce((sum, row) => sum + row.scoreX, 0);
    const totalY = rows.reduce((sum, row) => sum + row.scoreY, 0);
    return { opponent, rows, totalX, totalY, difference: totalY - totalX };
  });
  const grandX = perOpponent.reduce((sum, row) => sum + row.totalX, 0);
  const grandY = perOpponent.reduce((sum, row) => sum + row.totalY, 0);
  const changedOrders = perOpponent.flatMap((row) =>
    row.rows.flatMap((seedRow) => seedRow.changedOrders.map((change) => ({
      ...change, opponentId: row.opponent.id, seed: seedRow.seed,
    }))))
    // Global order: outcome flips first, then biggest profit swings.
    .sort((a, b) => Number(b.outcomeX !== b.outcomeY) - Number(a.outcomeX !== a.outcomeY)
      || Math.abs(b.profitDelta) - Math.abs(a.profitDelta));
  return { botX, botY, opponents, seeds, perOpponent, grandX, grandY, difference: grandY - grandX, changedOrders };
}

// Orders where the outcome for the tested bot differs between the two duels:
// won vs lost vs nobody, or the same win at a different profit.
export function diffDuelOrders(logX, logY, botXId, botYId, opponentId) {
  const changes = [];
  for (let playing = 0; playing < 2; playing++) {
    for (let i = 0; i < 30; i++) {
      const ex = logX.playings[playing].events[i];
      const ey = logY.playings[playing].events[i];
      const outcomeX = outcomeFor(ex, botXId, opponentId);
      const outcomeY = outcomeFor(ey, botYId, opponentId);
      if (outcomeX.label !== outcomeY.label || outcomeX.profit !== outcomeY.profit) {
        changes.push({
          playing: playing + 1,
          order: ex.order, size: ex.size, ceiling: ex.ceiling,
          bidX: bidOf(logX, playing, ex, botXId),
          bidY: bidOf(logY, playing, ey, botYId),
          outcomeX: outcomeX.label, outcomeY: outcomeY.label,
          profitX: outcomeX.profit, profitY: outcomeY.profit,
          profitDelta: outcomeY.profit - outcomeX.profit,
        });
      }
    }
  }
  // Outcome flips (won/lost/nobody changed) first, then the biggest profit swings.
  return changes.sort((a, b) =>
    Number(b.outcomeX !== b.outcomeY) - Number(a.outcomeX !== a.outcomeY)
    || Math.abs(b.profitDelta) - Math.abs(a.profitDelta));
}

function outcomeFor(event, botId, opponentId) {
  if (event.winnerBotId === botId) return { label: 'won', profit: event.profit };
  if (event.winnerBotId === opponentId) return { label: 'lost', profit: 0 };
  return { label: 'nobody', profit: 0 };
}

function bidOf(log, playing, event, botId) {
  const seat = log.playings[playing].seats.indexOf(botId);
  return event.bids[seat];
}
