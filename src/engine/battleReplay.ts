/**
 * Deterministic auto-battler replay choreographer.
 *
 * Turns a resolved BattleReport into a fixed timeline of fighter tokens, strikes,
 * siege impacts and verdict beats. createBattleReplayPlan does all random choices
 * up front (seeded from report.id + report.tick); evaluateBattleReplayAt is a pure,
 * stateless function of (plan, timeSec), so scrubbing in either direction always
 * yields the same frame. No DOM, React or Canvas dependencies.
 */
import { BUILDINGS, UNIT_IDS } from './constants';
import { hashSeed, nextRandom } from './rng';
import type { BattleReport, BuildingId, TerrainType, UnitId } from './types';

export type ReplayPhaseId = 'approach' | 'ram_siege' | 'clash' | 'catapult' | 'verdict';

export interface ReplayPhaseSpan {
  id: ReplayPhaseId;
  label: string;
  startSec: number;
  endSec: number;
}

export interface ReplayCue {
  timeSec: number;
  sound: 'march' | 'ram_hit' | 'sword_clash' | 'catapult_boom' | 'conquest' | 'battle';
}

export interface BattleReplayContext {
  terrain?: TerrainType;
  attackerName: string;
  defenderName: string;
  attackerColor: string;
  defenderColor: string;
  villageHqLevel?: number;
}

export type ReplaySide = 'attacker' | 'defender';
export type ReplayFighterRole = 'infantry' | 'cavalry' | 'ram' | 'catapult' | 'noble' | 'support';
export type ReplayUnitCounts = Partial<Record<UnitId, number>>;
export type ReplayBannerTone = 'annexed' | 'attacker' | 'defender' | 'neutral';
export type ReplayTextTone =
  | 'hit'
  | 'crit'
  | 'flank'
  | 'block'
  | 'wall'
  | 'building'
  | 'loyalty'
  | 'loot'
  | 'conquest'
  | 'info';
export type ReplayEase = 'linear' | 'inout' | 'out';

export interface ReplayWaypoint {
  t: number;
  x: number;
  y: number;
  /** Optional quadratic bezier control point for the segment that ends here. */
  cx?: number;
  cy?: number;
  ease?: ReplayEase;
}

export interface ReplayLunge {
  timeSec: number;
  dx: number;
  dy: number;
  windup: number;
  recover: number;
  style: 'thrust' | 'ram' | 'recoil';
}

export interface ReplayFighter {
  id: string;
  index: number;
  side: ReplaySide;
  unitId: UnitId;
  role: ReplayFighterRole;
  /** Troops this token represents at t = 0. */
  weight: number;
  homeX: number;
  homeY: number;
  path: ReplayWaypoint[];
  lunges: ReplayLunge[];
  /** 0..1 personal phase for idle sway. */
  phase: number;
  meleeFromSec: number;
  meleeToSec: number;
  deathSec: number | null;
  consumedSec: number | null;
  losses: { timeSec: number; amount: number }[];
  finalCount: number;
}

export interface ReplayStrike {
  timeSec: number;
  /** -1 for volleys fired from the battlements or the rear ranks. */
  strikerIndex: number;
  targetIndex: number;
  amount: number;
  kind: 'melee' | 'ranged' | 'volley';
  crit: boolean;
  flank: boolean;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  flight: number;
}

export interface ReplayBoulder {
  launchSec: number;
  impactSec: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  arc: number;
}

export interface ReplayLootPacket {
  launchSec: number;
  landSec: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  resource: 'wood' | 'clay' | 'iron';
}

export interface ReplayEffect {
  timeSec: number;
  kind: 'strike' | 'parry' | 'death' | 'ram' | 'boulder' | 'noble' | 'conquest';
  x: number;
  y: number;
  seed: number;
  side: ReplaySide | 'neutral';
  strength: number;
}

export interface ReplayTextEvent {
  timeSec: number;
  duration: number;
  text: string;
  x: number;
  y: number;
  tone: ReplayTextTone;
  side: ReplaySide | 'neutral';
  scale: number;
}

export interface ReplayStep {
  timeSec: number;
  value: number;
}

export interface BattleReplayPlan {
  version: 1;
  report: BattleReport;
  context: BattleReplayContext;
  terrain: TerrainType;
  seed: number;
  durationSec: number;
  phases: ReplayPhaseSpan[];
  contested: boolean;
  fighters: ReplayFighter[];
  strikes: ReplayStrike[];
  boulders: ReplayBoulder[];
  loot: ReplayLootPacket[];
  effects: ReplayEffect[];
  texts: ReplayTextEvent[];
  cues: ReplayCue[];
  shakes: { timeSec: number; strength: number }[];
  wallX: number;
  keepX: number;
  keepY: number;
  wallBefore: number;
  wallAfter: number;
  wallSteps: ReplayStep[];
  loyaltyBefore: number;
  loyaltyAfter: number;
  loyaltyFloor: number;
  loyaltyDrainStartSec: number;
  loyaltyDrainEndSec: number;
  annexSec: number | null;
  nobleStrikeSec: number | null;
  plunderTotal: number;
  plunderStartSec: number;
  plunderEndSec: number;
  damagedBuilding: {
    buildingId: BuildingId;
    name: string;
    before: number;
    after: number;
    impactSec: number;
  } | null;
  bannerText: string;
  bannerSubtext: string;
  bannerTone: ReplayBannerTone;
  bannerStartSec: number;
  attackerInitialTotal: number;
  defenderInitialTotal: number;
}

export interface ReplayFighterFrame {
  id: string;
  index: number;
  side: ReplaySide;
  unitId: UnitId;
  role: ReplayFighterRole;
  x: number;
  y: number;
  facing: 1 | -1;
  alive: boolean;
  consumed: boolean;
  opacity: number;
  count: number;
  weight: number;
  hpRatio: number;
  lunge: number;
  hitFlash: number;
  bob: number;
  speed: number;
  deathAgeSec: number;
}

export interface ReplayProjectileFrame {
  kind: 'arrow' | 'spear' | 'boulder' | 'loot';
  x: number;
  y: number;
  tailX: number;
  tailY: number;
  angle: number;
  progress: number;
  side: ReplaySide | 'neutral';
  resource?: 'wood' | 'clay' | 'iron';
}

export type ReplayParticleKind =
  | 'spark'
  | 'slash'
  | 'dust'
  | 'debris'
  | 'fire'
  | 'smoke'
  | 'ember'
  | 'shockwave'
  | 'gold';

export interface ReplayParticleFrame {
  kind: ReplayParticleKind;
  x: number;
  y: number;
  /** Size in logical pixels (800 x 450 stage). */
  size: number;
  alpha: number;
  angle: number;
  side: ReplaySide | 'neutral';
}

export interface ReplayTextFrame {
  text: string;
  x: number;
  y: number;
  alpha: number;
  scale: number;
  tone: ReplayTextTone;
  side: ReplaySide | 'neutral';
}

export interface BattleReplayFrame {
  timeSec: number;
  progress: number;
  phase: ReplayPhaseId;
  phaseLabel: string;
  phaseIndex: number;
  phaseProgress: number;
  fighters: ReplayFighterFrame[];
  projectiles: ReplayProjectileFrame[];
  particles: ReplayParticleFrame[];
  texts: ReplayTextFrame[];
  shake: number;
  shakeX: number;
  shakeY: number;
  wallLevel: number;
  wallHpRatio: number;
  wallHitFlash: number;
  loyalty: number;
  loyaltyRatio: number;
  plunderProgress: number;
  attackerCounts: ReplayUnitCounts;
  defenderCounts: ReplayUnitCounts;
  attackerTotal: number;
  defenderTotal: number;
  attackerInitialTotal: number;
  defenderInitialTotal: number;
  forceBalance: number;
  bannerText: string | null;
  bannerSubtext: string | null;
  bannerTone: ReplayBannerTone | null;
  bannerAlpha: number;
  keepOwner: ReplaySide;
  keepDamage: number;
  damagedBuildingLevel: number | null;
  nobleGlow: number;
}

// ---------------------------------------------------------------------------
// Layout constants (normalized arena coordinates, x left-to-right, y top-down)
// ---------------------------------------------------------------------------

export const REPLAY_WALL_X = 0.67;
export const REPLAY_KEEP_X = 0.86;
export const REPLAY_KEEP_Y = 0.5;
export const REPLAY_LANE_MIN = 0.24;
export const REPLAY_LANE_MAX = 0.84;
const GATE_Y = 0.54;
const MAX_TOKENS_PER_SIDE = 24;
const STAGE_W = 800;
const STAGE_H = 450;

const PHASE_LABELS: Record<ReplayPhaseId, string> = {
  approach: 'Vanguard Advance',
  ram_siege: 'Wall Siege',
  clash: 'Field Clash',
  catapult: 'Bombardment',
  verdict: 'Verdict',
};

const APPROACH_SEC = 1.4;
const RAM_SEC = 2.0;
const CATAPULT_SEC = 2.1;
const VERDICT_SEC = 2.4;
const UNCONTESTED_CLASH_SEC = 1.2;

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function clampLane(y: number): number {
  return clamp(y, REPLAY_LANE_MIN, REPLAY_LANE_MAX);
}

function clampX(x: number): number {
  return clamp(x, 0.02, 0.96);
}

function ease(kind: ReplayEase, u: number): number {
  const v = clamp(u, 0, 1);
  if (kind === 'linear') return v;
  if (kind === 'out') return 1 - (1 - v) * (1 - v);
  return 0.5 - 0.5 * Math.cos(Math.PI * v);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Stateless integer hash to [0, 1) for per-frame particle jitter. */
function hash01(a: number, b: number, c = 0): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= Math.imul((c | 0) + 0x27d4eb2f, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    const r = nextRandom(state);
    state = r.nextState;
    return r.value;
  };
}

