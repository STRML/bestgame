import {
  FACTION_PALETTE,
  getVisionRadius,
} from '../engine/constants';
import { getMarchCurrentPosition } from '../engine/simulation';
import type {
  ArmyMarch,
  FactionId,
  GameState,
  TerrainType,
  Tile,
  Village,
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

function tileHash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = ((h ^ (h >> 13)) * 1274126177) >>> 0;
  return (h ^ (h >> 16)) >>> 0;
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

function getFactionColor(state: GameState, factionId: FactionId): string {
  return state.factions[factionId]?.color ?? FACTION_PALETTE[factionId]?.color ?? '#d49a35';
}

function drawTerrainTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  px: number,
  py: number,
  size: number,
  timeSec: number,
  stillMode: boolean
): void {
  const h = tileHash(tile.x, tile.y);
  ctx.fillStyle = TERRAIN_BASE_COLORS[tile.terrain];
  ctx.fillRect(px, py, size + 0.5, size + 0.5);

  // Subtle ambient tile shading variation
  const shadeAlpha = ((h % 12) - 6) * 0.005;
  if (shadeAlpha !== 0) {
    ctx.fillStyle =
      shadeAlpha > 0
        ? `rgba(255, 245, 220, ${shadeAlpha})`
        : `rgba(0, 0, 0, ${Math.abs(shadeAlpha)})`;
    ctx.fillRect(px, py, size, size);
  }

  if (size < 16) return;

  const s = size / BASE_TILE_SIZE;

  switch (tile.terrain) {
    case 'plains': {
      ctx.strokeStyle = 'rgba(148, 178, 122, 0.14)';
      ctx.lineWidth = Math.max(1, s);
      const gx = px + (0.25 + ((h % 5) * 0.08)) * size;
      const gy = py + (0.35 + (((h >> 4) % 5) * 0.08)) * size;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 5 * s, gy - 2 * s);
      ctx.moveTo(gx + 8 * s, gy + 6 * s);
      ctx.lineTo(gx + 13 * s, gy + 4 * s);
      ctx.stroke();
      break;
    }

    case 'forest': {
      const trees = [
        { ox: 0.28, oy: 0.34, r: 0.18 },
        { ox: 0.68, oy: 0.32, r: 0.16 },
        { ox: 0.48, oy: 0.66, r: 0.2 },
      ];
      for (let i = 0; i < trees.length; i++) {
        const tr = trees[i];
        const jx = (((h >> (i * 3)) % 5) - 2) * 0.02;
        const jy = (((h >> (i * 3 + 2)) % 5) - 2) * 0.02;
        const cx = px + (tr.ox + jx) * size;
        const cy = py + (tr.oy + jy) * size;
        const rad = tr.r * size;
        ctx.fillStyle = '#132016';
        ctx.beginPath();
        ctx.arc(cx + 1.5 * s, cy + 2 * s, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = i === 1 ? '#294630' : '#223b28';
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'clay_basin': {
      ctx.strokeStyle = 'rgba(208, 134, 84, 0.35)';
      ctx.lineWidth = Math.max(1, 1.4 * s);
      ctx.beginPath();
      ctx.ellipse(
        px + size * 0.5,
        py + size * 0.54,
        size * 0.28,
        size * 0.16,
        -0.2,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.fillStyle = 'rgba(182, 106, 62, 0.22)';
      ctx.fill();
      break;
    }

    case 'iron_ridge': {
      ctx.strokeStyle = 'rgba(164, 184, 208, 0.35)';
      ctx.lineWidth = Math.max(1, 1.2 * s);
      ctx.beginPath();
      ctx.moveTo(px + size * 0.2, py + size * 0.72);
      ctx.lineTo(px + size * 0.42, py + size * 0.28);
      ctx.lineTo(px + size * 0.6, py + size * 0.56);
      ctx.lineTo(px + size * 0.78, py + size * 0.32);
      ctx.lineTo(px + size * 0.86, py + size * 0.72);
      ctx.stroke();
      // Metallic vein glint
      ctx.strokeStyle = 'rgba(216, 228, 244, 0.28)';
      ctx.beginPath();
      ctx.moveTo(px + size * 0.36, py + size * 0.52);
      ctx.lineTo(px + size * 0.48, py + size * 0.4);
      ctx.stroke();
      break;
    }

    case 'oasis': {
      const shimmer = stillMode ? 0 : Math.sin(timeSec * 2.2 + tile.x) * 0.08;
      ctx.fillStyle = `rgba(52, 184, 168, ${0.38 + shimmer})`;
      ctx.beginPath();
      ctx.ellipse(
        px + size * 0.5,
        py + size * 0.52,
        size * 0.26,
        size * 0.17,
        0.15,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.strokeStyle = 'rgba(130, 232, 214, 0.45)';
      ctx.lineWidth = Math.max(1, s);
      ctx.stroke();
      // Palm frond dot
      ctx.fillStyle = '#3c8553';
      ctx.beginPath();
      ctx.arc(px + size * 0.28, py + size * 0.36, size * 0.08, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'hills': {
      ctx.strokeStyle = 'rgba(202, 192, 166, 0.22)';
      ctx.lineWidth = Math.max(1, 1.2 * s);
      ctx.beginPath();
      ctx.arc(px + size * 0.48, py + size * 0.72, size * 0.3, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px + size * 0.52, py + size * 0.58, size * 0.18, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      break;
    }

    case 'water': {
      const wavePhase = stillMode ? 0 : Math.sin(timeSec * 1.6 + tile.x * 0.7 + tile.y * 0.4) * 1.5 * s;
      ctx.strokeStyle = 'rgba(104, 168, 224, 0.24)';
      ctx.lineWidth = Math.max(1, 1.1 * s);
      ctx.beginPath();
      ctx.moveTo(px + size * 0.18, py + size * 0.38 + wavePhase);
      ctx.quadraticCurveTo(
        px + size * 0.38,
        py + size * 0.3 + wavePhase,
        px + size * 0.54,
        py + size * 0.38 + wavePhase
      );
      ctx.moveTo(px + size * 0.44, py + size * 0.66 - wavePhase);
      ctx.quadraticCurveTo(
        px + size * 0.62,
        py + size * 0.58 - wavePhase,
        px + size * 0.82,
        py + size * 0.66 - wavePhase
      );
      ctx.stroke();
      break;
    }

    case 'ancient_ruins': {
      const visited = Boolean(tile.ruinSite?.visited);
      const pulse = stillMode || visited ? 0 : Math.sin(timeSec * 2.8 + tile.x + tile.y) * 0.16;
      // Weathered stone pillars
      ctx.fillStyle = visited ? 'rgba(140, 136, 132, 0.35)' : 'rgba(216, 198, 162, 0.48)';
      ctx.fillRect(px + size * 0.28, py + size * 0.34, size * 0.1, size * 0.34);
      ctx.fillRect(px + size * 0.62, py + size * 0.38, size * 0.1, size * 0.3);
      ctx.fillRect(px + size * 0.24, py + size * 0.28, size * 0.52, size * 0.08);
      if (!visited) {
        // Active turquoise-gold relic sigil
        ctx.fillStyle = `rgba(212, 154, 53, ${0.72 + pulse})`;
        ctx.beginPath();
        ctx.arc(px + size * 0.5, py + size * 0.56, size * 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(98, 224, 206, ${0.65 + pulse})`;
        ctx.lineWidth = Math.max(1, 1.2 * s);
        ctx.beginPath();
        ctx.arc(px + size * 0.5, py + size * 0.56, size * 0.17, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
  }
}

function drawVillageMarker(
  ctx: CanvasRenderingContext2D,
  village: Village,
  color: string,
  px: number,
  py: number,
  size: number,
  ghost: boolean
): void {
  const cx = px + size * 0.5;
  const cy = py + size * 0.5;
  const hq = village.buildings.headquarters;
  const s = size / BASE_TILE_SIZE;

  ctx.save();
  if (ghost) {
    ctx.globalAlpha = 0.62;
  }

  // Territory banner base halo
  ctx.fillStyle = ghost ? 'rgba(20, 24, 30, 0.7)' : 'rgba(12, 16, 22, 0.78)';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.36, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, (village.isCapital ? 2.4 : 1.8) * s);
  ctx.stroke();

  // Silhouette scales by HQ level: Palisade (1-2), Keep (3-5), Citadel (6+)
  ctx.fillStyle = color;
  if (hq <= 2) {
    // Palisade hut/bastion
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.18, cy + size * 0.14);
    ctx.lineTo(cx - size * 0.18, cy - size * 0.04);
    ctx.lineTo(cx, cy - size * 0.18);
    ctx.lineTo(cx + size * 0.18, cy - size * 0.04);
    ctx.lineTo(cx + size * 0.18, cy + size * 0.14);
    ctx.closePath();
    ctx.fill();
  } else if (hq <= 5) {
    // Stone Keep with battlements
    ctx.fillRect(cx - size * 0.18, cy - size * 0.1, size * 0.36, size * 0.24);
    ctx.fillRect(cx - size * 0.2, cy - size * 0.18, size * 0.1, size * 0.09);
    ctx.fillRect(cx - size * 0.05, cy - size * 0.18, size * 0.1, size * 0.09);
    ctx.fillRect(cx + size * 0.1, cy - size * 0.18, size * 0.1, size * 0.09);
  } else {
    // Citadel spire + flanking towers
    ctx.fillRect(cx - size * 0.22, cy - size * 0.08, size * 0.44, size * 0.22);
    ctx.fillRect(cx - size * 0.22, cy - size * 0.2, size * 0.11, size * 0.14);
    ctx.fillRect(cx + size * 0.11, cy - size * 0.2, size * 0.11, size * 0.14);
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.09, cy - size * 0.08);
    ctx.lineTo(cx, cy - size * 0.26);
    ctx.lineTo(cx + size * 0.09, cy - size * 0.08);
    ctx.closePath();
    ctx.fill();
  }

  // Capital crown glyph
  if (village.isCapital && size >= 24) {
    ctx.fillStyle = '#ece5d6';
    const crownY = py + size * 0.14;
    ctx.beginPath();
    ctx.moveTo(cx - 5 * s, crownY + 4 * s);
    ctx.lineTo(cx - 6 * s, crownY - 2 * s);
    ctx.lineTo(cx - 2 * s, crownY + 1 * s);
    ctx.lineTo(cx, crownY - 4 * s);
    ctx.lineTo(cx + 2 * s, crownY + 1 * s);
    ctx.lineTo(cx + 6 * s, crownY - 2 * s);
    ctx.lineTo(cx + 5 * s, crownY + 4 * s);
    ctx.closePath();
    ctx.fill();
  }

  // Loyalty warning bar when < 100
  if (!ghost && village.loyalty < 100 && size >= 24) {
    const barW = size * 0.56;
    const barH = Math.max(2.5, 3.5 * s);
    const bx = cx - barW / 2;
    const by = py + size * 0.84;
    ctx.fillStyle = 'rgba(12, 16, 22, 0.9)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = village.loyalty <= 35 ? '#dc4a4a' : '#d49a35';
    ctx.fillRect(bx, by, barW * clamp(village.loyalty / 100, 0, 1), barH);
  }

  // Label pill below tile when zoomed in enough
  if (size >= 34) {
    const label = ghost ? `${village.name} ?` : `${village.name} (${hq})`;
    ctx.font = `600 ${Math.round(10 * Math.min(1.25, s))}px var(--font-sans), system-ui, sans-serif`;
    const metrics = ctx.measureText(label);
    const padX = 5 * s;
    const pillW = metrics.width + padX * 2;
    const pillH = 14 * s;
    const lx = cx - pillW / 2;
    const ly = py + size - pillH * 0.35;
    ctx.fillStyle = 'rgba(12, 16, 22, 0.86)';
    ctx.fillRect(lx, ly, pillW, pillH);
    ctx.strokeStyle = 'rgba(226, 217, 198, 0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(lx, ly, pillW, pillH);
    ctx.fillStyle = ghost ? '#9fa6b2' : '#ece5d6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, ly + pillH / 2 + 0.5);
  }

  ctx.restore();
}

function drawGhostSnapshot(
  ctx: CanvasRenderingContext2D,
  name: string | null,
  ownerId: FactionId | null,
  approxLevel: number,
  color: string,
  px: number,
  py: number,
  size: number
): void {
  if (!ownerId) return;
  const cx = px + size * 0.5;
  const cy = py + size * 0.5;
  const s = size / BASE_TILE_SIZE;

  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.fillStyle = 'rgba(16, 20, 26, 0.72)';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.2, 1.5 * s);
  ctx.setLineDash([3, 2]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = color;
  ctx.fillRect(cx - size * 0.12, cy - size * 0.12, size * 0.24, size * 0.24);

  if (size >= 34 && name) {
    const label = `${name} (~${approxLevel})`;
    ctx.font = `500 ${Math.round(9.5 * Math.min(1.2, s))}px system-ui, sans-serif`;
    const metrics = ctx.measureText(label);
    const pillW = metrics.width + 8 * s;
    const pillH = 13 * s;
    ctx.fillStyle = 'rgba(12, 16, 22, 0.8)';
    ctx.fillRect(cx - pillW / 2, py + size - pillH * 0.35, pillW, pillH);
    ctx.fillStyle = '#9fa6b2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, py + size - pillH * 0.35 + pillH / 2);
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
  if (!isPlayer) return getFactionColor(state, march.factionId);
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

  // 1. Render Terrain + Fog-of-War Layer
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
        // Subtle cartographic compass grid ticks inside shroud
        ctx.strokeStyle = 'rgba(226, 217, 198, 0.045)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px, py, tileSize, tileSize);
        if ((tx + ty) % 4 === 0 && tileSize >= 24) {
          const cx = px + tileSize * 0.5;
          const cy = py + tileSize * 0.5;
          ctx.beginPath();
          ctx.moveTo(cx - 3, cy);
          ctx.lineTo(cx + 3, cy);
          ctx.moveTo(cx, cy - 3);
          ctx.lineTo(cx, cy + 3);
          ctx.stroke();
        }
        continue;
      }

      drawTerrainTile(ctx, tile, px, py, tileSize, timeSec, stillMode);

      // Grid hairline
      ctx.strokeStyle = 'rgba(226, 217, 198, 0.075)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, tileSize, tileSize);

      if (vis === 'explored') {
        // Muted slate + warm sepia memory tint
        ctx.fillStyle = 'rgba(11, 15, 22, 0.56)';
        ctx.fillRect(px, py, tileSize + 0.5, tileSize + 0.5);
        ctx.fillStyle = 'rgba(128, 102, 68, 0.1)';
        ctx.fillRect(px, py, tileSize + 0.5, tileSize + 0.5);
      }
    }
  }

  // 2. Continent outer cartographic frame
  const mapPxW = state.mapWidth * tileSize;
  const mapPxH = state.mapHeight * tileSize;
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

      if (vis === 'visible') {
        const tile = state.tiles[idx];
        if (tile.villageId && state.villages[tile.villageId]) {
          const v = state.villages[tile.villageId];
          drawVillageMarker(
            ctx,
            v,
            getFactionColor(state, v.ownerId),
            px,
            py,
            tileSize,
            false
          );
        }
      } else if (vis === 'explored') {
        const mem = state.exploredMemory[`${tx},${ty}`];
        if (mem && mem.villageId && mem.ownerId) {
          drawGhostSnapshot(
            ctx,
            mem.villageName,
            mem.ownerId,
            mem.approxLevel,
            getFactionColor(state, mem.ownerId),
            px,
            py,
            tileSize
          );
        }
      }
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

    // Hostile incoming pulse halo
    if (isHostileIncoming && !stillMode) {
      const pulseR = (8 + Math.sin(timeSec * 6) * 3) * Math.max(0.7, tileSize / BASE_TILE_SIZE);
      ctx.fillStyle = 'rgba(220, 74, 74, 0.25)';
      ctx.beginPath();
      ctx.arc(curX, curY, pulseR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Moving unit diamond banner
    const r = Math.max(4.5, 6 * (tileSize / BASE_TILE_SIZE));
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(curX, curY - r);
    ctx.lineTo(curX + r, curY);
    ctx.lineTo(curX, curY + r);
    ctx.lineTo(curX - r, curY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0c1016';
    ctx.lineWidth = 1.5;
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
