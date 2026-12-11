// Saring Radar model: rank pre-token protocols by what a launch could be worth.
//
// Every number comes from the sealed DefiLlama snapshot alone. Traded protocols
// in the same category price the ones that record no token yet:
//
//   peer multiple = median(mcap / TVL) of traded peers in the category,
//                   winsorised to 0.02x..3x, shrunk toward the global median
//                   when a category has few comps (thin categories borrow
//                   strength instead of shouting)
//   growth        = 1 + clamp(change_7d, -60, +120)% * 0.5
//   maturity      = 0.65 + min(age_days, 1095) / 1095 * 0.35
//   breadth       = 1 + min(chains - 1, 4) * 0.015
//   confidence    = haircut 0.75..1 from comp count and comp dispersion;
//                   it can only lower a value, never raise one
//   implied       = TVL * peer multiple * growth * maturity * breadth * confidence
//
// Wrapped, staked, bridged and exchange pass-through products are excluded as
// radar subjects: they record no token of their own, so ranking them would
// restate a market that already trades. The snapshot watchlist is always on
// the board (the floor), early pre-token protocols below the floor fill the
// rest, and live-token protocols are set aside in their own view. No protocol
// name is special-cased; one function scores every row. An implied value is
// this entry's model claim, never a promise and never investment advice.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'saring-radar-1';
export const EARLY_ROWS = 180;
export const LIVE_ROWS = 30;

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX', 'Liquid Staking Token',
]);
const EXCHANGES = ['binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex', 'gemini'];

export function isPreToken(p: SnapshotProtocol): boolean {
  return !p.gecko_id && !p.symbol && p.mcap_usd === null;
}

/** A wrapped/staked/bridged/exchange product of a token that already trades. */
export function isPassThrough(p: SnapshotProtocol): boolean {
  if (p.category && EXCLUDED_CATEGORIES.has(p.category)) return true;
  const name = p.name.toLowerCase();
  if (/\b(wrapped|staked|staking|bridged|restaked)\b/.test(name)) return true;
  if (/\s(v\d+(\.\d+)?|\d+\.\d+)$/.test(name)) return true;
  return EXCHANGES.some((e) => name.startsWith(e));
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const ms = Date.parse(asOf) - Date.parse(listedAt);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86_400_000)) : null;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export interface PeerStats { multiple: number; comps: number; dispersion: number; confidence: number }

export function peerStats(snapshot: Snapshot): Map<string, PeerStats> {
  const byCat = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (isPreToken(p) || !p.mcap_usd || p.tvl_usd <= 0) continue;
    const ratio = Math.min(3, Math.max(0.02, p.mcap_usd / p.tvl_usd));
    all.push(ratio);
    const cat = p.category ?? 'Other';
    byCat.set(cat, [...(byCat.get(cat) ?? []), ratio]);
  }
  const global = all.length ? median(all) : 0.25;
  const out = new Map<string, PeerStats>();
  for (const [cat, ratios] of byCat) {
    const med = median(ratios);
    const weight = ratios.length / (ratios.length + 6); // shrinkage for thin categories
    const multiple = med * weight + global * (1 - weight);
    const q1 = ratios.sort((a, b) => a - b)[Math.floor(ratios.length / 4)] ?? med;
    const q3 = ratios[Math.floor((ratios.length * 3) / 4)] ?? med;
    const dispersion = med > 0 ? (q3 - q1) / med : 1;
    const confidence = Math.max(0.75, Math.min(1, 0.82 + Math.min(ratios.length, 20) * 0.009 - Math.min(dispersion, 2) * 0.05));
    out.set(cat, { multiple, comps: ratios.length, dispersion, confidence });
  }
  out.set('__global__', { multiple: global, comps: all.length, dispersion: 1, confidence: 0.85 });
  return out;
}

export interface Scored {
  implied: number; multiple: number; comps: number; confidence: number;
  growthMult: number; maturityMult: number; breadthMult: number; age: number | null;
}

export function score(p: SnapshotProtocol, asOf: string, peers: Map<string, PeerStats>): Scored {
  const peer = peers.get(p.category ?? 'Other') ?? peers.get('__global__')!;
  const growthPct = Math.max(-60, Math.min(120, p.change_7d ?? 0));
  const growthMult = 1 + (growthPct / 100) * 0.5;
  const age = ageDays(asOf, p.listed_at);
  const maturityMult = 0.65 + (Math.min(age ?? 365, 1095) / 1095) * 0.35;
  const breadthMult = 1 + Math.min(Math.max(p.chains.length - 1, 0), 4) * 0.015;
  const implied = Math.max(1, Math.round(p.tvl_usd * peer.multiple * growthMult * maturityMult * breadthMult * peer.confidence));
  return { implied, multiple: peer.multiple, comps: peer.comps, confidence: peer.confidence, growthMult, maturityMult, breadthMult, age };
}

