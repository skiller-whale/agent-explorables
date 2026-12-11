// The Enzyme to React Testing Library explainer: Airbnb's case study of moving about 3,500 React test files from Enzyme to
// React Testing Library with a script that calls a model. Two views, sandwiched: every file in rows,
// each with its own little flow chart (rewrite, then Jest, ESLint and TypeScript, fixing and trying again
// at each); then one file close up, with the script on the left, the file in the middle and the calls to
// the model on the right; then the rows again, through to complete or failed.
// Canned and illustrative: see SOURCES.md for where it comes from and what's simplified.

import { start } from "../hooks/harness.js";
import { escapeHtml as esc } from "../specs-and-plans/highlight.js";

/** @typedef {import("../hooks/harness.js").Script} Script */
/** @typedef {import("../hooks/harness.js").Step} Step */
/** @typedef {{ cls: "call" | "user" | "say", html: string }} Call */

/**
 * @typedef {object} Page
 * @property {"rows" | "close" | "fails" | "tool"} view
 * @property {Record<string, string>} [rows]  with the rows: each file's four steps, e.g. "ok f3 - -" (see cell)
 * @property {string[]} [lit]  with the rows: the flow chart's headings to light
 * @property {string} [summary]  with the rows: shown top right
 * @property {boolean} [names]  with the rows: highlight the file names
 * @property {boolean} [sel]  with the rows: mark the file the close-up follows
 * @property {number[]} [hl]  close up: the script's lines running now
 * @property {string} [file]  close up: the test file as it is now
 * @property {number[]} [fileHl]  close up: its lines to highlight
 * @property {string} [output]  close up: what the last check printed (HTML)
 * @property {Call[]} [calls]  close up: added to the calls to the model
 * @property {string} [chunk]  close up: the id of a prompt's section to highlight, scrolled into view
 * @property {boolean} [picked]  the failed files: highlight the ones that share the translation problem
 * @property {string} [shell]  the tool: the terminal (HTML, a line each)
 * @property {string} [tprompt]  the tool: the prompt template, with "@+ " marking added lines; none, blank
 * @property {number} [focusFrom]  the tool: dim the terminal's lines before this one
 */

const FILES = [
  ["checkout/", "PayButton"], ["checkout/", "CancelButton"], ["checkout/", "CheckoutForm"], ["checkout/", "PriceBreakdown"],
  ["search/", "DatePicker"], ["search/", "GuestPicker"], ["host/", "HostAvatar"], ["wishlist/", "WishlistHeart"],
];

const SCRIPT = [
  `<span class="t-k">for each</span> test file in parallel (batched):`,
  `  file = <span class="t-f">model</span>(`,
  `    <span class="t-s">"Convert to React Testing Library"</span>,`,
  `    context, file)`,
  `  status comment: all pending`,
  ``,
  `  <span class="t-k">until</span> jest passes, at most 10 tries:`,
  `    file = <span class="t-f">model</span>(<span class="t-s">"Fix"</span>, jest errors, file)`,
  `  status comment: jest passed`,
  ``,
  `  eslint --fix file`,
  `  <span class="t-k">until</span> eslint passes, at most 10 tries:`,
  `    file = <span class="t-f">model</span>(<span class="t-s">"Fix"</span>, eslint errors, file)`,
  `  status comment: eslint passed`,
  ``,
  `  <span class="t-k">until</span> tsc passes, at most 10 tries:`,
  `    file = <span class="t-f">model</span>(<span class="t-s">"Fix"</span>, tsc errors, file)`,
  `  status comment: tsc passed`,
  ``,
  `  mark complete`,
  ``,
  `<span class="t-c"># out of tries: mark failed, stop this file</span>`,
];

