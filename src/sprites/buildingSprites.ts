import type { BuildingId } from '../engine/types';
import { Pixels, gold, ink, leaves, light, red, slate, stone, vellum, wood } from './pixelDraw';
import { arch, brazier, hall, masonry, pennant, roof, tower } from './architecture';
import { horseHead, logs, wheel } from './props';

export interface BuildingSprite {
  kind: 'building';
  id: BuildingId;
  level: number;
  queued?: boolean;
  frame?: number;
}

function headquarters(p: Pixels) {
  pennant(p, 24, 2, red);
  tower(p, 14, 12, 19, 26);
  for (const x of [5, 32]) {
    tower(p, x, 22, 11, 18);
    roof(p, x - 2, 9, 15, 14, red);
  }
  masonry(p, 13, 26, 21, 16);
  roof(p, 11, 18, 25, 10, red, 3);
  arch(p, 23, 30, 5, 12);
  for (const x of [15, 30]) p.rect(x, 30, 2, 7, red[2]);
}

function timberCamp(p: Pixels) {
  for (const x of [9, 17, 36]) {
    p.rect(x - 1, 20, 3, 17, wood[1]);
    for (let j = 0; j < 3; j++) {
      const b = 29 - j * 6, r = 8 - 2 * j;
      p.poly(leaves[1], [x - r, b], [x, b - 12], [x + r, b]);
      p.poly(leaves[2], [x - r, b - 1], [x, b - 12], [x - 1, b - 2]);
      p.line(x - r + 1, b - 2, x, b - 12, leaves[3]);
    }
  }
  hall(p, 13, 27, 29, 13, wood);
  logs(p, 5, 39);
  p.line(26, 41, 39, 23, wood[3]);
  p.poly(slate[3], [32, 22], [41, 28], [36, 32], [32, 28]);
  p.line(32, 22, 32, 28, vellum);
}

function clayPit(p: Pixels) {
  for (const [x, y, r] of [[21, 24, 17], [24, 31, 21], [21, 36, 16]]) {
    p.oval(x, y, r, 7, 0x642f2e);
    p.oval(x, y - 2, r, 6, 0xac5035);
    p.oval(x, y - 4, r, 5, 0xe3884b);
    p.oval(x, y - 4, r - 3, 4, 0x743431);
    p.oval(x + 2, y - 3, r - 7, 2, wood[3]);
    p.rect(x + 1, y - 3, 6, 1, light);
  }
  p.rect(9, 9, 4, 21, wood[0]);
  p.rect(9, 9, 2, 20, wood[3]);
  p.line(11, 19, 24, 10, wood[3]);
  p.rect(6, 9, 25, 3, wood[1]);
  p.rect(6, 9, 25, 1, wood[4]);
  p.rect(27, 10, 1, 10, stone[4]);
  p.rect(24, 19, 7, 6, wood[0]);
  p.rect(25, 20, 5, 4, wood[2]);
  p.rect(24, 21, 7, 1, stone[3]);
  for (const [x, y] of [[28, 39], [36, 39], [32, 35]]) {
    p.rect(x, y, 7, 4, red[1]);
    p.rect(x, y, 7, 2, red[4]);
  }
}

