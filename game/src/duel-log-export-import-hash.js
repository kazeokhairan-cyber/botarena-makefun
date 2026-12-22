// Duel log export, import and hashing: the replayability backbone of BotArena.
// A log is plain JSON. Its hash is taken over a canonical form (keys sorted, the hash
// field itself excluded), so the same seed and bots always produce the same hash,
// and any tampering with an imported log shows up as a hash mismatch.

// Canonical JSON: object keys sorted at every depth, arrays kept in order.
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}

// Short stable hash of a duel log (FNV-1a over the canonical JSON, 8 hex digits).
export function hashDuelLog(log) {
  const { hash, ...unsigned } = log;
  const text = canonicalJson(unsigned);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// Export: the full duel log as pretty JSON text, ready to download or copy.
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

// Import: parse and validate a duel log someone pasted or loaded from a file.
// Returns { log, hashMatches, problems } and never throws on bad input.
export function importDuelLogJson(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { log: null, hashMatches: false, problems: [`Not valid JSON: ${err.message}`] };
  }
  const problems = validateDuelLog(parsed);
  if (problems.length > 0) return { log: null, hashMatches: false, problems };
  const recomputed = hashDuelLog(parsed);
  return {
    log: parsed,
    hashMatches: recomputed === parsed.hash,
    recomputedHash: recomputed,
    problems: recomputed === parsed.hash ? [] : [`Hash mismatch: log says ${parsed.hash}, contents hash to ${recomputed}. The log was changed after export.`],
  };
}

// Structural validation of an imported log against the duel rules' shape.
export function validateDuelLog(log) {
  const problems = [];
  if (!log || typeof log !== 'object') return ['Log is not a JSON object.'];
  if (log.app !== 'BotArena') problems.push('Missing "app": "BotArena" marker.');
  if (!Number.isInteger(log.seed)) problems.push('Seed is missing or not an integer.');
  if (!log.bots || typeof log.bots.A !== 'string' || typeof log.bots.B !== 'string') {
    problems.push('Bots A and B are missing.');
  }
  if (!Array.isArray(log.orders) || log.orders.length !== 30) {
    problems.push('A duel log holds exactly 30 orders.');
  } else {
    for (const order of log.orders) {
      if (!(order.size >= 1 && order.size <= 5)) problems.push(`Order ${order.index}: size ${order.size} is outside 1-5.`);
      if (!(order.ceiling >= 8 && order.ceiling <= 28)) problems.push(`Order ${order.index}: ceiling ${order.ceiling} is outside 8-28.`);
    }
  }
  if (!Array.isArray(log.playings) || log.playings.length !== 2) {
    problems.push('A duel log holds exactly two playings (seats swapped).');
  } else {
    log.playings.forEach((playing, i) => {
      if (!Array.isArray(playing.events) || playing.events.length !== 30) {
        problems.push(`Playing ${i + 1} does not hold 30 order events.`);
      }
    });
    if (log.bots && log.playings[0].seats && log.playings[1].seats) {
      const swapped = log.playings[0].seats[0] === log.playings[1].seats[1]
        && log.playings[0].seats[1] === log.playings[1].seats[0];
      if (!swapped) problems.push('The two playings do not have swapped seats.');
    }
  }
  if (typeof log.hash !== 'string') problems.push('Log hash is missing.');
  return problems;
}

// One-line human summary of a log, for history lists and import results.
export function summariseDuelLog(log) {
  const totals = Object.values(log.totals || {});
  return `seed ${log.seed} - ${log.bots.A} vs ${log.bots.B} - ${log.result || 'unfinished'} - hash ${log.hash}`;
}
