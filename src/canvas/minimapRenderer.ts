import { FACTION_PALETTE } from '../engine/constants';
import { getMarchCurrentPosition } from '../engine/simulation';
import type { GameState, TerrainType } from '../engine/types';
import { BASE_TILE_SIZE, type CameraState } from './mapRenderer';
import { getBlendedTerrainCanvas, getFogOverlayCanvas } from './terrainBlender';

const MINIMAP_TERRAIN_COLORS: Record<TerrainType, string> = {
  plains: '#6f7c42',
  forest: '#3d5a30',
  clay_basin: '#9c7048',
  iron_ridge: '#78705e',
  oasis: '#49868c',
  hills: '#80844a',
  water: '#467c96',
  ancient_ruins: '#8c866e',
};

export function minimapPointToTile(
  pointX: number,
  pointY: number,
  canvasWidth: number,
  canvasHeight: number,
  mapWidth = 24,
  mapHeight = 24
): { x: number; y: number } {
  const tx = Math.floor((pointX / Math.max(1, canvasWidth)) * mapWidth);
  const ty = Math.floor((pointY / Math.max(1, canvasHeight)) * mapHeight);
  return {
    x: Math.max(0, Math.min(mapWidth - 1, tx)),
    y: Math.max(0, Math.min(mapHeight - 1, ty)),
  };
}

export function renderMinimap(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  width: number,
  height: number,
  camera: CameraState,
  mainViewportWidth: number,
  mainViewportHeight: number,
  selectedTile: { x: number; y: number } | null
): void {
  const cellW = width / state.mapWidth;
  const cellH = height / state.mapHeight;

  ctx.fillStyle = '#090d13';
  ctx.fillRect(0, 0, width, height);

  // 1. Terrain & Fog (reuse the blended continent canvas + smooth fog when decoded for visual unity)
  const blendedTerrain = getBlendedTerrainCanvas(state);
  const fogOverlay = getFogOverlayCanvas(state);

  if (blendedTerrain) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(blendedTerrain, 0, 0, width, height);
    if (fogOverlay) {
      ctx.drawImage(fogOverlay, 0, 0, width, height);
    }
  } else {
    for (let ty = 0; ty < state.mapHeight; ty++) {
      for (let tx = 0; tx < state.mapWidth; tx++) {
        const idx = ty * state.mapWidth + tx;
        const vis = state.visibility[idx];
        if (vis === 'unexplored') {
          ctx.fillStyle = '#0b0f16';
          ctx.fillRect(tx * cellW, ty * cellH, Math.ceil(cellW), Math.ceil(cellH));
          continue;
        }
        const tile = state.tiles[idx];
        ctx.fillStyle = MINIMAP_TERRAIN_COLORS[tile.terrain];
        ctx.fillRect(tx * cellW, ty * cellH, Math.ceil(cellW), Math.ceil(cellH));

        if (!fogOverlay && vis === 'explored') {
          ctx.fillStyle = 'rgba(10, 14, 20, 0.5)';
          ctx.fillRect(tx * cellW, ty * cellH, Math.ceil(cellW), Math.ceil(cellH));
        }
      }
    }
    if (fogOverlay) {
      ctx.drawImage(fogOverlay, 0, 0, width, height);
    }
  }

  // Unvisited ruin beacons
  for (let ty = 0; ty < state.mapHeight; ty++) {
    for (let tx = 0; tx < state.mapWidth; tx++) {
      const idx = ty * state.mapWidth + tx;
      if (state.visibility[idx] === 'unexplored') continue;
      const tile = state.tiles[idx];
      if (tile.terrain === 'ancient_ruins' && tile.ruinSite && !tile.ruinSite.visited) {
        const rx = tx * cellW + cellW * 0.2;
        const ry = ty * cellH + cellH * 0.2;
        const rw = Math.max(2.5, cellW * 0.6);
        const rh = Math.max(2.5, cellH * 0.6);
        ctx.fillStyle = '#090d13';
        ctx.fillRect(rx - 0.75, ry - 0.75, rw + 1.5, rh + 1.5);
        ctx.fillStyle = '#5eead4';
        ctx.fillRect(rx, ry, rw, rh);
      }
    }
  }

  // 2. Villages (visible + explored snapshots)
  for (let ty = 0; ty < state.mapHeight; ty++) {
    for (let tx = 0; tx < state.mapWidth; tx++) {
      const idx = ty * state.mapWidth + tx;
      const vis = state.visibility[idx];
      if (vis === 'unexplored') continue;

      let ownerId = null;
      if (vis === 'visible') {
        const vId = state.tiles[idx].villageId;
        if (vId && state.villages[vId]) {
          ownerId = state.villages[vId].ownerId;
        }
      } else {
        const mem = state.exploredMemory[`${tx},${ty}`];
        ownerId = mem?.ownerId ?? null;
      }

      if (ownerId) {
        const vx = tx * cellW;
        const vy = ty * cellH;
        const vw = Math.max(3.5, cellW);
        const vh = Math.max(3.5, cellH);
        ctx.globalAlpha = vis === 'visible' ? 1 : 0.65;
        ctx.fillStyle = '#090d13';
        ctx.fillRect(vx - 0.75, vy - 0.75, vw + 1.5, vh + 1.5);
        ctx.fillStyle =
          state.factions[ownerId]?.color ?? FACTION_PALETTE[ownerId]?.color ?? '#d49a35';
        ctx.fillRect(vx, vy, vw, vh);
        ctx.globalAlpha = 1;
      }
    }
  }

  // 3. Player marches
  for (const m of state.marches) {
    if (m.factionId !== state.playerFactionId) continue;
    const pos = getMarchCurrentPosition(state, m);
    ctx.fillStyle = '#ece5d6';
    ctx.beginPath();
    ctx.arc((pos.x + 0.5) * cellW, (pos.y + 0.5) * cellH, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Selected tile marker
  if (selectedTile) {
    ctx.strokeStyle = '#d49a35';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      selectedTile.x * cellW - 0.5,
      selectedTile.y * cellH - 0.5,
      cellW + 1,
      cellH + 1
    );
  }

  // 5. Main camera viewport rectangle
  if (mainViewportWidth > 0 && mainViewportHeight > 0) {
    const worldW = state.mapWidth * BASE_TILE_SIZE;
    const worldH = state.mapHeight * BASE_TILE_SIZE;
    const viewWorldW = mainViewportWidth / camera.zoom;
    const viewWorldH = mainViewportHeight / camera.zoom;
    const left = ((camera.panX - viewWorldW / 2) / worldW) * width;
    const top = ((camera.panY - viewWorldH / 2) / worldH) * height;
    const rectW = (viewWorldW / worldW) * width;
    const rectH = (viewWorldH / worldH) * height;

    ctx.strokeStyle = 'rgba(236, 229, 214, 0.78)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(left, top, rectW, rectH);
  }
}
