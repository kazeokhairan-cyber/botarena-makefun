// BotArena UI: arena (live duel), replay, leaderboard, version comparison, developer page.
// Every screen is driven by the real duel engine; nothing here hard-codes a result.
import { RULES, runDuel } from './duel-engine-sealed-bid-rules.js';
import { BUILT_IN_BOTS, botById, botLabel, makeCustomBot } from './bot-interface-and-reference-bots.js';
import { exportDuelLogJson, importDuelLogJson, summariseDuelLog } from './duel-log-export-import-hash.js';
import { runRoundRobin } from './leaderboard-round-robin.js';
import { compareBotVersions } from './version-comparison-same-seeds.js';

const params = new URLSearchParams(location.search);
const viewEl = document.getElementById('view');

export const state = {
  view: params.get('view') || 'arena',
  botAId: params.get('a') || 'taktik-v2',
  botBId: params.get('b') || 'marge-v1',
  seed: Number(params.get('seed')) || 555,
  step: Number(params.get('step')) || 0, // orders revealed, 0..60 across both playings
  playing: false,
  timer: null,
  speedMs: 850,
  customBot: null,
  history: [], // finished duels this session, newest first
  replayLog: null,
  replayStep: Number(params.get('rstep')) || 17,
  replayNote: '',
  leagueSeedBase: Number(params.get('league')) || 101,
  compareX: params.get('x') || 'taktik-v1',
  compareY: params.get('y') || 'taktik-v2',
  compareOpponents: ['sprint-v1', 'marge-v1', 'zufall-fix'],
  compareSeeds: [4217, 777, 2026],
  devNote: '',
  importText: '',
};

export function currentBot(id) {
  if (id === 'custom-bot' && state.customBot) return state.customBot;
  return botById(id) || BUILT_IN_BOTS[0];
}

export function arenaLog() {
  return runDuel(currentBot(state.botAId), currentBot(state.botBId), state.seed);
}

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function botOptions(selectedId, includeCustom = false) {
  const bots = includeCustom && state.customBot ? [...BUILT_IN_BOTS, state.customBot] : BUILT_IN_BOTS;
  return bots.map((bot) => `<option value="${bot.id}" ${bot.id === selectedId ? 'selected' : ''}>${esc(botLabel(bot))}</option>`).join('');
}

function seedHashStrip(log, huge = false) {
  const cls = huge ? 'huge-seedhash' : 'seedhash';
  return `<div class="${cls}"><span><span class="k">SEED&nbsp;</span><span class="v">${log.seed}</span></span>
    <span><span class="k">DUEL-LOG HASH&nbsp;</span><span class="v">#${log.hash}</span></span>
    ${huge ? '<span class="muted">same seed + same bots = same log, every time</span>' : ''}</div>`;
}

const RULES_STRIP = `<div class="rules">Rules: <b>30 orders</b> (size 1–5, ceiling 8–28) · each bot starts each playing with
  <b>24 capacity</b> · cost <b>3/unit</b> · bid valid only <b>above cost, ≤ ceiling</b>, with capacity to spare ·
  <b>lowest valid bid wins</b> · equal bids → <b>Seat 1</b> (fixed priority) · no valid bid → <b>nobody wins</b> ·
  winner earns <b>bid − cost</b> · sequence played <b>twice, seats swapped</b></div>`;

// Cumulative picture after `step` revealed orders (0..60) of a duel log.
export function pictureAt(log, step) {
  const totals = { [log.bots.A]: 0, [log.bots.B]: 0 };
  const ordersWon = { [log.bots.A]: 0, [log.bots.B]: 0 };
  let event = null;
  let playing = 1;
  let capacity = { [log.bots.A]: RULES.startingCapacity, [log.bots.B]: RULES.startingCapacity };
  let revealed = 0;
  for (const p of log.playings) {
    for (const e of p.events) {
      if (revealed >= step) break;
      revealed += 1;
      event = e; playing = p.playing;
      p.seats.forEach((botId, seat) => { capacity[botId] = e.capacityAfter[seat]; });
      if (e.winnerBotId) { totals[e.winnerBotId] += e.profit; ordersWon[e.winnerBotId] += 1; }
    }
    if (revealed >= step) break;
  }
  if (step === 0) { event = null; playing = 1; }
  const seatsNow = log.playings[playing - 1].seats;
  return { totals, ordersWon, event, playing, capacity, seatsNow, finished: step >= 60 };
}

