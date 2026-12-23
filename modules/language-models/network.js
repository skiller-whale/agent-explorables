// The network in the machine learning explainer: nine pixels wired straight to four outputs, trained for real.
// Everything is worked out when the page loads, from a fixed seed, so every coach sees the same run.

/** The four symbols, in output order, each as nine pixels from top left to bottom right. */
export const SYMBOLS = ["−", "+", "×", "/"];
export const GRIDS = ["000111000", "010111010", "101010101", "001010100"].map((s) => [...s].map(Number));

/** How many examples it trains on. */
export const N = 400;
/** How far each example moves the weights: little enough that one update doesn't fix the first answer. */
const RATE = 0.1;
/** With this seed the untrained network gets the first example, a plus, wrong. */
const SEED = 9;

/** @typedef {number[][]} Weights  one row of nine per output */

/**
 * How likely the network thinks each symbol is.
 * @param {Weights} w @param {number[]} x
 */
export function predict(w, x) {
  const z = w.map((r) => r.reduce((s, v, i) => s + v * x[i], 0));
  const e = z.map((v) => Math.exp(v - Math.max(...z)));
  const sum = e.reduce((a, b) => a + b);
  return e.map((v) => v / sum);
}

/** @param {number[]} p */
export const best = (p) => p.indexOf(Math.max(...p));

function train() {
  let s = SEED;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 9; i++) rnd();
  /** @type {Weights} */
  let w = GRIDS.map(() => Array.from({ length: 9 }, () => Math.trunc((rnd() * 2 - 1) * 60) / 100)); // two decimals, so the sums shown add up

  // every four examples hold each symbol once, shuffled, and a plus comes first
  /** @type {number[]} */
  const examples = [];
  while (examples.length < N) {
    const four = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [four[i], four[j]] = [four[j], four[i]];
    }
    examples.push(...four);
  }
  const plus = examples.indexOf(1);
  [examples[0], examples[plus]] = [examples[plus], examples[0]];

  // gradient descent, one example at a time
  const weights = [w];
  for (const y of examples) {
    const p = predict(w, GRIDS[y]);
    w = w.map((r, o) => r.map((v, i) => v - RATE * (p[o] - (o === y ? 1 : 0)) * GRIDS[y][i]));
    weights.push(w);
  }
  return { examples, weights };
}

/** examples[i] is the symbol shown i-th; weights[i] are the weights before it, weights[i + 1] after. */
export const { examples, weights } = train();