const ENZYME = `import { shallow } from 'enzyme';
import PayButton from './PayButton';

it('disables Pay when no payment method is selected', () => {
  const wrapper = shallow(<PayButton paymentMethod={null} />);
  expect(wrapper.find('button').prop('disabled')).toBe(true);
});`;
// The model's first draft renders PayButton on its own. Enzyme's shallow() never rendered PayButtonLabel,
// which reads the order total from the Redux store, so the old test passed without a store; React Testing
// Library renders everything, so the draft fails until it uses the project's renderWithProviders.
const DRAFT = `import { render, screen } from '@testing-library/react';
import PayButton from './PayButton';

it('disables Pay when no payment method is selected', () => {
  render(<PayButton paymentMethod={null} />);
  expect(screen.getByRole('button')).toBeDisabled();
});`;
const FINAL = `import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import PayButton from './PayButton';

it('disables Pay when no payment method is selected', () => {
  renderWithProviders(<PayButton paymentMethod={null} />);
  expect(screen.getByRole('button')).toBeDisabled();
});`;
/** The rewrite as a diff: "@- " a line taken out, "@+ " a line put in. */
const REWRITE = `@- import { shallow } from 'enzyme';
@+ import { render, screen } from '@testing-library/react';
import PayButton from './PayButton';

it('disables Pay when no payment method is selected', () => {
@-   const wrapper = shallow(<PayButton paymentMethod={null} />);
@-   expect(wrapper.find('button').prop('disabled')).toBe(true);
@+   render(<PayButton paymentMethod={null} />);
@+   expect(screen.getByRole('button')).toBeDisabled();
});`;
const FIXED = `@- import { render, screen } from '@testing-library/react';
@+ import { screen } from '@testing-library/react';
@+ import { renderWithProviders } from '../test-utils';
import PayButton from './PayButton';

it('disables Pay when no payment method is selected', () => {
@-   render(<PayButton paymentMethod={null} />);
@+   renderWithProviders(<PayButton paymentMethod={null} />);
  expect(screen.getByRole('button')).toBeDisabled();
});`;
const ERROR = "could not find react-redux context value; please ensure the component is wrapped in a <Provider>";
/** The file with the status comment the script keeps at its top, from just after the rewrite. */
const status = (/** @type {string} */ s, file = FINAL) => `// MIGRATION STATUS: ${s}\n${file}`;
const PENDING = `{"jest": "pending", "eslint": "pending", "tsc": "pending"}`;
const JEST_PASSED = `{"jest": "passed", "eslint": "pending", "tsc": "pending"}`;

const dim = (/** @type {string} */ s) => `<span class="dim">${s}</span>`;
/**
 * A prompt as plain text, with its code highlighted: section headings (SIBLING TESTS:) stand out, and a
 * line of just "…" or "(2 more files)" is dim. Each section is a chunk a step can highlight, with the id
 * `<call>-<heading>` (c1-sibling-tests), and the instruction before them is `<call>-instruction`.
 * @param {string} call
 * @param {string} text
 */
function prompt(call, text) {
  return text.split(/\n\n(?=[A-Z][A-Z ]+:\n)/).map((chunk, i) => {
    const lines = chunk.split("\n");
    const id = i === 0 ? "instruction" : lines[0].toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "");
    return `<div class="chunk" id="${call}-${id}">${lines.map((l, j) =>
      i === 0 ? esc(l)
      : j === 0 ? `<span class="ph">${esc(l)}</span>`
      : /^(…|\(\d+ more \w+\))$/.test(l) ? dim(esc(l))
      : ts(l)).join("\n")}</div>`;
  }).join("");
}
const COMPONENT = `// checkout/PayButton.tsx
import PayButtonLabel from './PayButtonLabel';

export default function PayButton({ paymentMethod }) {
  return (
    <button disabled={!paymentMethod}>
      <PayButtonLabel />
    </button>
  );
}`;
const PROMPT = prompt("c1", `Convert this Enzyme test to React Testing Library:

SIBLING TESTS:
// checkout/CancelButton.test.tsx
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import CancelButton from './CancelButton';

it('shows Cancel', () => {
  renderWithProviders(<CancelButton />);
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
});
(2 more files)

REACT TESTING LIBRARY EXAMPLES:
// Find elements the way a user would, by role and name
// Enzyme: wrapper.find('button')
screen.getByRole('button', { name: 'Save' });

// Click with userEvent, not simulate()
// Enzyme: wrapper.find('button').simulate('click')
await userEvent.click(screen.getByRole('button', { name: 'Save' }));
(4 more examples)

IMPORTS:
// checkout/PayButtonLabel.tsx
export default function PayButtonLabel() {
  const total = useSelector(selectOrderTotal);
  return <>Pay {formatPrice(total)}</>;
}

COMPONENT SOURCE:
${COMPONENT}

TEST TO MIGRATE:
// checkout/PayButton.test.tsx
${ENZYME}`);
const FIX = prompt("c2", `Fix this test so that it passes Jest:

JEST ERRORS:
${ERROR}

TEST FILE:
// checkout/PayButton.test.tsx
${DRAFT}

COMPONENT SOURCE:
…`);
/** The model's reply: the whole file, cut to its first line. @param {string} file */
const reply = (file) => ts(file.split("\n")[0]) + "\n" + dim(`(${file.split("\n").length - 1} more lines)`);

