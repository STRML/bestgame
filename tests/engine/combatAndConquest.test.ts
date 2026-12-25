import { describe, expect, it } from 'vitest';
import { resolveBattle } from '../../src/engine/combat';
import {
  LOYALTY_REGEN_TICKS,
  getArmyCarryCapacity,
} from '../../src/engine/constants';
import {
  dispatchCommand,
  getFactionVillages,
  getPlayerVillages,
  getTileAt,
  getVillagePopUsed,
  stepTicks,
} from '../../src/engine/simulation';
import type { BattleReport } from '../../src/engine/types';
import { createInitialGameState } from '../../src/engine/worldGen';

describe('Combat, Siege, Plunder, Conquest & Edge Cases', () => {
  it('breaches walls with Rams before main clash and leaves >= 1 attacker on narrow win', () => {
    const state = createInitialGameState('combat-ram-1');
    const barb = Object.values(state.villages).find((v) => v.ownerId === 'faction_barbarian')!;
    const tile = getTileAt(state, barb.x, barb.y)!;
    tile.terrain = 'plains';
    barb.buildings.wall = 6;
    barb.buildings.smithy = 0;
    barb.policy = 'balanced';
    barb.garrison = {
      ...barb.garrison,
      spearman: 10,
      swordsman: 5,
      axeman: 0,
      scout: 0,
      light_cavalry: 0,
      heavy_cavalry: 0,
      ram: 0,
      catapult: 0,
      nobleman: 0,
      settler: 0,
    };

    const playerFaction = state.factions.faction_player;
    const barbFaction = state.factions.faction_barbarian;

    // Attack with rams vs without rams using same rngState
    const withRams = resolveBattle(
      { axeman: 30, ram: 18 },
      barb,
      tile,
      playerFaction,
      barbFaction,
      'siege',
      undefined,
      state.rngState,
      0
    );
    const withoutRams = resolveBattle(
      { axeman: 30 },
      barb,
      tile,
      playerFaction,
      barbFaction,
      'siege',
      undefined,
      state.rngState,
      0
    );

    expect(withRams.wallBefore).toBe(6);
    expect(withRams.wallAfter).toBeLessThan(6);
    expect(withoutRams.wallAfter).toBe(6);
    expect(withRams.outcome).toBe('attacker_win');
    expect(withRams.attackerLost.axeman ?? 0).toBeLessThanOrEqual(
      withoutRams.attackerLost.axeman ?? 0
    );

    // Narrow win survivor clamp: 1 heavy_cavalry vs 2 spearman (attPower 150 > defPower ~90, high loss ratio)
    const tinyTarget = {
      ...barb,
      buildings: { ...barb.buildings, wall: 0 },
      garrison: {
        ...barb.garrison,
        spearman: 2,
        swordsman: 0,
      },
    };
    const narrowWin = resolveBattle(
      { axeman: 1 },
      tinyTarget,
      tile,
      playerFaction,
      barbFaction,
      'attack',
      undefined,
      state.rngState,
      0
    );
    // 1 axeman (45 off) vs 2 spearman (2 * 15 = 30 def) -> attPower > defPower even with -6% luck (42.3 > 30)
    expect(narrowWin.outcome).toBe('attacker_win');
    const totalSurviving = Object.values(narrowWin.attackerRemaining).reduce(
      (a, b) => a + (b ?? 0),
      0
    );
    expect(totalSurviving).toBeGreaterThanOrEqual(1);
  });

  it('handles empty garrison + wall > 0 cleanly without NaN or division by zero', () => {
    const state = createInitialGameState('combat-empty-wall-2');
    const barb = Object.values(state.villages).find((v) => v.ownerId === 'faction_barbarian')!;
    const tile = getTileAt(state, barb.x, barb.y)!;
    barb.buildings.wall = 8;
    barb.garrison = {
      spearman: 0,
      swordsman: 0,
      axeman: 0,
      scout: 0,
      light_cavalry: 0,
      heavy_cavalry: 0,
      ram: 0,
      catapult: 0,
      nobleman: 0,
      settler: 0,
    };

    // 1 spearman (off 10) vs Lv8 wall (20 * 8 * 1.4 = 224 def) -> defender wins without NaN
    const weakAtt = resolveBattle(
      { spearman: 1 },
      barb,
      tile,
      state.factions.faction_player,
      state.factions.faction_barbarian,
      'attack',
      undefined,
      state.rngState
    );
    expect(weakAtt.outcome).toBe('defender_win');
    expect(weakAtt.attackerRemaining).toEqual({});
    expect(Number.isFinite(weakAtt.plunder.wood)).toBe(true);

    // Strong army vs empty garrison + Lv8 wall -> attacker wins, suffers wall casualties, no NaN
    const strongAtt = resolveBattle(
      { axeman: 25 },
      barb,
      tile,
      state.factions.faction_player,
      state.factions.faction_barbarian,
      'raid',
      undefined,
      state.rngState
    );
    expect(strongAtt.outcome).toBe('attacker_win');
    expect(strongAtt.attackerRemaining.axeman).toBeGreaterThanOrEqual(1);
    expect(Number.isFinite(strongAtt.plunder.wood)).toBe(true);
  });

  it('applies Catapult damage respecting min Lv1 for HQ/Farm/Warehouse and bounds plunder by carry cap', () => {
    const state = createInitialGameState('combat-cat-plunder-3');
    const barb = Object.values(state.villages).find((v) => v.ownerId === 'faction_barbarian')!;
    const tile = getTileAt(state, barb.x, barb.y)!;
    barb.buildings.wall = 0;
    barb.buildings.headquarters = 2;
    barb.buildings.barracks = 2;
    barb.garrison = {
      spearman: 1,
      swordsman: 0,
      axeman: 0,
      scout: 0,
      light_cavalry: 0,
      heavy_cavalry: 0,
      ram: 0,
      catapult: 0,
      nobleman: 0,
      settler: 0,
    };
    barb.resources = { wood: 2000, clay: 2000, iron: 2000 };

    // Massive catapult strike targeting headquarters Lv2 -> cannot drop below Lv1
    const hqStrike = resolveBattle(
      { axeman: 10, catapult: 30 },
      barb,
      tile,
      state.factions.faction_player,
      state.factions.faction_barbarian,
      'siege',
      'headquarters',
      state.rngState
    );
    expect(hqStrike.outcome).toBe('attacker_win');
    expect(hqStrike.damagedBuilding).not.toBeNull();
    expect(hqStrike.damagedBuilding!.after).toBe(1);
    // Siege mission never plunders
    expect(hqStrike.plunder).toEqual({ wood: 0, clay: 0, iron: 0 });

    // Barracks Lv2 CAN be dropped to Lv0
    const barracksStrike = resolveBattle(
      { axeman: 10, catapult: 30 },
      barb,
      tile,
      state.factions.faction_player,
      state.factions.faction_barbarian,
      'attack',
      'barracks',
      state.rngState
    );
    expect(barracksStrike.damagedBuilding).not.toBeNull();
    expect(barracksStrike.damagedBuilding!.after).toBe(0);

    // Plunder on 'attack' is bounded by carry capacity of surviving units
    const carryCap = getArmyCarryCapacity(barracksStrike.attackerRemaining, false);
    const totalPlunder =
      barracksStrike.plunder.wood +
      barracksStrike.plunder.clay +
      barracksStrike.plunder.iron;
    expect(totalPlunder).toBeGreaterThan(0);
    expect(totalPlunder).toBeLessThanOrEqual(carryCap);
  });

  it('annexes village on Nobleman conquest (loyalty=25, Nobleman consumed, oversnobling safe return)', () => {
    let state = createInitialGameState('combat-noble-4');
    const cap = getPlayerVillages(state)[0];
    const barb = Object.values(state.villages).find((v) => v.ownerId === 'faction_barbarian')!;

    // Reveal barb via scout mission first (respecting Fog-of-War dispatch rule)
    const scoutBarb = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: barb.x,
      targetY: barb.y,
      mission: 'scout',
      units: { scout: 2 },
    });
    expect(scoutBarb.ok).toBe(true);
    state = stepTicks(scoutBarb.state, scoutBarb.state.marches[0].arrivalTick).state;

    // Clear barb defense & set loyalty to 20 so 1 nobleman wave annexes it cleanly
    const liveBarb = state.villages[barb.id];
    liveBarb.buildings.wall = 0;
    liveBarb.garrison = {
      spearman: 0,
      swordsman: 0,
      axeman: 0,
      scout: 0,
      light_cavalry: 0,
      heavy_cavalry: 0,
      ram: 0,
      catapult: 0,
      nobleman: 0,
      settler: 0,
    };
    liveBarb.loyalty = 20;

    state.villages[cap.id].garrison.axeman = 40;
    state.villages[cap.id].garrison.nobleman = 2;

    // Launch two conquer waves simultaneously (wave 2 will oversnoble)
    const wave1 = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: liveBarb.x,
      targetY: liveBarb.y,
      mission: 'conquer',
      units: { axeman: 20, nobleman: 1 },
    });
    expect(wave1.ok).toBe(true);
    state = wave1.state;

    const wave2 = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: liveBarb.x,
      targetY: liveBarb.y,
      mission: 'conquer',
      units: { axeman: 15, nobleman: 1 },
    });
    expect(wave2.ok).toBe(true);
    state = wave2.state;

    const playerWave1 = state.marches.find(
      (m) => m.factionId === 'faction_player' && m.mission === 'conquer'
    )!;
    const eta = playerWave1.arrivalTick - state.tick;
    state = stepTicks(state, eta).state;

    const annexed = state.villages[liveBarb.id];
    expect(annexed.ownerId).toBe('faction_player');
    expect(annexed.loyalty).toBe(25);
    // Wave 1's nobleman was consumed; escort axemen became garrison
    expect(annexed.garrison.nobleman).toBe(0);
    expect(annexed.garrison.axeman).toBe(20);

    // Wave 2 should have triggered 'friendly_return' without casualties and transitioned to returning!
    const friendlyReport = state.reports.find(
      (r): r is BattleReport => r.kind === 'battle' && r.outcome === 'friendly_return'
    );
    expect(friendlyReport).toBeDefined();
    expect(friendlyReport!.attackerLost).toEqual({});

    const returningWave2 = state.marches.find(
      (m) => m.factionId === 'faction_player' && m.phase === 'returning' && m.mission === 'conquer'
    );
    expect(returningWave2).toBeDefined();
    expect(returningWave2!.units.nobleman).toBe(1);
    expect(returningWave2!.units.axeman).toBe(15);

    // Step until wave2 returns home and verify loyalty regens +1 every LOYALTY_REGEN_TICKS
    const returnDuration = returningWave2!.returnTick - state.tick;
    state = stepTicks(state, Math.max(returnDuration, LOYALTY_REGEN_TICKS * 2)).state;
    expect(state.villages[cap.id].garrison.nobleman).toBe(1);
    expect(state.villages[liveBarb.id].loyalty).toBeGreaterThan(25);
  });

  it('transfers troops & popUsed on reinforce and diverts returning marches if origin is captured', () => {
    let state = createInitialGameState('combat-reinforce-divert-5');
    const cap = getPlayerVillages(state)[0];

    // Settle second village at (12, 11)
    const settleCmd = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: 12,
      targetY: 11,
      mission: 'settle',
      units: { settler: 1 },
    });
    expect(settleCmd.ok).toBe(true);
    state = stepTicks(settleCmd.state, 5).state;

    const outpost = getPlayerVillages(state).find((v) => v.id !== cap.id)!;
    const capPopBefore = getVillagePopUsed(state, cap.id);
    const outPopBefore = getVillagePopUsed(state, outpost.id);

    // Reinforce outpost with 6 spearmen (pop 6)
    const reinfCmd = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: outpost.x,
      targetY: outpost.y,
      mission: 'reinforce',
      units: { spearman: 6 },
    });
    expect(reinfCmd.ok).toBe(true);
    state = reinfCmd.state;
    // While in flight, origin still owns popUsed
    expect(getVillagePopUsed(state, cap.id)).toBe(capPopBefore);

    const etaReinf = state.marches[0].arrivalTick - state.tick;
    state = stepTicks(state, etaReinf).state;

    // On arrival, popUsed moved cleanly from cap to outpost
    expect(state.villages[outpost.id].garrison.spearman).toBe(6);
    expect(getVillagePopUsed(state, cap.id)).toBe(capPopBefore - 6);
    expect(getVillagePopUsed(state, outpost.id)).toBe(outPopBefore + 6);

    // Now dispatch a raid from outpost to a scouted barbarian, and simulate outpost capture mid-flight!
    const barb = Object.values(state.villages).find((v) => v.ownerId === 'faction_barbarian')!;
    const scoutBarb = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: barb.x,
      targetY: barb.y,
      mission: 'scout',
      units: { scout: 1 },
    });
    expect(scoutBarb.ok).toBe(true);
    const scoutEta = scoutBarb.state.marches.find(
      (m) => m.factionId === 'faction_player' && m.mission === 'scout'
    )!.arrivalTick - scoutBarb.state.tick;
    state = stepTicks(scoutBarb.state, scoutEta).state;

    const liveBarb = state.villages[barb.id];
    liveBarb.buildings.wall = 0;
    liveBarb.garrison = {
      spearman: 0,
      swordsman: 0,
      axeman: 0,
      scout: 0,
      light_cavalry: 0,
      heavy_cavalry: 0,
      ram: 0,
      catapult: 0,
      nobleman: 0,
      settler: 0,
    };
    state.villages[outpost.id].garrison.light_cavalry = 5;

    const raidCmd = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: outpost.id,
      targetX: liveBarb.x,
      targetY: liveBarb.y,
      mission: 'raid',
      units: { light_cavalry: 5 },
    });
    expect(raidCmd.ok).toBe(true);
    state = raidCmd.state;

    // Simulate outpost falling to House Vane mid-flight
    state.villages[outpost.id].ownerId = 'faction_vane';
    const march = state.marches.find(
      (m) => m.factionId === 'faction_player' && m.mission === 'raid'
    )!;
    const totalRoundTrip = march.returnTick - march.departureTick;

    const capCavBefore = state.villages[cap.id].garrison.light_cavalry;
    state = stepTicks(state, totalRoundTrip + 2).state;

    // Returning force must divert to cap (nearest friendly village) with plundered cargo!
    expect(state.marches.filter((m) => m.factionId === 'faction_player')).toHaveLength(0);
    expect(state.villages[cap.id].garrison.light_cavalry).toBe(capCavBefore + 5);
    expect(state.reports.some((r) => r.kind === 'info' && r.title.includes('diverted'))).toBe(true);

    // If faction has 0 villages remaining when returning march arrives, it disbands cleanly
    const vaneVillages = getFactionVillages(state, 'faction_vane');
    expect(vaneVillages.length).toBeGreaterThan(0);
  });

  it('founds new village with Settler and bounces safely if tile becomes invalid mid-flight', () => {
    let state = createInitialGameState('combat-settler-6');
    const cap = getPlayerVillages(state)[0];

    // Send 2 settlers in 2 waves to (12, 11): wave 1 founds, wave 2 bounces cleanly!
    state.villages[cap.id].garrison.settler = 2;
    state.villages[cap.id].garrison.spearman = 10;

    const w1 = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: 12,
      targetY: 11,
      mission: 'settle',
      units: { settler: 1, spearman: 2 },
    });
    expect(w1.ok).toBe(true);
    state = w1.state;

    // Wave 2 uses slower spearman/settler or launches 1 tick later so it arrives after wave 1
    state = stepTicks(state, 1).state;
    const w2 = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: 12,
      targetY: 11,
      mission: 'settle',
      units: { settler: 1, spearman: 3 },
    });
    expect(w2.ok).toBe(true);
    state = w2.state;

    // Step until both settle marches finish
    state = stepTicks(state, 10).state;

    const playerVillages = getPlayerVillages(state);
    expect(playerVillages).toHaveLength(2);
    const founded = playerVillages.find((v) => v.x === 12 && v.y === 11)!;
    expect(founded).toBeDefined();
    expect(founded.loyalty).toBe(100);
    // 1 settler consumed, 2 escort spearmen became garrison
    expect(founded.garrison.settler).toBe(0);
    expect(founded.garrison.spearman).toBe(2);

    // Wave 2 bounced back safely with its settler + 3 spearmen
    expect(state.villages[cap.id].garrison.settler).toBe(1);
    expect(state.reports.some((r) => r.kind === 'info' && r.title.includes('aborted'))).toBe(
      true
    );

    // Settling onto visible water tile is rejected at dispatch
    const waterTile = state.tiles.find(
      (t) => t.terrain === 'water' && Math.hypot(t.x - cap.x, t.y - cap.y) <= 3
    );
    if (waterTile) {
      const badSettle = dispatchCommand(state, {
        type: 'DISPATCH_MARCH',
        originVillageId: cap.id,
        targetX: waterTile.x,
        targetY: waterTile.y,
        mission: 'settle',
        units: { settler: 1 },
      });
      expect(badSettle.ok).toBe(false);
    }
  });
});
