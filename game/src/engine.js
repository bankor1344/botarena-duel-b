// BotArena engine: sealed-bid delivery-order duels, fully deterministic.
//
// Rules (sponsor brief): a duel is exactly 30 delivery orders. Each order
// needs 1-5 capacity units and pays at most 8-28 points (its price
// ceiling). Each bot starts with 24 capacity units. On every order both
// bots see the order size, the ceiling and their own remaining capacity,
// and submit one hidden integer bid or pass. A bid is valid only above the
// bot's cost (3 points per capacity unit), not above the ceiling, and only
// with enough capacity left. The lowest valid bid wins; equal bids go to
// the fixed seat priority (seat A). The winner spends the capacity and
// earns bid minus cost. The same order sequence is played twice with seats
// swapped; the higher total wins, equal totals draw.
//
// A bot is a factory: createBot(name, seed, seat) returns { name, bid(view) }
// where view is { index, size, ceiling, cost, capacity, ordersLeft } and
// bid returns an integer or null to pass. Same seed + same bots always
// produce the identical duel log (see duelLogHash).

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// Deterministic PRNG (mulberry32): same seed, same stream, everywhere.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders of a duel, derived only from the seed.
export function ordersForSeed(seed) {
  const rng = makeRng(seed * 2654435761);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const ceiling = 8 + Math.floor(rng() * 21);
    orders.push({ index: i, size, ceiling, cost: COST_PER_UNIT * size });
  }
  return orders;
}

function clampBid(bid, view) {
  if (bid === null || bid === undefined) return null;
  const value = Math.round(bid);
  if (view.capacity < view.size) return null;
  if (value <= view.cost || value > view.ceiling) return null;
  return value;
}

// ---- reference bots -------------------------------------------------------
// Sprint: bids just above cost to win volume while capacity lasts.
function sprintBot() {
  return {
    name: 'Sprint',
    bid(view) {
      return clampBid(view.cost + 1, view);
    },
  };
}

// Marge: bids for margin — a fixed share of the ceiling, passes thin orders.
function margeBot(marginShare = 0.72, label = 'Marge') {
  return {
    name: label,
    bid(view) {
      const target = Math.floor(view.ceiling * marginShare);
      if (target - view.cost < 3) return null;
      return clampBid(Math.max(target, view.cost + 2), view);
    },
  };
}

// Taktik: adapts to remaining capacity and orders left — spends capacity
// freely when it is plentiful relative to the orders remaining, and holds
// out for margin when capacity is the scarce resource.
function taktikBot() {
  return {
    name: 'Taktik',
    bid(view) {
      const ordersLeft = Math.max(view.ordersLeft, 1);
      const capacityPerOrder = view.capacity / ordersLeft;
      let share;
      if (capacityPerOrder > 1.6) share = 0.55; // capacity rich: win volume
      else if (capacityPerOrder > 0.9) share = 0.68;
      else share = 0.82; // capacity scarce: only fat orders
      const target = Math.floor(view.ceiling * share);
      if (target <= view.cost) return null;
      if (view.size >= 4 && view.capacity < 10 && target - view.cost < 5) return null;
      return clampBid(target, view);
    },
  };
}

// Zufall-fix: seeded pseudo-random bids (deterministic per duel and seat).
function zufallBot(seed, seat) {
  const rng = makeRng(seed * 97 + seat * 131 + 7);
  return {
    name: 'Zufall-fix',
    bid(view) {
      if (rng() < 0.18) return null;
      const span = view.ceiling - view.cost;
      if (span < 2) return null;
      return clampBid(view.cost + 1 + Math.floor(rng() * span), view);
    },
  };
}

// Sparsam: only takes small, fat orders; preserves capacity to the end.
function sparsamBot() {
  return {
    name: 'Sparsam',
    bid(view) {
      if (view.size > 3) return null;
      const target = Math.floor(view.ceiling * 0.8);
      if (target - view.cost < 4) return null;
      return clampBid(target, view);
    },
  };
}

