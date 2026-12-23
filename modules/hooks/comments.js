// Comments on the parts of a page, for Claude to act on later. harness.js loads this in edit mode only (?edit).
//
// The Comment button (or C) turns comment mode on: the next click picks an element, and a box opens to type in.
// Each comment is saved to note-edits/<page>.comments.json with its step and enough about the element to find it
// again. Nothing reads the file until the author asks for it to be picked up. A numbered pin marks each comment;
// clicking it opens the comment to change or delete.

/**
 * @typedef {object} Comment
 * @property {string} id
 * @property {number} step
 * @property {string} title  the step's title
 * @property {string} text  what the author wrote
 * @property {string} selector  the element, as a path from the nearest id
 * @property {string} element  the start of its HTML
 * @property {string} content  the text in it
 * @property {{ x: number, y: number }} at  where in the element was clicked, from 0 to 1 across and down
 */

const CSS_TEXT = `
.cm-on #stage, .cm-on #stage * { cursor: crosshair !important; }
.cm-on nav *, .cm-on #dots * { cursor: pointer !important; }
#cm-toggle.on { background: var(--callout); color: var(--callout-ink); }
#cm-count { color: var(--muted); }
.cm-outline { position: fixed; z-index: 50; pointer-events: none; border: 2px solid var(--q); border-radius: 4px; }
.cm-pin { position: fixed; z-index: 51; width: 22px; height: 22px; margin: -11px 0 0 -11px; padding: 0; border-radius: 50%;
  border: 2px solid #0e1014; background: var(--q); color: #0e1014; font: 700 12px var(--sans); cursor: pointer; }
.cm-box { position: fixed; z-index: 52; width: 300px; padding: 10px; border-radius: 8px; background: var(--callout);
  color: var(--callout-ink); font: 14px var(--sans); box-shadow: 0 8px 24px #000a; }
.cm-box textarea { display: block; box-sizing: border-box; width: 100%; height: 84px; margin-bottom: 8px; padding: 6px 8px; resize: vertical;
  border: 1px solid #0004; border-radius: 5px; background: #fff; color: #111; font: inherit; }
.cm-box button { margin-right: 6px; padding: 4px 10px; border: 1px solid #0004; border-radius: 5px; background: #fff; color: #111; font: inherit; cursor: pointer; }
`;

/**
 * A selector for an element, from the nearest id above it.
 * @param {Element} el
 */
function pathTo(el) {
  const parts = [];
  for (let e = /** @type {Element | null} */ (el); e; e = e.parentElement) {
    if (e.id) { parts.unshift(`#${CSS.escape(e.id)}`); break; }
    const { tagName, parentElement } = e;
    const same = [...(parentElement?.children ?? [])].filter((c) => c.tagName === tagName);
    parts.unshift(`${tagName.toLowerCase()}${same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ""}`);
  }
  return parts.join(" > ");
}

/**
 * Add commenting to the page.
 * @param {() => { step: number, title: string }} now  the step showing
 * @returns {() => void} call it whenever the page has been redrawn
 */
