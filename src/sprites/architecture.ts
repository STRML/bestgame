import { Pixels, gold, ink, light, red, slate, stone, wood } from './pixelDraw';

export function masonry(p: Pixels, x: number, y: number, w: number, h: number, ramp = stone) {
  p.rect(x, y, w, h, ramp[0]);
  const edge = x + Math.floor(w * 0.66);
  for (let j = 0; j < h - 1; j++) {
    for (let i = x; i < x + w - 1; i++) {
      const seam = (i + Math.floor(j / 3) * 3) % 6 === 0 || j % 3 === 2;
      const value = (i < edge ? 3 : 2) - Number(seam);
      p.dot(i, y + j, ramp[value - Number(p.random(13) === 0)]);
    }
  }
  p.rect(x, y, 1, h - 1, ramp[4]);
  p.rect(x, y + h - 2, w - 1, 1, ramp[1]);
}

export function roof(p: Pixels, x: number, y: number, w: number, h: number, ramp = red, flat = 0) {
  const mid = Math.floor(w / 2), start = mid - flat;
  for (let j = 0; j <= h; j++) {
    const inset = Math.round(start * (1 - j / h));
    const fold = mid - Math.round(j * w / (5 * h));
    for (let i = inset; i < w - inset; i++) {
      const edge = i === inset || i === w - inset - 1;
      const shingle = j % 3 === 2 || (i + 2 * Math.floor(j / 3)) % 5 === 0;
      const level = (i <= fold ? 3 : 2) - Number(shingle);
      p.dot(x + i, y + j, ramp[edge ? (i < mid ? 4 : 0) : level]);
    }
  }
  p.rect(x, y + h, w, 2, ramp[0]);
  p.rect(x, y + h, w - 1, 1, ramp[3]);
}

export function arch(p: Pixels, x: number, y: number, r: number, height: number, lit = false) {
  p.oval(x, y + r, r, r, ink);
  p.rect(x - r, y + r, r * 2 + 1, height - r, ink);
  if (lit) {
    p.rect(x - r + 1, y + 1, 2 * r - 1, height - 2, 0xff993b);
    p.rect(x - r + 1, y + 2, 1, height - 3, 0xffef9f);
  } else {
    for (let i = 1 - r; i < r; i += 2) p.rect(x + i, y + 2, 1, height - 2, wood[1]);
    p.rect(x - r, y + 3, 2 * r + 1, 1, wood[3]);
  }
}

export function tower(p: Pixels, x: number, y: number, w: number, h: number, ramp = stone) {
  masonry(p, x + 1, y + 3, w - 2, h - 3, ramp);
  p.rect(x, y + 2, w, 3, ramp[0]);
  p.rect(x, y + 2, w - 1, 2, ramp[2]);
  for (let i = 0; i <= w - 3; i += 4) {
    p.rect(x + i, y, 3, 3, ramp[2]);
    p.rect(x + i, y, 3, 1, ramp[4]);
  }
  arch(p, x + Math.floor(w / 2) - 1, y + 6, 1, 5, true);
}

export function pennant(p: Pixels, x: number, y: number, cloth: number[], side = 1) {
  p.rect(x, y, 1, 12, wood[3]);
  for (let i = 1; i < 11; i++) {
    const top = y + 1 + Number(i > 3 && i < 8);
    const h = i < 7 ? 6 : 11 - i;
    p.rect(x + side * i, top, 1, h, cloth[i === 4 || i > 7 ? 1 : 2]);
    p.dot(x + side * i, top, cloth[3]);
    p.dot(x + side * i, top + h, cloth[0]);
  }
  p.dot(x + 2 * side, y + 4, cloth[4]);
  p.dot(x, y, light);
}

export function brazier(p: Pixels, x: number, y: number) {
  p.stamp(x - 3, y - 8, { r: red[2], o: 0xff8137, y: 0xffdb4a, w: 0xfffcca, b: ink, i: slate[2], g: gold }, [
    '...r...', '..ro...', '..ror.r', 'r.oyo.o', 'ooyyyoo', '.oywyo.', '.ryyyr.', 'igggggi', '.ibbbb.', '..bib..',
  ]);
}

export function crown(p: Pixels, x: number, y: number) {
  p.stamp(x - 5, y, { s: 0x814123, y: light, g: gold, r: red[2], w: 0xfffee2 }, [
    '.....w.....', 'w...ygy...y', 'yg..ygy..yg', '.ygggygggg.', '.ygygrgygs.', '.gsssssssg.', '.yyyyygggg.',
  ]);
}

export function hall(p: Pixels, x: number, y: number, w: number, h: number, tiles = red) {
  const base = y + h;
  p.rect(x + 2, y, w - 4, h, wood[0]);
  for (let i = 3; i < w - 3; i++) {
    if (i % 5 !== 2) p.rect(x + i, y + 1, 1, h - 3, i < w * 0.63 ? stone[3] : wood[2]);
  }
  p.rect(x + 2, y + 3, w - 4, 1, wood[1]);
  p.rect(x + 2, base - 2, w - 4, 1, wood[2]);
  arch(p, x + Math.floor(w / 2), base - 9, 3, 9);
  for (const i of [5, w - 6]) arch(p, x + i, y + 3, 1, 5, true);
  roof(p, x, y - 10, w, 10, tiles, Math.floor(w / 5));
}
