import { FACTION_PALETTE } from '../engine/constants';
import { getMarchCurrentPosition } from '../engine/simulation';
import type { GameState, TerrainType } from '../engine/types';
import { BASE_TILE_SIZE, type CameraState } from './mapRenderer';

const MINIMAP_TERRAIN_COLORS: Record<TerrainType, string> = {
  plains: '#2d392d',
  forest: '#1f3325',
  clay_basin: '#433126',
  iron_ridge: '#2d3540',
  oasis: '#22443e',
  hills: '#36362f',
  water: '#12283d',
  ancient_ruins: '#3a343b',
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

  // 1. Terrain & Fog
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

      if (vis === 'explored') {
        ctx.fillStyle = 'rgba(10, 14, 20, 0.5)';
        ctx.fillRect(tx * cellW, ty * cellH, Math.ceil(cellW), Math.ceil(cellH));
      }

      // Unvisited ruin dot
      if (tile.terrain === 'ancient_ruins' && tile.ruinSite && !tile.ruinSite.visited) {
        ctx.fillStyle = '#5eead4';
        ctx.fillRect(tx * cellW + cellW * 0.25, ty * cellH + cellH * 0.25, Math.max(2, cellW * 0.5), Math.max(2, cellH * 0.5));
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
        ctx.fillStyle =
          state.factions[ownerId]?.color ?? FACTION_PALETTE[ownerId]?.color ?? '#d49a35';
        ctx.globalAlpha = vis === 'visible' ? 1 : 0.6;
        ctx.fillRect(tx * cellW, ty * cellH, Math.max(3, cellW), Math.max(3, cellH));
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
