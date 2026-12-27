import './style.css';
import { DATASETS, getDataset } from './datasets';
import { MAX_POINTS, noScaling, parsePoints, pointName, standardizer, type Point } from './points';
import { NEUTRAL, type AnyModel, type PointStyle, type RunData, type View } from './ui/model';
import { boxOf, fmt, makeFrame, n1, percent, plane, plural, shapePath, type Frame } from './ui/plot';
import { forest } from './tabs/forest';
import { hierarchical } from './tabs/hierarchical';
import { kmeans } from './tabs/kmeans';
import { pca } from './tabs/pca';
import { varianceShare, type PcaResult } from './algos/pca';

const MODELS: AnyModel[] = [kmeans, hierarchical, pca, forest];

interface Simulation {
  data: RunData;
  params: Record<string, unknown>;
  result: unknown;
  steps: number;
  dataLabel: string;
  axes: [string, string];
  finished: boolean;
}

interface Session {
  model: AnyModel;
  params: Record<string, unknown>;
  sim: Simulation | null;
  step: number;
  history: { data: string; params: string; key: string }[];
  /** PCA only: angle of the user's own line, in degrees. */
  tryAngle: number | null;
}

interface Snapshot {
  points: Point[];
  name: string;
  edited: boolean;
}

// ---------- State ----------

const sessions: Session[] = MODELS.map((model) => ({
  model,
  params: { ...model.defaults },
  sim: null,
  step: 0,
  history: [],
  tryAngle: null,
}));
let current = sessions[0];
let points: Point[] = DATASETS[0].points;
let dataName = DATASETS[0].name;
let edited = false;
let scaling = false;
let undoStack: Snapshot[] = [];
let selected = -1;
let box = boxOf(points);
let playing = false;
let timer = 0;
let speed = 1;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

// ---------- Page skeleton ----------

const $ = <T extends Element = HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;

$('#app').innerHTML = `
  <header>
    <h1>Unsupervised Learning Lab</h1>
    <div role="tablist" aria-label="Models" id="tabs">${MODELS.map(
      (m) => `<button role="tab" type="button" id="tab-${m.id}" aria-controls="panel" data-tab="${m.id}">${m.title.replace(' clustering', '<span class="wide"> clustering</span>')}</button>`,
    ).join('')}</div>
    <button id="theme" type="button"></button>
  </header>
  <main id="panel" role="tabpanel">
    <div class="workspace">
      <section class="stage" aria-label="Simulation">
        <p id="intro" class="muted"></p>
        <div class="readout">
          <div class="key fade"><h2 id="key-label"></h2><p id="key-value"></p></div>
          <p id="caption"></p>
        </div>
        <div class="plane" id="chart-wrap">
          <svg id="chart" tabindex="0" role="application" aria-describedby="keys"></svg>
          <p id="empty" hidden>Click here to add a point, or choose a dataset.</p>
          <button id="delete" type="button" hidden></button>
          <p id="keys">N / P: select a point · arrows: move it · Delete: remove it</p>
        </div>
        <div class="under"><p id="stale" class="pill" role="status" hidden></p><div id="legend"></div></div>
        <div class="playback">
          <button id="run" type="button" class="primary">Run simulation</button>
          <button id="play" type="button">Pause</button>
          <button id="next" type="button">Next step</button>
          <button id="restart" type="button">Restart</button>
          <button id="end" type="button">Skip to end</button>
          <label class="speed">Speed <select id="speed">
            <option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option>
          </select></label>
          <label class="scrub"><span id="step-label">Step</span><input type="range" id="scrub" min="0" value="0" /></label>
        </div>
        <p id="problem" role="status"></p>
        <p id="note" class="muted"></p>
      </section>
      <div class="side">
        <section aria-labelledby="hyper-title">
          <h2 id="hyper-title">Hyperparameters</h2>
          <div id="fields"></div>
        </section>
        <section id="explore" aria-label="Try another line" hidden></section>
        <section aria-labelledby="data-title">
          <h2 id="data-title">Data points</h2>
          <p class="muted"><span id="count"></span>. Click the chart to add a point, drag one to move it.</p>
          <div class="presets" role="group" aria-label="Datasets">
            ${DATASETS.map((d) => `<button type="button" data-dataset="${d.id}">${d.name}</button>`).join('')}
          </div>
          <div class="presets">
            <button id="undo" type="button">Undo</button>
            <button id="clear" type="button">Clear</button>
          </div>
          <label class="layer"><input type="checkbox" id="scaling" />
            <span><b>Feature scaling</b><span class="detail">mean 0 and standard deviation 1 on each axis</span></span></label>
          <details>
            <summary>Type or paste points</summary>
            <form id="add">
              <label>x <input id="add-x" inputmode="decimal" autocomplete="off" required /></label>
              <label>y <input id="add-y" inputmode="decimal" autocomplete="off" required /></label>
              <button type="submit">Add</button>
            </form>
            <form id="paste">
              <label for="text" class="muted">One point per line, two numbers (space, tab or semicolon between them)</label>
              <textarea id="text" rows="5" spellcheck="false" placeholder="1 2&#10;1,5 ; 2,5"></textarea>
              <button type="submit">Replace points</button>
            </form>
          </details>
          <p id="data-status" role="status"></p>
        </section>
      </div>
    </div>
    <div class="output">
      <div id="side"></div>
      <section aria-labelledby="table-title">
        <div class="head"><h2 id="table-title">Output table</h2><button id="copy" type="button">Copy table</button></div>
        <div class="scroll fade" id="table" tabindex="0" role="region" aria-labelledby="table-title"></div>
      </section>
      <section class="history" aria-labelledby="history-title">
        <h2 id="history-title">Simulation history</h2>
        <div class="scroll" id="history" tabindex="0" role="region" aria-labelledby="history-title"></div>
      </section>
    </div>
  </main>
  <div id="tooltip" hidden></div>`;

