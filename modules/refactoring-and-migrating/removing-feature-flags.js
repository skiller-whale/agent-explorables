// An illustrative run of Uber's AutoClean, using the order-processing example from the lesson.
// The rollout records, repository, tool calls and CI output are examples written for this walkthrough.
import { start } from "../hooks/harness.js";
import { escapeHtml, highlightPython } from "../specs-and-plans/highlight.js";

/** @typedef {{ path: string, code: string }} Source */
/** @typedef {{ label: string, text: string, result?: "pass" | "fail" }} Entry */
/** @typedef {{ phase: "select" | "owner", job?: string }} Queue */
/** @typedef {import("../hooks/harness.js").Note & { source?: {path: string, line: string} }} Note */
/**
 * @typedef {object} Work
 * @property {"trace" | "simplify" | "ci" | "review"} phase
 * @property {Source[]} files
 * @property {string} heading
 * @property {Entry[]} entries
 */
/** @typedef {{ title: string, note: Note } & (Queue | Work)} Frame */

const flagLookup = 'flipr.is_enabled("use_new_processor")';
const scheduledOrdersPath = "scheduled_orders.py";
const inlineLookup = `def checkout(order):
-    res = process_order(order, ${flagLookup})
+    res = process_order(order, use_new_processor=True)
    if res.ok:
        order.basket.clear()
    return res`;

const inlineScheduledCall = `def process_scheduled_orders(orders):
    new_processor = True
    for order in orders:
-        process_order(order, use_new_processor=new_processor)
+        process_order(order, use_new_processor=True)`;

const inlineCondition = `def process_order(order, use_new_processor):
-    if use_new_processor:
+    if True:
        return new_processor.process(order)
    else:
        return old_processor.process(order)`;

const removeUnusedLocal = `def process_scheduled_orders(orders):
-    new_processor = True
    for order in orders:
        process_order(order, use_new_processor=True)`;

const removeParameter = `-def process_order(order, use_new_processor):
+def process_order(order):
    if True:
        return new_processor.process(order)
    else:
        return old_processor.process(order)`;

const removeCheckoutArgument = `def checkout(order):
-    res = process_order(order, use_new_processor=True)
+    res = process_order(order)
    if res.ok:
        order.basket.clear()
    return res`;

const removeScheduledArgument = `def process_scheduled_orders(orders):
    for order in orders:
-        process_order(order, use_new_processor=True)
+        process_order(order)`;

const simplifyBranch = `def process_order(order):
-    if True:
-        return new_processor.process(order)
-    else:
-        return old_processor.process(order)
+    return new_processor.process(order)`;

/** The plain source on either side of an edit. @param {string} diff @param {"before" | "after"} side */
function sourceVersion(diff, side) {
  const omit = side === "before" ? "+" : "-";
  return diff.split("\n").filter(line => !line.startsWith(omit)).map(line => line.replace(/^[+-]/, "")).join("\n");
}

/** @param {string} processOrder @param {string} checkout @param {string} scheduledOrders */
function pythonFiles(processOrder, checkout, scheduledOrders) {
  return [
    { path: "orders.py", code: `${processOrder}\n\n${checkout}` },
    { path: scheduledOrdersPath, code: `from orders import process_order\n\n${scheduledOrders}` },
  ];
}

