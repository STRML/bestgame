import { describe, expect, it } from 'vitest';
import { resolveBattle } from '../../src/engine/combat';
import { UNIT_IDS } from '../../src/engine/constants';
import {
  createBattleReplayPlan,
  createSampleSiegeReport,
  evaluateBattleReplayAt,
  getReplayCuesBetween,
  type BattleReplayContext,
  type BattleReplayPlan,
  type ReplayUnitCounts,
} from '../../src/engine/battleReplay';
import { getTileAt } from '../../src/engine/simulation';
import {
  REPLAY_LOGICAL_HEIGHT,
  REPLAY_LOGICAL_WIDTH,
  renderBattleReplayFrame,
} from '../../src/canvas/battleReplayRenderer';
import type { BattleReport, BuildingId, MissionType, UnitId } from '../../src/engine/types';
import { createInitialGameState } from '../../src/engine/worldGen';

const CONTEXT: BattleReplayContext = {
  terrain: 'plains',
  attackerName: 'Crownlands',
  defenderName: 'Barbarian Clans',
  attackerColor: '#d49a35',
  defenderColor: '#8b6b4a',
  villageHqLevel: 4,
};

function norm(units: ReplayUnitCounts): ReplayUnitCounts {
  const out: ReplayUnitCounts = {};
  for (const u of UNIT_IDS) {
    const c = units[u] ?? 0;
    if (c > 0) out[u] = c;
  }
  return out;
}

function total(units: ReplayUnitCounts): number {
  return UNIT_IDS.reduce((acc, u) => acc + (units[u] ?? 0), 0);
}

interface Scenario {
  name: string;
  attackers: Partial<Record<UnitId, number>>;
  garrison: Partial<Record<UnitId, number>>;
  wall: number;
  mission: MissionType;
  loyalty?: number;
  catapultTarget?: BuildingId;
  techs?: ('siege_engineering' | 'iron_forging')[];
}

const SCENARIOS: Scenario[] = [
  { name: 'axe rush vs spears', attackers: { axeman: 40 }, garrison: { spearman: 12 }, wall: 1, mission: 'attack' },
  { name: 'rams breach big wall', attackers: { axeman: 30, ram: 18 }, garrison: { spearman: 10, swordsman: 5 }, wall: 6, mission: 'siege', techs: ['siege_engineering'] },
  { name: 'cavalry raid', attackers: { light_cavalry: 25, heavy_cavalry: 6 }, garrison: { spearman: 4, swordsman: 3 }, wall: 0, mission: 'raid' },
  { name: 'failed assault', attackers: { spearman: 5, axeman: 3 }, garrison: { spearman: 30, swordsman: 20 }, wall: 4, mission: 'attack' },
  { name: 'empty garrison no wall', attackers: { axeman: 8, light_cavalry: 4 }, garrison: {}, wall: 0, mission: 'raid' },
  { name: 'empty garrison with wall', attackers: { axeman: 20 }, garrison: {}, wall: 3, mission: 'attack' },
  { name: 'noble conquest', attackers: { axeman: 120, light_cavalry: 30, nobleman: 1 }, garrison: { spearman: 6 }, wall: 1, mission: 'conquer', loyalty: 18 },
  { name: 'noble loyalty drop no annex', attackers: { axeman: 120, nobleman: 2 }, garrison: { spearman: 5 }, wall: 0, mission: 'conquer', loyalty: 100 },
  { name: 'catapults hit barracks', attackers: { axeman: 90, catapult: 14 }, garrison: { spearman: 8, swordsman: 4 }, wall: 1, mission: 'attack', catapultTarget: 'barracks' },
  { name: 'full siege army', attackers: { spearman: 40, swordsman: 30, axeman: 70, light_cavalry: 25, heavy_cavalry: 12, ram: 10, catapult: 8, nobleman: 1, scout: 5 }, garrison: { spearman: 40, swordsman: 25, axeman: 10, heavy_cavalry: 4 }, wall: 5, mission: 'conquer', loyalty: 22, techs: ['siege_engineering', 'iron_forging'] },
  { name: 'massive defender win', attackers: { axeman: 60, ram: 6, catapult: 4 }, garrison: { spearman: 140, swordsman: 90 }, wall: 8, mission: 'attack' },
  { name: 'single scout', attackers: { scout: 1 }, garrison: { spearman: 1 }, wall: 0, mission: 'attack' },
  { name: 'one vs one infantry', attackers: { swordsman: 1 }, garrison: { swordsman: 1 }, wall: 0, mission: 'attack' },
  { name: 'heavy cav vs mixed', attackers: { heavy_cavalry: 30 }, garrison: { spearman: 25, axeman: 10, light_cavalry: 5 }, wall: 2, mission: 'attack' },
  { name: 'settler escort', attackers: { settler: 1, spearman: 10 }, garrison: { spearman: 2 }, wall: 0, mission: 'attack' },
  { name: 'rams but zero wall', attackers: { axeman: 25, ram: 4 }, garrison: { spearman: 6 }, wall: 0, mission: 'siege' },
  { name: 'huge armies', attackers: { spearman: 300, swordsman: 200, axeman: 500, light_cavalry: 150, heavy_cavalry: 80, ram: 30, catapult: 25, nobleman: 3 }, garrison: { spearman: 400, swordsman: 250, axeman: 50, light_cavalry: 30, heavy_cavalry: 40 }, wall: 10, mission: 'conquer', loyalty: 30 },
];

