import type { TerrainType } from '../engine/types';
import { Pixels, gold, ink, leaves, light, slate, stone, wood } from './pixelDraw';

export interface TerrainSprite {
  kind: 'terrain';
  id: TerrainType;
  variant: number;
  frame?: number;
  visited?: boolean;
}

const ground: Record<TerrainType, number[]> = {
  plains: [0x263b30, 0x334b35, 0x3b5338, 0x4a603e],
  forest: [0x142b2a, 0x1e382e, 0x284434, 0x325039],
  hills: [0x313830, 0x414934, 0x515339, 0x5c6241],
  iron_ridge: [0x222b37, 0x2c3440, 0x333e47, 0x424d53],
  clay_basin: [0x402c2c, 0x53372d, 0x634031, 0x754633],
  water: [0x101e38, 0x142943, 0x173451, 0x20405a],
  oasis: [0x36412f, 0x494e33, 0x635a39, 0x77643b],
  ancient_ruins: [0x242934, 0x2f3438, 0x3d4141, 0x454a43],
};

function underpaint(p: Pixels, colors: number[]) {
  p.rect(0, 0, 32, 32, colors[1]);
  for (let i = 0; i < 36; i++) {
    p.oval(4 + p.random(24), 2 + p.random(28), 2 + p.random(3), 1 + p.random(2), colors[p.random(3)]);
  }
  for (let i = 0; i < 135; i++) {
    const x = p.random(32), y = p.random(32);
    if ((x + y) % 2) p.dot(x, y, colors[p.random(4)]);
  }
}

function tuft(p: Pixels, x: number, y: number, glint: number) {
  p.rect(x - 1, y, 4, 1, 0x25332a);
  p.dot(x - 1, y - 1, leaves[2]);
  p.dot(x, y - 2, glint);
  p.dot(x + 1, y - 1, leaves[3]);
}

function meadow(p: Pixels, v: number) {
  for (let y = 0; y < 32; y++) {
    if ((v === 0 && y > 18) || (v === 1 && y < 9)) continue;
    const x = 14 + Math.round(7 * Math.sin(y / 7 + v * 2));
    p.rect(x, y, 3, 1, 0x50593a);
    p.dot(x + p.random(3), y, 0x686141);
    if (y % 3) p.dot(x + 3, y, 0x414f36);
  }
  for (let i = 0; i < 15; i++) {
    const x = 1 + p.random(29), y = 2 + p.random(30);
    tuft(p, x, y, i % 2 ? 0x80904c : 0x627b47);
    if (i % 4 === 0) {
      p.dot(x + 1, y - 2, i % 8 ? 0xd7bc65 : 0xc5cf99);
      p.dot(x - 1, y - 2, 0x879853);
    }
  }
}

function forest(p: Pixels, v: number) {
  for (const [i, x] of [6, 16, 25, 11, 21, 5, 16, 26].entries()) {
    const y = (i < 3 ? 14 : i < 5 ? 21 : 28) + p.random(3);
    p.oval(x, y, 5, 1, leaves[0]);
    p.rect(x - 1, y - 6, 3, 7, 0x1e2020);
    p.rect(x, y - 4, 1, 4, wood[2]);
    if ((i + v) % 3 === 0) {
      for (const [dx, dy] of [[0, -6], [2, -7], [-2, -7], [0, -10]]) {
        p.oval(x + dx, y + dy, 3, 3, leaves[0]);
        p.oval(x + dx, y + dy - 1, 3, 2, dx > 0 ? leaves[1] : 0x42643b);
        p.rect(x + dx - 2, y + dy - 2, 3, 1, 0x74924c);
        p.dot(x + dx - 1, y + dy - 3, 0x99ac58);
      }
    } else {
      for (let k = 0; k < 3; k++) {
        const b = y - 3 - k * 3, w = 5 - k;
        p.poly(0x102727, [x - w, b], [x, b - 5], [x + w, b], [x, b + 1]);
        p.poly(i % 2 ? 0x245241 : 0x27604b, [x - w, b - 1], [x, b - 6], [x + 2, b - 1]);
        p.line(x - w + 1, b - 2, x, b - 6, i % 2 ? 0x51804e : 0x69945e);
        p.dot(x - 1, b - 2, 0x51804e);
      }
      p.dot(x, y - 14, 0xabc27a);
    }
  }
}