const chart = $<SVGSVGElement>('#chart');
const panel = $('#panel');

// ---------- Derived state ----------

const samePoints = (a: Point[], b: Point[]) =>
  a === b || (a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y));

const pointsChanged = () => !!current.sim && !samePoints(points, current.sim.data.points);

function isStale(): boolean {
  const { sim, params } = current;
  if (!sim) return false;
  return pointsChanged() || sim.data.scaler.active !== scaling || Object.keys(params).some((k) => params[k] !== sim.params[k]);
}

function currentAxes(): [string, string] {
  return DATASETS.find((d) => d.name === dataName)?.axes ?? ['x', 'y'];
}

function frame(): Frame {
  const { clientWidth, clientHeight } = $('#chart-wrap');
  return makeFrame(box, clientWidth, clientHeight);
}

let view: View | null = null;

function computeView(f: Frame): void {
  const { sim, model, step, tryAngle } = current;
  view = sim
    ? model.view(sim.result, sim.data, sim.params, step, {
        frame: f,
        sideWidth: $('#side').clientWidth,
        tryAngle: tryAngle === null ? null : (tryAngle * Math.PI) / 180,
      })
    : null;
}

// ---------- Rendering ----------

function renderChart(animate = false): void {
  const f = frame();
  const usable = view && !pointsChanged() ? view : null;
  const style = (i: number): PointStyle => usable?.points[i] ?? { color: NEUTRAL, shape: 0, tip: pointName(i) };
  const names = points.length <= 26;
  const marks = points
    .map((p, i) => {
      const { x, y } = f.px(p);
      const s = style(i);
      return `<g class="point${i === selected ? ' selected' : ''}" data-i="${i}" data-tip="${s.tip} · (${fmt(p.x)}, ${fmt(p.y)})">
        <circle class="hit" cx="${n1(x)}" cy="${n1(y)}" r="13"/>
        ${s.ring ? `<circle class="ring" cx="${n1(x)}" cy="${n1(y)}" r="11"/>` : ''}
        ${i === selected ? `<circle class="halo" cx="${n1(x)}" cy="${n1(y)}" r="14"/>` : ''}
        <path class="mark" d="${shapePath(s.shape, x, y)}" style="fill:${s.color}"/>
        ${names ? `<text class="name" x="${n1(x + 8)}" y="${n1(y - 8)}">${pointName(i)}</text>` : ''}</g>`;
    })
    .join('');
  chart.setAttribute('width', String(f.w));
  chart.setAttribute('height', String(f.h));
  chart.setAttribute('viewBox', `0 0 ${f.w} ${f.h}`);
  chart.setAttribute('aria-label', `${current.model.title} chart, ${plural(points.length, 'point')}. Click to add a point.`);
  const { grid, labels } = plane(f, currentAxes());
  chart.innerHTML = `${grid}${usable?.below ?? ''}${labels}${marks}<g class="above">${usable?.above ?? ''}</g>`;
  if (animate && !calm.matches) {
    const duration = Math.min(600, (stepDuration() * 0.7) | 0);
    chart.querySelectorAll<SVGGElement>('[data-from]').forEach((g) => {
      const [dx, dy] = g.dataset.from!.split(',');
      if (Number(dx) === 0 && Number(dy) === 0) return;
      g.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration, easing: 'ease-in-out' });
    });
  }
  $('#legend').innerHTML = usable
    ? usable.legend
        .map((l) => `<span><svg width="16" height="16" aria-hidden="true"><path d="${shapePath(l.shape, 8, 8, 5)}" style="fill:${l.color}"/></svg>${l.label}</span>`)
        .join('') + (usable.legendHtml ?? '')
    : '';
  $('#empty').hidden = points.length > 0;
  $('#delete').hidden = selected < 0;
  $('#delete').textContent = selected >= 0 ? `Delete ${pointName(selected)} (${fmt(points[selected].x)}, ${fmt(points[selected].y)})` : '';
}

