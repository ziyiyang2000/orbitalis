import "./style.css";
import { Camera } from "./render/camera";
import { Renderer } from "./render/renderer";
import { Simulation } from "./sim/simulation";
import { presetById, presets } from "./sim/presets";
import { parseScenario, toScenario, ScenarioError } from "./sim/scenario";
import type { IntegratorKind } from "./sim/integrator";
import type { Solver } from "./sim/gravity";
import { applyLang, type Lang } from "./ui/i18n";
import { EnergyChart } from "./ui/chart";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>("space");
const ctx = canvas.getContext("2d", { alpha: false })!;
const sim = new Simulation();
const cam = new Camera();
const renderer = new Renderer(ctx);
const chart = new EnergyChart($<HTMLCanvasElement>("chart"));

const view = {
  trails: true,
  glow: true,
  tree: false,
  vectors: false,
  follow: false,
  trailLength: 0.8,
};
let lang: Lang = "en";
let playing = true;
let selected = -1;
let dpr = 1;

// ---------------------------------------------------------------- URL state
interface UrlState {
  preset?: string;
  count?: number;
  seed?: number;
  lang?: Lang;
}

function readUrl(): UrlState {
  const p = new URLSearchParams(location.hash.replace(/^#/, ""));
  const out: UrlState = {};
  const preset = p.get("p");
  if (preset && presetById(preset)) out.preset = preset;
  const n = Number(p.get("n"));
  if (p.has("n") && Number.isFinite(n)) out.count = Math.max(10, Math.min(12000, Math.round(n)));
  const s = Number(p.get("s"));
  if (p.has("s") && Number.isFinite(s)) out.seed = s >>> 0;
  const l = p.get("lang");
  if (l === "zh" || l === "en") out.lang = l;
  if (p.get("paused") === "1") playing = false;
  return out;
}

function writeUrl(): void {
  const p = new URLSearchParams();
  if (sim.presetId !== "custom") p.set("p", sim.presetId);
  p.set("n", String(sim.count));
  p.set("s", String(sim.seed));
  if (lang === "zh") p.set("lang", "zh");
  history.replaceState(null, "", `${location.pathname}${location.search}#${p.toString()}`);
}

// ---------------------------------------------------------------- layout
function resize(): void {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  cam.resize(w, h);
}
window.addEventListener("resize", resize);
resize();

function fitView(): void {
  const preset = presetById(sim.presetId);
  if (preset) {
    cam.fit(preset.view);
    return;
  }
  let maxR = 1;
  const [cx, cy] = sim.bodies.centerOfMass();
  for (let i = 0; i < sim.bodies.count; i++) {
    maxR = Math.max(maxR, Math.hypot(sim.bodies.x[i]! - cx, sim.bodies.y[i]! - cy));
  }
  cam.fit(maxR * 1.1, cx, cy);
}

// ---------------------------------------------------------------- controls binding
const presetsEl = $("presets");
function renderPresets(): void {
  presetsEl.innerHTML = "";
  for (const p of presets) {
    const b = document.createElement("button");
    b.className = "preset" + (p.id === sim.presetId ? " active" : "");
    b.textContent = lang === "zh" ? p.nameZh : p.name;
    b.title = lang === "zh" ? p.descriptionZh : p.description;
    b.dataset.id = p.id;
    b.addEventListener("click", () => loadPreset(p.id));
    presetsEl.appendChild(b);
  }
}

function loadPreset(id: string, opts: { count?: number; seed?: number; fit?: boolean } = {}): void {
  selected = -1;
  sim.loadPreset(id, opts);
  chart.clear();
  syncControls();
  if (opts.fit !== false) fitView();
  writeUrl();
}

const countInput = $<HTMLInputElement>("count");
const seedInput = $<HTMLInputElement>("seed");
const solverSel = $<HTMLSelectElement>("solver");
const integratorSel = $<HTMLSelectElement>("integrator");
const thetaIn = $<HTMLInputElement>("theta");
const dtIn = $<HTMLInputElement>("dt");
const softIn = $<HTMLInputElement>("softening");
const gIn = $<HTMLInputElement>("G");
const speedIn = $<HTMLInputElement>("speed");
const trailLenIn = $<HTMLInputElement>("trail-length");
const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16];

function syncControls(): void {
  countInput.value = String(sim.count);
  seedInput.value = String(sim.seed);
  solverSel.value = sim.config.solver;
  integratorSel.value = sim.config.integrator;
  thetaIn.value = String(sim.config.theta);
  dtIn.value = String(Math.log10(sim.config.dt));
  softIn.value = String(sim.config.softening);
  gIn.value = String(sim.config.G);
  $("theta-val").textContent = sim.config.theta.toFixed(2);
  $("dt-val").textContent = sim.config.dt.toFixed(4);
  $("softening-val").textContent = sim.config.softening.toFixed(2);
  $("G-val").textContent = sim.config.G.toFixed(2);
  $("trail-length-val").textContent = `${Math.round(view.trailLength * 100)}%`;
  $("speed-val").textContent = `×${SPEEDS[Number(speedIn.value)]}`;
  document
    .querySelectorAll<HTMLElement>(".preset")
    .forEach((el) => el.classList.toggle("active", el.dataset.id === sim.presetId));
  $("play-icon").textContent = playing ? "❚❚" : "▶";
}

solverSel.addEventListener("change", () => {
  sim.config.solver = solverSel.value as Solver;
  sim.bodiesChanged();
});
integratorSel.addEventListener("change", () => {
  sim.setIntegrator(integratorSel.value as IntegratorKind);
  sim.resetEnergyBaseline();
  chart.clear();
});
thetaIn.addEventListener("input", () => {
  sim.config.theta = Number(thetaIn.value);
  sim.bodiesChanged();
  syncControls();
});
dtIn.addEventListener("input", () => {
  sim.config.dt = Math.pow(10, Number(dtIn.value));
  syncControls();
});
softIn.addEventListener("input", () => {
  sim.config.softening = Number(softIn.value);
  sim.bodiesChanged();
  syncControls();
});
gIn.addEventListener("input", () => {
  sim.config.G = Number(gIn.value);
  sim.bodiesChanged();
  syncControls();
});
speedIn.addEventListener("input", () => syncControls());
trailLenIn.addEventListener("input", () => {
  view.trailLength = Number(trailLenIn.value);
  syncControls();
});

for (const [id, key] of [
  ["t-trails", "trails"],
  ["t-glow", "glow"],
  ["t-tree", "tree"],
  ["t-vectors", "vectors"],
  ["t-follow", "follow"],
] as const) {
  $<HTMLInputElement>(id).addEventListener("change", (e) => {
    view[key] = (e.target as HTMLInputElement).checked;
  });
}

$("regen").addEventListener("click", () => {
  const count = Math.max(1, Math.min(12000, Math.round(Number(countInput.value) || sim.count)));
  const seed = Math.max(0, Math.round(Number(seedInput.value) || 0)) >>> 0;
  loadPreset(sim.presetId === "custom" ? presets[0]!.id : sim.presetId, { count, seed, fit: false });
});

$("play").addEventListener("click", togglePlay);
$("step").addEventListener("click", () => {
  playing = false;
  sim.step(1);
  syncControls();
});
$("reset").addEventListener("click", () => {
  if (sim.presetId === "custom") sim.loadBodies(sim.bodies.clone());
  else loadPreset(sim.presetId, { count: sim.count, seed: sim.seed, fit: false });
});

function togglePlay(): void {
  playing = !playing;
  syncControls();
}

$("panel-toggle").addEventListener("click", () => $("panel").classList.toggle("collapsed"));
const helpDialog = $<HTMLDialogElement>("help-dialog");
$("help").addEventListener("click", () => helpDialog.showModal());

function setLang(l: Lang): void {
  lang = l;
  applyLang(lang);
  $("lang").textContent = lang === "zh" ? "EN" : "中文";
  renderPresets();
  writeUrl();
}
$("lang").addEventListener("click", () => setLang(lang === "zh" ? "en" : "zh"));

// ---------------------------------------------------------------- files / share
function toast(msg: string): void {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  window.setTimeout(() => (t.hidden = true), 2200);
}

function download(blob: Blob, filename: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$("export").addEventListener("click", () => {
  const scenario = toScenario(sim.bodies, sim.settings(), sim.presetId);
  download(new Blob([JSON.stringify(scenario)], { type: "application/json" }), `orbitalis-${sim.presetId}.json`);
});

const fileInput = $<HTMLInputElement>("file");
$("import").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const f = fileInput.files?.[0];
  if (!f) return;
  try {
    const { bodies, settings } = parseScenario(await f.text());
    sim.loadBodies(bodies, settings);
    selected = -1;
    chart.clear();
    syncControls();
    fitView();
    writeUrl();
    toast(lang === "zh" ? `已导入 ${bodies.count} 个天体` : `Imported ${bodies.count} bodies`);
  } catch (e) {
    toast(e instanceof ScenarioError ? e.message : String(e));
  }
  fileInput.value = "";
});