const processorWithFlag = sourceVersion(inlineCondition, "before");
const scheduledWithAlias = sourceVersion(inlineScheduledCall, "before");
const originalFiles = pythonFiles(processorWithFlag, sourceVersion(inlineLookup, "before"), scheduledWithAlias);
const checkoutEdit = pythonFiles(processorWithFlag, inlineLookup, scheduledWithAlias);
const checkoutWithTrue = sourceVersion(inlineLookup, "after");
const updatedCheckout = pythonFiles(processorWithFlag, checkoutWithTrue, scheduledWithAlias);
const scheduledEdit = pythonFiles(processorWithFlag, checkoutWithTrue, inlineScheduledCall);
const scheduledWithTrue = sourceVersion(inlineScheduledCall, "after");
const callersInlined = pythonFiles(processorWithFlag, checkoutWithTrue, scheduledWithTrue);
const conditionEdit = pythonFiles(inlineCondition, checkoutWithTrue, scheduledWithTrue);
const processorWithTrue = sourceVersion(inlineCondition, "after");
const valuesInlined = pythonFiles(processorWithTrue, checkoutWithTrue, scheduledWithTrue);
const unusedLocalEdit = pythonFiles(processorWithTrue, checkoutWithTrue, removeUnusedLocal);
const unusedLocalRemoved = pythonFiles(processorWithTrue, checkoutWithTrue, sourceVersion(removeUnusedLocal, "after"));
const parameterEdit = pythonFiles(removeParameter, removeCheckoutArgument, removeScheduledArgument);

const directCheckout = sourceVersion(removeCheckoutArgument, "after");
const directScheduled = sourceVersion(removeScheduledArgument, "after");
const toolInput = pythonFiles(sourceVersion(simplifyBranch, "before"), directCheckout, directScheduled);
const toolEdit = pythonFiles(simplifyBranch, directCheckout, directScheduled);
const cleanFiles = pythonFiles(sourceVersion(simplifyBranch, "after"), directCheckout, directScheduled);

const configDiff = { path: "<repo2>:/config/flag_defaults.yaml", code: `-use_new_processor: true
show_delivery_eta: false` };
const ciRunFiles = [
  ...cleanFiles,
  { path: configDiff.path, code: sourceVersion(configDiff.code, "before") },
];
const cleanConfig = { path: configDiff.path, code: sourceVersion(configDiff.code, "after") };

const reviewDiff = [
  { path: "orders.py", code: `-def process_order(order, use_new_processor):
-    if use_new_processor:
-        return new_processor.process(order)
-    else:
-        return old_processor.process(order)
+def process_order(order):
+    return new_processor.process(order)

def checkout(order):
-    res = process_order(order, ${flagLookup})
+    res = process_order(order)
    if res.ok:
        order.basket.clear()
    return res` },
  { path: scheduledOrdersPath, code: `def process_scheduled_orders(orders):
-    new_processor = True
    for order in orders:
-        process_order(order, use_new_processor=new_processor)
+        process_order(order)` },
  configDiff,
];

const flagSearch = [
  { label: "Task from the queue", text: "Retire use_new_processor.\nPreserve its rolled-out value, True." },
  { label: "Search Python for the flag literal", text: '"use_new_processor"\n↳ orders.py · checkout' },
];
const callerSearch = [
  { label: "Find callers of process_order", text: `orders.py · checkout\n${scheduledOrdersPath} · process_scheduled_orders` },
  { label: "Second argument at each call", text: "checkout → Flipr → True\nscheduled orders → new_processor → True" },
];
const callerEdits = [
  { label: "checkout", text: `Replace ${flagLookup} with a constant True.` },
  { label: "process_scheduled_orders", text: "Pass True in place of new_processor." },
];
const conditionStep = [
  { label: "Propagate its value", text: "if use_new_processor:\n  ↓\nif True:" },
];
const unusedLocalRule = [
  { label: "rules.toml", text: `[[rules]]
name = "remove_unused_boolean"
query = """
(assignment
  left: (identifier) @name
  right: [(true) (false)]) @assign
"""
replace_node = "assign"
replace = ""

[[rules.filters]]
enclosing_node = """
(function_definition) @fn"""
contains = "cs @name"
at_most = 1  # the assignment itself` },
];
const signatureRules = [
  { label: "rules.toml", text: `[[rules]]
name = "drop_flag_parameter"
query = """cs def process_order(
    order, use_new_processor):
    :[body]"""
replace_node = "*"
replace = """
def process_order(order):
    @body"""

[[rules]]
name = "drop_flag_argument"
query = """
cs process_order(:[order], use_new_processor=True)"""
replace_node = "*"
replace = "process_order(@order)"` },
];
const branchRule = { label: "rules.toml", text: `[[rules]]
name = "keep_true_branch"
query = """
(if_statement
  condition: (true)
  consequence: (block) @body) @if
"""
replace_node = "if"
replace = "@body"` };
/** @type {Entry} */
const routingPass = { label: "PASS · Order processing tests", text: "Both callers use the new processor. Checkout clears the basket on success.", result: "pass" };
/** @type {Work} */
const review = {
  phase: "review", files: reviewDiff, heading: "CodeCourt · parallel reviews",
  entries: [
    { label: "PASS · Additions", text: "The edits only remove or simplify code.", result: "pass" },
    { label: "PASS · Semantics", text: "Both callers still use the new processor, and successful checkout clears the basket.", result: "pass" },
    { label: "PASS · Scope", text: "The diff targets only use_new_processor.", result: "pass" },
    { label: "PASS · Agent artifacts", text: "The diff contains no scratch notes.", result: "pass" },
  ],
};