/** Everything that depends on whether the shown result still matches the inputs. */
function renderStatus(): void {
  const { sim, step, model, params } = current;
  const stale = isStale();
  const moved = pointsChanged();
  panel.classList.toggle('is-stale', stale);
  $('#stale').hidden = !stale;
  const staleText = `Outdated: the ${moved ? 'points' : 'settings'} have changed. Run again.`;
  if (stale && $('#stale').textContent !== staleText) $('#stale').textContent = staleText;
  const problem = model.check(points, params);
  $('#problem').textContent = problem ?? '';
  $<HTMLButtonElement>('#run').disabled = !!problem;
  const last = !!sim && step >= sim.steps - 1;
  const blocked = !sim || moved;
  $<HTMLButtonElement>('#play').disabled = blocked || last;
  $('#play').textContent = playing ? 'Pause' : 'Play';
  $<HTMLButtonElement>('#next').disabled = blocked || last;
  $<HTMLButtonElement>('#end').disabled = blocked || last;
  $<HTMLButtonElement>('#restart').disabled = blocked;
  const scrub = $<HTMLInputElement>('#scrub');
  scrub.disabled = blocked;
  scrub.max = String(sim ? sim.steps - 1 : 1);
  scrub.value = String(sim ? step : 0);
  $('#step-label').textContent = sim ? `Step ${step} of ${sim.steps - 1}` : 'Step –';
  const angle = document.querySelector<HTMLInputElement>('#angle');
  if (angle) angle.disabled = moved;
  $('#count').textContent = `${points.length} of ${MAX_POINTS} points`;
  $<HTMLButtonElement>('#undo').disabled = undoStack.length === 0;
  $<HTMLButtonElement>('#clear').disabled = points.length === 0;
  document.querySelectorAll<HTMLElement>('[data-dataset]').forEach((b) =>
    b.setAttribute('aria-pressed', String(!edited && getDataset(b.dataset.dataset!).name === dataName)),
  );
}

function tableData(): { head: string[]; rows: string[][] } {
  const source = current.sim?.data.points ?? points;
  const [ax, ay] = current.sim?.axes ?? currentAxes();
  return {
    head: ['Point', ax, ay, ...(view?.columns ?? [])],
    rows: source.map((p, i) => [pointName(i), String(p.x), String(p.y), ...(view?.rows[i] ?? [])]),
  };
}

