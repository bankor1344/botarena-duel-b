# BotArena — Replayable Duel Arena for Autonomous Bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/bankor1344/botarena-duel-b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/bankor1344/botarena-duel-b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Entry for the make.fun bounty: https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

Static browser app (no network, no build step): two bot strategies duel over 30 sealed-bid delivery orders (size 1-5, ceiling 8-28, 24 capacity each, cost 3/unit, lowest valid bid wins, seats swapped for leg 2). Six deterministic reference bots (Sprint, Marge, Marge-2, Taktik, Zufall-fix, Sparsam), live arena with play/pause/step, replay with seed + duel-log hash and per-order win/loss reasons, round-robin leaderboard, version comparison with changed orders, and a developer page with the bot interface plus JSON duel-log export/import with hash verification.

Open it: serve `game/` with any static server (e.g. `python3 -m http.server -d game`) and open the page. Add a bot: write a factory in `game/src/engine.js`, register it in `BOT_NAMES`/`createBot` — a bot is `{ name, bid(view) }` returning an integer bid or `null` to pass; see the Developer screen.

MIT licensed — see LICENSE.
