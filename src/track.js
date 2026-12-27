import {CatmullRomCurve3,Vector3} from 'three';
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const mod=(x,n)=>(x%n+n)%n;
export const ease=(x,y,k,t)=>x+(y-x)*(1-Math.exp(-t*k));
export const smooth=(a,b,x)=>{const k=clamp((x-a)/(b-a));return k*k*(3-2*k)};
export function rng(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}
// Survey coordinates are [easting, height above lake, northing]. All gameplay
// distances are arc lengths, independent of the spline's control point spacing.
const survey=[
 [1,18,-240],[0,17,-125],[0,18,0],[6,19,128],[0,21,236],[-17,23,335],
 [-66,25,615],[-115,23,895],[-131,22,987],[-133,24,1060],
 [-85,28,1160],[60,39,1290],[132,49,1420],[104,58,1535],[-48,65,1700],
 [-82,68,1835],[2,61,1995],[105,53,2140],[136,47,2250],[117,43,2380],
 [70,41,2500],[42,38,2620],[81,34,2790],[130,29,2950],[99,23,3080],
 [-38,18,3205],[-169,14,3312],[-186,13,3435],[-116,16,3550],[27,23,3675],
 [12,32,3800],[-136,38,3940],[-212,42,4070],[-187,38,4200],[-95,31,4315],
 [-84,27,4430],[-126,20,4570],[-203,15,4720],[-270,14,4890],[-338,14,5110],[-384,14,5260]
];
export class Track{
 constructor(){
  const spline=new CatmullRomCurve3(survey.map(([x,y,z])=>new Vector3(x,y,-z)),false);
  spline.arcLengthDivisions=16000;
  const total=spline.getLength(),raw=[];
  let origin=0,finish=0;
  for(let i=0;i<=total;i++){
   const p=spline.getPointAt(i/total), t=spline.getTangentAt(i/total);
   const r=new Vector3(-t.z,0,t.x).normalize();
   if(p.z>=0)origin=i;
   if(p.z>=-4810)finish=i;
   raw.push({p,t,r,k:0});
  }
  this.frames=raw;this.origin=origin;this.length=finish-origin;
  const dist=n=>raw.findIndex(f=>f.p.z<=-n)-origin;
  const boundaries=[[-200,'coast'],[dist(310),'bridge'],[dist(961),'coast'],
   [dist(1250),'ridge'],[dist(2170),'tunnel'],[dist(2523),'ridge'],[dist(3015),'coast'],
   [dist(3440),'ridge'],[dist(4215),'coast']];
  this.zones=boundaries.map(([start,name],i)=>({start,end:boundaries[i+1]?.[0]??this.length+255,name}));
  for(let i=0;i<raw.length;i++){
   const f=raw[i],s=i-origin,z=this.zones.find(z=>s>=z.start&&s<z.end)??(s<0?this.zones[0]:this.zones.at(-1));
   f.zone=z.name;f.zoneDist=Math.min(s-z.start,z.end-s);
   f.k=raw[Math.min(i+7,raw.length-1)].t.dot(raw[Math.max(i-7,0)].r)/14;
  }
  this.checks=[dist(978),dist(2190),dist(3120),dist(4190),this.length];
 }
 at(s){return this.frames[clamp(Math.round(s)+this.origin,0,this.frames.length-1)]}
 pose(s,x=0,h=0){
  const i=clamp(s+this.origin,0,this.frames.length-1.001),n=Math.floor(i),w=i-n,a=this.frames[n],b=this.frames[n+1];
  const r=a.r.clone().lerp(b.r,w).normalize(),t=a.t.clone().lerp(b.t,w).normalize();
  const p=a.p.clone().lerp(b.p,w).addScaledVector(r,x);
  p.y+=h;
  return{p,r,t,k:a.k+(b.k-a.k)*w,zone:a.zone,zoneDist:a.zoneDist};
 }
}
