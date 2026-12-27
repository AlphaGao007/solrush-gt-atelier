import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {strict as assert} from 'node:assert';
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:393,height:852},deviceScaleFactor:2,offline:true});
 const errs=[];page.on('pageerror',e=>errs.push(e));page.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
 const snap=async name=>{await page.waitForTimeout(400);await page.screenshot({path:'output/playwright/'+name+'.jpg',quality:92})};
 await page.goto(pathToFileURL(resolve('index.html')).href);
 await page.waitForSelector('body[data-state="home"]');
 await snap('phone');
 await page.tap('#home [data-act="start"]');await snap('phone-race');
 await page.setViewportSize({width:852,height:393});await snap('touch-race');
 await page.waitForTimeout(3200);
 const btn=async key=>{const {x,y,width,height}=await page.locator('[data-key="'+key+'"]').boundingBox();return {x:x+width*.5,y:y+.5*height}};
 const client=await page.context().newCDPSession(page);
 const gas=await btn('KeyW'),boost=await btn('ShiftLeft');
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[gas,boost]});
 await page.waitForTimeout(1300);await snap('touch-boost');
 const v=+(await page.textContent('#speed'));assert.ok(v>80);
 await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await page.tap('[data-act="pause"]');await snap('touch-pause');
 await page.tap('#paused [data-act="home"]');await snap('touch');
 assert.equal(await page.locator('body').getAttribute('data-state'),'home');
 assert.deepEqual(errs,[]);console.log('Touch controls, rotation and pause passed at '+v+' km/h');
}finally{await browser.close()}