function buildReport(s: Scenario, idx: number): BattleReport {
  const state = createInitialGameState(`replay-${idx}`);
  const barb = Object.values(state.villages).find((v) => v.ownerId === 'faction_barbarian')!;
  const tile = getTileAt(state, barb.x, barb.y)!;
  tile.terrain = 'plains';
  barb.buildings.wall = s.wall;
  barb.buildings.barracks = 4;
  barb.policy = 'balanced';
  barb.resources = { wood: 900, clay: 700, iron: 500 };
  barb.loyalty = s.loyalty ?? 100;
  const garrison = { ...barb.garrison };
  for (const u of UNIT_IDS) garrison[u] = s.garrison[u] ?? 0;
  barb.garrison = garrison;
  const attacker = { ...state.factions.faction_player, completedTechs: [...(s.techs ?? [])] };
  const res = resolveBattle(
    s.attackers,
    barb,
    tile,
    attacker,
    state.factions.faction_barbarian,
    s.mission,
    s.catapultTarget,
    state.rngState,
    0
  );
  return {
    id: `rep-${idx}`,
    kind: 'battle',
    tick: 100 + idx,
    read: false,
    title: s.name,
    summary: s.name,
    attackerFactionId: 'faction_player',
    defenderFactionId: 'faction_barbarian',
    targetX: barb.x,
    targetY: barb.y,
    targetVillageId: barb.id,
    targetVillageName: barb.name,
    mission: s.mission,
    outcome: res.outcome,
    attackerInitial: res.attackerInitial,
    attackerLost: res.attackerLost,
    attackerRemaining: res.attackerRemaining,
    defenderInitial: res.defenderInitial,
    defenderLost: res.defenderLost,
    defenderRemaining: res.defenderRemaining,
    wallBefore: res.wallBefore,
    wallAfter: res.wallAfter,
    damagedBuilding: res.damagedBuilding,
    plunder: res.plunder,
    loyaltyBefore: res.loyaltyBefore,
    loyaltyAfter: res.loyaltyAfter,
    conquered: res.conquered,
  };
}

const REPORTS = SCENARIOS.map((s, i) => ({ name: s.name, report: buildReport(s, i) }));

function friendlyReport(): BattleReport {
  return {
    ...REPORTS[0].report,
    id: 'friendly-1',
    outcome: 'friendly_return',
    mission: 'reinforce',
    attackerInitial: { spearman: 12, swordsman: 4 },
    attackerLost: {},
    attackerRemaining: { spearman: 12, swordsman: 4 },
    defenderInitial: {},
    defenderLost: {},
    defenderRemaining: {},
    wallBefore: 3,
    wallAfter: 3,
    damagedBuilding: null,
    plunder: { wood: 0, clay: 0, iron: 0 },
    loyaltyBefore: 100,
    loyaltyAfter: 100,
    conquered: false,
  };
}