function clay(p: Pixels, v: number) {
  for (const [x, y, r] of [[11 + v * 4, 10, 10], [16, 19, 14], [13 + v * 3, 24, 10]]) {
    p.oval(x, y, r, 6, 0x39252a);
    p.oval(x, y - 1, r, 6, 0x8d4934);
    p.oval(x, y - 3, r, 5, 0xc26d42);
    p.oval(x, y - 4, r - 1, 4, 0xe09455);
    p.oval(x + 1, y - 3, r - 2, 4, 0x723932);
    p.oval(x, y - 2, r - 4, 2, 0xb66a39);
    p.rect(x - 3, y - 2, 5, 1, 0xe6a855);
    p.dot(x + 3, y - 3, light);
    p.rect(x - 6, y - 1, 3, 1, 0xc07a3e);
    p.line(x - r + 1, y - 1, x - r + 4, y + 2, 0x773d33);
    p.rect(x + 2, y + 1, 3, 1, 0xd87b4b);
    for (let i = 0; i < 4; i++) p.dot(x - 5 + p.random(10), y + 3, 0xac5939);
  }
  for (const x of [4, 7, 24, 27]) {
    const y = x < 10 ? 27 : 17;
    p.line(x, y, x - 1, y - 5, 0x939250);
    p.rect(x - 1, y - 6, 1, 2, 0xf0be64);
    tuft(p, x, y, leaves[3]);
  }
}

function peak(p: Pixels, x: number, y: number, w: number, h: number) {
  const top = y - h;
  p.poly(ink, [x - w, y], [x - 3, top + 4], [x, top], [x + w, y], [x, y + 2]);
  p.poly(0x344961, [x, top + 1], [x + w - 1, y], [x - 2, y + 1]);
  p.poly(0x698197, [x - w + 1, y - 1], [x, top], [x - 1, y - 6], [x + 1, y - 4], [x - 4, y]);
  p.poly(0x97adba, [x, top], [x - 3, top + 5], [x - 5, y - 4], [x - 2, top + 6]);
  p.poly(0x233345, [x + 2, top + 6], [x + w - 2, y], [x + 4, y - 1]);
  p.line(x, top, x - 3, top + 5, slate[4]);
  p.line(x, top + 1, x + 2, top + 5, slate[3]);
  p.line(x + 1, y - 4, x + 4, y - 7, 0x93b7ca);
  p.rect(x + 3, y - 7, 2, 1, 0xedffff);
  p.dot(x + 3, y - 8, slate[3]);
}

function ridge(p: Pixels, v: number) {
  peak(p, 20 + v, 22, 9, 18 - v * 2);
  peak(p, 11 + v, 25, 11, 17 + v * 3);
  peak(p, 22 - v, 28, 8, 12);
  for (let i = 0; i < 8; i++) p.rect(2 + p.random(26), 27 + p.random(4), 2, 1, slate[1]);
}

function hills(p: Pixels, v: number) {
  for (const [x, y, w] of [[10 + 5 * v, 12, 10], [20 - v, 19, 11], [12 + v, 25, 12]]) {
    for (let k = 0; k < 3; k++) {
      const r = w - k * 3, b = y - k * 3;
      p.oval(x, b + 1, r, 4, 0x30302c);
      p.oval(x, b, r, 4, 0x655036);
      p.oval(x, b - 2, r, 4, 0x606d3d);
      p.oval(x - 2, b - 3, r - 2, 3, 0x899449);
      p.rect(x - 3, b - 6, 4, 1, 0xb9b865);
      for (let i = 0; i < r; i++) {
        const dx = p.random(r * 2 - 3) - r + 2;
        p.dot(x + dx, b - 3 + p.random(3), dx > 0 ? 0x525939 : 0x9d9d4f);
      }
    }
  }
  for (const x of [5, 10, 24, 28]) {
    const y = 25 + p.random(5);
    p.oval(x, y, 3, 2, stone[0]);
    p.oval(x - 1, y - 1, 2, 1, stone[2]);
    p.rect(x - 2, y - 2, 2, 1, stone[3]);
    tuft(p, x - 2, y + 1, leaves[4]);
  }
}

function waves(p: Pixels, v: number, frame: number) {
  for (let j = 0; j < 6; j++) {
    const phase = j * 7 + v * 5 + frame * 2;
    for (let x = 0; x < 32; x++) {
      const t = (x + phase) % 16;
      const y = 2 + j * 5 + Math.round(Math.sin(t * Math.PI / 8) * 1.5);
      p.dot(x, y + 1, t >= 9 ? 0x2d5c79 : 0x193957);
      p.dot(x, y, t >= 9 && t <= 13 ? 0x4d88a2 : 0x22496b);
      if (t >= 11 && t <= 13 && (j + x + frame) % 5 < 3) p.dot(x, y, 0x9dcccf);
      if (t === 9) p.dot(x, y - 1, 0x598caa);
    }
  }
}

