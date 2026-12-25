/**
 * Canvas 2D renderer for the deterministic auto-battler replay.
 *
 * Draws a widescreen tactical diorama (sky, terrain, defender keep, fortification
 * wall, fighter medallions, VFX, HUD and verdict banner) for one BattleReplayFrame.
 * The caller owns DPR scaling (e.g. prepareHiDpiCanvas); width/height are the CSS
 * pixel size of the canvas and the stage is scaled from an 800 x 450 logical space.
 * Painted assets are used when decoded, with procedural fallbacks otherwise.
 */
import type {
  BattleReplayFrame,
  BattleReplayPlan,
  ReplayFighterFrame,
  ReplayParticleFrame,
  ReplayProjectileFrame,
  ReplayTextFrame,
  ReplayTextTone,
} from '../engine/battleReplay';
import type { TerrainType, UnitId } from '../engine/types';
import {
  getBuildingSpriteUrl,
  getSettlementSpriteUrl,
  getTerrainSpriteUrl,
  getUnitSpriteUrl,
  paintedImage,
  settlementKey,
} from '../sprites/paintedSprites';
import { spriteCanvas } from '../sprites/spriteAtlas';

export const REPLAY_LOGICAL_WIDTH = 800;
export const REPLAY_LOGICAL_HEIGHT = 450;

const W = REPLAY_LOGICAL_WIDTH;
const H = REPLAY_LOGICAL_HEIGHT;
const GROUND_TOP = 0.22 * H;
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

export interface RenderBattleReplayOptions {
  stillMode?: boolean;
}

type Ctx = CanvasRenderingContext2D;

const GROUND_COLORS: Record<TerrainType, [string, string]> = {
  plains: ['#6d8a3f', '#3e5428'],
  forest: ['#4c6a36', '#263b22'],
  clay_basin: ['#9a7448', '#5a3f28'],
  iron_ridge: ['#76735f', '#3f3d34'],
  oasis: ['#7d9a4c', '#44602e'],
  hills: ['#7d8547', '#4a5130'],
  water: ['#5f7f5a', '#34503e'],
  ancient_ruins: ['#77745a', '#45432f'],
};

const TEXT_COLORS: Record<ReplayTextTone, string> = {
  hit: '#ff8f70',
  crit: '#ffd447',
  flank: '#8fd6ff',
  block: '#e9e2cf',
  wall: '#ffcf8a',
  building: '#ff9d4d',
  loyalty: '#ffd970',
  loot: '#a6ec8e',
  conquest: '#ffe27a',
  info: '#e9e2cf',
};

const LOOT_COLORS = { wood: '#c98b4a', clay: '#d77650', iron: '#c3d0d8' } as const;

function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