const FARM: Record<string, string[]> = {
  Dexs: ['Swap small amounts weekly on the main pools so volume history builds on one wallet (cost: gas only, a few dollars; time: 10 min/week).',
    'Provide liquidity to a blue-chip pair and leave it for at least 30 days (cost: capital at risk, start small; time: 15 min to set up).',
    'Use limit orders, aggregator routes and any points dashboard the protocol publishes (cost: gas only; time: 5 min/week).'],
  Lending: ['Supply a stablecoin or blue-chip asset and keep the position open across snapshots (cost: capital at risk; time: 10 min).',
    'Borrow a small amount against the supply and repay slowly to show two-sided usage (cost: interest, keep it tiny; time: 10 min/month).',
    'Claim and restake any emissions instead of selling on day one (cost: gas only; time: 5 min/week).'],
  Derivatives: ['Open small, hedged positions rather than directional bets so fees accrue without blow-up risk (cost: trading fees; time: 15 min/week).',
    'Provide margin liquidity to the vault if one exists and leave it through a full epoch (cost: capital at risk; time: 10 min).',
    'Trade on testnet campaigns and complete quests when announced (cost: free; time: 20 min per campaign).'],
  Yield: ['Deposit into a core vault and let it compound for at least one full epoch (cost: capital at risk; time: 10 min).',
    'Rebalance once a month instead of churning daily; duration usually beats volume (cost: gas only; time: 10 min/month).',
    'Follow the protocol points page and link the same wallet everywhere (cost: free; time: 5 min).'],
  RWA: ['Complete KYC early if the product requires it, before any snapshot rush (cost: free; time: 15 min once).',
    'Hold a small position in the flagship product through at least one distribution cycle (cost: capital at risk; time: 10 min).',
    'Reinvest distributions instead of withdrawing them (cost: gas only; time: 5 min/month).'],
};
const FARM_DEFAULT = [
  'Use the core product with one consistent wallet, weekly, so activity history is attributable (cost: gas only; time: 10 min/week).',
  'Keep a small position open for 30+ days rather than touching and leaving (cost: capital at risk, start small; time: 10 min).',
  'Join the official Discord/Telegram and complete quests or testnet tasks when announced (cost: free; time: 20 min per campaign).',
];

export function farmSteps(p: SnapshotProtocol): string[] {
  const base = FARM[p.category ?? ''] ?? FARM_DEFAULT;
  const chain = p.chains[0] ?? 'its main chain';
  return [
    `Start on ${chain}: bridge a small amount and make the first transaction from the wallet you will keep using (cost: bridge + gas, a few dollars; time: 15 min).`,
    ...base,
    `Watch for a points program or snapshot announcement from ${p.name} itself; ignore third-party claim links (cost: free; time: 5 min/week).`,
    'Never deposit more than you can afford to lose: no token is promised, and farming is speculation (cost: discipline; time: always).',
  ];
}

export interface BoardRow {
  slug: string; name: string; rank: number; implied_value_usd: number; farm_steps: string[];
}

export interface RadarRow extends BoardRow {
  category: string; chains: string[]; tvl_usd: number; change_7d: number | null;
  watchlist: boolean; multiple: number; comps: number; confidence: number;
  growth_mult: number; maturity_mult: number; age_days: number | null;
}

export interface RadarData {
  as_of: string; source: string; floor_usd: number; model: string;
  total_protocols: number; watchlist_size: number; rows: RadarRow[];
  live: { slug: string; name: string; category: string; symbol: string | null; mcap_usd: number; tvl_usd: number }[];
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const peers = peerStats(snapshot);
  const watch = new Set(snapshot.watchlist);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const subjects = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) { const p = bySlug.get(slug); if (p) subjects.set(slug, p); }
  const early = snapshot.protocols
    .filter((p) => isPreToken(p) && !isPassThrough(p) && !subjects.has(p.slug))
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, EARLY_ROWS);
  for (const p of early) subjects.set(p.slug, p);

  const rows: RadarRow[] = [...subjects.values()]
    .map((p) => {
      const s = score(p, snapshot.as_of, peers);
      return {
        slug: p.slug, name: p.name, rank: 0, implied_value_usd: s.implied, farm_steps: farmSteps(p),
        category: p.category ?? 'Other', chains: p.chains, tvl_usd: p.tvl_usd, change_7d: p.change_7d,
        watchlist: watch.has(p.slug), multiple: +s.multiple.toFixed(4), comps: s.comps,
        confidence: +s.confidence.toFixed(3), growth_mult: +s.growthMult.toFixed(3),
        maturity_mult: +s.maturityMult.toFixed(3), age_days: s.age,
      };
    })
    .sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd);
  rows.forEach((r, i) => { r.rank = i + 1; });

  const live = snapshot.protocols
    .filter((p) => !isPreToken(p) && p.mcap_usd)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, LIVE_ROWS)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category ?? 'Other', symbol: p.symbol, mcap_usd: p.mcap_usd!, tvl_usd: p.tvl_usd }));

  return {
    board: rows.map(({ slug, name, rank, implied_value_usd, farm_steps }) => ({ slug, name, rank, implied_value_usd, farm_steps })),
    radar: {
      as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd, model: MODEL_VERSION,
      total_protocols: snapshot.protocols.length, watchlist_size: snapshot.watchlist.length, rows, live,
    },
  };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100) return `only ${board.length} rows, need at least 100`;
  const slugs = new Set(board.map((r) => r.slug));
  for (const slug of snapshot.watchlist) if (!slugs.has(slug)) return `watchlist slug missing: ${slug}`;
  for (let i = 0; i < board.length; i++) {
    const r = board[i]!;
    if (r.rank !== i + 1) return `rank gap at ${r.slug}`;
    if (i && board[i - 1]!.implied_value_usd < r.implied_value_usd) return `values rise at rank ${r.rank}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `farm steps count at ${r.slug}`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `farm step length at ${r.slug}`;
  }
  return null;
}

export function parseSnapshot(text: string): Snapshot {
  const s = JSON.parse(text) as Snapshot;
  if (!Array.isArray(s.protocols) || !Array.isArray(s.watchlist)) throw new Error('snapshot shape');
  return s;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