function botPanel(log, botId, pic) {
  const bot = currentBot(botId);
  const seat = pic.seatsNow.indexOf(botId) + 1;
  const e = pic.event;
  let bidHtml = '<div class="bid-value muted">sealed</div><div class="bid-note">hidden bids, revealed together</div>';
  let winnerClass = '';
  if (e) {
    const seatIdx = log.playings[pic.playing - 1].seats.indexOf(botId);
    const bid = e.bids[seatIdx];
    const valid = e.valid[seatIdx];
    const won = e.winnerBotId === botId;
    if (won) winnerClass = ' winner';
    bidHtml = `<div class="bid-value" style="color:${won ? 'var(--gold)' : valid ? 'var(--ink)' : 'var(--bad)'}">${bid === null ? 'PASS' : bid}</div>
      <div class="bid-note">${won ? `★ wins the order · +${e.profit} profit · −${e.size} capacity` : esc(e.bidReasons[seatIdx])}</div>`;
  }
  const cap = pic.capacity[botId];
  const cells = Array.from({ length: RULES.startingCapacity }, (_, i) =>
    `<div class="cap-cell ${i < cap ? 'full' : ''}"></div>`).join('');
  return `<section class="card bot-panel${winnerClass}">
    <div class="row" style="justify-content:space-between">
      <span class="seat-badge">SEAT ${seat}${seat === 1 ? ' · tie priority' : ''}</span>
      <span class="muted">${pic.ordersWon[botId]} orders won</span>
    </div>
    <div class="bot-name" style="color:${bot.color}">${esc(bot.name)} <span style="font-size:20px">${esc(bot.version)}</span></div>
    <div class="bot-blurb">${esc(bot.blurb)}</div>
    <div><div class="score-label">TOTAL SCORE (BOTH PLAYINGS)</div><div class="big-score">${pic.totals[botId]}</div></div>
    <div><div class="score-label">CAPACITY LEFT THIS PLAYING · ${cap} / 24</div><div class="cap-bar">${cells}</div></div>
    <div class="bid-box"><div class="score-label">SEALED BID → REVEALED</div>${bidHtml}</div>
  </section>`;
}

function orderStrip(log, step) {
  return log.playings.map((p) => {
    const cells = p.events.map((e) => {
      const globalIndex = (p.playing - 1) * 30 + e.order;
      const revealed = globalIndex <= step;
      const color = !revealed ? '' : e.winnerBotId === log.bots.A
        ? `background:${currentBot(log.bots.A).color};color:#10131f`
        : e.winnerBotId === log.bots.B
          ? `background:${currentBot(log.bots.B).color};color:#10131f`
          : 'background:#3a3350;color:#cbb8ff';
      return `<div class="strip-cell ${globalIndex === step ? 'current' : ''}" style="${color}"
        data-action="goto-step" data-step="${globalIndex}" title="Playing ${p.playing}, order ${e.order}: ${esc(e.why)}">${e.order}</div>`;
    }).join('');
    return `<div class="row" style="flex-wrap:nowrap"><div class="strip-label">PLAYING ${p.playing}<br><span style="letter-spacing:0;text-transform:none">${esc(currentBot(p.seats[0]).name)} = Seat 1</span></div><div class="strip">${cells}</div></div>`;
  }).join('');
}