$("share").addEventListener("click", async () => {
  writeUrl();
  try {
    await navigator.clipboard.writeText(location.href);
    toast(lang === "zh" ? "链接已复制" : "Link copied");
  } catch {
    toast(location.href);
  }
});

$("snapshot").addEventListener("click", () => {
  canvas.toBlob((blob) => blob && download(blob, `orbitalis-${sim.presetId}.png`), "image/png");
});

// ---------------------------------------------------------------- pointer interaction
type DragMode = "none" | "pan" | "launch" | "pending";
let drag: DragMode = "none";
let startX = 0;
let startY = 0;
let lastX = 0;
let lastY = 0;
let launch: { x0: number; y0: number; x1: number; y1: number; mass: number } | null = null;
const pointers = new Map<number, [number, number]>();
let pinchDist = 0;

function pickBody(sx: number, sy: number): number {
  let best = -1;
  let bestD = 14;
  for (let i = 0; i < sim.bodies.count; i++) {
    const d = Math.hypot(cam.worldToScreenX(sim.bodies.x[i]!) - sx, cam.worldToScreenY(sim.bodies.y[i]!) - sy);
    const r = Math.max(6, sim.bodies.radius[i]! * cam.zoom * 0.6 + 4);
    if (d < Math.max(r, 8) && d < bestD + r) {
      if (d < bestD || best === -1 || sim.bodies.mass[i]! > sim.bodies.mass[best]!) {
        best = i;
        bestD = Math.min(bestD, d);
      }
    }
  }
  return best;
}

