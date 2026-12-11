// Split-flap (Solari) display: a fixed grid of character tiles. When a tile's character changes,
// it flips through the drum one flap at a time (top half falls, bottom half lands) until it
// reaches the new character, so a long change takes longer, as on a real board.

// The order of characters on each tile's drum.
const DRUM = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,-/:'&()";
// One flap: half for the top leaf falling, half for the bottom leaf landing.
const FLIP_MS = 64;
// Tiles start a little after their left-hand neighbour, rows after the row above.
const TILE_STAGGER_MS = 18;
const ROW_STAGGER_MS = 70;

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// "São Paulo" -> "SAO PAULO", dashes to "-": the drum only holds plain capitals.
function normalise(ch) {
  const c = ch.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  return /[‒-―]/.test(c) ? "-" : c || " ";
}

class Flap {
  constructor() {
    this.el = document.createElement("span");
    this.el.className = "flap";
    this.el.innerHTML =
      '<span class="flap-half flap-top"><span></span></span>' +
      '<span class="flap-half flap-bottom"><span></span></span>' +
      '<span class="flap-half flap-top flap-leaf-top"><span></span></span>' +
      '<span class="flap-half flap-bottom flap-leaf-bottom"><span></span></span>';
    [this.topEl, this.bottomEl, this.leafTopEl, this.leafBottomEl] = this.el.children;
    this.char = " ";
    this.target = " ";
    this.running = false;
    this.show(" ");
  }

  text(half, ch) {
    half.firstElementChild.textContent = ch;
  }

  show(ch) {
    this.char = ch;
    this.text(this.topEl, ch);
    this.text(this.bottomEl, ch);
  }

  set(ch, delay = 0) {
    this.target = normalise(ch);
    if (this.running || this.target === this.char) return;
    if (reduceMotion || document.hidden) {
      this.show(this.target);
      return;
    }
    this.running = true;
    setTimeout(() => this.run(), delay);
  }

  // The next character on the drum. One that isn't on it is shown in a single flap.
  next() {
    const i = DRUM.indexOf(this.char);
    if (i === -1 || !DRUM.includes(this.target)) return this.target;
    return DRUM[(i + 1) % DRUM.length];
  }

  async run() {
    while (this.char !== this.target) {
      const next = this.next();
      this.text(this.topEl, next); // revealed behind the falling top leaf
      this.text(this.leafTopEl, this.char);
      this.text(this.leafBottomEl, next);
      this.el.classList.add("is-flipping");
      const opts = { duration: FLIP_MS / 2, fill: "forwards" };
      const fall = this.leafTopEl.animate(
        [{ transform: "rotateX(0deg)" }, { transform: "rotateX(-90deg)" }],
        { ...opts, easing: "ease-in" }
      );
      await fall.finished;
      const land = this.leafBottomEl.animate(
        [{ transform: "rotateX(90deg)" }, { transform: "rotateX(0deg)" }],
        { ...opts, easing: "ease-out" }
      );
      await land.finished;
      this.show(next);
      this.el.classList.remove("is-flipping");
      fall.cancel();
      land.cancel();
    }
    this.running = false;
  }
}

// fields: [{ key, label, width (characters), align: "left" | "right" }]
// head: show the field labels above the rows (default true).
// Returns { setRows(rows) } where each row is
// { values: { key: text }, classes: { key: "css classes" }, rowClass: "css classes for the whole row" }.
export function createSplitFlapBoard(container, { rows, fields, head: showHead = true }) {
  container.innerHTML = "";
  container.classList.add("splitflap");
  container.style.setProperty("--sf-chars", String(fields.reduce((n, f) => n + f.width, 0)));
  container.style.setProperty("--sf-fields", String(fields.length));

  if (showHead) {
    const head = document.createElement("div");
    head.className = "sf-row sf-head";
    head.innerHTML = fields
        .map((f) => `<span class="${f.align === "right" ? "is-right" : ""}" style="--w:${f.width}">${f.label}</span>`)
        .join("");
    container.append(head);
  }

  const body = document.createElement("div");
  body.className = "sf-rows";
  const grid = Array.from({ length: rows }, () => {
    const rowEl = document.createElement("div");
    rowEl.className = "sf-row";
    const cells = fields.map((f) => {
      const fieldEl = document.createElement("span");
      fieldEl.className = `sf-field sf-${f.key}`;
      fieldEl.style.setProperty("--w", String(f.width));
      const flaps = Array.from({ length: f.width }, () => new Flap());
      flaps.forEach((flap) => fieldEl.append(flap.el));
      rowEl.append(fieldEl);
      return { field: f, el: fieldEl, flaps };
    });
    body.append(rowEl);
    return { rowEl, cells };
  });

  container.append(body);

  return {
    setRows(data) {
      grid.forEach(({ rowEl, cells }, r) => {
        const row = data[r] || { values: {}, classes: {} };
        rowEl.className = `sf-row ${row.rowClass || ""}`.trim();
        let tile = 0;
        cells.forEach(({ field, el, flaps }) => {
          el.className = `sf-field sf-${field.key} ${row.classes?.[field.key] || ""}`.trim();
          const raw = String(row.values?.[field.key] ?? "").slice(0, field.width);
          const text = field.align === "right" ? raw.padStart(field.width) : raw.padEnd(field.width);
          flaps.forEach((flap, i) => {
            flap.set(text[i], r * ROW_STAGGER_MS + tile * TILE_STAGGER_MS);
            tile += 1;
          });
        });
      });
    }
  };
}

// Boards inside panels that are re-rendered as HTML every refresh. The panel's HTML holds a
// placeholder from flapSlot(); fillFlapSlots() then puts the same board element back in it,
// so its tiles keep their characters and only the changed ones flip.
const slotBoards = new Map(); // id -> { el, board, sig }
const pendingSlots = new Map(); // id -> { opts, rows }

export function flapSlot(id, opts, rows) {
  pendingSlots.set(id, { opts, rows });
  return `<div class="flap-slot" data-flap-id="${id}"></div>`;
}

export function fillFlapSlots(root) {
  if (!root) return;
  root.querySelectorAll(".flap-slot[data-flap-id]").forEach((slot) => {
    const id = slot.dataset.flapId;
    const pending = pendingSlots.get(id);
    if (!pending) return;
    pendingSlots.delete(id);
    const sig = JSON.stringify(pending.opts);
    let entry = slotBoards.get(id);
    if (!entry || entry.sig !== sig) {
      const el = document.createElement("div");
      entry = { el, board: createSplitFlapBoard(el, pending.opts), sig };
      slotBoards.set(id, entry);
    }
    slot.replaceWith(entry.el);
    entry.board.setRows(pending.rows);
  });
}