function safeCount(n: number | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function normalizeCounts(units: ReplayUnitCounts): ReplayUnitCounts {
  const out: ReplayUnitCounts = {};
  for (const u of UNIT_IDS) {
    const c = safeCount(units[u]);
    if (c > 0) out[u] = c;
  }
  return out;
}

function sumCounts(units: ReplayUnitCounts): number {
  let t = 0;
  for (const u of UNIT_IDS) t += safeCount(units[u]);
  return t;
}

function roleOf(u: UnitId): ReplayFighterRole {
  switch (u) {
    case 'light_cavalry':
    case 'heavy_cavalry':
      return 'cavalry';
    case 'ram':
      return 'ram';
    case 'catapult':
      return 'catapult';
    case 'nobleman':
      return 'noble';
    case 'scout':
    case 'settler':
      return 'support';
    default:
      return 'infantry';
  }
}

function isCombatant(role: ReplayFighterRole): boolean {
  return role === 'infantry' || role === 'cavalry';
}

function canStrike(f: ReplayFighter): boolean {
  return f.role === 'infantry' || f.role === 'cavalry' || f.unitId === 'scout';
}

function toPx(x: number, y: number): { px: number; py: number } {
  return { px: x * STAGE_W, py: y * STAGE_H };
}

function pxDistance(ax: number, ay: number, bx: number, by: number): number {
  const dx = (bx - ax) * STAGE_W;
  const dy = (by - ay) * STAGE_H;
  return Math.sqrt(dx * dx + dy * dy);
}

// ---------------------------------------------------------------------------
// Token allocation & formations
// ---------------------------------------------------------------------------

interface TokenSeed {
  unitId: UnitId;
  weight: number;
}

function allocateTokens(counts: ReplayUnitCounts, maxTokens: number): TokenSeed[] {
  const types = UNIT_IDS.filter((u) => safeCount(counts[u]) > 0);
  const total = sumCounts(counts);
  if (types.length === 0 || total === 0) return [];
  const perType = new Map<UnitId, number>();
  if (total <= maxTokens) {
    for (const u of types) perType.set(u, safeCount(counts[u]));
  } else {
    const quotas = new Map<UnitId, number>();
    let assigned = 0;
    for (const u of types) {
      const q = (safeCount(counts[u]) / total) * maxTokens;
      quotas.set(u, q);
      const n = Math.max(1, Math.min(safeCount(counts[u]), Math.floor(q)));
      perType.set(u, n);
      assigned += n;
    }
    while (assigned < maxTokens) {
      let best: UnitId | null = null;
      let bestGap = -Infinity;
      for (const u of types) {
        const n = perType.get(u) ?? 0;
        if (n >= safeCount(counts[u])) continue;
        const gap = (quotas.get(u) ?? 0) - n;
        if (gap > bestGap) {
          bestGap = gap;
          best = u;
        }
      }
      if (!best) break;
      perType.set(best, (perType.get(best) ?? 0) + 1);
      assigned += 1;
    }
    while (assigned > maxTokens) {
      let best: UnitId | null = null;
      let bestN = 1;
      for (const u of types) {
        const n = perType.get(u) ?? 0;
        if (n > bestN) {
          bestN = n;
          best = u;
        }
      }
      if (!best) break;
      perType.set(best, bestN - 1);
      assigned -= 1;
    }
  }
  const tokens: TokenSeed[] = [];
  for (const u of types) {
    const c = safeCount(counts[u]);
    const n = perType.get(u) ?? 1;
    const base = Math.floor(c / n);
    const extra = c % n;
    for (let i = 0; i < n; i++) {
      tokens.push({ unitId: u, weight: base + (i < extra ? 1 : 0) });
    }
  }
  return tokens;
}

function placeFormation(
  tokens: TokenSeed[],
  side: ReplaySide,
  rand: () => number
): { x: number; y: number }[] {
  const positions: { x: number; y: number }[] = tokens.map(() => ({ x: 0.5, y: GATE_Y }));
  const byRole = new Map<ReplayFighterRole, number[]>();
  tokens.forEach((t, i) => {
    const r = roleOf(t.unitId);
    const list = byRole.get(r) ?? [];
    list.push(i);
    byRole.set(r, list);
  });
  const jitter = () => (rand() - 0.5) * 0.01;
  const att = side === 'attacker';

  const inf = byRole.get('infantry') ?? [];
  if (inf.length > 0) {
    const n = inf.length;
    const rows = Math.min(n, Math.max(2, Math.ceil(Math.sqrt(n * 1.6))));
    const spread = Math.min(att ? 0.4 : 0.44, rows * 0.062);
    inf.forEach((idx, k) => {
      const col = Math.floor(k / rows);
      const row = k % rows;
      const stagger = col % 2 === 1 ? spread / rows / 2 : 0;
      const y = GATE_Y - spread / 2 + ((row + 0.5) * spread) / rows + stagger;
      const x = att ? 0.47 - col * 0.045 : 0.705 + col * 0.04;
      positions[idx] = { x: x + jitter(), y: y + jitter() };
    });
  }

  const cav = byRole.get('cavalry') ?? [];
  cav.forEach((idx, j) => {
    const flank = j % 2;
    const k = Math.floor(j / 2);
    const col = Math.floor(k / 2);
    const row = k % 2;
    const x = att ? 0.42 - col * 0.046 : 0.79 + col * 0.035;
    const y = att
      ? flank === 0
        ? 0.27 + row * 0.05
        : 0.81 - row * 0.05
      : flank === 0
        ? 0.3 + row * 0.05
        : 0.78 - row * 0.05;
    positions[idx] = { x: x + jitter(), y: y + jitter() };
  });

  const rams = byRole.get('ram') ?? [];
  rams.forEach((idx, j) => {
    const lane = j % 3;
    const off = lane === 0 ? 0 : lane === 1 ? -0.07 : 0.07;
    const x = att ? 0.5 - Math.floor(j / 3) * 0.04 : 0.84 + Math.floor(j / 3) * 0.03;
    positions[idx] = { x, y: GATE_Y + off + jitter() };
  });

  const cats = byRole.get('catapult') ?? [];
  cats.forEach((idx, j) => {
    const x = att ? 0.07 + (j % 2) * 0.045 : 0.85 + (j % 2) * 0.03;
    const y = att ? 0.3 + Math.floor(j / 2) * 0.065 : 0.34 + Math.floor(j / 2) * 0.06;
    positions[idx] = { x: x + jitter(), y };
  });

  const nobles = byRole.get('noble') ?? [];
  nobles.forEach((idx, j) => {
    const x = att ? 0.27 - Math.floor(j / 2) * 0.04 : 0.82;
    const y = att ? 0.5 + (j % 2) * 0.08 : 0.62 + j * 0.05;
    positions[idx] = { x: x + jitter(), y };
  });

  const support = byRole.get('support') ?? [];
  support.forEach((idx, j) => {
    const x = att ? 0.21 - Math.floor(j / 3) * 0.04 : 0.83 - Math.floor(j / 3) * 0.03;
    const y = att ? 0.4 + (j % 3) * 0.07 : 0.66 + (j % 3) * 0.05;
    positions[idx] = { x: x + jitter(), y };
  });

  return positions.map((p) => ({ x: clampX(p.x), y: clampLane(p.y) }));
}

// ---------------------------------------------------------------------------
// Path evaluation
// ---------------------------------------------------------------------------

function pushWp(path: ReplayWaypoint[], wp: ReplayWaypoint): void {
  const last = path[path.length - 1];
  const t = last && wp.t <= last.t ? last.t + 0.001 : wp.t;
  path.push({ ...wp, t, x: clampX(wp.x), y: clampLane(wp.y) });
}

function lastWp(path: ReplayWaypoint[]): ReplayWaypoint {
  return path[path.length - 1];
}

function pathAt(path: ReplayWaypoint[], t: number): { x: number; y: number } {
  const first = path[0];
  if (t <= first.t) return { x: first.x, y: first.y };
  for (let i = 1; i < path.length; i++) {
    const b = path[i];
    if (t <= b.t) {
      const a = path[i - 1];
      const span = b.t - a.t;
      const u = span > 0 ? (t - a.t) / span : 1;
      const e = ease(b.ease ?? 'inout', u);
      if (b.cx !== undefined && b.cy !== undefined) {
        const m = 1 - e;
        return {
          x: m * m * a.x + 2 * m * e * b.cx + e * e * b.x,
          y: m * m * a.y + 2 * m * e * b.cy + e * e * b.y,
        };
      }
      return { x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e) };
    }
  }
  const last = path[path.length - 1];
  return { x: last.x, y: last.y };
}

function wobble(f: ReplayFighter, t: number): { x: number; y: number } {
  if (f.meleeToSec <= f.meleeFromSec || t < f.meleeFromSec || t > f.meleeToSec) {
    return { x: 0, y: 0 };
  }
  const env = clamp(Math.min((t - f.meleeFromSec) / 0.25, (f.meleeToSec - t) / 0.25), 0, 1);
  return {
    x: Math.sin(t * 5.3 + f.phase * 6.283) * 0.0045 * env,
    y: Math.cos(t * 4.3 + f.phase * 11) * 0.006 * env,
  };
}

/** Position without lunge, frozen at the moment of death. */
function basePos(f: ReplayFighter, t: number): { x: number; y: number } {
  const tt = f.deathSec !== null ? Math.min(t, f.deathSec) : t;
  const p = pathAt(f.path, tt);
  const w = wobble(f, tt);
  return { x: clampX(p.x + w.x), y: clampLane(p.y + w.y) };
}

function lungeAt(f: ReplayFighter, t: number): { dx: number; dy: number; amount: number } {
  let dx = 0;
  let dy = 0;
  let amount = 0;
  for (const l of f.lunges) {
    if (t < l.timeSec - l.windup || t > l.timeSec + l.recover) continue;
    let a: number;
    if (t <= l.timeSec) {
      const pre = l.windup > 0 ? (t - (l.timeSec - l.windup)) / l.windup : 1;
      if (l.style === 'ram') {
        a = pre < 0.7 ? -0.5 * (pre / 0.7) : -0.5 + 1.5 * ((pre - 0.7) / 0.3);
      } else if (l.style === 'recoil') {
        a = 0;
      } else {
        a = ease('inout', pre);
      }
    } else {
      const post = l.recover > 0 ? (t - l.timeSec) / l.recover : 1;
      a = l.style === 'recoil' ? Math.sin(Math.PI * clamp(post, 0, 1)) : 1 - clamp(post, 0, 1);
    }
    dx += l.dx * a;
    dy += l.dy * a;
    amount = Math.max(amount, Math.abs(a));
  }
  return { dx, dy, amount: clamp(amount, 0, 1) };
}

function countAt(f: ReplayFighter, t: number): number {
  let c = f.weight;
  for (const l of f.losses) {
    if (l.timeSec <= t) c -= l.amount;
  }
  return Math.max(0, c);
}

// ---------------------------------------------------------------------------
// Plan construction
// ---------------------------------------------------------------------------

function bannerFor(report: BattleReport): { text: string; tone: ReplayBannerTone } {
  if (report.outcome === 'friendly_return') return { text: 'FRIENDLY RETURN', tone: 'neutral' };
  if (report.conquered) return { text: 'VILLAGE ANNEXED', tone: 'annexed' };
  if (report.outcome === 'attacker_win') return { text: 'ATTACKER VICTORY', tone: 'attacker' };
  return { text: 'DEFENSE HELD', tone: 'defender' };
}

