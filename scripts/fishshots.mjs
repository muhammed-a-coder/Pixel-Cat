// Fish judging sheet: the sprite alone at 2x and 6x on light and dark, plus the
// cat mid-catch holding it at both zooms.
import { serve, Browser } from './cdp.mjs';
const root = new URL('..', import.meta.url).pathname;
const OUT = process.env.SHOT_DIR || '/downloads';
const { port, close } = await serve(root);
const b = await Browser.launch();
const shots = [
  { file: 'fish-1-2x-light.png', q: 'mode=fish&scale=2&bg=light' },
  { file: 'fish-2-2x-dark.png', q: 'mode=fish&scale=2&bg=dark' },
  { file: 'fish-3-6x-light.png', q: 'mode=fish&scale=6&bg=light' },
  { file: 'fish-4-6x-dark.png', q: 'mode=fish&scale=6&bg=dark' },
  { file: 'fish-5-catch-2x-dark.png', q: 'mode=catch&scale=2&bg=dark' },
  { file: 'fish-6-catch-6x-dark.png', q: 'mode=catch&scale=6&bg=dark' },
  { file: 'fish-7-catch-6x-light.png', q: 'mode=catch&scale=6&bg=light' },
];
try {
  for (const s of shots) {
    await b.viewport(900, 500);
    await b.goto(`http://127.0.0.1:${port}/scripts/fish.html?${s.q}`);
    await b.waitFor('window.__ready === true');
    const size = await b.eval('window.__size');
    await b.viewport(size[0], size[1]);
    await b.screenshot(`${OUT}/${s.file}`);
    console.log(s.file, size.join('x'));
  }
} finally { await b.close(); await close(); }