export function startComments(now) {
  const page = location.pathname;
  /** @type {Comment[]} */
  let all = [];
  let on = false;
  /** @type {HTMLElement | undefined} */
  let box; // the open comment box
  /** @type {HTMLElement[]} */
  let pins = [];

  const style = document.createElement("style");
  style.textContent = CSS_TEXT;
  document.head.append(style);
  const outline = document.createElement("div");
  outline.className = "cm-outline";
  outline.hidden = true;
  document.body.append(outline);
  const toggle = document.createElement("button");
  toggle.id = "cm-toggle";
  toggle.textContent = "Comment";
  toggle.title = "Comment on something on the page (C)";
  const count = document.createElement("span");
  count.id = "cm-count";
  document.querySelector("nav")?.append(toggle, count);

  /** @param {boolean} to */
  const setOn = (to) => {
    on = to;
    document.body.classList.toggle("cm-on", on);
    toggle.classList.toggle("on", on);
    toggle.textContent = on ? "Click something, or Esc" : "Comment";
    outline.hidden = true;
  };
  const close = () => { box?.remove(); box = undefined; outline.hidden = true; };

  /** @param {object} body */
  const send = async (body) => {
    try {
      const r = await fetch("/__comments", { method: "POST", body: JSON.stringify({ page, ...body }) });
      if (!r.ok) throw new Error(String(r.status));
    } catch { count.textContent = "Comment not saved (is tools/serve.mjs running?)"; }
  };

  /** @param {Element} el */
  const outlineAt = (el) => {
    const r = el.getBoundingClientRect();
    Object.assign(outline.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` });
    outline.hidden = false;
  };

  function draw() {
    pins.forEach((p) => p.remove());
    const { step } = now();
    pins = all.flatMap((c, i) => {
      if (c.step !== step) return [];
      const el = document.querySelector(c.selector) ?? document.querySelector("#stage");
      if (!el) return [];
      const r = el.getBoundingClientRect();
      const pin = document.createElement("button");
      pin.className = "cm-pin";
      pin.textContent = String(i + 1);
      pin.title = c.text;
      pin.style.left = `${r.left + r.width * c.at.x}px`;
      pin.style.top = `${r.top + r.height * c.at.y}px`;
      pin.onclick = () => open(c, el);
      document.body.append(pin);
      return [pin];
    });
    const steps = [...new Set(all.map((c) => c.step))].sort((a, b) => a - b);
    count.textContent = all.length ? `${all.length} comment${all.length > 1 ? "s" : ""} (step${steps.length > 1 ? "s" : ""} ${steps.join(", ")})` : "";
  }

  /** @param {Comment} c @param {Element} el */
  function open(c, el) {
    close();
    setOn(false);
    outlineAt(el);
    const b = document.createElement("div");
    box = b;
    b.className = "cm-box";
    b.innerHTML = `<textarea aria-label="Comment" placeholder="What should change here?"></textarea><button class="save">Save</button><button class="cancel">Cancel</button><button class="delete">Delete</button>`;
    const input = /** @type {HTMLTextAreaElement} */ (b.querySelector("textarea"));
    const button = (/** @type {string} */ q) => /** @type {HTMLButtonElement} */ (b.querySelector(q));
    input.value = c.text;
    const known = all.includes(c);
    button(".delete").hidden = !known;
    const save = () => {
      const text = input.value.trim();
      if (!text) return;
      c.text = text;
      if (!known) all.push(c);
      send({ comment: c });
      close();
      draw();
    };
    button(".save").onclick = save;
    button(".cancel").onclick = close;
    button(".delete").onclick = () => { all = all.filter((x) => x !== c); send({ remove: c.id }); close(); draw(); };
    b.addEventListener("keydown", (e) => {
      e.stopPropagation(); // the arrow keys move the cursor here, not the step
      if (e.key === "Escape") close();
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
    });
    document.body.append(b);
    const r = el.getBoundingClientRect(), x = r.left + r.width * c.at.x + 16, y = r.top + r.height * c.at.y + 16;
    b.style.left = `${Math.max(8, Math.min(innerWidth - b.offsetWidth - 8, x))}px`;
    b.style.top = `${Math.max(8, Math.min(innerHeight - b.offsetHeight - 8, y))}px`;
    input.focus();
  }

  /** The element an event would comment on. @param {Event} e */
  const target = (e) => {
    const el = e.target instanceof Element ? e.target : null;
    return on && el?.closest("#stage") && !el.closest("nav, #dots") ? el : null;
  };
  addEventListener("pointermove", (e) => {
    if (!on) return;
    const el = target(e);
    if (el) outlineAt(el); else outline.hidden = true;
  }, true);
  // in comment mode the page itself doesn't get the click, or the focus
  for (const type of ["pointerdown", "mousedown"]) addEventListener(type, (e) => { if (target(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener("click", (e) => {
    const el = target(e);
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    const r = el.getBoundingClientRect(), { step, title } = now();
    const part = (/** @type {number} */ v, /** @type {number} */ from, /** @type {number} */ size) => size ? Math.round(Math.max(0, Math.min(1, (v - from) / size)) * 100) / 100 : 0;
    open({
      id: crypto.randomUUID(), step, title, text: "", selector: pathTo(el), element: el.outerHTML.slice(0, 300),
      content: (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 200),
      at: { x: part(e.clientX, r.left, r.width), y: part(e.clientY, r.top, r.height) },
    }, el);
  }, true);
  toggle.onclick = () => { close(); setOn(!on); toggle.blur(); };
  addEventListener("keydown", (e) => {
    if (e.target instanceof Element && e.target.closest("textarea, [contenteditable=true]")) return;
    if (e.key === "Escape") { close(); setOn(false); }
    if (e.key.toLowerCase() === "c" && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); close(); setOn(!on); }
  });
  addEventListener("resize", () => { close(); draw(); });

  fetch(`/__comments?page=${encodeURIComponent(page)}`).then((r) => r.ok ? r.json() : [])
    .then((saved) => { all = [...saved, ...all]; draw(); }).catch(() => {});
  let step = now().step;
  return () => {
    if (now().step !== step) { step = now().step; close(); }
    draw();
  };
}
