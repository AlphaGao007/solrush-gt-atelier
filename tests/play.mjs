import {chromium} from 'playwright';
import {Track} from '../src/track.js';
import {readFile,copyFile,mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {strict as assert} from 'node:assert';
const out='output/playwright/',folder=await mkdtemp(join(tmpdir(),'solrush-atelier-'));
await mkdir(out,{recursive:true});
await copyFile('index.html',join(folder,'index.html'));
const url=pathToFileURL(join(folder,'index.html')).href;
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const context=await browser.newContext({viewport:{width:1920,height:1080},offline:true,acceptDownloads:true});
const page=await context.newPage(),issues=[];
const report={issues,offline:true,viewport:[1920,1080],view:'cockpit',quality:'ultra',checks:[]};
function check(name,ok){assert.ok(ok,name);console.log(name);report.checks.push(name)}
const shot=async name=>page.screenshot({path:out+name+'.jpg',quality:95});
const state=name=>page.waitForSelector('body[data-state="'+name+'"]',{timeout:16000});
const key=c=>page.keyboard.press(c);
const wait=t=>page.waitForTimeout(t);
const click=async sel=>page.locator(sel).click({timeout:5000});
page.on('pageerror',e=>{console.error(e);issues.push(e.message)});
page.on('console',m=>{if(['error','warning'].includes(m.type())){console.log(m.text().slice(0,900));if(m.type()==='error')issues.push(m.text().slice(0,500))}});
page.on('request',r=>{if(r.url().startsWith('http'))issues.push('External URL '+r.url())});
try{
 const start=Date.now();
 await page.goto(url);await state('home');await page.evaluate(()=>document.fonts.ready);
 report.boot=Date.now()-start;console.log('boot',report.boot);
 await wait(500);await shot('menu');
 report.gpu=await page.evaluate(()=>{const g=document.querySelector('canvas').getContext('webgl2');return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)});
 await click('#home [data-act="photo"]');await state('photo');
 await page.mouse.move(420,350);await page.mouse.down();await page.mouse.move(640,480,{steps:6});await page.mouse.up();await wait(200);
 await shot('photo');
 await key('ArrowRight');await wait(200);await shot('bridge-photo');
 const download=page.waitForEvent('download',{timeout:10000});
 await click('[data-act="save"]');
 const photo=await download;await photo.saveAs(out+'camera.png');
 const png=await readFile(out+'camera.png');
 report.photo=[png.readUInt32BE(16),png.readUInt32BE(20)];
 check('4K photo export',!(await photo.failure())&&report.photo.join('x')==='3840x2160');
 await click('#photocam');await wait(230);await shot('seat-photo');
 const cabReady=page.waitForEvent('download',{timeout:10000});await click('[data-act="save"]');
 const cab=await cabReady;await cab.saveAs(out+'interior.png');
 const png2=await readFile(out+'interior.png');
 check('4K driver seat render',png2.readUInt32BE(16)===3840&&png2.readUInt32BE(20)===2160);
 await key('Escape');await state('home');
 await click('#home [data-act="tour"]');await state('drive');await wait(680);
 await click('[data-act="jump"]');await wait(500);await shot('tour');
 check('Tour drove past bridge entrance',parseFloat(await page.textContent('#left'))<5.14);
 await page.keyboard.down('e');await wait(500);await shot('right');await page.keyboard.up('e');
 await page.keyboard.down('q');await wait(520);await shot('left');await page.keyboard.up('q');
 await key('v');check('Projection off',!(await page.isChecked('#projection')));
 await key('v');check('Projection on',await page.isChecked('#projection'));await key('h');await wait(670);check('Clean mode hides notification',!await page.locator('#note').isVisible());await shot('clean');await key('h');
 await key('Escape');await click('#paused [data-act="home"]');
 await click('#tools [data-act="settings"]');await state('settings');await shot('settings');
 await click('#counter');await click('#settings [data-act="back"]');
 await click('#home [data-act="start"]');await state('drive');await page.keyboard.down('w');
 await wait(1030);await shot('start');
 await wait(4000);await shot('road');
 await page.keyboard.down('d');await wait(280);await page.keyboard.down('Space');await wait(240);await shot('drift');
 await page.keyboard.up('Space');await page.keyboard.up('d');
 await key('c');await wait(300);await shot('chase');await key('c');await wait(220);await shot('near');await key('c');await wait(220);await shot('bumper');await key('c');await wait(200);
 check('Four cameras cycle to the cockpit',await page.locator('body').getAttribute('data-seat')==='yes');
 await key('Escape');await state('paused');await shot('paused');
 const elapsed=await page.textContent('#time');
 await wait(200);check('Paused time',elapsed===await page.textContent('#time'));
 await key('p');await state('photo');await wait(200);await shot('paused-photo');
 await key('p');await state('paused');await key('Enter');await state('drive');await page.keyboard.up('w');
 await key('r');await wait(150);check('Restart',await page.textContent('#time')==='00:00.000');
 if(process.argv.includes('--quick')){check('No JS or shader errors',!issues.length)}
 else{
  await page.keyboard.down('w');await page.keyboard.down('Shift');
  // A keyboard-only driver reads the HUD and steers using a pre-surveyed
  // route. There is no game-state hook and the browser clock runs normally.
  const track=new Track();
  await page.evaluate(curve=>{
   let t=0,samples=[],sum=0,turn=0,held=0;
   const collect=now=>{
    if(document.body.dataset.state!=='drive'){window.done=samples;return}
    if(document.querySelector('#time').textContent!=='00:00.000'){
     const d=parseFloat(document.querySelector('#left').textContent),v=+document.querySelector('#speed').textContent/3.6;
     if(t)samples.push([d,now-t]);t=now;
     if(d<5.1){
      const k=curve[Math.round(5468-d*1000+v*.21)]||0;
      sum+=Math.max(-1,Math.min(1,k*v*v*.144/10.6));
      let key=sum>.95?1:sum<-.95?-1:0;
      if(held>0){held--;key=turn}
      sum-=key;
      if(key!==turn){
       if(turn)window.dispatchEvent(new KeyboardEvent('keyup',{code:turn>0?'KeyD':'KeyA'}));
       turn=key;
       if(turn){window.dispatchEvent(new KeyboardEvent('keydown',{code:turn>0?'KeyD':'KeyA'}));held=2}
      }
     }
    }
    requestAnimationFrame(collect);
   };requestAnimationFrame(collect);
  },Array.from({length:track.length+50},(_,i)=>track.at(i).k));
  await wait(6000);await shot('boost');
  await page.keyboard.up('Shift');
  for(const [km,name] of [[4.95,'bridge'],[4.21,'forest'],[3.7,'lake'],[3,'tunnel'],[2.22,'sunset'],[1.29,'cliff'],[.13,'finish']]){
   await page.waitForFunction(d=>parseFloat(document.querySelector('#left').textContent)<=d,km,{timeout:40000,polling:120});
   await shot(name);console.log(name,await page.textContent('#time'),await page.textContent('#fps'));
  }
  await state('results');await wait(430);await shot('results');await page.keyboard.up('w');
  const frames=await page.evaluate(()=>window.done);
  report.results=await page.innerText('#results');
  report.sectorsFPS=track.checks.map((s,i)=>{
   const list=frames.filter(([d])=>5468-d*1000<=s&&5468-d*1000>(track.checks[i-1]||0));return 1000*list.length/list.reduce((a,p)=>a+p[1],0);
  });
  report.frames=frames.length;report.avgFPS=1000*frames.length/frames.reduce((a,p)=>a+p[1],0);
  report.over21=frames.filter(t=>t[1]>21).length;report.over40=frames.filter(t=>t[1]>40).length;
  report.frameTimeP99=frames.map(x=>x[1]).sort((a,b)=>a-b)[Math.floor(frames.length*.99)];
  report.frameTimeP90=frames.map(x=>x[1]).sort((a,b)=>a-b)[Math.floor(frames.length*.9)];
  check('Finish and 5 timed sections',await page.locator('#splits div').count()===5);
  const best=await page.textContent('#finishTime');
  await page.reload();await state('home');await key('Enter');await state('drive');await wait(500);
  check('Persisted personal best',best===await page.textContent('#best'));
  check('Offline and no browser errors',!issues.length);
  console.log(report);
 }
}finally{
 await writeFile(process.argv.includes('--quick')?'qa/quick.json':out+'check.json',JSON.stringify(report,null,2));
 await browser.close();await rm(folder,{recursive:true,force:true});
}