function hash01(a: number, b: number): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [212, 154, 53];
  let s = m[1];
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(hex: string, f: number): string {
  const [r, g, b] = hexToRgb(hex);
  const k = (c: number) => Math.round(clamp(f >= 0 ? c + (255 - c) * f : c * (1 + f), 0, 255));
  return `rgb(${k(r)},${k(g)},${k(b)})`;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function fitText(ctx: Ctx, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}...`).width > maxWidth) s = s.slice(0, -1);
  return `${s}...`;
}

const patternCache = new WeakMap<Ctx, Map<HTMLImageElement, CanvasPattern | null>>();

function terrainPattern(ctx: Ctx, img: HTMLImageElement): CanvasPattern | null {
  let map = patternCache.get(ctx);
  if (!map) {
    map = new Map();
    patternCache.set(ctx, map);
  }
  if (!map.has(img)) {
    let p: CanvasPattern | null = null;
    try {
      p = ctx.createPattern(img, 'repeat');
    } catch {
      p = null;
    }
    map.set(img, p);
  }
  return map.get(img) ?? null;
}

// ---------------------------------------------------------------------------
// Backdrop
// ---------------------------------------------------------------------------

function drawSky(ctx: Ctx, plan: BattleReplayPlan): void {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_TOP + 12);
  sky.addColorStop(0, '#191b36');
  sky.addColorStop(0.45, '#4c355a');
  sky.addColorStop(0.8, '#c06c4a');
  sky.addColorStop(1, '#f0a35a');
  ctx.fillStyle = sky;
  ctx.fillRect(-12, -12, W + 24, GROUND_TOP + 24);

  // Faint stars.
  ctx.fillStyle = 'rgba(255,240,210,0.55)';
  for (let i = 0; i < 26; i++) {
    const x = hash01(plan.seed, i) * W;
    const y = hash01(plan.seed, i + 100) * GROUND_TOP * 0.45;
    const s = hash01(plan.seed, i + 200) < 0.2 ? 1.4 : 0.8;
    ctx.fillRect(x, y, s, s);
  }

  // Setting sun glowing behind the keep.
  const sx = 0.8 * W;
  const sy = GROUND_TOP - 6;
  const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 150);
  glow.addColorStop(0, 'rgba(255,226,150,0.95)');
  glow.addColorStop(0.18, 'rgba(255,180,100,0.55)');
  glow.addColorStop(1, 'rgba(255,140,80,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 160, sy - 160, 320, 200);
  ctx.fillStyle = 'rgba(255,236,190,0.95)';
  ctx.beginPath();
  ctx.arc(sx, sy, 15, 0, Math.PI * 2);
  ctx.fill();

  // Mountain ridges.
  const ridge = (base: number, amp: number, color: string, salt: number) => {
    const s1 = hash01(plan.seed, salt) * 6.28;
    const s2 = hash01(plan.seed, salt + 1) * 6.28;
    const s3 = hash01(plan.seed, salt + 2) * 6.28;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-12, GROUND_TOP + 20);
    for (let x = -12; x <= W + 12; x += 8) {
      const u = x / W;
      const y =
        base -
        amp *
          (0.55 + 0.25 * Math.sin(u * 7.1 + s1) + 0.15 * Math.sin(u * 17.3 + s2) + 0.08 * Math.sin(u * 41 + s3));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 12, GROUND_TOP + 20);
    ctx.closePath();
    ctx.fill();
  };
  ridge(GROUND_TOP + 2, 44, 'rgba(72,52,82,0.85)', 11);
  ridge(GROUND_TOP + 8, 26, 'rgba(48,52,52,0.92)', 21);
}

function drawGround(ctx: Ctx, plan: BattleReplayPlan): void {
  const [light, dark] = GROUND_COLORS[plan.terrain] ?? GROUND_COLORS.plains;
  const g = ctx.createLinearGradient(0, GROUND_TOP, 0, H);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.fillRect(-12, GROUND_TOP, W + 24, H - GROUND_TOP + 12);

  const img = paintedImage(getTerrainSpriteUrl(plan.terrain));
  if (img) {
    const pat = terrainPattern(ctx, img);
    if (pat) {
      ctx.save();
      ctx.globalAlpha = 0.62;
      ctx.translate(-12, GROUND_TOP);
      ctx.scale(0.5, 0.5);
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, (W + 24) * 2, (H - GROUND_TOP + 12) * 2);
      ctx.restore();
    }
  } else {
    // Procedural grass tufts until the painted terrain decodes.
    for (let i = 0; i < 140; i++) {
      const x = hash01(plan.seed, i + 300) * W;
      const y = GROUND_TOP + 6 + hash01(plan.seed, i + 600) * (H - GROUND_TOP);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,240,180,0.08)' : 'rgba(0,0,0,0.10)';
      ctx.fillRect(x, y, 3 + (i % 4), 1.5);
    }
  }

  // Warm horizon haze and depth shading.
  const haze = ctx.createLinearGradient(0, GROUND_TOP, 0, GROUND_TOP + 60);
  haze.addColorStop(0, 'rgba(255,190,130,0.45)');
  haze.addColorStop(1, 'rgba(255,190,130,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(-12, GROUND_TOP, W + 24, 60);
  const depth = ctx.createLinearGradient(0, GROUND_TOP, 0, H);
  depth.addColorStop(0, 'rgba(0,0,0,0)');
  depth.addColorStop(1, 'rgba(0,0,0,0.32)');
  ctx.fillStyle = depth;
  ctx.fillRect(-12, GROUND_TOP, W + 24, H - GROUND_TOP + 12);

  // Dirt road to the gate and on to the keep.
  const gx = plan.wallX * W;
  const gy = 0.54 * H;
  ctx.save();
  ctx.fillStyle = 'rgba(122,92,60,0.62)';
  ctx.beginPath();
  ctx.moveTo(-12, gy - 26);
  ctx.quadraticCurveTo(W * 0.32, gy - 30, gx, gy - 15);
  ctx.lineTo(plan.keepX * W - 20, plan.keepY * H + 10);
  ctx.lineTo(plan.keepX * W - 20, plan.keepY * H + 30);
  ctx.lineTo(gx, gy + 15);
  ctx.quadraticCurveTo(W * 0.32, gy + 34, -12, gy + 28);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,42,26,0.35)';
  ctx.lineWidth = 1;
  for (const off of [-7, 7]) {
    ctx.beginPath();
    ctx.moveTo(-12, gy + off * 1.5);
    ctx.quadraticCurveTo(W * 0.32, gy + off * 1.4, gx, gy + off * 0.7);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Keep & wall
// ---------------------------------------------------------------------------

function drawKeep(ctx: Ctx, plan: BattleReplayPlan, frame: BattleReplayFrame): void {
  const cx = (plan.keepX + 0.015) * W;
  const cy = (plan.keepY - 0.03) * H;
  const size = 178;
  const barbarian = plan.report.defenderFactionId === 'faction_barbarian';
  const hq = plan.context.villageHqLevel ?? 3;
  const key = settlementKey({ hq, barbarian });

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + size * 0.36, size * 0.48, size * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();

  const img = paintedImage(getSettlementSpriteUrl(key));
  let drawn = false;
  if (img) {
    ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size);
    drawn = true;
  } else {
    const fallback = spriteCanvas({
      kind: 'settlement',
      hq,
      barbarian,
      color: plan.context.defenderColor,
      wall: plan.wallBefore,
    });
    if (fallback) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(fallback, cx - size / 2, cy - size / 2, size, size);
      ctx.imageSmoothingEnabled = true;
      drawn = true;
    }
  }
  if (!drawn) {
    ctx.fillStyle = '#6d6258';
    ctx.fillRect(cx - 50, cy - 20, 100, 60);
    ctx.fillStyle = '#857a6e';
    for (const dx of [-50, 34]) ctx.fillRect(cx + dx, cy - 46, 16, 86);
    ctx.fillStyle = '#5a4f47';
    ctx.fillRect(cx - 18, cy - 60, 36, 50);
    ctx.fillStyle = '#7a2f2f';
    ctx.beginPath();
    ctx.moveTo(cx - 22, cy - 60);
    ctx.lineTo(cx, cy - 86);
    ctx.lineTo(cx + 22, cy - 60);
    ctx.fill();
  }

  // Scorch marks as the keep takes boulder hits.
  if (frame.keepDamage > 0) {
    for (let i = 0; i < 4; i++) {
      const px = cx + (hash01(plan.seed, i + 900) - 0.5) * size * 0.55;
      const py = cy + (hash01(plan.seed, i + 950) - 0.4) * size * 0.4;
      const r = 14 + 10 * hash01(plan.seed, i + 990);
      const sc = ctx.createRadialGradient(px, py, 1, px, py, r);
      sc.addColorStop(0, `rgba(20,12,8,${0.55 * frame.keepDamage})`);
      sc.addColorStop(1, 'rgba(20,12,8,0)');
      ctx.fillStyle = sc;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    }
  }

  // Faction banner on the keep (flips to the attacker when annexed).
  const owner = frame.keepOwner === 'attacker' ? plan.context.attackerColor : plan.context.defenderColor;
  const poleX = cx + 2;
  const poleTop = cy - size * 0.5 - 22;
  const poleBottom = cy - size * 0.3;
  ctx.strokeStyle = '#2b2118';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(poleX, poleBottom);
  ctx.lineTo(poleX, poleTop);
  ctx.stroke();
  ctx.fillStyle = '#e8c46a';
  ctx.beginPath();
  ctx.arc(poleX, poleTop, 2.2, 0, Math.PI * 2);
  ctx.fill();
  const t = frame.timeSec;
  const fw = 30;
  const fh = 18;
  ctx.fillStyle = owner;
  const wave = (u: number, phase: number) => Math.sin(t * 6 + u * 4 + phase) * 2.4 * u;
  ctx.beginPath();
  ctx.moveTo(poleX, poleTop + 2);
  for (let i = 1; i <= 6; i++) {
    const u = i / 6;
    ctx.lineTo(poleX + u * fw, poleTop + 2 + wave(u, 0));
  }
  ctx.lineTo(poleX + fw - 7, poleTop + 2 + fh / 2 + wave(1, 0.3));
  for (let i = 6; i >= 0; i--) {
    const u = i / 6;
    ctx.lineTo(poleX + u * fw, poleTop + 2 + fh + wave(u, 0.6));
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,240,200,0.85)';
  ctx.beginPath();
  ctx.arc(poleX + fw * 0.45, poleTop + 2 + fh / 2 + Math.sin(t * 6 + 1.8) * 1.1, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Damaged building target card during bombardment and verdict.
  if (plan.damagedBuilding && (frame.phase === 'catapult' || frame.phase === 'verdict')) {
    const db = plan.damagedBuilding;
    const bx = cx - size * 0.52;
    const by = cy + size * 0.22;
    roundRect(ctx, bx - 4, by - 4, 100, 40, 6);
    ctx.fillStyle = 'rgba(14,14,20,0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,157,77,0.8)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const bimg = paintedImage(getBuildingSpriteUrl(db.buildingId));
    if (bimg) {
      ctx.drawImage(bimg, bx, by, 32, 32);
    } else {
      const fb = spriteCanvas({ kind: 'building', id: db.buildingId, level: Math.max(1, frame.damagedBuildingLevel ?? db.before) });
      if (fb) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(fb, bx, by, 32, 32);
        ctx.imageSmoothingEnabled = true;
      }
    }
    ctx.fillStyle = '#ffd9b0';
    ctx.font = `700 8.5px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, db.name.toUpperCase(), 58), bx + 36, by + 9);
    ctx.fillStyle = frame.damagedBuildingLevel !== db.before ? '#ff9d4d' : '#e9e2cf';
    ctx.font = `700 11px ${SANS}`;
    ctx.fillText(`Lv ${frame.damagedBuildingLevel ?? db.before}`, bx + 36, by + 23);
  }
  ctx.restore();
}

