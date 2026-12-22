// BotArena UI: arena (live duel), replay, leaderboard, version comparison
// and a developer page. Everything is driven by engine.js — no hard-coded
// results; the same seed and bots always show the same duel and hash.

import {
  BOT_NAMES,
  botDescription,
  compareVersions,
  exportDuelLog,
  importDuelLog,
  playDuel,
  roundRobin,
} from './engine.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---- arena state ----------------------------------------------------------
let duel = null;
let step = 0; // orders revealed in the current leg (0..30), then leg 2
let timer = null;

function currentEntry() {
  if (!duel || step === 0) return null;
  const leg = step <= 30 ? 0 : 1;
  const index = (step - 1) % 30;
  return { leg, entry: duel.legs[leg][index] };
}

function seatNames(leg) {
  return leg === 0 ? duel.bots : [duel.bots[1], duel.bots[0]];
}

function renderArena() {
  if (!duel) return;
  const leg = step <= 30 ? 0 : 1;
  const revealed = step === 0 ? 0 : ((step - 1) % 30) + 1;
  const names = seatNames(leg);
  const last = revealed > 0 ? duel.legs[leg][revealed - 1] : null;
  const capacity = last ? last.capacityAfter : [24, 24];
  const score = last ? last.scoreAfter : [0, 0];

  $('arena-meta').innerHTML =
    `Seed <strong>${duel.seed}</strong> · duel-log hash <strong class="hash">${duel.hash}</strong>` +
    ` · leg ${leg + 1} of 2 (seats ${leg === 0 ? 'as chosen' : 'swapped'})` +
    ` · order ${revealed} / 30`;
  $('arena-bots').innerHTML = names
    .map(
      (name, seat) => `<div class="bot-card seat-${seat}">
        <div class="bot-name">${esc(name)} <span class="seat">seat ${seat === 0 ? 'A' : 'B'}</span></div>
        <div class="bot-desc">${esc(botDescription(name))}</div>
        <div class="bar-label">capacity ${capacity[seat]} / 24</div>
        <div class="bar"><div class="fill" style="width:${(capacity[seat] / 24) * 100}%"></div></div>
        <div class="bot-score">${score[seat]} pts this leg</div>
      </div>`,
    )
    .join('');

  const rows = duel.legs[leg]
    .slice(0, revealed)
    .map((e) => {
      const winnerName = e.winner < 0 ? '—' : names[e.winner];
      return `<tr class="${e.index === revealed - 1 ? 'latest' : ''}">
        <td>${e.index + 1}</td><td>${e.size}</td><td>${e.ceiling}</td><td>${e.cost}</td>
        <td>${e.bids[0] ?? 'pass'}</td><td>${e.bids[1] ?? 'pass'}</td>
        <td>${esc(winnerName)}</td><td>${e.earned ? `+${e.earned}` : '0'}</td>
        <td class="reason">${esc(e.reason)}</td></tr>`;
    })
    .join('');
  $('arena-table').innerHTML =
    `<table><thead><tr><th>#</th><th>size</th><th>ceiling</th><th>cost</th>` +
    `<th>${esc(names[0])} bid</th><th>${esc(names[1])} bid</th><th>winner</th><th>earned</th><th>why</th></tr></thead>` +
    `<tbody>${rows || '<tr><td colspan="9">Press play or step to reveal the first order.</td></tr>'}</tbody></table>`;

  if (step >= 60) {
    const verdict =
      duel.winner < 0
        ? `Draw, ${duel.totals[0]} : ${duel.totals[1]}`
        : `${duel.bots[duel.winner]} wins the duel ${duel.totals[0]} : ${duel.totals[1]}`;
    $('arena-verdict').textContent =
      `${verdict} (leg 1 ${duel.legScores[0][0]}:${duel.legScores[0][1]}, ` +
      `leg 2 ${duel.legScores[1][0]}:${duel.legScores[1][1]})`;
  } else {
    $('arena-verdict').textContent = '';
  }
  $('arena-step-label').textContent = `step ${step} / 60`;
}

function newDuel() {
  stopTimer();
  duel = playDuel($('bot-a').value, $('bot-b').value, Number($('seed').value) || 0);
  step = 0;
  renderArena();
}

function stopTimer() {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
    $('btn-play').textContent = 'Play';
  }
}