const htmlTable = (head: string[], rows: string[][]) =>
  `<table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
   <tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;

function renderResult(): void {
  const { sim, model } = current;
  $('#key-label').textContent = view?.key.label ?? 'Result';
  $('#key-value').textContent = view?.key.value ?? '–';
  $('#caption').setAttribute('aria-live', playing ? 'off' : 'polite');
  $('#caption').textContent = view?.caption ?? 'Press “Run simulation” to see the model work step by step.';
  const cards = view?.side ?? [{ title: model.sideTitle, html: '<p class="placeholder">Drawn during the simulation.</p>' }];
  $('#side').innerHTML = cards.map((c) => `<section><h2>${c.title}</h2><div class="fade">${c.html}</div></section>`).join('');
  const { head, rows } = tableData();
  $('#table').innerHTML = rows.length ? htmlTable(head, rows) : '<p class="placeholder">No points yet.</p>';
  $<HTMLButtonElement>('#copy').disabled = rows.length === 0;
  renderExplore(!!sim && current.step === sim.steps - 1);
}

/** PCA only: a slider to try another line once the simulation is finished. */
function renderExplore(finished: boolean): void {
  const root = $('#explore');
  const { sim, model, tryAngle } = current;
  root.hidden = !(model.id === 'pca' && finished && sim);
  if (root.hidden || !sim) return;
  if (!root.firstChild) {
    root.innerHTML = `<h2><label for="angle">Try another line</label></h2>
      <input type="range" id="angle" min="-90" max="90" step="1" aria-describedby="angle-text"/><p id="angle-text" class="muted"></p>`;
    $<HTMLInputElement>('#angle').addEventListener('input', (e) => {
      current.tryAngle = Number((e.target as HTMLInputElement).value);
      render();
    });
  }
  const result = sim.result as PcaResult;
  const best = (result.angle * 180) / Math.PI;
  $<HTMLInputElement>('#angle').value = String(tryAngle ?? Math.round(best));
  $('#angle-text').textContent =
    tryAngle === null
      ? `PC1 is at ${fmt(best, 1)}°. Move the slider to compare it with your own line.`
      : `Your line at ${tryAngle}° keeps ${percent(varianceShare(result, (tryAngle * Math.PI) / 180))} of the variance. PC1 at ${fmt(best, 1)}° keeps ${percent(result.explained[0])}.`;
}

function renderHistory(): void {
  const rows = current.history.map((h, i) => [String(i + 1), h.data, h.params, h.key]).reverse();
  $('#history').innerHTML = rows.length
    ? htmlTable(['Run', 'Data', 'Hyperparameters', 'Key figure'], rows)
    : '<p class="placeholder">Finished simulations are listed here, so you can compare settings.</p>';
}

function render(animate = false): void {
  computeView(frame());
  renderChart(animate);
  renderStatus();
  renderResult();
}

function limits(field: AnyModel['fields'][number], fallback: unknown): string {
  if (field.kind === 'range') return `${field.min} to ${field.max}${field.unit ?? ''}, default ${fallback}${field.unit ?? ''}`;
  if (field.kind === 'select') return `default ${field.options.find((o) => o.value === fallback)?.label}`;
  return `0 to 9999, default ${fallback}`;
}

/** Few choices become a row of buttons, longer ranges a slider. */
function choices(f: AnyModel['fields'][number]): { value: string; label: string }[] | null {
  if (f.kind === 'select') return f.options;
  if (f.kind === 'range' && f.max - f.min < 4) {
    return Array.from({ length: f.max - f.min + 1 }, (_, i) => ({ value: String(f.min + i), label: `${f.min + i}${f.unit ?? ''}` }));
  }
  return null;
}

function renderFields(): void {
  const { model, params } = current;
  $('#fields').innerHTML = model.fields
    .map((f) => {
      const value = params[f.key];
      const id = `f-${f.key}`;
      const options = choices(f);
      const help = `<p id="${id}-help" class="muted">${f.help} <span class="limits">(${limits(f, model.defaults[f.key])})</span></p>`;
      if (options) {
        return `<div class="field" role="group" aria-labelledby="${id}" aria-describedby="${id}-help"><span class="name" id="${id}">${f.label}</span>
          <div class="switch">${options.map((o) => `<button type="button" data-key="${f.key}" data-value="${o.value}" aria-pressed="${o.value === String(value)}">${o.label}</button>`).join('')}</div>${help}</div>`;
      }
      return f.kind === 'range'
        ? `<div class="field"><label class="name" for="${id}">${f.label}</label><output for="${id}">${value}${f.unit ?? ''}</output>
          <input type="range" id="${id}" data-key="${f.key}" min="${f.min}" max="${f.max}" value="${value}" aria-describedby="${id}-help"/>${help}</div>`
        : `<div class="field"><label class="name" for="${id}">${f.label}</label><div class="switch">
          <input type="number" id="${id}" data-key="${f.key}" min="0" max="9999" step="1" value="${value}" aria-describedby="${id}-help"/>
          <button type="button" data-new-seed="${f.key}">New seed</button></div>${help}</div>`;
    })
    .join('');
}

function renderTab(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
    const active = b.dataset.tab === current.model.id;
    b.setAttribute('aria-selected', String(active));
    b.tabIndex = active ? 0 : -1;
  });
  panel.setAttribute('aria-labelledby', `tab-${current.model.id}`);
  $('#intro').textContent = current.model.intro;
  $('#note').textContent = current.model.note ?? '';
  renderFields();
  renderHistory();
  render();
}

// ---------- Player ----------

function stepDuration(): number {
  const { sim, model } = current;
  return sim ? model.stepMs(sim.result) / speed : 0;
}

function pause(): void {
  playing = false;
  clearTimeout(timer);
}

function schedule(): void {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    goTo(current.step + 1, true);
    if (playing) schedule();
  }, stepDuration());
}

function play(): void {
  playing = true;
  schedule();
}

function describeParams(sim: Simulation): string {
  const parts = current.model.fields.map((f) => {
    const value = sim.params[f.key];
    const text = f.kind === 'select' ? f.options.find((o) => o.value === value)?.label : `${value}${f.kind === 'range' ? (f.unit ?? '') : ''}`;
    return `${f.label}: ${text}`;
  });
  return [...parts, `Feature scaling: ${sim.data.scaler.active ? 'on' : 'off'}`].join(' · ');
}

function goTo(step: number, animate = false): void {
  const { sim, model } = current;
  if (!sim) return;
  current.step = Math.max(0, Math.min(sim.steps - 1, step));
  if (current.step === sim.steps - 1) {
    pause();
    if (!sim.finished) {
      sim.finished = true;
      current.history.push({ data: sim.dataLabel, params: describeParams(sim), key: model.summary(sim.result, sim.data, sim.params) });
      renderHistory();
    }
  }
  render(animate);
}

function run(): void {
  const { model, params } = current;
  if (model.check(points, params)) return;
  const scaler = scaling ? standardizer(points) : noScaling;
  const data: RunData = { points, model: points.map(scaler.toModel), scaler };
  const result = model.run(data, params);
  current.sim = {
    data, result,
    params: { ...params },
    steps: model.stepCount(result),
    dataLabel: `${dataLabel()} (${plural(points.length, 'point')})`,
    axes: currentAxes(),
    finished: false,
  };
  current.step = 0;
  current.tryAngle = null;
  selected = -1;
  if (calm.matches) pause();
  else play();
  goTo(0);
  // On a phone the button is under the chart: bring the explanation back into view.
  if ($('.readout').getBoundingClientRect().top < 0) {
    $('.readout').scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
  }
}

// ---------- Editing the points ----------

function dataLabel(): string {
  if (!edited) return dataName;
  return dataName ? `${dataName}, edited` : 'Custom points';
}

function remember(): void {
  undoStack.push({ points, name: dataName, edited });
  if (undoStack.length > 200) undoStack.shift();
}

function setPoints(next: Point[], options: { name?: string; keepView?: boolean } = {}): void {
  points = next;
  if (options.name !== undefined) dataName = options.name;
  edited = options.name === undefined || options.name === '';
  if (points.length === 0) dataName = '';
  if (!options.keepView) box = boxOf(points);
  if (selected >= points.length) selected = -1;
  afterEdit();
}

function afterEdit(): void {
  if (pointsChanged()) pause();
  if (current.sim) {
    renderChart();
    renderStatus();
  } else render();
}

const status = (text: string) => ($('#data-status').textContent = text);

/** Rounds to about a thousandth of the visible range, to keep readable coordinates. */
function snap(p: Point, f: Frame): Point {
  const round = (v: number, range: number, lo: number, hi: number) => {
    const digits = Math.max(0, 2 - Math.floor(Math.log10(range)));
    return Number(Math.min(hi, Math.max(lo, v)).toFixed(Math.min(12, digits)));
  };
  return { x: round(p.x, f.x1 - f.x0, f.x0, f.x1), y: round(p.y, f.y1 - f.y0, f.y0, f.y1) };
}

function addPoint(p: Point, keepView: boolean): void {
  if (points.length >= MAX_POINTS) {
    status(`The limit is ${MAX_POINTS} points. Delete one before adding another.`);
    return;
  }
  remember();
  status('');
  setPoints([...points, p], { keepView });
}

function deleteSelected(): void {
  if (selected < 0) return;
  remember();
  const name = pointName(selected);
  const index = selected;
  selected = -1;
  setPoints(points.filter((_, i) => i !== index), { keepView: true });
  status(`Point ${name} deleted.`);
}

function undo(): void {
  const last = undoStack.pop();
  if (!last) return;
  selected = -1;
  points = last.points;
  dataName = last.name;
  edited = last.edited;
  const f = frame();
  if (points.length === 0 || points.some((p) => p.x < f.x0 || p.x > f.x1 || p.y < f.y0 || p.y > f.y1)) box = boxOf(points);
  status('');
  afterEdit();
}

function local(e: PointerEvent): Point {
  const r = chart.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function nearest(at: Point, f: Frame, reach: number): number {
  let best = -1;
  let distance = reach;
  points.forEach((p, i) => {
    const q = f.px(p);
    const d = Math.hypot(q.x - at.x, q.y - at.y);
    if (d <= distance) {
      distance = d;
      best = i;
    }
  });
  return best;
}

let drag: { index: number; start: Point; moved: boolean; frame: Frame } | null = null;

chart.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const f = frame();
  const at = local(e);
  drag = { index: nearest(at, f, 13), start: at, moved: false, frame: f };
  if (drag.index >= 0) chart.setPointerCapture(e.pointerId);
});
chart.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const at = local(e);
  if (!drag.moved && Math.hypot(at.x - drag.start.x, at.y - drag.start.y) < 5) return;
  if (!drag.moved && drag.index >= 0) {
    remember();
    selected = drag.index;
  }
  drag.moved = true;
  if (drag.index < 0) return;
  const p = snap(drag.frame.data(at.x, at.y), drag.frame);
  const { index } = drag;
  setPoints(points.map((q, i) => (i === index ? p : q)), { keepView: true });
});
chart.addEventListener('pointerup', (e) => {
  const d = drag;
  drag = null;
  if (!d || d.moved) return;
  const { left, right, top, bottom } = d.frame;
  const at = local(e);
  if (d.index >= 0) {
    selected = selected === d.index ? -1 : d.index;
    renderChart();
  } else if (at.x >= left && at.x <= right && at.y >= top && at.y <= bottom) {
    if (selected >= 0) {
      selected = -1;
      renderChart();
    } else addPoint(snap(d.frame.data(at.x, at.y), d.frame), points.length > 0);
  }
});
chart.addEventListener('pointercancel', () => (drag = null));
// A finger on a point drags it; anywhere else it scrolls the page.
chart.addEventListener(
  'touchstart',
  (e) => {
    if ((e.target as Element).closest('[data-i]')) e.preventDefault();
  },
  { passive: false },
);

chart.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || points.length === 0) return;
  const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  const key = e.key.toLowerCase();
  if (key === 'n' || key === 'p') {
    selected = selected < 0 ? (key === 'n' ? 0 : points.length - 1) : (selected + (key === 'n' ? 1 : -1) + points.length) % points.length;
    renderChart();
    status(`Point ${pointName(selected)} selected: ${fmt(points[selected].x)}, ${fmt(points[selected].y)}.`);
  } else if (key === 'escape') {
    selected = -1;
    renderChart();
  } else if (key === 'delete' || key === 'backspace') {
    deleteSelected();
  } else if (moves[e.key] && selected >= 0) {
    const f = frame();
    const [dx, dy] = moves[e.key];
    const size = e.shiftKey ? 0.05 : 0.01;
    const p = points[selected];
    const q = snap({ x: p.x + dx * size * (f.x1 - f.x0), y: p.y + dy * size * (f.y1 - f.y0) }, f);
    remember();
    setPoints(points.map((o, i) => (i === selected ? q : o)), { keepView: true });
  } else return;
  e.preventDefault();
});

// ---------- Controls ----------

$('#delete').addEventListener('click', () => {
  deleteSelected();
  chart.focus({ preventScroll: true });
});
$('#undo').addEventListener('click', undo);
$('#clear').addEventListener('click', () => {
  remember();
  selected = -1;
  status('');
  setPoints([], { name: '' });
});
panel.addEventListener('click', (e) => {
  const id = (e.target as HTMLElement).dataset.dataset;
  if (!id) return;
  const d = getDataset(id);
  remember();
  selected = -1;
  status('');
  if (d.id === 'quiz') {
    // The course exercise: k = 2, starting from A and B.
    const session = sessions.find((s) => s.model.id === 'kmeans')!;
    Object.assign(session.params, { k: 2, init: 'first-k', starts: 1 });
    if (session === current) renderFields();
    status('For k-means, the quiz sets k = 2 and starts from points A and B.');
  }
  setPoints(d.points, { name: d.name });
});
$<HTMLInputElement>('#scaling').addEventListener('change', (e) => {
  scaling = (e.target as HTMLInputElement).checked;
  renderStatus();
});
$('#paste').addEventListener('submit', (e) => {
  e.preventDefault();
  const { points: parsed, ignored, overLimit } = parsePoints($<HTMLTextAreaElement>('#text').value);
  const notes = [
    ignored ? `${plural(ignored, 'line')} ignored (not two numbers).` : '',
    overLimit ? `${plural(overLimit, 'line')} left out: the limit is ${MAX_POINTS} points.` : '',
  ];
  if (parsed.length) {
    remember();
    selected = -1;
    setPoints(parsed, { name: '' });
    notes.unshift(`${plural(parsed.length, 'point')} loaded.`);
  } else notes.unshift('No valid point found, nothing was changed.');
  status(notes.filter(Boolean).join(' '));
});
$('#add').addEventListener('submit', (e) => {
  e.preventDefault();
  const x = $<HTMLInputElement>('#add-x');
  const y = $<HTMLInputElement>('#add-y');
  const [p] = parsePoints(`${x.value.trim()};${y.value.trim()}`).points;
  if (!p) {
    status('Enter one number for x and one for y.');
    return;
  }
  addPoint(p, false);
  x.value = y.value = '';
  x.focus();
});

function setParam(key: string, value: unknown): void {
  current.params[key] = value;
  renderStatus();
}
$('#fields').addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement;
  const field = current.model.fields.find((f) => f.key === input.dataset.key);
  if (!field) return;
  if (field.kind === 'range') {
    setParam(field.key, Number(input.value));
    $(`output[for="${input.id}"]`).textContent = `${input.value}${field.unit ?? ''}`;
  } else setParam(field.key, Math.max(0, Math.min(9999, Math.trunc(Number(input.value) || 0))));
});
$('#fields').addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  if (input.type === 'number') input.value = String(current.params[input.dataset.key!]);
});
$('#fields').addEventListener('click', (e) => {
  const button = e.target as HTMLElement;
  const field = button.dataset.value !== undefined && current.model.fields.find((f) => f.key === button.dataset.key);
  if (field) {
    button.parentElement!.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    setParam(field.key, field.kind === 'range' ? Number(button.dataset.value) : button.dataset.value);
    return;
  }
  const key = button.dataset.newSeed;
  if (!key) return;
  const seed = Math.floor(Math.random() * 10000);
  $<HTMLInputElement>(`#f-${key}`).value = String(seed);
  setParam(key, seed);
});

