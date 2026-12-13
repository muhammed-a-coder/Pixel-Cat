// Renderer cost benchmark.
//
// Measures what the page actually costs the machine, in renderer main-thread CPU
// seconds per wall second, plus JS heap growth. TaskDuration from the DevTools
// Performance domain is the time the renderer spent on its own main thread:
// script, style, layout and raster dispatch. That is the number that shows up as
// CPU in Task Manager, and it is measured on the real page at a realistic
// 1920x1040 desktop-sized canvas, not on a toy viewport.
//
//   node scripts/bench.mjs [secondsPerState]
import { serve, Browser } from './cdp.mjs';

const root = new URL('..', import.meta.url).pathname;
const SECS = Number(process.argv[2] || 6);
const { port, close } = await serve(root);
const b = await Browser.launch();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const metrics = async () => {
  const m = await b.send('Performance.getMetrics');
  const out = {};
  for (const { name, value } of m.metrics) out[name] = value;
  return out;
};

const results = [];
try {
  await b.viewport(1920, Number(process.env.BENCH_H || 1040));
  await b.enable();
  await b.send('Performance.enable');
  await b.goto(`http://127.0.0.1:${port}/src/ui/index.html?scale=2`);
  await b.waitFor('window.__ready === true');
  // match the real window: a transparent page, no demo gradient
  await b.eval("document.body.style.background = 'transparent'; document.body.classList.remove('demo');");
  // pin a state so each sample measures one behaviour
  await b.eval(`window.__pin = (mode) => {
    const p = window.__pet;
    p.cfg.napIntervalMin = 1e9; p.cfg.napIntervalMax = 1e9; p.nextNapAt = 1e9;
    if (window.__pinTimer) clearInterval(window.__pinTimer);
    if (mode === 'idle') {
      p.cfg.idleMin = 1e9; p.cfg.idleMax = 1e9; p.state = 'idle'; p.stateT = 0; p.idleFor = 1e9;
    } else if (mode === 'walk') {
      p.cfg.idleMin = 1e9; p.cfg.idleMax = 1e9;
      window.__pinTimer = setInterval(() => { p.state = 'walk'; p.walkFor = 1e9; p.targetX = p.x > p.width / 2 ? 8 : p.width - 8; }, 200);
    } else if (mode === 'chase') {
      p.fish.state = 'held'; p.fish.lastActionT = p.t;
      window.__pinTimer = setInterval(() => { p.fish.x = p.x > p.width / 2 ? 8 : p.width - 8; p.fish.y = p.floorY - 30; p.fish.state = 'held'; p.fish.lastActionT = p.t; }, 200);
    }
  };`);

  for (const mode of ['idle', 'walk', 'chase']) {
    await b.eval(`window.__pin(${JSON.stringify(mode)})`);
    await sleep(600);
    const before = await metrics();
    const t0 = Date.now();
    await sleep(SECS * 1000);
    const after = await metrics();
    const wall = (Date.now() - t0) / 1000;
    const cpu = (after.TaskDuration - before.TaskDuration) / wall;
    const heapMb = (after.JSHeapUsedSize - before.JSHeapUsedSize) / 1048576 / wall;
    const nodes = after.Nodes;
    results.push({ mode, cpuPct: +(cpu * 100).toFixed(1), heapMbPerSec: +heapMb.toFixed(2), wall, nodes });
    console.log(`${mode.padEnd(6)} cpu=${(cpu * 100).toFixed(1)}%  heapGrowth=${heapMb.toFixed(2)} MB/s  heapNow=${(after.JSHeapUsedSize / 1048576).toFixed(1)} MB`);
  }
  // second idle sample after the others: catches a cache that keeps growing
  await b.eval('window.__pin("idle")');
  await sleep(500);
  const b1 = await metrics();
  await sleep(SECS * 1000);
  const b2 = await metrics();
  const late = (b2.TaskDuration - b1.TaskDuration) / SECS;
  console.log(`idle later cpu=${(late * 100).toFixed(1)}%  heapNow=${(b2.JSHeapUsedSize / 1048576).toFixed(1)} MB`);
  results.push({ mode: 'idle-later', cpuPct: +(late * 100).toFixed(1), heapMb: +(b2.JSHeapUsedSize / 1048576).toFixed(1) });
} finally {
  await b.close();
  await close();
}
console.log('RESULT ' + JSON.stringify(results));
