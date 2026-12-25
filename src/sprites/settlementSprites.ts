import { Pixels, ink, livery, red, slate, stone, wood } from './pixelDraw';
import { arch, brazier, crown, hall, masonry, pennant, roof, tower } from './architecture';

export interface SettlementSprite {
  kind: 'settlement';
  hq: number;
  color: string;
  capital?: boolean;
  barbarian?: boolean;
  wall?: number;
  ghost?: boolean;
}

function palisade(p: Pixels, spikes: boolean) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = 23 + side * (6 + 3 * i), y = 41 - Math.round(i * i / 3);
      const height = spikes ? 9 + i % 2 * 4 : 7;
      if (spikes) {
        p.poly(slate[2], [x - 1, y - height], [x + 2 * side, y - height - 6], [x + 1, y - height]);
        p.line(x - 1, y - height, x + 2 * side, y - height - 6, slate[4]);
      }
      p.rect(x - 1, y - height, 3, height, wood[0]);
      p.rect(x, y - height, 1, height - 2, wood[2]);
      p.rect(x - 1, y - height, 1, height - 2, wood[3]);
      p.dot(x, y - height - 1, spikes ? slate[4] : wood[4]);
      p.rect(x - 1, y - 4, 3, 1, spikes ? slate[1] : wood[1]);
    }
  }
}

function raiders(p: Pixels) {
  for (const side of [-1, 1]) {
    const x = 23 + side * 12;
    pennant(p, x, 6, slate, -side);
    p.rect(x - 2 * side - 1, 9, 3, 2, stone[4]);
    tower(p, x - 5, 17, 11, 19, slate);
  }
  masonry(p, 10, 24, 27, 16, slate);
  roof(p, 10, 14, 27, 12, [0x261a28, 0x42232a, 0x6d3031, 0x984030, 0xf49a51], 3);
  arch(p, 23, 28, 4, 12);
  p.rect(21, 31, 1, 5, red[3]);
  p.rect(25, 31, 1, 5, red[3]);
  for (const side of [-1, 1]) {
    p.line(23, 19, 23 + side * 8, 9, wood[1]);
    p.line(23, 18, 23 + side * 8, 8, stone[3]);
    p.line(23 + side * 2, 21, 23 + side * 7, 18, stone[4]);
  }
  p.stamp(20, 18, { b: ink, w: stone[4], d: stone[2] }, [
    '.wwwww.', 'wwwwwwd', 'wbbwbbd', 'wbbwbbd', '.wwbwd.', '..wdw..',
  ]);
  palisade(p, true);
  for (const x of [10, 36]) brazier(p, x, 31);
}

function keep(p: Pixels, cloth: number[], grand: boolean) {
  if (grand) {
    for (const x of [6, 31]) {
      masonry(p, x + 1, 18, 8, 14);
      roof(p, x, 7, 11, 13, slate);
    }
    masonry(p, 16, 17, 15, 16);
    roof(p, 14, 2, 19, 16, red);
    p.rect(23, 1, 1, 5, 0xffdc85);
    p.rect(17, 19, 13, 8, cloth[0]);
    crown(p, 23, 19);
  } else {
    tower(p, 14, 12, 19, 22);
    roof(p, 11, 19, 25, 8, slate, 4);
  }
  for (const side of [-1, 1]) {
    const x = 23 + (grand ? 16 : 12) * side;
    if (grand) {
      pennant(p, x, 11, cloth, -side);
      tower(p, x - 5, 22, 11, 18);
    } else {
      pennant(p, x, 9, cloth, -side);
      tower(p, x - 5, 19, 11, 18);
    }
    p.rect(x - 2, 29, 5, 7, cloth[1]);
    p.rect(x - 2, 29, 4, 6, cloth[2]);
    p.rect(x - 1, 30, 1, 5, cloth[4]);
    p.dot(x, 36, cloth[2]);
  }
  if (grand) masonry(p, 10, 30, 27, 10);
  tower(p, 14, 27, 19, 15);
  arch(p, 23, 31, 4, 11);
  if (grand) {
    for (const x of [16, 30]) p.rect(x, 33, 1, 4, cloth[2]);
  }
}

export function paintSettlement({ hq, color, wall = 0, capital, barbarian, ghost }: SettlementSprite) {
  const p = new Pixels(48);
  const cloth = livery(color);
  if (wall >= 3) {
    p.oval(23, 34, 22, 12, 0x407684);
    p.oval(23, 34, 21, 11, 0x183d54);
    p.rect(9, 42, 5, 1, 0x92c6bd);
    p.rect(29, 43, 7, 1, 0x92c6bd);
    p.rect(20, 40, 7, 7, wood[1]);
    for (let i = 41; i < 47; i += 2) p.rect(20, i, 7, 1, wood[3]);
  }
  p.oval(23, 34, 20, 9, ink);
  p.oval(23, 33, 19, 8, 0x584535);
  if (barbarian) raiders(p);
  else if (hq < 3) {
    pennant(p, 31, 6, cloth);
    p.rect(12, 16, 4, 10, stone[1]);
    hall(p, 7, 25, 32, 14, wood);
    roof(p, 15, 20, 17, 9, wood);
    arch(p, 23, 23, 1, 5, true);
    p.rect(30, 26, 4, 6, cloth[1]);
    p.rect(30, 26, 3, 5, cloth[2]);
    p.dot(31, 27, cloth[4]);
    palisade(p, false);
  } else keep(p, cloth, hq >= 6);
  if (capital) {
    const top = hq >= 6 ? 1 : 3;
    p.rect(18, top + 3, 11, 5, ink);
    crown(p, 23, top);
  }
  return p.finish(ghost ? 'ghost' : undefined);
}