const brushMass = () => Number($<HTMLSelectElement>("brush-mass").value);

canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a![0] - b![0], a![1] - b![1]);
    drag = "pan";
    launch = null;
    return;
  }
  startX = lastX = e.clientX;
  startY = lastY = e.clientY;
  if (e.button === 1 || e.button === 2) {
    drag = "pan";
    return;
  }
  const hit = pickBody(e.clientX, e.clientY);
  if (hit >= 0) {
    selected = hit;
    drag = "none";
    return;
  }
  drag = "pending";
});

canvas.addEventListener("pointermove", (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a![0] - b![0], a![1] - b![1]);
    if (pinchDist > 0) cam.zoomAt((a![0] + b![0]) / 2, (a![1] + b![1]) / 2, d / pinchDist);
    pinchDist = d;
    return;
  }
  const moved = Math.hypot(e.clientX - startX, e.clientY - startY);
  if (drag === "pending" && moved > 5) {
    // Touch: drag pans. Mouse: drag launches a body, unless Shift is held (pan).
    if (e.pointerType === "touch" || e.shiftKey) drag = "pan";
    else {
      drag = "launch";
      launch = {
        x0: cam.screenToWorldX(startX),
        y0: cam.screenToWorldY(startY),
        x1: cam.screenToWorldX(e.clientX),
        y1: cam.screenToWorldY(e.clientY),
        mass: brushMass(),
      };
    }
  }
  if (drag === "pan") cam.panBy(e.clientX - lastX, e.clientY - lastY);
  if (drag === "launch" && launch) {
    launch.x1 = cam.screenToWorldX(e.clientX);
    launch.y1 = cam.screenToWorldY(e.clientY);
  }
  lastX = e.clientX;
  lastY = e.clientY;
});

function endPointer(e: PointerEvent): void {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
  if (drag === "pending" && e.button !== 2) selected = -1;
  if (drag === "launch" && launch) {
    const mass = launch.mass;
    const k = 0.02; // world velocity per world unit of drag
    sim.bodies.add({
      x: launch.x0,
      y: launch.y0,
      vx: (launch.x1 - launch.x0) * k,
      vy: (launch.y1 - launch.y0) * k,
      mass,
      radius: Math.max(0.6, Math.cbrt(mass) * 0.6),
      hue: mass >= 1000 ? 280 : mass >= 50 ? 45 : 190,
      light: 0.9,
    });
    sim.bodiesChanged();
    sim.resetEnergyBaseline();
    chart.clear();
    selected = sim.bodies.count - 1;
  }
  launch = null;
  drag = "none";
}
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    cam.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
  },
  { passive: false },
);

function removeSelected(): void {
  if (selected < 0 || selected >= sim.bodies.count) return;
  sim.bodies.remove(selected);
  sim.bodiesChanged();
  sim.resetEnergyBaseline();
  chart.clear();
  sim.trails.clear();
  selected = -1;
}
$("delete-body").addEventListener("click", removeSelected);
$("deselect").addEventListener("click", () => (selected = -1));

