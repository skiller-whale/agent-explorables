// Drive the machine learning explainer in headless Chrome the way a coach would, and check what it shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "../tools/serve.mjs";
import { launchChrome } from "../tools/cdp.mjs";
import { normalise, readDigit } from "../modules/language-models/digit-net.js";
import { GRIDS, N, best, examples, predict, weights } from "../modules/language-models/network.js";

const PAGE = "modules/language-models/machine-learning.html";

test("the network: wrong about the first example before training, right about all four after", () => {
  assert.equal(examples.length, N);
  assert.equal(examples[0], 1);
  assert.notEqual(best(predict(weights[0], GRIDS[1])), 1);
  assert.notEqual(best(predict(weights[1], GRIDS[1])), 1, "one example isn't enough");
  GRIDS.forEach((g, y) => {
    const p = predict(weights[N], g);
    assert.equal(best(p), y);
    assert.ok(p[y] > 0.8);
  });
});

test("the digit network: an empty pad has no answer, and a drawing's size and place don't change it", () => {
  assert.equal(normalise(new Float32Array(784)), null);
  assert.equal(readDigit(new Float32Array(784)), null);
  const one = (/** @type {number} */ x, /** @type {number} */ y0, /** @type {number} */ y1) => Float32Array.from({ length: 784 }, (_, i) => Math.abs(i % 28 - x) < 1.5 && i / 28 > y0 && i / 28 < y1 ? 1 : 0);
  assert.equal(readDigit(one(14, 4, 24))?.digit, 1);
  assert.equal(readDigit(one(5, 10, 22))?.digit, 1);
});

test("machine learning explainer: inputs go through, the training plays, and every note is placed clear", async () => {
  const server = await startServer({ port: 8461 });
  const chrome = await launchChrome({ width: 1280, height: 720 });
  try {
    const page = await chrome.newPage();
    /** @param {string} js */
    const get = async (js) => page.evaluate(js);
    const text = (/** @type {string} */ sel) => get(`document.querySelector(${JSON.stringify(sel)}).textContent`);
    /** @param {string} sel @param {number} [i] */
    const click = (sel, i = 0) => get(`document.querySelectorAll(${JSON.stringify(sel)})[${i}].dispatchEvent(new MouseEvent("click", { bubbles: true }))`);
    /** @param {string} js @param {number} [ms] */
    const until = async (js, ms = 4000) => {
      for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 50))) if (await get(js)) return;
      assert.fail(`never true: ${js}`);
    };
    const output = (/** @type {string} */ t) => until(`document.querySelector("#out").textContent === ${JSON.stringify(t)}`);

    // The task: the × has been sent through to begin with.
    await page.goto(new URL(PAGE, server.url).href);
    assert.equal(await text("#proc"), "Process");
    assert.equal(await text("#out"), "×");
    await click(".pick", 2);
    await click(".pick", 0);
    assert.equal(await text("#out"), "−");

    // The program, and the grid that was sent stays sent.
    await get(`explorable.go(2)`);
    assert.match(String(await text("#proc")), /top middle is on/);
    assert.equal(await get(`document.querySelectorAll(".px.key").length`), 0); // no one cell decides a minus
    await click(".pick", 1);
    assert.equal(await get(`[...document.querySelectorAll(".pick")[1].querySelectorAll(".px")].findIndex((c) => c.matches(".key"))`), 1);
    await click(".pick", 0);
    assert.equal(await text("#out"), "−");
    await get(`explorable.go(4)`);
    assert.equal(await text("#proc"), "Model");

    // The sums behind the outputs, and the weight of a line under the mouse.
    await get(`explorable.go(7)`);
    assert.match(String(await text("#calc")), /= .* → 40%/);
    await get(`document.querySelector(".hit[data-o='1'][data-i='4']").dispatchEvent(new PointerEvent("pointermove", { clientX: 600, clientY: 300 }))`);
    assert.equal(await text("#tip text"), await get(`document.querySelector(".term.hot").textContent.split("×")[1].trim()`));

    // Training: a wrong answer, a change to the weights, then as many examples as the coach likes.
    const width = () => get(`document.querySelector(".w[data-i='1']").style.strokeWidth`);
    await get(`explorable.go(10)`);
    assert.equal(await text("#verdict"), "Wrong");
    const before = await width();
    await get(`explorable.go(11)`);
    assert.notEqual(await width(), before);
    await get(`explorable.go(12)`);
    assert.equal(await text("#count"), `Example 2 of ${N}`);
    await click("#more");
    assert.equal(await text("#count"), `Example 3 of ${N}`);

    // The rest plays through to the end; leaving part way stops it.
    await get(`explorable.go(13)`);
    await new Promise((r) => setTimeout(r, 300));
    await get(`explorable.go(10)`);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await text("#count"), `Example 1 of ${N}`);
    await get(`explorable.go(12)`);
    await get(`explorable.go(13)`);
    await until(`document.querySelector("#count").textContent === "Example ${N} of ${N}" && document.querySelector("#slider").value === "${N}"`, 12000);
    assert.equal(await get(`document.querySelectorAll("#net .top").length`), 0, "no output is picked out");

    // The slider goes back to the untrained weights, and stops the training if it's still playing.
    const trained = await width();
    const slide = (/** @type {number} */ t) => get(`(() => { const s = document.querySelector("#slider"); s.value = ${t}; s.dispatchEvent(new Event("input")); })()`);
    await slide(0);
    assert.equal(await width(), before);
    await slide(N);
    assert.equal(await width(), trained);

    // The trained network answers all four; the weight grids are only on the next step.
    await get(`explorable.go(14)`);
    for (const [i, s] of ["−", "+", "×", "/"].entries()) {
      await click("#choose .pick", i);
      assert.equal(await text("#says"), s);
    }
    const heat = () => get(`getComputedStyle(document.querySelector("#heat")).display`);
    assert.equal(await heat(), "none");
    await get(`explorable.go(15)`);
    assert.notEqual(await heat(), "none");

    // The digits: the network reads the one that's there, then nothing, then one that's drawn.
    await get(`explorable.go(16)`);
    await output("4");
    await click("#clear");
    assert.equal(await text("#out"), "");
    await get(`(() => { const p = document.querySelector("#pad"), r = p.getBoundingClientRect();
      const at = (type, x, y) => p.dispatchEvent(new PointerEvent(type, { clientX: r.x + r.width * x, clientY: r.y + r.height * y }));
      at("pointerdown", .3, .2); at("pointermove", .7, .2); at("pointermove", .45, .85); at("pointerup", .45, .85); })()`);
    assert.equal(await text("#out"), "7");

    // Language: the next word is already there.
    await get(`explorable.go(17)`);
    assert.equal(await text("#out"), "mat");

    assert.deepEqual(await get(`explorable.check()`), []);

    // Chrome asks for /favicon.ico by itself; the site has none.
    assert.deepEqual(page.consoleMessages.filter((m) => ["error", "exception"].includes(m.type) && !m.text.includes("favicon.ico")), []);
  } finally {
    await chrome.close();
    await server.close();
  }
});