const JEST_FAIL = `<span class="tag">Jest, try 1</span><span class="cmd">jest checkout/PayButton.test.tsx</span>
<span class="fail">FAIL</span> disables Pay when no payment method is selected
${esc(ERROR)}`;
const JEST_PASS = `<span class="tag">Jest, try 2</span><span class="cmd">jest checkout/PayButton.test.tsx</span>
<span class="pass">PASS</span> disables Pay when no payment method is selected`;

// After the first run: the files that failed, with the step and the last error. The listing/ ones
// share a cause: the component's text comes from a translation key, which the prompt never showed the
// model, so it guessed at the English. 22 of them in all; a few here.
/** @type {[string, string, string, string, number?][]} */
const FAILS = [
  ["search/", "DatePicker", "Jest", "An update to DatePicker inside a test was not wrapped in act(...)"],
  ["listing/", "AmenityList", "Jest", `Unable to find an accessible element with the role "button" and name "Show all amenities"`, 1],
  ["host/", "HostAvatar", "TypeScript", "TS2741: Property 'size' is missing in type '{ user: User; }'"],
  ["trips/", "TripCard", "Jest", "TypeError: Cannot read properties of undefined (reading 'getState')"],
  ["listing/", "HouseRules", "Jest", "Unable to find an element with the text: Check-in after 3pm", 1],
  ["inbox/", "ThreadRow", "Jest", "Timed out in waitFor after 1000ms"],
  ["listing/", "BookingPanel", "Jest", `Unable to find an accessible element with the role "button" and name "Reserve now"`, 1],
  ["search/", "MapPin", "TypeScript", "TS2339: Property 'simulate' does not exist on type 'HTMLElement'"],
  ["listing/", "HostCard", "Jest", `Unable to find an accessible element with the role "link" and name "Contact host"`, 1],
  ["wishlist/", "ShareModal", "Jest", `Found multiple elements with the role "button" and name "Share"`],
  ["listing/", "CancellationPolicy", "Jest", "Unable to find an element with the text: Free cancellation for 48 hours", 1],
  ["account/", "PayoutRow", "ESLint", "testing-library/no-node-access: Avoid direct Node access"],
  ["listing/", "PhotoTour", "Jest", `Unable to find an accessible element with the role "button" and name "Show all photos"`, 1],
  ["experiences/", "ExperienceCard", "Jest", "An update to ExperienceCard inside a test was not wrapped in act(...)"],
];

const LISTING = ["AmenityList", "BookingPanel", "CancellationPolicy", "HostCard", "HouseRules", "PhotoTour"];
const RUN = `<span class="cmd">llm-bulk-migration --step=fix-jest --match='listing/**'</span>`;
/** The tool's report on the listing files: "✓" or "✕" for each, then the rest. @param {string} marks @param {string} sum */
const results = (marks, sum) => `${RUN}
${LISTING.map((n, i) => marks[i] === "✓"
  ? `<span class="pass">✓</span> listing/${n}.test.tsx`
  : `<span class="fail">✕</span> listing/${n}.test.tsx`).join("\n")}
  … 16 more
<span class="sum">${sum}</span>`;