function sanitizeText(s: string): string {
  return s.replace(/[\u2013\u2014]/g, '-');
}

export function createBattleReplayPlan(
  report: BattleReport,
  context: BattleReplayContext
): BattleReplayPlan {
  const seed = hashSeed(`${report.id}:${report.tick}`);
  const rand = makeRng(seed);
  const terrain: TerrainType = context.terrain ?? 'plains';

  const attackerInitial = normalizeCounts(report.attackerInitial);
  const defenderInitial = normalizeCounts(report.defenderInitial);
  const attackerRemaining = normalizeCounts(report.attackerRemaining);
  const defenderRemaining = normalizeCounts(report.defenderRemaining);
  const attackerInitialTotal = sumCounts(attackerInitial);
  const defenderInitialTotal = sumCounts(defenderInitial);
  const wallBefore = Math.max(0, Math.floor(report.wallBefore || 0));
  const wallAfter = clamp(Math.floor(report.wallAfter || 0), 0, Math.max(wallBefore, 0));
  const loyaltyBefore = Number.isFinite(report.loyaltyBefore) ? report.loyaltyBefore : 100;
  const loyaltyAfter = Number.isFinite(report.loyaltyAfter) ? report.loyaltyAfter : loyaltyBefore;
  const conquered = !!report.conquered;
  const friendly = report.outcome === 'friendly_return';

  // Clash targets: survivors after the field battle (a conquering nobleman is
  // still alive at the end of the clash and is consumed during the verdict).
  const attackerClashTarget: ReplayUnitCounts = {};
  const defenderClashTarget: ReplayUnitCounts = {};
  let anyLosses = false;
  for (const u of UNIT_IDS) {
    const ai = safeCount(attackerInitial[u]);
    const consumedBonus = conquered && u === 'nobleman' ? 1 : 0;
    const at = Math.min(ai, safeCount(attackerRemaining[u]) + consumedBonus);
    if (ai > 0) attackerClashTarget[u] = at;
    if (at < ai) anyLosses = true;
    const di = safeCount(defenderInitial[u]);
    const dt = Math.min(di, safeCount(defenderRemaining[u]));
    if (di > 0) defenderClashTarget[u] = dt;
    if (dt < di) anyLosses = true;
  }
  const contested =
    !friendly && attackerInitialTotal > 0 && (defenderInitialTotal > 0 || anyLosses);

  // ---- Phase timeline ----------------------------------------------------
  const hasRamPhase = !friendly && safeCount(attackerInitial.ram) > 0 && wallBefore > 0;
  const hasCatapultPhase =
    report.outcome === 'attacker_win' && safeCount(attackerRemaining.catapult) > 0;

  const attTokens = allocateTokens(attackerInitial, MAX_TOKENS_PER_SIDE);
  const defTokens = allocateTokens(defenderInitial, MAX_TOKENS_PER_SIDE);
  const clashSec = contested
    ? round3(4.0 + Math.min(1.2, ((attTokens.length + defTokens.length) / 48) * 1.2))
    : UNCONTESTED_CLASH_SEC;

  const phases: ReplayPhaseSpan[] = [];
  let cursor = 0;
  const addPhase = (id: ReplayPhaseId, dur: number) => {
    phases.push({ id, label: PHASE_LABELS[id], startSec: round3(cursor), endSec: round3(cursor + dur) });
    cursor = round3(cursor + dur);
  };
  addPhase('approach', APPROACH_SEC);
  if (hasRamPhase) addPhase('ram_siege', RAM_SEC);
  addPhase('clash', clashSec);
  if (hasCatapultPhase) addPhase('catapult', CATAPULT_SEC);
  addPhase('verdict', VERDICT_SEC);
  const durationSec = cursor;
  const span = (id: ReplayPhaseId) => phases.find((p) => p.id === id) ?? null;
  const approach = span('approach')!;
  const ramSpan = span('ram_siege');
  const clash = span('clash')!;
  const catSpan = span('catapult');
  const verdict = span('verdict')!;
  const cs = clash.startSec;
  const ce = clash.endSec;
  const vs = verdict.startSec;

  // ---- Fighters & formations ----------------------------------------------
  const fighters: ReplayFighter[] = [];
  const buildSide = (tokens: TokenSeed[], side: ReplaySide) => {
    const homes = placeFormation(tokens, side, rand);
    tokens.forEach((tok, i) => {
      const index = fighters.length;
      fighters.push({
        id: `${side === 'attacker' ? 'a' : 'd'}${i}`,
        index,
        side,
        unitId: tok.unitId,
        role: roleOf(tok.unitId),
        weight: tok.weight,
        homeX: homes[i].x,
        homeY: homes[i].y,
        path: [],
        lunges: [],
        phase: rand(),
        meleeFromSec: 0,
        meleeToSec: 0,
        deathSec: null,
        consumedSec: null,
        losses: [],
        finalCount: tok.weight,
      });
    });
  };
  buildSide(attTokens, 'attacker');
  buildSide(defTokens, 'defender');
  const attackers = fighters.filter((f) => f.side === 'attacker');
  const defenders = fighters.filter((f) => f.side === 'defender');
  const wallStandsInClash = wallAfter > 0;

  // Approach paths.
  for (const f of attackers) {
    const startX =
      f.role === 'catapult' ? f.homeX - 0.06 : f.homeX - 0.22 - rand() * 0.04;
    pushWp(f.path, { t: 0, x: startX, y: f.homeY });
    const arrive = approach.endSec - rand() * 0.18;
    if (f.unitId === 'scout') {
      pushWp(f.path, { t: approach.endSec * 0.7, x: f.homeX + 0.14, y: f.homeY - 0.02, ease: 'out' });
      pushWp(f.path, { t: approach.endSec + 0.3, x: f.homeX, y: f.homeY });
    } else {
      pushWp(f.path, { t: arrive, x: f.homeX, y: f.homeY, ease: 'out' });
    }
  }
  for (const f of defenders) {
    pushWp(f.path, { t: 0, x: f.homeX, y: f.homeY });
  }

  // Ram siege paths.
  const ramTokens = attackers.filter((f) => f.role === 'ram');
  const gateOffsets = [0, -0.05, 0.05, -0.1, 0.1, -0.15, 0.15];
  const ramHitTimes: number[] = [];
  if (ramSpan) {
    const rs = ramSpan.startSec;
    ramTokens.forEach((f, j) => {
      const gy = GATE_Y + (gateOffsets[j % gateOffsets.length] ?? 0) + Math.floor(j / 7) * 0.02;
      pushWp(f.path, { t: rs + 0.05, x: lastWp(f.path).x, y: lastWp(f.path).y });
      pushWp(f.path, { t: rs + 0.55, x: REPLAY_WALL_X - 0.04 - Math.floor(j / 7) * 0.03, y: gy, ease: 'out' });
    });
    for (const f of attackers) {
      if (!isCombatant(f.role)) continue;
      pushWp(f.path, { t: rs + 0.2, x: lastWp(f.path).x, y: lastWp(f.path).y });
      pushWp(f.path, { t: rs + 1.3, x: f.homeX + 0.025, y: f.homeY });
    }
    const hitCount = wallBefore - wallAfter >= 2 || wallBefore >= 3 ? 3 : 2;
    const hitSlots = hitCount === 3 ? [0.75, 1.2, 1.65] : [0.85, 1.5];
    for (const s of hitSlots) ramHitTimes.push(round3(rs + s));
    for (const f of ramTokens) {
      for (const ht of ramHitTimes) {
        f.lunges.push({ timeSec: ht, dx: 0.022, dy: 0, windup: 0.32, recover: 0.22, style: 'ram' });
      }
    }
  }

  // Pairing for the clash.
  const attC = attackers.filter((f) => isCombatant(f.role)).sort((a, b) => a.homeY - b.homeY);
  const defC = defenders.filter((f) => isCombatant(f.role)).sort((a, b) => a.homeY - b.homeY);
  const pairOf = new Map<number, number>();
  const defEngage = new Map<number, { x: number; y: number }>();

  for (const f of defenders) {
    const combat = isCombatant(f.role) && contested;
    pushWp(f.path, { t: cs + 0.1, x: f.homeX, y: f.homeY });
    if (combat) {
      const arrive = cs + 0.5 + rand() * 0.4;
      const ex = wallStandsInClash
        ? Math.max(REPLAY_WALL_X + 0.03, f.homeX - 0.01)
        : Math.max(REPLAY_WALL_X - 0.06, f.homeX - 0.08);
      const ey = f.homeY + (rand() - 0.5) * 0.02;
      pushWp(f.path, { t: arrive, x: ex, y: ey });
      defEngage.set(f.index, { x: clampX(ex), y: clampLane(ey) });
      f.meleeFromSec = arrive;
      f.meleeToSec = ce;
    } else {
      defEngage.set(f.index, { x: f.homeX, y: f.homeY });
    }
  }
  if (defC.length > 0) {
    attC.forEach((a, i) => {
      const d = defC[Math.min(defC.length - 1, Math.floor((i * defC.length) / Math.max(1, attC.length)))];
      pairOf.set(a.index, d.index);
    });
    defC.forEach((d, j) => {
      if (attC.length === 0) return;
      const a = attC[Math.min(attC.length - 1, Math.floor((j * attC.length) / defC.length))];
      pairOf.set(d.index, a.index);
    });
  }

  // Attacker clash paths. Against a standing wall the host keeps its ranks and
  // presses the front column to the wall; units facing an open breach pour through.
  const shareCount = new Map<number, number>();
  const frontHomeX = attC.reduce((m, f) => Math.max(m, f.homeX), 0);
  const formationShift = REPLAY_WALL_X - 0.03 - frontHomeX;
  const breachOpen = wallStandsInClash && wallAfter < wallBefore;
  for (const f of attackers) {
    const from = lastWp(f.path);
    if (f.role === 'catapult') {
      pushWp(f.path, { t: cs + 0.1, x: from.x, y: from.y });
      continue;
    }
    if (f.role === 'ram') {
      pushWp(f.path, { t: cs + 0.1, x: from.x, y: from.y });
      if (!ramSpan) {
        const tx = wallBefore > 0 ? REPLAY_WALL_X - 0.05 : Math.min(0.6, f.homeX + 0.08);
        pushWp(f.path, { t: cs + 1.2, x: tx, y: f.homeY });
      }
      continue;
    }
    if (f.role === 'noble' || f.role === 'support') {
      const depart = cs + 0.3 + rand() * 0.3;
      pushWp(f.path, { t: depart, x: from.x, y: from.y });
      const tx = contested ? f.homeX + 0.12 : f.homeX + 0.2;
      pushWp(f.path, { t: depart + 1.2, x: tx, y: f.homeY });
      continue;
    }
    // Combatant.
    const cav = f.role === 'cavalry';
    const depart = cs + (cav ? rand() * 0.2 : 0.1 + rand() * 0.3);
    const travel = contested ? (cav ? 0.75 : 1.1) : 0.9;
    const arrive = Math.min(depart + travel, contested ? ce - 0.6 : ce - 0.05);
    pushWp(f.path, { t: depart, x: from.x, y: from.y });
    let ex: number;
    let ey: number;
    const pairIdx = pairOf.get(f.index);
    const pourThrough = breachOpen && Math.abs(f.homeY - GATE_Y) < 0.1;
    if (contested && pairIdx !== undefined && wallStandsInClash && !pourThrough) {
      ex = Math.min(REPLAY_WALL_X - 0.028, f.homeX + formationShift);
      ey = f.homeY + (rand() - 0.5) * 0.015;
    } else if (contested && pairIdx !== undefined) {
      const de = defEngage.get(pairIdx) ?? { x: REPLAY_WALL_X + 0.03, y: GATE_Y };
      const k = shareCount.get(pairIdx) ?? 0;
      shareCount.set(pairIdx, k + 1);
      const side = k % 2 === 0 ? 1 : -1;
      ex = de.x - 0.042 - rand() * 0.015 - Math.floor(k / 2) * 0.012;
      ey = de.y + side * Math.ceil(k / 2) * 0.034 + (rand() - 0.5) * 0.02;
      if (cav) ey += f.homeY < GATE_Y ? -0.02 : 0.02;
      if (wallStandsInClash) ey = GATE_Y + clamp(ey - GATE_Y, -0.06, 0.06);
    } else if (contested) {
      ex = REPLAY_WALL_X - 0.03 - rand() * 0.04;
      ey = GATE_Y + (f.homeY - GATE_Y) * 0.85;
    } else {
      ex = 0.7 + rand() * 0.12;
      ey = GATE_Y + (f.homeY - GATE_Y) * 0.7;
    }
    if (cav) {
      const cx = lerp(from.x, ex, 0.55);
      const cy = f.homeY < GATE_Y ? REPLAY_LANE_MIN : REPLAY_LANE_MAX;
      pushWp(f.path, { t: arrive, x: ex, y: ey, cx, cy, ease: 'inout' });
    } else {
      pushWp(f.path, { t: arrive, x: ex, y: ey });
    }
    if (contested) {
      f.meleeFromSec = lastWp(f.path).t;
      f.meleeToSec = ce;
    }
  }

  // ---- Casualty schedule --------------------------------------------------
  interface LossyToken {
    f: ReplayFighter;
    total: number;
    dies: boolean;
    key: number;
  }
  const lossy: LossyToken[] = [];
  const scheduleSide = (side: ReplaySide, target: ReplayUnitCounts, initial: ReplayUnitCounts) => {
    for (const u of UNIT_IDS) {
      const init = safeCount(initial[u]);
      if (init === 0) continue;
      let lost = init - safeCount(target[u]);
      if (lost <= 0) continue;
      const toks = fighters
        .filter((f) => f.side === side && f.unitId === u)
        .map((f) => ({ f, exposure: (side === 'attacker' ? f.homeX : 1 - f.homeX) + rand() * 0.08 }))
        .sort((a, b) => b.exposure - a.exposure);
      for (const { f } of toks) {
        if (lost <= 0) break;
        const take = Math.min(f.weight, lost);
        lost -= take;
        const back = f.role === 'catapult' || f.role === 'noble' || f.role === 'support' || f.role === 'ram';
        lossy.push({ f, total: take, dies: take >= f.weight, key: rand() * 0.75 + (back ? 0.3 : 0) });
      }
    }
  };
  scheduleSide('attacker', attackerClashTarget, attackerInitial);
  scheduleSide('defender', defenderClashTarget, defenderInitial);
  lossy.sort((a, b) => a.key - b.key);

  interface HitPlan {
    timeSec: number;
    target: ReplayFighter;
    amount: number;
    final: boolean;
    dies: boolean;
  }
  const hits: HitPlan[] = [];
  const winStart = cs + Math.min(1.0, (ce - cs) * 0.22);
  const winEnd = ce - 0.3;
  const minHit = cs + 0.25;
  lossy.forEach((lt, k) => {
    const n = lossy.length;
    const T = round3(lerp(winStart, Math.max(winStart, winEnd), (k + 0.25 + 0.5 * rand()) / n));
    const h = lt.total >= 3 ? 2 + Math.floor(rand() * 2) : lt.total;
    const base = Math.floor(lt.total / h);
    const rem = lt.total % h;
    const gap = 0.28 + rand() * 0.22;
    const times: number[] = [];
    for (let i = 0; i < h; i++) times.unshift(T - i * gap);
    if (times[0] < minHit) {
      for (let i = 0; i < h; i++) times[i] = lerp(minHit, T, h === 1 ? 1 : i / (h - 1));
    }
    for (let i = 0; i < h; i++) {
      const amount = base + (i >= h - rem ? 1 : 0);
      if (amount <= 0) continue;
      hits.push({
        timeSec: round3(times[i]),
        target: lt.f,
        amount,
        final: i === h - 1,
        dies: lt.dies && i === h - 1,
      });
    }
    if (lt.dies) lt.f.deathSec = T;
  });
  for (const f of fighters) {
    if (f.deathSec !== null) f.meleeToSec = Math.min(f.meleeToSec, f.deathSec);
  }

  const aliveAt = (f: ReplayFighter, t: number) => f.deathSec === null || f.deathSec > t + 0.02;

  // ---- Strikes --------------------------------------------------------------
  const strikes: ReplayStrike[] = [];
  const effects: ReplayEffect[] = [];
  const texts: ReplayTextEvent[] = [];
  const shakes: { timeSec: number; strength: number }[] = [];
  let effectSeed = 1;

  const makeStrike = (target: ReplayFighter, t: number, amount: number, opts: { final: boolean; dies: boolean }) => {
    const tp = basePos(target, t);
    const opp = target.side === 'attacker' ? defenders : attackers;
    const pref = opp.filter((o) => canStrike(o) && aliveAt(o, t));
    let striker: ReplayFighter | null = null;
    const paired = pref.find((o) => pairOf.get(o.index) === target.index && rand() < 0.75);
    if (paired) {
      striker = paired;
    } else if (pref.length > 0) {
      const ranked = pref
        .map((o) => {
          const op = basePos(o, t);
          return { o, d: pxDistance(op.x, op.y, tp.x, tp.y) };
        })
        .sort((a, b) => a.d - b.d)
        .slice(0, 3);
      striker = ranked[Math.floor(rand() * ranked.length)]?.o ?? null;
    }
    let kind: ReplayStrike['kind'] = 'volley';
    let fromX: number;
    let fromY: number;
    if (striker) {
      const sp = basePos(striker, t);
      fromX = sp.x;
      fromY = sp.y;
      kind = pxDistance(sp.x, sp.y, tp.x, tp.y) > 90 ? 'ranged' : 'melee';
    } else if (target.side === 'attacker') {
      fromX = REPLAY_WALL_X + 0.012;
      fromY = clampLane(tp.y + (rand() - 0.5) * 0.12);
    } else {
      fromX = 0.32;
      fromY = clampLane(tp.y + (rand() - 0.5) * 0.12);
    }
    const flight = kind === 'melee' ? 0 : kind === 'ranged' ? 0.32 : 0.45;
    const flank = !!striker && striker.role === 'cavalry' && amount > 0 && rand() < 0.5;
    const crit =
      amount > 0 && (amount >= Math.max(3, Math.ceil(target.weight * 0.5)) || (opts.dies && rand() < 0.22));
    const strike: ReplayStrike = {
      timeSec: t,
      strikerIndex: striker ? striker.index : -1,
      targetIndex: target.index,
      amount,
      kind,
      crit,
      flank: flank && !crit,
      fromX,
      fromY,
      toX: tp.x,
      toY: tp.y,
      flight,
    };
    strikes.push(strike);
    if (striker && kind === 'melee') {
      const dpx = (tp.x - fromX) * STAGE_W;
      const dpy = (tp.y - fromY) * STAGE_H;
      const dist = Math.sqrt(dpx * dpx + dpy * dpy);
      const mag = Math.min(18, dist * 0.55);
      const ux = dist > 0.001 ? dpx / dist : striker.side === 'attacker' ? 1 : -1;
      const uy = dist > 0.001 ? dpy / dist : 0;
      striker.lunges.push({
        timeSec: t,
        dx: (ux * mag) / STAGE_W,
        dy: (uy * mag) / STAGE_H,
        windup: 0.2,
        recover: 0.18,
        style: 'thrust',
      });
    }
    const contactX = kind === 'melee' ? lerp(tp.x, fromX, 0.3) : tp.x;
    const contactY = kind === 'melee' ? lerp(tp.y, fromY, 0.3) : tp.y;
    effects.push({
      timeSec: t,
      kind: amount > 0 ? 'strike' : 'parry',
      x: contactX,
      y: contactY,
      seed: effectSeed++,
      side: target.side,
      strength: amount > 0 ? 1 : 0.5,
    });
    if (amount > 0 && (amount >= 2 || crit || strike.flank || opts.dies)) {
      const label = crit ? `CRIT -${amount}` : strike.flank ? `FLANK -${amount}` : `-${amount}`;
      texts.push({
        timeSec: t,
        duration: 0.95,
        text: label,
        x: tp.x,
        y: tp.y - 0.045,
        tone: crit ? 'crit' : strike.flank ? 'flank' : 'hit',
        side: target.side,
        scale: crit ? 1.25 : 1,
      });
    } else if (amount === 0 && kind === 'melee' && rand() < 0.12) {
      texts.push({ timeSec: t, duration: 0.7, text: 'BLOCK', x: tp.x, y: tp.y - 0.045, tone: 'block', side: target.side, scale: 0.85 });
    }
    if (opts.dies) {
      effects.push({ timeSec: t, kind: 'death', x: tp.x, y: tp.y, seed: effectSeed++, side: target.side, strength: 1 });
    }
  };

  hits.sort((a, b) => a.timeSec - b.timeSec);
  for (const h of hits) {
    h.target.losses.push({ timeSec: h.timeSec, amount: h.amount });
    makeStrike(h.target, h.timeSec, h.amount, { final: h.final, dies: h.dies });
  }

  // Cosmetic parries keep the melee lively between paired survivors.
  if (contested && defC.length > 0) {
    let parryBudget = 44;
    const duelists = [...attC, ...defC].sort((a, b) => a.phase - b.phase);
    for (const f of duelists) {
      if (parryBudget <= 0) break;
      const pIdx = pairOf.get(f.index);
      if (pIdx === undefined) continue;
      const foe = fighters[pIdx];
      const n = 1 + Math.floor(rand() * 2);
      for (let i = 0; i < n && parryBudget > 0; i++) {
        const lo = Math.max(f.meleeFromSec, foe.meleeFromSec) + 0.15;
        const hi = Math.min(f.deathSec ?? ce, foe.deathSec ?? ce, ce) - 0.2;
        if (hi <= lo) continue;
        const t = round3(lerp(lo, hi, rand()));
        if (!aliveAt(f, t) || !aliveAt(foe, t)) continue;
        // f strikes foe (foe parries)
        const fp = basePos(f, t);
        const tp = basePos(foe, t);
        if (pxDistance(fp.x, fp.y, tp.x, tp.y) > 90) continue;
        parryBudget -= 1;
        const dpx = (tp.x - fp.x) * STAGE_W;
        const dpy = (tp.y - fp.y) * STAGE_H;
        const dist = Math.max(0.001, Math.sqrt(dpx * dpx + dpy * dpy));
        const mag = Math.min(16, dist * 0.5);
        f.lunges.push({ timeSec: t, dx: (dpx / dist) * mag / STAGE_W, dy: (dpy / dist) * mag / STAGE_H, windup: 0.2, recover: 0.18, style: 'thrust' });
        strikes.push({
          timeSec: t, strikerIndex: f.index, targetIndex: foe.index, amount: 0, kind: 'melee',
          crit: false, flank: false, fromX: fp.x, fromY: fp.y, toX: tp.x, toY: tp.y, flight: 0,
        });
        effects.push({ timeSec: t, kind: 'parry', x: lerp(tp.x, fp.x, 0.35), y: lerp(tp.y, fp.y, 0.35), seed: effectSeed++, side: foe.side, strength: 0.6 });
        if (rand() < 0.1) {
          texts.push({ timeSec: t, duration: 0.7, text: 'BLOCK', x: tp.x, y: tp.y - 0.045, tone: 'block', side: foe.side, scale: 0.85 });
        }
      }
    }
  }

  // Arrow volleys from the battlements while rams batter the gate.
  if (ramSpan && ramTokens.length > 0) {
    const rs = ramSpan.startSec;
    for (const s of [0.35, 0.95, 1.45]) {
      const t = round3(rs + s);
      const target = ramTokens[Math.floor(rand() * ramTokens.length)];
      const tp = basePos(target, t);
      strikes.push({
        timeSec: t, strikerIndex: -1, targetIndex: target.index, amount: 0, kind: 'volley',
        crit: false, flank: false,
        fromX: REPLAY_WALL_X + 0.015, fromY: clampLane(tp.y + (rand() - 0.5) * 0.16),
        toX: clampX(tp.x - 0.02 - rand() * 0.03), toY: clampLane(tp.y + (rand() - 0.5) * 0.06),
        flight: 0.45,
      });
    }
  }

  // ---- Wall steps ------------------------------------------------------------
  const wallSteps: ReplayStep[] = [];
  if (ramSpan && ramHitTimes.length > 0) {
    const drop = wallBefore - wallAfter;
    const n = ramHitTimes.length;
    let level = wallBefore;
    ramHitTimes.forEach((ht, i) => {
      const targetLevel = wallBefore - Math.round((drop * (i + 1)) / n);
      const stepDrop = level - targetLevel;
      level = targetLevel;
      wallSteps.push({ timeSec: ht, value: level });
      const last = i === n - 1;
      const text =
        last && drop > 0 ? 'WALL BREACH!' : stepDrop > 0 ? `WALL -${stepDrop}` : last ? 'WALL HOLDS' : 'THUD!';
      texts.push({
        timeSec: ht,
        duration: last ? 1.3 : 0.9,
        text,
        x: REPLAY_WALL_X - 0.02,
        y: 0.3 + (i % 2) * 0.07,
        tone: 'wall',
        side: 'defender',
        scale: last ? 1.35 : 1.05,
      });
      shakes.push({ timeSec: ht, strength: last && drop > 0 ? 0.95 : 0.65 });
      ramTokens.slice(0, 3).forEach((f) => {
        const p = basePos(f, ht);
        effects.push({ timeSec: ht, kind: 'ram', x: REPLAY_WALL_X - 0.01, y: p.y, seed: effectSeed++, side: 'defender', strength: last ? 1.2 : 0.9 });
      });
    });
  } else if (wallAfter !== wallBefore) {
    const t = round3(cs + 0.4);
    wallSteps.push({ timeSec: t, value: wallAfter });
    texts.push({ timeSec: t, duration: 1.1, text: 'WALL BREACH!', x: REPLAY_WALL_X, y: 0.34, tone: 'wall', side: 'defender', scale: 1.2 });
    shakes.push({ timeSec: t, strength: 0.7 });
  }

  // ---- Catapult bombardment ----------------------------------------------------
  const boulders: ReplayBoulder[] = [];
  let damagedBuilding: BattleReplayPlan['damagedBuilding'] = null;
  if (catSpan) {
    const ks = catSpan.startSec;
    const cats = attackers.filter((f) => f.role === 'catapult' && f.deathSec === null);
    const n = report.damagedBuilding ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const launch = round3(ks + 0.15 + i * 0.55);
      const impact = round3(launch + 0.8);
      const src = cats.length > 0 ? cats[i % cats.length] : null;
      const sp = src ? basePos(src, launch) : { x: 0.1, y: 0.36 };
      if (src) {
        src.lunges.push({ timeSec: launch, dx: -0.012, dy: 0, windup: 0, recover: 0.35, style: 'recoil' });
      }
      const toX = REPLAY_KEEP_X + (rand() - 0.5) * 0.07;
      const toY = REPLAY_KEEP_Y - 0.02 + (rand() - 0.5) * 0.1;
      const fromY = sp.y - 0.02;
      const arc = clamp(Math.min(fromY, toY) - 0.1, 0.06, 0.2) + rand() * 0.02;
      boulders.push({ launchSec: launch, impactSec: impact, fromX: sp.x, fromY, toX, toY, arc });
      effects.push({ timeSec: impact, kind: 'boulder', x: toX, y: toY, seed: effectSeed++, side: 'defender', strength: 1 });
      shakes.push({ timeSec: impact, strength: 1 });
      const last = i === n - 1;
      if (last && report.damagedBuilding) {
        const db = report.damagedBuilding;
        const name = BUILDINGS[db.buildingId]?.name ?? db.buildingId;
        damagedBuilding = { buildingId: db.buildingId, name, before: db.before, after: db.after, impactSec: impact };
        const shortName = sanitizeText(name.split(' ')[0]?.toUpperCase() ?? 'BUILDING');
        texts.push({ timeSec: impact, duration: 1.4, text: `${shortName} -${Math.max(0, db.before - db.after)}`, x: toX, y: toY - 0.08, tone: 'building', side: 'defender', scale: 1.3 });
        texts.push({ timeSec: round3(impact + 0.2), duration: 1.3, text: sanitizeText(`${name} Lv${db.before} -> Lv${db.after}`), x: REPLAY_KEEP_X - 0.04, y: toY + 0.12, tone: 'building', side: 'defender', scale: 0.95 });
      } else if (last) {
        texts.push({ timeSec: impact, duration: 1.2, text: 'NO DAMAGE', x: toX, y: toY - 0.08, tone: 'info', side: 'defender', scale: 1.1 });
      } else {
        texts.push({ timeSec: impact, duration: 0.8, text: 'IMPACT!', x: toX, y: toY - 0.07, tone: 'building', side: 'defender', scale: 1 });
      }
    }
  }

  // ---- Verdict ------------------------------------------------------------------
  const loyaltyChanged = loyaltyAfter !== loyaltyBefore;
  const loyaltyFloor = conquered ? 0 : loyaltyAfter;
  const nobleStrikeSec = loyaltyChanged ? round3(vs + 0.85) : null;
  const annexSec = conquered ? round3(vs + 1.3) : null;
  const loyaltyDrainStartSec = nobleStrikeSec ?? vs;
  const loyaltyDrainEndSec = nobleStrikeSec !== null ? round3(nobleStrikeSec + 0.4) : vs;

  const nobleToken = loyaltyChanged
    ? attackers.find((f) => f.role === 'noble' && f.deathSec === null && countAt(f, ce) >= 1) ?? null
    : null;

  for (const f of fighters) {
    const from = lastWp(f.path);
    pushWp(f.path, { t: vs + 0.02, x: from.x, y: from.y });
    if (f.side === 'attacker') {
      if (f === nobleToken) {
        pushWp(f.path, { t: vs + 0.75, x: REPLAY_KEEP_X - 0.06, y: REPLAY_KEEP_Y + 0.05 });
        continue;
      }
      if (report.outcome === 'attacker_win' && f.role !== 'catapult' && f.role !== 'ram') {
        const depart = vs + 0.05 + rand() * 0.3;
        pushWp(f.path, { t: depart, x: from.x, y: from.y });
        pushWp(f.path, { t: depart + 1.1, x: 0.7 + rand() * 0.1, y: GATE_Y + (f.homeY - GATE_Y) * 0.75 });
      } else if (report.outcome === 'defender_win') {
        const depart = vs + rand() * 0.3;
        pushWp(f.path, { t: depart, x: from.x, y: from.y });
        pushWp(f.path, { t: depart + 1.4, x: Math.max(0.03, Math.min(from.x, f.homeX) - 0.2), y: f.homeY, ease: 'inout' });
      }
    } else if (report.outcome === 'defender_win' && isCombatant(f.role)) {
      const depart = vs + 0.3 + rand() * 0.3;
      pushWp(f.path, { t: depart, x: from.x, y: from.y });
      pushWp(f.path, { t: depart + 1.0, x: f.homeX, y: f.homeY });
    }
  }

  if (nobleStrikeSec !== null) {
    if (nobleToken) {
      nobleToken.lunges.push({ timeSec: nobleStrikeSec, dx: 0.02, dy: -0.01, windup: 0.22, recover: 0.25, style: 'thrust' });
    }
    effects.push({ timeSec: nobleStrikeSec, kind: 'noble', x: REPLAY_KEEP_X - 0.03, y: REPLAY_KEEP_Y + 0.02, seed: effectSeed++, side: 'attacker', strength: 1 });
    shakes.push({ timeSec: nobleStrikeSec, strength: 0.45 });
    const drop = conquered ? Math.max(0, Math.round(loyaltyBefore)) : Math.round(loyaltyBefore - loyaltyAfter);
    texts.push({ timeSec: nobleStrikeSec, duration: 1.1, text: `LOYALTY -${drop}`, x: REPLAY_KEEP_X - 0.1, y: REPLAY_KEEP_Y - 0.08, tone: 'loyalty', side: 'defender', scale: 1.2 });
  }
  if (annexSec !== null) {
    effects.push({ timeSec: annexSec, kind: 'conquest', x: REPLAY_KEEP_X, y: REPLAY_KEEP_Y - 0.04, seed: effectSeed++, side: 'attacker', strength: 1.3 });
    shakes.push({ timeSec: annexSec, strength: 0.6 });
    texts.push({ timeSec: annexSec, duration: 1.1, text: 'ANNEXED!', x: REPLAY_KEEP_X - 0.08, y: REPLAY_KEEP_Y - 0.17, tone: 'conquest', side: 'attacker', scale: 1.5 });
    if (nobleToken) {
      nobleToken.losses.push({ timeSec: annexSec, amount: 1 });
    } else {
      const anyNoble = attackers.find((f) => f.unitId === 'nobleman' && countAt(f, durationSec) >= 1);
      if (anyNoble && safeCount(attackerClashTarget.nobleman) > safeCount(attackerRemaining.nobleman)) {
        anyNoble.losses.push({ timeSec: annexSec, amount: 1 });
      }
    }
  }

  const plunder = report.plunder ?? { wood: 0, clay: 0, iron: 0 };
  const pw = safeCount(plunder.wood);
  const pc = safeCount(plunder.clay);
  const pi = safeCount(plunder.iron);
  const plunderTotal = pw + pc + pi;
  const plunderStartSec = round3(vs + 0.5);
  const plunderEndSec = round3(vs + 1.9);
  const loot: ReplayLootPacket[] = [];
  if (plunderTotal > 0) {
    const kinds: ('wood' | 'clay' | 'iron')[] = [];
    if (pw > 0) kinds.push('wood');
    if (pc > 0) kinds.push('clay');
    if (pi > 0) kinds.push('iron');
    const n = Math.min(9, 4 + Math.floor(plunderTotal / 500));
    for (let i = 0; i < n; i++) {
      const launch = round3(lerp(plunderStartSec, plunderEndSec - 0.75, n === 1 ? 0 : i / (n - 1)));
      loot.push({
        launchSec: launch,
        landSec: round3(launch + 0.75),
        fromX: REPLAY_KEEP_X + (rand() - 0.5) * 0.05,
        fromY: REPLAY_KEEP_Y + (rand() - 0.5) * 0.06,
        toX: 0.22 + rand() * 0.12,
        toY: GATE_Y + (rand() - 0.5) * 0.2,
        resource: kinds[i % kinds.length],
      });
    }
    const parts: string[] = [];
    if (pw > 0) parts.push(`+${pw}W`);
    if (pc > 0) parts.push(`+${pc}C`);
    if (pi > 0) parts.push(`+${pi}I`);
    texts.push({ timeSec: round3(vs + 0.6), duration: 1.6, text: parts.join(' '), x: 0.5, y: 0.3, tone: 'loot', side: 'attacker', scale: 1.15 });
  }

  const banner = bannerFor(report);
  const bannerStartSec = round3(
    vs + (annexSec !== null ? 1.45 : nobleStrikeSec !== null ? 1.2 : plunderTotal > 0 ? 0.9 : 0.6)
  );
  const bannerSubtext = sanitizeText(
    friendly
      ? `${context.attackerName} arrive at ${report.targetVillageName}`
      : conquered
        ? `${context.attackerName} seize ${report.targetVillageName}`
        : report.outcome === 'attacker_win'
          ? `${context.attackerName} break ${context.defenderName}`
          : `${context.defenderName} repel ${context.attackerName}`
  );

  // ---- Final fighter bookkeeping --------------------------------------------
  for (const f of fighters) {
    f.losses.sort((a, b) => a.timeSec - b.timeSec);
    f.finalCount = countAt(f, durationSec);
    if (f.finalCount === 0 && f.deathSec === null && annexSec !== null) {
      f.consumedSec = annexSec;
    }
  }

  // ---- Cues ---------------------------------------------------------------------
  const cues: ReplayCue[] = [{ timeSec: 0.05, sound: 'march' }];
  for (const ht of ramHitTimes) cues.push({ timeSec: ht, sound: 'ram_hit' });
  if (contested) cues.push({ timeSec: round3(cs + 0.05), sound: 'battle' });
  const meleeTimes = strikes
    .filter((s) => s.kind === 'melee')
    .map((s) => s.timeSec)
    .sort((a, b) => a - b);
  let lastClash = -Infinity;
  let clashCount = 0;
  for (const t of meleeTimes) {
    if (clashCount >= 10) break;
    if (t - lastClash >= 0.42) {
      cues.push({ timeSec: t, sound: 'sword_clash' });
      lastClash = t;
      clashCount += 1;
    }
  }
  for (const b of boulders) cues.push({ timeSec: b.impactSec, sound: 'catapult_boom' });
  if (annexSec !== null) cues.push({ timeSec: annexSec, sound: 'conquest' });
  cues.sort((a, b) => a.timeSec - b.timeSec);

  strikes.sort((a, b) => a.timeSec - b.timeSec);
  effects.sort((a, b) => a.timeSec - b.timeSec);
  texts.sort((a, b) => a.timeSec - b.timeSec);
  for (const t of texts) t.text = sanitizeText(t.text);

  return {
    version: 1,
    report,
    context,
    terrain,
    seed,
    durationSec,
    phases,
    contested,
    fighters,
    strikes,
    boulders,
    loot,
    effects,
    texts,
    cues,
    shakes,
    wallX: REPLAY_WALL_X,
    keepX: REPLAY_KEEP_X,
    keepY: REPLAY_KEEP_Y,
    wallBefore,
    wallAfter,
    wallSteps,
    loyaltyBefore,
    loyaltyAfter,
    loyaltyFloor,
    loyaltyDrainStartSec,
    loyaltyDrainEndSec,
    annexSec,
    nobleStrikeSec,
    plunderTotal,
    plunderStartSec,
    plunderEndSec,
    damagedBuilding,
    bannerText: banner.text,
    bannerSubtext,
    bannerTone: banner.tone,
    bannerStartSec,
    attackerInitialTotal,
    defenderInitialTotal,
  };
}

