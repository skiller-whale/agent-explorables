// The machine learning explainer: tell four symbols apart in a 3x3 grid, first with a program, then with a small
// neural network that is trained on the page, then the same idea applied to language. It uses the hooks
// explainers' harness.js for the steps and notes, and draws its own panel.
//
// To change the notes, open the page with ?edit and type into them.

import { start } from "../hooks/harness.js";
import { SYMBOLS, GRIDS, N, examples, weights, predict, best } from "./network.js";
import { DIGITS } from "./digits.js";
import { readDigit } from "./digit-net.js";
import { digitView, WIDTH, HEIGHT } from "./digit-view.js";

/** @typedef {import("../hooks/harness.js").Step} Step */

/**
 * What the panel shows at a step. Either the input, process, output picture:
 * @typedef {object} Flow
 * @property {"grids" | "digits" | "words"} flow  what's on the left
 * @property {string} [label]  the words in the box (the digits show their network there, and the words a drawing of one)
 * @property {boolean} [code]  or the example program
 * @property {number} [first]  the grid that is sent through to begin with
 */
/**
 * or the network:
 * @typedef {object} Net
 * @property {"one" | "train" | "try" | "learned"} net
 * @property {boolean} [calc]  the sums behind the outputs, in place of the percentages and the answer
 * @property {string[]} [focus]  the parts to look at (the rest are dimmed)
 * @property {"list" | "guess" | "update" | "more" | "rest"} [phase]  how far training has got
 */

const PROGRAM = [
  [["kw", "if"], ["", " top middle is on:"]],
  [["kw", "    return "], ["st", '"+"']],
  [["kw", "else if"], ["", " top left is on:"]],
  [["kw", "    return "], ["st", '"×"']],
  [["kw", "else if"], ["", " top right is on:"]],
  [["kw", "    return "], ["st", '"/"']],
  [["kw", "else"], ["", ":"]],
  [["kw", "    return "], ["st", '"−"']],
];
const WORDS = "The cat sat on the";
const NEXT_WORD = "mat";
/** For each symbol, the branch of the program that answers it and the cell that decides it (none, for the minus). */
const BRANCH = [[3, []], [0, [1]], [1, [0]], [2, [2]]];

