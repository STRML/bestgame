import { nextRandom } from '../engine/rng';

export const ink = 0x0c1016;
export const gold = 0xd49a35;
export const vellum = 0xece5d6;
export const light = 0xffdc85;
export const wood = [0x402731, 0x744039, 0xae6340, 0xe09c57, 0xffce86];
export const slate = [0x263043, 0x41536a, 0x687f91, 0xa2bbc2, 0xdef3ec];
export const stone = [0x393443, 0x615864, 0x95887e, 0xcabea1, 0xf5e5bc];
export const red = [0x4b202c, 0x852f35, 0xb34136, 0xeb6a43, 0xffab63];
export const leaves = [0x142c2b, 0x215040, 0x40704a, 0x80a255, 0xc1c96a];

export function livery(color = '#d49a35') {
  const rgb = /^#[a-f0-9]{6}$/i.test(color) ? parseInt(color.slice(1), 16) : gold;
  function mix(other: number, weight: number) {
    return [16, 8, 0].reduce((value, shift) => {
      const component = ((rgb >> shift) & 255) * (1 - weight) + ((other >> shift) & 255) * weight;
      return (value << 8) | Math.round(component);
    }, 0);
  }
  return [mix(ink, 0.7), mix(ink, 0.4), rgb, mix(vellum, 0.42), mix(vellum, 0.78)];
}

export class Pixels {
  readonly data: Uint8ClampedArray;
  constructor(readonly size: 32 | 48, private seed = 1) {
    this.data = new Uint8ClampedArray(size * size * 4);
  }

  random(limit: number) {
    const { value, nextState } = nextRandom(this.seed);
    this.seed = nextState;
    return Math.floor(value * limit);
  }

  dot(x: number, y: number, color: number, alpha = 255) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 ||
        x >= this.size || y >= this.size || !Number.isInteger(color) || color < 0 ||
        color > 0xffffff || !Number.isInteger(alpha) || alpha < 0 || alpha > 255) {
      throw new RangeError(`Invalid pixel at (${x},${y}) on ${this.size}px sprite: ${color}/${alpha}`);
    }
    const i = (y * this.size + x) * 4;
    this.data[i] = color >> 16;
    this.data[i + 1] = (color >> 8) & 255;
    this.data[i + 2] = color & 255;
    this.data[i + 3] = alpha;
  }

  rect(x: number, y: number, w: number, h: number, color: number) {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) this.dot(x + i, y + j, color);
    }
  }

  line(x: number, y: number, endX: number, endY: number, color: number) {
    const dx = endX - x, dy = endY - y;
    const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
    for (let i = 0; i <= steps; i++) {
      this.dot(x + Math.round(i * dx / steps), y + Math.round(i * dy / steps), color);
    }
  }

  oval(x: number, y: number, rx: number, ry: number, color: number) {
    for (let dy = -ry; dy <= ry; dy++) {
      const width = Math.round(rx * Math.sqrt(1 - (dy / (ry + 0.35)) ** 2));
      this.rect(x - width, y + dy, width * 2 + 1, 1, color);
    }
  }

  poly(color: number, ...points: [number, number][]) {
    const heights = points.map(([, y]) => y);
    const bottom = Math.max(...heights);
    for (let y = Math.min(...heights); y < bottom; y++) {
      const crossings: number[] = [];
      points.forEach(([x1, y1], i) => {
        const [x2, y2] = points[(i + 1) % points.length];
        if ((y1 > y) !== (y2 > y)) crossings.push(Math.round(x1 + (y - y1) * (x2 - x1) / (y2 - y1)));
      });
      crossings.sort((a, b) => a - b);
      for (let i = 0; i < crossings.length; i += 2) {
        this.line(crossings[i], y, crossings[i + 1], y, color);
      }
    }
    points.forEach(([x, y], i) => this.line(x, y, ...points[(i + 1) % points.length], color));
  }

  stamp(x: number, y: number, palette: Record<string, number>, rows: string[]) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] !== '.') this.dot(x + i, y + j, palette[row[i]]);
      }
    });
  }

  // Sample only the original silhouette so the outline never grows into the next row.
  finish(treatment?: 'blueprint' | 'ghost') {
    const size = this.size;
    const mask = this.data.filter((_, i) => i % 4 === 3);
    for (let i = 0; i < mask.length; i++) {
      const x = i % size, y = Math.floor(i / size);
      if (!mask[i]) {
        if ((x && mask[i - 1]) || (x + 1 < size && mask[i + 1]) || mask[i - size] || mask[i + size]) {
          this.dot(x, y, treatment === 'blueprint' ? 0x7897af : ink);
        } else if (x && mask[i - size * 2 - 1]) this.dot(x, y, ink, 115);
      } else if (treatment) {
        const lum = (this.data[4 * i] + 2 * this.data[4 * i + 1] + this.data[4 * i + 2]) >> 2;
        if (treatment === 'blueprint') {
          const hatch = (x + y) % 5 === 0;
          this.dot(x, y, hatch ? 0x46647e : lum > 155 ? 0x587991 : lum > 85 ? 0x31475d : 0x1c2c40);
        } else {
          const shade = [0x1b2330, 0x384250, 0x525969, 0x757880, 0x939598, 0xc0b49c];
          this.dot(x, y, shade[Math.floor(lum / 43)], 185);
        }
      }
    }
    return this;
  }
}
