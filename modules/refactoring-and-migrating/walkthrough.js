// The unnumbered URL opens the workflow map. The existing #0, #1, … links open individual steps.
(() => {
  const nodes = [...document.querySelectorAll("details.node")].filter(node => node instanceof HTMLDetailsElement);
  const summaries = nodes.map(node => /** @type {HTMLElement} */ (node.querySelector("summary")));
  const canvas = /** @type {HTMLElement} */ (document.querySelector(".canvas"));
  const svg = /** @type {SVGSVGElement} */ (canvas.querySelector(".connections"));
  const wires = /** @type {SVGGElement} */ (svg.querySelector(".wires"));
  const previous = /** @type {HTMLButtonElement} */ (document.querySelector("#back"));
  const next = /** @type {HTMLButtonElement} */ (document.querySelector("#next"));
  const overview = /** @type {HTMLButtonElement} */ (document.querySelector("#overview"));
  const position = /** @type {HTMLElement} */ (document.querySelector("#where"));
  const header = /** @type {HTMLElement} */ (document.querySelector("header"));
  const stacked = matchMedia("(max-width: 900px)");
  const outcomes = canvas.querySelectorAll(".failure-outcomes [data-from]");

  // Anchor the paths to the actual boxes, including after expansion, wrapping or font changes.
  function drawConnections() {
    const origin = svg.getBoundingClientRect();
    const boxes = nodes.map(node => {
      const rect = node.getBoundingClientRect();
      const x = rect.left - origin.left, y = rect.top - origin.top;
      return { x, y, right: x + rect.width, bottom: y + rect.height,
        cx: x + rect.width / 2, cy: y + rect.height / 2, width: rect.width };
    });
    const drawing = document.createDocumentFragment();
    /** @param {string} d @param {"flow" | "retry" | "failure"} [kind] */
    function path(d, kind = "flow") {
      const edge = document.createElementNS("http://www.w3.org/2000/svg", "path");
      edge.setAttribute("d", d);
      edge.setAttribute("class", `wire ${kind}`);
      edge.setAttribute("marker-end", kind === "failure" ? "url(#failure-arrow)" : "url(#arrow)");
      drawing.append(edge);
    }
    for (let i = 1; i < boxes.length; i++) {
      const a = boxes[i - 1], b = boxes[i];
      if (stacked.matches) {
        path(`M ${a.cx} ${a.bottom} V ${b.y - 2}`);
      } else if (nodes[i - 1].parentElement !== nodes[i].parentElement) {
        path(`M ${a.right} ${a.cy} H ${origin.width - 12} V ${b.cy} H ${b.right + 2}`);
      } else if (a.x < b.x) {
        path(`M ${a.right} ${a.cy} H ${b.x - 2}`);
      } else {
        path(`M ${a.x} ${a.cy} H ${b.right + 2}`);
      }
    }

    nodes.forEach((node, i) => {
      if (!node.dataset.retry || stacked.matches || !node.parentElement) return;
      const target = nodes.findIndex(other => other.id === node.dataset.retry);
      if (target < 0) return;
      const a = boxes[i], b = boxes[target];
      const x1 = a.cx - Math.min(28, a.width / 4), x2 = b.cx + Math.min(28, b.width / 4);
      const laneBottom = node.parentElement.getBoundingClientRect().bottom - origin.top;
      const y = laneBottom + 10;
      path(`M ${x1} ${a.bottom} V ${y} H ${x2} V ${b.bottom + 2}`, "retry");
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", String((x1 + x2) / 2));
      label.setAttribute("y", String(y + 14));
      label.setAttribute("class", "wire-label");
      label.textContent = node.dataset.condition ?? "";
      drawing.append(label);
    });
    outcomes.forEach((outcome, i) => {
      const source = boxes[nodes.findIndex(node => node.id === outcome.getAttribute("data-from"))];
      if (!source) return;
      const target = outcome.getBoundingClientRect();
      if (stacked.matches) {
        // Use the outer gutters to route around the intervening steps.
        const left = i === 0;
        const side = left ? 7 : origin.width - 7;
        const end = (left ? target.left - 2 : target.right + 2) - origin.left;
        path(`M ${left ? source.x : source.right} ${source.cy} H ${side} V ${target.top + target.height / 2 - origin.top} H ${end}`, "failure");
      } else {
        const x = target.left + target.width / 2 - origin.left;
        const y = target.top - origin.top;
        // Leave room for the CI retry loop in the middle of its box.
        const start = source.right - 10;
        path(`M ${start} ${source.bottom} V ${y - 8} H ${x} V ${y - 2}`, "failure");
      }
    });
    wires.replaceChildren(drawing);
  }

  function fromHash() {
    const hash = location.hash.slice(1);
    const index = /^\d+$/.test(hash) ? Number(hash) : -1;
    return index < nodes.length ? index : -1;
  }

  /** @param {number} index */
  function go(index) {
    if (index >= -1 && index < nodes.length) location.hash = index === -1 ? "overview" : String(index);
  }

  function render() {
    const index = fromHash();
    canvas.classList.toggle("overview", index === -1);
    nodes.forEach((node, i) => {
      node.open = i === index;
      if (node.open) summaries[i].setAttribute("aria-current", "step");
      else summaries[i].removeAttribute("aria-current");
    });
    previous.disabled = index === -1;
    next.disabled = index === nodes.length - 1;
    overview.disabled = index === -1;
    next.textContent = index === -1 ? "Start →" : "→";
    next.setAttribute("aria-label", index === -1 ? "Start walkthrough" : "Next step");
    position.textContent = index === -1 ? `${nodes.length} steps` : `Step ${index + 1} of ${nodes.length}`;
    drawConnections();
  }

  summaries.forEach((summary, i) => {
    summary.onclick = event => {
      event.preventDefault();
      go(i === fromHash() ? -1 : i);
    };
  });
  previous.onclick = () => go(fromHash() - 1);
  next.onclick = () => go(fromHash() + 1);
  overview.onclick = () => go(-1);
  addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    go(fromHash() + (event.key === "ArrowRight" ? 1 : -1));
  });
  function showLinkedStep() {
    render();
    if (stacked.matches) {
      const target = nodes[fromHash()] ?? canvas;
      window.scrollBy(0, target.getBoundingClientRect().top - header.offsetHeight - 8);
    }
  }
  addEventListener("hashchange", showLinkedStep);
  if (fromHash() >= 0) showLinkedStep();
  else render();
  const observer = new ResizeObserver(drawConnections);
  observer.observe(canvas);
  nodes.forEach(node => observer.observe(node));
})();
