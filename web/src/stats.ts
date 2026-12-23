// Live traction page: fetches /api/traction (counts only) and draws tiles,
// a new-students-per-day bar chart with hover tooltips, and a table view.
type Summary = {
  students: number;
  seals: { stipend: number; cgpa: number; ctc: number };
  coachAnswers: number;
  refused: number;
  unlockedAnswers: number;
  calls: number;
  daily: { day: string; calls: number; newStudents: number }[];
  batches: { batch: string; metric: string; joined: number; needed: number }[];
  updated: string;
};

const $ = (id: string) => document.getElementById(id)!;
const NS = "http://www.w3.org/2000/svg";
const fmt = new Intl.NumberFormat("en-IN");
const dayLabel = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function el(tag: string, attrs: Record<string, string | number>, parent: Element) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  parent.appendChild(n);
  return n;
}

/** Bar path with 4px rounded top corners, square at the baseline. */
function barPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

function draw(daily: Summary["daily"]) {
  const svg = $("chart") as unknown as SVGSVGElement;
  const tip = $("tip");
  for (const n of [...svg.querySelectorAll("g")]) n.remove();
  const W = 600, H = 240, L = 32, B = 28, T = 8;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const g = el("g", {}, svg);
  const max = niceMax(Math.max(1, ...daily.map((d) => d.newStudents)));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    el("line", { x1: L, x2: W, y1: y(v), y2: y(v), stroke: "var(--grid)", "stroke-width": 1 }, g);
    const t = el("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, g);
    t.textContent = Number.isInteger(v) ? String(v) : "";
  }
  const n = Math.max(daily.length, 1);
  const slot = (W - L) / n;
  const bw = Math.min(48, slot - 2);
  daily.forEach((d, i) => {
    const x = L + i * slot + (slot - bw) / 2;
    const h = Math.max(0, y(0) - y(d.newStudents));
    if (h > 0) el("path", { d: barPath(x, y(d.newStudents), bw, h), fill: "var(--bar)" }, g);
    if (n <= 14 || i % Math.ceil(n / 10) === 0) {
      const t = el("text", { x: x + bw / 2, y: H - 8, "text-anchor": "middle" }, g);
      t.textContent = dayLabel(d.day);
    }
    // Hit target: the whole column, larger than the bar.
    const hit = el("rect", { x: L + i * slot, y: T, width: slot, height: H - T - B, fill: "transparent", tabindex: 0 }, g) as SVGRectElement;
    hit.setAttribute("aria-label", `${dayLabel(d.day)}: ${d.newStudents} new students, ${d.calls} contract calls`);
    const show = () => {
      const box = svg.getBoundingClientRect();
      const k = box.width / W;
      tip.hidden = false;
      tip.textContent = `${dayLabel(d.day)} · ${d.newStudents} new · ${d.calls} calls`;
      tip.style.left = `${16 + (x + bw / 2) * k}px`;
      tip.style.top = `${16 + 70 + y(d.newStudents) * k}px`;
    };
    hit.addEventListener("pointerenter", show);
    hit.addEventListener("focus", show);
    hit.addEventListener("pointerleave", () => (tip.hidden = true));
    hit.addEventListener("blur", () => (tip.hidden = true));
  });
}

async function load() {
  try {
    const r = await fetch("/api/traction");
    if (!r.ok) throw new Error(String(r.status));
    const s: Summary = await r.json();
    const seals = s.seals.stipend + s.seals.cgpa + s.seals.ctc;
    $("t-students").textContent = fmt.format(s.students);
    $("t-seals").textContent = fmt.format(seals);
    $("t-split").textContent = `stipend ${s.seals.stipend} · CGPA ${s.seals.cgpa} · CTC ${s.seals.ctc}`;
    $("t-unlocked").textContent = fmt.format(s.unlockedAnswers);
    $("t-coach").textContent = fmt.format(s.coachAnswers);
    $("t-refused").textContent = fmt.format(s.refused);
    draw(s.daily);
    const LABEL: Record<string, string> = { stipend: "Stipend", cgpa: "CGPA", ctc: "Placement CTC" };
    $("batch-rows").replaceChildren(
      ...(s.batches.length
        ? s.batches.map((b) => {
            const row = document.createElement("div");
            row.className = "brow";
            const name = Object.assign(document.createElement("b"), { textContent: `${b.batch} · ${LABEL[b.metric] ?? b.metric}` });
            const count = Object.assign(document.createElement("span"), {
              textContent: b.needed === 0 ? `${b.joined} joined · unlocked` : `${b.joined} of 5 · ${b.needed} more to unlock`,
            });
            const meter = document.createElement("div");
            meter.className = "meter";
            meter.setAttribute("role", "img");
            meter.setAttribute("aria-label", `${Math.min(b.joined, 5)} of 5`);
            const fill = document.createElement("i");
            fill.style.width = `${Math.min(100, (b.joined / 5) * 100)}%`;
            meter.append(fill);
            row.append(name, count, meter);
            return row;
          })
        : [Object.assign(document.createElement("p"), { className: "meta", textContent: "No batch counts yet. They appear after the next seal or check." })]),
    );
    $("rows").replaceChildren(
      ...s.daily.map((d) => {
        const tr = document.createElement("tr");
        for (const v of [dayLabel(d.day), fmt.format(d.newStudents), fmt.format(d.calls)]) tr.appendChild(Object.assign(document.createElement("td"), { textContent: v }));
        return tr;
      }),
    );
    $("meta").textContent = `Updated ${new Date(s.updated).toLocaleTimeString("en-IN")} · ${fmt.format(s.calls)} contract calls in total`;
  } catch {
    $("meta").textContent = "Couldn't load the numbers just now. Retrying in a minute.";
  }
}

load();
setInterval(load, 60_000);
