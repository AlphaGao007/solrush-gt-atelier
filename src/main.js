import {garage} from './view.js';
import {Track,clamp,ease} from './track.js';
import {MotorAudio} from './audio.js';
import {initial,integrate,touringInput} from './drive.js';
import {hud} from './hud.js';

const $=id=>document.getElementById(id),world=$('world'),body=document.body;
const coarse=matchMedia('(pointer:coarse)').matches;
const audio=new MotorAudio(),held=new Set(),fingers=new Map();
const track=new Track(),ui=hud(track);
const save=(name,value)=>{try{localStorage.setItem('solrush.gt.atelier.'+name,JSON.stringify(value));return true}catch{return false}};
const load=name=>{try{return JSON.parse(localStorage.getItem('solrush.gt.atelier.'+name))}catch{return null}};
const prefs={quality:coarse?0:2,view:3,solar:0,projection:true,glass:true,blur:true,counter:false,vol:55,...load('prefs')};
let pb=load('best');
if(!Number.isFinite(pb?.time)||pb?.splits?.length!==5)pb=null;
let game,mode='load',previous='home',returnTo='home',car=initial(),cam=prefs.view;
let tour=false,head=0,lookY=0,inSeat=false,clean=false;
const tourStops=[0,334,1068,1740,2360,2720,3130,3990,4980];
function showCamera(){
 body.dataset.seat=cam===3?'yes':'no';body.dataset.tour=tour?'yes':'no';
 body.classList.toggle('clean',clean);
}
let detail=-1,oldZoom=36;
// All poses are seat-space angles. During a race the shot uses the current
// simulation state, including gear, hands, tyre speed and energy reserve.
const portraits=[[.026,-.367,60,'查看中控'],[-.669,-.353,55,'查看风口'],[.436,-.321,60,'驾驶视野'],[0,0,36,'座舱特写']];
function toggleSeat(on){
 detail=-1;$('frame').textContent='座舱特写';
 inSeat=on;head=lookY=0;pageDirty=true;
 $('photocam').textContent=on?'车外环绕':'进入驾驶舱';
 $('depth-control').style.display=on?'none':'';
 document.querySelector('.gestures').textContent=on?'拖动转头 · 滚轮变焦':'拖动环绕 · 滚轮变焦';
}
let simDebt=0,clock=0,lastDraw=0,lastFrame=0,pageDirty=true,notice,stopwatch=0,frames=0;
const stills=[
 ['暮光湖岸',1132,.72,1.06],['索桥日落',412,.42,1.3],['冷杉弯',1470,-.75,1.15],['隧道灯影',2525,.54,1.12],
 ['雪山倒影',1720,2.55,1.25],['峭壁回声',4150,-.56,1.2]
];
let poses=stills,photoIndex=0,angle=0,height=1,drag=null;
function reset(release=true){if(release)held.clear();fingers.clear();document.querySelectorAll('.down').forEach(b=>b.classList.remove('down'))}
function setMode(next){
 // Keep already depressed keyboard controls over a deliberate pause or
 // a still photograph. Key-up events still run with the race suspended.
 reset(next==='home'||next==='results');head=lookY=0;drag=null;mode=next;showCamera();body.dataset.state=next;pageDirty=true;lastFrame=performance.now();lastDraw=0;
 if(mode!=='drive')audio.update(0,{active:false});
 $(mode).scrollTop=0;
}
function message(s){$('note').textContent=s;clearTimeout(notice);notice=setTimeout(()=>$('note').textContent='',2200)}
function volume(){
 audio.setVolume(prefs.vol*.01);$('vol').value=prefs.vol;
 $('volume').querySelector('use').setAttribute('href',prefs.vol?'#sound':'#mute');
}
function resize(){
 game.resize(innerWidth,innerHeight,prefs.quality,devicePixelRatio);
 pageDirty=true;
}
function locate(n){
 photoIndex=(n+poses.length)%poses.length;
 const [name,s,a,h]=poses[photoIndex];
 angle=a;height=h;$('location').textContent=name;pageDirty=true;
}
function inspect(){
 if(mode!=='photo')photograph();
 if(!inSeat)toggleSeat(true);
 if(detail===-1)oldZoom=$('zoom').value;
 detail=(detail+1)%portraits.length;
 const [yaw,pitch,zoom,next]=portraits[detail];
 head=yaw;lookY=pitch;$('zoom').value=innerWidth/innerHeight<1&&detail===0?44:zoom;
 $('frame').textContent=next;pageDirty=true;
}
function photograph(){
 returnTo=mode;poses=returnTo==='home'?stills:[['当前机位',car.s,car.x>1?-.57:.57,1.24],...stills];
 setMode('photo');locate(0);toggleSeat(returnTo!=='home'&&cam===3);
}
function start(cruise=false){
 clean=false;tour=cruise;car=initial();cam=tour?3:prefs.view;simDebt=0;
 if(tour){car.countdown=0;car.speed=15;car.rpm=.68;car.throttle=true}
 setMode('drive');ui.update(car,pb);audio.cue(tour?'confirm':'count');
}
function finish(){
 if(tour){tour=false;setMode('home');message('座舱巡游结束');return}
 ui.finish(car,pb);
 if(!pb||pb.time>car.elapsed){
  pb={time:car.elapsed,splits:car.splits.slice()};
  if(!save('best',pb))message('存储不可用，纪录仅在本次保留');
 }
 setMode('results');
}
function handle(action){
 if(!game)return;
 audio.unlock();
 if(action!=='start'&&action!=='restart')audio.cue('select');
 switch(action){
  case 'start':start();break;
  case 'restart':start(tour);break;
  case 'tour':start(true);break;
  case 'jump':{
   if(!tour)break;
   const to=tourStops.find(d=>d>car.s+15)||0;
   car=initial();car.s=to;car.speed=41;car.gear=3;car.rpm=.81;car.countdown=0;
   car.splits=track.checks.filter(d=>d<to).map(()=>-5);simDebt=0;break;
  }
  case 'inspect':inspect();break;
  case 'toggleSeat':if(detail>=0)$('zoom').value=oldZoom;toggleSeat(!inSeat);break;
  case 'clean':clean=!clean;showCamera();break;
  case 'home':tour=false;setMode('home');break;
  case 'pause':setMode('paused');break;
  case 'resume':setMode('drive');break;
  case 'settings':previous=mode;setMode('settings');break;
  case 'back':setMode(previous);break;
  case 'photo':photograph();break;
  case 'leavePhoto':if(detail>=0)$('zoom').value=oldZoom;setMode(returnTo);break;
  case 'prev':locate(photoIndex-1);break;
  case 'next':locate(photoIndex+1);break;
  case 'switch':cam=(cam+1)%4;head=lookY=0;showCamera();break;
  case 'save':{
   game.resize(innerWidth,innerHeight,2,1,true);draw(0);
   world.toBlob(blob=>{
    if(!blob)return message('无法生成照片');
    const link=document.createElement('a');link.href=URL.createObjectURL(blob);
    link.download='SOLRUSH-ATELIER-'+Date.now()+'.png';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
   },'image/png');resize();break;
  }
  case 'full':
   if(document.fullscreenElement)document.exitFullscreen();
   else if(body.requestFullscreen)body.requestFullscreen().catch(()=>message('浏览器未允许全屏'));
   else message('当前浏览器不支持全屏');
   break;
  case 'mute':prefs.vol=prefs.vol?0:55;volume();save('prefs',prefs);break;
 }
}
function draw(dt){
 const current=mode==='settings'?previous:mode;
 const opt={dt,time:clock,cam,blur:prefs.blur,glass:prefs.glass,solar:prefs.solar,projection:!clean&&prefs.projection,look:head,pitch:lookY};
 let state=car;
 if(current==='home'||current==='results'){
  const hero=current==='home',phase=.045*Math.sin(clock*.31);
  state={s:hero?1132:62,x:0};
  const tall=innerWidth/innerHeight<=1.1;
  Object.assign(opt,{view:'home',angle:(hero?.736:.555)+phase,distance:tall?7.48:7.92,shift:tall?-.055:-.192,height:1.16+.055*Math.sin(clock*.27),aim:.94,iris:.00265});
 }else if(current==='photo'){
  const here=returnTo!=='home'&&!photoIndex;
  state=inSeat&&here?{...car}:here?{...car,speed:0,steer:0,drift:false,brake:false,slide:0}:{s:poses[photoIndex][1],x:0};
  let side=Math.sin(angle),space=(5.8-Math.sign(side)*state.x)/Math.max(.001,Math.abs(side));
  const distance=clamp(space,3.1,7.32);
  if(inSeat&&!here)state={...initial(),parked:true,countdown:0,s:state.s,x:0,splits:track.checks.filter(d=>d<state.s)};
  Object.assign(opt,{view:'photo',angle,distance,height,aim:.69,shift:0,iris:+$('iris').value*.000083,exposure:+$('exp').value*.01,fov:2*Math.atan(10.13/+$('zoom').value)*180/Math.PI});
  if(inSeat)Object.assign(opt,{cam:3,seat:true,iris:0,fov:2*Math.atan(21.6/(36+(+$('zoom').value-36)*(+$('zoom').value<36?.44:1)))*180/Math.PI});
 }
 game.render(state,opt);
}
function step(dt){
 const key=(...codes)=>codes.some(k=>held.has(k)||[...fingers.values()].includes(k));
 const input={turn:+key('KeyD','ArrowRight')-key('KeyA','ArrowLeft'),gas:key('KeyW','ArrowUp'),brake:key('KeyS','ArrowDown'),boost:key('ShiftLeft','ShiftRight'),drift:key('Space')};
 if(!drag){
  head=ease(head,(+key('KeyQ')-key('KeyE'))*.76,9,dt);lookY=ease(lookY,0,10,dt);
 }
 simDebt+=dt;
 while(simDebt>=1/120&&!car.finished){
  integrate(car,track,tour?touringInput(track,car):input,1/120,c=>{if(!tour||c==='boost'||c==='hit')audio.cue(c)});simDebt-=1/120;
 }
 ui.update(car,pb);
 audio.update(dt,{...car,active:true,cabin:cam===3,tunnel:track.at(car.s).zone==='tunnel',near:0,pan:0});
 if(car.finished)finish();
}
function loop(now){
 const dt=clamp((now-lastFrame)/1000,0,.125);lastFrame=now;
 const driving=mode==='drive',ambient=mode==='home'||mode==='results';
 const render=pageDirty||driving||(ambient&&now-lastDraw>=32);
 if(driving||ambient)clock+=dt;
 if(driving)step(dt);
 if(render){
  draw(driving?dt:0);lastDraw=now;pageDirty=false;
  frames++;
 }
 if(now-stopwatch>750){
  $('fps').textContent=prefs.counter&&(driving||ambient)?Math.round(frames*1000/(now-stopwatch))+' FPS  ·  '+world.width+' × '+world.height:'';
  frames=0;stopwatch=now;
 }
 requestAnimationFrame(loop);
}
for(const name of Object.keys(prefs)){
 const node=$(name);if(!node)continue;
 const prop=node.type==='checkbox'?'checked':'value';
 node[prop]=prefs[name];
 node.oninput=()=>{
  prefs[name]=prop==='checked'?node.checked:+node.value;
  save('prefs',prefs);
  if(name==='quality')resize();
  if(name==='view'){cam=prefs.view;showCamera()}
  if(name==='vol'){audio.unlock();volume()}
  pageDirty=true;
 };
}
volume();
for(const id of ['zoom','exp','iris'])$(id).oninput=()=>pageDirty=true;
$('volume').onclick=()=>handle('mute');
document.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{b.blur();handle(b.dataset.act)});
document.querySelectorAll('[data-key]').forEach(b=>{
 b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);fingers.set(e.pointerId,b.dataset.key);b.classList.add('down')};
 b.onlostpointercapture=b.onpointercancel=b.onpointerup=e=>{fingers.delete(e.pointerId);b.classList.remove('down')};
});
world.onpointerdown=e=>{
 if(mode!=='photo'&&!(mode==='drive'&&cam===3))return;
 world.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,angle,height,head,lookY];
};
world.onpointermove=e=>{
 if(!drag)return;
 if(mode==='drive'||(mode==='photo'&&inSeat)){
  head=clamp(drag[4]+(e.clientX-drag[0])*2.15/innerWidth,-.78,.78);
  lookY=clamp(drag[5]+(e.clientY-drag[1])*1.3/innerHeight,-.39,.19);pageDirty=true;return;
 }
 if(mode!=='photo')return;
 angle=drag[2]-(e.clientX-drag[0])*5/innerWidth;
 height=clamp(drag[3]+(e.clientY-drag[1])*6/innerHeight,.25,5.1);pageDirty=true;
};
world.onlostpointercapture=()=>drag=null;
world.onwheel=e=>{
 if(mode==='photo'){$('zoom').value=clamp(+$('zoom').value-Math.sign(e.deltaY)*2,16,63);pageDirty=true}
};
window.addEventListener('keydown',e=>{
 if(!game||e.ctrlKey||e.altKey||e.metaKey)return;
 const c=e.code;
 if(mode==='settings'&&c!=='Escape')return;
 if(['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','Space'].includes(c))e.preventDefault();
 if(e.repeat)return;
 if(mode==='drive')held.add(c);
 if(c==='Enter'&&document.activeElement?.tagName==='BUTTON')return;
 let action;
 if(c==='KeyF')action='full';
 if(c==='KeyM')action='mute';
 if(c==='KeyP'&&['drive','paused','home','photo'].includes(mode))action=mode==='photo'?'leavePhoto':'photo';
 if(c==='KeyI'&&['drive','paused','home','photo'].includes(mode))action='inspect';
 if(c==='KeyR'&&['drive','paused','results'].includes(mode))action='restart';
 if(c==='Enter')action={home:'start',results:'restart',paused:'resume',photo:'save'}[mode];
 if(c==='Escape')action={paused:'resume',drive:'pause',settings:'back',results:'home',photo:'leavePhoto'}[mode];
 if(mode==='drive'&&c==='KeyC')action='switch';
 if(mode==='drive'&&c==='KeyV'){
  prefs.projection=!prefs.projection;$('projection').checked=prefs.projection;
  save('prefs',prefs);message(prefs.projection?'弯道投影已开启':'弯道投影已关闭');
 }
 if(mode==='drive'&&c==='KeyH')action='clean';
 if(mode==='drive'&&c==='KeyN'&&tour)action='jump';
 if(mode==='photo'&&c==='KeyC')action='toggleSeat';
 if(mode==='home'&&c==='KeyT')action='tour';
 if(mode==='photo'&&['ArrowLeft','ArrowRight'].includes(c))action=c==='ArrowLeft'?'prev':'next';
 if(action){e.preventDefault();handle(action)}
});
window.onkeyup=e=>held.delete(e.code);
window.onblur=()=>{reset();if(mode==='drive')setMode('paused')};
document.onvisibilitychange=()=>{if(document.hidden){reset();if(mode==='drive')setMode('paused')}};
window.onresize=()=>game&&resize();
world.addEventListener('webglcontextlost',e=>{e.preventDefault();if(mode==='drive')setMode('paused');message('图形设备已暂停')});
world.addEventListener('webglcontextrestored',()=>location.reload());
requestAnimationFrame(async()=>{
 try{
  audio.prepare();
  await document.fonts.load('600 40px Barlow');
  game=await garage(world,track);resize();
  $('loading').textContent='正在校准驾驶舱';
  // Warm the real camera, wing mirrors and tunnel programs behind
  // the opaque loading screen. No off-screen race time advances.
  const yieldFrame=()=>new Promise(r=>requestAnimationFrame(r));
  await yieldFrame();
  game.render({...initial(),s:2465,speed:67,countdown:0},{view:'drive',cam:3,dt:0,time:0});
  await yieldFrame();
  game.render(initial(),{view:'drive',cam:3,dt:0,time:0,look:-.78});
  game.render(initial(),{view:'drive',cam:3,dt:0,time:0});
  await yieldFrame();
  setMode('home');draw(0);
  requestAnimationFrame(loop);
 }catch(error){
  console.error(error);body.dataset.state='load';$('loading').textContent='画面初始化失败，请在支持 WebGL 2 的浏览器中启用硬件加速。';
 }
});
