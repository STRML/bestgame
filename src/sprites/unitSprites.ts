import type { UnitId } from '../engine/types';
import { Pixels, gold, ink, leaves, light, livery, red, slate, stone, vellum, wood } from './pixelDraw';
import { crown, pennant, roof } from './architecture';
import { horseHead, wheel } from './props';

export interface UnitSprite {
  kind: 'unit';
  id: UnitId;
  color?: string;
}

function infantry(p: Pixels, cloth: number[], id: 'spearman' | 'swordsman' | 'axeman' | 'nobleman') {
  const royal = id === 'nobleman';
  const mail = royal ? [wood[0], wood[1], gold, light, vellum] : slate;
  const cloak = royal ? red : cloth;
  p.poly(cloak[0], [10, 12], [16, 14], [14, 26], [2, 27], [6, 22]);
  p.poly(cloak[2], [10, 12], [13, 15], [10, 24], [3, 26], [7, 21]);
  p.line(10, 14, 6, 23, cloak[3]);
  p.stamp(8, 11, {
    k: ink, b: mail[0], d: mail[1], m: mail[2], h: mail[3], w: mail[4],
    s: wood[2], g: gold, a: cloth[2], c: cloth[3], l: light,
  }, [
    '...bdddddb.....',
    '..hmhhhhmmdb...',
    '.hwwhhcmammd...',
    'wmhmmmcaaamd...',
    'hmmdhmcgcamdmb.',
    'ddbdmhcaamdmmh.',
    '.bbmmhcaamdbmhb',
    '...kssggsskbdd.',
    '...mdmlgdmdb...',
    '..hmmdcaamdmb..',
    '..mdmdcaadmdmb.',
    '.hmdmdcaamddmb.',
    '.ddbbmcaamdbbb.',
    '..ddb..bb.bmb..',
    '..hmb.....dhb..',
    '.bmd......bmd..',
    '.mmd......bmhb.',
    '.sssb.....bsss.',
    'bkkkkb....bkkkk',
  ]);
  p.stamp(9, 4, { d: mail[1], m: mail[2], h: mail[3], w: mail[4], k: ink,
    g: gold, f: royal ? wood[4] : wood[3], s: wood[1], b: mail[0] }, [
    '...hhhh....',
    '..hwwhmmd..',
    '.hwhhhmmmd.',
    '.hhmmhmmmd.',
    'whhhhhggggd',
    'bmmdbkkkkk.',
    '.hmdksffkf.',
    '.mdmbsfshf.',
    '.dmdkssss..',
    '..dbbkkk...',
  ]);
  if (royal) {
    crown(p, 14, 1);
    p.poly(red[2], [9, 13], [14, 14], [11, 26], [3, 27], [8, 21]);
    p.line(12, 14, 9, 25, light);
    p.line(3, 27, 11, 26, gold);
    p.rect(24, 3, 1, 26, gold);
    pennant(p, 20, 3, cloth);
    p.rect(20, 3, 1, 12, ink);
    p.rect(24, 3, 1, 26, light);
    p.rect(23, 2, 3, 2, gold);
    p.rect(23, 6, 3, 3, light);
    p.dot(24, 7, red[2]);
    return;
  }
  if (id === 'axeman') {
    for (const side of [-1, 1]) {
      p.poly(stone[3], [14 + side * 4, 6], [14 + side * 8, 3], [14 + side * 8, 7], [14 + side * 5, 10]);
      p.line(14 + side * 5, 7, 14 + side * 8, 3, vellum);
    }
    p.line(20, 26, 26, 5, wood[3]);
    p.line(21, 26, 27, 5, wood[1]);
    p.stamp(20, 3, { b: slate[0], d: slate[1], m: slate[2], h: slate[3], w: slate[4], g: gold }, [
      '..w.....h..', '.whh...hmh.', '.whmhghmdh.', 'whmmdgmmdmh', 'whmddgdddmm', 'whmdhgmdmmh',
      '.whh.g.hmh.', '.wh.....hh.', '..w.....h..',
    ]);
    p.rect(21, 16, 3, 3, slate[3]);
    return;
  }
  if (id === 'spearman') {
    p.rect(24, 7, 2, 23, wood[1]);
    p.rect(24, 7, 1, 22, wood[3]);
    p.poly(slate[2], [24, 1], [27, 7], [24, 9], [22, 7]);
    p.line(24, 1, 23, 7, slate[4]);
    p.rect(23, 9, 4, 2, cloth[2]);
    p.oval(10, 19, 6, 6, ink);
    p.oval(10, 19, 5, 5, slate[3]);
    p.oval(10, 19, 4, 4, cloth[1]);
    p.oval(9, 18, 3, 3, cloth[2]);
    p.oval(10, 19, 2, 2, slate[1]);
    p.rect(9, 18, 2, 2, slate[4]);
  } else {
    p.line(20, 21, 28, 4, slate[4]);
    p.line(21, 21, 29, 4, slate[3]);
    p.line(22, 21, 29, 5, slate[1]);
    p.line(19, 15, 26, 18, light);
    p.poly(stone[4], [4, 14], [15, 14], [14, 22], [10, 26], [5, 22]);
    p.poly(cloth[2], [5, 15], [14, 15], [13, 22], [10, 25], [6, 22]);
    p.poly(cloth[1], [10, 15], [14, 15], [13, 22], [10, 25]);
    p.rect(9, 16, 2, 7, vellum);
    p.rect(7, 18, 6, 1, vellum);
  }
  p.rect(22, 17, 3, 3, slate[2]);
  p.rect(22, 17, 3, 1, slate[4]);
}