export function renderArena() {
  const log = arenaLog();
  const pic = pictureAt(log, state.step);
  const e = pic.event;
  const nextOrder = state.step < 60
    ? log.playings[Math.floor(state.step / 30)].events[state.step % 30]
    : null;
  const shown = e || nextOrder;
  const verdict = pic.finished
    ? (log.winnerBotId ? `🏆 ${esc(botLabel(currentBot(log.winnerBotId)))} wins the duel ${log.totals[log.bots.A]}–${log.totals[log.bots.B]}` : `Draw ${log.totals[log.bots.A]}–${log.totals[log.bots.B]}`)
    : e
      ? (e.winnerBotId ? `${esc(botLabel(currentBot(e.winnerBotId)))} takes order ${e.order} (+${e.profit})` : `Order ${e.order} goes to nobody`)
      : 'Press play — both bots bid in secret on every order';
  viewEl.innerHTML = `
    <div class="row">
      <label>Bot A <select id="sel-a">${botOptions(state.botAId, true)}</select></label>
      <b class="gold" style="font-size:20px">VS</b>
      <label>Bot B <select id="sel-b">${botOptions(state.botBId, true)}</select></label>
      <label>Seed <input id="inp-seed" type="number" value="${state.seed}" style="width:110px"></label>
      <button class="btn" data-action="random-seed">🎲 Random seed</button>
      <button class="btn primary" data-action="play-pause">${state.playing ? '⏸ Pause' : state.step >= 60 ? '↺ Play again' : '▶ Play duel'}</button>
      <button class="btn" data-action="step-back" ${state.step === 0 ? 'disabled' : ''}>◀ Step back</button>
      <button class="btn" data-action="step-forward" ${state.step >= 60 ? 'disabled' : ''}>Step forward ▶</button>
      <label>Speed <select id="sel-speed">
        <option value="1400" ${state.speedMs === 1400 ? 'selected' : ''}>slow</option>
        <option value="850" ${state.speedMs === 850 ? 'selected' : ''}>normal</option>
        <option value="380" ${state.speedMs === 380 ? 'selected' : ''}>fast</option></select></label>
      <button class="btn" data-action="open-replay" ${state.step === 0 ? 'disabled' : ''}>Open in replay</button>
      <div style="margin-left:auto">${seedHashStrip(log)}</div>
    </div>
    ${RULES_STRIP}
    <div class="arena-grid">
      ${botPanel(log, log.bots.A, pic)}
      <section class="card center-card">
        <div class="order-kicker">PLAYING ${pic.playing} OF 2 · SEATS ${pic.playing === 1 ? 'AS DRAWN' : 'SWAPPED'} · ORDER ${shown.order} OF 30</div>
        <div class="order-title">Delivery order #${shown.order}</div>
        <div class="size-boxes">${'<div class="size-box"></div>'.repeat(shown.size)}</div>
        <div class="order-facts">
          <div class="fact"><div class="fv">${shown.size}</div><div class="fk">CAPACITY UNITS</div></div>
          <div class="fact"><div class="fv gold">${shown.ceiling}</div><div class="fk">PRICE CEILING</div></div>
          <div class="fact"><div class="fv">${shown.cost}</div><div class="fk">COST (3 × ${shown.size})</div></div>
        </div>
        <div class="muted">Valid bid window: <b style="color:var(--ink)">${shown.cost + 1} – ${shown.ceiling}</b>${shown.ceiling <= shown.cost ? ' · <span class="bad"><b>empty — no valid bid exists</b></span>' : ''}</div>
        <div class="verdict">${verdict}</div>
        <div class="why">${e ? esc(e.why) : 'Each bot sees the size, the ceiling and its own remaining capacity — never the other bid.'}</div>
        <div class="muted">Revealed ${state.step} / 60 orders · click any order below to jump</div>
      </section>
      ${botPanel(log, log.bots.B, pic)}
    </div>
    <div class="card" style="display:flex;flex-direction:column;gap:6px">${orderStrip(log, state.step)}</div>`;
  bindArenaControls(log);
}

function bindArenaControls(log) {
  document.getElementById('sel-a').onchange = (ev) => { state.botAId = ev.target.value; resetArena(); };
  document.getElementById('sel-b').onchange = (ev) => { state.botBId = ev.target.value; resetArena(); };
  document.getElementById('inp-seed').onchange = (ev) => { state.seed = Number(ev.target.value) || 1; resetArena(); };
  document.getElementById('sel-speed').onchange = (ev) => { state.speedMs = Number(ev.target.value); restartTimer(); };
}

export function resetArena() {
  stopPlaying();
  state.step = 0;
  render();
}

export function stopPlaying() {
  state.playing = false;
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
}

function restartTimer() {
  if (!state.playing) return;
  clearInterval(state.timer);
  state.timer = setInterval(advanceStep, state.speedMs);
}

export function advanceStep() {
  if (state.step >= 60) { stopPlaying(); render(); return; }
  state.step += 1;
  if (state.step >= 60) {
    stopPlaying();
    const log = arenaLog();
    if (!state.history.some((h) => h.hash === log.hash)) state.history.unshift(log);
  }
  render();
}

// ---------- Replay: open any finished duel from its seed, step order by order ----------
export function openReplay(log, note = '') {
  state.replayLog = log;
  state.replayStep = Math.min(60, Math.max(1, state.replayStep));
  state.replayNote = note;
  state.view = 'replay';
  render();
}