// ---------------------------------------------------------------------------
// Frame evaluation
// ---------------------------------------------------------------------------

function phaseAt(plan: BattleReplayPlan, t: number): { span: ReplayPhaseSpan; index: number } {
  for (let i = 0; i < plan.phases.length; i++) {
    const p = plan.phases[i];
    if (t < p.endSec) return { span: p, index: i };
  }
  const last = plan.phases.length - 1;
  return { span: plan.phases[last], index: last };
}

function wallLevelAt(plan: BattleReplayPlan, t: number): number {
  let level = plan.wallBefore;
  for (const s of plan.wallSteps) {
    if (s.timeSec <= t) level = s.value;
  }
  return level;
}

function loyaltyAt(plan: BattleReplayPlan, t: number): number {
  if (plan.loyaltyBefore === plan.loyaltyAfter) return plan.loyaltyBefore;
  if (plan.annexSec !== null && t >= plan.annexSec) return plan.loyaltyAfter;
  if (t < plan.loyaltyDrainStartSec) return plan.loyaltyBefore;
  if (t >= plan.loyaltyDrainEndSec) return plan.loyaltyFloor;
  const span = plan.loyaltyDrainEndSec - plan.loyaltyDrainStartSec;
  const u = span > 0 ? (t - plan.loyaltyDrainStartSec) / span : 1;
  return Math.round(lerp(plan.loyaltyBefore, plan.loyaltyFloor, ease('out', u)));
}

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function pushBurst(
  out: ReplayParticleFrame[],
  e: ReplayEffect,
  t: number,
  kind: ReplayParticleKind,
  n: number,
  opts: { life: number; speed: number; size: number; gravity?: number; spreadUp?: boolean; salt: number; grow?: number }
): void {
  const age = t - e.timeSec;
  if (age < 0) return;
  const { px, py } = toPx(e.x, e.y);
  for (let i = 0; i < n; i++) {
    const r1 = hash01(e.seed, i, opts.salt);
    const r2 = hash01(e.seed, i, opts.salt + 1);
    const r3 = hash01(e.seed, i, opts.salt + 2);
    const life = opts.life * (0.6 + 0.4 * r3);
    if (age > life) continue;
    const angle = opts.spreadUp ? -Math.PI * (0.1 + 0.8 * r1) : r1 * Math.PI * 2;
    const sp = opts.speed * (0.35 + 0.65 * r2) * e.strength;
    const g = opts.gravity ?? 0;
    const x = px + Math.cos(angle) * sp * age;
    const y = py + Math.sin(angle) * sp * age + 0.5 * g * age * age;
    const u = age / life;
    out.push({
      kind,
      x: x / STAGE_W,
      y: y / STAGE_H,
      size: Math.max(0.5, opts.size * (0.6 + 0.6 * r3) * (1 + (opts.grow ?? 0) * u)),
      alpha: clamp(1 - u, 0, 1),
      angle,
      side: e.side,
    });
  }
}

