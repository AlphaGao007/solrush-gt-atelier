import {format,preview,medals} from './drive.js';
import {clamp} from './track.js';
const $=s=>document.getElementById(s);
function txt(id,text){let n=$(id);if(n.textContent!==String(text))n.textContent=text}
function map(ctx,t,a){
 const {r,t:f,p}=t.at(a.s),w=ctx.canvas.width,h=ctx.canvas.height;
 ctx.clearRect(0,0,w,h);
 ctx.save();ctx.translate(w/2,h*.78);ctx.lineCap='round';ctx.lineJoin='round';
 const gradient=ctx.createLinearGradient(0,-h*.77,0,79);
 gradient.addColorStop(0,'#ffffff00');gradient.addColorStop(.29,'#ffffffda');gradient.addColorStop(.78,'white');gradient.addColorStop(1,'#ffffff00');
 ctx.beginPath();
 const scale=.98,upcoming=preview(t,a.s,a.speed);
 for(let i=-78;i<300&&a.s+i<=t.length;i+=4){
  const o=t.at(a.s+i).p.clone().sub(p);
  ctx.lineTo(o.dot(r)*scale,-o.dot(f)*scale);
 }
 ctx.shadowColor='#040a13c0';ctx.shadowBlur=13;ctx.strokeStyle='#13202c47';ctx.lineWidth=16;ctx.stroke();
 ctx.strokeStyle=gradient;ctx.lineWidth=8;ctx.stroke();ctx.shadowBlur=5;
 if(upcoming.limit<a.speed*.94){
  const d=t.at(a.s+upcoming.dist).p.clone().sub(p);ctx.beginPath();ctx.arc(d.dot(r)*scale,-d.dot(f)*scale,9,0,Math.PI*2);ctx.fillStyle='#ff6632';ctx.fill();
 }
 ctx.beginPath();ctx.rotate(a.slide);ctx.moveTo(0,-23);ctx.lineTo(14,13);ctx.lineTo(0,8);ctx.lineTo(-14,13);ctx.closePath();
 ctx.fillStyle='#ff5924';ctx.strokeStyle='white';ctx.lineWidth=3;ctx.fill();ctx.stroke();ctx.restore();
}
export function hud(track){
 const ctx=$('route').getContext('2d');
 for(let d of track.checks.slice(0,-1)){
  let m=document.createElement('i');m.style.left=(d/track.length*100)+'%';$('roadprogress').parentNode.append(m);
 }
 const names={coast:'湖岸公路',ridge:'云杉山脊',tunnel:'琥珀隧道',bridge:'天弦大桥'};
 let last=-1;
 return {
  update(a,pb){
   txt('time',format(a.elapsed));txt('best',format(pb?.time));
   txt('sector','0'+Math.min(5,a.splits.length+1));txt('left',((track.length-a.s)/1000).toFixed(2)+' KM');
   $('roadprogress').style.width=100*a.s/track.length+'%';
   txt('speed',Math.round(a.speed*3.6));txt('gear',a.gear);txt('zone',names[track.at(a.s).zone]);
   $('rev').style.strokeDasharray=(442*a.rpm)+' 650';$('rev').style.stroke=a.rpm>.92?'#ff6027':'white';
   $('energy').style.width=(a.energy*100)+'%';
   $('energy').style.background=a.boost?'#fcffff':'#7feeff';
   $('mist').style.opacity=clamp(a.hit*2);
   txt('count',a.countdown?Math.ceil(a.countdown):a.elapsed<.72?'GO':'');
   const i=a.splits.length-1,split=a.splits[i],delta=split-pb?.splits[i];
   let alert='';
   if(a.elapsed-split<2.5)alert='S'+(i+1)+'　'+format(split)+(Number.isFinite(delta)?'　'+(delta>0?'+':'')+delta.toFixed(3)+' s':'');
   else if(a.drift)alert='漂移回能';else if(a.boost)alert='BOOST';
   txt('flash',alert);
   if(document.body.dataset.seat!=='yes'&&document.body.dataset.tour!=='yes'&&(Math.abs(last-a.s)>.75||a.s===0)){map(ctx,track,a);last=a.s}
  },
  finish(a,pb){
   const place=medals.findIndex(t=>a.elapsed<=t);
   txt('medal',['金牌','银牌','铜牌'][place]||'完成比赛');txt('finishTime',format(a.elapsed));
   txt('record',(!pb||a.elapsed<pb.time?'个人新纪录':'最佳 '+format(pb.time))+(place!==0?'　下个目标 '+format(medals[place<0?2:place-1]):''));
   $('splits').replaceChildren(...a.splits.map((t,i)=>{
    const row=document.createElement('div'),score=t-(a.splits[i-1]||0),delta=score-(pb?.splits[i]-(pb?.splits[i-1]||0));
    row.innerHTML='<span>S0'+(i+1)+'</span><span>'+format(score)+'</span><span>'+(Number.isFinite(delta)?(delta>=0?'+':'')+delta.toFixed(3):'—')+'</span>';return row
   }));
   txt('stats','极速 '+Math.round(a.peak*3.6)+' KM/H　·　碰撞 '+a.hits+' 次');
  }
 };
}