function mounted(p: Pixels, cloth: number[], id: 'scout' | 'light_cavalry' | 'heavy_cavalry') {
  const heavy = id === 'heavy_cavalry', scout = id === 'scout';
  const coat = heavy ? slate : scout ? stone : wood;
  const cape = scout ? leaves : cloth;
  for (const [x, d] of [[10, 1], [17, -1], [8, -1], [21, 1]]) {
    const y = x === 8 || x === 17 ? 29 : 27;
    p.line(x, 20, x + d * 3, 25, coat[1]);
    p.line(x + 1, 20, x + 1 + d * 3, 25, coat[2]);
    p.line(x + d * 3, 25, x + d * 5, y, coat[2]);
    p.rect(x + d * 5, y, 3, 2, ink);
  }
  p.poly(ink, [9, 16], [3, 17], [1, 23], [6, 20]);
  p.line(2, 19, 6, 17, coat[3]);
  p.oval(15, 19, 10, 5, coat[1]);
  p.oval(14, 18, 9, 4, coat[2]);
  p.rect(7, 16, 11, 1, coat[3]);
  horseHead(p, 21, 10, coat, heavy);
  p.poly(cloth[1], [9, 15], [20, 15], [19, 21], [13, 24], [9, 21]);
  p.rect(10, 16, 8, 5, cloth[2]);
  p.line(9, 21, 13, 24, cloth[4]);
  p.poly(cape[1], [12, 8], [16, 12], [12, 16], [1, 14], [7, 12]);
  p.line(3, 14, 12, 9, cape[3]);
  p.stamp(11, 4, { d: slate[1], s: slate[2], h: slate[3], w: slate[4], b: ink,
    g: gold, c: cape[2], a: cape[3], k: wood[1], f: wood[3] }, [
    '..hhhd...', '.hwwssd..', '.hssshd..', '.dbbbbf..', '..dkkf...',
    '.acdbb...', 'ahwhhsd..', 'chsddssd.', 'csdsgdhhs', '.sdccg..d',
    '.bbggb...', '.hsshhs..', '.ssdddhs.', '..b..dhs.', '.....dhs.',
    '.....dbb.', '.....bkkk',
  ]);
  p.line(19, 13, 28, 17, wood[0]);
  if (scout) {
    p.poly(leaves[2], [9, 7], [12, 3], [16, 3], [19, 7], [15, 6], [14, 10], [10, 11]);
    p.line(10, 6, 13, 3, leaves[4]);
    p.line(17, 8, 24, 5, gold);
    p.rect(24, 4, 2, 4, light);
    p.rect(26, 4, 1, 3, 0x94ddc9);
  } else if (heavy) {
    p.poly(red[2], [15, 4], [11, 1], [6, 2], [3, 7], [9, 5]);
    p.line(7, 2, 12, 2, red[4]);
    p.rect(13, 7, 6, 1, light);
    p.rect(16, 7, 1, 3, gold);
    p.poly(slate[4], [8, 11], [15, 11], [15, 16], [12, 20], [8, 17]);
    p.rect(9, 12, 5, 5, cloth[1]);
    p.line(6, 18, 10, 22, slate[4]);
    p.line(6, 20, 10, 24, slate[3]);
    p.line(20, 18, 24, 20, slate[4]);
    p.line(20, 20, 23, 22, slate[3]);
    p.rect(11, 12, 1, 6, light);
    p.line(19, 13, 25, 1, slate[4]);
    p.line(20, 13, 26, 1, slate[2]);
  } else {
    p.line(6, 19, 30, 5, wood[3]);
    p.line(26, 7, 30, 5, slate[4]);
    p.poly(cloth[2], [26, 7], [23, 3], [18, 4], [21, 6], [18, 7]);
    p.line(19, 4, 23, 3, cloth[3]);
  }
}