function effectParticles(plan: BattleReplayPlan, t: number, out: ReplayParticleFrame[]): void {
  for (const e of plan.effects) {
    if (e.timeSec > t) break;
    const age = t - e.timeSec;
    if (age > 2.0) continue;
    switch (e.kind) {
      case 'strike':
        pushBurst(out, e, t, 'spark', 7, { life: 0.35, speed: 150, size: 2.2, gravity: 260, salt: 1 });
        if (age < 0.22) {
          out.push({ kind: 'slash', x: e.x, y: e.y, size: 14, alpha: 1 - age / 0.22, angle: hash01(e.seed, 9) * Math.PI, side: e.side });
        }
        break;
      case 'parry':
        pushBurst(out, e, t, 'spark', 4, { life: 0.25, speed: 120, size: 1.8, gravity: 200, salt: 3 });
        if (age < 0.16) {
          out.push({ kind: 'slash', x: e.x, y: e.y, size: 10, alpha: 0.8 * (1 - age / 0.16), angle: hash01(e.seed, 7) * Math.PI, side: e.side });
        }
        break;
      case 'death':
        pushBurst(out, e, t, 'dust', 5, { life: 0.7, speed: 28, size: 5, spreadUp: true, salt: 5, grow: 1.2 });
        break;
      case 'ram':
        if (age < 0.6) {
          out.push({ kind: 'shockwave', x: e.x, y: e.y, size: 8 + age * 90 * e.strength, alpha: 1 - age / 0.6, angle: 0, side: 'neutral' });
        }
        pushBurst(out, e, t, 'debris', 9, { life: 0.85, speed: 140, size: 3, gravity: 420, spreadUp: true, salt: 11 });
        pushBurst(out, e, t, 'dust', 4, { life: 1.2, speed: 22, size: 8, spreadUp: true, salt: 13, grow: 1.5 });
        break;
      case 'boulder':
        if (age < 0.7) {
          out.push({ kind: 'shockwave', x: e.x, y: e.y, size: 10 + age * 110, alpha: 1 - age / 0.7, angle: 0, side: 'neutral' });
        }
        pushBurst(out, e, t, 'fire', 12, { life: 0.9, speed: 90, size: 7, gravity: -30, salt: 17, grow: 0.6 });
        pushBurst(out, e, t, 'debris', 10, { life: 0.9, speed: 160, size: 3.2, gravity: 420, spreadUp: true, salt: 19 });
        pushBurst(out, e, t, 'smoke', 6, { life: 1.8, speed: 20, size: 10, gravity: -18, spreadUp: true, salt: 23, grow: 1.4 });
        break;
      case 'noble':
        for (let k = 0; k < 2; k++) {
          const a = age - k * 0.18;
          if (a >= 0 && a < 0.8) {
            out.push({ kind: 'shockwave', x: e.x, y: e.y, size: 6 + a * 85, alpha: 1 - a / 0.8, angle: 0, side: 'attacker' });
          }
        }
        pushBurst(out, e, t, 'gold', 12, { life: 1.2, speed: 60, size: 2.6, gravity: -40, salt: 29 });
        break;
      case 'conquest':
        if (age < 1.0) {
          out.push({ kind: 'shockwave', x: e.x, y: e.y, size: 10 + age * 120, alpha: 1 - age, angle: 0, side: 'attacker' });
        }
        pushBurst(out, e, t, 'gold', 18, { life: 1.6, speed: 80, size: 3, gravity: -30, salt: 31 });
        break;
    }
  }
}

