import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {writeFile,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:'chrome'});
const issues=[];
const page=await browser.newPage({viewport:{width:1920,height:1080},offline:true,acceptDownloads:true});
const key=k=>page.keyboard.press(k),click=s=>page.locator(s).click({timeout:4500});
const mode=s=>page.waitForSelector('body[data-state="'+s+'"]',{timeout:15000});
const shot=async (s)=>{await page.waitForTimeout(220);await page.screenshot({path:'output/playwright/inspect-'+s+'.jpg',quality:97})};
page.on('pageerror',e=>issues.push(e.message));
page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,500))});
page.on('request',r=>{if(r.url().startsWith('http'))issues.push(r.url())});
try{
 await page.goto(pathToFileURL(resolve('index.html')).href);await mode('home');
 await click('.atelier');await mode('photo');
 assert.equal(await page.locator('#frame').textContent(),'查看中控');
 await shot('wheel');await key('i');await shot('console');await click('#frame');await shot('vent');
 await key('i');assert.equal(await page.locator('#zoom').inputValue(),'36');
 await key('c');assert.equal(await page.locator('#photocam').textContent(),'进入驾驶舱');
 await key('Escape');await mode('home');
 await key('t');await mode('drive');await key('n');await page.waitForTimeout(2420);
 await key('i');await mode('photo');await shot('bridge');
 const download=page.waitForEvent('download',{timeout:15000});await key('Enter');
 await (await download).saveAs('output/ATELIER-DIAL.png');
 const bytes=await readFile('output/ATELIER-DIAL.png');
 assert.deepStrictEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[3840,2160]);
 await key('Escape');await mode('drive');
 await key('Escape');await mode('paused');
 await click('#paused [data-act="home"]');await mode('home');
 await key('Enter');await mode('drive');await page.keyboard.down('w');
 const speed=async()=>Number(await page.locator('#speed').textContent());
 await page.waitForFunction(()=>+document.getElementById('speed').textContent>30);
 for(const [enter,leave] of [['i','Escape'],['Escape','Enter']]){
  await key(enter);await mode(enter==='i'?'photo':'paused');
  const before=await speed();await page.waitForTimeout(240);
  assert.equal(await speed(),before);
  await key(leave);await mode('drive');await page.waitForTimeout(650);
  assert.ok((await speed())>before+7,'held throttle after '+enter);
 }
 await page.keyboard.up('w');await key('Escape');await mode('paused');
 await click('#paused [data-act="home"]');await mode('home');
 console.log('Held throttle survived pause / inspection');
 for(const [width,height] of [[393,852],[852,393],[1280,720]]){
  await page.setViewportSize({width,height});
  await key('i');await mode('photo');await shot('width-'+width);
  assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.phhead button')].every(b=>{
   let r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1
  })));
  await key('Escape');await mode('home');
 }
 assert.deepEqual(issues,[]);
 console.log('Cabin presets, keyboard, playback, mobile viewports, offline and 4K export passed.');
}finally{
 await browser.close();
 await writeFile('qa/inspect.json',JSON.stringify({issues},null,2));
}