function assertFinite(value: unknown, path = 'frame'): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`non-finite number at ${path}: ${value}`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertFinite(v, `${path}[${i}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) assertFinite(v, `${path}.${k}`);
  }
}

function sampleTimes(plan: BattleReplayPlan, steps = 60): number[] {
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) out.push((plan.durationSec * i) / steps);
  return out;
}

const ALL_CASES: { name: string; report: BattleReport; context: BattleReplayContext }[] = [
  ...REPORTS.map((r) => ({ ...r, context: CONTEXT })),
  { name: 'sample siege', ...createSampleSiegeReport() },
  { name: 'friendly return', report: friendlyReport(), context: CONTEXT },
];

describe('battleReplay: scenario coverage', () => {
  it('builds 15+ real resolveBattle reports with varied outcomes', () => {
    expect(REPORTS.length).toBeGreaterThanOrEqual(15);
    const outcomes = new Set(REPORTS.map((r) => r.report.outcome));
    expect(outcomes.has('attacker_win')).toBe(true);
    expect(outcomes.has('defender_win')).toBe(true);
    expect(REPORTS.some((r) => r.report.conquered)).toBe(true);
    expect(REPORTS.some((r) => !r.report.conquered && r.report.loyaltyAfter < r.report.loyaltyBefore)).toBe(true);
    expect(REPORTS.some((r) => r.report.wallAfter < r.report.wallBefore)).toBe(true);
    expect(REPORTS.some((r) => r.report.damagedBuilding !== null)).toBe(true);
    expect(REPORTS.some((r) => r.report.plunder.wood + r.report.plunder.clay + r.report.plunder.iron > 0)).toBe(true);
    expect(REPORTS.some((r) => total(r.report.defenderInitial) === 0)).toBe(true);
  });
});

describe('battleReplay: conservation invariants', () => {
  for (const c of ALL_CASES) {
    it(`${c.name}: exact counts, wall and loyalty at t=0 and t=end`, () => {
      const plan = createBattleReplayPlan(c.report, c.context);
      const start = evaluateBattleReplayAt(plan, 0);
      expect(start.attackerCounts).toEqual(norm(c.report.attackerInitial));
      expect(start.defenderCounts).toEqual(norm(c.report.defenderInitial));
      expect(start.attackerTotal).toBe(total(c.report.attackerInitial));
      expect(start.defenderTotal).toBe(total(c.report.defenderInitial));
      expect(start.attackerInitialTotal).toBe(total(c.report.attackerInitial));
      expect(start.defenderInitialTotal).toBe(total(c.report.defenderInitial));
      expect(start.wallLevel).toBe(c.report.wallBefore);
      expect(start.loyalty).toBe(c.report.loyaltyBefore);
      expect(start.phase).toBe('approach');
      expect(start.bannerText).toBeNull();

      const end = evaluateBattleReplayAt(plan, plan.durationSec);
      expect(end.attackerCounts).toEqual(norm(c.report.attackerRemaining));
      expect(end.defenderCounts).toEqual(norm(c.report.defenderRemaining));
      expect(end.attackerTotal).toBe(total(c.report.attackerRemaining));
      expect(end.defenderTotal).toBe(total(c.report.defenderRemaining));
      expect(end.wallLevel).toBe(c.report.wallAfter);
      expect(end.loyalty).toBe(c.report.loyaltyAfter);
      expect(end.phase).toBe('verdict');
      expect(end.bannerText).not.toBeNull();
      expect(end.bannerAlpha).toBe(1);

      // Overshooting the clamp returns the final frame.
      expect(evaluateBattleReplayAt(plan, plan.durationSec + 50).attackerCounts).toEqual(end.attackerCounts);
      expect(evaluateBattleReplayAt(plan, -5).attackerCounts).toEqual(start.attackerCounts);
    });

    it(`${c.name}: field casualties settle exactly by the end of the clash`, () => {
      const plan = createBattleReplayPlan(c.report, c.context);
      const clash = plan.phases.find((p) => p.id === 'clash')!;
      const frame = evaluateBattleReplayAt(plan, clash.endSec);
      const expectedAtt = { ...norm(c.report.attackerRemaining) };
      if (c.report.conquered) expectedAtt.nobleman = (expectedAtt.nobleman ?? 0) + 1;
      expect(frame.attackerCounts).toEqual(norm(expectedAtt));
      expect(frame.defenderCounts).toEqual(norm(c.report.defenderRemaining));
    });

    it(`${c.name}: counts never increase and never go negative over time`, () => {
      const plan = createBattleReplayPlan(c.report, c.context);
      let prevA = Infinity;
      let prevD = Infinity;
      for (const t of sampleTimes(plan, 120)) {
        const f = evaluateBattleReplayAt(plan, t);
        expect(f.attackerTotal).toBeLessThanOrEqual(prevA);
        expect(f.defenderTotal).toBeLessThanOrEqual(prevD);
        expect(f.attackerTotal).toBeGreaterThanOrEqual(0);
        prevA = f.attackerTotal;
        prevD = f.defenderTotal;
        for (const fi of f.fighters) {
          expect(fi.count).toBeGreaterThanOrEqual(0);
          expect(fi.count).toBeLessThanOrEqual(fi.weight);
          expect(fi.hpRatio).toBeGreaterThanOrEqual(0);
          expect(fi.hpRatio).toBeLessThanOrEqual(1);
        }
      }
    });
  }
});

describe('battleReplay: structure', () => {
  it('decomposes armies into at most 24 tokens per side whose weights sum to the troop counts', () => {
    for (const c of ALL_CASES) {
      const plan = createBattleReplayPlan(c.report, c.context);
      for (const side of ['attacker', 'defender'] as const) {
        const tokens = plan.fighters.filter((f) => f.side === side);
        expect(tokens.length).toBeLessThanOrEqual(24);
        const init = norm(side === 'attacker' ? c.report.attackerInitial : c.report.defenderInitial);
        for (const u of UNIT_IDS) {
          const sum = tokens.filter((f) => f.unitId === u).reduce((a, f) => a + f.weight, 0);
          expect(sum).toBe(init[u] ?? 0);
        }
        if (total(init) <= 24) expect(tokens.every((t) => t.weight === 1)).toBe(true);
        for (const t of tokens) {
          expect(t.homeY).toBeGreaterThanOrEqual(0.24);
          expect(t.homeY).toBeLessThanOrEqual(0.84);
        }
      }
    }
  });

  it('builds contiguous phase timelines with sensible durations', () => {
    for (const c of ALL_CASES) {
      const plan = createBattleReplayPlan(c.report, c.context);
      expect(plan.phases[0].startSec).toBe(0);
      expect(plan.phases[plan.phases.length - 1].endSec).toBe(plan.durationSec);
      for (let i = 1; i < plan.phases.length; i++) {
        expect(plan.phases[i].startSec).toBe(plan.phases[i - 1].endSec);
      }
      expect(plan.durationSec).toBeGreaterThan(4);
      expect(plan.durationSec).toBeLessThanOrEqual(13.5);
      const ids = plan.phases.map((p) => p.id);
      expect(ids[0]).toBe('approach');
      expect(ids.includes('clash')).toBe(true);
      expect(ids[ids.length - 1]).toBe('verdict');
      const hasRam = (c.report.attackerInitial.ram ?? 0) > 0 && c.report.wallBefore > 0 && c.report.outcome !== 'friendly_return';
      expect(ids.includes('ram_siege')).toBe(hasRam);
      const hasCat = c.report.outcome === 'attacker_win' && (c.report.attackerRemaining.catapult ?? 0) > 0;
      expect(ids.includes('catapult')).toBe(hasCat);
    }
  });

  it('runs the full five-phase sample siege with annexation', () => {
    const { report, context } = createSampleSiegeReport();
    const plan = createBattleReplayPlan(report, context);
    expect(plan.phases.map((p) => p.id)).toEqual(['approach', 'ram_siege', 'clash', 'catapult', 'verdict']);
    expect(plan.phases.map((p) => p.label)).toEqual(['Vanguard Advance', 'Wall Siege', 'Field Clash', 'Bombardment', 'Verdict']);
    expect(plan.durationSec).toBeGreaterThanOrEqual(11);
    const ram = plan.phases[1];
    expect(evaluateBattleReplayAt(plan, ram.startSec).wallLevel).toBe(5);
    expect(evaluateBattleReplayAt(plan, ram.endSec).wallLevel).toBe(2);
    const cat = plan.phases[3];
    expect(evaluateBattleReplayAt(plan, cat.startSec).damagedBuildingLevel).toBe(4);
    expect(evaluateBattleReplayAt(plan, cat.endSec).damagedBuildingLevel).toBe(2);
    const end = evaluateBattleReplayAt(plan, plan.durationSec);
    expect(end.bannerText).toBe('VILLAGE ANNEXED');
    expect(end.bannerTone).toBe('annexed');
    expect(end.keepOwner).toBe('attacker');
    expect(evaluateBattleReplayAt(plan, 0).keepOwner).toBe('defender');
    expect(plan.texts.some((t) => t.text === 'WALL BREACH!')).toBe(true);
    expect(plan.texts.some((t) => t.text === 'Barracks Lv4 -> Lv2')).toBe(true);
    expect(plan.texts.some((t) => t.text === 'ANNEXED!')).toBe(true);
    // Loyalty drains to zero then the annexed village settles at 25.
    const loyalties = sampleTimes(plan, 400).map((t) => evaluateBattleReplayAt(plan, t).loyalty);
    expect(Math.min(...loyalties)).toBe(0);
    // Mid-battle frames carry real VFX.
    const clash = plan.phases[2];
    let sawProjectile = false;
    let sawParticles = false;
    let sawText = false;
    for (let t = clash.startSec; t <= cat.endSec; t += 0.05) {
      const f = evaluateBattleReplayAt(plan, t);
      if (f.projectiles.length > 0) sawProjectile = true;
      if (f.particles.length > 0) sawParticles = true;
      if (f.texts.length > 0) sawText = true;
    }
    expect(sawProjectile && sawParticles && sawText).toBe(true);
  });

  it('friendly return stays peaceful', () => {
    const plan = createBattleReplayPlan(friendlyReport(), CONTEXT);
    expect(plan.phases.map((p) => p.id)).toEqual(['approach', 'clash', 'verdict']);
    expect(plan.contested).toBe(false);
    expect(plan.strikes.length).toBe(0);
    const end = evaluateBattleReplayAt(plan, plan.durationSec);
    expect(end.bannerText).toBe('FRIENDLY RETURN');
    expect(end.bannerTone).toBe('neutral');
    expect(plan.cues.map((c) => c.sound)).toEqual(['march']);
  });

  it('labels outcomes with the right banner', () => {
    for (const c of ALL_CASES) {
      const plan = createBattleReplayPlan(c.report, c.context);
      const expected =
        c.report.outcome === 'friendly_return'
          ? 'FRIENDLY RETURN'
          : c.report.conquered
            ? 'VILLAGE ANNEXED'
            : c.report.outcome === 'attacker_win'
              ? 'ATTACKER VICTORY'
              : 'DEFENSE HELD';
      expect(plan.bannerText).toBe(expected);
    }
  });
});

describe('battleReplay: determinism and scrubbing', () => {
  it('produces identical plans and frames for the same report', () => {
    for (const c of ALL_CASES.slice(0, 8)) {
      const a = createBattleReplayPlan(c.report, c.context);
      const b = createBattleReplayPlan(c.report, c.context);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      for (const t of sampleTimes(a, 20)) {
        expect(JSON.stringify(evaluateBattleReplayAt(a, t))).toBe(JSON.stringify(evaluateBattleReplayAt(b, t)));
      }
    }
  });

  it('changes choreography when the report id changes', () => {
    const { report, context } = createSampleSiegeReport();
    const a = createBattleReplayPlan(report, context);
    const b = createBattleReplayPlan({ ...report, id: 'another-siege' }, context);
    expect(a.seed).not.toBe(b.seed);
    expect(JSON.stringify(a.fighters.map((f) => f.homeX))).not.toBe(JSON.stringify(b.fighters.map((f) => f.homeX)));
  });

  it('scrubbing forward, backward and randomly yields identical frames', () => {
    const { report, context } = createSampleSiegeReport();
    const plan = createBattleReplayPlan(report, context);
    const times = sampleTimes(plan, 90);
    const forward = times.map((t) => JSON.stringify(evaluateBattleReplayAt(plan, t)));
    const backward = [...times].reverse().map((t) => JSON.stringify(evaluateBattleReplayAt(plan, t))).reverse();
    expect(backward).toEqual(forward);
    const shuffled = times.map((t, i) => ({ t, i })).sort((a, b) => ((a.i * 7919) % 97) - ((b.i * 7919) % 97));
    for (const { t, i } of shuffled) {
      expect(JSON.stringify(evaluateBattleReplayAt(plan, t))).toBe(forward[i]);
    }
  });
});

describe('battleReplay: cues', () => {
  it('fires each cue exactly once across chunked forward playback', () => {
    for (const c of ALL_CASES) {
      const plan = createBattleReplayPlan(c.report, c.context);
      const fired: string[] = [];
      let prev = -0.001;
      for (let t = 0; t <= plan.durationSec + 0.05; t += 1 / 60) {
        const next = Math.min(t, plan.durationSec);
        for (const cue of getReplayCuesBetween(plan, prev, next)) fired.push(`${cue.timeSec}:${cue.sound}`);
        prev = next;
      }
      for (const cue of getReplayCuesBetween(plan, prev, plan.durationSec + 1)) fired.push(`${cue.timeSec}:${cue.sound}`);
      expect(fired).toEqual(plan.cues.map((cue) => `${cue.timeSec}:${cue.sound}`));
      for (const cue of plan.cues) {
        expect(cue.timeSec).toBeGreaterThan(0);
        expect(cue.timeSec).toBeLessThanOrEqual(plan.durationSec);
      }
    }
  });

  it('returns nothing when scrubbing backward or standing still', () => {
    const { report, context } = createSampleSiegeReport();
    const plan = createBattleReplayPlan(report, context);
    expect(getReplayCuesBetween(plan, 5, 2)).toEqual([]);
    expect(getReplayCuesBetween(plan, 3, 3)).toEqual([]);
  });

  it('sample siege includes every battle sound', () => {
    const { report, context } = createSampleSiegeReport();
    const plan = createBattleReplayPlan(report, context);
    const sounds = new Set(plan.cues.map((c) => c.sound));
    for (const s of ['march', 'ram_hit', 'battle', 'sword_clash', 'catapult_boom', 'conquest'] as const) {
      expect(sounds.has(s)).toBe(true);
    }
    expect(plan.cues.filter((c) => c.sound === 'ram_hit').length).toBeGreaterThanOrEqual(2);
    const ram = plan.phases.find((p) => p.id === 'ram_siege')!;
    const ramCues = getReplayCuesBetween(plan, ram.startSec, ram.endSec);
    expect(ramCues.every((c) => c.sound === 'ram_hit')).toBe(true);
  });
});

describe('battleReplay: numeric and text hygiene', () => {
  it('never emits NaN, Infinity, em-dashes or en-dashes', () => {
    for (const c of ALL_CASES) {
      const plan = createBattleReplayPlan(c.report, c.context);
      assertFinite(plan.fighters, 'plan.fighters');
      assertFinite(plan.strikes, 'plan.strikes');
      const planText = JSON.stringify({ phases: plan.phases, texts: plan.texts, banner: plan.bannerText, sub: plan.bannerSubtext });
      expect(planText).not.toMatch(/[\u2013\u2014]/);
      for (const t of sampleTimes(plan, 80)) {
        const f = evaluateBattleReplayAt(plan, t);
        assertFinite(f);
        expect(JSON.stringify(f)).not.toMatch(/[\u2013\u2014]/);
        for (const fi of f.fighters) {
          expect(fi.x).toBeGreaterThanOrEqual(0);
          expect(fi.x).toBeLessThanOrEqual(1);
          expect(fi.y).toBeGreaterThanOrEqual(0.24);
          expect(fi.y).toBeLessThanOrEqual(0.84);
        }
      }
    }
  });

  it('survives garbage time inputs', () => {
    const { report, context } = createSampleSiegeReport();
    const plan = createBattleReplayPlan(report, context);
    for (const t of [NaN, Infinity, -Infinity, -1e9, 1e9]) {
      const f = evaluateBattleReplayAt(plan, t);
      assertFinite(f);
    }
  });
});

function mockContext(): { ctx: CanvasRenderingContext2D; calls: Map<string, number>; texts: string[] } {
  const calls = new Map<string, number>();
  const texts: string[] = [];
  const gradient = { addColorStop: (offset: number, color: string) => {
    if (!Number.isFinite(offset) || offset < 0 || offset > 1) throw new Error(`bad color stop ${offset}`);
    if (/NaN|Infinity/.test(color)) throw new Error(`bad color ${color}`);
  } };
  const state: Record<string, unknown> = {};
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_t, prop: string) {
      if (prop in state) return state[prop];
      return (...args: unknown[]) => {
        calls.set(prop, (calls.get(prop) ?? 0) + 1);
        for (const a of args) {
          if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${prop} got non-finite arg`);
        }
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return gradient;
        if (prop === 'createPattern') return null;
        if (prop === 'measureText') return { width: String(args[0]).length * 6 };
        if (prop === 'fillText' || prop === 'strokeText') texts.push(String(args[0]));
        return undefined;
      };
    },
    set(_t, prop: string, value: unknown) {
      if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`${prop} set to non-finite`);
      if (typeof value === 'string' && /NaN|Infinity|undefined/.test(value)) throw new Error(`${prop} set to ${value}`);
      state[prop] = value;
      return true;
    },
  };
  return { ctx: new Proxy({}, handler) as unknown as CanvasRenderingContext2D, calls, texts };
}

