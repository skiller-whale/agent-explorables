// Drive the Enzyme to React Testing Library explainer in headless Chrome the way a coach would, and check what it shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "../tools/serve.mjs";
import { launchChrome } from "../tools/cdp.mjs";

const PAGE = "modules/refactoring-and-migrating/enzyme-to-rtl.html";

test("Enzyme to React Testing Library explainer: the rows, one file close up, the rows again, notes clear of what matters", async () => {
  const server = await startServer({ port: 8498 });
  const chrome = await launchChrome({ width: 1280, height: 720 });
  try {
    const page = await chrome.newPage();
    /** @param {string} js */
    const get = async (js) => page.evaluate(js);
    const where = () => get(`document.querySelector("#where").textContent`);
    const close = () => get(`document.querySelector("#main").dataset.view === "close"`);
    const text = (/** @type {string} */ sel) => get(`document.querySelector(${JSON.stringify(sel)}).textContent`);

    await page.goto(new URL(PAGE, server.url).href);
    assert.equal(await get(`document.title`), "Migration explainer: Enzyme to React Testing Library");
    assert.equal(await where(), "What this shows");
    assert.equal(await close(), false);
    assert.equal(await get(`document.querySelectorAll(".frow").length`), 8);

    // Close up: the prompt, then Jest fails, then a fresh call with the errors and the file.
    await get(`explorable.go(7)`);
    assert.equal(await close(), true);
    assert.match(await text("#chat"), /COMPONENT SOURCE/);
    await get(`explorable.go(15)`);
    assert.match(await text("#out"), /FAIL/);
    await get(`explorable.go(16)`);
    assert.equal(await get(`document.querySelectorAll("#chat .call").length`), 2);
    assert.match(await text("#chat .user.fresh"), /JEST ERRORS/);
    await get(`explorable.go(19)`);
    assert.match(await text("#filecode"), /MIGRATION STATUS/);

    // Back to the rows: three in four complete, the rest failed at the limit.
    await get(`explorable.go(24)`);
    assert.equal(await close(), false);
    assert.equal(await get(`document.querySelectorAll(".result.ok").length`), 6);
    assert.equal(await get(`document.querySelectorAll(".result.bad").length`), 2);

    // Tuning: the failed files, the shared problem picked out, then the tool run before and after the tweak.
    await get(`explorable.go(26)`);
    assert.equal(await get(`document.querySelectorAll("#ftable .fl.hl").length`), 6);
    await get(`explorable.go(27)`);
    assert.match(await text("#tterm"), /0 of 22 passed/);
    await get(`explorable.go(29)`);
    assert.match(await text("#tterm"), /20 of 22 passed/);
    assert.match(await text("#tprompt"), /TRANSLATIONS/);

    assert.deepEqual(await get(`explorable.check()`), []);
  } finally {
    await chrome.close();
    await server.close();
  }
});