function oasis(p: Pixels, v: number, frame: number) {
  p.oval(16, 19, 15, 10, 0x8c6b3b);
  p.oval(16, 18, 14, 10, 0xd4aa61);
  p.oval(15, 17, 13, 9, 0xf1cc80);
  p.oval(16, 17, 12, 8, 0x6ae1c4);
  p.oval(16, 16, 11, 7, 0x219594);
  p.oval(15, 15, 8, 5, 0x12626d);
  for (let i = 0; i < 8; i++) {
    p.rect(9 + (i * 7 + frame * 2) % 12, 13 + i, 2 + i % 3, 1, i % 3 ? 0x64cfc0 : 0xd4ffde);
  }
  for (const [x, y, d] of [[7 + v, 7, 1], [23 + v, 12, -1]]) {
    p.oval(x - d * 3, y + 13, 3, 1, 0x35432c);
    p.line(x, y, x - d * 3, y + 14, wood[0]);
    p.line(x + 1, y, x + 1 - d * 3, y + 13, wood[3]);
    for (const side of [-1, 1]) {
      for (const k of [-1, 1]) {
        p.poly(leaves[1], [x, y], [x + side * 4, y + k * 3 - 1], [x + side * 6, y + k * 3 + 2], [x + side * 2, y + k * 3 + 1]);
        p.line(x, y - 1, x + side * 4, y + k * 3 - 1, k === 1 ? leaves[3] : leaves[4]);
        p.line(x + side * 4, y + k * 3 - 1, x + side * 6, y + k * 3 + 2, leaves[2]);
        p.line(x + side * 2, y + k * 3, x + side * 3, y + k * 3 + 3, leaves[2]);
      }
    }
    p.rect(x - 1, y + 1, 2, 2, wood[3]);
    tuft(p, x, y + 15, leaves[4]);
  }
}

function ruins(p: Pixels, v: number, frame: number, visited: boolean) {
  const marble = visited ? [0x222530, 0x33353f, 0x47474c, 0x626261, 0x86827a] : stone;
  p.oval(16, 25, 14, 5, 0x20252c);
  for (let i = 0; i < 3; i++) {
    p.rect(3 + i, 27 - 2 * i, 26 - i * 2, 2, marble[1]);
    p.rect(3 + i, 27 - 2 * i, 26 - i * 2, 1, marble[3]);
  }
  for (const x of [6, 21]) {
    const top = x === 6 ? 9 : 11 + v * 3;
    p.rect(x, top, 5, 23 - top, marble[2]);
    p.rect(x + 1, top, 1, 23 - top, marble[4]);
    p.rect(x + 4, top, 1, 23 - top, marble[1]);
    p.rect(x - 1, top - 1, 7, 2, marble[3]);
    p.rect(x - 1, 22, 7, 1, marble[3]);
    p.line(x + 1, top + 1, x + 3, top + 4, marble[1]);
    for (let i = 0; i < 5; i++) p.rect(x - 1 + i, top, 1, p.random(4) + 1, leaves[1 + i % 2]);
    tuft(p, x + 2, 26, leaves[3]);
  }
  p.poly(marble[2], [3, 8], [16, 2], [20, 5], [16, 5], [18, 8]);
  p.line(3, 8, 16, 2, marble[4]);
  p.rect(3, 8, 16, 1, marble[3]);
  p.line(8, 7, 14, 4, marble[1]);
  p.rect(12, 6, 4, 1, marble[3]);
  p.rect(5, 8, 2, 4, leaves[2]);
  p.rect(20, 27, 6, 2, marble[2]);
  if (visited) return;
  const halo = [0x248581, 0x51c6b2, 0x97ffe0][frame];
  p.oval(16, 16, 5, 6, 0x194144);
  for (const d of [-1, 1]) {
    p.line(16, 10, 16 + d * 5, 16, halo);
    p.line(16 + d * 5, 16, 16, 22, halo);
    p.dot(16 + d * 4, 12 + frame * 3, light);
  }
  p.poly(gold, [16, 12], [18, 16], [16, 20], [14, 16]);
  p.rect(16, 14, 1, 4, 0xfff6b1);
}

export function paintTerrain({ id, variant, frame = 0, visited = false }: TerrainSprite) {
  const p = new Pixels(32, 317 + variant);
  underpaint(p, ground[id]);
  const painters = { plains: meadow, forest, hills, iron_ridge: ridge, clay_basin: clay, water: waves, oasis, ancient_ruins: ruins };
  painters[id](p, variant, frame, visited);
  return p;
}