const TEMPLATE = `Fix this test so that it passes Jest:

JEST ERRORS:
\${jestErrors}

TEST FILE:
\${testFile}

COMPONENT SOURCE:
\${componentSource}

IMPORTS:
\${nearestImportSourceCode}`;
const TUNED = `Fix this test so that it passes Jest:
@+ Components get their text from translation keys, with t('...').
@+ To find an element by its text, use the English in TRANSLATIONS.

JEST ERRORS:
\${jestErrors}

TEST FILE:
\${testFile}

COMPONENT SOURCE:
\${componentSource}

IMPORTS:
\${nearestImportSourceCode}
@+ 
@+ TRANSLATIONS:
@+ \${englishStringsFor(componentSource)}`;

/** @type {(Step & Page)[]} */
const steps = [
  { title: "What this shows", state: null, view: "rows",
    rows: all("- - - -"),
    note: { html: "<p>Airbnb migrated about 3,500 test files from one test library to another.</p><p>We will go through how they did it.</p><p>(You can click this to collapse it)</p>", at: "#rows", side: "center" } },

  { title: "The test files", state: null, view: "rows", names: true,
    rows: all("- - - -"),
    note: { html: "To do the migration, they wrote a script which migrates each test file in parallel. This type of script is commonly called a 'workflow'.", at: "#namecol", side: "right" } },

  { title: "Rewrite", state: null, view: "rows", lit: ["h-rewrite"],
    rows: all("run - - -"),
    note: { html: "<p>First, each script calls a model with a special prompt which asks it to rewrite the test from the old test library to the new test library.</p>", at: "#c-WishlistHeart-0", side: "below" } },

  { title: "Three checks", state: null, view: "rows", lit: ["h-jest", "h-eslint", "h-tsc"],
    rows: { PayButton: "ok run - -", CancelButton: "ok ok run -", CheckoutForm: "ok run - -", PriceBreakdown: "run - - -",
      DatePicker: "ok run - -", GuestPicker: "ok ok run -", HostAvatar: "ok run - -", WishlistHeart: "run - - -" },
    note: { html: "<p>Then, the script runs three automated checks in turn. It runs the test itself using jest, a linter, and a type checker.</p>", at: "#c-WishlistHeart-2", side: "below" } },

  { title: "Fix and try again", state: null, view: "rows",
    rows: { PayButton: "ok f1 - -", CancelButton: "ok ok ok run", CheckoutForm: "ok f3 - -", PriceBreakdown: "ok run - -",
      DatePicker: "ok f5 - -", GuestPicker: "ok ok ok ok", HostAvatar: "ok ok run -", WishlistHeart: "ok ok f2 -" },
    note: { html: "<p>If a check fails, the workflow script sends the errors to a model and asks it to fix the test.</p><p>There are a fixed number of retries, after which the file is marked as failed.</p>", at: "#c-WishlistHeart-2", side: "below" } },

  { title: "One file", state: null, view: "rows", sel: true,
    rows: { PayButton: "ok f1 - -", CancelButton: "ok ok ok run", CheckoutForm: "ok f3 - -", PriceBreakdown: "ok run - -",
      DatePicker: "ok f5 - -", GuestPicker: "ok ok ok ok", HostAvatar: "ok ok run -", WishlistHeart: "ok ok f2 -" },
    note: { html: "Let’s follow this file from the start.", at: "#r-PayButton .name", side: "below" } },

  { title: "The workflow script", state: null, view: "close", hl: [0],
    note: { html: "<p>The workflow script processes a batch of files in parallel.</p>", at: "#code .l.hl", side: "right" } },

  { title: "A call to the model", state: null, view: "close", hl: [1, 2, 3],
    calls: [{ cls: "call", html: "Call 1" }, { cls: "user", html: PROMPT }],
    note: { html: "<p>First, it calls a model to attempt to translate the file. The prompt is carefully designed, and we'll now go through it.</p>", at: "#code .l.hl", side: "right" } },

  { title: "The instruction", state: null, view: "close", hl: [1, 2, 3], chunk: "c1-instruction",
    note: { html: "<p>First, the main instruction.</p>", at: "#c1-instruction", side: "left", only: true } },

  { title: "Sibling tests", state: null, view: "close", hl: [1, 2, 3], chunk: "c1-sibling-tests",
    note: { html: "<p>Then, copies of tests from the same directory. These are to help the model understand testing patterns specific to this part of the system.</p>", at: "#c1-sibling-tests .ph", side: "left", only: true } },

  { title: "React Testing Library examples", state: null, view: "close", hl: [1, 2, 3], chunk: "c1-react-testing-library-examples",
    note: { html: "<p>Next, some examples specific to the library the team are migrating to. This helps the model understand the new library and the intended usage patterns.</p>", at: "#c1-react-testing-library-examples .ph", side: "left", only: true } },

  { title: "Imports", state: null, view: "close", hl: [1, 2, 3], chunk: "c1-imports",
    note: { html: "<p>Next, the source code of files that the test file imports to give the model more context.</p>", at: "#c1-imports .ph", side: "left", only: true } },

  { title: "The component", state: null, view: "close", hl: [1, 2, 3], chunk: "c1-component-source",
    note: { html: "<p>And, additionally, the source code of the component that the test is testing.</p>", at: "#c1-component-source .ph", side: "left", only: true } },

  { title: "The test to migrate", state: null, view: "close", hl: [1, 2, 3], chunk: "c1-test-to-migrate",
    note: { html: "<p>And finally, the test to migrate.</p>", at: "#c1-test-to-migrate .ph", side: "left", only: true } },

  { title: "The rewrite", state: null, view: "close", hl: [1, 2, 3], file: REWRITE,
    calls: [{ cls: "say", html: reply(DRAFT) }],
    note: { html: "<p>After some reasoning, the model returns the new test file. This is a diff.</p>", at: "#filecode", side: "left" } },

  { title: "Jest fails", state: null, view: "close", hl: [6], file: status(PENDING, DRAFT), fileHl: [5], output: JEST_FAIL,
    note: { html: "<p>The script runs the test. It fails.</p>", at: "#out", side: "above" } },

  { title: "The script asks for a fix", state: null, view: "close", hl: [7], file: status(PENDING, DRAFT), fileHl: [5], output: JEST_FAIL,
    calls: [{ cls: "call", html: "Call 2" }, { cls: "user", html: FIX }],
    note: { html: "<p>The script sends the errors, the latest copy of the file, and some other context.</p>", at: "#chat .user.fresh", side: "left" } },

  { title: "The fix", state: null, view: "close", hl: [7], file: status(PENDING, FIXED),
    calls: [{ cls: "say", html: reply(FINAL) }],
    note: { html: "<p>The model returns the fixed file.</p>", at: "#filecode", side: "left" } },

  { title: "Jest passes", state: null, view: "close", hl: [6], output: JEST_PASS, file: status(PENDING),
    note: { html: "<p>The test now passes.</p>", at: "#out", side: "below" } },

  { title: "The status comment", state: null, view: "close", hl: [8], output: JEST_PASS, fileHl: [0],
    file: status(JEST_PASSED),
    note: { html: "<p>We haven't mentioned it so far, but in Airbnb's case they wrote the workflow script to add a comment at the top of each file keeping track of its migration status.</p><p>We will see later how this enables useful tooling.</p>", at: "#filecode .l", side: "right" } },

  { title: "ESLint", state: null, view: "close", hl: [10, 11, 13],
    output: `<span class="tag">ESLint</span><span class="cmd">eslint --fix checkout/PayButton.test.tsx</span>\n<span class="pass">No problems</span>`,
    file: status(`{"jest": "passed", "eslint": "passed", "tsc": "pending"}`),
    note: { html: "<p>Next, the script runs eslint, which passes.</p>", at: "#out", side: "below" } },

  { title: "TypeScript", state: null, view: "close", hl: [15, 17],
    output: `<span class="tag">TypeScript</span><span class="cmd">tsc --noEmit</span>\n<span class="pass">No errors</span>`,
    file: status(`{"jest": "passed", "eslint": "passed", "tsc": "passed"}`),
    note: { html: "<p>And finally, the typechecker.</p>", at: "#out", side: "below" } },

  { title: "Complete", state: null, view: "close", hl: [19],
    file: status(`{"jest": "passed", "eslint": "passed", "tsc": "passed"}`),
    note: { html: "<p>The file is marked as complete and successfully migrated.</p>", at: "#code .l.hl", side: "below" } },

  { title: "Meanwhile", state: null, view: "rows",
    rows: { PayButton: "ok ok ok ok", CancelButton: "ok ok ok ok", CheckoutForm: "ok f9 - -", PriceBreakdown: "ok ok run -",
      DatePicker: "ok x10 - -", GuestPicker: "ok ok ok ok", HostAvatar: "ok ok ok f6", WishlistHeart: "ok ok ok run" },
    note: { html: "<p>Every other file goes through the same steps in parallel.</p>", at: "#flist", side: "below" } },

  { title: "After the first run", state: null, view: "rows", summary: "<b>75%</b> complete after four hours",
    rows: { PayButton: "ok ok ok ok", CancelButton: "ok ok ok ok", CheckoutForm: "ok ok ok ok", PriceBreakdown: "ok ok ok ok",
      DatePicker: "ok x10 - -", GuestPicker: "ok ok ok ok", HostAvatar: "ok ok ok x10", WishlistHeart: "ok ok ok ok" },
    note: { html: "<p>In Airbnb's case, this workflow migrated about 75% of the files correctly on the first big run.</p><p>That leaves ~800 files left. We'll now look at what they did with those.</p>", at: "#flist", side: "below" } },

  { title: "The failed files", state: null, view: "fails",
    note: { html: "<p>The Airbnb engineers now had a big list of failed migrations, when they failed, and the error message they generated.</p>", at: "#ftable", side: "below" } },

  { title: "A shared problem", state: null, view: "fails", picked: true,
    note: { html: "<p>The team then reviewed the list to find common themes.</p><p>We have imagined an example here in which certain files use translation keys which the model has failed to migrate properly.</p>", at: "#ftable", side: "below" } },

  { title: "Retry just those", state: null, view: "tool",
    shell: results("✕✕✕✕✕✕", "0 of 22 passed"),
    note: { html: "<p>The team wrote a utility called <code>llm-bulk-migration</code>, which let them re-run specific subsets of the failed migrations.</p><p>Remember the JSON comment we saw earlier? This tool relied on that.</p>", at: "#tterm .l:first-child", side: "right", only: true } },

  { title: "Tweak the prompt", state: null, view: "tool", tprompt: TUNED,
    shell: results("✕✕✕✕✕✕", "0 of 22 passed"),
    note: { html: "<p>The engineer then tweaks the prompt to give it the proper instructions and context to migrate the files correctly.</p>", at: "#tprompt .l.add", side: "left", only: true, mayCover: "#tterm .l" } },

  { title: "Run it again", state: null, view: "tool", tprompt: TUNED,
    shell: results("✕✕✕✕✕✕", "0 of 22 passed") + "\n\n" + results("✓✓✓✓✕✓", "20 of 22 passed"), focusFrom: 10,
    note: { html: "<p>They then rerun the migration, and most of them pass.</p>", at: "#tterm .l:last-child", side: "below" } },

  { title: "97%", state: null, view: "rows", summary: "<b>97%</b> complete after four days",
    rows: { PayButton: "ok ok ok ok", CancelButton: "ok ok ok ok", CheckoutForm: "ok ok ok ok", PriceBreakdown: "ok ok ok ok",
      DatePicker: "ok ok ok ok", GuestPicker: "ok ok ok ok", HostAvatar: "ok ok ok x10", WishlistHeart: "ok ok ok ok" },
    note: { html: "<p>This tweak-and-rerun approach took the Airbnb team to 97%.</p><p>They tackled the last 3% by hand.</p>", at: "#flist", side: "below" } },
];