function ironMine(p: Pixels) {
  for (const [x, h, w] of [[18, 31, 16], [30, 37, 12], [36, 24, 9]]) {
    p.poly(slate[1], [x - w, 38], [x, 40 - h], [x + w, 38]);
    p.poly(slate[2], [x - w, 38], [x, 40 - h], [x - 3, 33]);
    p.line(x, 40 - h, x - 6, 53 - h, slate[4]);
    p.line(x + 1, 44 - h, x + 4, 53 - h, slate[3]);
  }
  p.rect(12, 23, 19, 15, ink);
  p.rect(9, 21, 25, 4, wood[1]);
  p.rect(9, 21, 25, 1, wood[3]);
  for (const d of [-1, 1]) {
    const x = 21 + 9 * d;
    p.rect(x - 1, 24, 3, 15, wood[2]);
    p.rect(x - 1, 24, 1, 14, wood[4]);
    p.line(x, 29, x - d * 5, 24, wood[3]);
    p.line(21 + d * 3, 34, 21 + d * 9, 44, slate[3]);
  }
  p.rect(21, 34, 1, 6, wood[2]);
  for (let i = 0; i < 3; i++) p.rect(18 - 2 * i, 36 + 3 * i, 7 + 4 * i, 1, wood[2]);
  p.rect(25, 27, 4, 6, red[1]);
  p.rect(26, 28, 2, 4, light);
  for (let i = 0; i < 4; i++) p.oval(33 + i * 3, 32 + i % 2, 2, 2, slate[3 - i % 2]);
  p.rect(30, 34, 15, 7, slate[0]);
  p.rect(30, 34, 15, 2, slate[3]);
  p.rect(31, 37, 13, 2, slate[1]);
  for (const x of [33, 41]) p.oval(x, 41, 2, 2, ink);
}

function warehouse(p: Pixels) {
  hall(p, 4, 21, 39, 19, slate);
  p.rect(16, 25, 15, 15, wood[0]);
  p.rect(17, 26, 13, 13, wood[2]);
  p.line(17, 26, 29, 38, wood[4]);
  p.line(29, 26, 17, 38, wood[4]);
  p.rect(23, 26, 1, 13, wood[0]);
  for (const [x, y] of [[3, 34], [12, 34], [7, 25], [35, 33]]) {
    p.rect(x, y, 9, 9, wood[0]);
    p.rect(x + 1, y + 1, 7, 7, wood[2]);
    p.line(x + 1, y + 1, x + 7, y + 7, wood[4]);
    p.rect(x, y, 9, 1, wood[3]);
    p.rect(x, y + 7, 9, 1, wood[3]);
  }
}

function farm(p: Pixels, frame: number) {
  p.poly(stone[3], [13, 40], [19, 16], [30, 16], [35, 40]);
  p.poly(stone[2], [27, 16], [30, 16], [35, 40], [29, 40]);
  roof(p, 14, 7, 21, 10, red);
  arch(p, 24, 31, 3, 10);
  for (const base of [3, 8, 13, 33, 38, 42]) {
    for (let j = 0; j < 3; j++) {
      const x = base + j, y = 29 + p.random(8);
      p.rect(x, y, 1, 43 - y, gold);
      p.rect(x - 1, y, 2, 4, j === 1 ? light : 0xc38a35);
      p.dot(x - 1, y - 1, light);
    }
  }
  for (let i = 0; i < 4; i++) {
    const angle = (frame + i * 4 + 2) * Math.PI / 8;
    const point = (r: number, offset: number): [number, number] => [
      24 + Math.round(Math.cos(angle) * r - Math.sin(angle) * offset),
      20 + Math.round(Math.sin(angle) * r + Math.cos(angle) * offset),
    ];
    p.poly(stone[4], point(5, 0), point(17, 0), point(17, 4), point(5, 2));
    for (const r of [6, 10, 14, 17]) p.line(...point(r, 0), ...point(r, r < 12 ? 2 : 4), wood[3]);
    p.line(24, 20, ...point(18, 0), wood[0]);
  }
  p.oval(24, 20, 2, 2, wood[1]);
  p.dot(24, 20, light);
}

function barracks(p: Pixels) {
  hall(p, 5, 21, 37, 18, red);
  pennant(p, 25, 2, red);
  for (const d of [-1, 1]) {
    const x = 23 + 15 * d;
    p.line(23 - 12 * d, 42, x, 15, wood[3]);
    p.line(23 - 6 * d, 36, x, 15, slate[4]);
    p.line(23 - 5 * d, 36, x, 16, slate[2]);
    p.line(23 - 12 * d, 30, 23, 42, gold);
  }
  p.poly(light, [15, 24], [31, 24], [30, 34], [23, 41], [16, 34]);
  p.poly(red[2], [17, 25], [29, 25], [28, 34], [23, 39], [18, 34]);
  p.rect(22, 26, 3, 11, stone[4]);
  p.rect(18, 29, 11, 2, stone[4]);
}

