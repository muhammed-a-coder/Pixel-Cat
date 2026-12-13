import { serve, Browser } from './cdp.mjs';
const root = new URL('..', import.meta.url).pathname;
const { port, close } = await serve(root);
const b = await Browser.launch();
const shots = (process.argv[2] || 'stand,walk25,sleepA,wakeA').split(',');
const scale = process.argv[3] || '12';
try {
  for (const pose of shots) {
    await b.viewport(600, 460);
    await b.goto(`http://127.0.0.1:${port}/scripts/zoom.html?pose=${pose}&scale=${scale}`);
    await b.waitFor('window.__ready === true');
    const size = await b.eval('window.__size');
    await b.viewport(size[0], size[1]);
    await b.screenshot(`/downloads/_zoom-${pose}.png`);
    console.log('shot', pose, size);
  }
} finally { await b.close(); await close(); }
