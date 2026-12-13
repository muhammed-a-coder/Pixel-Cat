// Art iteration sheet: renders every pose at a big zoom so the sprites can be
// inspected as actual pixels.
import { writeFile } from 'node:fs/promises';
import { serve, Browser } from './cdp.mjs';

const root = new URL('..', import.meta.url).pathname;
const { port, close } = await serve(root);
const b = await Browser.launch();
try {
  await b.viewport(1520, 960);
  await b.goto(`http://127.0.0.1:${port}/scripts/sheet.html`);
  await b.waitFor('window.__sheetReady === true');
  const size = await b.eval('[document.getElementById("c").width, document.getElementById("c").height]');
  await b.viewport(size[0], size[1]);
  const errs = await b.eval('window.__sheetErrors');
  if (errs && errs.length) console.error('page errors:', errs);
  const out = process.argv[2] || '/downloads/_sheet.png';
  await b.screenshot(out);
  const report = await b.eval('window.__sheetReport');
  console.log(JSON.stringify(report, null, 2));
  console.log('wrote', out);
} finally {
  await b.close();
  await close();
}