function carriage(p: Pixels, cloth: number[], id: 'settler' | 'ram' | 'catapult') {
  if (id === 'settler') {
    p.oval(14, 13, 11, 9, stone[2]);
    p.rect(3, 12, 22, 8, stone[3]);
    p.oval(13, 11, 10, 7, stone[4]);
    p.oval(20, 13, 6, 8, stone[1]);
    p.oval(21, 14, 5, 7, wood[0]);
    for (const x of [6, 11, 16]) p.line(x + 2, 5, x - 1, 16, wood[3]);
    p.rect(2, 16, 23, 7, wood[1]);
    for (const y of [16, 19, 22]) p.rect(2, y, 23, 1, wood[3]);
    p.rect(9, 16, 3, 6, cloth[2]);
    p.rect(25, 11, 3, 6, gold);
    p.rect(25, 12, 2, 3, 0xfff9b7);
    p.line(22, 21, 30, 24, wood[3]);
    p.line(16, 19, 10, 12, wood[1]);
    p.rect(8, 11, 5, 3, slate[2]);
    p.rect(8, 11, 4, 1, slate[4]);
  } else if (id === 'ram') {
    for (const x of [5, 20]) p.rect(x, 11, 2, 12, wood[2]);
    p.rect(2, 14, 25, 6, wood[1]);
    p.rect(2, 15, 25, 2, wood[3]);
    for (const x of [8, 17]) p.rect(x, 13, 2, 7, slate[2]);
    roof(p, 1, 5, 25, 8, wood, 7);
    p.rect(11, 7, 4, 6, cloth[2]);
    horseHead(p, 21, 10, slate, true);
    p.oval(25, 15, 3, 3, slate[4]);
    p.oval(26, 16, 2, 2, slate[1]);
    p.dot(26, 16, slate[3]);
  } else {
    for (const [x, d] of [[3, 1], [24, -1]]) {
      p.line(x, 22, x + d * 10, 10, wood[1]);
      p.line(x + 1, 22, x + d * 10 + 1, 10, wood[3]);
    }
    p.line(5, 6, 24, 23, wood[2]);
    p.line(6, 6, 25, 23, wood[4]);
    p.oval(6, 6, 4, 4, slate[1]);
    p.oval(5, 5, 3, 3, slate[2]);
    p.rect(4, 3, 3, 1, slate[4]);
    p.rect(1, 8, 11, 2, wood[2]);
    p.rect(12, 11, 5, 12, wood[1]);
    p.rect(13, 13, 3, 9, wood[3]);
    p.rect(12, 16, 5, 3, cloth[2]);
    p.line(16, 11, 28, 21, stone[3]);
    p.oval(14, 12, 2, 2, slate[3]);
  }
  p.rect(2, 21, 26, 3, wood[0]);
  p.rect(2, 21, 26, 1, wood[3]);
  for (const x of [8, 22]) wheel(p, x, 25, 5);
}

export function paintUnit({ id, color }: UnitSprite) {
  const p = new Pixels(32);
  const cloth = livery(color);
  switch (id) {
    case 'scout':
    case 'light_cavalry':
    case 'heavy_cavalry':
      mounted(p, cloth, id);
      break;
    case 'ram':
    case 'settler':
    case 'catapult':
      carriage(p, cloth, id);
      break;
    default:
      infantry(p, cloth, id);
  }
  return p.finish();
}
