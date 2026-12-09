// A coach can see the whole run, open the evidence inside any step and share that view.
import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "../tools/serve.mjs";
import { launchChrome } from "../tools/cdp.mjs";

test("Workflow maps keep every step visible as the selected example expands", async () => {
  const server = await startServer({ port: 8490 });
  const chrome = await launchChrome({ width: 1280, height: 720 });
  try {
    const page = await chrome.newPage();
    /** @param {string} action */
    const navigate = action => page.evaluate(`new Promise(resolve => {
      addEventListener("hashchange", () => resolve(null), { once: true });
      ${action}
    })`);
    const active = () => page.evaluate("document.querySelector('details[open] .step-name')?.textContent");
    for (const [name, steps, middle] of /** @type {const} */ ([
      ["airbnb", 7, "Query repair"],
      ["uber", 10, "Branch simplification"],
    ])) {
      const url = new URL(`modules/refactoring-and-migrating/${name}.html`, server.url);
      await page.goto(url.href);
      assert.equal(await page.evaluate("document.querySelectorAll('details[open]').length"), 0);
      assert.equal(await page.evaluate("document.querySelectorAll('.wire.flow').length"), steps - 1);
      assert.equal(await page.evaluate("document.querySelectorAll('.wire.retry').length"), 1);
      const failures = name === "uber" ? 2 : 0;
      assert.equal(await page.evaluate("document.querySelectorAll('.failure-outcomes li').length"), failures);
      assert.equal(await page.evaluate("document.querySelectorAll('.wire.failure').length"), failures);
      const widths = await page.evaluate("[...document.querySelectorAll('.node')].map(n => n.offsetWidth)");
      for (let i = 0; i < steps; i++) {
        await navigate('document.querySelector("#next").click()');
        assert.equal(await page.evaluate("location.hash"), `#${i}`);
        assert.equal(await page.evaluate("document.querySelectorAll('details[open]').length"), 1);
        assert.ok(await page.evaluate("document.querySelector('details[open]').offsetWidth") > widths[i]);
        assert.ok(await page.evaluate("document.querySelector('details[open] figure').getBoundingClientRect().height > 0"));
        assert.ok(await page.evaluate(`[...document.querySelectorAll("summary, .failure-outcomes li, footer")].every(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= document.documentElement.clientWidth;
        })`), `${name} step ${i + 1} should show the map and footer without horizontal scrolling`);
      }
      assert.equal(await page.evaluate("document.querySelector('#next').disabled"), true);
      await navigate('dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }))');
      assert.equal(await page.evaluate("location.hash"), `#${steps - 2}`);
      await navigate('document.querySelector("#overview").click()');
      assert.equal(await page.evaluate("document.querySelectorAll('details[open]').length"), 0);
      await navigate('document.querySelectorAll("summary")[4].click()');
      assert.equal(await active(), middle);
      assert.ok(await page.evaluate(`[".add", ".del"].every(selector => {
        const line = document.querySelector("details[open] .diff " + selector);
        const keyword = line?.querySelector(".t-k");
        return keyword && getComputedStyle(keyword).color !== getComputedStyle(line).color;
      })`), "Both sides of the open diff should retain syntax colours");

      // Open a shared link on a narrow screen and navigate the stacked workflow.
      url.hash = "4";
      await page.goto("about:blank");
      await page._setViewport(320, 650);
      await page.goto(url.href);
      assert.equal(await active(), middle);
      for (let i = 0; i < steps; i++) {
        await page.goto(new URL(`#${i}`, url).href);
        assert.ok(await page.evaluate("document.documentElement.scrollWidth <= innerWidth"));
        assert.ok(await page.evaluate("document.querySelectorAll('details')[Number(location.hash.slice(1))].open"));
      }
      await page._setViewport(1280, 720);
    }
    assert.deepEqual(page.consoleMessages.filter(message => message.type === "exception"), []);
    await page.close();
  } finally {
    await chrome.close();
    await server.close();
  }
});
