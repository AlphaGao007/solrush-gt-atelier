// node qa/pages-live.mjs https://OWNER.github.io/PROJECT/
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const target = new URL(process.argv[2]);
assert(target.protocol === 'https:' && target.hostname.endsWith('.github.io') &&
  !target.username && !target.password && !target.port, 'Pass an HTTPS GitHub Pages URL');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const local = await readFile(new URL('../index.html', import.meta.url));
const report = {
  passed: false, url: target.origin + target.pathname, date: new Date().toISOString(),
  localSha256: sha(local), states: [], errors: []
};
let browser, timer;
try {
  browser = await chromium.launch({channel:'chrome'});
  const page = await browser.newPage({viewport:{width:1600,height:900}, serviceWorkers:'block'});
  page.setDefaultTimeout(4500);
  page.on('pageerror', error => report.errors.push(error.message.slice(0,500)));
  page.on('console', msg => {
    if (msg.location().url?.endsWith('/favicon.ico') && /Failed to load resource/i.test(msg.text())) return;
    if (msg.type() === 'error' || /webgl.*(invalid|error|lost|failed)|context lost/i.test(msg.text()))
      report.errors.push(msg.text().slice(0,500));
  });
  const res = await page.goto(target.href, {waitUntil:'domcontentloaded',timeout:90000});
  report.status = res?.status();
  assert.equal(report.status, 200, 'GitHub Pages HTTP status');
  assert.equal(new URL(res.url()).origin, target.origin);
  // Chrome can evict a large document from its DevTools network buffer.
  // Hash the public file inside the browser, reusing the HTTP cache if available.
  const snapshot = await page.evaluate(async () => {
    const response = await fetch(location.href, {cache:'force-cache', credentials:'omit'});
    if (!response.ok) throw new Error('File check HTTP ' + response.status);
    const data = await response.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    return {bytes:data.byteLength, sha256:Array.from(digest, b=>b.toString(16).padStart(2,'0')).join('')};
  });
  report.bytes = snapshot.bytes;
  report.liveSha256 = snapshot.sha256;
  assert.equal(report.liveSha256, report.localSha256, 'Published HTML differs from local index.html');

  const start = Date.now();
  async function verify() {
    const key = k => page.keyboard.press(k);
    const state = async (name, extra='') => {
      await page.waitForSelector('body[data-state="'+name+'"]'+extra);
      report.states.push(name);
    };
    const remaining = async () => parseFloat(await page.locator('#left').textContent());
    const graphics = () => page.evaluate(() => {
      const gl = document.getElementById('world').getContext('webgl2');
      if (!gl || gl.isContextLost() || !gl.drawingBufferWidth || !gl.drawingBufferHeight)
        throw new Error('WebGL2 drawing buffer unavailable');
      if (gl.getError() !== gl.NO_ERROR) throw new Error('WebGL2 rendering error');
      return [gl.drawingBufferWidth,gl.drawingBufferHeight];
    });

    await state('home');
    await page.locator('.atelier').waitFor({state:'visible'});
    report.homeBuffer = await graphics();
    await key('i');
    await state('photo');
    report.inspect = await page.locator('#frame').textContent();
    assert.equal(report.inspect, '查看中控');
    await key('Escape');
    await state('home');
    await key('t');
    await state('drive','[data-seat=yes][data-tour=yes]');
    await page.waitForFunction(() => parseFloat(document.getElementById('left').textContent)>0);
    const km = await remaining();
    await page.waitForFunction(d => parseFloat(document.getElementById('left').textContent)<d-0.015,km);
    report.tourRemainingKm = [km,await remaining()];
    await key('Escape');
    await state('paused');
    await page.locator('#paused [data-act="home"]').click();
    await state('home');
    await key('Enter');
    await state('drive','[data-tour=no]');
    await page.keyboard.down('w');
    await page.waitForFunction(() => Number(document.getElementById('speed').textContent)>30,null,{timeout:8000});
    report.speedKmh = Number(await page.locator('#speed').textContent());
    report.driveBuffer = await graphics();
    const jpeg = await page.screenshot({type:'jpeg',quality:95});
    await page.keyboard.up('w');
    assert(jpeg.length>30000, 'Unexpectedly small game screenshot');
    await writeFile(fileURLToPath(new URL('./pages-live.jpg',import.meta.url)),jpeg);
    report.screenshot = {file:'pages-live.jpg',bytes:jpeg.length};
    assert.deepEqual(report.errors,[]);
  }
  await Promise.race([verify(),new Promise((_,reject) => {
    timer = setTimeout(() => reject(new Error('Gameplay test exceeded 24 seconds')),24000);
  })]);
  report.testMs = Date.now()-start;
  report.passed = true;
} catch(error) {
  process.exitCode = 1;
  report.failure = error.message.slice(0,650);
} finally {
  clearTimeout(timer);
  await browser?.close();
  const json = JSON.stringify(report,null,2);
  await writeFile(new URL('./pages-live.json',import.meta.url),json+'\n');
  console.log(json);
}
