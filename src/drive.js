import {clamp,ease} from './track.js';
const ratios=[0,22,34,46,57,68,81,101];
export const medals=[74,83,94];
export function format(sec){
 if(!Number.isFinite(sec))return '––:––.–––';
 const t=Math.round(sec*1000);
 return [Math.floor(t/60000),Math.floor(t/1000)%60].map(a=>String(a).padStart(2,'0')).join(':')+'.'+String(t%1000).padStart(3,'0');
}
export function initial(){
 return {s:0,x:0,speed:0,elapsed:0,energy:1,boost:false,burst:0,hit:0,hits:0,lat:0,steer:0,slide:0,gear:1,rpm:.1,drift:false,throttle:false,brake:false,slip:0,peak:0,countdown:3,splits:[],finished:false};
}
// Arcade steering uses road coordinates and damped lateral velocity. At high
// speeds the driver must offset the outward acceleration or scrub the rail.
export function integrate(a,track,input,dt,cue=()=>{}){
 if(a.finished)return;
 if(a.countdown>0){
  const before=Math.ceil(a.countdown);
  a.countdown=Math.max(0,a.countdown-dt);
  if(Math.ceil(a.countdown)<before)cue(a.countdown===0?'go':'count');
  a.rpm=ease(a.rpm,input.gas?.76:.13,6,dt);a.throttle=!!input.gas;
  return;
 }
 const f=track.at(a.s),v=a.speed;
 a.hit=Math.max(0,a.hit-dt);
 a.steer=ease(a.steer,input.turn||0,10,dt);
 a.brake=!!input.brake;
 a.throttle=!!input.gas&&!a.brake;
 a.drift=!!input.drift&&v>14&&Math.abs(a.steer)>.16;
 const boost=!!input.boost&&a.throttle&&a.energy>(a.boost?.001:.1)&&!a.drift;
 if(boost&&!a.boost)cue('boost');
 a.boost=boost;
 a.burst=ease(a.burst,+a.boost,7,dt);
 const curve=f.k*v*v,turn=a.steer;
 const force=clamp(v*.056)*(a.drift?12.5:10.6)*turn;
 const outward=clamp(curve*.144,-15,15)*(a.drift?.56:1);
 const side=force-outward;
 a.lat=ease(a.lat,side,a.drift?3.65:7.2,dt);
 a.slide=ease(a.slide,(a.drift?.29:.082)*turn*clamp(v*.075)+clamp(f.k*2.5,-.035,.035),8,dt);
 a.x+=a.lat*dt;
 a.slip=clamp(Math.abs(side-a.lat)*.045+Math.abs(curve)*.008+(a.drift?.58:0));
 const rev=ratios[a.gear],gripLoss=clamp((Math.abs(curve)-17)/26);
 const traction=(a.throttle?12.8-.067*v:0)+(boost?13:0);
 const friction=1.08+.00086*v*v+(a.brake?24:0)+(input.drift?(a.drift?6:12):0)+gripLoss*(a.drift?1.4:4)+Math.abs(turn)*1.08;
 a.speed=clamp(v+(traction-friction-f.t.y*7)*dt,0,100);
 if(!boost&&v>84)a.speed=Math.max(84,a.speed-dt*5.2);
 if(Math.abs(a.x)>4.98){
  const dir=Math.sign(a.x);
  if(a.hit<=0&&a.speed>6){
   a.hits++;a.hit=.5;
   a.speed*=clamp(.86-.019*Math.abs(a.lat),.64,.86);
   a.energy=Math.max(0,a.energy-.07);cue('hit');
  }
  a.lat=-dir*Math.max(.5,Math.abs(a.lat)*.4);a.x=dir*4.94;
 }
 a.energy=clamp(a.energy+dt*(boost?-.21:clamp(v/38)*(.016+(a.brake?.048:0)+(a.drift?.14:0))));
 if(v>rev&&a.gear<7)a.gear++;
 if(a.gear>1&&v<ratios[a.gear-1]-3)a.gear--;
 a.rpm=clamp(a.gear===1?.11+.88*v/22:.56+.41*(v-ratios[a.gear-1])/(ratios[a.gear]-ratios[a.gear-1]),.11,1);
 a.peak=Math.max(a.peak,a.speed);
 const prev=a.s;
 a.s+=dt*(v+a.speed)*.5/(1.-f.k*a.x);
 const gate=track.checks[a.splits.length];
 if(a.s>=gate){
  const t=a.elapsed+dt*(gate-prev)/(a.s-prev);
  a.splits.push(t);
  if(gate===track.length){
   a.s=gate;a.elapsed=t;a.finished=true;a.boost=false;cue('finish');return;
  }
  cue('select');
 }
 a.elapsed+=dt;
}
export function preview(track,s,speed){
 let bend=0,at=0;
 for(let i=8;i<Math.max(110,speed*2.45)&&s+i<track.length;i+=8){
  const k=track.at(s+i).k;
  if(Math.abs(k)>Math.abs(bend)){bend=k;at=i}
 }
 return {k:bend,dist:at,limit:Math.sqrt(25/Math.max(.0001,Math.abs(bend)))};
}

// Spectator drive. Uses the same pedals, steering lag, gearing and physics
// as a player; it never writes a time to the player's personal best.
export function touringInput(track,a){
 const {s,speed:v}=a;
 const k=track.at(s+v*.206).k;
 const line=1.27*Math.sin(s*.0108)+.46*Math.sin(s*.0226);
 const turn=clamp((.144*k*v*v+2.2*(line-a.x)-.22*a.lat)/10.6,-1,1);
 let target=62+9*Math.sin(s*.003);
 for(let ahead=0;ahead<156;ahead+=12){
  const bend=Math.abs(track.at(s+ahead).k);
  target=Math.min(target,Math.sqrt(19/Math.max(.00001,bend)+ahead*18));
 }
 if(a.speed>target+2)a.lift=true;
 if(a.speed<target-3)a.lift=false;
 return {gas:!a.lift,turn,brake:v>target+6,boost:s>176&&s<307};
}