export function renderReplay() {
  if (!state.replayLog) {
    state.replayLog = runDuel(currentBot('taktik-v2'), currentBot('marge-v1'), state.seed);
    state.replayNote = 'A finished duel, rebuilt from its seed alone.';
  }
  const log = state.replayLog;
  const step = Math.min(60, Math.max(1, state.replayStep));
  const pic = pictureAt(log, step);
  const e = pic.event;
  const botA = currentBot(log.bots.A);
  const botB = currentBot(log.bots.B);
  const seatBots = log.playings[pic.playing - 1].seats.map(currentBot);
  const rows = log.playings.flatMap((p) => p.events.map((ev) => {
    const globalIndex = (p.playing - 1) * 30 + ev.order;
    const winner = ev.winnerBotId ? esc(botLabel(currentBot(ev.winnerBotId))) : '<span class="muted">nobody</span>';
    return `<tr class="${globalIndex === step ? 'current' : ''}" data-action="replay-goto" data-step="${globalIndex}" style="cursor:pointer">
      <td>${p.playing}.${ev.order}</td><td>${ev.size}u·${ev.ceiling}</td>
      <td>${ev.bids[0] === null ? 'pass' : ev.bids[0]}</td><td>${ev.bids[1] === null ? 'pass' : ev.bids[1]}</td>
      <td>${winner}${ev.winnerBotId ? ` +${ev.profit}` : ''}</td>
      <td class="muted">${ev.capacityAfter[0]} / ${ev.capacityAfter[1]}</td></tr>`;
  })).join('');
  const historyOptions = state.history.map((h, i) =>
    `<option value="${i}">${esc(summariseDuelLog(h))}</option>`).join('');
  viewEl.innerHTML = `
    ${seedHashStrip(log, true)}
    <div class="row">
      <h2>Replay — ${esc(botLabel(botA))} vs ${esc(botLabel(botB))}</h2>
      <span class="muted">${esc(log.result)} · totals ${log.totals[log.bots.A]}–${log.totals[log.bots.B]}</span>
      <div style="margin-left:auto" class="row">
        <label>Rebuild from seed <input id="replay-seed" type="number" value="${log.seed}" style="width:110px"></label>
        <button class="btn" data-action="replay-rebuild">Rebuild &amp; verify hash</button>
        <button class="btn" data-action="export-log">⬇ Export log JSON</button>
      </div>
    </div>
    ${state.replayNote ? `<div class="gold">${esc(state.replayNote)}</div>` : ''}
    <div class="grid-3-2 grow">
      <section class="card" style="display:flex;flex-direction:column;gap:12px">
        <div class="order-kicker">PLAYING ${pic.playing} OF 2 · ORDER ${e.order} OF 30 · STEP ${step} / 60</div>
        <div class="order-title">Order #${e.order}: ${e.size} units, ceiling ${e.ceiling}, cost ${e.cost}</div>
        <div class="grid2">
          ${seatBots.map((bot, seat) => `<div class="bid-box" style="margin:0">
            <div class="score-label">SEAT ${seat + 1} · ${esc(botLabel(bot).toUpperCase())}</div>
            <div class="bid-value" style="color:${e.winnerSeat === seat + 1 ? 'var(--gold)' : e.valid[seat] ? 'var(--ink)' : 'var(--bad)'}">${e.bids[seat] === null ? 'PASS' : e.bids[seat]}</div>
            <div class="bid-note">${esc(e.bidReasons[seat])} · capacity ${e.capacityBefore[seat]} → ${e.capacityAfter[seat]}</div>
          </div>`).join('')}
        </div>
        <div class="verdict" style="font-size:30px">${e.winnerBotId ? `★ ${esc(botLabel(currentBot(e.winnerBotId)))} wins it, +${e.profit} profit` : 'Nobody wins this order'}</div>
        <div style="font-size:19px;line-height:1.45"><b>Why:</b> ${esc(e.why)}</div>
        <div class="muted" style="font-size:16px">Running totals after this order — ${esc(botLabel(botA))}: <b style="color:var(--ink)">${pic.totals[log.bots.A]}</b> ·
          ${esc(botLabel(botB))}: <b style="color:var(--ink)">${pic.totals[log.bots.B]}</b> · orders won ${pic.ordersWon[log.bots.A]}–${pic.ordersWon[log.bots.B]}</div>
        <div class="row" style="margin-top:auto">
          <button class="btn" data-action="replay-prev" ${step <= 1 ? 'disabled' : ''}>◀ Previous order</button>
          <input id="replay-range" type="range" min="1" max="60" value="${step}" style="flex:1">
          <button class="btn" data-action="replay-next" ${step >= 60 ? 'disabled' : ''}>Next order ▶</button>
        </div>
        ${state.history.length ? `<label>Finished duels this session <select id="replay-history"><option value="">choose…</option>${historyOptions}</select></label>` : '<div class="muted">Finish a duel in the arena and it appears here for replay.</div>'}
      </section>
      <section class="card scroll">
        <h3>Full duel log — click any order</h3>
        <table class="compact"><thead><tr><th>Play.Ord</th><th>Order</th><th>Seat 1 bid</th><th>Seat 2 bid</th><th>Winner</th><th>Cap. after</th></tr></thead>
        <tbody>${rows}</tbody></table>
      </section>
    </div>`;
  document.getElementById('replay-range').oninput = (ev) => { state.replayStep = Number(ev.target.value); render(); };
  const hist = document.getElementById('replay-history');
  if (hist) hist.onchange = (ev) => { if (ev.target.value !== '') openReplay(state.history[Number(ev.target.value)]); };
}

