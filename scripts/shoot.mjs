// Capture the app's own frames for each state, headless, from the real renderer
// page. Not mockups and not drawings: each image is index.html + app.mjs painting
// the same canvas the desktop window shows, with the pet frozen in one state.
import { mkdir } from 'node:fs/promises';
import { serve, Browser } from './cdp.mjs';

const OUT = process.env.SHOT_DIR || '/downloads';
const root = new URL('..', import.meta.url).pathname;
const scale = Number(process.env.SHOT_SCALE || 10);

const SHOTS = [
  { stage: 'walking', file: 'pixel-cat-1-walking.png', w: 1040, h: 330 },
  { stage: 'chasing', file: 'pixel-cat-2-chasing-fish.png', w: 1040, h: 330 },
  { stage: 'catching', file: 'pixel-cat-3-catching.png', w: 1040, h: 330 },
  { stage: 'asleep', file: 'pixel-cat-4-asleep.png', w: 1040, h: 330 },
  { stage: 'napping', file: 'pixel-cat-5-mid-nap.png', w: 1040, h: 330 },
  { stage: 'annoyed', file: 'pixel-cat-6-annoyed-awake.png', w: 1040, h: 330 },
  { stage: 'looks', file: 'pixel-cat-7-looks.png', w: 1520, h: 320 },
];

await mkdir(OUT, { recursive: true });
const { port, close } = await serve(root);
const browser = await Browser.launch();
const results = [];
try {
  for (const shot of SHOTS) {
    await browser.viewport(shot.w, shot.h);
    await browser.goto(`http://127.0.0.1:${port}/src/ui/index.html?stage=${shot.stage}&scale=${scale}&backdrop=1`);
    await browser.waitFor('window.__ready === true');
    const errs = await browser.eval('window.__pageErrors || []');
    if (errs.length) throw new Error(`${shot.stage}: ${errs.join('; ')}`);
    const stats = await browser.eval(`(() => {
      const c = document.getElementById('stage');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let painted = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
      for (let i = 0; i < d.length; i += 4) {
        const px = (i / 4) % c.width, py = Math.floor((i / 4) / c.width);
        if (d[i] > 60 && d[i + 1] > 40 && d[i] + d[i + 1] > d[i + 2] + 30) {
          painted++;
          if (px < minX) minX = px; if (px > maxX) maxX = px;
          if (py < minY) minY = py; if (py > maxY) maxY = py;
        }
      }
      return { painted, box: [minX, minY, maxX, maxY], size: [c.width, c.height] };
    })()`);
    await browser.screenshot(`${OUT}/${shot.file}`);
    results.push({ stage: shot.stage, file: shot.file, ...stats });
    console.log(`${shot.file}  painted=${stats.painted}px  box=${JSON.stringify(stats.box)}`);
  }
} finally {
  await browser.close();
  await close();
}
console.log(JSON.stringify(results, null, 2));
