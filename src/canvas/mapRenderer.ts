import { getVisionRadius } from '../engine/constants';
import {
  factionColor, getSettlementSpriteUrl, getTerrainSpriteUrl, getUnitSpriteUrl, leadUnit, memorySprite,
  paintedImage, settlementKey, settlementSprite, spriteCanvas, terrainSprite,
} from '../sprites';
import { getMarchCurrentPosition } from '../engine/simulation';
import {
  FOG_PIXELS_PER_TILE,
  TERRAIN_PIXELS_PER_TILE,
  getBlendedTerrainCanvas,
  getFogOverlayCanvas,
  hash2D,
} from './terrainBlender';
import type {
  ArmyMarch,
  GameState,
  TerrainType,
  Tile,
} from '../engine/types';

export const BASE_TILE_SIZE = 46;
export const MIN_ZOOM = 0.45;
export const MAX_ZOOM = 2.6;

export interface CameraState {
  panX: number;
  panY: number;
  zoom: number;
}

export interface MapRenderOptions {
  camera: CameraState;
  selectedTile: { x: number; y: number } | null;
  hoveredTile: { x: number; y: number } | null;
  showVisionOverlay: boolean;
  stillMode: boolean;
  animTimeMs: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function prepareHiDpiCanvas(
  canvas: HTMLCanvasElement,
  cssWidth: number,
  cssHeight: number
): CanvasRenderingContext2D | null {
  const dpr =
    typeof window !== 'undefined'
      ? Math.min(window.devicePixelRatio || 1, 2)
      : 1;
  const targetW = Math.max(1, Math.round(cssWidth * dpr));
  const targetH = Math.max(1, Math.round(cssHeight * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return clamp(zoom, MIN_ZOOM, MAX_ZOOM);
}

export function centerCameraOnTile(
  tileX: number,
  tileY: number,
  zoom = 1.0
): CameraState {
  return {
    panX: (tileX + 0.5) * BASE_TILE_SIZE,
    panY: (tileY + 0.5) * BASE_TILE_SIZE,
    zoom: clampZoom(zoom),
  };
}

export function clampCamera(
  camera: CameraState,
  _viewportWidth: number,
  _viewportHeight: number,
  mapWidth: number,
  mapHeight: number
): CameraState {
  const zoom = clampZoom(camera.zoom);
  const worldW = mapWidth * BASE_TILE_SIZE;
  const worldH = mapHeight * BASE_TILE_SIZE;
  const margin = BASE_TILE_SIZE * 1.5;
  return {
    panX: clamp(camera.panX, -margin, worldW + margin),
    panY: clamp(camera.panY, -margin, worldH + margin),
    zoom,
  };
}

export function zoomCameraAtPoint(
  camera: CameraState,
  nextZoom: number,
  screenX: number,
  screenY: number,
  viewportWidth: number,
  viewportHeight: number,
  mapWidth: number,
  mapHeight: number
): CameraState {
  const clampedZoom = clampZoom(nextZoom);
  const worldX = camera.panX + (screenX - viewportWidth / 2) / camera.zoom;
  const worldY = camera.panY + (screenY - viewportHeight / 2) / camera.zoom;
  const nextPanX = worldX - (screenX - viewportWidth / 2) / clampedZoom;
  const nextPanY = worldY - (screenY - viewportHeight / 2) / clampedZoom;
  return clampCamera(
    { panX: nextPanX, panY: nextPanY, zoom: clampedZoom },
    viewportWidth,
    viewportHeight,
    mapWidth,
    mapHeight
  );
}

/**
 * Applies a two-finger pinch + pan step so the exact world coordinate under
 * `(prevMidX, prevMidY)` tracks smoothly to `(nextMidX, nextMidY)` at the new zoom.
 */
export function applyPinchToCamera(
  camera: CameraState,
  prevMidX: number,
  prevMidY: number,
  nextMidX: number,
  nextMidY: number,
  scaleRatio: number,
  viewportWidth: number,
  viewportHeight: number,
  mapWidth: number,
  mapHeight: number
): CameraState {
  const safeRatio =
    Number.isFinite(scaleRatio) && scaleRatio > 0 ? scaleRatio : 1;
  const nextZoom = clampZoom(camera.zoom * safeRatio);
  const worldX = camera.panX + (prevMidX - viewportWidth / 2) / camera.zoom;
  const worldY = camera.panY + (prevMidY - viewportHeight / 2) / camera.zoom;
  const nextPanX = worldX - (nextMidX - viewportWidth / 2) / nextZoom;
  const nextPanY = worldY - (nextMidY - viewportHeight / 2) / nextZoom;
  return clampCamera(
    { panX: nextPanX, panY: nextPanY, zoom: nextZoom },
    viewportWidth,
    viewportHeight,
    mapWidth,
    mapHeight
  );
}

export function screenToTile(
  screenX: number,
  screenY: number,
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number,
  mapWidth = 24,
  mapHeight = 24
): { x: number; y: number } | null {
  const worldX = camera.panX + (screenX - viewportWidth / 2) / camera.zoom;
  const worldY = camera.panY + (screenY - viewportHeight / 2) / camera.zoom;
  const tx = Math.floor(worldX / BASE_TILE_SIZE);
  const ty = Math.floor(worldY / BASE_TILE_SIZE);
  if (tx < 0 || tx >= mapWidth || ty < 0 || ty >= mapHeight) {
    return null;
  }
  return { x: tx, y: ty };
}

export function tileToScreen(
  tileX: number,
  tileY: number,
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number
): { x: number; y: number; size: number } {
  const size = BASE_TILE_SIZE * camera.zoom;
  const x = viewportWidth / 2 + (tileX * BASE_TILE_SIZE - camera.panX) * camera.zoom;
  const y = viewportHeight / 2 + (tileY * BASE_TILE_SIZE - camera.panY) * camera.zoom;
  return { x, y, size };
}

const TERRAIN_BASE_COLORS: Record<TerrainType, string> = {
  plains: '#273127',
  forest: '#1b2b20',
  clay_basin: '#36281f',
  iron_ridge: '#252b34',
  oasis: '#1c3531',
  hills: '#2d2d28',
  water: '#102131',
  ancient_ruins: '#2a282c',
};

/** Procedural pixel art stays crisp when it stands in for a painted asset that has not decoded. */
function drawCrisp(ctx: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, w: number, h: number) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, w, h);
  ctx.imageSmoothingEnabled = true;
}

function drawWaterShimmer(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  px: number,
  py: number,
  size: number,
  timeSec: number
) {
  const isOasis = tile.terrain === 'oasis';
  const glintCount = isOasis ? 1 : 2;
  ctx.save();
  ctx.lineCap = 'round';

  for (let i = 0; i < glintCount; i++) {
    const ox = hash2D(tile.x * 3 + i, tile.y * 5 + 1, 613);
    const oy = hash2D(tile.x * 7 + 2, tile.y * 3 + i, 619);
    const phase = timeSec * 0.65 + (tile.x + ox) * 1.15 + (tile.y + oy) * 0.85 + i * 2.1;
    const wave = 0.5 + 0.5 * Math.sin(phase);
    const alpha = (isOasis ? 0.24 : 0.17) * wave * wave;
    if (alpha < 0.015) continue;

    const cx = px + size * (isOasis ? 0.5 : 0.26 + ox * 0.48) + Math.sin(phase * 0.7) * size * 0.05;
    const cy = py + size * (isOasis ? 0.5 : 0.28 + oy * 0.44) + Math.cos(phase * 0.5) * size * 0.025;
    const halfLen = size * (isOasis ? 0.13 : 0.12 + ox * 0.08);

    const grad = ctx.createLinearGradient(cx - halfLen, cy, cx + halfLen, cy);
    grad.addColorStop(0, 'rgba(224, 246, 255, 0)');
    grad.addColorStop(0.5, `rgba(224, 246, 255, ${alpha})`);
    grad.addColorStop(1, 'rgba(224, 246, 255, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(1, size * 0.032);
    ctx.beginPath();
    ctx.moveTo(cx - halfLen, cy);
    ctx.lineTo(cx + halfLen, cy);
    ctx.stroke();
  }
  ctx.restore();
}

function groundShadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, alpha: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  grad.addColorStop(0, `rgba(6, 8, 12, ${alpha})`);
  grad.addColorStop(0.6, `rgba(6, 8, 12, ${alpha * 0.55})`);
  grad.addColorStop(1, 'rgba(6, 8, 12, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function ellipse(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
}

function drawRuins(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  index: number,
  px: number,
  py: number,
  size: number,
  timeSec: number,
  stillMode: boolean
) {
  const tile = state.tiles[index];
  const explored = state.visibility[index] === 'explored';
  const visited = explored
    ? state.exploredMemory[`${tile.x},${tile.y}`]?.ruinVisited
    : tile.ruinSite?.visited;
  const img = paintedImage(getSettlementSpriteUrl(visited ? 'ruins_visited' : 'ruins_active'));
  if (!img) return;
  const cx = px + size / 2;
  const w = size * 1.08;
  const base = py + size * 0.95;
  ctx.save();
  groundShadow(ctx, cx, base - size * 0.1, size * 0.5, size * 0.16, 0.4);
  if (!visited && !explored && !stillMode) {
    const pulse = 0.2 + 0.12 * Math.sin(timeSec * 2.4 + tile.x);
    const grad = ctx.createRadialGradient(cx, py + size * 0.6, 0, cx, py + size * 0.6, size * 0.62);
    grad.addColorStop(0, `rgba(96, 226, 206, ${pulse})`);
    grad.addColorStop(0.55, `rgba(232, 184, 74, ${pulse * 0.5})`);
    grad.addColorStop(1, 'rgba(232, 184, 74, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px - size * 0.2, py - size * 0.1, size * 1.4, size * 1.3);
  }
  if (explored) {
    ctx.globalAlpha = 0.6;
    ctx.filter = 'grayscale(0.8) brightness(0.7)';
  }
  ctx.drawImage(img, cx - w / 2, base - w * 0.965, w, w);
  ctx.restore();
}

function drawShield(ctx: CanvasRenderingContext2D, sx: number, sy: number, bw: number, color: string, capital: boolean) {
  const bh = bw * 1.2;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(sx - bw / 2, sy - bh / 2);
  ctx.lineTo(sx + bw / 2, sy - bh / 2);
  ctx.lineTo(sx + bw / 2, sy);
  ctx.quadraticCurveTo(sx + bw / 2, sy + bh * 0.36, sx, sy + bh / 2);
  ctx.quadraticCurveTo(sx - bw / 2, sy + bh * 0.36, sx - bw / 2, sy);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0c1016';
  ctx.lineWidth = Math.max(2, bw * 0.2);
  ctx.stroke();
  ctx.strokeStyle = '#e2b356';
  ctx.lineWidth = Math.max(1, bw * 0.09);
  ctx.stroke();
  // Heraldic bend highlight
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(sx - bw / 2, sy - bh / 2, bw / 2, bh);
  ctx.restore();

  if (capital) {
    const cw = bw * 0.95;
    const top = sy - bh / 2 - cw * 0.62;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sx - cw / 2, top + cw * 0.5);
    ctx.lineTo(sx - cw / 2, top);
    ctx.lineTo(sx - cw / 4, top + cw * 0.26);
    ctx.lineTo(sx, top - cw * 0.08);
    ctx.lineTo(sx + cw / 4, top + cw * 0.26);
    ctx.lineTo(sx + cw / 2, top);
    ctx.lineTo(sx + cw / 2, top + cw * 0.5);
    ctx.closePath();
    ctx.fillStyle = '#f2c14e';
    ctx.strokeStyle = '#3a2508';
    ctx.lineWidth = Math.max(1, cw * 0.1);
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }
}

function drawSettlement(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  index: number,
  px: number,
  py: number,
  size: number
) {
  const tile = state.tiles[index];
  const ghost = state.visibility[index] === 'explored';
  const memory = ghost ? state.exploredMemory[`${tile.x},${tile.y}`] : null;
  const village = !ghost && tile.villageId ? state.villages[tile.villageId] : null;
  const marker = memory ? memorySprite(state, memory) : village && settlementSprite(state, village);
  if (!marker) return;
  const cx = px + size / 2;
  const s = size / BASE_TILE_SIZE;
  const painted = paintedImage(getSettlementSpriteUrl(settlementKey(marker)));
  const w = size * 1.24;
  const base = py + size * 0.95;
  const top = base - w * 0.965;
  ctx.save();
  groundShadow(ctx, cx, base - size * 0.1, size * 0.58, size * 0.2, ghost ? 0.3 : 0.5);

  if ((marker.wall ?? 0) >= 3) {
    ellipse(ctx, cx, base - size * 0.14, size * 0.6, size * 0.24);
    ctx.strokeStyle = 'rgba(20, 22, 28, 0.85)';
    ctx.lineWidth = Math.max(3, 4.5 * s);
    ctx.stroke();
    ctx.strokeStyle = '#a49c8c';
    ctx.lineWidth = Math.max(1.5, 2.5 * s);
    ctx.stroke();
  }
  if (ghost) {
    ellipse(ctx, cx, base - size * 0.14, size * 0.56, size * 0.22);
    ctx.strokeStyle = marker.color;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = Math.max(1, 1.4 * s);
    ctx.setLineDash([4 * s, 3 * s]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.55;
    ctx.filter = 'grayscale(0.9) brightness(0.8)';
  }
  if (painted) {
    ctx.drawImage(painted, cx - w / 2, top, w, w);
  } else {
    const sprite = spriteCanvas(marker);
    if (sprite) drawCrisp(ctx, sprite, px, py - size * 0.04, size, size);
  }
  ctx.filter = 'none';
  ctx.globalAlpha = 1;

  if (painted && size >= 20) {
    const capital = !marker.barbarian && !!marker.capital;
    if (ghost) ctx.globalAlpha = 0.6;
    drawShield(ctx, cx - w * 0.33, top + w * 0.34, Math.max(7, size * 0.22), marker.color, capital);
    ctx.globalAlpha = 1;
  }

  if (village && village.loyalty < 100 && size >= 24) {
    const barW = size * 0.56;
    const barH = Math.max(2.5, 3.5 * s);
    const bx = cx - barW / 2;
    const by = py + size * 0.81;
    ctx.fillStyle = 'rgba(12, 16, 22, 0.9)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = village.loyalty <= 35 ? '#dc4a4a' : '#d49a35';
    ctx.fillRect(bx, by, barW * clamp(village.loyalty / 100, 0, 1), barH);
  }

  const name = village?.name ?? memory?.villageName;
  if (size >= 34 && name) {
    const label = `${name} (${ghost ? '~' : ''}${marker.hq})`;
    ctx.font = `600 ${Math.round(10 * Math.min(1.25, s))}px system-ui, sans-serif`;
    const pillW = ctx.measureText(label).width + 10 * s;
    const pillH = 14 * s;
    const lx = cx - pillW / 2;
    const ly = py + size - pillH * 0.12;
    ctx.fillStyle = 'rgba(12,16,22,0.92)';
    ctx.fillRect(lx, ly, pillW, pillH);
    ctx.strokeStyle = marker.color;
    ctx.lineWidth = 1;
    if (ghost) ctx.setLineDash([3, 2]);
    ctx.strokeRect(lx, ly, pillW, pillH);
    ctx.fillStyle = ghost ? '#9fa6b2' : '#ece5d6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, ly + pillH / 2 + 0.5);
  }
  ctx.restore();
}

function getMarchColor(state: GameState, march: ArmyMarch): string {
  const isPlayer = march.factionId === state.playerFactionId;
  const targetTile = state.tiles[march.targetY * state.mapWidth + march.targetX];
  const targetVillage = targetTile?.villageId ? state.villages[targetTile.villageId] : null;
  const hostileIncoming =
    !isPlayer &&
    march.phase === 'outbound' &&
    targetVillage?.ownerId === state.playerFactionId &&
    (march.mission === 'attack' ||
      march.mission === 'raid' ||
      march.mission === 'siege' ||
      march.mission === 'conquer' ||
      march.mission === 'scout');

  if (hostileIncoming) return '#dc4a4a';
  if (!isPlayer) return factionColor(state, march.factionId);
  switch (march.mission) {
    case 'caravan':
      return '#34a876';
    case 'scout':
    case 'expedition':
      return '#5aa2e8';
    case 'settle':
      return '#e2aa47';
    case 'reinforce':
      return '#4b8fe2';
    default:
      return '#d49a35';
  }
}

function isMarchVisibleToPlayer(state: GameState, march: ArmyMarch): boolean {
  if (march.factionId === state.playerFactionId) return true;
  const pos = getMarchCurrentPosition(state, march);
  const rx = clamp(Math.round(pos.x), 0, state.mapWidth - 1);
  const ry = clamp(Math.round(pos.y), 0, state.mapHeight - 1);
  if (state.visibility[ry * state.mapWidth + rx] === 'visible') {
    return true;
  }

  // Watchtower / Espionage Network early detection for incoming marches targeting player villages
  const targetTile = state.tiles[march.targetY * state.mapWidth + march.targetX];
  const targetVillage = targetTile?.villageId ? state.villages[targetTile.villageId] : null;
  if (targetVillage && targetVillage.ownerId === state.playerFactionId && march.phase === 'outbound') {
    const player = state.factions[state.playerFactionId];
    const hasCartography = player?.completedTechs.includes('cartography') ?? false;
    const hasAstrolabe = player?.relics.includes('astrolabe_of_dawn') ?? false;
    const hasEspionage = player?.completedTechs.includes('espionage_network') ?? false;
    const watchRadius =
      getVisionRadius(targetVillage, hasCartography, hasAstrolabe) + (hasEspionage ? 3 : 1);
    const dist = Math.hypot(pos.x - targetVillage.x, pos.y - targetVillage.y);
    if (dist <= watchRadius) {
      return true;
    }
  }
  return false;
}

export function renderContinentMap(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  viewportWidth: number,
  viewportHeight: number,
  options: MapRenderOptions
): void {
  const { camera, selectedTile, hoveredTile, showVisionOverlay, stillMode, animTimeMs } = options;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const phase = stillMode ? 0 : Math.floor(animTimeMs / 420);
  const timeSec = animTimeMs / 1000;
  const tileSize = BASE_TILE_SIZE * camera.zoom;

  // Background abyssal slate
  ctx.fillStyle = '#080b10';
  ctx.fillRect(0, 0, viewportWidth, viewportHeight);

  // Visible tile window culling for 60fps efficiency
  const topLeft = tileToScreen(0, 0, camera, viewportWidth, viewportHeight);
  const minX = clamp(Math.floor(-topLeft.x / tileSize) - 1, 0, state.mapWidth - 1);
  const maxX = clamp(Math.ceil((viewportWidth - topLeft.x) / tileSize) + 1, 0, state.mapWidth - 1);
  const minY = clamp(Math.floor(-topLeft.y / tileSize) - 1, 0, state.mapHeight - 1);
  const maxY = clamp(Math.ceil((viewportHeight - topLeft.y) / tileSize) + 1, 0, state.mapHeight - 1);

  // 1. Render Unified Blended Terrain + Soft Fog-of-War Layer
  const mapPxW = state.mapWidth * tileSize;
  const mapPxH = state.mapHeight * tileSize;
  const blendedTerrain = getBlendedTerrainCanvas(state);
  const fogOverlay = getFogOverlayCanvas(state);
  const dstX = topLeft.x + minX * tileSize;
  const dstY = topLeft.y + minY * tileSize;
  const dstW = (maxX - minX + 1) * tileSize;
  const dstH = (maxY - minY + 1) * tileSize;

  if (blendedTerrain) {
    // Draw only the visible sub-region of the seamlessly splatted continent canvas
    const srcX = minX * TERRAIN_PIXELS_PER_TILE;
    const srcY = minY * TERRAIN_PIXELS_PER_TILE;
    const srcW = (maxX - minX + 1) * TERRAIN_PIXELS_PER_TILE;
    const srcH = (maxY - minY + 1) * TERRAIN_PIXELS_PER_TILE;
    ctx.drawImage(blendedTerrain, srcX, srcY, srcW, srcH, dstX, dstY, dstW, dstH);

    // Subtle organic water glints inside visible water/oasis tiles (never square boxes)
    if (!stillMode) {
      for (let ty = minY; ty <= maxY; ty++) {
        for (let tx = minX; tx <= maxX; tx++) {
          const idx = ty * state.mapWidth + tx;
          if (state.visibility[idx] !== 'visible') continue;
          const tile = state.tiles[idx];
          if (tile.terrain === 'water' || tile.terrain === 'oasis') {
            drawWaterShimmer(ctx, tile, topLeft.x + tx * tileSize, topLeft.y + ty * tileSize, tileSize, timeSec);
          }
        }
      }
    }

    // Ultra-subtle cartographic vertex pips strictly at interior intersections of 4 revealed tiles
    if (tileSize >= 32) {
      ctx.save();
      ctx.strokeStyle = 'rgba(236, 229, 214, 0.14)';
      ctx.lineWidth = 1;
      const arm = Math.min(3, tileSize * 0.055);
      const vMinX = Math.max(1, minX);
      const vMaxX = Math.min(state.mapWidth - 1, maxX + 1);
      const vMinY = Math.max(1, minY);
      const vMaxY = Math.min(state.mapHeight - 1, maxY + 1);
      ctx.beginPath();
      for (let ty = vMinY; ty <= vMaxY; ty++) {
        const row = ty * state.mapWidth;
        const prevRow = row - state.mapWidth;
        for (let tx = vMinX; tx <= vMaxX; tx++) {
          if (
            state.visibility[row + tx] === 'unexplored' ||
            state.visibility[row + tx - 1] === 'unexplored' ||
            state.visibility[prevRow + tx] === 'unexplored' ||
            state.visibility[prevRow + tx - 1] === 'unexplored'
          ) {
            continue;
          }
          const vx = topLeft.x + tx * tileSize;
          const vy = topLeft.y + ty * tileSize;
          ctx.moveTo(vx - arm, vy);
          ctx.lineTo(vx + arm, vy);
          ctx.moveTo(vx, vy - arm);
          ctx.lineTo(vx, vy + arm);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Fallback while painted terrain sprites are still decoding (or headless tests)
    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        const idx = ty * state.mapWidth + tx;
        const tile = state.tiles[idx];
        const vis = state.visibility[idx];
        const px = topLeft.x + tx * tileSize;
        const py = topLeft.y + ty * tileSize;

        if (vis === 'unexplored') {
          ctx.fillStyle = '#0a0e14';
          ctx.fillRect(px, py, tileSize + 0.5, tileSize + 0.5);
          if (!fogOverlay) {
            ctx.strokeStyle = 'rgba(226, 217, 198, 0.045)';
            ctx.lineWidth = 1;
            ctx.strokeRect(px, py, tileSize, tileSize);
          }
          continue;
        }

        const painted = paintedImage(getTerrainSpriteUrl(tile.terrain));
        const visited = vis === 'explored'
          ? state.exploredMemory[`${tx},${ty}`]?.ruinVisited
          : tile.ruinSite?.visited;
        const sprite = painted ? null : spriteCanvas(terrainSprite(tile, !!visited, phase));
        if (painted) {
          ctx.drawImage(painted, px - 0.25, py - 0.25, tileSize + 0.5, tileSize + 0.5);
        } else if (sprite) {
          drawCrisp(ctx, sprite, px, py, tileSize, tileSize);
        } else {
          ctx.fillStyle = TERRAIN_BASE_COLORS[tile.terrain];
          ctx.fillRect(px, py, tileSize + 0.5, tileSize + 0.5);
        }

        if (!fogOverlay && vis === 'explored') {
          ctx.fillStyle = 'rgba(11, 15, 22, 0.56)';
          ctx.fillRect(px, py, tileSize + 0.5, tileSize + 0.5);
          ctx.fillStyle = 'rgba(128, 102, 68, 0.1)';
          ctx.fillRect(px, py, tileSize + 0.5, tileSize + 0.5);
        }
      }
    }
  }

  // Feathered Fog-of-War shroud + warm sepia explored memory overlay (used for both blended and fallback)
  if (fogOverlay) {
    const fSrcX = minX * FOG_PIXELS_PER_TILE;
    const fSrcY = minY * FOG_PIXELS_PER_TILE;
    const fSrcW = (maxX - minX + 1) * FOG_PIXELS_PER_TILE;
    const fSrcH = (maxY - minY + 1) * FOG_PIXELS_PER_TILE;
    ctx.drawImage(fogOverlay, fSrcX, fSrcY, fSrcW, fSrcH, dstX, dstY, dstW, dstH);

    // Subtle single-stroked cartographic grid strictly inside deep-unexplored interior
    // (8-connected check keeps diagonal fog transitions completely organic)
    const isDeepUnexplored = (tx: number, ty: number): boolean => {
      if (tx < 0 || ty < 0 || tx >= state.mapWidth || ty >= state.mapHeight) return false;
      const y0 = Math.max(0, ty - 1);
      const y1 = Math.min(state.mapHeight - 1, ty + 1);
      const x0 = Math.max(0, tx - 1);
      const x1 = Math.min(state.mapWidth - 1, tx + 1);
      for (let ny = y0; ny <= y1; ny++) {
        const nRow = ny * state.mapWidth;
        for (let nx = x0; nx <= x1; nx++) {
          if (state.visibility[nRow + nx] !== 'unexplored') return false;
        }
      }
      return true;
    };

    ctx.save();
    ctx.strokeStyle = 'rgba(226, 217, 198, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (!isDeepUnexplored(tx, ty)) continue;
        const px = topLeft.x + tx * tileSize;
        const py = topLeft.y + ty * tileSize;

        // Draw each shared interior grid line only once (no double-stroked bright edges)
        if (tx > 0 && isDeepUnexplored(tx - 1, ty)) {
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + tileSize);
        }
        if (ty > 0 && isDeepUnexplored(tx, ty - 1)) {
          ctx.moveTo(px, py);
          ctx.lineTo(px + tileSize, py);
        }

        if ((tx + ty) % 4 === 0 && tileSize >= 24) {
          const cx = px + tileSize * 0.5;
          const cy = py + tileSize * 0.5;
          ctx.moveTo(cx - 3, cy);
          ctx.lineTo(cx + 3, cy);
          ctx.moveTo(cx, cy - 3);
          ctx.lineTo(cx, cy + 3);
        }
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  // 2. Continent outer cartographic frame
  ctx.strokeStyle = 'rgba(212, 154, 53, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(topLeft.x, topLeft.y, mapPxW, mapPxH);

  // 3. Optional Vision Radius Overlay around Player Villages
  if (showVisionOverlay) {
    const player = state.factions[state.playerFactionId];
    const hasCartography = player?.completedTechs.includes('cartography') ?? false;
    const hasAstrolabe = player?.relics.includes('astrolabe_of_dawn') ?? false;

    ctx.save();
    ctx.strokeStyle = 'rgba(212, 154, 53, 0.28)';
    ctx.fillStyle = 'rgba(212, 154, 53, 0.03)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([6, 4]);
    for (const v of Object.values(state.villages)) {
      if (v.ownerId !== state.playerFactionId) continue;
      const radiusPx = getVisionRadius(v, hasCartography, hasAstrolabe) * tileSize;
      const cx = topLeft.x + (v.x + 0.5) * tileSize;
      const cy = topLeft.y + (v.y + 0.5) * tileSize;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Villages (Explored ghost markers + Visible live settlements)
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      const idx = ty * state.mapWidth + tx;
      const vis = state.visibility[idx];
      if (vis === 'unexplored') continue;
      const px = topLeft.x + tx * tileSize;
      const py = topLeft.y + ty * tileSize;

      if (state.tiles[idx].terrain === 'ancient_ruins') {
        drawRuins(ctx, state, idx, px, py, tileSize, timeSec, stillMode);
      }
      if (vis === 'visible' && !state.tiles[idx].villageId) continue;
      drawSettlement(ctx, state, idx, px, py, tileSize);
    }
  }

  // 5. Animated Active ArmyMarch Vectors
  for (const march of state.marches) {
    if (!isMarchVisibleToPlayer(state, march)) continue;
    const origin = state.villages[march.originVillageId];
    const ox = origin ? origin.x : march.targetX;
    const oy = origin ? origin.y : march.targetY;
    const pos = getMarchCurrentPosition(state, march);

    const startX = topLeft.x + ((march.phase === 'outbound' ? ox : march.targetX) + 0.5) * tileSize;
    const startY = topLeft.y + ((march.phase === 'outbound' ? oy : march.targetY) + 0.5) * tileSize;
    const endX = topLeft.x + ((march.phase === 'outbound' ? march.targetX : ox) + 0.5) * tileSize;
    const endY = topLeft.y + ((march.phase === 'outbound' ? march.targetY : oy) + 0.5) * tileSize;
    const curX = topLeft.x + (pos.x + 0.5) * tileSize;
    const curY = topLeft.y + (pos.y + 0.5) * tileSize;

    const color = getMarchColor(state, march);
    const isHostileIncoming = color === '#dc4a4a';

    ctx.save();
    // Vector line from current position to destination
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = Math.max(1.5, 2 * (tileSize / BASE_TILE_SIZE));
    ctx.setLineDash([6, 4]);
    if (!stillMode) {
      ctx.lineDashOffset = -(timeSec * 24) % 20;
    }
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);

    const r = Math.max(12, Math.round(18 * camera.zoom));
    // Hostile incoming pulse halo
    if (isHostileIncoming && !stillMode) {
      const pulseR = r * (1.25 + Math.sin(timeSec * 6) * 0.16);
      ctx.fillStyle = 'rgba(220, 74, 74, 0.25)';
      ctx.beginPath();
      ctx.arc(curX, curY, pulseR, 0, Math.PI * 2);
      ctx.fill();
    }

    const rim = factionColor(state, march.factionId);
    const lead = leadUnit(march);
    const portrait = paintedImage(getUnitSpriteUrl(lead));
    const rimW = Math.max(2, 2.6 * camera.zoom);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#0c1016';
    ctx.beginPath();
    ctx.arc(curX, curY, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const inner = r - rimW;
    if (portrait) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(curX, curY, inner, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(curX, curY);
      if (endX < startX) ctx.scale(-1, 1);
      ctx.drawImage(portrait, -inner * 1.08, -inner * 1.02, inner * 2.16, inner * 2.16);
      ctx.restore();
    } else {
      const unit = spriteCanvas({ kind: 'unit', id: lead, color: rim });
      if (unit) {
        const half = Math.round(r * 0.86);
        ctx.save();
        ctx.translate(Math.round(curX), Math.round(curY));
        if (endX < startX) ctx.scale(-1, 1);
        drawCrisp(ctx, unit, -half, -half, half * 2, half * 2);
        ctx.restore();
      }
    }
    ctx.beginPath();
    ctx.arc(curX, curY, inner, 0, Math.PI * 2);
    ctx.strokeStyle = '#0c1016';
    ctx.lineWidth = Math.max(1, camera.zoom * 1.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(curX, curY, r - rimW / 2, 0, Math.PI * 2);
    ctx.strokeStyle = rim;
    ctx.lineWidth = rimW;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(curX, curY, r - rimW / 2, Math.PI * 1.1, Math.PI * 1.6);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = Math.max(1, rimW * 0.45);
    ctx.stroke();

    // ETA tick badge
    if (tileSize >= 28) {
      const eta =
        march.phase === 'outbound'
          ? Math.max(0, march.arrivalTick - state.tick)
          : Math.max(0, march.returnTick - state.tick);
      const badge = `${eta}t`;
      ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
      const w = ctx.measureText(badge).width + 8;
      ctx.fillStyle = 'rgba(12, 16, 22, 0.9)';
      ctx.fillRect(curX + r + 3, curY - 7, w, 14);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(curX + r + 3, curY - 7, w, 14);
      ctx.fillStyle = '#ece5d6';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, curX + r + 7, curY + 0.5);
    }

    ctx.restore();
  }

  // 6. Hover Reticle
  if (
    hoveredTile &&
    hoveredTile.x >= 0 &&
    hoveredTile.x < state.mapWidth &&
    hoveredTile.y >= 0 &&
    hoveredTile.y < state.mapHeight
  ) {
    const px = topLeft.x + hoveredTile.x * tileSize;
    const py = topLeft.y + hoveredTile.y * tileSize;
    ctx.strokeStyle = 'rgba(236, 229, 214, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 1, py + 1, tileSize - 2, tileSize - 2);
  }

  // 7. Selected Tile Brass-Gold Corner Brackets
  if (
    selectedTile &&
    selectedTile.x >= 0 &&
    selectedTile.x < state.mapWidth &&
    selectedTile.y >= 0 &&
    selectedTile.y < state.mapHeight
  ) {
    const px = topLeft.x + selectedTile.x * tileSize;
    const py = topLeft.y + selectedTile.y * tileSize;
    const corner = Math.max(6, tileSize * 0.24);
    ctx.save();
    ctx.strokeStyle = '#d49a35';
    ctx.lineWidth = Math.max(2, 2.4 * (tileSize / BASE_TILE_SIZE));
    ctx.beginPath();
    // Top-left
    ctx.moveTo(px + 1, py + corner);
    ctx.lineTo(px + 1, py + 1);
    ctx.lineTo(px + corner, py + 1);
    // Top-right
    ctx.moveTo(px + tileSize - corner, py + 1);
    ctx.lineTo(px + tileSize - 1, py + 1);
    ctx.lineTo(px + tileSize - 1, py + corner);
    // Bottom-right
    ctx.moveTo(px + tileSize - 1, py + tileSize - corner);
    ctx.lineTo(px + tileSize - 1, py + tileSize - 1);
    ctx.lineTo(px + tileSize - corner, py + tileSize - 1);
    // Bottom-left
    ctx.moveTo(px + corner, py + tileSize - 1);
    ctx.lineTo(px + 1, py + tileSize - 1);
    ctx.lineTo(px + 1, py + tileSize - corner);
    ctx.stroke();
    ctx.restore();
  }
}