/** @param {string} cells */
function all(cells) { return Object.fromEntries(FILES.map(([, n]) => [n, cells])); }

/** A cell: "-" not yet, "ok" passed, "run" running, "f3" the model fixing it on try 3, "x10" failed on try 10. */
function cell(/** @type {string} */ t, /** @type {string} */ id, /** @type {boolean} */ fresh) {
  const f = fresh ? " fresh" : "";
  if (t === "ok") return `<div class="cell ok${f}" id="${id}">✓</div>`;
  if (t === "run") return `<div class="cell run${f}" id="${id}">running</div>`;
  if (t[0] === "f") return `<div class="cell fix${f}" id="${id}">fix <span class="tries">↻${t.slice(1)}</span></div>`;
  if (t[0] === "x") return `<div class="cell bad${f}" id="${id}">✕ <span class="tries">↻${t.slice(1)}</span></div>`;
  return `<div class="cell" id="${id}"></div>`;
}

/**
 * A line's indentation as non-breaking spaces, so a long line wraps after its code starts, never straight
 * after the indentation (which left the code on a continuation line, out of step with its neighbours).
 * @param {string} html
 */
function indent(html) {
  return html.replace(/^ +/, (sp) => "\u00a0".repeat(sp.length));
}

/** @param {string} line */
function ts(line) {
  return indent(esc(line)).replace(/(\/\/.*$)|('[^']*')|\b(import|from|const|null|true|it|export|default|type|function|return|await)\b|\b([A-Za-z_]\w*)(?=\()/g,
    (m, c, s, k, f) => c ? `<span class="t-c">${c}</span>` : s ? `<span class="t-s">${s}</span>` : k ? `<span class="t-k">${k}</span>` : `<span class="t-f">${f}</span>`)
    // a long call chain may wrap before a method, as a person would wrap it, rather than mid-word
    .replace(/(<[^>]*>)|\.(?=[A-Za-z]|<span)/g, (m, tag) => tag ?? "<wbr>.");
}