/** @param {number} row One-based activity row. @param {string} html @returns {Note} */
function activityNote(row, html) {
  return { html, at: `#activity > div:nth-child(${row})`, side: "below" };
}

/** @param {string} path @param {string} line @param {string} html @param {"right" | "below"} [side] @returns {Note} */
function sourceNote(path, line, html, side = "right") {
  return { html, source: { path, line }, at: "#source-line", side };
}

/** @type {Frame[]} */
const frames = [
  { title: "AutoClean", phase: "select",
    note: { at: "#rollouts", side: "below",
      html: "Follow one flag through Uber’s AutoClean workflow. Use ← and → to step through." } },

  { title: "Flipr", phase: "select",
    note: { at: "#rollouts", side: "below",
      html: "Flipr is the production service that knows whether a feature is enabled or not. <br><br> It's used to roll out feature flags and roll them back in case of bugs. <br><br> Eventually new features are 'always on', so the flags become redundant." } },

  { title: "Read the rollout", phase: "select",
    note: { at: "#eta", side: "right", only: true,
      html: "This delivery estimate is still rolling out and not enabled for everyone." } },

  { title: "Find the permanent flag", phase: "select",
    note: { at: "#processor", side: "below",
      html: "<code>use_new_processor</code> is permanently <code>True</code>, so we'll queue it for removal." } },

  { title: "Queue the permanent value", phase: "select", job: "Queued for cleanup",
    note: { at: "#job", side: "below",
      html: "<code>use_new_processor</code> gets queued for removal. Everything so far runs deterministically." } },

  { title: "Pick up the queued flag", phase: "trace", files: originalFiles, heading: "Agent and tools",
    entries: flagSearch.slice(0, 1),
    note: activityNote(1, "The agent picks up <code>use_new_processor</code> from the queue for removal.") },

  { title: "Find the flag read", phase: "trace", files: originalFiles, heading: "Agent and tools",
    entries: flagSearch, note: activityNote(2, "The agent searches the Python files for the flag name.") },

  { title: "The flag read in checkout", phase: "trace", files: originalFiles, heading: "Agent and tools",
    entries: flagSearch, note: sourceNote("orders.py", `res = process_order(order, ${flagLookup})`,
      "This is one match.") },

  { title: "Follow both callers", phase: "trace", files: originalFiles, heading: "Agent and tools",
    entries: callerSearch.slice(0, 1), note: activityNote(1, "The agent now looks up every caller of <code>process_order</code>.") },

  { title: "The scheduled order call", phase: "trace", files: originalFiles, heading: "Agent and tools",
    entries: callerSearch.slice(0, 1), note: sourceNote(scheduledOrdersPath, "process_order(order, use_new_processor=new_processor)",
      "This caller passes a local variable to <code>process_order</code>.") },

  { title: "Trace the scheduled order value", phase: "trace", files: originalFiles, heading: "Agent and tools",
    entries: callerSearch, note: activityNote(2, "The agent checks which value reaches the second argument at each call.") },

  { title: "The scheduled order constant", phase: "trace", files: originalFiles, heading: "Agent and tools",
    entries: callerSearch, note: sourceNote(scheduledOrdersPath, "new_processor = True",
      "The job sets its local <code>new_processor</code> variable to <code>True</code>. Both callers select the new processor.") },

  { title: "Inline the flag read", phase: "trace", files: originalFiles, heading: "Cleanup agent",
    entries: callerEdits.slice(0, 1), note: activityNote(1, "The agent can now pass <code>True</code> at both calls.") },

  { title: "The checkout edit", phase: "trace", files: checkoutEdit, heading: "Cleanup agent",
    entries: callerEdits.slice(0, 1), note: sourceNote("orders.py", "+    res = process_order(order, use_new_processor=True)",
      "Checkout now passes <code>True</code> directly.") },

  // { title: "Inline the scheduled order value", phase: "trace", files: updatedCheckout, heading: "Cleanup agent",
  //   entries: callerEdits, note: activityNote(2, "The agent inlines <code>True</code> at the scheduled order call.") },

  { title: "The scheduled order edit", phase: "trace", files: scheduledEdit, heading: "Cleanup agent",
    entries: callerEdits, note: sourceNote(scheduledOrdersPath, "+        process_order(order, use_new_processor=True)",
      "Both callers now pass <code>True</code>. The local assignment is unused.") },

  // { title: "Propagate the value", phase: "trace", files: callersInlined, heading: "Cleanup agent",
  //   entries: conditionStep, note: activityNote(1, "Inside the function, the agent substitutes the value that every caller supplied.") },

  { title: "The constant condition", phase: "trace", files: conditionEdit, heading: "Cleanup agent",
    entries: conditionStep, note: sourceNote("orders.py", "+    if True:",
      "The condition is now <code>if True</code>. The old processor is unreachable.", "below") },

  { title: "Remove the unused constant", phase: "simplify", files: valuesInlined, heading: "Unused-constant codemod",
    entries: unusedLocalRule, note: activityNote(1, "Uber wrote a custom tool, PolyglotPiranha, that gets called via MCP to do codemods. There's no LLMs involved here, these are example of deterministic rules.") },

  { title: "The unused assignment", phase: "simplify", files: unusedLocalEdit, heading: "Unused-constant codemod",
    entries: unusedLocalRule, note: sourceNote(scheduledOrdersPath, "-    new_processor = True",
      "The codemod deletes the unused variable.") },

  { title: "Remove the parameter", phase: "simplify", files: unusedLocalRemoved, heading: "Signature codemod",
    entries: signatureRules, note: activityNote(1, "The flag parameter is also unused. This can be removed with rules too.") },

  { title: "The new signature", phase: "simplify", files: parameterEdit, heading: "Signature codemod",
    entries: signatureRules, note: sourceNote("orders.py", "+def process_order(order):",
      "<code>process_order</code> now takes just the order.", "below") },

  { title: "Call PolyglotPiranha", phase: "simplify", files: toolInput, heading: "Tool call via MCP",
    entries: [{ label: "Tool", text: "PolyglotPiranha · orders.py" }, branchRule],
    note: activityNote(2, "The unreachable code needs a more complex codemod, but PolyglotPiranha can also handle it.") },

  { title: "Keep the reachable branch", phase: "simplify", files: toolEdit, heading: "PolyglotPiranha result",
    entries: [branchRule], note: sourceNote("orders.py", "+    return new_processor.process(order)",
      "<code>if</code> removed.") },

  { title: "CI runs the tests", phase: "ci", files: ciRunFiles, heading: "Continuous integration · run 1",
    entries: [routingPass], note: activityNote(1, "Tests for checkout and scheduled orders pass.") },

  { title: "CI finds a stale default", phase: "ci", files: ciRunFiles, heading: "Continuous integration · run 1",
    entries: [
      routingPass,
      { label: "FAIL · Flag defaults", text: "<repo2>:config/flag_defaults.yaml\nUnused default for use_new_processor", result: "fail" },
    ],
    note: activityNote(2, "Another test fails because it finds a stale default for <code>use_new_processor</code> in another codebase.") },

  { title: "Fix the unused default", phase: "ci", files: [...cleanFiles, configDiff], heading: "CI fixer",
    entries: [
      { label: "Failure matched", text: "Unused flag default" },
      { label: "Rule-based fix", text: "Delete the unused key and submit the updated diff to CI." },
    ],
    note: sourceNote(configDiff.path, "-use_new_processor: true", "Removing this can be done via deterministic rules, but Agents can do more complex changes at this stage too.") },

  { title: "Rerun CI", phase: "ci", files: [...cleanFiles, cleanConfig], heading: "Continuous integration · run 2",
    entries: [
      routingPass,
      { label: "PASS · Flag defaults", text: "Every remaining key has a reader.", result: "pass" },
    ],
    note: { at: "#activity", side: "below", html: "Now all tests pass." } },

  { ...review, title: "Four independent reviewers",
    note: { at: "#activity-heading", side: "below", html: "The next step is review by 4 independent agents." } },

  { ...review, title: "Review additions",
    note: activityNote(1, "The additions reviewer checks that every edit removes or simplifies existing code.") },

  { ...review, title: "Review semantics",
    note: activityNote(2, "The semantics reviewer checks order routing and checkout behaviour.") },

  { ...review, title: "Review scope",
    note: activityNote(3, "The scope reviewer checks that the diff removes only <code>use_new_processor</code>.") },

  { ...review, title: "Check for agent artifacts",
    note: activityNote(4, "The fourth reviewer looks for scratch notes or comments left by the cleanup agent.") },

  { title: "Human review", phase: "owner", job: "Awaiting owner review",
    note: { at: "#job", side: "below", html: "All tests pass. The last step is human review." } },
];