export const BOT_NAMES = ['Sprint', 'Marge', 'Marge-2', 'Taktik', 'Zufall-fix', 'Sparsam'];

export function createBot(name, seed, seat) {
  switch (name) {
    case 'Sprint': return sprintBot();
    case 'Marge': return margeBot(0.72, 'Marge');
    case 'Marge-2': return margeBot(0.62, 'Marge-2'); // leaner second version
    case 'Taktik': return taktikBot();
    case 'Zufall-fix': return zufallBot(seed, seat);
    case 'Sparsam': return sparsamBot();
    default: throw new Error(`unknown bot: ${name}`);
  }
}

export function botDescription(name) {
  const text = {
    Sprint: 'Bids cost + 1 to win volume while capacity lasts.',
    Marge: 'Bids 72% of the ceiling; passes orders with under 3 points of margin.',
    'Marge-2': 'Leaner Marge: bids 62% of the ceiling for more wins.',
    Taktik: 'Adapts its bid share to remaining capacity versus orders left.',
    'Zufall-fix': 'Seeded pseudo-random bids; identical for the same seed and seat.',
    Sparsam: 'Only small, fat orders (size <= 3, margin >= 4); hoards capacity.',
  };
  return text[name] ?? '';
}

// ---- duel -----------------------------------------------------------------
// One leg: botA in seat A (wins ties), botB in seat B, over `orders`.
export function playLeg(botA, botB, orders) {
  const state = [
    { capacity: START_CAPACITY, score: 0, wins: 0 },
    { capacity: START_CAPACITY, score: 0, wins: 0 },
  ];
  const bots = [botA, botB];
  const log = [];
  for (const order of orders) {
    const bids = bots.map((bot, seat) =>
      clampBid(
        bot.bid({
          index: order.index,
          size: order.size,
          ceiling: order.ceiling,
          cost: order.cost,
          capacity: state[seat].capacity,
          ordersLeft: ORDERS_PER_DUEL - order.index,
        }),
        { ...order, capacity: state[seat].capacity },
      ),
    );
    let winner = -1;
    let reason;
    if (bids[0] === null && bids[1] === null) {
      reason = 'both passed or bid invalid — order unfilled';
    } else if (bids[1] === null || (bids[0] !== null && bids[0] < bids[1])) {
      winner = 0;
      reason = bids[1] === null ? 'only valid bid' : 'lower bid wins';
    } else if (bids[0] === null || bids[1] < bids[0]) {
      winner = 1;
      reason = bids[0] === null ? 'only valid bid' : 'lower bid wins';
    } else {
      winner = 0;
      reason = 'equal bids — seat A priority';
    }
    let earned = 0;
    if (winner >= 0) {
      earned = bids[winner] - order.cost;
      state[winner].capacity -= order.size;
      state[winner].score += earned;
      state[winner].wins += 1;
    }
    log.push({
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bids,
      winner,
      earned,
      reason,
      capacityAfter: [state[0].capacity, state[1].capacity],
      scoreAfter: [state[0].score, state[1].score],
    });
  }
  return { log, state };
}

// Full duel: the same orders twice, seats swapped. Totals decide.
export function playDuel(nameA, nameB, seed) {
  const orders = ordersForSeed(seed);
  const leg1 = playLeg(createBot(nameA, seed, 0), createBot(nameB, seed, 1), orders);
  const leg2 = playLeg(createBot(nameB, seed, 0), createBot(nameA, seed, 1), orders);
  // Leg 2 seats are [nameB, nameA]; map back to [nameA, nameB] totals.
  const totalA = leg1.state[0].score + leg2.state[1].score;
  const totalB = leg1.state[1].score + leg2.state[0].score;
  const duel = {
    seed,
    bots: [nameA, nameB],
    orders,
    legs: [leg1.log, leg2.log],
    legScores: [
      [leg1.state[0].score, leg1.state[1].score],
      [leg2.state[1].score, leg2.state[0].score],
    ],
    totals: [totalA, totalB],
    winner: totalA === totalB ? -1 : totalA > totalB ? 0 : 1,
  };
  duel.hash = duelLogHash(duel);
  return duel;
}