// ---------- Leaderboard: round-robin of all built-in bots ----------
export function renderLeaderboard() {
  const seeds = [0, 1, 2, 3].map((i) => state.leagueSeedBase + i * 101);
  const league = runRoundRobin(BUILT_IN_BOTS, seeds);
  const maxPoints = Math.max(...league.rows.map((r) => r.points), 1);
  const body = league.rows.map((row, i) => `<tr>
    <td style="font-size:20px;font-weight:900">${i === 0 ? '🏆' : i + 1}</td>
    <td><span class="dot" style="background:${row.bot.color}"></span><b>${esc(botLabel(row.bot))}</b></td>
    <td>${row.played}</td><td class="good"><b>${row.wins}</b></td><td>${row.draws}</td><td class="bad">${row.losses}</td>
    <td><div class="row" style="flex-wrap:nowrap"><b style="font-size:19px">${row.points}</b>
      <div class="bar-track" style="width:110px"><div class="bar-fill" style="width:${(row.points / maxPoints) * 100}%;background:${row.bot.color}"></div></div></div></td>
    <td><b>${row.averageScore.toFixed(1)}</b></td><td class="muted">${row.ordersWon}</td></tr>`).join('');
  const head = BUILT_IN_BOTS.map((b) => `<th title="${esc(botLabel(b))}">${esc(b.name.slice(0, 4))} ${b.version}</th>`).join('');
  const matrixRows = BUILT_IN_BOTS.map((a) => `<tr><td><span class="dot" style="background:${a.color}"></span>${esc(a.name.slice(0, 4))} ${a.version}</td>${
    BUILT_IN_BOTS.map((b) => {
      if (a.id === b.id) return '<td class="muted">—</td>';
      const cell = league.matrix.get(`${a.id}|${b.id}`);
      const cls = cell.wins > cell.losses ? 'good' : cell.wins < cell.losses ? 'bad' : 'muted';
      return `<td class="${cls}"><b>${cell.wins}–${cell.draws}–${cell.losses}</b></td>`;
    }).join('')}</tr>`).join('');
  viewEl.innerHTML = `
    <div class="row"><h2>Leaderboard — round-robin of all ${BUILT_IN_BOTS.length} built-in bots</h2>
      <span class="muted">every pair duels on seeds ${seeds.join(', ')} · each duel = same 30 orders twice, seats swapped ·
      league points 3 / 1 / 0</span>
      <div style="margin-left:auto" class="row"><label>Seed base <input id="league-seed" type="number" value="${state.leagueSeedBase}" style="width:100px"></label>
      <button class="btn" data-action="league-rerun">Re-run league</button></div></div>
    <div class="grid-3-2 grow">
      <section class="card scroll"><table>
        <thead><tr><th>#</th><th>Bot</th><th>Duels</th><th>W</th><th>D</th><th>L</th><th>League points</th><th>Avg score</th><th>Orders won</th></tr></thead>
        <tbody>${body}</tbody></table>
        <p class="muted">Average score is the mean duel total across both playings. Seat 1 wins equal bids,
        but seats swap for the second playing, so nobody keeps that edge for a whole duel.
        Re-running with the same seed base reproduces this table exactly.</p></section>
      <section class="card scroll"><h3>Head-to-head (W–D–L from the row bot's side)</h3>
        <table class="matrix"><thead><tr><th></th>${head}</tr></thead><tbody>${matrixRows}</tbody></table>
        <p class="muted">${league.duels.length} duels · ${league.duels.length * 60} sealed-bid orders resolved by the engine for this table.</p></section>
    </div>`;
}

