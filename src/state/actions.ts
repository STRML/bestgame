export type ActiveView = 'map' | 'village' | 'reports' | 'tech' | 'empire';
export type GameSpeed = 0 | 1 | 2 | 5 | 10;
export type ActiveModal = 'shortcuts' | 'campaign' | 'settings' | null;

export interface ActionContext {
  speed: GameSpeed;
  activeView: ActiveView;
  activeModal: ActiveModal;
  hasSelectedTile: boolean;
  villageCount: number;
  togglePause: () => void;
  setSpeed: (speed: GameSpeed) => void;
  setActiveView: (view: ActiveView) => void;
  cycleVillage: () => void;
  closeModalOrClearSelection: () => void;
  toggleShortcutsModal: () => void;
  quickSave: () => void;
}

export type KeyCombo = string;

export interface GameAction {
  id: string;
  label: string;
  description: string;
  group: 'Simulation' | 'Navigation' | 'System';
  keys: KeyCombo[];
  allowInInput?: boolean;
  when?: (ctx: ActionContext) => boolean;
  run: (ctx: ActionContext) => void;
}

export const GAME_ACTIONS: readonly GameAction[] = [
  {
    id: 'sim.togglePause',
    label: 'Pause / Resume',
    description: 'Toggle simulation pause state.',
    group: 'Simulation',
    keys: ['Space'],
    run: (ctx) => ctx.togglePause(),
  },
  {
    id: 'sim.speed1',
    label: 'Speed 1x',
    description: 'Set simulation speed to 1 tick per second.',
    group: 'Simulation',
    keys: ['1'],
    run: (ctx) => ctx.setSpeed(1),
  },
  {
    id: 'sim.speed2',
    label: 'Speed 2x',
    description: 'Set simulation speed to 2 ticks per second.',
    group: 'Simulation',
    keys: ['2'],
    run: (ctx) => ctx.setSpeed(2),
  },
  {
    id: 'sim.speed5',
    label: 'Speed 5x',
    description: 'Set simulation speed to 5 ticks per second.',
    group: 'Simulation',
    keys: ['3'],
    run: (ctx) => ctx.setSpeed(5),
  },
  {
    id: 'sim.speed10',
    label: 'Speed 10x',
    description: 'Set simulation speed to 10 ticks per second.',
    group: 'Simulation',
    keys: ['4'],
    run: (ctx) => ctx.setSpeed(10),
  },
  {
    id: 'nav.map',
    label: 'Continent Map',
    description: 'Switch to the tactical 24x24 Continent Map.',
    group: 'Navigation',
    keys: ['M'],
    run: (ctx) => ctx.setActiveView('map'),
  },
  {
    id: 'nav.village',
    label: 'Village Precinct',
    description: 'Manage buildings, recruitment, and market policy.',
    group: 'Navigation',
    keys: ['V'],
    run: (ctx) => ctx.setActiveView('village'),
  },
  {
    id: 'nav.reports',
    label: 'Reports & Chronicle',
    description: 'Inspect battle, espionage, and expedition logs.',
    group: 'Navigation',
    keys: ['R'],
    run: (ctx) => ctx.setActiveView('reports'),
  },
  {
    id: 'nav.tech',
    label: 'Doctrine Tech',
    description: 'Research empire technologies and view relics.',
    group: 'Navigation',
    keys: ['T'],
    run: (ctx) => ctx.setActiveView('tech'),
  },
  {
    id: 'nav.empire',
    label: 'Empire Ledger',
    description: 'Overview all holdings, rival houses, and victory progress.',
    group: 'Navigation',
    keys: ['E'],
    run: (ctx) => ctx.setActiveView('empire'),
  },
  {
    id: 'nav.cycleVillage',
    label: 'Cycle Village',
    description: 'Switch focus to your next Crownlands settlement.',
    group: 'Navigation',
    keys: ['Tab'],
    when: (ctx) => ctx.villageCount > 0,
    run: (ctx) => ctx.cycleVillage(),
  },
  {
    id: 'sys.escape',
    label: 'Close / Clear',
    description: 'Close open modal or clear the active tile selection.',
    group: 'System',
    keys: ['Escape'],
    allowInInput: true,
    when: (ctx) => ctx.activeModal !== null || ctx.hasSelectedTile,
    run: (ctx) => ctx.closeModalOrClearSelection(),
  },
  {
    id: 'sys.shortcuts',
    label: 'Keyboard Shortcuts',
    description: 'Toggle this keyboard reference overlay.',
    group: 'System',
    keys: ['?'],
    run: (ctx) => ctx.toggleShortcutsModal(),
  },
  {
    id: 'sys.quickSave',
    label: 'Quick Save',
    description: 'Flush current campaign to autosave storage.',
    group: 'System',
    keys: ['Mod+S'],
    allowInInput: true,
    run: (ctx) => ctx.quickSave(),
  },
];

function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform ?? navigator.platform ?? '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

export function isTextInputFocused(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

export function matchesKeyCombo(event: KeyboardEvent, combo: KeyCombo): boolean {
  const parts = combo.split('+');
  const keyToken = parts[parts.length - 1];
  const needsMod = parts.includes('Mod');
  const needsShift = parts.includes('Shift');
  const needsAlt = parts.includes('Alt');

  const hasMod = event.metaKey || event.ctrlKey;

  if (needsMod !== hasMod) return false;
  if (needsAlt && !event.altKey) return false;
  if (!needsAlt && event.altKey) return false;

  if (keyToken === '?') {
    return event.key === '?';
  }
  if (keyToken === 'Space') {
    return event.code === 'Space' || event.key === ' ';
  }
  if (keyToken === 'Escape') {
    return event.key === 'Escape';
  }
  if (keyToken === 'Tab') {
    return event.key === 'Tab' && !event.shiftKey;
  }

  if (needsShift && !event.shiftKey) return false;
  if (!needsShift && event.shiftKey && keyToken.length === 1 && /[a-z0-9]/i.test(keyToken)) {
    return false;
  }

  return event.key.toLowerCase() === keyToken.toLowerCase();
}

export function formatKeyCombo(combo: KeyCombo): string {
  const isMac = isMacPlatform();
  return combo
    .split('+')
    .map((part) => {
      if (part === 'Mod') return isMac ? 'Cmd' : 'Ctrl';
      if (part === 'Space') return 'Space';
      if (part === 'Escape') return 'Esc';
      return part;
    })
    .join('+');
}

export function getActionShortcutLabel(actionId: string): string | null {
  const action = GAME_ACTIONS.find((a) => a.id === actionId);
  if (!action || action.keys.length === 0) return null;
  return formatKeyCombo(action.keys[0]);
}

export function dispatchGameActionKey(
  event: KeyboardEvent,
  ctx: ActionContext
): boolean {
  const inInput = isTextInputFocused(event.target);

  for (const action of GAME_ACTIONS) {
    if (inInput && !action.allowInInput) continue;
    const matched = action.keys.some((combo) => matchesKeyCombo(event, combo));
    if (!matched) continue;
    if (action.when && !action.when(ctx)) continue;

    event.preventDefault();
    action.run(ctx);
    return true;
  }
  return false;
}
