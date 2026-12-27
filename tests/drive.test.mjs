import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {Track,clamp,rng} from '../src/track.js';
import {integrate,initial,format,medals} from '../src/drive.js';
import {readFileSync} from 'node:fs';
const track=new Track(),dt=1/120;
test('survey covers the complete race including bridge and tunnel',()=>{
 assert.equal(track.length,5468);
 assert.deepEqual(track.checks,[990,2433,3410,4780,5468]);
 assert.equal(track.at(480).zone,'bridge');assert.equal(track.at(2460).zone,'tunnel');
 for(let s=0;s<track.length;s+=.7){
  const {p,r,t}=track.pose(s);
  assert.ok(Math.abs(r.dot(t))<.0001);
  assert.ok(Math.abs(p.distanceTo(track.pose(s+1).p)-1)<.002);
  assert.ok(track.pose(s,-4).p.distanceTo(track.pose(s,4).p)>7.99);
 }
});
test('a racing start waits for all count signals',()=>{
 const a=initial(),events=[];
 for(let i=0;i<360;i++)integrate(a,track,{gas:true},dt,e=>events.push(e));
 assert.equal(a.s,0);assert.equal(a.elapsed,0);
 for(let i=0;i<60;i++)integrate(a,track,{gas:true},dt,e=>events.push(e));
 assert.deepEqual(events,['count','count','go']);assert.ok(a.speed>3);
});
test('boost, steering, traction, regeneration and braking',()=>{
 const a=initial();a.countdown=0;
 for(let i=0;i<270;i++)integrate(a,track,{gas:true,boost:true},dt);
 assert.ok(a.speed>45&&a.energy<.6);
 const charge=a.energy,v=a.speed;
 for(let i=0;i<36;i++)integrate(a,track,{brake:true,turn:1,drift:true},dt);
 assert.ok(a.x>0&&a.energy>charge&&a.speed<v&&a.drift);
 for(let i=0;i<380;i++)integrate(a,track,{brake:true},dt);
 assert.equal(a.speed,0);
});
test('assisted steering still rewards a clean line and allows gold',()=>{
 function play(assist){
  const a=initial();
  for(let i=0;i<16000&&!a.finished;i++){
   const k=track.at(a.s+16).k;
   const turn=assist?clamp((.144*k*a.speed**2-.9*a.x)/10.6,-1,1):0;
   integrate(a,track,{gas:true,turn,boost:true},dt);
   assert.ok(Math.abs(a.x)<=4.98);
  }
  assert.equal(a.s,track.length);assert.ok(a.finished);assert.equal(a.splits.length,5);
  assert.equal(a.elapsed,a.splits.at(-1));assert.ok(a.splits.every((t,i)=>!i||t>a.splits[i-1]));
  const last={...a};integrate(a,track,{gas:true},dt);assert.deepEqual(a,last);
  return a;
 }
 const driver=play(true),straight=play(false);
 assert.ok(driver.elapsed<medals[0]);assert.equal(driver.hits,0);
 assert.ok(straight.hits>5&&straight.elapsed>driver.elapsed+10);
});
test('long randomized input stays within the course',()=>{
 const rand=rng(4321),a=initial();
 for(let i=0;i<24000&&!a.finished;i++){
  integrate(a,track,{gas:true,turn:Math.sign(rand()-.5),brake:rand()<.14,boost:rand()<.3,drift:rand()<.18},dt);
  assert.ok(Number.isFinite(a.x+a.s+a.rpm+a.lat+a.speed+a.steer+a.slide+a.energy));
  assert.ok(a.speed>=0&&a.speed<=100&&a.energy>=0&&a.energy<=1);
 }
});
test('format rounds up at the minute boundary',()=>{
 assert.equal(format(59.9998),'01:00.000');assert.equal(format(0),'00:00.000');
});
test('bundled client has no remote dependencies',()=>{
 const html=readFileSync('index.html','utf8');
 assert.equal((html.match(/data:image\/webp;base64,|data:image\/jpeg;base64,|data:image\/png;base64,/g)||[]).length,9);
 assert.doesNotMatch(html,/<(script|img|link)[^>]+(?:src|href)=["']https?:/);
 assert.doesNotMatch(html,/url\(["']?https?:/);
});
test('spectator drive can follow the course without touching barriers',async()=>{
 const {touringInput}=await import('../src/drive.js');
 const a=initial();
 for(let i=0;i<18000&&!a.finished;i++)integrate(a,track,touringInput(track,a),dt);
 assert.ok(a.finished);assert.equal(a.hits,0);
});