describe('battleReplayRenderer', () => {
  it('exports the 16:9 logical stage size', () => {
    expect(REPLAY_LOGICAL_WIDTH).toBe(800);
    expect(REPLAY_LOGICAL_HEIGHT).toBe(450);
  });

  it('renders every scenario frame with procedural fallbacks and no bad values', () => {
    for (const c of ALL_CASES) {
      const plan = createBattleReplayPlan(c.report, c.context);
      for (const t of sampleTimes(plan, 24)) {
        const { ctx, calls, texts } = mockContext();
        const frame = evaluateBattleReplayAt(plan, t);
        renderBattleReplayFrame(ctx, plan, frame, 640, 360, { stillMode: t > plan.durationSec / 2 });
        expect(calls.get('arc') ?? 0).toBeGreaterThan(0);
        expect((calls.get('save') ?? 0)).toBe(calls.get('restore') ?? 0);
        for (const s of texts) expect(s).not.toMatch(/[\u2013\u2014]|NaN|undefined/);
      }
    }
  });

  it('draws the verdict banner text at the end of the sample siege', () => {
    const { report, context } = createSampleSiegeReport();
    const plan = createBattleReplayPlan(report, context);
    const { ctx, texts } = mockContext();
    renderBattleReplayFrame(ctx, plan, evaluateBattleReplayAt(plan, plan.durationSec), 800, 450);
    expect(texts).toContain('VILLAGE ANNEXED');
    expect(texts).toContain('Crownlands');
    expect(texts).toContain('House Vane');
  });
});