function ambientParticles(plan: BattleReplayPlan, t: number, wallDamage: number, keepDamage: number, out: ReplayParticleFrame[]): void {
  // Smoke curling off a battered wall.
  if (wallDamage > 0.05) {
    const n = Math.round(3 + wallDamage * 4);
    for (let i = 0; i < n; i++) {
      const cycle = 1.8;
      const u = ((t / cycle + hash01(plan.seed, i, 41)) % 1 + 1) % 1;
      const baseY = REPLAY_LANE_MIN + 0.08 + hash01(plan.seed, i, 43) * 0.5;
      out.push({
        kind: 'smoke',
        x: plan.wallX + (hash01(plan.seed, i, 47) - 0.5) * 0.02 + u * 0.01,
        y: baseY - u * 0.12,
        size: 6 + u * 12,
        alpha: 0.45 * wallDamage * (1 - u),
        angle: 0,
        side: 'neutral',
      });
    }
  }
  // Fires and embers on a bombarded keep.
  if (keepDamage > 0.01) {
    const n = Math.round(2 + keepDamage * 6);
    for (let i = 0; i < n; i++) {
      const fx = plan.keepX + (hash01(plan.seed, i, 51) - 0.5) * 0.09;
      const fy = plan.keepY + (hash01(plan.seed, i, 53) - 0.3) * 0.1;
      const flick = 0.75 + 0.25 * Math.sin(t * 13 + i * 1.7);
      out.push({ kind: 'fire', x: fx, y: fy, size: 6 * flick * (0.6 + keepDamage), alpha: 0.85 * keepDamage, angle: 0, side: 'neutral' });
      const u = ((t / 1.4 + hash01(plan.seed, i, 57)) % 1 + 1) % 1;
      out.push({ kind: 'smoke', x: fx + u * 0.015, y: fy - u * 0.14, size: 7 + u * 14, alpha: 0.5 * keepDamage * (1 - u), angle: 0, side: 'neutral' });
      out.push({ kind: 'ember', x: fx + Math.sin(t * 3 + i) * 0.01, y: fy - u * 0.09, size: 1.6, alpha: keepDamage * (1 - u), angle: 0, side: 'neutral' });
    }
  }
}

