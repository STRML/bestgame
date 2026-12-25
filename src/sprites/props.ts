import { Pixels, gold, ink, light, stone, wood } from './pixelDraw';

export function wheel(p: Pixels, x: number, y: number, r: number) {
  p.oval(x, y, r, r, ink);
  p.oval(x, y, r - 1, r - 1, wood[3]);
  p.oval(x, y, r - 2, r - 2, wood[0]);
  for (const d of [1, -1]) p.line(x - r + 2, y + d * (r - 2), x + r - 2, y - d * (r - 2), wood[2]);
  p.line(x - r + 1, y, x + r - 1, y, wood[3]);
  p.line(x, y - r + 1, x, y + r - 1, wood[3]);
  p.dot(x, y, light);
}

export function logs(p: Pixels, x: number, y: number) {
  for (const [dx, dy] of [[0, 0], [6, 0], [3, -5]]) {
    const u = x + dx, v = y + dy;
    p.rect(u, v - 3, 11, 7, wood[0]);
    p.rect(u, v - 2, 11, 3, wood[2]);
    p.rect(u, v - 2, 9, 1, wood[3]);
    p.oval(u, v, 3, 3, wood[0]);
    p.oval(u, v, 2, 2, wood[4]);
    p.dot(u, v, wood[2]);
  }
}

export function horseHead(p: Pixels, x: number, y: number, coat: number[], barded = false) {
  p.stamp(x, y, {
    m: ink, d: coat[0], b: coat[2], h: coat[3], w: stone[4], g: gold, e: light,
  }, [
    '..d..h....',
    '..bd.hb...',
    '.mmhbbbh..',
    'mmhhbbbgh.',
    'mhhbbwmgbh',
    'mhbbgbbgdh',
    'mhbbdggbbb',
    'mbbbd.bggg',
    'mbbd..hwmw',
    'bbbd...ww.',
    'bbd.......',
  ]);
  if (barded) {
    p.line(x + 4, y + 2, x + 8, y + 6, light);
    p.line(x + 1, y + 7, x + 4, y + 9, gold);
  }
}