/** @param {string} id */
function element(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node;
}

/** @param {Source} file @param {Note["source"]} source */
function sourceFigure({ path, code }, source) {
  const colour = path.endsWith(".py") ? highlightPython : escapeHtml;
  /** @type {Record<string, string>} */
  const markers = { "+": "add", "-": "del" };
  const lines = code.split("\n").map(line => {
    const edit = markers[line.charAt(0)];
    const content = edit ? line.slice(1) : line;
    const id = source?.path === path && source.line === line.trim() ? ' id="source-line"' : "";
    return `<span class="l ${edit ?? ""}"><span class="code-text"${id}>${colour(content) || " "}</span></span>`;
  }).join("");
  return `<figure><figcaption>${escapeHtml(path)}</figcaption><pre><code>${lines}</code></pre></figure>`;
}

const phases = [...element("workflow").getElementsByTagName("a")];
for (const link of phases) {
  link.href = `#${frames.findIndex(frame => frame.phase === link.dataset.phase)}`;
}

/** @param {number} at */
function panels(at) {
  const frame = frames[at];
  const main = element("main");
  main.querySelector("[data-note-focus]")?.removeAttribute("data-note-focus");
  const active = phases.findIndex(item => item.getAttribute("data-phase") === frame.phase);
  phases.forEach((item, i) => {
    item.classList.toggle("done", i < active);
    if (i === active) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });

  if ("files" in frame) {
    main.dataset.view = "work";
    element("sources").innerHTML = frame.files.map(file => sourceFigure(file, frame.note.source)).join("");
    element("activity-heading").textContent = frame.heading;
    element("activity").innerHTML = frame.entries.map(({ label, text, result }) =>
      `<div class="${result ?? ""}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(text)}</dd></div>`).join("");
  } else {
    main.dataset.view = "queue";
    element("empty-queue").hidden = !!frame.job;
    element("job").hidden = !frame.job;
    element("job-status").textContent = frame.job ?? "";
  }
  main.querySelector(frame.note.at)?.setAttribute("data-note-focus", frame.note.side);
}

start({
  edges: {},
  steps: frames.map(({ title, note }) => ({ title, note, state: null })),
  panels,
  mustNotCover: "#rollouts tr, #scan, #empty-queue, #job, #sources figcaption, #sources .code-text, #activity > div",
});