function projectilesAt(plan: BattleReplayPlan, t: number, out: ReplayProjectileFrame[], particles: ReplayParticleFrame[]): void {
  for (const s of plan.strikes) {
    if (s.kind === 'melee' || s.flight <= 0) continue;
    const t0 = s.timeSec - s.flight;
    if (t < t0 || t > s.timeSec) continue;
    const victim = plan.fighters[s.targetIndex];
    const shooterSide: ReplaySide = victim && victim.side === 'attacker' ? 'defender' : 'attacker';
    const count = s.kind === 'volley' ? 3 : 1;
    for (let k = 0; k < count; k++) {
      const delay = k * 0.06;
      const u = clamp((t - t0 - delay) / Math.max(0.01, s.flight - delay), 0, 1);
      if (t - t0 < delay) continue;
      const oy = (k - 1) * 0.015;
      const arcH = s.kind === 'volley' ? 0.08 : 0.035;
      const x = lerp(s.fromX, s.toX, u);
      const y = lerp(s.fromY + oy, s.toY + oy, u) - Math.sin(Math.PI * u) * arcH;
      const up = Math.max(0, u - 0.08);
      const tx = lerp(s.fromX, s.toX, up);
      const ty = lerp(s.fromY + oy, s.toY + oy, up) - Math.sin(Math.PI * up) * arcH;
      const angle = Math.atan2((y - ty) * STAGE_H, (x - tx) * STAGE_W);
      out.push({
        kind: s.kind === 'ranged' && victim && (victim.side === 'defender') ? 'spear' : 'arrow',
        x, y, tailX: tx, tailY: ty, angle: finite(angle), progress: u, side: shooterSide,
      });
    }
  }
  for (const b of plan.boulders) {
    if (t < b.launchSec || t > b.impactSec) continue;
    const span = b.impactSec - b.launchSec;
    const u = span > 0 ? (t - b.launchSec) / span : 1;
    const pos = (uu: number) => ({
      x: lerp(b.fromX, b.toX, uu),
      y: lerp(b.fromY, b.toY, uu) - 4 * b.arc * uu * (1 - uu),
    });
    const p = pos(u);
    const q = pos(Math.max(0, u - 0.05));
    out.push({
      kind: 'boulder', x: p.x, y: p.y, tailX: q.x, tailY: q.y,
      angle: finite(Math.atan2((p.y - q.y) * STAGE_H, (p.x - q.x) * STAGE_W)), progress: u, side: 'attacker',
    });
    for (let k = 1; k <= 6; k++) {
      const uu = u - k * 0.035;
      if (uu < 0) break;
      const tp = pos(uu);
      particles.push({ kind: k <= 2 ? 'ember' : 'smoke', x: tp.x, y: tp.y, size: k <= 2 ? 3 : 3 + k * 1.4, alpha: 0.7 * (1 - k / 7), angle: 0, side: 'neutral' });
    }
  }
  for (const l of plan.loot) {
    if (t < l.launchSec || t > l.landSec) continue;
    const span = l.landSec - l.launchSec;
    const u = span > 0 ? (t - l.launchSec) / span : 1;
    const pos = (uu: number) => ({
      x: lerp(l.fromX, l.toX, ease('inout', uu)),
      y: lerp(l.fromY, l.toY, uu) - 0.16 * 4 * uu * (1 - uu),
    });
    const p = pos(u);
    const q = pos(Math.max(0, u - 0.06));
    out.push({
      kind: 'loot', x: p.x, y: p.y, tailX: q.x, tailY: q.y,
      angle: finite(Math.atan2((p.y - q.y) * STAGE_H, (p.x - q.x) * STAGE_W)), progress: u, side: 'attacker', resource: l.resource,
    });
    particles.push({ kind: 'gold', x: q.x, y: q.y, size: 2.4, alpha: 0.6 * (1 - u * 0.5), angle: 0, side: 'attacker' });
  }
}