$('#run').addEventListener('click', run);
$('#play').addEventListener('click', () => {
  if (playing) pause();
  else play();
  renderStatus();
});
$('#next').addEventListener('click', () => {
  pause();
  goTo(current.step + 1, true);
});
$('#restart').addEventListener('click', () => {
  if (calm.matches) pause();
  else play();
  goTo(0);
});
$('#end').addEventListener('click', () => {
  pause();
  goTo(Infinity);
});
$<HTMLInputElement>('#scrub').addEventListener('input', (e) => {
  pause();
  goTo(Number((e.target as HTMLInputElement).value));
});
$<HTMLSelectElement>('#speed').addEventListener('change', (e) => {
  speed = Number((e.target as HTMLSelectElement).value);
  if (playing) schedule();
});

function openTab(id: string): void {
  pause();
  current = sessions.find((s) => s.model.id === id)!;
  renderTab();
}
$('#tabs').addEventListener('click', (e) => {
  const id = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')?.dataset.tab;
  if (id) openTab(id);
});
$('#tabs').addEventListener('keydown', (e) => {
  const i = sessions.indexOf(current);
  const last = sessions.length - 1;
  const targets: Record<string, number> = { ArrowRight: i === last ? 0 : i + 1, ArrowLeft: i === 0 ? last : i - 1, Home: 0, End: last };
  const next = targets[e.key];
  if (next === undefined) return;
  e.preventDefault();
  openTab(sessions[next].model.id);
  $(`#tab-${current.model.id}`).focus();
});