// ---------- Version comparison: X vs Y, same opponents, same seeds ----------
export function renderCompare() {
  const botX = currentBot(state.compareX);
  const botY = currentBot(state.compareY);
  const opponents = state.compareOpponents.map(currentBot);
  const report = compareBotVersions(botX, botY, opponents, state.compareSeeds);
  const maxTotal = Math.max(report.grandX, report.grandY, 1);
  const perOpponent = report.perOpponent.map((row) => {
    const seedCells = row.rows.map((r) => `<td>${r.scoreX} → <b>${r.scoreY}</b>
      <span class="${r.scoreY >= r.scoreX ? 'good' : 'bad'}">(${r.scoreY - r.scoreX >= 0 ? '+' : ''}${r.scoreY - r.scoreX})</span></td>`).join('');
    return `<tr><td><span class="dot" style="background:${row.opponent.color}"></span><b>${esc(botLabel(row.opponent))}</b></td>
      ${seedCells}<td><b>${row.totalX} → ${row.totalY}</b></td>
      <td class="${row.difference >= 0 ? 'good' : 'bad'}" style="font-size:18px"><b>${row.difference >= 0 ? '+' : ''}${row.difference}</b></td></tr>`;
  }).join('');
  const changed = report.changedOrders.slice(0, 40).map((c) => `<tr>
    <td>${esc(botLabel(currentBot(c.opponentId)))}</td><td>${c.seed}</td><td>${c.playing}.${c.order}</td>
    <td>${c.size}u·${c.ceiling}</td>
    <td>${c.bidX === null ? 'pass' : c.bidX} → ${c.bidY === null ? 'pass' : c.bidY}</td>
    <td>${c.outcomeX}→<b>${c.outcomeY}</b></td>
    <td class="${c.profitDelta >= 0 ? 'good' : 'bad'}"><b>${c.profitDelta >= 0 ? '+' : ''}${c.profitDelta}</b></td></tr>`).join('');
  viewEl.innerHTML = `
    <div class="row">
      <h2>Version comparison</h2>
      <label>Version X <select id="cmp-x">${botOptions(state.compareX)}</select></label>
      <b class="gold">→</b>
      <label>Version Y <select id="cmp-y">${botOptions(state.compareY)}</select></label>
      <span class="muted">same three opponents, same seeds (${state.compareSeeds.join(', ')}) — only the version changes</span>
    </div>
    <div class="grid-3-2" style="flex:1;min-height:0">
      <section class="card scroll">
        <div class="row" style="align-items:flex-end;gap:26px">
          <div><div class="score-label">${esc(botLabel(botX).toUpperCase())} TOTAL</div><div class="diff-huge" style="color:${botX.color}">${report.grandX}</div></div>
          <div><div class="score-label">${esc(botLabel(botY).toUpperCase())} TOTAL</div><div class="diff-huge" style="color:${botY.color}">${report.grandY}</div></div>
          <div><div class="score-label">DIFFERENCE (Y − X)</div>
            <div class="diff-huge ${report.difference >= 0 ? 'good' : 'bad'}">${report.difference >= 0 ? '+' : ''}${report.difference}</div></div>
          <div class="muted" style="max-width:300px">${report.changedOrders.length} orders changed result between the versions
            across ${opponents.length * state.compareSeeds.length} paired duels.</div>
        </div>
        <div style="margin:12px 0">
          <div class="bar-track"><div class="bar-fill" style="width:${(report.grandX / maxTotal) * 100}%;background:${botX.color}"></div></div>
          <div class="bar-track" style="margin-top:6px"><div class="bar-fill" style="width:${(report.grandY / maxTotal) * 100}%;background:${botY.color}"></div></div>
        </div>
        <table class="compact"><thead><tr><th>Opponent</th>${state.compareSeeds.map((s) => `<th>Seed ${s} (X → Y)</th>`).join('')}<th>Total X → Y</th><th>Δ</th></tr></thead>
        <tbody>${perOpponent}</tbody></table>
        <p class="muted">Opponents: ${opponents.map((o) => esc(botLabel(o))).join(' · ')}. Each cell is a full duel
          (30 orders, twice, seats swapped) on that seed, so X and Y faced identical deals.</p>
      </section>
      <section class="card scroll">
        <h3>Orders where the result changed (outcome flips first)</h3>
        <table class="compact"><thead><tr><th>Opponent</th><th>Seed</th><th>Play.Ord</th><th>Order</th><th>Bid X → Y</th><th>Outcome X → Y</th><th>Δ profit</th></tr></thead>
        <tbody>${changed || '<tr><td colspan="7" class="muted">No order changed — the versions play identically on these seeds.</td></tr>'}</tbody></table>
      </section>
    </div>
    <section class="card" style="display:grid;grid-template-columns:290px 1fr auto auto;align-items:center;gap:18px">
      <div><h3 style="margin:0">&lt;/&gt; Developer</h3>
        <div class="muted">A bot is one function: visible state in, integer bid or <code>null</code> (pass) out.
        Full interface, custom-bot tester and log export/import on the Developer tab.</div></div>
      <pre style="min-width:0;white-space:pre-wrap;font-size:12.5px">bid(state) → integer | null   // state: { orderIndex, ordersLeft, size, ceiling,
                              //   cost, myCapacity, seat, playing, random }</pre>
      <button class="btn" data-action="export-log">⬇ Export duel log JSON</button>
      <button class="btn" data-action="goto-developer">Import a log / add a bot →</button>
    </section>`;
  document.getElementById('cmp-x').onchange = (ev) => { state.compareX = ev.target.value; render(); };
  document.getElementById('cmp-y').onchange = (ev) => { state.compareY = ev.target.value; render(); };
}

