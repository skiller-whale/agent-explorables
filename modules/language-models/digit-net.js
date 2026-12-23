// The digit network in the machine learning explainer: reads a 28x28 drawing and says which digit it is. It was
// trained beforehand on MNIST by tools/train-digits.py.

import { PACKED } from "./digit-weights.js";

export const HIDDEN = 64;

/** @param {{ scale: number, data: string }} p */
const unpack = (p) => Float32Array.from(atob(p.data), (c) => ((c.charCodeAt(0) << 24) >> 24) * p.scale);
/** w1[pixel * HIDDEN + hidden] and w2[hidden * 10 + digit] are the weights. */
export const w1 = unpack(PACKED.w1), w2 = unpack(PACKED.w2);
const b1 = unpack(PACKED.b1), b2 = unpack(PACKED.b2);

/**
 * Size and centre a drawing the way MNIST's digits are: 20 pixels along its longer side, with its centre of mass
 * in the middle of the 28x28.
 * @param {ArrayLike<number>} ink  784 values from 0 to 1
 * @returns {Float32Array | null}  null if there's nothing there
 */
export function normalise(ink) {
  let x0 = 28, x1 = -1, y0 = 28, y1 = -1, sum = 0, mx = 0, my = 0;
  for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) {
    const v = ink[y * 28 + x];
    if (v > 0.1) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    sum += v; mx += v * x; my += v * y;
  }
  if (x1 < 0) return null;
  const k = Math.max(x1 - x0 + 1, y1 - y0 + 1) / 20;
  mx /= sum; my /= sum;
  const at = (/** @type {number} */ x, /** @type {number} */ y) => x < 0 || y < 0 || x > 27 || y > 27 ? 0 : ink[y * 28 + x];
  const out = new Float32Array(784);
  for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) {
    const u = mx + (x - 13.5) * k, v = my + (y - 13.5) * k, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    out[y * 28 + x] = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  }
  return out;
}

/**
 * What every neuron does with a drawing.
 * @typedef {object} Reading
 * @property {Float32Array} input  the drawing shrunk to 14x14
 * @property {Float32Array} hidden
 * @property {number[]} chance  how likely each digit is
 * @property {number} digit  the likeliest
 */

/**
 * Put a drawing through the network. Null for an empty one.
 * @param {ArrayLike<number>} ink  784 values from 0 to 1
 * @returns {Reading | null}
 */
export function readDigit(ink) {
  const n = normalise(ink);
  if (!n) return null;
  const input = new Float32Array(196), a = b1.slice(), z = b2.slice();
  for (let i = 0; i < 196; i++) {
    const p = (Math.floor(i / 14) * 2) * 28 + (i % 14) * 2;
    const v = input[i] = (n[p] + n[p + 1] + n[p + 28] + n[p + 29]) / 4;
    if (v) for (let h = 0; h < HIDDEN; h++) a[h] += v * w1[i * HIDDEN + h];
  }
  const hidden = a.map((v) => Math.max(0, v));
  for (let h = 0; h < HIDDEN; h++) for (let o = 0; o < 10; o++) z[o] += hidden[h] * w2[h * 10 + o];
  const top = Math.max(...z), e = Array.from(z, (v) => Math.exp(v - top)), sum = e.reduce((s, v) => s + v);
  return { input, hidden, chance: e.map((v) => v / sum), digit: z.indexOf(top) };
}