$('#copy').addEventListener('click', async () => {
  const { head, rows } = tableData();
  const text = [head, ...rows].map((r) => r.join('\t')).join('\n');
  let copied = true;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    copied = document.execCommand('copy');
    area.remove();
  }
  const button = $('#copy');
  button.textContent = copied ? 'Copied' : 'Copy failed';
  setTimeout(() => (button.textContent = 'Copy table'), 1500);
});

// ---------- Tooltip ----------

const tooltip = $('#tooltip');
document.addEventListener('pointermove', (e) => {
  const target = (e.target as Element).closest?.<SVGElement>('[data-tip]');
  tooltip.hidden = !target || e.pointerType === 'touch';
  if (tooltip.hidden || !target) return;
  tooltip.textContent = target.dataset.tip!;
  const x = Math.min(e.clientX + 14, window.innerWidth - tooltip.offsetWidth - 8);
  tooltip.style.transform = `translate(${x}px, ${e.clientY + 18}px)`;
});

// ---------- Theme ----------

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const storage = {
  get: () => { try { return localStorage.getItem('theme'); } catch { return null; } },
  set: (v: string) => { try { localStorage.setItem('theme', v); } catch { /* private mode */ } },
};
function applyTheme(): void {
  const theme = storage.get() ?? (systemDark.matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  $('#theme').textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
}
$('#theme').addEventListener('click', () => {
  storage.set(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  applyTheme();
});
systemDark.addEventListener('change', applyTheme);

applyTheme();
renderTab();
// Redraw when the space for the charts changes.
let lastSize = '';
const resize = new ResizeObserver(() => {
  const { clientWidth, clientHeight } = $('#chart-wrap');
  const size = [clientWidth, clientHeight, $('#side').clientWidth].join();
  if (size === lastSize) return;
  lastSize = size;
  render();
});
resize.observe($('#chart-wrap'));
resize.observe($('#side'));