function togglePlay() {
  if (timer !== null) {
    stopTimer();
    return;
  }
  if (step >= 60) step = 0;
  $('btn-play').textContent = 'Pause';
  timer = setInterval(() => {
    if (step >= 60) {
      stopTimer();
      return;
    }
    step += 1;
    renderArena();
  }, 650);
}

// ---- replay ---------------------------------------------------------------
function renderReplay() {
  const seed = Number($('replay-seed').value) || 0;
  const replay = playDuel($('replay-a').value, $('replay-b').value, seed);
  const upto = Math.min(60, Math.max(0, Number($('replay-step').value) || 0));
  $('replay-meta').innerHTML =
    `Seed <strong class="big-seed">${replay.seed}</strong> · ` +
    `duel-log hash <strong class="hash big-hash">${replay.hash}</strong> · ` +
    `totals ${replay.totals[0]} : ${replay.totals[1]}`;
  const rows = [];
  for (let s = 1; s <= upto; s++) {
    const leg = s <= 30 ? 0 : 1;
    const e = replay.legs[leg][(s - 1) % 30];
    const names = leg === 0 ? replay.bots : [replay.bots[1], replay.bots[0]];
    rows.push(
      `<tr><td>${leg + 1}.${e.index + 1}</td><td>${e.size}</td><td>${e.ceiling}</td>` +
        `<td>${e.bids[0] ?? 'pass'}</td><td>${e.bids[1] ?? 'pass'}</td>` +
        `<td>${e.winner < 0 ? '—' : esc(names[e.winner])}</td>` +
        `<td class="reason">${esc(e.reason)}; capacity ${e.capacityAfter.join(' / ')}, ` +
        `score ${e.scoreAfter.join(' : ')}</td></tr>`,
    );
  }
  $('replay-table').innerHTML =
    `<table><thead><tr><th>leg.order</th><th>size</th><th>ceiling</th><th>seat A bid</th>` +
    `<th>seat B bid</th><th>winner</th><th>why it was won or lost</th></tr></thead>` +
    `<tbody>${rows.join('') || '<tr><td colspan="7">Step forward to inspect orders.</td></tr>'}</tbody></table>`;
  return replay;
}

// ---- leaderboard ------------------------------------------------------------
function renderLeaderboard() {
  const seeds = [1, 7, 42, 99, 123, 2026];
  const table = roundRobin(BOT_NAMES, seeds);
  $('leaderboard-meta').textContent =
    `Round-robin: every pair duels on seeds ${seeds.join(', ')} (each duel = both seat orders). ` +
    `League points: 3 win, 1 draw, 0 loss.`;
  $('leaderboard-table').innerHTML =
    `<table><thead><tr><th>#</th><th>bot</th><th>played</th><th>W</th><th>D</th><th>L</th>` +
    `<th>league points</th><th>average score</th></tr></thead><tbody>` +
    table
      .map(
        (r, i) =>
          `<tr><td>${i + 1}</td><td><strong>${esc(r.name)}</strong></td><td>${r.played}</td>` +
          `<td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td>${r.points}</td>` +
          `<td>${r.averageScore.toFixed(1)}</td></tr>`,
      )
      .join('') +
    `</tbody></table>`;
}

// ---- version comparison -----------------------------------------------------
function renderCompare() {
  const nameX = $('compare-x').value;
  const nameY = $('compare-y').value;
  const opponents = BOT_NAMES.filter((n) => n !== nameX && n !== nameY).slice(0, 3);
  const seeds = [42, 7, 99];
  const result = compareVersions(nameX, nameY, opponents, seeds);
  $('compare-meta').innerHTML =
    `${esc(nameX)} vs ${esc(nameY)} against ${opponents.map(esc).join(', ')} ` +
    `on seeds ${seeds.join(', ')}: totals <strong>${result.totalX}</strong> → ` +
    `<strong>${result.totalY}</strong> (difference ${result.difference >= 0 ? '+' : ''}${result.difference}), ` +
    `${result.changedOrders.length} orders changed winner.`;
  $('compare-table').innerHTML =
    `<table><thead><tr><th>opponent</th><th>seed</th><th>${esc(nameX)}</th><th>${esc(nameY)}</th></tr></thead><tbody>` +
    result.rows
      .map((r) => `<tr><td>${esc(r.opponent)}</td><td>${r.seed}</td><td>${r.scoreX}</td><td>${r.scoreY}</td></tr>`)
      .join('') +
    `</tbody></table>`;
  $('compare-changed').innerHTML =
    `<table><thead><tr><th>opponent</th><th>seed</th><th>leg.order</th><th>size</th><th>ceiling</th>` +
    `<th>${esc(nameX)} bid</th><th>${esc(nameY)} bid</th><th>outcome</th></tr></thead><tbody>` +
    result.changedOrders
      .slice(0, 40)
      .map(
        (c) =>
          `<tr><td>${esc(c.opponent)}</td><td>${c.seed}</td><td>${c.leg}.${c.index + 1}</td>` +
          `<td>${c.size}</td><td>${c.ceiling}</td><td>${c.bidX ?? 'pass'}</td><td>${c.bidY ?? 'pass'}</td>` +
          `<td>${c.outcomeX} → ${c.outcomeY}</td></tr>`,
      )
      .join('') +
    `</tbody></table>` +
    (result.changedOrders.length > 40
      ? `<p>…and ${result.changedOrders.length - 40} more changed orders.</p>`
      : '');
}