// ---------- Developer page: bot interface, custom bot, log export / import ----------
const INTERFACE_SNIPPET = `// A BotArena bot is a plain object with one function.
// bid(state) receives ONLY what a bot may see and returns
// one hidden integer bid, or null to pass.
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
// Register it in BUILT_IN_BOTS (bot-interface-and-reference-bots.js)
// and it joins the arena, the leaderboard and version comparison.`;

export function renderDeveloper() {
  const log = state.replayLog || arenaLog();
  viewEl.innerHTML = `
    <div class="row"><h2>Developer — write a bot, move duel logs around</h2>
      <span class="muted">no build step, no network: plain ES modules under <code>game/src/</code></span></div>
    ${state.devNote ? `<div class="gold">${esc(state.devNote)}</div>` : ''}
    <div class="grid2 grow">
      <section class="card scroll">
        <h3>The bot interface</h3>
        <pre>${esc(INTERFACE_SNIPPET)}</pre>
        <h3 style="margin-top:14px">How a bid is judged</h3>
        <table><tbody>
          <tr><td><b>Valid</b></td><td>integer, above cost (3 × size), at or under the ceiling, capacity ≥ size</td></tr>
          <tr><td><b>Winner</b></td><td>lowest valid bid; equal bids → Seat 1; no valid bid → nobody</td></tr>
          <tr><td><b>Profit</b></td><td>winner earns bid − cost and spends <i>size</i> capacity</td></tr>
          <tr><td><b>Determinism</b></td><td>use <code>state.random()</code>, never <code>Math.random()</code>, or replays diverge</td></tr>
        </tbody></table>
        <h3 style="margin-top:14px">Built-in reference bots</h3>
        <table><tbody>${BUILT_IN_BOTS.map((b) => `<tr><td><span class="dot" style="background:${b.color}"></span><b>${esc(botLabel(b))}</b></td><td class="muted">${esc(b.blurb)}</td></tr>`).join('')}</tbody></table>
      </section>
      <section class="card scroll" style="display:flex;flex-direction:column;gap:14px">
        <div>
          <h3>Try your own bot (parameters, no code)</h3>
          <div class="row"><label style="flex:1">Margin share of headroom <span id="dev-margin-v">30%</span>
            <input id="dev-margin" type="range" min="0" max="80" value="30" style="width:100%"></label></div>
          <div class="row"><label style="flex:1">Min profit per unit <span id="dev-ppu-v">1.5</span>
            <input id="dev-ppu" type="range" min="0" max="40" value="15" style="width:100%"></label></div>
          <div class="row"><label style="flex:1">Capacity reserve <span id="dev-reserve-v">4</span>
            <input id="dev-reserve" type="range" min="0" max="16" value="4" style="width:100%"></label></div>
          <div class="row"><label>Test against <select id="dev-opp">${botOptions('taktik-v2')}</select></label>
            <label>Seed <input id="dev-seed" type="number" value="${state.seed}" style="width:100px"></label>
            <button class="btn primary" data-action="dev-test">Run test duel</button>
            <button class="btn" data-action="dev-to-arena">Take My Bot to the arena</button></div>
          <div id="dev-result" class="muted" style="margin-top:8px">Your bot joins the arena's Bot A list once created.</div>
        </div>
        <div>
          <h3>Duel log export / import (JSON)</h3>
          <div class="muted">Current log: ${esc(summariseDuelLog(log))}</div>
          <div class="row" style="margin:8px 0">
            <button class="btn" data-action="export-log">⬇ Download log JSON</button>
            <button class="btn" data-action="copy-log">Copy log JSON</button>
            <label class="btn" style="text-transform:none;letter-spacing:0;color:var(--ink)">⬆ Import from file
              <input id="import-file" type="file" accept=".json,application/json" hidden></label>
          </div>
          <textarea id="import-text" rows="6" style="width:100%" placeholder="…or paste a duel log JSON here, then import. The hash is recomputed; a tampered log is flagged.">${esc(state.importText)}</textarea>
          <div class="row" style="margin-top:8px"><button class="btn primary" data-action="import-log">Import pasted log &amp; open replay</button></div>
        </div>
      </section>
    </div>`;
  const sync = () => {
    document.getElementById('dev-margin-v').textContent = `${document.getElementById('dev-margin').value}%`;
    document.getElementById('dev-ppu-v').textContent = (document.getElementById('dev-ppu').value / 10).toFixed(1);
    document.getElementById('dev-reserve-v').textContent = document.getElementById('dev-reserve').value;
  };
  ['dev-margin', 'dev-ppu', 'dev-reserve'].forEach((id) => { document.getElementById(id).oninput = sync; });
  document.getElementById('import-file').onchange = async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    state.importText = await file.text();
    importFromText(state.importText);
  };
}