function stable(p: Pixels) {
  hall(p, 3, 20, 41, 19, wood);
  p.rect(9, 22, 29, 15, ink);
  for (const x of [11, 26]) {
    horseHead(p, x, 22, x === 11 ? wood : stone);
    p.rect(x - 3, 32, 13, 7, wood[2]);
    p.line(x - 2, 38, x + 8, 32, wood[4]);
  }
  p.rect(5, 32, 35, 2, wood[3]);
  for (const x of [5, 22, 39]) p.rect(x, 29, 3, 13, wood[1]);
  p.stamp(19, 11, { g: light, s: gold }, ['gg....gg','gs....gs','gs....gs','gg....gs','.gg..gs.','..gggs..']);
}

function workshop(p: Pixels) {
  hall(p, 4, 22, 29, 18, slate);
  p.rect(31, 7, 4, 31, wood[1]);
  p.rect(31, 7, 1, 31, wood[3]);
  p.line(34, 21, 42, 11, wood[3]);
  p.rect(25, 8, 20, 3, wood[2]);
  p.rect(25, 8, 20, 1, light);
  p.rect(42, 10, 1, 14, stone[3]);
  p.line(42, 24, 39, 27, slate[4]);
  p.rect(38, 25, 1, 3, slate[4]);
  wheel(p, 31, 33, 10);
  wheel(p, 15, 36, 7);
}

function smithy(p: Pixels) {
  masonry(p, 29, 5, 10, 29, slate);
  p.rect(28, 5, 12, 3, stone[2]);
  for (const x of [30, 34, 37]) p.rect(x, 2 + x % 2, 1, 2, red[3]);
  hall(p, 4, 22, 28, 17, slate);
  masonry(p, 19, 20, 23, 20, slate);
  arch(p, 30, 23, 8, 16);
  p.oval(30, 34, 7, 4, red[2]);
  for (const x of [26, 33, 30]) brazier(p, x, 37 - x % 3);
  p.rect(9, 35, 8, 7, slate[1]);
  p.rect(5, 41, 16, 2, slate[3]);
  p.poly(slate[2], [2, 30], [25, 30], [18, 35], [15, 39], [10, 39], [8, 35]);
  p.rect(2, 30, 24, 2, slate[4]);
  p.rect(9, 36, 8, 1, slate[3]);
}

function academy(p: Pixels) {
  const azure = [0x172339, 0x154457, 0x1f7282, 0x43b1a7, 0x98edc9];
  for (const x of [5, 32]) {
    tower(p, x, 23, 11, 16);
    roof(p, x - 1, 10, 13, 14, azure);
    p.rect(x + 5, 7, 1, 5, light);
  }
  masonry(p, 12, 21, 24, 19);
  p.oval(24, 20, 12, 11, azure[1]);
  p.oval(22, 19, 10, 10, azure[2]);
  p.oval(20, 16, 6, 6, azure[3]);
  p.line(15, 17, 19, 12, 0x8ce7d4);
  p.rect(10, 21, 29, 2, gold);
  p.rect(11, 21, 27, 1, light);
  for (const x of [16, 24, 32]) {
    p.line(24, 9, x, 20, light);
    arch(p, x, 26, 2, 10, true);
  }
  p.rect(24, 3, 1, 9, gold);
  p.oval(24, 5, 3, 3, light);
  p.oval(25, 4, 2, 2, ink);
  for (let i = 0; i < 3; i++) p.rect(12 - i, 38 + i * 2, 25 + i * 2, 1, stone[3]);
}