// ---- developer page ---------------------------------------------------------
function renderDeveloper() {
  $('dev-bots').innerHTML = BOT_NAMES.map(
    (name) => `<li><strong>${esc(name)}</strong> — ${esc(botDescription(name))}</li>`,
  ).join('');
}

function exportCurrent() {
  if (!duel) newDuel();
  $('dev-json').value = exportDuelLog(duel);
  $('dev-status').textContent = `Exported duel seed ${duel.seed}, hash ${duel.hash}.`;
}

function importFromText() {
  try {
    const { parsed, replayed, hashMatches } = importDuelLog($('dev-json').value);
    $('dev-status').textContent = hashMatches
      ? `Import OK: ${parsed.bots.join(' vs ')} seed ${parsed.seed} replays to hash ${replayed.hash} (matches).`
      : `Hash mismatch: log says ${parsed.hash}, replay gives ${replayed.hash}.`;
    if (hashMatches) {
      $('bot-a').value = parsed.bots[0];
      $('bot-b').value = parsed.bots[1];
      $('seed').value = parsed.seed;
      newDuel();
      step = 60;
      renderArena();
      showScreen('arena');
    }
  } catch (err) {
    $('dev-status').textContent = `Import failed: ${err.message}`;
  }
}

// ---- wiring -----------------------------------------------------------------
function fillBotSelect(id, selected) {
  $(id).innerHTML = BOT_NAMES.map(
    (name) => `<option value="${esc(name)}" ${name === selected ? 'selected' : ''}>${esc(name)}</option>`,
  ).join('');
}

function showScreen(name) {
  for (const section of document.querySelectorAll('.screen')) {
    section.classList.toggle('active', section.id === `screen-${name}`);
  }
  for (const tab of document.querySelectorAll('.tab')) {
    tab.classList.toggle('active', tab.dataset.screen === name);
  }
  if (name === 'leaderboard') renderLeaderboard();
  if (name === 'compare') renderCompare();
  if (name === 'replay') renderReplay();
}

function init() {
  fillBotSelect('bot-a', 'Taktik');
  fillBotSelect('bot-b', 'Marge');
  fillBotSelect('replay-a', 'Taktik');
  fillBotSelect('replay-b', 'Marge');
  fillBotSelect('compare-x', 'Marge');
  fillBotSelect('compare-y', 'Marge-2');
  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => showScreen(tab.dataset.screen));
  }
  $('btn-new').addEventListener('click', newDuel);
  $('btn-play').addEventListener('click', togglePlay);
  $('btn-step').addEventListener('click', () => {
    stopTimer();
    step = Math.min(60, step + 1);
    renderArena();
  });
  $('btn-back').addEventListener('click', () => {
    stopTimer();
    step = Math.max(0, step - 1);
    renderArena();
  });
  $('btn-replay').addEventListener('click', renderReplay);
  $('replay-step').addEventListener('input', renderReplay);
  $('btn-compare').addEventListener('click', renderCompare);
  $('btn-export').addEventListener('click', exportCurrent);
  $('btn-import').addEventListener('click', importFromText);
  renderDeveloper();
  newDuel();
  step = 18; // open mid-duel so the arena is alive on first paint
  renderArena();
}

init();