function buildCustomBotFromForm() {
  state.customBot = makeCustomBot({
    marginShare: Number(document.getElementById('dev-margin').value) / 100,
    minProfitPerUnit: Number(document.getElementById('dev-ppu').value) / 10,
    reserveCapacity: Number(document.getElementById('dev-reserve').value),
  });
  return state.customBot;
}

function importFromText(text) {
  const result = importDuelLogJson(text);
  if (!result.log) {
    state.devNote = `Import refused: ${result.problems.join(' ')}`;
    state.view = 'developer';
    render();
    return;
  }
  openReplay(result.log, result.hashMatches
    ? `Imported log verified: recomputed hash #${result.recomputedHash} matches.`
    : `⚠ ${result.problems.join(' ')} Showing the log as imported.`);
}

function downloadLog() {
  const log = state.view === 'replay' && state.replayLog ? state.replayLog : arenaLog();
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `botarena-duel-seed${log.seed}-${log.hash}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------- actions, tabs, render ----------
const ACTIONS = {
  'play-pause': () => {
    if (state.playing) { stopPlaying(); render(); return; }
    if (state.step >= 60) state.step = 0;
    state.playing = true;
    restartTimer();
    render();
  },
  'step-forward': () => { stopPlaying(); advanceStep(); },
  'step-back': () => { stopPlaying(); state.step = Math.max(0, state.step - 1); render(); },
  'goto-step': (el) => { stopPlaying(); state.step = Number(el.dataset.step); render(); },
  'random-seed': () => { state.seed = 1 + Math.floor(Math.random() * 99999); resetArena(); },
  'open-replay': () => openReplay(arenaLog(), 'Opened from the arena — same seed, same log hash.'),
  'replay-prev': () => { state.replayStep = Math.max(1, state.replayStep - 1); render(); },
  'replay-next': () => { state.replayStep = Math.min(60, state.replayStep + 1); render(); },
  'replay-goto': (el) => { state.replayStep = Number(el.dataset.step); render(); },
  'replay-rebuild': () => {
    const log = state.replayLog;
    const seed = Number(document.getElementById('replay-seed').value) || log.seed;
    const rebuilt = runDuel(currentBot(log.bots.A), currentBot(log.bots.B), seed);
    openReplay(rebuilt, seed === log.seed && rebuilt.hash === log.hash
      ? `✓ Rebuilt from seed ${seed} alone: hash #${rebuilt.hash} matches the original log exactly.`
      : `Rebuilt from seed ${seed}: hash #${rebuilt.hash}.`);
  },
  'league-rerun': () => {
    state.leagueSeedBase = Number(document.getElementById('league-seed').value) || 101;
    render();
  },
  'goto-developer': () => { state.view = 'developer'; render(); },
  'export-log': () => downloadLog(),
  'copy-log': async () => {
    const log = state.replayLog || arenaLog();
    try {
      await navigator.clipboard.writeText(exportDuelLogJson(log));
      state.devNote = `Copied duel log (seed ${log.seed}, hash #${log.hash}) to the clipboard.`;
    } catch {
      state.importText = exportDuelLogJson(log);
      state.devNote = 'Clipboard unavailable — the log JSON is in the import box below.';
    }
    render();
  },
  'import-log': () => importFromText(document.getElementById('import-text').value),
  'dev-test': () => {
    const mine = buildCustomBotFromForm();
    const opponent = currentBot(document.getElementById('dev-opp').value);
    const seed = Number(document.getElementById('dev-seed').value) || 1;
    const log = runDuel(mine, opponent, seed);
    document.getElementById('dev-result').innerHTML =
      `<b>${esc(log.result)}</b> — My Bot ${log.totals['custom-bot']} vs ${esc(botLabel(opponent))} ${log.totals[opponent.id]}
       · seed ${seed} · log hash <code>#${log.hash}</code>`;
  },
  'dev-to-arena': () => {
    buildCustomBotFromForm();
    state.botAId = 'custom-bot';
    state.view = 'arena';
    resetArena();
  },
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (el && ACTIONS[el.dataset.action]) ACTIONS[el.dataset.action](el, ev);
});

document.getElementById('tabs').addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-view]');
  if (!btn) return;
  stopPlaying();
  state.view = btn.dataset.view;
  render();
});

export function render() {
  document.querySelectorAll('#tabs button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.view);
  });
  if (state.view === 'replay') renderReplay();
  else if (state.view === 'leaderboard') renderLeaderboard();
  else if (state.view === 'compare') renderCompare();
  else if (state.view === 'developer') renderDeveloper();
  else renderArena();
}

render();