/** @param {number} at */
function panels(at) {
  const s = steps[at], prev = steps[at - 1];
  const main = /** @type {HTMLElement} */ (document.querySelector("#main"));
  main.dataset.view = s.view;
  main.querySelectorAll(":scope > .panel").forEach((p) =>
    p.classList.toggle("show", (/** @type {HTMLElement} */ (p).dataset.views ?? "").split(" ").includes(s.view)));

  if (s.view === "fails") {
    /** @type {HTMLElement} */ (document.querySelector("#fsummary")).innerHTML = s.picked
      ? "<b>22</b> of 875 fail like this" : "<b>875</b> files failed";
    const table = /** @type {HTMLElement} */ (document.querySelector("#ftable"));
    table.classList.toggle("picked", !!s.picked);
    table.innerHTML = FAILS.map(([dir, name, step, err, same]) =>
      `<div class="fl${s.picked && same ? " hl" : ""}"><span class="name"><span class="dir">${dir}</span>${name}.test.tsx</span><span class="step">✕ ${step}</span><span class="err">${esc(err)}</span></div>`).join("");
    /** @type {HTMLElement} */ (document.querySelector("#fmore")).textContent = `… and ${875 - FAILS.length} more`;
    return;
  }

  if (s.view === "tool") {
    const before = prev?.view === "tool" ? (prev.shell ?? "").split("\n").length : Infinity;
    /** @type {HTMLElement} */ (document.querySelector("#tterm")).innerHTML = (s.shell ?? "").split("\n")
      .map((l, i) => `<span class="l${i >= before ? " fresh" : ""}${i < (s.focusFrom ?? 0) ? " old" : ""}${i === 0 && !s.tprompt ? " hl" : ""}">${l || " "}</span>`).join("");
    /** @type {HTMLElement} */ (document.querySelector("#tprompt")).innerHTML = !s.tprompt ? "" : s.tprompt.split("\n").map((l) => {
      const add = l.startsWith("@+ ");
      const text = esc(add ? l.slice(3) : l)
        .replace(/^([A-Z ]+:)$/, `<span class="ph">$1</span>`)
        .replace(/(\$\{[^}]+\})/g, `<span class="var">$1</span>`);
      return `<span class="l${add ? " add" : ""}">${text || " "}</span>`;
    }).join("");
    return;
  }

  if (s.view === "rows") {
    const lit = new Set(s.lit ?? []);
    document.querySelectorAll("#flowhead span[id]").forEach((h) => h.classList.toggle("lit", lit.has(h.id)));
    /** @type {HTMLElement} */ (document.querySelector("#summary")).innerHTML = s.summary ?? "<b>3,500</b> files";
    const sel = s.sel || (s.rows?.PayButton === "ok ok ok ok");
    /** @type {HTMLElement} */ (document.querySelector("#flist")).classList.toggle("names", !!s.names);
    /** @type {HTMLElement} */ (document.querySelector("#flist")).innerHTML = `<div id="namecol"></div>` + FILES.map(([dir, name]) => {
      const cells = (s.rows?.[name] ?? "- - - -").split(" ");
      const before = prev?.view === "rows" ? (prev.rows?.[name] ?? "").split(" ") : [];
      const done = cells.every((c) => c === "ok"), failed = cells.some((c) => c[0] === "x");
      const result = done ? `<div class="result ok">✓ complete</div>` : failed ? `<div class="result bad">✕ failed</div>` : `<div class="result">…</div>`;
      return `<div class="frow${name === "PayButton" && sel ? " sel" : ""}" id="r-${name}"><div class="name"><span class="dir">${dir}</span>${name}.test.tsx</div>${
        cells.map((c, i) => cell(c, `c-${name}-${i}`, c !== before[i])).join("")}${result}</div>`;
    }).join("");
    return;
  }

  // close up
  const hl = new Set(s.hl ?? []);
  /** @type {HTMLElement} */ (document.querySelector("#code")).innerHTML = SCRIPT.map((l, i) => `<span class="l${hl.has(i) ? " hl" : ""}">${indent(l) || " "}</span>`).join("");
  const fileHl = new Set(s.fileHl ?? []);
  const freshFile = prev?.file !== s.file;
  /** @type {HTMLElement} */ (document.querySelector("#filecode")).innerHTML = !s.file ? "" : s.file.split("\n")
    .map((l, i) => {
      const m = /^@([-+]) (.*)$/.exec(l);
      const kind = m ? (m[1] === "-" ? " del" : " add") : "";
      return `<span class="l${kind}${fileHl.has(i) ? " hl" : ""}${freshFile ? " fresh" : ""}">${(m ? ts(m[2]) : ts(l)) || " "}</span>`;
    }).join("");
  /** @type {HTMLElement} */ (document.querySelector("#out")).innerHTML = s.output ?? "";

  // the calls so far, since the close-up began, with this step's fading in; scrolled to the newest
  const term = /** @type {HTMLElement} */ (document.querySelector("#chat"));
  let from = at;
  while (from > 0 && steps[from - 1].view === "close") from--;
  term.innerHTML = steps.slice(from, at + 1).flatMap((x, j) => (x.calls ?? []).map((c) =>
    `<div class="ln ${c.cls}${from + j === at ? " fresh" : ""}">${c.html}</div>`)).join("");
  const chunk = s.chunk ? term.querySelector(`#${s.chunk}`) : null;
  chunk?.classList.add("hl");
  const newest = chunk ?? [...term.querySelectorAll(".ln.call")].pop();
  // offsetTop is in the page's own pixels; a bounding rect is in the screen's, which differ when the stage
  // is scaled to fit a window bigger or smaller than 1280x720
  term.scrollTop = newest instanceof HTMLElement ? newest.offsetTop - 8 : 0;
}

/** @type {Script} */
const script = {
  edges: {},
  steps,
  panels,
  mustNotCover: "#tterm .l, #tprompt .l, .fl, #fsummary, #chat .chunk.hl, .flow-head span, .frow .name, .frow .cell.run, .frow .cell.fix, .frow .cell.bad, .result.ok, .result.bad, #summary, #code .l, #filecode .l, #out, #chat .ln.fresh",
};

start(script);
