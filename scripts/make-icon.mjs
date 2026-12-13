// Builds assets/tray.png from the real sprite frame.
import { serve, Browser } from './cdp.mjs';
const root = new URL('..', import.meta.url).pathname;
const { port, close } = await serve(root);
const b = await Browser.launch();
try {
  await b.viewport(32, 32);
  await b.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await b.goto(`http://127.0.0.1:${port}/scripts/icon.html`);
  await b.waitFor('window.__ready === true');
  await b.screenshot(`${root}assets/tray.png`);
  console.log('wrote assets/tray.png');
} finally { await b.close(); await close(); }
