import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "../tools/serve.mjs";
import { launchChrome } from "../tools/cdp.mjs";

test("A coach can follow the flag across callers, through CI repair and back to the queue", async () => {
  const server = await startServer({ port: 8499 });
  const chrome = await launchChrome({ width: 1280, height: 720 });
  try {
    const page = await chrome.newPage();
    const url = new URL("modules/refactoring-and-migrating/removing-feature-flags.html", server.url);
    /** @param {string} title */
    const jump = title => page.evaluate(`[...document.querySelectorAll(".dot")].find(b => b.title === ${JSON.stringify(title)}).click()`);
    /** @param {string} phase */
    const clickStage = phase => page.evaluate(`new Promise(resolve => {
      addEventListener("hashchange", () => resolve(null), { once: true });
      document.querySelector('#workflow a[data-phase="${phase}"]').click();
    })`);
    /** @param {string} selector */
    const text = selector => page.evaluate(`document.querySelector(${JSON.stringify(selector)}).innerText`);
    const next = () => page.evaluate('document.getElementById("next").click()');
    const activeEntry = () => text("#activity > [data-note-focus] dt");
    const sourceLine = () => text("#sources [data-note-focus]");
    const arrow = () => page.evaluate('getComputedStyle(document.getElementById("bubble"), "::after").display');

    await page.goto(url.href);
    assert.equal(await arrow(), "none");
    await next();
    assert.equal(await text("#where"), "Flipr");
    assert.equal(await page.evaluate('document.querySelector("[data-note-focus]").id'), "rollouts");
    await next();
    assert.notEqual(await arrow(), "none");
    assert.equal(await page.evaluate('document.querySelector("[data-note-focus]").id'), "eta");
    await next();
    assert.equal(await page.evaluate('document.querySelector("[data-note-focus]").id'), "processor");
    assert.equal(await page.evaluate('document.getElementById("job").hidden'), true);
    await next();
    assert.equal(await page.evaluate('document.querySelector("[data-note-focus]").id'), "job");

    await next();
    assert.equal(await activeEntry(), "Task from the queue");
    await page.evaluate('dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }))');
    assert.equal(await activeEntry(), "Search Python for the flag literal");
    await next();
    assert.match(await sourceLine(), /res = process_order\(order, flipr\.is_enabled\("use_new_processor"\)\)/);
    await next();
    assert.equal(await activeEntry(), "Find callers of process_order");
    await next();
    assert.match(await sourceLine(), /process_order\(order, use_new_processor=new_processor\)/);
    await next();
    assert.equal(await activeEntry(), "Second argument at each call");
    await next();
    assert.match(await sourceLine(), /new_processor = True/);

    await next();
    assert.equal(await activeEntry(), "checkout");
    assert.equal(await page.evaluate('document.querySelector("#sources .add")'), null);
    await next();
    assert.match(await sourceLine(), /res = process_order\(order, use_new_processor=True\)/);
    await next();
    assert.match(await sourceLine(), /process_order\(order, use_new_processor=True\)/);
    assert.equal(await page.evaluate('document.querySelector("#sources figure:first-child .add")'), null);
    assert.equal((await text("#sources .del")).trim(), "process_order(order, use_new_processor=new_processor)");
    assert.match(await text("#sources figure:last-child"), /new_processor = True/);
    await next();
    assert.equal((await sourceLine()).trim(), "if True:");
    assert.match(await text("#sources figure:first-child"), /def process_order\(order, use_new_processor\)/);
    await next();
    assert.equal(await activeEntry(), "rules.toml");
    assert.match(await text("#activity dd"), /\[\[rules\.filters\]\][\s\S]*at_most = 1/);
    assert.match(await text("#sources figure:last-child"), /new_processor = True/);
    await next();
    assert.match(await text("#activity-heading"), /^unused-constant codemod$/i);
    assert.equal((await sourceLine()).trim(), "new_processor = True");
    assert.equal(await page.evaluate('document.querySelectorAll("#sources .add, #sources .del").length'), 1);
    assert.equal(await page.evaluate('document.querySelector("#source-line").parentElement.classList.contains("del")'), true);
    await next();
    assert.equal(await activeEntry(), "rules.toml");
    assert.match(await text("#activity dd"), /drop_flag_parameter[\s\S]*drop_flag_argument[\s\S]*process_order\(:\[order\], use_new_processor=True\)/);
    assert.doesNotMatch(await text("#sources figure:last-child"), /\bnew_processor\b/);
    await next();
    assert.equal(await sourceLine(), "def process_order(order):");
    await jump("Keep the reachable branch");
    assert.match(await sourceLine(), /return new_processor\.process\(order\)/);
    assert.match(await text("#activity dd"), /replace = "@body"/);

    await next();
    assert.match(await activeEntry(), /^PASS/);
    const defaultsDuringCI = await text("#sources figure:last-child");
    assert.match(defaultsDuringCI, /config\/flag_defaults\.yaml[\s\S]*use_new_processor: true/);
    await next();
    assert.match(await activeEntry(), /^FAIL/);
    assert.equal(await text("#sources figure:last-child"), defaultsDuringCI);
    assert.match(await text("#activity .fail"), /Unused default for use_new_processor/);
    await next();
    assert.equal(await text("#sources .del"), "use_new_processor: true");
    await next();
    assert.equal(await text("#bubble"), "Now all tests pass.");
    assert.equal(await page.evaluate('document.querySelectorAll("#activity .pass").length'), 2);

    await next();
    assert.match(await text("#bubble"), /4 independent agents/);
    assert.equal(await page.evaluate('document.querySelectorAll("#activity .pass").length'), 4);
    for (const reviewer of ["Additions", "Semantics", "Scope", "Agent artifacts"]) {
      await next();
      assert.equal(await activeEntry(), `PASS · ${reviewer}`);
    }
    await next();
    assert.equal(await text("#bubble"), "All tests pass. The last step is human review.");
    assert.equal(await text("#job-status"), "Awaiting owner review");

    // Each link opens the first popup of its stage, including when travelling backwards.
    for (const [phase, title] of Object.entries({
      select: "AutoClean", trace: "Pick up the queued flag", simplify: "Remove the unused constant",
      ci: "CI runs the tests", review: "Four independent reviewers", owner: "Human review",
    })) {
      await clickStage(phase);
      assert.equal(await text("#where"), title);
      assert.ok(await page.evaluate(`document.querySelector('#workflow [aria-current="step"]').hash === location.hash`));
    }

    // A shared link must reconstruct the source popup without a preceding click on the tool.
    await jump("The scheduled order call");
    const sharedUrl = await page.evaluate("location.href");
    await page.goto("about:blank");
    await page.goto(sharedUrl);
    assert.match(await sourceLine(), /process_order\(order, use_new_processor=new_processor\)/);

    const traceViews = await page.evaluate(`Array.from({ length: explorable.steps }, (_, i) => {
      explorable.go(i);
      const focus = document.querySelectorAll("#main [data-note-focus]");
      if (focus.length !== 1 || !focus[0].getClientRects().length) throw new Error("Expected one visible focus at step " + i);
      const phase = document.querySelector('#workflow [aria-current="step"]').dataset.phase;
      return ["trace", "simplify"].includes(phase) ? document.getElementById("sources").innerText : "";
    }).filter(Boolean)`);
    for (const view of traceViews) {
      assert.match(view, /orders\.py[\s\S]*def process_order[\s\S]*def checkout[\s\S]*if res\.ok:\s+order\.basket\.clear\(\)\s+return res/);
      assert.match(view, /scheduled_orders\.py[\s\S]*from orders import process_order[\s\S]*def process_scheduled_orders/);
    }
    assert.deepEqual(await page.evaluate("explorable.check()"), []);
    const clipped = await page.evaluate(`Array.from({ length: explorable.steps }, (_, i) => {
      explorable.go(i);
      return [...document.querySelectorAll(".panel, pre")].filter(el =>
        el.clientWidth && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
      ).map(el => ({ step: i, panel: el.getAttribute("aria-labelledby") ?? el.id }));
    }).flat()`);
    assert.deepEqual(clipped, []);
  } finally {
    await chrome.close();
    await server.close();
  }
});
