// Leave a comment on part of a page in edit mode, change it and delete it, and check what's saved for Claude.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { startServer } from "../tools/serve.mjs";
import { launchChrome } from "../tools/cdp.mjs";

const PAGE = "modules/language-models/machine-learning.html";

test("comments: only in edit mode; saved with the step and the element; can be changed and deleted", async () => {
  // served from a copy of the root, so that this can't touch the author's real comments
  const root = await mkdtemp(join(tmpdir(), "comments-"));
  await symlink(resolve(import.meta.dirname, "..", "modules"), join(root, "modules"));
  const server = await startServer({ port: 8471, root });
  const chrome = await launchChrome({ width: 1280, height: 720 });
  try {
    const page = await chrome.newPage();
    /** @param {string} js */
    const get = async (js) => page.evaluate(js);
    /** @param {() => Promise<unknown>} fn */
    const until = async (fn) => {
      for (const t0 = Date.now(); Date.now() - t0 < 4000; await new Promise((r) => setTimeout(r, 50))) if (await fn()) return;
      assert.fail(`never true: ${fn}`);
    };
    const saved = async () => { try { return JSON.parse(await readFile(join(root, "note-edits", `${PAGE.replaceAll("/", "__")}.comments.json`), "utf8")); } catch { return undefined; } };
    const click = (/** @type {string} */ sel) => get(`(() => { const e = document.querySelector(${JSON.stringify(sel)}), r = e.getBoundingClientRect();
      e.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 })); })()`);
    const type = (/** @type {string} */ t) => get(`document.querySelector(".cm-box textarea").value = ${JSON.stringify(t)}`);

    await page.goto(new URL(PAGE, server.url).href);
    assert.equal(await get(`document.querySelector("#cm-toggle")`), null);

    await page.goto(new URL(`${PAGE}?edit#2`, server.url).href);
    await until(() => get(`!!document.querySelector("#cm-toggle")`));
    await click("#cm-toggle");
    await click(".pick .px");
    assert.equal(await get(`document.querySelector("#out").textContent`), "", "the page doesn't get the click");
    await type("make this bigger");
    await get(`document.querySelector(".cm-box textarea").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))`);
    assert.equal(await get(`explorable.at()`), 2, "an arrow key in the box doesn't move the step");
    await click(".cm-box .save");
    await until(async () => (await saved())?.length === 1);
    const [c] = await saved();
    assert.equal(c.step, 2);
    assert.equal(c.title, "An example program");
    assert.equal(c.text, "make this bigger");
    assert.ok(await get(`document.querySelector(${JSON.stringify(c.selector)}) === document.querySelector(".pick .px")`));

    // Out of comment mode the page works again, and the pin is only on its own step.
    await click(".pick");
    assert.equal(await get(`document.querySelector("#out").textContent`), "−");
    const pins = () => get(`document.querySelectorAll(".cm-pin").length`);
    assert.equal(await pins(), 1);
    await get(`explorable.go(3)`);
    assert.equal(await pins(), 0);
    await get(`explorable.go(2)`);

    await click(".cm-pin");
    await type("make this smaller");
    await click(".cm-box .save");
    await until(async () => (await saved())?.[0]?.text === "make this smaller");
    assert.equal((await saved()).length, 1);
    await click(".cm-pin");
    await click(".cm-box .delete");
    await until(async () => (await saved())?.length === 0);
    assert.equal(await pins(), 0);
  } finally {
    await chrome.close();
    await server.close();
    await rm(root, { recursive: true });
  }
});