// Short stable hash of the full duel log (FNV-1a over its canonical JSON).
export function duelLogHash(duel) {
  const canonical = JSON.stringify({
    seed: duel.seed,
    bots: duel.bots,
    legs: duel.legs.map((leg) =>
      leg.map((e) => [e.index, e.size, e.ceiling, e.bids, e.winner, e.earned]),
    ),
    totals: duel.totals,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// ---- leaderboard & comparison ---------------------------------------------
// Round-robin: every pair duels on each seed (both seat orders are inside
// playDuel). League points: 3 win, 1 draw, 0 loss.
export function roundRobin(names, seeds) {
  const table = new Map(
    names.map((name) => [name, { name, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0 }]),
  );
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      for (const seed of seeds) {
        const duel = playDuel(names[i], names[j], seed);
        const a = table.get(names[i]);
        const b = table.get(names[j]);
        a.played += 1;
        b.played += 1;
        a.scoreFor += duel.totals[0];
        b.scoreFor += duel.totals[1];
        if (duel.winner === 0) {
          a.wins += 1; b.losses += 1; a.points += 3;
        } else if (duel.winner === 1) {
          b.wins += 1; a.losses += 1; b.points += 3;
        } else {
          a.draws += 1; b.draws += 1; a.points += 1; b.points += 1;
        }
      }
    }
  }
  return [...table.values()]
    .map((row) => ({ ...row, averageScore: row.played ? row.scoreFor / row.played : 0 }))
    .sort((x, y) => y.points - x.points || y.averageScore - x.averageScore);
}

// Version comparison: X and Y each face the same opponents on the same
// seeds; report totals and every order whose winner changed between runs.
export function compareVersions(nameX, nameY, opponents, seeds) {
  const rows = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const duelX = playDuel(nameX, opponent, seed);
      const duelY = playDuel(nameY, opponent, seed);
      totalX += duelX.totals[0];
      totalY += duelY.totals[0];
      rows.push({
        opponent,
        seed,
        scoreX: duelX.totals[0],
        scoreY: duelY.totals[0],
        opponentScoreX: duelX.totals[1],
        opponentScoreY: duelY.totals[1],
      });
      for (let leg = 0; leg < 2; leg++) {
        for (let i = 0; i < ORDERS_PER_DUEL; i++) {
          const ex = duelX.legs[leg][i];
          const ey = duelY.legs[leg][i];
          // Winner is seat-based; translate to "version bot / opponent".
          const versionSeat = leg === 0 ? 0 : 1;
          const wonX = ex.winner === versionSeat;
          const wonY = ey.winner === versionSeat;
          if (wonX !== wonY) {
            changedOrders.push({
              opponent,
              seed,
              leg: leg + 1,
              index: i,
              size: ex.size,
              ceiling: ex.ceiling,
              bidX: ex.bids[versionSeat],
              bidY: ey.bids[versionSeat],
              outcomeX: wonX ? 'won' : 'lost',
              outcomeY: wonY ? 'won' : 'lost',
            });
          }
        }
      }
    }
  }
  return { nameX, nameY, rows, totalX, totalY, difference: totalY - totalX, changedOrders };
}

// ---- export / import --------------------------------------------------------
// A full duel log as portable JSON; importing replays it through the engine
// and verifies the hash, so a tampered or stale log is obvious.
export function exportDuelLog(duel) {
  return JSON.stringify(
    {
      format: 'botarena-duel/1',
      seed: duel.seed,
      bots: duel.bots,
      hash: duel.hash,
      totals: duel.totals,
      legs: duel.legs,
    },
    null,
    2,
  );
}

export function importDuelLog(json) {
  const parsed = JSON.parse(json);
  if (parsed.format !== 'botarena-duel/1') throw new Error('not a botarena-duel/1 log');
  const replayed = playDuel(parsed.bots[0], parsed.bots[1], parsed.seed);
  return { parsed, replayed, hashMatches: replayed.hash === parsed.hash };
}
