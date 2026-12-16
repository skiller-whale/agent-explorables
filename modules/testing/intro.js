// One intro note per page, styled like the callouts in the other explainers.
// Clicking it folds it to a small "?" beside its target; clicking the "?" opens it again.

/**
 * @param {{ at?: string, side?: "right" | "left" | "below" | "above", html: string }} note
 *   at: a selector for the thing the note points at; leave it out to pin the note bottom right
 */
function intro(note) {
  const css = document.createElement("style");
  css.textContent = `
#intro { position: fixed; z-index: 50; max-width: 320px; background: #fff6dc; color: #1d1a12;
         border-radius: 8px; padding: 11px 14px; font: 15px/1.45 Figtree, system-ui, sans-serif;
         box-shadow: 0 8px 24px #0006; cursor: pointer; border: 0; text-align: left; }
#intro p { margin: 0; } #intro p + p { margin-top: 8px; }
#intro::after { content: ""; position: absolute; border: 9px solid transparent; }
#intro.left::after { right: -8px; top: var(--p); border-right: 0; border-left-color: #fff6dc; }
#intro.right::after { left: -8px; top: var(--p); border-left: 0; border-right-color: #fff6dc; }
#intro.above::after { bottom: -8px; left: var(--p); border-bottom: 0; border-top-color: #fff6dc; }
#intro.below::after { top: -8px; left: var(--p); border-top: 0; border-bottom-color: #fff6dc; }
#intro.corner { max-width: 440px; font-size: 16px; padding: 14px 18px; }
#intro.corner::after { display: none; }
#intro:focus-visible { outline: 2px solid #3b6fe0; outline-offset: 2px; }
#intro.folded { width: 26px; height: 26px; padding: 0; border-radius: 6px; font-weight: 700;
                display: flex; align-items: center; justify-content: center; opacity: .5; box-shadow: 0 4px 12px #0005; }
#intro.folded:hover { opacity: 1; }
#intro.folded::after { border-width: 6px; }
#intro.folded.left::after { right: -5px; } #intro.folded.right::after { left: -5px; }
#intro.folded.above::after { bottom: -5px; } #intro.folded.below::after { top: -5px; }`;
  document.head.append(css);

  const bub = document.createElement("button");
  bub.id = "intro";
  document.body.append(bub);
  let open = true;
  const side = note.side || "right";

  function place() {
    if (!note.at) {
      bub.innerHTML = open ? (/<p>/.test(note.html) ? note.html : `<p>${note.html}</p>`) : "?";
      bub.className = `corner${open ? "" : " folded"}`;
      bub.title = open ? "Close the note" : "Open the note";
      bub.setAttribute("aria-expanded", String(open));
      bub.style.left = "auto"; bub.style.top = "auto"; bub.style.right = "16px"; bub.style.bottom = "16px";
      return;
    }
    const el = document.querySelector(note.at);
    if (!el) { bub.hidden = true; return; }
    bub.innerHTML = open ? (/<p>/.test(note.html) ? note.html : `<p>${note.html}</p>`) : "?";
    bub.className = `${side}${open ? "" : " folded"}`;
    bub.title = open ? "Close the note" : "Open the note";
    bub.setAttribute("aria-expanded", String(open));
    const t = el.getBoundingClientRect(), w = bub.offsetWidth, h = bub.offsetHeight, gap = 14;
    const across = side === "left" || side === "right";
    let x = side === "right" ? t.right + gap : side === "left" ? t.left - w - gap : t.left + Math.min(t.width, 80) / 2 - w / 2;
    let y = side === "below" ? t.bottom + gap : side === "above" ? t.top - h - gap : t.top + Math.min(t.height, 60) / 2 - h / 2;
    x = Math.max(12, Math.min(innerWidth - w - 12, x));
    y = Math.max(12, Math.min(innerHeight - h - 12, y));
    const tip = open ? 9 : 6;
    const p = across ? t.top + Math.min(t.height, 60) / 2 - y - tip : t.left + Math.min(t.width, 80) / 2 - x - tip;
    bub.style.setProperty("--p", `${Math.max(8, Math.min((across ? h : w) - 2 * tip - 8, p))}px`);
    bub.style.left = `${x}px`;
    bub.style.top = `${y}px`;
  }

  bub.addEventListener("click", () => { open = !open; place(); });
  addEventListener("resize", place);
  addEventListener("scroll", place, true);
  place();
}