export function evaluateBattleReplayAt(plan: BattleReplayPlan, timeSec: number): BattleReplayFrame {
  const t = clamp(Number.isFinite(timeSec) ? timeSec : 0, 0, plan.durationSec);
  const { span, index } = phaseAt(plan, t);
  const phaseLen = span.endSec - span.startSec;
  const phaseProgress = phaseLen > 0 ? clamp((t - span.startSec) / phaseLen, 0, 1) : 1;

  const attackerCounts: ReplayUnitCounts = {};
  const defenderCounts: ReplayUnitCounts = {};
  const fighters: ReplayFighterFrame[] = [];
  let nobleGlow = 0;

  for (const f of plan.fighters) {
    const count = countAt(f, t);
    if (count > 0) {
      const bucket = f.side === 'attacker' ? attackerCounts : defenderCounts;
      bucket[f.unitId] = (bucket[f.unitId] ?? 0) + count;
    }
    const dead = f.deathSec !== null && t >= f.deathSec;
    const consumed = f.consumedSec !== null && t >= f.consumedSec;
    const alive = !dead && !consumed && count > 0;
    const base = basePos(f, t);
    const lunge = alive ? lungeAt(f, t) : { dx: 0, dy: 0, amount: 0 };
    const p0 = pathAt(f.path, Math.max(0, t - 0.04));
    const p1 = pathAt(f.path, t + 0.04);
    const vx = alive ? (p1.x - p0.x) / 0.08 : 0;
    const vy = alive ? (p1.y - p0.y) / 0.08 : 0;
    const speed = Math.sqrt(vx * vx + vy * vy);
    let facing: 1 | -1 = f.side === 'attacker' ? 1 : -1;
    if (Math.abs(lunge.dx) > 1e-5) facing = lunge.dx > 0 ? 1 : -1;
    else if (f.side === 'attacker' && vx < -0.02) facing = -1;
    else if (f.side === 'defender' && vx > 0.02) facing = 1;

    let hitFlash = 0;
    let displayed = count;
    for (const l of f.losses) {
      if (l.timeSec > t) break;
      const age = t - l.timeSec;
      if (age < 0.18) hitFlash = Math.max(hitFlash, 1 - age / 0.18);
      if (age < 0.3) displayed = count + l.amount * (1 - age / 0.3);
    }
    for (const s of plan.strikes) {
      if (s.timeSec > t) break;
      if (s.targetIndex !== f.index || s.amount > 0 || s.kind !== 'melee') continue;
      const age = t - s.timeSec;
      if (age < 0.12) hitFlash = Math.max(hitFlash, 0.45 * (1 - age / 0.12));
    }
    const bobAmp = f.role === 'cavalry' ? 2.2 : f.role === 'ram' || f.role === 'catapult' ? 0.8 : 1.5;
    const bobFreq = f.role === 'cavalry' ? 16 : 11;
    const moving = clamp(speed / 0.12, 0, 1);
    const idle = Math.sin(t * 2.2 + f.phase * 6.283) * 0.5;
    const bob = alive ? Math.sin(t * bobFreq + f.phase * 6.283) * bobAmp * moving + idle : 0;

    if (f.role === 'noble' && plan.nobleStrikeSec !== null && alive) {
      const d = t - (plan.nobleStrikeSec - 0.8);
      if (d > 0) nobleGlow = Math.max(nobleGlow, clamp(d / 0.8, 0, 1));
    }

    let opacity = 1;
    let deathAgeSec = 0;
    if (dead && f.deathSec !== null) {
      deathAgeSec = t - f.deathSec;
      opacity = 1;
    } else if (consumed && f.consumedSec !== null) {
      deathAgeSec = t - f.consumedSec;
      opacity = clamp(1 - deathAgeSec / 0.4, 0, 1);
    }

    fighters.push({
      id: f.id,
      index: f.index,
      side: f.side,
      unitId: f.unitId,
      role: f.role,
      x: finite(clampX(base.x + lunge.dx), f.homeX),
      y: finite(clampLane(base.y + lunge.dy), f.homeY),
      facing,
      alive,
      consumed,
      opacity: finite(opacity, 1),
      count,
      weight: f.weight,
      hpRatio: alive ? clamp(finite(displayed / Math.max(1, f.weight), 0), 0, 1) : 0,
      lunge: finite(lunge.amount),
      hitFlash: finite(hitFlash),
      bob: finite(bob),
      speed: finite(speed),
      deathAgeSec: finite(deathAgeSec),
    });
  }

  const attackerTotal = sumCounts(attackerCounts);
  const defenderTotal = sumCounts(defenderCounts);

  const wallLevel = wallLevelAt(plan, t);
  let wallHitFlash = 0;
  let prevLevel = plan.wallBefore;
  let displayedWall = plan.wallBefore;
  for (const s of plan.wallSteps) {
    if (s.timeSec > t) break;
    const age = t - s.timeSec;
    if (age < 0.3) wallHitFlash = Math.max(wallHitFlash, 1 - age / 0.3);
    displayedWall = age < 0.3 ? lerp(prevLevel, s.value, ease('out', age / 0.3)) : s.value;
    prevLevel = s.value;
  }
  const wallHpRatio = plan.wallBefore > 0 ? clamp(displayedWall / plan.wallBefore, 0, 1) : 0;
  const wallDamage = plan.wallBefore > 0 ? 1 - wallHpRatio : 0;

  let keepDamage = 0;
  let damagedBuildingLevel: number | null = plan.damagedBuilding ? plan.damagedBuilding.before : null;
  if (plan.boulders.length > 0) {
    let impacts = 0;
    for (const b of plan.boulders) if (b.impactSec <= t) impacts += 1;
    const maxDamage = plan.damagedBuilding ? 1 : 0.35;
    keepDamage = (impacts / plan.boulders.length) * maxDamage;
    if (plan.damagedBuilding && t >= plan.damagedBuilding.impactSec) {
      damagedBuildingLevel = plan.damagedBuilding.after;
    }
  }

  const loyalty = loyaltyAt(plan, t);

  let plunderProgress = 0;
  if (plan.plunderTotal > 0) {
    const span2 = plan.plunderEndSec - plan.plunderStartSec;
    plunderProgress = span2 > 0 ? clamp((t - plan.plunderStartSec) / span2, 0, 1) : t >= plan.plunderEndSec ? 1 : 0;
  }

  let shake = 0;
  for (const s of plan.shakes) {
    if (s.timeSec > t) continue;
    const age = t - s.timeSec;
    if (age > 0.7) continue;
    shake += s.strength * Math.exp(-age * 7);
  }
  shake = clamp(shake, 0, 1);
  const shakeX = shake * 6 * Math.sin(t * 83 + (plan.seed % 97));
  const shakeY = shake * 4 * Math.cos(t * 71 + (plan.seed % 89));

  const particles: ReplayParticleFrame[] = [];
  const projectiles: ReplayProjectileFrame[] = [];
  effectParticles(plan, t, particles);
  ambientParticles(plan, t, wallDamage, keepDamage, particles);
  projectilesAt(plan, t, projectiles, particles);

  const texts: ReplayTextFrame[] = [];
  for (const e of plan.texts) {
    if (e.timeSec > t) break;
    const age = t - e.timeSec;
    if (age > e.duration) continue;
    const u = age / e.duration;
    const pop = u < 0.12 ? 0.7 + (u / 0.12) * 0.45 : 1.15 - Math.min(0.15, (u - 0.12) * 0.5);
    texts.push({
      text: e.text,
      x: e.x,
      y: e.y - u * 0.05,
      alpha: clamp(u < 0.75 ? 1 : 1 - (u - 0.75) / 0.25, 0, 1),
      scale: e.scale * pop,
      tone: e.tone,
      side: e.side,
    });
  }

  const showBanner = t >= plan.bannerStartSec;
  const bannerAlpha = showBanner ? clamp((t - plan.bannerStartSec) / 0.35, 0, 1) : 0;
  const keepOwner: ReplaySide = plan.annexSec !== null && t >= plan.annexSec ? 'attacker' : 'defender';

  const balanceDen = attackerTotal + defenderTotal + wallLevel * 2;
  const forceBalance = balanceDen > 0 ? clamp(attackerTotal / balanceDen, 0, 1) : 0.5;

  return {
    timeSec: t,
    progress: plan.durationSec > 0 ? t / plan.durationSec : 1,
    phase: span.id,
    phaseLabel: span.label,
    phaseIndex: index,
    phaseProgress,
    fighters,
    projectiles,
    particles: particles.map((p) => ({
      ...p,
      x: finite(p.x),
      y: finite(p.y),
      size: finite(p.size, 1),
      alpha: clamp(finite(p.alpha), 0, 1),
      angle: finite(p.angle),
    })),
    texts,
    shake,
    shakeX: finite(shakeX),
    shakeY: finite(shakeY),
    wallLevel,
    wallHpRatio: finite(wallHpRatio),
    wallHitFlash,
    loyalty,
    loyaltyRatio: clamp(finite(loyalty / 100), 0, 1),
    plunderProgress,
    attackerCounts,
    defenderCounts,
    attackerTotal,
    defenderTotal,
    attackerInitialTotal: plan.attackerInitialTotal,
    defenderInitialTotal: plan.defenderInitialTotal,
    forceBalance: finite(forceBalance, 0.5),
    bannerText: showBanner ? plan.bannerText : null,
    bannerSubtext: showBanner ? plan.bannerSubtext : null,
    bannerTone: showBanner ? plan.bannerTone : null,
    bannerAlpha,
    keepOwner,
    keepDamage,
    damagedBuildingLevel,
    nobleGlow,
  };
}

/** Cues with timeSec in (prevSec, nextSec]; empty when not moving forward. */
export function getReplayCuesBetween(plan: BattleReplayPlan, prevSec: number, nextSec: number): ReplayCue[] {
  if (!(nextSec > prevSec)) return [];
  return plan.cues.filter((c) => c.timeSec > prevSec && c.timeSec <= nextSec);
}

/** A dramatic, internally consistent five-phase siege & annexation report for demos. */
export function createSampleSiegeReport(): { report: BattleReport; context: BattleReplayContext } {
  const report: BattleReport = {
    id: 'sample-siege-ironcrag',
    kind: 'battle',
    tick: 42,
    read: true,
    title: 'Siege of Ironcrag',
    summary:
      'Crownlands rams breached the walls of Ironcrag, catapults shattered the barracks, and a nobleman annexed the village from House Vane.',
    attackerFactionId: 'faction_player',
    defenderFactionId: 'faction_vane',
    targetX: 14,
    targetY: 9,
    targetVillageId: 'sample-ironcrag',
    targetVillageName: 'Ironcrag',
    mission: 'conquer',
    outcome: 'attacker_win',
    attackerInitial: {
      spearman: 40,
      swordsman: 30,
      axeman: 60,
      scout: 5,
      light_cavalry: 25,
      heavy_cavalry: 12,
      ram: 8,
      catapult: 6,
      nobleman: 1,
    },
    attackerLost: {
      spearman: 14,
      swordsman: 10,
      axeman: 21,
      scout: 2,
      light_cavalry: 8,
      heavy_cavalry: 3,
      ram: 3,
      catapult: 2,
    },
    attackerRemaining: {
      spearman: 26,
      swordsman: 20,
      axeman: 39,
      scout: 3,
      light_cavalry: 17,
      heavy_cavalry: 9,
      ram: 5,
      catapult: 4,
    },
    defenderInitial: {
      spearman: 45,
      swordsman: 30,
      axeman: 10,
      scout: 3,
      light_cavalry: 6,
      heavy_cavalry: 4,
    },
    defenderLost: {
      spearman: 45,
      swordsman: 30,
      axeman: 10,
      scout: 3,
      light_cavalry: 6,
      heavy_cavalry: 4,
    },
    defenderRemaining: {},
    wallBefore: 5,
    wallAfter: 2,
    damagedBuilding: { buildingId: 'barracks', before: 4, after: 2 },
    plunder: { wood: 0, clay: 0, iron: 0 },
    loyaltyBefore: 28,
    loyaltyAfter: 25,
    conquered: true,
  };
  const context: BattleReplayContext = {
    terrain: 'iron_ridge',
    attackerName: 'Crownlands',
    defenderName: 'House Vane',
    attackerColor: '#d49a35',
    defenderColor: '#dc4a4a',
    villageHqLevel: 7,
  };
  return { report, context };
}
