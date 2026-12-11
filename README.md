# Saring Radar

![make.fun](https://make.fun/badge/token-radar-01.svg)
![rank](https://make.fun/badge/token-radar-01/zeetasw8-sketch/saring-radar/rank.svg)
![reward](https://make.fun/badge/token-radar-01/zeetasw8-sketch/saring-radar/reward.svg)

Entry for [make.fun token-radar-01](https://make.fun/bounty/token-radar-01).

A token launch radar for make.fun's "Build the best token launch radar" bounty
(token-radar-01). It ranks protocols that record no token yet by what a launch
could be worth, and shows how to farm each one. It never predicts whether or
when a token comes.

## Run it

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node.js 22.18 or later, standard library only. In the grader the program reads
`/input/snapshot.json` and writes `board.json`, `data.js`, `dashboard/`,
`screenshots/` and `dossier.json` to `/output`. Open `out/dashboard/index.html`
in a browser: the page is static and makes no network calls.

## The model (saring-radar-1)

Traded protocols price the pre-token ones. For each category, the peer multiple
is the median market-cap/TVL of protocols whose token already trades,
winsorised to 0.02x-3x and shrunk toward the global median when a category has
few comps. Then:

```
implied = TVL x peer multiple x growth x maturity x breadth x confidence
growth     = 1 + clamp(change_7d, -60, +120)% x 0.5
maturity   = 0.65 + min(age_days, 1095) / 1095 x 0.35
breadth    = 1 + min(chains - 1, 4) x 0.015
confidence = 0.75..1 haircut from comp count and dispersion (only lowers)
```

Wrapped, staked, bridged and exchange pass-through products are excluded as
subjects. The whole 40-protocol watchlist is on the board, plus early
pre-token protocols below the $50M floor: 198 rows in this snapshot. Live-token
protocols are set aside in their own view and never ranked. Every row carries
a farm plan whose steps state cost and time. An implied value is this entry's
model claim, never a promise and never investment advice.

## Layout

- `main.ts` — reads the snapshot, writes the board, dashboard data and dossier.
- `lib/model.ts` — peer pricing, eligibility, farm plans, gate self-check.
- `dashboard/` — static offline page: search, category/chain filters,
  watchlist toggle, sortable board, detail view per protocol, live-token tab.
- `screenshots/` — board, detail view, filtered view (1440x900).
- `vendor/makefun-board.ts` — the kit's dossier library, unchanged.
