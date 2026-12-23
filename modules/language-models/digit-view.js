// A live picture of the digit network: every neuron, in three layers seen at an angle, and every connection. The
// connections are always there faintly, coloured by their weights; the ones that carry the most for the current
// drawing are lit, and the ones into the answer are brightest.

import { w1, w2, HIDDEN } from "./digit-net.js";

/** @typedef {import("./digit-net.js").Reading} Reading */

export const WIDTH = 380, HEIGHT = 224;
const SHARP = 3; // canvas pixels to a stage pixel
const POS = "107,155,255", NEG = "255,122,102";
/** How many connections are lit, into the hidden layer and out of it. */
const LIT_IN = 500, LIT_OUT = 70;

/** @typedef {[number, number]} Point */
/** @type {Point[]} */
const inputs = Array.from({ length: 196 }, (_, i) => [28 + (i % 14) * 6.4, 20 + Math.floor(i / 14) * 10.6 + (i % 14) * 3.4]);
/** @type {Point[]} */
const hidden = Array.from({ length: HIDDEN }, (_, i) => [180 + (i % 8) * 9.5, 34 + Math.floor(i / 8) * 17 + (i % 8) * 5]);
/** @type {Point[]} */
const outputs = Array.from({ length: 10 }, (_, i) => [344, 22 + i * 20]);

/**
 * @param {HTMLCanvasElement} canvas
 * @returns {(r: Reading | null) => void} draws a reading, or the network at rest
 */
export function digitView(canvas) {
  canvas.width = WIDTH * SHARP;
  canvas.height = HEIGHT * SHARP;
  const c = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));

  /** @param {CanvasRenderingContext2D} g @param {Point} a @param {Point} b @param {number} v  its sign sets the colour @param {number} alpha @param {number} width */
  const line = (g, a, b, v, alpha, width) => {
    g.strokeStyle = `rgba(${v < 0 ? NEG : POS},${alpha.toFixed(3)})`;
    g.lineWidth = width;
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
  };

  // all the connections, drawn once
  const rest = document.createElement("canvas");
  rest.width = canvas.width;
  rest.height = canvas.height;
  const g = /** @type {CanvasRenderingContext2D} */ (rest.getContext("2d"));
  g.scale(SHARP, SHARP);
  const big1 = Math.max(...w1.map(Math.abs)), big2 = Math.max(...w2.map(Math.abs));
  w1.forEach((w, k) => line(g, inputs[Math.floor(k / HIDDEN)], hidden[k % HIDDEN], w, 0.07 * Math.abs(w) / big1, 0.4));
  w2.forEach((w, k) => line(g, hidden[Math.floor(k / 10)], outputs[k % 10], w, 0.22 * Math.abs(w) / big2, 0.5));

  /**
   * The connections that carry most, weakest first so that the strongest are on top.
   * @param {Float32Array} w @param {ArrayLike<number>} from  the values they start from @param {number} fan  connections from each
   * @param {number} n @param {(to: number) => boolean} live
   */
  const strongest = (w, from, fan, n, live) => {
    /** @type {[number, number][]} */
    const all = [];
    w.forEach((v, k) => { const s = v * from[Math.floor(k / fan)]; if (s && live(k % fan)) all.push([k, s]); });
    return all.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, n).reverse();
  };

  return (r) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.drawImage(rest, 0, 0);
    c.scale(SHARP, SHARP);
    if (r) {
      const a = strongest(w1, r.input, HIDDEN, LIT_IN, (h) => r.hidden[h] > 0);
      const others = strongest(w2, r.hidden, 10, LIT_OUT, (o) => o !== r.digit), answer = strongest(w2, r.hidden, 10, HIDDEN, (o) => o === r.digit);
      const topA = Math.abs(a.at(-1)?.[1] ?? 1), topB = Math.abs(others.at(-1)?.[1] ?? 1), topC = Math.abs(answer.at(-1)?.[1] ?? 1);
      for (const [k, s] of a) line(c, inputs[Math.floor(k / HIDDEN)], hidden[k % HIDDEN], s, 0.5 * Math.abs(s) / topA, 0.6);
      for (const [k, s] of others) line(c, hidden[Math.floor(k / 10)], outputs[k % 10], s, 0.3 * Math.abs(s) / topB, 0.6);
      for (const [k, s] of answer) line(c, hidden[Math.floor(k / 10)], outputs[k % 10], s, 0.25 + 0.75 * Math.abs(s) / topC, 0.5 + 1.5 * Math.abs(s) / topC);
    }
    /** @param {number} v  from 0, dark, to 1, white */
    const shade = (v) => { const t = Math.max(0, Math.min(1, v)); return `rgb(${[42, 49, 61].map((d, i) => Math.round(d + ([230, 233, 238][i] - d) * t)).join(",")})`; };
    inputs.forEach(([x, y], i) => { // a pixel, leaning with its layer
      c.fillStyle = shade(r?.input[i] ?? 0);
      c.beginPath(); c.moveTo(x - 2.6, y - 5.5); c.lineTo(x + 2.6, y - 2.7); c.lineTo(x + 2.6, y + 5.5); c.lineTo(x - 2.6, y + 2.7); c.fill();
    });
    const most = r ? Math.max(...r.hidden) || 1 : 1;
    hidden.forEach(([x, y], i) => {
      c.fillStyle = shade((r?.hidden[i] ?? 0) / most);
      c.strokeStyle = "#8a93a3"; c.lineWidth = 0.6;
      c.beginPath(); c.arc(x, y, 3.6, 0, 7); c.fill(); c.stroke();
    });
    c.textAlign = "center"; c.textBaseline = "middle"; c.font = "600 11px system-ui, sans-serif";
    outputs.forEach(([x, y], i) => {
      const p = r?.chance[i] ?? 0;
      c.fillStyle = shade(p);
      c.strokeStyle = "#8a93a3"; c.lineWidth = 0.8;
      c.beginPath(); c.arc(x, y, 8.6, 0, 7); c.fill(); c.stroke();
      c.fillStyle = p > 0.5 ? "#0e1014" : "#c3c9d3";
      c.fillText(String(i), x, y + 0.5);
    });
  };
}
