import { describe, expect, it } from 'vitest';
import { MAP_SIZE, getVisionRadius } from '../../src/engine/constants';
import {
  dispatchCommand,
  getPlayerVillages,
  getTileAt,
  recomputeVisibility,
  stepTicks,
} from '../../src/engine/simulation';
import type { EspionageReport, RuinReport } from '../../src/engine/types';
import { createInitialGameState } from '../../src/engine/worldGen';

describe('eXplore: Fog of War, Watchtower/Cartography, Scouts & Ruin Expeditions', () => {
  it('transitions Fog of War unexplored -> explored -> visible -> explored and preserves exploredMemory', () => {
    let state = createInitialGameState('explore-fow-1');
    const cap = getPlayerVillages(state)[0];

    // Pick a distant barbarian village or tile outside initial capital vision radius (3)
    const distantTarget = Object.values(state.villages).find(
      (v) => v.ownerId === 'faction_barbarian' && Math.hypot(v.x - cap.x, v.y - cap.y) >= 8
    )!;
    const idx = distantTarget.y * MAP_SIZE + distantTarget.x;

    expect(state.visibility[idx]).toBe('unexplored');
    expect(state.exploredMemory[`${distantTarget.x},${distantTarget.y}`]).toBeUndefined();

    // Dispatch scouts to distantTarget; as scouts approach, tile becomes 'visible'
    const scoutRes = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: distantTarget.x,
      targetY: distantTarget.y,
      mission: 'scout',
      units: { scout: 3 },
    });
    expect(scoutRes.ok).toBe(true);
    state = scoutRes.state;

    // Step until scouts are within vision radius of target (or arrived)
    const march = state.marches[0];
    const arrivalTicks = march.arrivalTick - march.departureTick;
    state = stepTicks(state, arrivalTicks).state;

    // At arrival, target tile must be 'visible' and exploredMemory populated
    expect(state.visibility[idx]).toBe('visible');
    const memAtArrival = state.exploredMemory[`${distantTarget.x},${distantTarget.y}`];
    expect(memAtArrival).toBeDefined();
    expect(memAtArrival.villageId).toBe(distantTarget.id);
    expect(memAtArrival.villageName).toBe(distantTarget.name);
    expect(memAtArrival.ownerId).toBe(distantTarget.ownerId);
    expect(memAtArrival.lastSeenTick).toBe(state.tick);

    // Step until player scouts return all the way back to capital
    state = stepTicks(state, arrivalTicks + 2).state;
    expect(state.marches.filter((m) => m.factionId === 'faction_player')).toHaveLength(0);

    // Distant target must now revert to 'explored' (not 'unexplored') with memory preserved
    expect(state.visibility[idx]).toBe('explored');
    const memAfterReturn = state.exploredMemory[`${distantTarget.x},${distantTarget.y}`];
    expect(memAfterReturn).toBeDefined();
    expect(memAfterReturn.villageId).toBe(distantTarget.id);
    expect(memAfterReturn.villageName).toBe(distantTarget.name);
  });

  it('scales vision radius with Watchtower, Cartography, and Astrolabe of Dawn', () => {
    let state = createInitialGameState('explore-vision-2');
    const cap = getPlayerVillages(state)[0];

    const countVisible = (s: typeof state) =>
      s.visibility.filter((v) => v === 'visible').length;

    const baseRadius = getVisionRadius(state.villages[cap.id], false, false);
    expect(baseRadius).toBe(3);
    const baseVisible = countVisible(state);

    // Upgrade Watchtower to Lv2 (+2.5 radius => 5.5)
    state.villages[cap.id].buildings.watchtower = 2;
    state = recomputeVisibility(state);
    const towerRadius = getVisionRadius(state.villages[cap.id], false, false);
    expect(towerRadius).toBe(5.5);
    const towerVisible = countVisible(state);
    expect(towerVisible).toBeGreaterThan(baseVisible);

    // Complete Cartography (+2 radius => 7.5)
    state.factions.faction_player.completedTechs.push('cartography');
    state = recomputeVisibility(state);
    const cartoRadius = getVisionRadius(state.villages[cap.id], true, false);
    expect(cartoRadius).toBe(7.5);
    const cartoVisible = countVisible(state);
    expect(cartoVisible).toBeGreaterThan(towerVisible);

    // Recover Astrolabe of Dawn (+2 radius => 9.5)
    state.factions.faction_player.relics.push('astrolabe_of_dawn');
    state = recomputeVisibility(state);
    expect(getVisionRadius(state.villages[cap.id], true, true)).toBe(9.5);
    expect(countVisible(state)).toBeGreaterThan(cartoVisible);
  });

  it('resolves Scout espionage duels (win vs 0 scouts, defeat vs superior counter-scouts)', () => {
    // Case A: Defender has 0 scouts -> guaranteed EspionageReport success
    let stateA = createInitialGameState('explore-scout-a');
    const capA = getPlayerVillages(stateA)[0];
    const barbA = Object.values(stateA.villages).find((v) => v.ownerId === 'faction_barbarian')!;
    barbA.garrison.scout = 0;

    const sendA = dispatchCommand(stateA, {
      type: 'DISPATCH_MARCH',
      originVillageId: capA.id,
      targetX: barbA.x,
      targetY: barbA.y,
      mission: 'scout',
      units: { scout: 3 },
    });
    expect(sendA.ok).toBe(true);
    stateA = sendA.state;
    const etaA = stateA.marches[0].arrivalTick;
    stateA = stepTicks(stateA, etaA).state;

    const liveBarbA = stateA.villages[barbA.id];
    const espSuccess = stateA.reports.find((r): r is EspionageReport => r.kind === 'espionage')!;
    expect(espSuccess).toBeDefined();
    expect(espSuccess.success).toBe(true);
    expect(espSuccess.scoutsLost).toBe(0);
    expect(espSuccess.scoutsReturned).toBe(3);
    expect(espSuccess.revealedResources).toEqual(liveBarbA.resources);
    expect(espSuccess.revealedBuildings).toEqual(liveBarbA.buildings);
    expect(espSuccess.revealedGarrison).toEqual(liveBarbA.garrison);
    expect(espSuccess.revealedLoyalty).toBe(liveBarbA.loyalty);

    // Case B: Defender has overwhelming counter-scouts -> intercepted, 0 returned, no intel
    let stateB = createInitialGameState('explore-scout-b');
    const capB = getPlayerVillages(stateB)[0];
    const barbB = Object.values(stateB.villages).find((v) => v.ownerId === 'faction_barbarian')!;
    barbB.garrison.scout = 25;
    barbB.buildings.wall = 5;

    const sendB = dispatchCommand(stateB, {
      type: 'DISPATCH_MARCH',
      originVillageId: capB.id,
      targetX: barbB.x,
      targetY: barbB.y,
      mission: 'scout',
      units: { scout: 2 },
    });
    expect(sendB.ok).toBe(true);
    stateB = sendB.state;
    const etaB = stateB.marches[0].arrivalTick;
    stateB = stepTicks(stateB, etaB).state;

    const espFail = stateB.reports.find((r): r is EspionageReport => r.kind === 'espionage')!;
    expect(espFail).toBeDefined();
    expect(espFail.success).toBe(false);
    expect(espFail.scoutsReturned).toBe(0);
    expect(espFail.scoutsLost).toBe(2);
    expect(espFail.revealedGarrison).toBeUndefined();
    expect(espFail.revealedResources).toBeUndefined();
    expect(stateB.marches.filter((m) => m.factionId === 'faction_player')).toHaveLength(0);
  });

  it('resolves ancient_ruins one-shot expeditions and handles mid-flight already-looted collisions safely', () => {
    let state = createInitialGameState('explore-ruin-3');
    const cap = getPlayerVillages(state)[0];
    const ruinTile = state.tiles.find(
      (t) => t.terrain === 'ancient_ruins' && Math.hypot(t.x - cap.x, t.y - cap.y) <= 5
    )!;
    expect(ruinTile.ruinSite).not.toBeNull();
    expect(ruinTile.ruinSite!.visited).toBe(false);

    // Give enough troops to dispatch two simultaneous expeditions (e.g. faster cavalry vs slower infantry)
    state.villages[cap.id].garrison.light_cavalry = 4;
    state.villages[cap.id].garrison.spearman = 10;

    // Fast expedition (light_cavalry, speed 0.8) arrives first
    const fastExp = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: ruinTile.x,
      targetY: ruinTile.y,
      mission: 'expedition',
      units: { light_cavalry: 2 },
    });
    expect(fastExp.ok).toBe(true);
    state = fastExp.state;

    // Slower expedition (spearman, speed 0.45) leaves at the same tick to the same unvisited ruin
    const slowExp = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: ruinTile.x,
      targetY: ruinTile.y,
      mission: 'expedition',
      units: { spearman: 4 },
    });
    expect(slowExp.ok).toBe(true);
    state = slowExp.state;

    const fastEta = state.marches[0].arrivalTick;
    const slowEta = state.marches[1].arrivalTick;
    expect(slowEta).toBeGreaterThan(fastEta);

    // Step through first arrival
    state = stepTicks(state, fastEta).state;
    const tileAfterFirst = getTileAt(state, ruinTile.x, ruinTile.y)!;
    expect(tileAfterFirst.ruinSite!.visited).toBe(true);
    expect(state.stats.ruinsExplored).toBe(1);

    const ruinReports1 = state.reports.filter((r): r is RuinReport => r.kind === 'ruin');
    expect(ruinReports1).toHaveLength(1);
    expect(ruinReports1[0].outcomeKind).not.toBe('already_looted');

    // Step through second arrival -> collision returns safely with already_looted
    state = stepTicks(state, slowEta - fastEta).state;
    const ruinReports2 = state.reports.filter((r): r is RuinReport => r.kind === 'ruin');
    expect(ruinReports2).toHaveLength(2);
    expect(ruinReports2[1].outcomeKind).toBe('already_looted');
    expect(ruinReports2[1].loot).toEqual({ wood: 0, clay: 0, iron: 0 });
    expect(state.stats.ruinsExplored).toBe(1);

    // Dispatching another expedition AFTER visited is blocked at dispatch time
    const blocked = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: ruinTile.x,
      targetY: ruinTile.y,
      mission: 'expedition',
      units: { spearman: 2 },
    });
    expect(blocked.ok).toBe(false);

    // Verify treatise boosts active research by +50%
    const treatiseTile = state.tiles.find(
      (t) => t.terrain === 'ancient_ruins' && t.ruinSite?.kind === 'treatise' && !t.ruinSite.visited
    );
    if (treatiseTile) {
      state.villages[cap.id].resources = { wood: 1000, clay: 1000, iron: 1000 };
      const resCmd = dispatchCommand(state, {
        type: 'START_RESEARCH',
        villageId: cap.id,
        techId: 'cartography',
      });
      expect(resCmd.ok).toBe(true);
      state = resCmd.state;
      const totalTechTicks = state.factions.faction_player.activeResearch!.totalTicks;

      const expT = dispatchCommand(state, {
        type: 'DISPATCH_MARCH',
        originVillageId: cap.id,
        targetX: treatiseTile.x,
        targetY: treatiseTile.y,
        mission: 'expedition',
        units: { light_cavalry: 2 },
      });
      expect(expT.ok).toBe(true);
      state = expT.state;
      const etaT = state.marches[state.marches.length - 1].arrivalTick - state.tick;
      state = stepTicks(state, etaT).state;

      const tRep = state.reports.find(
        (r): r is RuinReport => r.kind === 'ruin' && r.outcomeKind === 'treatise'
      );
      expect(tRep).toBeDefined();
      expect(tRep!.techBoostTicks).toBe(Math.ceil(totalTechTicks * 0.5));
    }
  });
});