/** @type {(Step & { view: Flow | Net, wide?: number })[]}  wide: how wide the note can be, if not 460 */
const steps = [
  { title: "The task", state: null, view: { flow: "grids", label: "Process", first: 2 },
    note: { html: "<p>To explain machine learning, we’re going to look at a very simple task:</p><p>Take a list of 9 pixels representing one of the pictures on the left and work out whether it is a minus, plus, multiply or divide symbol.</p><p>We can assume there will be no other inputs.</p>", at: "#corner", side: "center" } },
  { title: "The task", state: null, view: { flow: "grids", label: "???" },
    note: { html: "<p>How could you write a program to do this task?</p>", at: "#proc", side: "above" } },
  { title: "An example program", state: null, view: { flow: "grids", code: true },
    note: { html: "<p>Here is one way to do it.</p>", at: "#proc", side: "above" } },
  { title: "Input and output", state: null, wide: 400, view: { flow: "grids", code: true },
    note: { html: "<p>This program establishes a relationship between the input and output. We have used our human intelligence to notice the pattern and write it in code.</p>", at: "#proc", side: "above" } },
  { title: "Another way", state: null, wide: 400, view: { flow: "grids", label: "Model" },
    note: { html: "<p>Another way to establish a relationship between an input and output is to use machine learning to create a statistical model.</p>", at: "#proc", side: "above" } },

  { title: "A neural network", state: null, wide: 360, view: { net: "one" },
    note: { html: "<p>This is a very small neural network. We haven’t trained it yet, so it produces random results.</p>", at: "#top", side: "above" } },
  { title: "The input", state: null, wide: 300, view: { net: "one", focus: ["single", "nodes"] },
    note: { html: "<p>Each cell becomes an input neuron.</p><p>Empty is 0, full is 1.</p>", at: "#single .cap", side: "above" } },
  { title: "The weights", state: null, view: { net: "one", calc: true, focus: ["nodes", "edges", "outs", "calc"] },
    note: { html: "<p>In this simple network, every input neuron is connected to every output neuron.</p><p>The output neuron’s value is calculated by multiplying every input neuron’s value by a <strong>weight</strong>, which is a floating point number which might be positive (blue) or negative (red).</p>", at: "#beside", side: "center" } },
  { title: "The output", state: null, wide: 500, view: { net: "one", focus: ["outs", "bars", "answer"] },
    note: { html: "<p>Each output neuron represents a symbol, and its value is that symbol’s probability.</p><p>In this case, the network incorrectly believes the input is most likely the divides symbol with a 40% likelihood.</p>", at: "#outs", side: "above" } },

  { title: "Training examples", state: null, wide: 330, view: { net: "train", phase: "list", focus: ["queue"] },
    note: { html: "<p>To train the network, we need lots of examples of inputs and correct outputs.</p>", at: "#queue .cap", side: "above" } },
  { title: "The first example", state: null, wide: 380, view: { net: "train", phase: "guess" },
    note: { html: "<p>We run an example through the network and compare its answer with the correct one.</p>", at: "#above", side: "center" } },
  { title: "The weights change", state: null, wide: 440, view: { net: "train", phase: "update" },
    note: { html: "<p>Using a machine learning algorithm, we update the weights slightly in the direction of the right answer.</p><p>The network is now slightly more likely to produce the correct answer.</p>", at: "#top", side: "above" } },
  { title: "More examples", state: null, view: { net: "train", phase: "more" },
    note: { html: "<p>We then do the same with the next example.</p>", at: "#top", side: "above" } },
  { title: "The rest of the training", state: null, view: { net: "train", phase: "rest" },
    note: { html: "<p>We repeat this for all of our examples.</p><p>After this, the network is fully trained.</p>", at: "#above", side: "center" } },

  { title: "The trained network", state: null, wide: 380, view: { net: "try" },
    note: { html: "<p>Now, the network correctly recognises all four symbols to a high degree of certainty.</p>", at: "#above", side: "center" } },
  { title: "What the network learned", state: null, view: { net: "learned", focus: ["outs", "heat"] },
    note: { html: "<p>If we visualise the weights for each output neuron, we can see what the network has learned about each symbol.</p><p>For example, the network has learned that the middle left and right cells make it much more likely the symbol is a minus, while the top and bottom cells make it much less likely. Together, these insights lead to the correct output.</p><p>What else has the network learned?</p>", at: "#middle", side: "center" } },

  { title: "When to use machine learning", state: null, view: { flow: "digits" },
    note: { html: "<p>Our task was very simple, so machine learning doesn’t necessarily make much sense.</p><p>Machine learning is much more useful when it would be hard for us to imagine what the relationship between the input and output could be. For example, recognising handwritten digits.</p>", at: "#over", side: "center" } },
  { title: "Language", state: null, wide: 420, view: { flow: "words" },
    note: { html: "<p>This is true even for ridiculously hard problems, like working out what word should come next in a sentence.</p>", at: "#over", side: "center" } },
];

const view = /** @type {HTMLElement} */ (document.querySelector("#view"));
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
/** @param {string} q */
const $ = (q) => /** @type {SVGElement} */ (view.querySelector(q));
/** @param {string} q */
const $$ = (q) => /** @type {NodeListOf<SVGElement>} */ (view.querySelectorAll(q));

let was = -1; // the step the panel last drew
let picked = -1; // the input the coach last sent through, or -1
let run = 0; // counts changes of what's showing, so that anything still playing from before stops

/**
 * A 3x3 grid with its top left at x, y.
 * @param {number[]} g @param {number} x @param {number} y @param {number} size
 */
const grid = (g, x, y, size) => {
  const gap = size * 0.05, c = (size - 2 * gap) / 3;
  return g.map((v, i) => `<rect class="px${v ? " on" : ""}" x="${x + (i % 3) * (c + gap)}" y="${y + Math.floor(i / 3) * (c + gap)}" width="${c}" height="${c}" rx="${c * 0.12}"/>`).join("");
};
/** @param {number} x @param {number} y @param {string} t */
const cap = (x, y, t) => `<text class="cap" x="${x}" y="${y}">${t}</text>`;

/**
 * Call fn for each thing the coach can click, on a click or Enter or Space.
 * @param {string} q @param {(i: number) => void} fn
 */
function clickable(q, fn) {
  $$(q).forEach((el, i) => {
    el.addEventListener("click", () => fn(i));
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(i); } });
  });
}

// ---- input, process, output

const MID = 308;

/**
 * A symbol of a network, with its middle at x, y: plain grey, and trailing off to show that there's more of it.
 * @param {number} x @param {number} y
 */
