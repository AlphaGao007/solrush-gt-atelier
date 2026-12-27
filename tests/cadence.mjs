import {chromium} from 'playwright';
import {writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const app=resolve(process.env.GAME||'index.html'),fileHash=createHash('sha256').update(await readFile(app)).digest('hex');
const W=+(process.env.W||1920),H=+(process.env.H||1080),label=process.env.LABEL||'final';
const browser=await chromium.launch({channel:'chrome'});
const page=await browser.newPage({viewport:{width:W,height:H},deviceScaleFactor:1,offline:true});
const issues=[];page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,2000))});
page.on('pageerror',e=>issues.push(e.message));page.on('request',req=>{if(req.url().startsWith('http'))issues.push(req.url())});
const report={label,fileHash,date:new Date().toISOString(),browser:browser.version(),W,H,issues};
function stats(samples){
 let run=0,maxRun=0;
 const a=samples.map(([time,dt])=>{run=dt>21?run+1:0;maxRun=Math.max(run,maxRun);return dt}).sort((a,b)=>a-b);
 const ms=a.reduce((n,x)=>n+x,0),q=p=>a[Math.min(a.length-1,Math.floor(a.length*p))];
 return {n:a.length,ms:+ms.toFixed(1),fps:+(1000*a.length/ms).toFixed(3),p50:q(.5),p95:q(.95),p99:q(.99),max:a.at(-1),
 over21:a.filter(x=>x>21).length,over40:a.filter(x=>x>40).length,maxRun};
}
try{
 await page.goto(pathToFileURL(app).href);
 await page.waitForSelector('body[data-state="home"]');
 report.gpu=await page.evaluate(()=>{const gl=document.querySelector('canvas').getContext('webgl2');return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)});
 await page.waitForTimeout(800);
 await page.evaluate(()=>{
  window.probe={samples:[],quality:document.querySelector('#quality').value,done:false};
  const body=document.body,display=document.querySelector('canvas'),dist=document.querySelector('#left'),p=window.probe;
  let entered=false,prev=null,start=0,rem=5.468,n=0;
  function sample(t){
   if(body.dataset.state==='drive'){
    if(!entered){p.origin=body.dataset.seat;p.tour=body.dataset.tour;entered=true;start=t}
    if(++n%6===1){rem=parseFloat(dist.textContent);if(display.width!==innerWidth||display.height!==innerHeight)p.wrongSize=[display.width,display.height]}
    if(prev!==null)p.samples.push([+(t-start).toFixed(1),+(t-prev).toFixed(1),rem]);prev=t;
   }else if(entered){p.end=body.dataset.state;p.done=true;return}
   requestAnimationFrame(sample)
  }requestAnimationFrame(sample)
 });
 await page.keyboard.press('t');
 await page.waitForFunction(()=>window.probe.done,null,{polling:1500,timeout:180000});
 const {samples,...meta}=await page.evaluate(()=>window.probe);
 Object.assign(report,meta);report.total=stats(samples);
 report.seconds=Array.from({length:Math.ceil(report.total.ms/1000)},(_,i)=>stats(samples.filter(([t])=>t>i*1000&&t<=(i+1)*1000)));
 report.parts=Array.from({length:5},(_,i)=>stats(samples.filter(([,,d])=>Math.max(0,Math.min(4,Math.floor((5.468-d)/1.094)))===i)));
 report.longest=samples.slice().sort((a,b)=>b[1]-a[1]).slice(0,10);
 await writeFile('qa/'+label+'-times.json',JSON.stringify(samples));
 console.log(report.total,report.parts.map(a=>a.fps),report.longest.slice(0,4));
 assert.equal(report.quality,'2');assert.equal(report.origin,'yes');assert.equal(report.tour,'yes');assert.equal(report.end,'home');assert.ok(samples.at(-1)[2]<.035);assert.ok(!report.wrongSize);assert.deepStrictEqual(issues,[]);
}finally{await writeFile('qa/'+label+'-cadence.json',JSON.stringify(report,null,2));await browser.close()}