function market(p: Pixels) {
  for (const x of [7, 37]) p.rect(x, 14, 3, 28, wood[2]);
  p.rect(6, 31, 36, 10, wood[1]);
  for (let x = 7; x < 42; x += 5) {
    p.rect(x, 34, 4, 6, wood[2]);
    const fruit = x < 18 ? red : x < 31 ? leaves : wood;
    for (const [dx, dy] of [[2, 0], [0, 3], [4, 3]]) {
      p.oval(x + dx, 28 + dy, 2, 2, fruit[1]);
      p.oval(x + dx, 27 + dy, 1, 1, fruit[3]);
      p.dot(x + dx - 1, 27 + dy, light);
    }
    p.rect(x, 37, 4, 1, wood[1]);
  }
  p.rect(5, 32, 38, 2, wood[4]);
  p.rect(7, 11, 33, 2, gold);
  for (let i = 0; i < 7; i++) {
    const ramp = i % 2 ? stone : red;
    const x = 3 + 6 * i;
    p.poly(ramp[3], [7 + i * 5, 12], [11 + i * 5, 12], [x + 5, 21], [x, 21]);
    p.line(7 + i * 5, 12, x, 20, ramp[4]);
    p.line(11 + i * 5, 12, x + 5, 20, ramp[2]);
    p.rect(x, 21, 6, 3, ramp[2]);
    p.rect(x + 1, 24, 4, 1, ramp[1]);
    p.rect(x, 20, 6, 1, ramp[4]);
  }
  pennant(p, 15, 1, red);
}

function wall(p: Pixels) {
  tower(p, 7, 20, 35, 20);
  for (const x of [2, 31]) {
    tower(p, x, 10, 15, 32);
    p.rect(x + 2, 25, 10, 2, stone[1]);
    p.rect(x + 1, 35, 12, 1, stone[4]);
  }
  arch(p, 23, 26, 6, 15);
  for (let y = 30; y < 39; y += 3) p.rect(17, y, 13, 1, slate[2]);
  pennant(p, 9, 2, red);
}

function watchtower(p: Pixels) {
  for (const x of [15, 30]) p.rect(x, 20, 4, 22, wood[1]);
  for (const y of [21, 31]) {
    for (const d of [-1, 1]) {
      p.line(24 - 7 * d, y, 24 + 7 * d, y + 9, wood[2]);
      p.line(24 - 7 * d, y + 1, 24 + 7 * d, y + 10, wood[3]);
    }
    p.rect(13, y, 23, 2, wood[2]);
  }
  masonry(p, 11, 38, 27, 5, slate);
  p.rect(11, 13, 27, 8, wood[1]);
  for (let x = 11; x <= 35; x += 4) p.rect(x, 12, 2, 8, wood[3]);
  p.rect(10, 17, 29, 2, wood[4]);
  for (const x of [20, 28, 24]) brazier(p, x, x === 24 ? 9 : 12);
  pennant(p, 34, 20, red);
}

const painters: Record<BuildingId, (p: Pixels, frame: number) => void> = {
  headquarters, timberCamp, clayPit, ironMine, warehouse, farm, barracks,
  stable, workshop, smithy, academy, market, wall, watchtower,
};

function scaffold(p: Pixels) {
  for (const x of [4, 13]) p.rect(x, 22, 2, 21, wood[3]);
  for (const y of [23, 31, 39]) {
    p.rect(2, y, 15, 2, wood[2]);
    p.line(5, y - 5, 13, y, wood[4]);
  }
  p.rect(30, 29, 16, 16, ink);
  p.rect(31, 30, 14, 14, 0x45d690);
  p.rect(32, 31, 12, 12, 0x11523f);
  p.line(34, 41, 40, 35, light);
  p.line(35, 41, 41, 35, gold);
  p.poly(vellum, [35, 34], [37, 32], [42, 37], [40, 39]);
}

export function paintBuilding({ id, level, queued, frame = 0 }: BuildingSprite) {
  const p = new Pixels(48);
  p.oval(24, 40, 20, 4, 0x24232a);
  p.oval(23, 39, 19, 3, 0x554337);
  painters[id](p, frame);
  p.finish(level === 0 ? 'blueprint' : undefined);
  if (queued) scaffold(p);
  return p;
}
