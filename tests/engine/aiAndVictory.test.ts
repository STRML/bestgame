import { describe, expect, it } from 'vitest';
import { MAX_HISTORY_ITEMS } from '../../src/engine/constants';
import {
  dispatchCommand,
  getFactionVillages,
  getPlayerVillages,
  stepTicks,
} from '../../src/engine/simulation';
import { createInitialGameState } from '../../src/engine/worldGen';

describe('AI Behavior, Report Privacy, History Caps, Victory & Defeat', () => {
  it('drives AI houses to build, recruit, and march over 160 ticks without leaking AI-vs-AI reports', () => {
    const initial = createInitialGameState('ai-160-ticks');

    const aiIds = ['faction_vane', 'faction_mirelle', 'faction_thorne'] as const;
    const initialBuildingSum = (s: typeof initial) =>
      aiIds.reduce((sum, fId) => {
        return (
          sum +
          getFactionVillages(s, fId).reduce(
            (vSum, v) =>
              vSum + Object.values(v.buildings).reduce((bSum, lvl) => bSum + lvl, 0),
            0
          )
        );
      }, 0);

    const startBuildings = initialBuildingSum(initial);

    let state = initial;
    let sawAiMarch = false;
    let sawAiTraining = false;

    for (let t = 0; t < 160; t++) {
      state = stepTicks(state, 1).state;
      if (state.marches.some((m) => m.factionId !== 'faction_player')) {
        sawAiMarch = true;
      }
      for (const fId of aiIds) {
        for (const v of getFactionVillages(state, fId)) {
          if (
            v.trainQueues.barracks.length > 0 ||
            v.trainQueues.stable.length > 0 ||
            v.trainQueues.academy.length > 0
          ) {
            sawAiTraining = true;
          }
        }
      }
    }

    const endBuildings = initialBuildingSum(state);
    expect(endBuildings).toBeGreaterThan(startBuildings);
    expect(sawAiTraining).toBe(true);
    expect(sawAiMarch).toBe(true);

    // Every report in state.reports must involve playerFactionId (zero AI-vs-AI leaks)
    for (const r of state.reports) {
      if (r.kind === 'battle') {
        expect(
          r.attackerFactionId === state.playerFactionId ||
            r.defenderFactionId === state.playerFactionId
        ).toBe(true);
      } else if (r.kind === 'espionage') {
        expect(
          r.scoutFactionId === state.playerFactionId ||
            r.targetFactionId === state.playerFactionId
        ).toBe(true);
      } else if (r.kind === 'ruin') {
        expect(r.factionId).toBe(state.playerFactionId);
      }
    }
  });

  it('caps state.reports and state.chronicle at MAX_HISTORY_ITEMS (200)', () => {
    let state = createInitialGameState('history-cap-2');
    const cap = getPlayerVillages(state)[0];
    const barb = Object.values(state.villages).find((v) => v.ownerId === 'faction_barbarian')!;

    // Seed 205 reports & 205 chronicle entries before stepping
    for (let i = 0; i < 205; i++) {
      state.reports.push({
        id: `seed_rep_${i}`,
        kind: 'info',
        tick: i,
        read: false,
        title: `Old Report ${i}`,
        summary: 'Synthetic history entry',
        targetX: cap.x,
        targetY: cap.y,
        mission: 'scout',
      });
      state.chronicle.push({
        id: `seed_chr_${i}`,
        tick: i,
        kind: 'battle',
        text: `Old Chronicle ${i}`,
      });
    }

    // Trigger a player scout report + research chronicle entry so pushReport/pushChronicle run
    barb.garrison.scout = 0;
    const scoutCmd = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: barb.x,
      targetY: barb.y,
      mission: 'scout',
      units: { scout: 1 },
    });
    expect(scoutCmd.ok).toBe(true);
    state = scoutCmd.state;

    state.villages[cap.id].resources = { wood: 1000, clay: 1000, iron: 1000 };
    const resCmd = dispatchCommand(state, {
      type: 'START_RESEARCH',
      villageId: cap.id,
      techId: 'cartography',
    });
    expect(resCmd.ok).toBe(true);
    state = resCmd.state;

    state = stepTicks(state, 30).state;
    expect(state.reports.length).toBeLessThanOrEqual(MAX_HISTORY_ITEMS);
    expect(state.chronicle.length).toBeLessThanOrEqual(MAX_HISTORY_ITEMS);
    // Oldest entries were evicted FIFO
    expect(state.reports.some((r) => r.id === 'seed_rep_0')).toBe(false);
    expect(state.chronicle.some((c) => c.id === 'seed_chr_0')).toBe(false);
  });

  it('triggers Victory on >=55% non-barbarian villages (>=6 player) and supports CONTINUE_ENDLESS', () => {
    let state = createInitialGameState('victory-hegemony-3');
    const cap = getPlayerVillages(state)[0];

    // Give player 5 total villages out of 6 non-barbarian (>55%, but <6 player villages -> MUST NOT win yet!)
    for (const v of Object.values(state.villages)) {
      if (v.ownerId === 'faction_vane' || v.ownerId === 'faction_mirelle') {
        v.ownerId = 'faction_player';
        v.isCapital = false;
      }
      // Leave faction_thorne with 2 villages -> total non-barbarian = 8, let's adjust:
    }
    // Check exact counts: 1 player + 2 vane + 1 mirelle + 2 thorne = 6 non-barbarian
    // Currently player owns 4 (cap + 2 vane + 1 mirelle) => 4/6 = 66.7%, < 6 player villages
    expect(getPlayerVillages(state)).toHaveLength(4);
    state = stepTicks(state, 1).state;
    expect(state.status).toBe('playing');

    // Add 2 more player villages (total 6 player out of 8 non-barbarian = 75% >= 55% and >= 6)
    const emptyTiles = state.tiles.filter((t) => t.terrain === 'plains' && !t.villageId).slice(0, 2);
    for (let i = 0; i < 2; i++) {
      const t = emptyTiles[i];
      const id = `vil_extra_${i}`;
      state.villages[id] = {
        ...cap,
        id,
        name: `Frontier ${i}`,
        x: t.x,
        y: t.y,
        isCapital: false,
      };
      t.villageId = id;
    }

    const res = stepTicks(state, 1);
    state = res.state;
    expect(state.status).toBe('won');
    expect(res.events.some((e) => e.type === 'victory')).toBe(true);

    // Commands other than CONTINUE_ENDLESS / MARK_REPORT_READ are blocked in 'won'
    const blocked = dispatchCommand(state, {
      type: 'SET_POLICY',
      villageId: cap.id,
      policy: 'extraction',
    });
    expect(blocked.ok).toBe(false);

    // CONTINUE_ENDLESS transitions cleanly to 'endless' and unlocks play
    const endless = dispatchCommand(state, { type: 'CONTINUE_ENDLESS' });
    expect(endless.ok).toBe(true);
    state = endless.state;
    expect(state.status).toBe('endless');

    const resumed = dispatchCommand(state, {
      type: 'SET_POLICY',
      villageId: cap.id,
      policy: 'extraction',
    });
    expect(resumed.ok).toBe(true);
    state = stepTicks(resumed.state, 2).state;
    expect(state.status).toBe('endless');
  });

  it('triggers Victory when all rival AI houses are eliminated and Defeat at 0 player villages', () => {
    // Rival elimination victory (barbarians remain)
    let winState = createInitialGameState('victory-elim-4');
    for (const v of Object.values(winState.villages)) {
      if (
        v.ownerId === 'faction_vane' ||
        v.ownerId === 'faction_mirelle' ||
        v.ownerId === 'faction_thorne'
      ) {
        v.ownerId = 'faction_barbarian';
        v.isCapital = false;
      }
    }
    winState = stepTicks(winState, 1).state;
    expect(winState.status).toBe('won');
    expect(winState.factions.faction_vane.eliminated).toBe(true);
    expect(winState.factions.faction_mirelle.eliminated).toBe(true);
    expect(winState.factions.faction_thorne.eliminated).toBe(true);

    // Defeat when player has 0 villages
    let loseState = createInitialGameState('defeat-5');
    for (const v of getPlayerVillages(loseState)) {
      v.ownerId = 'faction_vane';
    }
    const loseRes = stepTicks(loseState, 1);
    expect(loseRes.state.status).toBe('lost');
    expect(loseRes.events.some((e) => e.type === 'defeat')).toBe(true);
  });
});
