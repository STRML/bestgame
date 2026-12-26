import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FACTION_PALETTE,
  TERRAIN_DEFS,
  getMarchCurrentPosition,
  getTileAt,
} from '../engine';
import {
  applyPinchToCamera,
  centerCameraOnTile,
  clampCamera,
  clampZoom,
  prepareHiDpiCanvas,
  renderContinentMap,
  screenToTile,
  zoomCameraAtPoint,
  type CameraState,
} from '../canvas/mapRenderer';
import { minimapPointToTile, renderMinimap } from '../canvas/minimapRenderer';
import { preloadPaintedSprites, subscribePaintedSprites } from '../sprites';
import { useGameStore } from '../state/useGameStore';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CompassIcon,
  MinusIcon,
  PlusIcon,
  RuinIcon,
  ScoutEyeIcon,
  SwordIcon,
  VillageIcon,
} from './Icons';

interface MapWorkspaceProps {
  onOpenMobileInspector: () => void;
}

export function MapWorkspace({ onOpenMobileInspector }: MapWorkspaceProps) {
  const {
    gameState,
    selectedTile,
    selectedVillage,
    preferences,
    announcement,
    setSelectedTile,
    updatePreferences,
  } = useGameStore();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: 800,
    height: 600,
  });
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const mapDimsRef = useRef({ width: gameState.mapWidth, height: gameState.mapHeight });
  mapDimsRef.current = { width: gameState.mapWidth, height: gameState.mapHeight };

  const initialFocus = selectedVillage ?? { x: 11, y: 11 };
  const [camera, setCamera] = useState<CameraState>(() =>
    centerCameraOnTile(initialFocus.x, initialFocus.y, 1.05)
  );
  const cameraRef = useRef<CameraState>(camera);
  cameraRef.current = camera;

  const [hoveredTile, setHoveredTile] = useState<{ x: number; y: number } | null>(
    null
  );
  const [surveyorOpen, setSurveyorOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );
  const [surveyorTab, setSurveyorTab] = useState<'poi' | 'marches'>('poi');
  const [jumpX, setJumpX] = useState<string>(String(initialFocus.x));
  const [jumpY, setJumpY] = useState<string>(String(initialFocus.y));

  // Drag + multi-touch pinch tracking
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    active: boolean;
    hadPinch: boolean;
    lastDist: number;
    lastMidX: number;
    lastMidY: number;
  }>({
    active: false,
    hadPinch: false,
    lastDist: 0,
    lastMidX: 0,
    lastMidY: 0,
  });
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
  });

  // Sync jump inputs when selectedTile changes
  useEffect(() => {
    if (selectedTile) {
      setJumpX(String(selectedTile.x));
      setJumpY(String(selectedTile.y));
    }
  }, [selectedTile]);

  // Measure map viewport via ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Main Canvas + Minimap render loop
  const [paintedEpoch, setPaintedEpoch] = useState(0);
  useEffect(() => {
    preloadPaintedSprites();
    return subscribePaintedSprites(() => setPaintedEpoch(n => n + 1));
  }, []);

  useEffect(() => {
    let rafId = 0;
    const drawFrame = (nowMs: number) => {
      const canvas = canvasRef.current;
      if (canvas && viewport.width > 0 && viewport.height > 0) {
        const ctx = prepareHiDpiCanvas(canvas, viewport.width, viewport.height);
        if (ctx) {
          renderContinentMap(ctx, gameState, viewport.width, viewport.height, {
            camera: cameraRef.current,
            selectedTile,
            hoveredTile,
            showVisionOverlay: preferences.showVisionOverlay,
            stillMode: preferences.stillMode,
            animTimeMs: nowMs,
          });
        }
      }

      const mini = minimapRef.current;
      if (mini) {
        const mCtx = prepareHiDpiCanvas(mini, 132, 132);
        if (mCtx) {
          renderMinimap(
            mCtx,
            gameState,
            132,
            132,
            cameraRef.current,
            viewport.width,
            viewport.height,
            selectedTile
          );
        }
      }

      if (!preferences.stillMode) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    if (preferences.stillMode) {
      drawFrame(0);
    } else {
      rafId = window.requestAnimationFrame(drawFrame);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    gameState,
    viewport,
    camera,
    selectedTile,
    hoveredTile,
    preferences.showVisionOverlay,
    preferences.stillMode,
    paintedEpoch,
  ]);

  const focusTile = useCallback(
    (tx: number, ty: number, openDrawer = false) => {
      const cx = Math.max(0, Math.min(gameState.mapWidth - 1, tx));
      const cy = Math.max(0, Math.min(gameState.mapHeight - 1, ty));
      setSelectedTile({ x: cx, y: cy });
      setCamera((prev) => centerCameraOnTile(cx, cy, prev.zoom));
      if (openDrawer && typeof window !== 'undefined' && window.innerWidth < 900) {
        onOpenMobileInspector();
      }
    },
    [gameState.mapHeight, gameState.mapWidth, onOpenMobileInspector, setSelectedTile]
  );

  // Non-passive wheel (trackpad ctrl+wheel pinch & mouse wheel) + Safari gesture* listeners
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (e: WheelEvent) => {
      // Prevent browser page zoom on macOS/Windows trackpad pinch (ctrlKey) and page scroll over map
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const modeScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 120 : 1;
      const dy = e.deltaY * modeScale;
      if (!Number.isFinite(dy) || dy === 0) return;

      const clampedDy = e.ctrlKey
        ? Math.max(-120, Math.min(120, dy))
        : Math.max(-240, Math.min(240, dy));
      const sensitivity = e.ctrlKey ? 0.01 : 0.0022;
      const factor = Math.exp(-clampedDy * sensitivity);

      const vp = viewportRef.current;
      const dims = mapDimsRef.current;
      setCamera((prev) =>
        zoomCameraAtPoint(
          prev,
          clampZoom(prev.zoom * factor),
          sx,
          sy,
          vp.width,
          vp.height,
          dims.width,
          dims.height
        )
      );
    };

    // Safari trackpad/iOS gesture events (non-standard WebKit API)
    interface WebKitGestureEvent extends Event {
      scale: number;
      clientX?: number;
      clientY?: number;
    }
    let lastGestureScale = 1;

    const onGestureStart = (ev: Event) => {
      ev.preventDefault();
      const ge = ev as WebKitGestureEvent;
      lastGestureScale = Number.isFinite(ge.scale) && ge.scale > 0 ? ge.scale : 1;
    };

    const onGestureChange = (ev: Event) => {
      ev.preventDefault();
      // Skip if 2-pointer touch pinch is already driving zoom (avoids double-zoom on iOS Safari)
      if (activePointersRef.current.size >= 2) return;
      const ge = ev as WebKitGestureEvent;
      const scale = Number.isFinite(ge.scale) && ge.scale > 0 ? ge.scale : 1;
      const ratio = scale / Math.max(0.01, lastGestureScale);
      lastGestureScale = scale;
      if (Math.abs(ratio - 1) < 0.0005) return;

      const rect = canvas.getBoundingClientRect();
      const vp = viewportRef.current;
      const dims = mapDimsRef.current;
      const sx =
        typeof ge.clientX === 'number' && Number.isFinite(ge.clientX)
          ? ge.clientX - rect.left
          : vp.width / 2;
      const sy =
        typeof ge.clientY === 'number' && Number.isFinite(ge.clientY)
          ? ge.clientY - rect.top
          : vp.height / 2;

      setCamera((prev) =>
        zoomCameraAtPoint(
          prev,
          clampZoom(prev.zoom * ratio),
          sx,
          sy,
          vp.width,
          vp.height,
          dims.width,
          dims.height
        )
      );
    };

    const onGestureEnd = (ev: Event) => {
      ev.preventDefault();
      lastGestureScale = 1;
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('gesturestart', onGestureStart, { passive: false });
    canvas.addEventListener('gesturechange', onGestureChange, { passive: false });
    canvas.addEventListener('gestureend', onGestureEnd, { passive: false });
    return () => {
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('gesturestart', onGestureStart);
      canvas.removeEventListener('gesturechange', onGestureChange);
      canvas.removeEventListener('gestureend', onGestureEnd);
    };
  }, []);

  // Pointer handlers on main canvas (single-finger pan + two-finger pinch-to-zoom)
  const getFirstTwoPointers = () => {
    const iter = activePointersRef.current.values();
    const p1 = iter.next().value;
    const p2 = iter.next().value;
    if (!p1 || !p2) return null;
    return [p1, p2] as const;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer events in headless tests
    }

    const pointers = activePointersRef.current;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1) {
      pinchRef.current.active = false;
      pinchRef.current.hadPinch = false;
      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
      };
    } else if (pointers.size >= 2) {
      const pair = getFirstTwoPointers();
      const canvas = canvasRef.current;
      if (pair && canvas) {
        const rect = canvas.getBoundingClientRect();
        const [p1, p2] = pair;
        pinchRef.current = {
          active: true,
          hadPinch: true,
          lastDist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
          lastMidX: (p1.x + p2.x) / 2 - rect.left,
          lastMidY: (p1.y + p2.y) / 2 - rect.top,
        };
      }
      dragRef.current.active = false;
      dragRef.current.moved = true;
      setHoveredTile(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    const pointers = activePointersRef.current;
    if (pointers.has(e.pointerId)) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointers.size >= 2) {
      const pair = getFirstTwoPointers();
      if (pair) {
        const [p1, p2] = pair;
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const midX = (p1.x + p2.x) / 2 - rect.left;
        const midY = (p1.y + p2.y) / 2 - rect.top;

        if (pinchRef.current.active && pinchRef.current.lastDist > 2 && dist > 2) {
          const prevMidX = pinchRef.current.lastMidX;
          const prevMidY = pinchRef.current.lastMidY;
          const ratio = dist / pinchRef.current.lastDist;
          setCamera((prev) =>
            applyPinchToCamera(
              prev,
              prevMidX,
              prevMidY,
              midX,
              midY,
              ratio,
              viewport.width,
              viewport.height,
              gameState.mapWidth,
              gameState.mapHeight
            )
          );
        }

        pinchRef.current = {
          active: true,
          hadPinch: true,
          lastDist: dist,
          lastMidX: midX,
          lastMidY: midY,
        };
      }
      return;
    }

    if (dragRef.current.active && dragRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      const totalDist = Math.hypot(
        e.clientX - dragRef.current.startX,
        e.clientY - dragRef.current.startY
      );
      if (totalDist > 5) {
        dragRef.current.moved = true;
      }
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;

      if (dragRef.current.moved) {
        setCamera((prev) =>
          clampCamera(
            {
              panX: prev.panX - dx / prev.zoom,
              panY: prev.panY - dy / prev.zoom,
              zoom: prev.zoom,
            },
            viewport.width,
            viewport.height,
            gameState.mapWidth,
            gameState.mapHeight
          )
        );
      }
    } else if (e.pointerType !== 'touch') {
      const tile = screenToTile(
        localX,
        localY,
        cameraRef.current,
        viewport.width,
        viewport.height,
        gameState.mapWidth,
        gameState.mapHeight
      );
      setHoveredTile(tile);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pointers = activePointersRef.current;
    const wasTracked = pointers.delete(e.pointerId);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    // If transitioning from 2 fingers down to 1 finger, hand off smoothly to pan without tapping
    if (pointers.size >= 2) {
      const pair = getFirstTwoPointers();
      const canvas = canvasRef.current;
      if (pair && canvas) {
        const rect = canvas.getBoundingClientRect();
        const [p1, p2] = pair;
        pinchRef.current = {
          active: true,
          hadPinch: true,
          lastDist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
          lastMidX: (p1.x + p2.x) / 2 - rect.left,
          lastMidY: (p1.y + p2.y) / 2 - rect.top,
        };
      }
      return;
    }

    if (pointers.size === 1) {
      pinchRef.current.active = false;
      const [remId, remPos] = pointers.entries().next().value as [
        number,
        { x: number; y: number }
      ];
      dragRef.current = {
        active: true,
        pointerId: remId,
        startX: remPos.x,
        startY: remPos.y,
        lastX: remPos.x,
        lastY: remPos.y,
        moved: true,
      };
      return;
    }

    const hadPinch = pinchRef.current.hadPinch;
    pinchRef.current.active = false;
    pinchRef.current.hadPinch = false;

    if (!wasTracked && dragRef.current.pointerId !== e.pointerId) return;
    const wasDrag = dragRef.current.moved;
    dragRef.current.active = false;

    if (!wasDrag && !hadPinch && e.type !== 'pointercancel' && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const tile = screenToTile(
        e.clientX - rect.left,
        e.clientY - rect.top,
        cameraRef.current,
        viewport.width,
        viewport.height,
        gameState.mapWidth,
        gameState.mapHeight
      );
      if (tile) {
        setSelectedTile(tile);
        if (typeof window !== 'undefined' && window.innerWidth < 900) {
          onOpenMobileInspector();
        }
      }
    }
  };

  const handleZoomStep = (mult: number) => {
    setCamera((prev) =>
      zoomCameraAtPoint(
        prev,
        clampZoom(prev.zoom * mult),
        viewport.width / 2,
        viewport.height / 2,
        viewport.width,
        viewport.height,
        gameState.mapWidth,
        gameState.mapHeight
      )
    );
  };

  const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const tile = minimapPointToTile(
      e.clientX - rect.left,
      e.clientY - rect.top,
      rect.width,
      rect.height,
      gameState.mapWidth,
      gameState.mapHeight
    );
    focusTile(tile.x, tile.y, false);
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const x = Number.parseInt(jumpX, 10);
    const y = Number.parseInt(jumpY, 10);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    focusTile(x, y, true);
  };

  // Discovered Points of Interest for Surveyor panel
  const surveyorPoints = useMemo(() => {
    const items: {
      key: string;
      kind: 'player' | 'ruin' | 'hostile';
      label: string;
      sub: string;
      x: number;
      y: number;
      color: string;
      distance: number;
    }[] = [];

    const originX = selectedVillage?.x ?? 11;
    const originY = selectedVillage?.y ?? 11;

    for (let y = 0; y < gameState.mapHeight; y++) {
      for (let x = 0; x < gameState.mapWidth; x++) {
        const idx = y * gameState.mapWidth + x;
        const vis = gameState.visibility[idx];
        if (vis === 'unexplored') continue;
        const tile = gameState.tiles[idx];
        const dist = Math.hypot(x - originX, y - originY);

        if (vis === 'visible' && tile.villageId && gameState.villages[tile.villageId]) {
          const v = gameState.villages[tile.villageId];
          const faction = gameState.factions[v.ownerId];
          items.push({
            key: `v_${v.id}`,
            kind: v.ownerId === gameState.playerFactionId ? 'player' : 'hostile',
            label: v.name,
            sub: `${faction?.name ?? v.ownerId} | Lv${v.buildings.headquarters}`,
            x,
            y,
            color: faction?.color ?? FACTION_PALETTE[v.ownerId]?.color ?? '#d49a35',
            distance: dist,
          });
        } else if (vis === 'explored') {
          const mem = gameState.exploredMemory[`${x},${y}`];
          if (mem?.villageId && mem.ownerId) {
            const faction = gameState.factions[mem.ownerId];
            items.push({
              key: `mem_${x}_${y}`,
              kind: mem.ownerId === gameState.playerFactionId ? 'player' : 'hostile',
              label: mem.villageName ?? 'Settlement',
              sub: `${faction?.name ?? mem.ownerId} (Memory T${mem.lastSeenTick})`,
              x,
              y,
              color: faction?.color ?? '#9fa6b2',
              distance: dist,
            });
          }
        }

        if (tile.terrain === 'ancient_ruins' && tile.ruinSite && !tile.ruinSite.visited) {
          items.push({
            key: `ruin_${x}_${y}`,
            kind: 'ruin',
            label: tile.ruinSite.name,
            sub: 'Unexplored Ancient Ruins',
            x,
            y,
            color: '#5eead4',
            distance: dist,
          });
        }
      }
    }

    items.sort((a, b) => {
      const rank = (k: typeof a.kind) => (k === 'player' ? 0 : k === 'ruin' ? 1 : 2);
      const rDiff = rank(a.kind) - rank(b.kind);
      if (rDiff !== 0) return rDiff;
      return a.distance - b.distance;
    });

    return items;
  }, [gameState, selectedVillage]);

  const activePlayerMarches = useMemo(() => {
    return gameState.marches.filter(
      (m) => m.factionId === gameState.playerFactionId
    );
  }, [gameState.marches, gameState.playerFactionId]);

  const hoveredInfo = useMemo(() => {
    if (!hoveredTile) return null;
    const idx = hoveredTile.y * gameState.mapWidth + hoveredTile.x;
    const vis = gameState.visibility[idx];
    const tile = getTileAt(gameState, hoveredTile.x, hoveredTile.y);
    if (!tile) return null;
    if (vis === 'unexplored') {
      return {
        coords: `(${hoveredTile.x}, ${hoveredTile.y})`,
        title: 'Unexplored Frontier',
        detail: 'Dispatch Scouts or Settlers to reveal.',
      };
    }
    const terrainName = TERRAIN_DEFS[tile.terrain].name;
    if (vis === 'visible' && tile.villageId && gameState.villages[tile.villageId]) {
      const v = gameState.villages[tile.villageId];
      const fac = gameState.factions[v.ownerId];
      return {
        coords: `(${hoveredTile.x}, ${hoveredTile.y})`,
        title: `${v.name} (Lv${v.buildings.headquarters})`,
        detail: `${fac?.name ?? v.ownerId} | ${terrainName}`,
      };
    }
    if (tile.terrain === 'ancient_ruins' && tile.ruinSite) {
      return {
        coords: `(${hoveredTile.x}, ${hoveredTile.y})`,
        title: tile.ruinSite.name,
        detail: tile.ruinSite.visited ? 'Looted Ruins' : 'Unclaimed Expedition Site',
      };
    }
    return {
      coords: `(${hoveredTile.x}, ${hoveredTile.y})`,
      title: terrainName,
      detail: vis === 'explored' ? 'Explored Memory' : 'Visible Terrain',
    };
  }, [gameState, hoveredTile]);

  return (
    <div
      ref={containerRef}
      className="relative flex-1 min-w-0 min-h-0 h-full overflow-hidden bg-[#080b10]"
    >
      <canvas
        ref={canvasRef}
        aria-label="24 by 24 Tactical Continent Map"
        data-zoom={Math.round(camera.zoom * 100)}
        className="map-canvas block w-full h-full cursor-grab active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => setHoveredTile(null)}
      />

      {/* Screen-reader live state narration */}
      <div aria-live="polite" className="sr-only-live">
        {announcement}
      </div>

      {/* Top-Left: Compact Collapsible Surveyor Quick-Jump */}
      <div className="absolute top-2.5 left-2.5 z-10 flex flex-col gap-1.5 max-w-[calc(100%-1.25rem)] sm:max-w-[270px]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSurveyorOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-[rgba(226,217,198,0.2)] bg-[#131923]/92 px-2.5 py-1.5 text-xs font-semibold text-[#ece5d6] shadow-lg backdrop-blur-sm hover:border-[rgba(212,154,53,0.5)] transition"
          >
            <CompassIcon size={14} className="text-[#d49a35]" />
            <span>Surveyor</span>
            <span className="font-mono tabular-nums text-[10px] text-[#9fa6b2]">
              ({surveyorPoints.length})
            </span>
            {surveyorOpen ? (
              <ChevronLeftIcon size={12} className="text-[#9fa6b2]" />
            ) : (
              <ChevronRightIcon size={12} className="text-[#9fa6b2]" />
            )}
          </button>

          {selectedTile && (
            <button
              type="button"
              onClick={onOpenMobileInspector}
              className="min-[900px]:hidden inline-flex items-center gap-1 rounded-[6px] border border-[rgba(212,154,53,0.55)] bg-[#1a2230]/95 px-2.5 py-1.5 text-xs font-semibold text-[#d49a35] shadow-lg"
            >
              <span>Inspect ({selectedTile.x},{selectedTile.y})</span>
            </button>
          )}
        </div>

        {surveyorOpen && (
          <div className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923]/92 backdrop-blur-sm shadow-xl overflow-hidden w-[250px] sm:w-[264px]">
            {/* Coordinate Jump Form */}
            <form
              onSubmit={handleJumpSubmit}
              className="flex items-center gap-1 p-2 border-b border-[rgba(226,217,198,0.1)] bg-[#0c1016]/50"
            >
              <label className="sr-only" htmlFor="jump-x">
                Coordinate X
              </label>
              <input
                id="jump-x"
                type="number"
                min={0}
                max={gameState.mapWidth - 1}
                value={jumpX}
                onChange={(e) => setJumpX(e.target.value)}
                aria-label="Jump X coordinate"
                className="w-12 rounded-[4px] border border-[rgba(226,217,198,0.16)] bg-[#1a2230] px-1.5 py-1 font-mono tabular-nums text-xs text-[#ece5d6]"
              />
              <span className="text-[#6c7482] font-mono text-xs">,</span>
              <label className="sr-only" htmlFor="jump-y">
                Coordinate Y
              </label>
              <input
                id="jump-y"
                type="number"
                min={0}
                max={gameState.mapHeight - 1}
                value={jumpY}
                onChange={(e) => setJumpY(e.target.value)}
                aria-label="Jump Y coordinate"
                className="w-12 rounded-[4px] border border-[rgba(226,217,198,0.16)] bg-[#1a2230] px-1.5 py-1 font-mono tabular-nums text-xs text-[#ece5d6]"
              />
              <button
                type="submit"
                className="ml-auto rounded-[4px] bg-[#1a2230] border border-[rgba(212,154,53,0.4)] px-2.5 py-1 text-[11px] font-semibold text-[#d49a35] hover:bg-[rgba(212,154,53,0.16)] transition"
              >
                Jump
              </button>
            </form>

            {/* Surveyor Tabs */}
            <div className="grid grid-cols-2 border-b border-[rgba(226,217,198,0.1)] text-[11px]">
              <button
                type="button"
                onClick={() => setSurveyorTab('poi')}
                className={`py-1.5 font-medium transition ${
                  surveyorTab === 'poi'
                    ? 'bg-[#1a2230] text-[#ece5d6] border-b-2 border-[#d49a35]'
                    : 'text-[#9fa6b2] hover:text-[#ece5d6]'
                }`}
              >
                Points ({surveyorPoints.length})
              </button>
              <button
                type="button"
                onClick={() => setSurveyorTab('marches')}
                className={`py-1.5 font-medium transition ${
                  surveyorTab === 'marches'
                    ? 'bg-[#1a2230] text-[#ece5d6] border-b-2 border-[#d49a35]'
                    : 'text-[#9fa6b2] hover:text-[#ece5d6]'
                }`}
              >
                Marches ({activePlayerMarches.length})
              </button>
            </div>

            <div className="max-h-48 sm:max-h-60 overflow-y-auto divide-y divide-[rgba(226,217,198,0.08)]">
              {surveyorTab === 'poi' ? (
                surveyorPoints.map((pt) => {
                  const isSelected =
                    selectedTile?.x === pt.x && selectedTile?.y === pt.y;
                  return (
                    <button
                      key={pt.key}
                      type="button"
                      onClick={() => focusTile(pt.x, pt.y, true)}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-left transition ${
                        isSelected
                          ? 'bg-[rgba(212,154,53,0.16)]'
                          : 'hover:bg-[#1a2230]/80'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: pt.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1 text-xs font-medium text-[#ece5d6]">
                          <span className="truncate flex items-center gap-1">
                            {pt.kind === 'ruin' && (
                              <RuinIcon size={11} className="text-[#5eead4] shrink-0" />
                            )}
                            {pt.kind === 'player' && (
                              <VillageIcon size={11} className="text-[#d49a35] shrink-0" />
                            )}
                            {pt.kind === 'hostile' && (
                              <SwordIcon size={11} className="text-[#dc4a4a] shrink-0" />
                            )}
                            <span className="truncate">{pt.label}</span>
                          </span>
                          <span className="font-mono tabular-nums text-[10px] text-[#9fa6b2] shrink-0">
                            ({pt.x},{pt.y})
                          </span>
                        </div>
                        <div className="text-[10px] text-[#9fa6b2] truncate">
                          {pt.sub}
                        </div>
                      </div>
                    </button>
                  );
                })
              ) : activePlayerMarches.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-[#9fa6b2]">
                  No active Crownlands marches.
                </div>
              ) : (
                activePlayerMarches.map((m) => {
                  const eta =
                    m.phase === 'outbound'
                      ? Math.max(0, m.arrivalTick - gameState.tick)
                      : Math.max(0, m.returnTick - gameState.tick);
                  const pos = getMarchCurrentPosition(gameState, m);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        focusTile(
                          m.phase === 'outbound' ? m.targetX : Math.round(pos.x),
                          m.phase === 'outbound' ? m.targetY : Math.round(pos.y),
                          true
                        )
                      }
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-[#1a2230]/80 transition"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#ece5d6] capitalize truncate">
                          {m.mission} ({m.phase})
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-[#9fa6b2]">
                          Target ({m.targetX},{m.targetY})
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-[#d49a35] shrink-0">
                        {eta}t
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Top-Right: Map Controls (Zoom, Center, Vision) */}
      <div className="absolute top-2.5 right-2.5 z-10 flex flex-col gap-1">
        <div className="flex flex-col rounded-[6px] border border-[rgba(226,217,198,0.18)] bg-[#131923]/92 backdrop-blur-sm overflow-hidden shadow-lg">
          <button
            type="button"
            onClick={() => handleZoomStep(1.22)}
            title="Zoom In"
            aria-label="Zoom In"
            className="p-2 text-[#ece5d6] hover:bg-[#1a2230] border-b border-[rgba(226,217,198,0.1)]"
          >
            <PlusIcon size={14} />
          </button>
          <button
            type="button"
            onClick={() => handleZoomStep(0.82)}
            title="Zoom Out"
            aria-label="Zoom Out"
            className="p-2 text-[#ece5d6] hover:bg-[#1a2230] border-b border-[rgba(226,217,198,0.1)]"
          >
            <MinusIcon size={14} />
          </button>
          <button
            type="button"
            onClick={() =>
              selectedVillage
                ? focusTile(selectedVillage.x, selectedVillage.y, false)
                : focusTile(11, 11, false)
            }
            title="Center on Active Village"
            aria-label="Center on Active Village"
            className="p-2 text-[#d49a35] hover:bg-[#1a2230] border-b border-[rgba(226,217,198,0.1)]"
          >
            <CompassIcon size={14} />
          </button>
          <button
            type="button"
            onClick={() =>
              updatePreferences({
                showVisionOverlay: !preferences.showVisionOverlay,
              })
            }
            title="Toggle Vision Radius Overlay"
            aria-label="Toggle Vision Radius Overlay"
            aria-pressed={preferences.showVisionOverlay}
            className={`p-2 transition ${
              preferences.showVisionOverlay
                ? 'text-[#d49a35] bg-[rgba(212,154,53,0.14)]'
                : 'text-[#9fa6b2] hover:bg-[#1a2230]'
            }`}
          >
            <ScoutEyeIcon size={14} />
          </button>
        </div>
      </div>

      {/* Bottom-Left: Hover Tooltip */}
      {hoveredInfo && (
        <div className="pointer-events-none hidden sm:flex items-center gap-2.5 absolute bottom-3 left-3 z-10 rounded-[6px] border border-[rgba(226,217,198,0.18)] bg-[#131923]/92 px-3 py-1.5 shadow-lg backdrop-blur-sm">
          <span className="font-mono tabular-nums text-xs font-semibold text-[#d49a35]">
            {hoveredInfo.coords}
          </span>
          <div className="text-xs">
            <span className="font-semibold text-[#ece5d6]">{hoveredInfo.title}</span>
            <span className="text-[#9fa6b2] ml-2">{hoveredInfo.detail}</span>
          </div>
        </div>
      )}

      {/* Bottom-Right: Minimap Card */}
      <div className="hidden sm:block absolute bottom-3 right-3 z-10 rounded-[8px] border border-[rgba(226,217,198,0.22)] bg-[#0c1016]/95 p-1.5 shadow-xl">
        <canvas
          ref={minimapRef}
          width={132}
          height={132}
          aria-label="Continent Minimap"
          onClick={handleMinimapClick}
          className="block w-[132px] h-[132px] rounded-[4px] cursor-crosshair"
        />
        <div className="mt-1 flex items-center justify-between px-0.5 text-[10px] font-mono tabular-nums text-[#9fa6b2]">
          <span>24x24</span>
          <span>{Math.round(camera.zoom * 100)}%</span>
        </div>
      </div>
    </div>
  );
}