window.addEventListener("keydown", (e) => {
  const target = e.target as HTMLElement;
  if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA")) return;
  switch (e.key) {
    case " ":
      e.preventDefault();
      togglePlay();
      break;
    case ".":
      playing = false;
      sim.step(1);
      syncControls();
      break;
    case "r":
    case "R":
      $("reset").click();
      break;
    case "t":
    case "T":
      view.trails = !view.trails;
      $<HTMLInputElement>("t-trails").checked = view.trails;
      break;
    case "q":
    case "Q":
      view.tree = !view.tree;
      $<HTMLInputElement>("t-tree").checked = view.tree;
      break;
    case "f":
    case "F":
      fitView();
      break;
    case "Delete":
    case "Backspace":
      removeSelected();
      break;
    case "?":
      helpDialog.showModal();
      break;
  }
});

// ---------------------------------------------------------------- inspector
function updateInspector(): void {
  const el = $("inspector");
  if (selected < 0 || selected >= sim.bodies.count) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const b = sim.bodies;
  const i = selected;
  const speed = Math.hypot(b.vx[i]!, b.vy[i]!);
  const zh = lang === "zh";
  const rows: [string, string][] = [
    ["#", String(i)],
    [zh ? "质量" : "mass", fmt(b.mass[i]!)],
    [zh ? "位置 x" : "x", fmt(b.x[i]!)],
    [zh ? "位置 y" : "y", fmt(b.y[i]!)],
    [zh ? "速率" : "speed", fmt(speed)],
    [zh ? "加速度" : "accel.", fmt(Math.hypot(b.ax[i]!, b.ay[i]!))],
  ];
  $("insp-stats").innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
}

function fmt(v: number): string {
  if (!Number.isFinite(v)) return "–";
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e5 || a < 1e-3)) return v.toExponential(2);
  return v.toFixed(a >= 100 ? 1 : 3);
}

// ---------------------------------------------------------------- main loop
let lastFrame = performance.now();
let fps = 60;
let hudTimer = 0;
let speedCarry = 0;

function frame(now: number): void {
  const dtMs = Math.min(100, now - lastFrame);
  lastFrame = now;
  if (dtMs > 0) fps = fps * 0.9 + (1000 / dtMs) * 0.1;

  if (playing) {
    speedCarry += SPEEDS[Number(speedIn.value)]!;
    const steps = Math.floor(speedCarry);
    speedCarry -= steps;
    if (steps > 0) sim.step(steps);
  }

  if (selected >= sim.bodies.count) selected = -1;
  if (view.follow) {
    if (selected >= 0) {
      cam.x += (sim.bodies.x[selected]! - cam.x) * 0.1;
      cam.y += (sim.bodies.y[selected]! - cam.y) * 0.1;
    } else {
      const [cx, cy] = sim.bodies.centerOfMass();
      cam.x += (cx - cam.x) * 0.05;
      cam.y += (cy - cam.y) * 0.05;
    }
  }

  // Rebuild the tree for the overlay if it is stale (direct solver does not build it).
  if (view.tree) sim.tree.build(sim.bodies);

  renderer.draw(
    sim.bodies,
    cam,
    sim.trails,
    sim.tree,
    {
      trails: view.trails,
      glow: view.glow,
      tree: view.tree,
      velocityVectors: view.vectors,
      trailLength: view.trailLength,
      selected,
      background: "#04060d",
      launch,
    },
    dpr,
  );

  hudTimer += dtMs;
  if (hudTimer > 200) {
    hudTimer = 0;
    const d = sim.diagnostics();
    $("s-bodies").textContent = d.bodies.toLocaleString();
    $("s-time").textContent = d.time.toFixed(2);
    $("s-fps").textContent = fps.toFixed(0);
    $("s-step").textContent = d.stepMs.toFixed(2);
    $("s-energy").textContent = fmt(d.energy);
    $("s-drift").textContent = `${(d.energyDrift * 100).toExponential(2)}%`;
    chart.push(d.kinetic, d.potential, d.energy);
    chart.draw();
    updateInspector();
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
const url = readUrl();
if (url.lang) lang = url.lang;
else if (navigator.language.toLowerCase().startsWith("zh")) lang = "zh";
sim.seed = url.seed ?? 1;
sim.loadPreset(url.preset ?? "collision", { count: url.count, seed: sim.seed });
if (window.innerWidth <= 900) $("panel").classList.add("collapsed");
fitView();
renderPresets();
setLang(lang);
syncControls();
requestAnimationFrame(frame);

// Expose a tiny hook for screenshot scripts and debugging.
(window as unknown as { orbitalis: unknown }).orbitalis = { sim, cam, view, fitView };
