import { describe, expect, it } from 'vitest';
import {
  BASE_TILE_SIZE,
  MAX_ZOOM,
  MIN_ZOOM,
  applyPinchToCamera,
  centerCameraOnTile,
} from '../../src/canvas/mapRenderer';

describe('applyPinchToCamera', () => {
  it('keeps the exact world point under the pinch midpoint pinned while zooming and panning', () => {
    const vw = 800;
    const vh = 600;
    const cam = centerCameraOnTile(11, 11, 1.0);

    const prevMidX = 280;
    const prevMidY = 210;
    const nextMidX = 330;
    const nextMidY = 245;
    const scaleRatio = 1.65;

    const worldBeforeX = cam.panX + (prevMidX - vw / 2) / cam.zoom;
    const worldBeforeY = cam.panY + (prevMidY - vh / 2) / cam.zoom;

    const next = applyPinchToCamera(
      cam,
      prevMidX,
      prevMidY,
      nextMidX,
      nextMidY,
      scaleRatio,
      vw,
      vh,
      24,
      24
    );

    expect(next.zoom).toBeCloseTo(1.65, 5);
    const worldAfterX = next.panX + (nextMidX - vw / 2) / next.zoom;
    const worldAfterY = next.panY + (nextMidY - vh / 2) / next.zoom;
    expect(worldAfterX).toBeCloseTo(worldBeforeX, 5);
    expect(worldAfterY).toBeCloseTo(worldBeforeY, 5);
  });

  it('clamps zoom safely to [MIN_ZOOM, MAX_ZOOM] and ignores non-finite ratios', () => {
    const cam = centerCameraOnTile(11, 11, 1.0);
    const zoomedIn = applyPinchToCamera(cam, 400, 300, 400, 300, 20, 800, 600, 24, 24);
    expect(zoomedIn.zoom).toBe(MAX_ZOOM);

    const zoomedOut = applyPinchToCamera(cam, 400, 300, 400, 300, 0.01, 800, 600, 24, 24);
    expect(zoomedOut.zoom).toBe(MIN_ZOOM);

    const nanSafe = applyPinchToCamera(cam, 400, 300, 400, 300, Number.NaN, 800, 600, 24, 24);
    expect(nanSafe.zoom).toBe(1.0);
    expect(nanSafe.panX).toBeCloseTo(11.5 * BASE_TILE_SIZE, 5);
  });
});