function drawWall(ctx: Ctx, plan: BattleReplayPlan, frame: BattleReplayFrame): void {
  const x = plan.wallX * W;
  const top = 0.25 * H;
  const bottom = 0.87 * H;
  const gateY = 0.54 * H;
  const breach = plan.wallBefore > 0 ? clamp(1 - frame.wallHpRatio, 0, 1) : 0;
  const gapHalf = plan.wallBefore > 0 && frame.wallLevel < plan.wallBefore ? 10 + breach * 44 : 0;
  const inGap = (y: number) => gapHalf > 0 && Math.abs(y - gateY) < gapHalf;

  ctx.save();
  if (plan.wallBefore <= 0) {
    // Open ground: a few sharpened stakes.
    for (let i = 0; i < 12; i++) {
      const y = top + 14 + i * ((bottom - top - 20) / 11);
      if (Math.abs(y - gateY) < 22) continue;
      const lean = (hash01(plan.seed, i + 1200) - 0.5) * 0.5;
      drawStake(ctx, x + (hash01(plan.seed, i + 1300) - 0.5) * 6, y, 4, 15, lean, '#8a5a34');
    }
    ctx.restore();
    return;
  }

  const stone = plan.wallBefore >= 3;
  // Ground shadow of the wall.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(x - 4, top + 6, 18, bottom - top);

  if (stone) {
    const segH = 9;
    for (let y = top; y < bottom; y += segH) {
      if (inGap(y + segH / 2)) continue;
      const tone = 0.08 * (hash01(plan.seed, Math.floor(y)) - 0.5);
      ctx.fillStyle = shade('#8f8577', tone);
      ctx.fillRect(x - 9, y, 18, segH - 1);
      ctx.fillStyle = shade('#b4aa98', tone);
      ctx.fillRect(x - 9, y, 18, 2);
      // Merlons along the attacker-facing edge.
      if (Math.floor((y - top) / segH) % 2 === 0) {
        ctx.fillStyle = shade('#a69c8a', tone);
        ctx.fillRect(x - 13, y + 1, 5, segH - 3);
      }
      ctx.fillStyle = 'rgba(40,32,28,0.35)';
      ctx.fillRect(x + 6, y, 3, segH - 1);
    }
    // Gatehouse towers.
    for (const dir of [-1, 1]) {
      const ty = gateY + dir * (Math.max(gapHalf, 16) + 14);
      if (ty < top + 10 || ty > bottom - 10) continue;
      ctx.fillStyle = '#7d7366';
      ctx.fillRect(x - 15, ty - 13, 30, 26);
      ctx.fillStyle = '#a49a88';
      ctx.fillRect(x - 15, ty - 13, 30, 4);
      ctx.fillStyle = '#5b3a2e';
      ctx.beginPath();
      ctx.moveTo(x - 17, ty - 13);
      ctx.lineTo(x, ty - 27);
      ctx.lineTo(x + 17, ty - 13);
      ctx.closePath();
      ctx.fill();
    }
    if (gapHalf === 0) {
      ctx.fillStyle = '#3a2a22';
      ctx.fillRect(x - 10, gateY - 12, 20, 24);
      ctx.fillStyle = '#6b4a2c';
      ctx.fillRect(x - 8, gateY - 10, 16, 20);
      ctx.strokeStyle = 'rgba(30,20,14,0.8)';
      ctx.lineWidth = 1;
      for (let i = -6; i <= 6; i += 4) {
        ctx.beginPath();
        ctx.moveTo(x + i, gateY - 10);
        ctx.lineTo(x + i, gateY + 10);
        ctx.stroke();
      }
    }
  } else {
    for (let y = top; y < bottom; y += 5) {
      if (inGap(y)) continue;
      if (gapHalf === 0 && Math.abs(y - gateY) < 10) continue;
      const lean = (hash01(plan.seed, Math.floor(y) + 77) - 0.5) * 0.12;
      drawStake(ctx, x, y + 6, 5, 17, lean, y % 10 === 0 ? '#7b4e2c' : '#93613a');
    }
    if (gapHalf === 0) {
      ctx.fillStyle = '#4d321e';
      ctx.fillRect(x - 6, gateY - 10, 12, 20);
    }
  }

  // Cracks scale with damage.
  if (breach > 0) {
    ctx.strokeStyle = 'rgba(25,18,14,0.75)';
    ctx.lineWidth = 1.2;
    const cracks = Math.round(2 + breach * 8);
    for (let i = 0; i < cracks; i++) {
      let cy = top + 10 + hash01(plan.seed, i + 1400) * (bottom - top - 20);
      if (inGap(cy)) continue;
      let cx = x - 8;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let k = 0; k < 4; k++) {
        cx += 4;
        cy += (hash01(plan.seed, i * 7 + k + 1500) - 0.5) * 9;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
    // Rubble spilling out of the breach.
    if (gapHalf > 0) {
      const pieces = Math.round(6 + breach * 14);
      for (let i = 0; i < pieces; i++) {
        const ry = gateY + (hash01(plan.seed, i + 1600) - 0.5) * gapHalf * 2;
        const rx = x + (hash01(plan.seed, i + 1700) - 0.65) * 26;
        const s = 2 + hash01(plan.seed, i + 1800) * 4;
        ctx.fillStyle = stone ? (i % 2 ? '#8f8577' : '#6e655a') : i % 2 ? '#7b4e2c' : '#5d3a20';
        ctx.fillRect(rx, ry, s * 1.4, s);
      }
    }
  }

  if (frame.wallHitFlash > 0) {
    const fl = ctx.createRadialGradient(x, gateY, 2, x, gateY, 70);
    fl.addColorStop(0, `rgba(255,236,200,${0.55 * frame.wallHitFlash})`);
    fl.addColorStop(1, 'rgba(255,236,200,0)');
    ctx.fillStyle = fl;
    ctx.fillRect(x - 70, gateY - 70, 140, 140);
  }
  ctx.restore();
}

function drawStake(ctx: Ctx, x: number, baseY: number, w: number, h: number, lean: number, color: string): void {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.rotate(lean);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-w / 2, 0);
  ctx.lineTo(-w / 2, -h + w);
  ctx.lineTo(0, -h);
  ctx.lineTo(w / 2, -h + w);
  ctx.lineTo(w / 2, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(w / 6, -h + w, w / 3, h - w);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Fighters
// ---------------------------------------------------------------------------

function radiusFor(f: ReplayFighterFrame): number {
  switch (f.role) {
    case 'cavalry':
      return 13.5;
    case 'ram':
    case 'catapult':
      return 14.5;
    case 'noble':
      return 13;
    case 'support':
      return 10.5;
    default:
      return 12;
  }
}

function drawPortrait(ctx: Ctx, unitId: UnitId, color: string, x: number, y: number, r: number): void {
  const img = paintedImage(getUnitSpriteUrl(unitId));
  if (img) {
    const s = r * 2.3;
    ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
    return;
  }
  const fb = spriteCanvas({ kind: 'unit', id: unitId, color });
  ctx.fillStyle = '#20232c';
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  if (fb) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(fb, x - r, y - r, r * 2, r * 2);
    ctx.imageSmoothingEnabled = true;
  } else {
    ctx.fillStyle = color;
    ctx.font = `700 ${Math.round(r)}px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(unitId.charAt(0).toUpperCase(), x, y + 1);
  }
}

function drawCorpse(ctx: Ctx, f: ReplayFighterFrame, color: string): void {
  const x = f.x * W;
  const y = f.y * H;
  const r = radiusFor(f);
  // Falling medallion for the first moments after death.
  if (f.deathAgeSec < 0.35) {
    const u = f.deathAgeSec / 0.35;
    ctx.save();
    ctx.globalAlpha = 1 - u;
    ctx.translate(x, y + u * 4);
    ctx.scale(1, 1 - u * 0.6);
    ctx.fillStyle = shade(color, -0.2);
    ctx.beginPath();
    ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const a = clamp(f.deathAgeSec / 0.35, 0, 1) * 0.55;
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(20,14,10,0.8)';
  ctx.beginPath();
  ctx.ellipse(x, y + 3, r * 0.75, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = shade(color, -0.35);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 5, y - 3);
  ctx.lineTo(x + 5, y + 5);
  ctx.moveTo(x + 5, y - 3);
  ctx.lineTo(x - 5, y + 5);
  ctx.stroke();
  ctx.restore();
}

function drawFighter(ctx: Ctx, f: ReplayFighterFrame, color: string, nobleGlow: number): void {
  const r = radiusFor(f);
  const x = f.x * W;
  const y = f.y * H - f.bob;
  const groundY = f.y * H + r * 0.92;
  ctx.save();
  ctx.globalAlpha = clamp(f.opacity, 0, 1);

  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(x, groundY, r * 0.95, r * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  // Speed streaks for charging units.
  if (f.speed > 0.08 && (f.role === 'cavalry' || f.unitId === 'scout' || f.speed > 0.18)) {
    const a = clamp((f.speed - 0.08) * 3, 0, 0.6);
    ctx.strokeStyle = `rgba(255,236,200,${a})`;
    ctx.lineWidth = 1.2;
    for (let i = -1; i <= 1; i++) {
      const sy = y + i * r * 0.45;
      ctx.beginPath();
      ctx.moveTo(x - f.facing * (r + 3), sy);
      ctx.lineTo(x - f.facing * (r + 3 + 10 + Math.abs(i) * -3), sy);
      ctx.stroke();
    }
  }

  if (f.role === 'noble' && nobleGlow > 0) {
    const g = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 2.4);
    g.addColorStop(0, `rgba(255,214,106,${0.55 * nobleGlow})`);
    g.addColorStop(1, 'rgba(255,214,106,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
  }

  // Heraldic medallion ring.
  ctx.fillStyle = shade(color, -0.35);
  ctx.beginPath();
  ctx.arc(x, y, r + 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r + 2, 0, Math.PI * 2);
  ctx.fill();

  // Facing notch.
  ctx.beginPath();
  ctx.moveTo(x + f.facing * (r + 6), y);
  ctx.lineTo(x + f.facing * (r + 1), y - 4);
  ctx.lineTo(x + f.facing * (r + 1), y + 4);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  drawPortrait(ctx, f.unitId, color, x, y, r);
  const vg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.2, x, y, r);
  vg.addColorStop(0, 'rgba(255,255,255,0.12)');
  vg.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = vg;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  if (f.hitFlash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${0.75 * f.hitFlash})`;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,240,205,0.55)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(x, y, r + 0.4, Math.PI * 1.05, Math.PI * 1.7);
  ctx.stroke();

  // HP bar.
  const bw = r * 1.9;
  const bx = x - bw / 2;
  const by = y + r + 4.5;
  ctx.fillStyle = 'rgba(8,8,12,0.75)';
  ctx.fillRect(bx - 1, by - 1, bw + 2, 4.2);
  const hp = clamp(f.hpRatio, 0, 1);
  ctx.fillStyle = hp > 0.6 ? '#7fd66a' : hp > 0.3 ? '#f2c94c' : '#ef5a4c';
  ctx.fillRect(bx, by, bw * hp, 2.2);

  // Squad count pill.
  if (f.weight > 1) {
    const label = `x${f.count}`;
    ctx.font = `800 8.5px ${SANS}`;
    const tw = ctx.measureText(label).width;
    const pw = tw + 7;
    const px = x + r * 0.45;
    const py = y - r - 5;
    roundRect(ctx, px, py, pw, 11, 5);
    ctx.fillStyle = 'rgba(12,12,18,0.88)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#f5ecd6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + pw / 2, py + 6);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// VFX
// ---------------------------------------------------------------------------

function drawParticles(ctx: Ctx, particles: ReplayParticleFrame[], additive: boolean): void {
  for (const p of particles) {
    const isAdd = p.kind === 'spark' || p.kind === 'fire' || p.kind === 'ember' || p.kind === 'gold' || p.kind === 'slash';
    if (isAdd !== additive) continue;
    const x = p.x * W;
    const y = p.y * H;
    const a = clamp(p.alpha, 0, 1);
    if (a <= 0.01) continue;
    switch (p.kind) {
      case 'spark': {
        const len = p.size * 2.6;
        ctx.strokeStyle = `rgba(255,232,160,${a})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - Math.cos(p.angle) * len, y - Math.sin(p.angle) * len);
        ctx.stroke();
        break;
      }
      case 'slash': {
        ctx.strokeStyle = `rgba(255,248,225,${a})`;
        ctx.lineWidth = 2.4 * a + 0.6;
        ctx.beginPath();
        ctx.arc(x, y, p.size, p.angle - 0.9, p.angle + 0.9);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,200,90,${a * 0.6})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, p.size * 0.75, p.angle - 0.7, p.angle + 0.7);
        ctx.stroke();
        break;
      }
      case 'fire': {
        const r = Math.max(1, p.size);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,240,170,${a})`);
        g.addColorStop(0.4, `rgba(255,150,50,${a * 0.8})`);
        g.addColorStop(1, 'rgba(200,50,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        break;
      }
      case 'ember':
        ctx.fillStyle = `rgba(255,180,80,${a})`;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.6, p.size), 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'gold': {
        const r = Math.max(1, p.size) * 2.2;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,236,150,${a})`);
        g.addColorStop(1, 'rgba(255,200,80,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        break;
      }
      case 'dust':
        ctx.fillStyle = `rgba(190,170,130,${a * 0.38})`;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1, p.size), 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'smoke':
        ctx.fillStyle = `rgba(58,52,52,${a * 0.55})`;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1, p.size), 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'debris':
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.angle * 3);
        ctx.fillStyle = `rgba(92,70,50,${a})`;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        ctx.restore();
        break;
      case 'shockwave': {
        const col = p.side === 'attacker' ? hexToRgb('#ffd56a') : [255, 240, 210];
        ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${a * 0.85})`;
        ctx.lineWidth = 1 + 3 * a;
        ctx.beginPath();
        ctx.ellipse(x, y, Math.max(1, p.size), Math.max(1, p.size * 0.55), 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
    }
  }
}

function drawProjectiles(ctx: Ctx, projectiles: ReplayProjectileFrame[]): void {
  for (const p of projectiles) {
    const x = p.x * W;
    const y = p.y * H;
    if (p.kind === 'arrow' || p.kind === 'spear') {
      const len = p.kind === 'spear' ? 16 : 11;
      const hx = x;
      const hy = y;
      const tx = x - Math.cos(p.angle) * len;
      const ty = y - Math.sin(p.angle) * len;
      ctx.strokeStyle = 'rgba(255,240,200,0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p.tailX * W, p.tailY * H);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.strokeStyle = p.kind === 'spear' ? '#d9ccaa' : '#efe4c8';
      ctx.lineWidth = p.kind === 'spear' ? 2 : 1.3;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = '#cfd6dc';
      ctx.beginPath();
      ctx.moveTo(hx + Math.cos(p.angle) * 3, hy + Math.sin(p.angle) * 3);
      ctx.lineTo(hx + Math.cos(p.angle + 2.4) * 3, hy + Math.sin(p.angle + 2.4) * 3);
      ctx.lineTo(hx + Math.cos(p.angle - 2.4) * 3, hy + Math.sin(p.angle - 2.4) * 3);
      ctx.closePath();
      ctx.fill();
    } else if (p.kind === 'boulder') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y, 0, x, y, 16);
      g.addColorStop(0, 'rgba(255,200,90,0.9)');
      g.addColorStop(0.5, 'rgba(255,110,30,0.45)');
      g.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 16, y - 16, 32, 32);
      ctx.restore();
      ctx.fillStyle = '#3d2c22';
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,170,80,0.85)';
      ctx.beginPath();
      ctx.arc(x - 1.5, y - 1.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const col = LOOT_COLORS[p.resource ?? 'wood'];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y, 0, x, y, 12);
      g.addColorStop(0, 'rgba(255,230,140,0.85)');
      g.addColorStop(1, 'rgba(255,200,80,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 12, y - 12, 24, 24);
      ctx.restore();
      ctx.fillStyle = col;
      roundRect(ctx, x - 4, y - 3.5, 8, 7, 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,24,10,0.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

function drawTexts(ctx: Ctx, texts: ReplayTextFrame[]): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const t of texts) {
    if (t.alpha <= 0.01) continue;
    const size = Math.round(12 * t.scale * 10) / 10;
    const big = t.tone === 'wall' || t.tone === 'building' || t.tone === 'conquest' || t.tone === 'loyalty' || t.tone === 'loot';
    ctx.font = `${big ? 800 : 700} ${size}px ${big ? SERIF : SANS}`;
    const x = clamp(t.x * W, 40, W - 40);
    const y = clamp(t.y * H, 52, H - 20);
    ctx.globalAlpha = clamp(t.alpha, 0, 1);
    ctx.strokeStyle = 'rgba(10,8,6,0.9)';
    ctx.lineWidth = big ? 4 : 3;
    ctx.strokeText(t.text, x, y);
    ctx.fillStyle = TEXT_COLORS[t.tone] ?? '#ffffff';
    ctx.fillText(t.text, x, y);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// HUD & banner
// ---------------------------------------------------------------------------

function drawHud(ctx: Ctx, plan: BattleReplayPlan, frame: BattleReplayFrame): void {
  const bg = ctx.createLinearGradient(0, 0, 0, 48);
  bg.addColorStop(0, 'rgba(10,11,17,0.9)');
  bg.addColorStop(0.7, 'rgba(10,11,17,0.6)');
  bg.addColorStop(1, 'rgba(10,11,17,0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, 48);

  const { attackerName, defenderName, attackerColor, defenderColor } = plan.context;
  ctx.textBaseline = 'middle';

  const crest = (x: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - 6, 8);
    ctx.lineTo(x + 6, 8);
    ctx.lineTo(x + 6, 15);
    ctx.quadraticCurveTo(x + 6, 21, x, 24);
    ctx.quadraticCurveTo(x - 6, 21, x - 6, 15);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,236,190,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  crest(18, attackerColor);
  ctx.textAlign = 'left';
  ctx.font = `700 13px ${SERIF}`;
  ctx.fillStyle = '#f5ecd6';
  ctx.fillText(fitText(ctx, attackerName, 200), 30, 15);
  ctx.font = `600 10px ${SANS}`;
  ctx.fillStyle = shade(attackerColor, 0.35);
  ctx.fillText(`${frame.attackerTotal} / ${frame.attackerInitialTotal} troops`, 30, 30);

  crest(W - 18, defenderColor);
  ctx.textAlign = 'right';
  ctx.font = `700 13px ${SERIF}`;
  ctx.fillStyle = '#f5ecd6';
  ctx.fillText(fitText(ctx, defenderName, 200), W - 30, 15);
  ctx.font = `600 10px ${SANS}`;
  ctx.fillStyle = shade(defenderColor, 0.35);
  ctx.fillText(`${frame.defenderTotal} / ${frame.defenderInitialTotal} troops`, W - 30, 30);

  // Tug-of-war force balance.
  const bw = 230;
  const bx = (W - bw) / 2;
  const by = 9;
  const bh = 9;
  const split = bx + bw * clamp(frame.forceBalance, 0, 1);
  roundRect(ctx, bx - 2, by - 2, bw + 4, bh + 4, 6);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fill();
  ctx.save();
  roundRect(ctx, bx, by, bw, bh, 4.5);
  ctx.clip();
  const ag = ctx.createLinearGradient(bx, 0, split, 0);
  ag.addColorStop(0, shade(attackerColor, -0.25));
  ag.addColorStop(1, shade(attackerColor, 0.2));
  ctx.fillStyle = ag;
  ctx.fillRect(bx, by, split - bx, bh);
  const dg = ctx.createLinearGradient(split, 0, bx + bw, 0);
  dg.addColorStop(0, shade(defenderColor, 0.2));
  dg.addColorStop(1, shade(defenderColor, -0.25));
  ctx.fillStyle = dg;
  ctx.fillRect(split, by, bx + bw - split, bh);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(bx, by, bw, 3);
  ctx.restore();
  ctx.fillStyle = '#fff3d0';
  ctx.beginPath();
  ctx.moveTo(split, by - 3);
  ctx.lineTo(split + 4, by + bh / 2);
  ctx.lineTo(split, by + bh + 3);
  ctx.lineTo(split - 4, by + bh / 2);
  ctx.closePath();
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.font = `700 9.5px ${SANS}`;
  ctx.fillStyle = '#e8c46a';
  const label = `${frame.phaseLabel.toUpperCase()}  ${frame.phaseIndex + 1}/${plan.phases.length}`;
  ctx.fillText(label, W / 2, 31);

  // Wall & loyalty chips near the fortifications.
  const chip = (cx: number, cy: number, title: string, value: string, ratio: number, color: string) => {
    ctx.font = `700 9px ${SANS}`;
    const text = `${title} ${value}`;
    const w = Math.max(68, ctx.measureText(text).width + 16);
    const x = cx - w / 2;
    roundRect(ctx, x, cy - 9, w, 20, 5);
    ctx.fillStyle = 'rgba(12,12,18,0.8)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232,196,106,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#f5ecd6';
    ctx.textAlign = 'center';
    ctx.fillText(text, cx, cy - 1);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x + 6, cy + 6, w - 12, 2);
    ctx.fillStyle = color;
    ctx.fillRect(x + 6, cy + 6, (w - 12) * clamp(ratio, 0, 1), 2);
  };
  const wallRatio = plan.wallBefore > 0 ? frame.wallHpRatio : 0;
  chip(plan.wallX * W, 0.205 * H, 'WALL', `Lv ${frame.wallLevel}`, wallRatio, frame.wallLevel < plan.wallBefore ? '#ef8a4c' : '#a9b8c4');
  chip(0.79 * W, 0.205 * H, 'LOYALTY', `${Math.round(frame.loyalty)}`, frame.loyaltyRatio, frame.keepOwner === 'attacker' ? attackerColor : '#ffd970');
}

function drawPhaseTitle(ctx: Ctx, frame: BattleReplayFrame): void {
  if (frame.phase === 'verdict' || frame.phaseProgress > 0.3) return;
  const a = frame.phaseProgress < 0.05 ? frame.phaseProgress / 0.05 : 1 - (frame.phaseProgress - 0.05) / 0.25;
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(a, 0, 1) * 0.9;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 20px ${SERIF}`;
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(10,8,6,0.85)';
  const text = frame.phaseLabel.toUpperCase();
  ctx.strokeText(text, W * 0.36, 0.15 * H);
  ctx.fillStyle = '#f5e2b0';
  ctx.fillText(text, W * 0.36, 0.15 * H);
  ctx.restore();
}

function drawBanner(ctx: Ctx, plan: BattleReplayPlan, frame: BattleReplayFrame): void {
  if (!frame.bannerText || frame.bannerAlpha <= 0) return;
  const tone = frame.bannerTone ?? 'neutral';
  const base =
    tone === 'annexed'
      ? '#c8902e'
      : tone === 'attacker'
        ? plan.context.attackerColor
        : tone === 'defender'
          ? plan.context.defenderColor
          : '#4f6273';
  const a = clamp(frame.bannerAlpha, 0, 1);
  const cx = W / 2;
  const cy = 0.885 * H;
  const w = 330;
  const h = 46;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(cx, cy);
  const s = 0.86 + 0.14 * a;
  ctx.scale(s, s);
  // Ribbon tails.
  ctx.fillStyle = shade(base, -0.45);
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * (w / 2 - 10), -h / 2 + 8);
    ctx.lineTo(dir * (w / 2 + 26), -h / 2 + 8);
    ctx.lineTo(dir * (w / 2 + 14), 4);
    ctx.lineTo(dir * (w / 2 + 26), h / 2 + 4);
    ctx.lineTo(dir * (w / 2 - 10), h / 2 + 4);
    ctx.closePath();
    ctx.fill();
  }
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, shade(base, 0.15));
  g.addColorStop(1, shade(base, -0.3));
  ctx.fillStyle = g;
  roundRect(ctx, -w / 2, -h / 2, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = '#f0cf7a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,200,0.35)';
  ctx.lineWidth = 1;
  roundRect(ctx, -w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 4);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 19px ${SERIF}`;
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(20,12,6,0.7)';
  ctx.strokeText(frame.bannerText, 0, -6);
  ctx.fillStyle = '#fff6dd';
  ctx.fillText(frame.bannerText, 0, -6);
  if (frame.bannerSubtext) {
    ctx.font = `600 10px ${SANS}`;
    ctx.fillStyle = 'rgba(255,244,215,0.9)';
    ctx.fillText(fitText(ctx, frame.bannerSubtext, w - 30), 0, 12);
  }
  ctx.restore();
}

function drawVignette(ctx: Ctx): void {
  const v = ctx.createRadialGradient(W / 2, H * 0.55, W * 0.3, W / 2, H * 0.55, W * 0.72);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function renderBattleReplayFrame(
  ctx: CanvasRenderingContext2D,
  plan: BattleReplayPlan,
  frame: BattleReplayFrame,
  width: number,
  height: number,
  options: RenderBattleReplayOptions = {}
): void {
  const cw = Number.isFinite(width) && width > 0 ? width : W;
  const ch = Number.isFinite(height) && height > 0 ? height : H;
  const still = !!options.stillMode;

  ctx.save();
  ctx.clearRect(0, 0, cw, ch);
  ctx.fillStyle = '#0d0e14';
  ctx.fillRect(0, 0, cw, ch);
  // Letterbox to keep the 16:9 stage undistorted.
  const scale = Math.min(cw / W, ch / H);
  const ox = (cw - W * scale) / 2;
  const oy = (ch - H * scale) / 2;
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();

  ctx.save();
  if (!still && frame.shake > 0) ctx.translate(frame.shakeX, frame.shakeY);
  drawSky(ctx, plan);
  drawGround(ctx, plan);
  drawKeep(ctx, plan, frame);
  drawWall(ctx, plan, frame);

  const colorOf = (side: 'attacker' | 'defender') =>
    side === 'attacker' ? plan.context.attackerColor : plan.context.defenderColor;
  for (const f of frame.fighters) {
    if (!f.alive && !f.consumed) drawCorpse(ctx, f, colorOf(f.side));
  }
  drawParticles(ctx, frame.particles, false);
  const living = frame.fighters.filter((f) => f.alive || (f.consumed && f.opacity > 0));
  living.sort((a, b) => a.y - b.y || a.index - b.index);
  for (const f of living) drawFighter(ctx, f, colorOf(f.side), frame.nobleGlow);
  drawProjectiles(ctx, frame.projectiles);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawParticles(ctx, frame.particles, true);
  ctx.restore();
  drawTexts(ctx, frame.texts);
  ctx.restore();

  drawVignette(ctx);
  drawPhaseTitle(ctx, frame);
  drawHud(ctx, plan, frame);
  drawBanner(ctx, plan, frame);
  ctx.restore();
}