function sketch(x, y) {
  const layers = [3, 4, 3].map((n, l) => Array.from({ length: n }, (_, i) => [x + (l - 1) * 58, y - 8 + (i - (n - 1) / 2) * 30]));
  const lines = layers.slice(1).flatMap((to, l) => layers[l].flatMap(([x1, y1]) => to.map(([x2, y2]) => `<path d="M${x1} ${y1}L${x2} ${y2}"/>`)));
  /** @param {number} cx @param {number} cy @param {number} dx @param {number} dy */
  const more = (cx, cy, dx, dy) => [-1, 0, 1].map((k) => `<circle class="more" cx="${cx + k * dx}" cy="${cy + k * dy}" r="1.8"/>`).join("");
  return `<g id="sketch">${lines.join("")}${layers.flat().map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="9"/>`).join("")}
    ${layers.map((l) => more(l[0][0], l[l.length - 1][1] + 23, 0, 6)).join("")}${more(x - 86, y - 8, 6, 0)}${more(x + 86, y - 8, 6, 0)}</g>`;
}

const PAD = 210; // the size of the drawing pad

/** @param {Flow} v */
function drawFlow(v) {
  const words = v.flow === "words", digits = v.flow === "digits", grids = v.flow === "grids";
  const n = grids ? 4 : 1, size = digits ? PAD : 88, step = 118;
  const bw = grids ? 330 : digits ? WIDTH : 220, bh = grids ? 264 : digits ? HEIGHT : 170;
  const mid = grids ? MID : 330; // the digits and the words share their centre lines, so that the picture stays put between them
  const left = 628 - bw / 2, right = 628 + bw / 2;
  const top = (/** @type {number} */ i) => mid + (i - (n - 1) / 2) * step - size / 2;
  const x = digits ? 150 : 190, w = words ? 250 : size;

  /** @param {number} i */
  const input = (i) => words ? `<text x="${x - 60 + w / 2}" y="${mid}" font-size="24">${WORDS}</text>`
    : digits ? `<text id="hint" class="cap" x="${x + w / 2}" y="${mid}">Draw a digit</text>`
    : grid(GRIDS[i], x + 10, top(i) + 10, size - 20);
  const fx = words ? x - 60 : x;
  const end = fx + w;

  view.innerHTML = `<svg viewBox="0 0 1256 596">
    ${cap(fx + w / 2, top(0) - 26, "Input")}
    ${Array.from({ length: n }, (_, i) => `<path class="wire" d="M${end + 8} ${top(i) + size / 2} C${end + 110} ${top(i) + size / 2} ${left - 110} ${mid} ${left} ${mid}"/>`).join("")}
    <path class="wire" id="wire-out" d="M${right} ${mid} H958"/>
    ${Array.from({ length: n }, (_, i) => `<g ${grids ? `class="pick" role="button" tabindex="0" aria-label="Grid showing ${SYMBOLS[i]}"` : `class="given"`}><rect class="frame" x="${fx}" y="${top(i)}" width="${w}" height="${size}" rx="8"/>${input(i)}</g>`).join("")}
    <g id="proc"><rect x="${left}" y="${mid - bh / 2}" width="${bw}" height="${bh}" rx="10"/>${v.code
      ? `<rect class="branch" x="${left + 14}" width="${bw - 28}" height="56" rx="6"/>` + PROGRAM.map((l, i) => `<text class="mono" x="${left + 28}" y="${mid + (i - 3.5) * 28}">${l.map(([c, t]) => `<tspan class="${c}">${t}</tspan>`).join("")}</text>`).join("")
      : grids ? `<text x="628" y="${mid}" font-size="21">${v.label ?? ""}</text>` : words ? sketch(628, mid) : ""}</g>
    ${cap(1018, mid - 86, "Output")}
    <g id="out"><rect x="958" y="${mid - 60}" width="120" height="120" rx="10"/><g></g></g>
    ${digits ? `<g id="clear" class="btn" role="button" tabindex="0"><rect x="${x + w / 2 - 45}" y="${top(0) + size + 14}" width="90" height="32" rx="6"/><text x="${x + w / 2}" y="${top(0) + size + 30}">Clear</text></g>` : ""}
    <rect id="corner" x="816" y="14" width="428" height="196" fill="none"/>
    <rect id="over" x="376" y="${mid - bh / 2 - (digits ? 164 : 90)}" width="504" height="${digits ? 140 : 66}" fill="none"/>
  </svg>`;

  /** Light the lines and show an answer, or nothing. @param {string | null} t @param {number} [i]  the input it's for */
  const answer = (t, i = 0) => {
    $$(".wire").forEach((p, j) => p.classList.toggle("on", t !== null && j === i));
    $("#wire-out").classList.toggle("on", t !== null);
    $("#out").classList.toggle("full", t !== null);
    $("#out g").innerHTML = t === null ? "" : `<text x="1018" y="${mid}" font-size="${words ? 30 : 60}" font-weight="600">${t}</text>`;
  };
  if (words) return answer(NEXT_WORD);
  if (digits) {
    const brain = document.createElement("canvas");
    brain.id = "brain";
    brain.setAttribute("aria-label", "The network that reads the digit");
    Object.assign(brain.style, { left: `${left}px`, top: `${mid - bh / 2}px`, width: `${bw}px`, height: `${bh}px` });
    view.append(brain);
    const paintNet = digitView(brain);
    return pad(x, top(0), (r) => { paintNet(r); answer(r && String(r.digit)); });
  }

  /** @param {number} i */
  function send(i) {
    picked = i;
    $$(".pick").forEach((p, j) => p.classList.toggle("sel", j === i));
    if (v.code) {
      const [branch, cells] = /** @type {[number, number[]]} */ (BRANCH[i]);
      $(".branch").setAttribute("y", String(mid + (branch * 2 - 4) * 28));
      $(".branch").classList.add("on");
      $$(".pick").forEach((p, j) => p.querySelectorAll(".px").forEach((c, k) => c.classList.toggle("key", j === i && cells.includes(k))));
    }
    answer(SYMBOLS[i], i);
  }
  clickable(".pick", send);
  if (picked < 0 && v.first !== undefined) picked = v.first;
  if (picked >= 0 && picked < n) send(picked);
}

/**
 * A pad to draw a digit on, which starts with one from MNIST. The network reads it as it's drawn.
 * @param {number} x @param {number} y @param {(r: import("./digit-net.js").Reading | null) => void} show
 */
function pad(x, y, show) {
  const Q = 10; // the strokes are drawn at ten times the size of the 28x28 picture, then averaged down
  const see = document.createElement("canvas"), big = document.createElement("canvas");
  see.id = "pad";
  see.setAttribute("aria-label", "Drawing pad");
  see.width = see.height = 28;
  big.width = big.height = 28 * Q;
  Object.assign(see.style, { left: `${x}px`, top: `${y}px`, width: `${PAD}px`, height: `${PAD}px` });
  view.append(see);
  const c = /** @type {CanvasRenderingContext2D} */ (see.getContext("2d")), b = /** @type {CanvasRenderingContext2D} */ (big.getContext("2d", { willReadFrequently: true }));
  Object.assign(b, { lineWidth: 2.4 * Q, lineCap: "round", lineJoin: "round", strokeStyle: "#fff", imageSmoothingEnabled: false });

  const read = () => {
    const from = b.getImageData(0, 0, 28 * Q, 28 * Q).data, ink = new Float32Array(784), out = c.createImageData(28, 28);
    for (let i = 0; i < from.length; i += 4) {
      const p = i / 4, k = Math.floor(p / (28 * Q) / Q) * 28 + Math.floor((p % (28 * Q)) / Q);
      ink[k] += from[i] * from[i + 3] / 65025 / (Q * Q);
    }
    ink.forEach((v, k) => out.data.set([255, 255, 255, v * 255], k * 4));
    c.putImageData(out, 0, 0);
    const r = readDigit(ink);
    $("#hint").style.display = r ? "none" : "";
    show(r);
  };

  const mine = run; // a click elsewhere, or Clear, before the picture has loaded wins
  let touched = false;
  const img = new Image();
  img.onload = () => { if (mine === run && !touched) { b.drawImage(img, 0, 0, 28 * Q, 28 * Q); read(); } };
  img.src = DIGITS[0].src;

  /** @type {[number, number] | undefined} */
  let last;
  /** @param {PointerEvent} e @returns {[number, number]} */
  const where = (e) => { const r = see.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 28 * Q, (e.clientY - r.top) / r.height * 28 * Q]; };
  /** @param {PointerEvent} e */
  const draw = (e) => {
    const to = where(e), [x0, y0] = last ?? to;
    b.beginPath(); b.moveTo(x0, y0); b.lineTo(...to); b.stroke();
    last = to;
    read();
  };
  see.addEventListener("pointerdown", (e) => { touched = true; last = undefined; if (e.isTrusted) see.setPointerCapture(e.pointerId); draw(e); });
  see.addEventListener("pointermove", (e) => { if (last) draw(e); });
  for (const t of /** @type {const} */ (["pointerup", "pointercancel"])) see.addEventListener(t, () => { last = undefined; });
  clickable("#clear", () => { touched = true; b.clearRect(0, 0, 28 * Q, 28 * Q); read(); });
}

/** @param {number} ms */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the network

const NX = 400, OX = 800;
const ny = (/** @type {number} */ i) => 156 + i * 47;
const oy = (/** @type {number} */ o) => 176 + o * 111;
const ROW = 58, WIN = 7, WTOP = 132;

function buildNet() {
  const pairs = weights[0].flatMap((r, o) => r.map((_, i) => ({ o, i })));
  view.innerHTML = `<svg viewBox="0 0 1256 596"><g id="net">
    <g class="part" id="edges">${pairs.map(({ o, i }) => `<line class="w" data-o="${o}" data-i="${i}" x1="${NX + 16}" y1="${ny(i)}" x2="${OX - 28}" y2="${oy(o)}"/>`).join("")}${pairs.map(({ o, i }) => `<line class="hit" data-o="${o}" data-i="${i}" x1="${NX + 16}" y1="${ny(i)}" x2="${OX - 28}" y2="${oy(o)}"/>`).join("")}</g>
    <g class="part" id="nodes">${GRIDS[0].map((_, i) => `<g><circle class="nd" cx="${NX}" cy="${ny(i)}" r="16"/><text class="nt" x="${NX}" y="${ny(i)}"></text></g>`).join("")}</g>
    <g class="part" id="outs">${SYMBOLS.map((s, o) => `<g class="o"><circle class="on-out" cx="${OX}" cy="${oy(o)}" r="28"/><text class="os" x="${OX}" y="${oy(o)}" font-size="30" font-weight="600">${s}</text></g>`).join("")}</g>
    <g class="part" id="bars">${SYMBOLS.map((_, o) => `<g class="o"><rect class="track" x="${OX + 44}" y="${oy(o) - 10}" width="110" height="20" rx="3"/><rect class="bar" x="${OX + 44}" y="${oy(o) - 10}" height="20" rx="3"/><text class="pct" x="${OX + 212}" y="${oy(o)}"></text></g>`).join("")}</g>
    <g class="part" id="calc">${SYMBOLS.map((_, o) => `<g class="block" data-o="${o}"><rect x="${OX + 40}" y="${oy(o) - 48}" width="312" height="96" fill="transparent"/>` + [0, 1, 2, 3].map((l) => `<text class="mono" x="${OX + 48}" y="${oy(o) - 33 + l * 22}">${l < 3
      ? [0, 1, 2].map((c) => `<tspan class="term" data-o="${o}" data-i="${l * 3 + c}"></tspan>${l * 3 + c < 8 ? " + " : ""}`).join("")
      : `<tspan class="sum"></tspan>`}</text>`).join("") + "</g>").join("")}</g>

    <g class="part" id="single"></g>
    <g class="part" id="choose">${GRIDS.map((g, i) => `<g class="pick" role="button" tabindex="0" aria-label="Grid showing ${SYMBOLS[i]}"><rect class="frame" x="150" y="${oy(i) - 44}" width="88" height="88" rx="8"/>${grid(g, 160, oy(i) - 34, 68)}</g>`).join("")}</g>

    <g class="part" id="queue">
      <clipPath id="clip"><rect x="96" y="${WTOP}" width="188" height="${ROW * WIN}"/></clipPath>
      ${cap(190, WTOP - 22, "Training examples")}
      <rect id="window" x="96" y="${WTOP}" width="188" height="${ROW * WIN}" fill="transparent"/>
      <g clip-path="url(#clip)"><g id="rows">${examples.map((y, i) => `<g class="row">${grid(GRIDS[y], 122, WTOP + i * ROW + 9, 40)}<path class="wire" d="M178 ${WTOP + i * ROW + ROW / 2} h26 m-6 -5 l6 5 l-6 5"/><text x="240" y="${WTOP + i * ROW + ROW / 2}" font-size="28">${SYMBOLS[y]}</text></g>`).join("")}
        <rect id="here" x="104" width="172" height="${ROW - 6}" rx="8"/></g></g>
      <text class="cap" id="count" x="190" y="${WTOP + ROW * WIN + 22}"></text>
    </g>
    <g id="more" class="btn" role="button" tabindex="0"><rect x="306" y="557" width="150" height="32" rx="6"/><text x="381" y="573">Next example</text></g>

    <g class="part answer" id="answer">${cap(1130, 212, "Answer")}<rect x="1075" y="230" width="110" height="110" rx="10"/><text id="says" x="1130" y="285" font-size="56" font-weight="600"></text>
      <text class="verdict" id="verdict" x="1130" y="362"></text></g>
    <g class="part answer" id="correct">${cap(1130, 412, "Correct answer")}<rect x="1090" y="430" width="80" height="80" rx="10"/><text id="should" x="1130" y="470" font-size="40" font-weight="600"></text></g>
    <g class="part" id="heat"></g>
    <g class="part" id="ends">${cap(334, 576, "Untrained")}${cap(860, 576, "Trained")}</g>
    <rect id="middle" x="426" y="90" width="336" height="500" fill="none"/>
    <rect id="above" x="364" y="62" width="484" height="60" fill="none"/>
    <rect id="beside" x="10" y="100" width="356" height="488" fill="none"/>
    <rect id="top" x="416" y="146" width="356" height="4" fill="none"/>
    <g id="tip"><rect width="64" height="28" rx="6"/><text x="32" y="14"></text></g>
  </g></svg><input type="range" id="slider" min="0" max="${N}" step="1" aria-label="How far through the training">`;

  const c = 31, last = weights[N];
  $("#heat").innerHTML = last.map((r, o) => r.map((v, i) => {
    const x = OX + 52 + (i % 3) * (c + 2), y = oy(o) - 1.5 * c - 2 + Math.floor(i / 3) * (c + 2);
    return `<rect x="${x}" y="${y}" width="${c}" height="${c}" rx="3" fill="color-mix(in srgb, var(--${v < 0 ? "neg" : "pos"}) ${Math.min(100, Math.abs(v) / 1.5 * 100).toFixed(0)}%, #232934)"/>`
      + (Math.abs(v) >= 0.75 ? `<text class="sign" x="${x + c / 2}" y="${y + c / 2}">${v < 0 ? "−" : "+"}</text>` : "");
  }).join("")).join("");

  clickable("#choose .pick", (i) => { picked = i; $$("#choose .pick").forEach((p, j) => p.classList.toggle("sel", j === i)); show(GRIDS[i], last); });
  $$(".hit").forEach((l) => {
    l.addEventListener("pointermove", (e) => {
      const r = view.getBoundingClientRect(), k = r.width / view.offsetWidth;
      $("#tip").setAttribute("transform", `translate(${((e.clientX - r.left) / k + 12).toFixed(1)} ${((e.clientY - r.top) / k - 36).toFixed(1)})`);
      if (hot !== l) { hot = l; drawHot(); }
    });
    l.addEventListener("pointerleave", () => { hot = undefined; drawHot(); });
  });
  // over a sum: only its own output neuron and lines
  $$(".block").forEach((b) => {
    /** @param {boolean} on */
    const only = (on) => {
      $$(".w, .block").forEach((e) => e.classList.toggle("faded", on && e.dataset.o !== b.dataset.o));
      $$("#outs .o").forEach((e, o) => e.classList.toggle("faded", on && String(o) !== b.dataset.o));
    };
    b.addEventListener("pointerenter", () => only(true));
    b.addEventListener("pointerleave", () => only(false));
  });
  slider().addEventListener("input", () => { run++; paint(Number(slider().value)); });
  slider().addEventListener("pointerup", () => slider().blur()); // so that the arrow keys go back to moving the steps
  slider().addEventListener("keydown", (e) => e.stopPropagation());
  clickable("#more", () => example(Math.min(done + 1, N - 1), true));
}

const slider = () => /** @type {HTMLInputElement} */ (view.querySelector("#slider"));

/** @type {SVGElement | undefined} */
let hot; // the line under the mouse
/** @type {number[][]} */
let shown = weights[0]; // the weights on the screen

/** @param {number} v */
const num = (v) => v.toFixed(2).replace("-0.00", "0.00").replace("-", "−");

/** Show the weight of the line under the mouse, fade the other lines, and pick it out in the sums. */
function drawHot() {
  const o = hot?.dataset.o, i = hot?.dataset.i;
  $$(".w, .term").forEach((e) => e.classList.toggle("hot", !!hot && e.dataset.o === o && e.dataset.i === i));
  $("#tip").classList.toggle("on", !!hot);
  $("#edges").classList.toggle("one", !!hot);
  if (!hot) return;
  const v = shown[Number(o)][Number(i)];
  $("#tip text").textContent = num(v);
  $("#net").style.setProperty("--hot", `var(--${v < 0 ? "neg" : "pos"})`);
}

/** @param {number[][]} w */
function drawWeights(w) {
  shown = w;
  drawHot();
  $$(".w").forEach((l) => {
    const v = w[Number(l.dataset.o)][Number(l.dataset.i)];
    l.style.strokeWidth = `${(0.5 + Math.abs(v) * 4).toFixed(2)}`;
    l.style.stroke = `var(--${v < 0 ? "neg" : "pos"})`;
  });
}

/**
 * Put an input through the network: its pixels, the lines that count, the percentages and the answer.
 * @param {number[]} x @param {number[][]} w
 */
function show(x, w) {
  drawWeights(w);
  $$(".w").forEach((l) => { l.style.opacity = x[Number(l.dataset.i)] ? "0.9" : "0.12"; });
  $$(".nd").forEach((n, i) => n.classList.toggle("on", !!x[i]));
  $$(".nt").forEach((n, i) => { n.textContent = String(x[i]); n.classList.toggle("on", !!x[i]); });
  const p = predict(w, x), b = best(p);
  ["#outs", "#bars"].forEach((g) => $$(`${g} .o`).forEach((e, o) => e.classList.toggle("top", o === b)));
  $$(".bar").forEach((e, o) => { e.style.width = `${(110 * p[o]).toFixed(1)}px`; });
  $$(".pct").forEach((e, o) => { e.textContent = `${Math.round(p[o] * 100)}%`; });
  $$(".term").forEach((e) => {
    const i = Number(e.dataset.i);
    e.textContent = `${x[i]} × ${num(w[Number(e.dataset.o)][i]).padStart(5)}`;
    e.classList.toggle("zero", !x[i]);
  });
  $$(".sum").forEach((e, o) => { e.textContent = `= ${num(w[o].reduce((s, v, i) => s + v * x[i], 0))} → ${Math.round(p[o] * 100)}%`; });
  $("#says").textContent = SYMBOLS[b];
  return b;
}

let done = -1; // the last example that has changed the weights

/** Scroll the examples to the i-th. @param {number} i  which may be part way between two */
function scrollTo(i) {
  $("#rows").style.transform = `translateY(${-Math.max(0, Math.min(N - WIN, i - 2)) * ROW}px)`;
  $("#here").setAttribute("y", String(WTOP + Math.round(i) * ROW + 3));
  $$(".row").forEach((r, j) => r.classList.toggle("done", j < Math.round(i)));
  $("#count").textContent = `Example ${Math.round(i) + 1} of ${N}`;
}

/**
 * Show an example before or after it changes the weights.
 * @param {number} i @param {boolean} after
 */
function at(i, after) {
  scrollTo(i);
  const y = examples[i], b = show(GRIDS[y], weights[after ? i + 1 : i]);
  $("#should").textContent = SYMBOLS[y];
  $("#verdict").textContent = b === y ? "Right" : "Wrong";
  $("#verdict").style.fill = `var(--${b === y ? "ok" : "neg"})`;
  if (after) done = i;
}

/**
 * Take the i-th example: the answer first, then the change to the weights.
 * @param {number} i @param {boolean} play
 */
async function example(i, play) {
  const mine = ++run;
  if (play && !still) {
    done = i; // from here a click moves on to the next, even before this one's change has shown
    at(i, false);
    await wait(1000);
    if (mine !== run) return;
  }
  at(i, true);
}

/**
 * The weights part way through the training, averaged over the examples around that point so that they
 * drift instead of jittering.
 * @param {number} t  how many examples have been taken, which may be part way between two
 */
function smooth(t) {
  const half = Math.min(16, t, N - t), lo = t - half, hi = t + half, steps = 16;
  return weights[0].map((r, o) => r.map((_, i) => {
    let sum = 0;
    for (let k = 0; k <= steps; k++) {
      const u = lo + (hi - lo) * k / steps, j = Math.min(N - 1, Math.floor(u));
      sum += weights[j][o][i] + (weights[j + 1][o][i] - weights[j][o][i]) * (u - j);
    }
    return sum / (steps + 1);
  }));
}

/** Take all the examples that are left: slowly while the weights change most, then faster. */
function rest() {
  const mine = ++run, from = Math.min(done + 1, N - 1), t0 = performance.now();
  const start = shown;
  const tick = (/** @type {number} */ now) => {
    if (mine !== run) return;
    const u = Math.min(1, Math.max(0, now - t0) / 10000), t = from + (N - from) * u ** 2;
    if (u === 1) return paint(N);
    scrollTo(Math.min(N - 1, t));
    slider().value = String(t);
    const ease = Math.min(1, u * 10), to = smooth(t); // from what was showing, without a jump
    drawWeights(to.map((r, o) => r.map((v, i) => start[o][i] + (v - start[o][i]) * ease)));
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** The weights after t examples. @param {number} t */
function paint(t) {
  scrollTo(Math.min(N - 1, t));
  slider().value = String(t);
  drawWeights(smooth(t));
}

/** Just the network and its weights, with nothing going through it. */
function bare() {
  $("#net").classList.add("fast");
  $$(".w").forEach((l) => { l.style.opacity = "0.8"; });
  $$("#net .top, #net .nd, #net .nt").forEach((e) => e.classList.remove("top", "on"));
  $$(".nt").forEach((e) => { e.textContent = ""; });
}

/** @param {Net} v @param {number} from  the step shown before this one */
function drawNet(v, from) {
  if (!view.querySelector("#net")) buildNet();
  run++;
  $("#net").classList.remove("fast");
  hot = undefined;
  const parts = { one: v.calc ? ["calc"] : ["single", "bars", "answer"], train: v.phase === "rest" ? ["queue", "ends"] : ["queue", "bars", "answer", "correct"], try: ["choose", "bars", "answer"], learned: ["choose", "heat"] }[v.net];
  $$(".part").forEach((p) => {
    p.classList.toggle("off", !["edges", "nodes", "outs", ...parts].includes(p.id));
    p.classList.toggle("dim", !!v.focus && !v.focus.includes(p.id));
  });
  $("#edges").classList.toggle("quiet", v.net === "one" && (v.focus ?? ["single"]).includes("single")); // no weights until they're explained
  $$("#net .faded").forEach((e) => e.classList.remove("faded"));
  slider().hidden = v.phase !== "rest";
  $("#more").style.display = v.phase === "more" ? "" : "none";
  $("#verdict").textContent = "";

  if (v.net === "one") {
    $("#single").innerHTML = `${cap(190, 214, "Input")}${grid(GRIDS[1], 115, 234, 150)}<path class="wire" d="M285 309 h74 m-9 -7 l9 7 l-9 7"/>`;
    show(GRIDS[1], weights[0]);
  } else if (v.net === "train") {
    const forward = from === was - 1;
    if (v.phase === "list") { done = -1; at(0, false); $("#here").style.display = "none"; $("#count").textContent = `${N} examples`; return; }
    $("#here").style.display = "";
    if (v.phase === "guess") { done = -1; at(0, false); }
    if (v.phase === "update") at(0, true);
    if (v.phase === "more") example(1, forward);
    if (v.phase === "rest") { bare(); if (forward && !still) rest(); else paint(N); }
  } else {
    if (picked < 0 || picked > 3) picked = 1;
    $$("#choose .pick").forEach((p, j) => p.classList.toggle("sel", v.net === "try" && j === picked));
    show(GRIDS[picked], weights[N]);
    if (v.net === "learned") $$(".top").forEach((e) => e.classList.remove("top")); // all four matter here
  }
}

start({
  edges: {},
  steps,
  inside: "#view",
  mustNotCover: ".pick, #proc, #out, #outs .o, #nodes circle, #bars .o, #calc text, #answer, #correct, #heat rect, #window, #count, .btn, #slider, #pad, .given, .cap",
  panels(i) {
    if (i === was) return; // drawn already: the engine is only placing the note again
    const from = was, v = steps[i].view;
    was = i;
    document.body.style.setProperty("--note", `${steps[i].wide ?? 460}px`);
    if ("flow" in v) {
      const before = from >= 0 ? steps[from].view : undefined;
      if (before && !("flow" in before && before.flow === v.flow)) picked = -1;
      run++;
      drawFlow(v);
    } else drawNet(v, from);
  },
});
