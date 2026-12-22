// Leaderboard: a round-robin of every built-in bot. Each pair meets on the same set of
// seeds, and every duel already plays its order sequence twice with the seats swapped,
// so no bot keeps the Seat 1 tie priority for a whole duel. League points: 3 per duel
// win, 1 per draw, 0 per loss. Average score is the mean duel total.
import { runDuel } from './duel-engine-sealed-bid-rules.js';

export function runRoundRobin(bots, seeds) {
  const table = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, points: 0,
    scoreFor: 0, scoreAgainst: 0, ordersWon: 0,
  }]));
  const matrix = new Map(); // "aId|bId" -> { wins, draws, losses, scoreFor, scoreAgainst }
  const duels = [];

  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const a = bots[i];
      const b = bots[j];
      const cell = { wins: 0, draws: 0, losses: 0, scoreFor: 0, scoreAgainst: 0 };
      for (const seed of seeds) {
        const log = runDuel(a, b, seed);
        duels.push(log);
        const rowA = table.get(a.id);
        const rowB = table.get(b.id);
        const totalA = log.totals[a.id];
        const totalB = log.totals[b.id];
        rowA.played += 1; rowB.played += 1;
        rowA.scoreFor += totalA; rowA.scoreAgainst += totalB;
        rowB.scoreFor += totalB; rowB.scoreAgainst += totalA;
        rowA.ordersWon += countOrdersWon(log, a.id);
        rowB.ordersWon += countOrdersWon(log, b.id);
        cell.scoreFor += totalA; cell.scoreAgainst += totalB;
        if (totalA > totalB) {
          rowA.wins += 1; rowB.losses += 1; rowA.points += 3; cell.wins += 1;
        } else if (totalB > totalA) {
          rowB.wins += 1; rowA.losses += 1; rowB.points += 3; cell.losses += 1;
        } else {
          rowA.draws += 1; rowB.draws += 1; rowA.points += 1; rowB.points += 1; cell.draws += 1;
        }
      }
      matrix.set(`${a.id}|${b.id}`, cell);
      matrix.set(`${b.id}|${a.id}`, {
        wins: cell.losses, draws: cell.draws, losses: cell.wins,
        scoreFor: cell.scoreAgainst, scoreAgainst: cell.scoreFor,
      });
    }
  }

  const rows = [...table.values()]
    .map((row) => ({ ...row, averageScore: row.played ? row.scoreFor / row.played : 0 }))
    .sort((x, y) => y.points - x.points || y.averageScore - x.averageScore || x.bot.id.localeCompare(y.bot.id));
  return { rows, matrix, duels, seeds };
}

export function countOrdersWon(log, botId) {
  let count = 0;
  for (const playing of log.playings) {
    for (const event of playing.events) {
      if (event.winnerBotId === botId) count += 1;
    }
  }
  return count;
}
