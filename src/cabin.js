import {hides} from './hides.js';
// ATELIER V12 cockpit. All distances in metres from the driver's eye.
// The screen and mirror meshes live in the same coordinate system as the wheel.
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {Track,clamp,smooth,rng} from './track.js';
import {preview} from './drive.js';

const {PI,cos,sin,abs,exp,min,max}=Math,TAU=2*PI;
const V=(...p)=>new T.Vector3(...p);
const mix=(a,b,t)=>a+(b-a)*t;
const add=([x,y,z],a=0,b=0,c=0)=>[x+a,y+b,z+c];
const lerp=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const range=(n,a=0,b=1)=>Array.from({length:n+1},(_,i)=>mix(a,b,i/n));
const arc=n=>range(n,0,TAU);
const transform=(origin,rx=0,ry=0,rz=0)=>{
 const q=new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz,'YXZ'));
 const f=(x=0,y=0,z=0)=>V(x,y,z).applyQuaternion(q).add(V(...origin)).toArray();
 f.q=q;return f;
};
const spline=pts=>{
 const curve=new T.CatmullRomCurve3(pts.map(v=>V(...v)));
 return t=>curve.getPoint(clamp(t)).toArray();
};
function raster(w,h,paint,tile=true){
 if(typeof document==='undefined')return null;
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d',{alpha:false});paint?.(ctx,w,h);
 const tex=new T.CanvasTexture(canvas);
 tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
 if(tile)tex.wrapS=tex.wrapT=T.RepeatWrapping;
 return tex;
}
function finishes(){
 const random=rng(513);
 const weave=raster(64,64,(c,w,h)=>{
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const a=(x+y+64)%64,b=(x-y+64)%64,d=((a>>3)+(b>>3))%4<2;
   const v=Math.round(16+(d?14:4)+12*sin(((d?a:b)%8+.5)*PI/8)+(d?a:b)%2*6);
   c.fillStyle='rgb('+v+','+(v+1)+','+(v+3)+')';c.fillRect(x,y,1,1);
  }
 });
 const punched=raster(64,64,c=>{
  c.fillStyle='#39393c';c.fillRect(0,0,64,64);
  for(let j=0;j<4;j++)for(let k=0;k<4;k++){
   const x=4+16*k+(j%2)*8,y=8+16*j;
   c.fillStyle='#555556';c.beginPath();c.arc(x,y+1,3.7,0,TAU);c.fill();
   c.fillStyle='#111113';c.beginPath();c.arc(x,y,3.4,0,TAU);c.fill();
  }
 });
 const satin=raster(256,128,(c,w,h)=>{
  for(let y=0;y<h;y++){
   const v=203+Math.round(52*random());
   c.fillStyle='rgb('+v+','+v+','+v+')';c.fillRect(0,y,w,1);
  }
  for(let j=0;j<450;j++){
   c.fillStyle='rgba(255,255,255,.25)';c.fillRect(random()*w,random()*h,random()*50,1);
  }
 });
 const std=(name,color,roughness,metalness=0,opt={})=>new T.MeshStandardMaterial({name,color,roughness,metalness,side:T.DoubleSide,...opt});
 const leather=hides();
 const basic=(name,color,intensity=1)=>new T.MeshBasicMaterial({name,side:T.DoubleSide,color:new T.Color(color).multiplyScalar(intensity),toneMapped:false});
 return {
  leather:leather('Anthracite nappa',0x32343b),
  hide:leather('Graphite saddle leather',0x553834),
  felt:leather('Charcoal Alcantara',0x2d2d31,true),
  hole:std('Perforated suede',0xffffff,.76,.04,{map:punched}),
  carbon:std('Satin carbon',0xb4afa9,.344,.28,{map:weave}),
  poly:std('Moulded rubber',0x191b1f,.69,.04),
  black:std('Vent interior',0x06070a,.82,.04),
  frame:std('Anodised bezel',0x393633,.339,.43),
  brushed:std('Brushed titanium',0xb5aea1,.292,.76,{map:satin}),
  silver:std('Machined lip',0xe6d7bd,.2,.82),
  orange:std('Vermilion welt',0xe45117,.46,.27),
  stitch:std('Silica thread',0xa08265,.74,.01),
  hood:new T.MeshPhysicalMaterial({name:'Vermilion pearl',color:0xff4711,roughness:.21,metalness:.5,clearcoat:1,clearcoatRoughness:.076,side:T.DoubleSide}),
  trim:basic('Indirect light',0xffdaa2,.37),mint:basic('Status light',0xffdbaf,.69),
  glass:new T.MeshPhysicalMaterial({name:'Side glass',color:0x4188ab,transparent:true,depthWrite:false,roughness:.16,metalness:.05,opacity:.073,side:T.DoubleSide}),
 };
}
// Static pieces are batched once by finish. Screens and reflected cameras stay live.
function shop(root){
 const batches=new Map();
 function part(m,g){
  if(!batches.has(m))batches.set(m,[]);
  if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
  batches.get(m).push(g);
 }
 function panel(m,rows,cols,pos,uv=null,unique=false){
  const P=[],U=[],idx=[],w=cols.length;
  for(let i=0;i<rows.length;i++)for(let j=0;j<w;j++){
   const k=i*w+j,a=rows[i],b=cols[j];
   P.push(...pos(a,b));
   const u=j/(w-1),v=i/(rows.length-1);
   U.push(...(uv?uv(a,b,u,v):[u,v]));
   if(i&&j)idx.push(k-w-1,k-w,k,k-w-1,k,k-1);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(P,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(U,2));
  g.setIndex(idx);g.computeVertexNormals();
  if(unique){
   const mesh=new T.Mesh(g,m);mesh.name=m.name;root.add(mesh);return mesh;
  }
  part(m,g);
 }
 function box(m,f,w,h,d,r=.002,x=0,y=0,z=0){
  const g=new RoundedBoxGeometry(w,h,d,1,r);g.translate(x,y,z);g.applyQuaternion(f.q);g.translate(...f());
  part(m,g);
 }
 function wire(m,points,r=.002,detail=6){
  const curve=new T.CatmullRomCurve3(points.map(p=>V(...p)));
  part(m,new T.TubeGeometry(curve,max(4,Math.ceil(points.length*1.42)),r,detail,false));
 }
 function stitch(path,n,rad=.00085){
  const dir=V(),a=V(),b=V(),j=V();
  for(let i=0;i<n;i++){
   a.fromArray(path(i/n));b.fromArray(path((i+.77)/n));dir.subVectors(b,a).normalize();
   j.set(0,0,1);if(abs(j.dot(dir))>.91)j.set(0,1,0);
   const v=V().crossVectors(dir,j).normalize(),w=V().crossVectors(v,dir);
   panel(stitch.material,[0,.24,.76,1],arc(4),(k,t)=>{
    const r=(k>0&&k<1?1:.32)*rad;
    return a.clone().lerp(b,k).addScaledVector(v,cos(t)*r).addScaledVector(w,sin(t)*r).toArray();
   });
  }
 }
 function finish(){
  for(const [m,parts] of batches){
   const geo=mergeGeometries(parts),mesh=new T.Mesh(geo,m);
   mesh.castShadow=mesh.receiveShadow=!m.transparent&&m.isMeshStandardMaterial;
   mesh.name=m.name;root.add(mesh);
   for(const g of parts)g.dispose();
  }
  batches.clear();
 }
 return {panel,wire,box,stitch,finish};
}
const uvTile=(w,h)=>(x,y,u,v)=>[w*u,h*v];
function fibre(patch,m,t,span=1){
 return patch.panel(m,range(21),range(72),t,uvTile(5*span,1.75));
}
function ring(B,m,f,profile,w=1,h=1,segments=52){
 B.panel(m,profile,arc(segments),([r,z],a)=>f(w*r*cos(a),h*r*sin(a),z));
}
// Curved rectangular displays, with tangentially filleted corners.
function screen(B,m,f,w,h,z,r=.008,slope=0,bow=0){
 const shape=range(30).map(t=>(1-cos(PI*t))*.5);
 return B.panel(m,shape,range(28),(v,u)=>{
  const y=(v-.5)*h,dy=max(0,abs(y)-h*.5+r);
  const width=w*.5-r+Math.sqrt(max(0,r*r-dy*dy))+slope*(v-.5);
  return f((2*u-1)*width,y,z-bow*(2*u-1)**2);
 },(v,u)=>[u,v],true);
}
function displayPass(opts){
 // The compositor reserves zero alpha for the cockpit's geometry. Standalone
 // inspections draw to the default framebuffer and need an opaque canvas.
 opts.uniforms.alphaOut={value:0};
 opts.fragmentShader='uniform float alphaOut;'+opts.fragmentShader;
 const material=new T.ShaderMaterial(opts);
 material.onBeforeRender=renderer=>{opts.uniforms.alphaOut.value=renderer.getRenderTarget()?0:1};
 return material;
}
function shell(B,M){
 const {panel,wire,box,stitch}=B;
 // Front clamshell, bounding ridges, heat extraction vanes and parked wipers.
 const skin=(t,u)=>{
  const shoulder=exp(-(((abs(u)-.795)/.192)**2)),spine=exp(-((u/.34)**2));
  return [.331+.989*u,-.392-.194*t**2+.107*shoulder+.028*spine+.049*sin(t*PI),-1.011-1.334*t+.133*u**6];
 };
 panel(M.hood,range(40),range(80,-1,1),skin);
 for(const s of [-1,1]){
  wire(M.poly,range(34).map(t=>add(skin(t,.571*s),0,.002)),.0022);
  for(let i=0;i<4;i++)panel(M.frame,[.24+i*.037,.255+i*.037],range(10,.719,.827),(t,k)=>add(skin(t+.088*k,s*k),0,.004));
 }
 const base=(u,h=0)=>[.33+u*.968,-.226-.039*u**2+h,-1.07+.183*u**2];
 panel(M.poly,range(28,-1,1),[0,1],(u,k)=>lerp(base(u),skin(0,u),k));
 wire(M.black,range(32,-1,1).map(u=>base(u)),.012);
 for(const a of [-.8,-.16]){
  const blade=range(18).map(t=>add(base(a+.61*t),0,-.002-.035*t,-.045));
  wire(M.poly,blade,.007);wire(M.frame,blade.map(p=>add(p,0,.005)),.0023);
  wire(M.poly,[add(blade[0],0,-.04,.042),blade[6],blade[11]],.006);
 }
 // A pillars taper toward the roof. The outside faces carry rubber glazing seals.
 for(const s of [-1,1]){
  const far=s>0,low=far?[1.193,-.271,-.949]:[-.465,-.253,-.844],high=far?[.781,.202,-.351]:[-.346,.183,-.36];
  const edge=(t,k)=>{
   const point=lerp(low,high,t);
   const a=.055-.02*t,d=sin(t*PI);
   return add(point,s*(k*a-.016*d),.008*d+.014*sin(PI*k),.057*k+.032*sin(k*PI)-.016*d);
  };
  fibre(B,M.felt,(t,k)=>edge(t,k));
  const pillar=(t,k)=>add(edge(.031+.81*t,.279+.225*k),-s*.002,0,.005);
  panel(M.carbon,range(27),range(6),pillar,uvTile(.8,11));
  wire(M.frame,range(19).map(t=>pillar(t,0)),.0011);
  wire(M.black,range(25).map(t=>edge(t,0)),.011);
  wire(M.frame,range(25).map(t=>add(edge(t,.077),0,0,.003)),.0037);
  wire(M.poly,range(25).map(t=>edge(t,1)),.009);
  stitch(t=>add(edge(t,.836),0,.001,.003),104,.00044);
  const window=(t,u)=>lerp(edge(t,1),[s*(far?1.185:.541)-s*t*.132,mix(-.249,.185,t),.216],u);
  panel(M.glass,range(20),range(8),window);
  const floor=(u,r)=>add(window(0,u),-s*(.038+.055*smooth(.19,.64,u))*r,-.028*r+.021*sin(PI*r),0);
  panel(M.leather,range(16),range(10),floor,uvTile(1,6));
  wire(M.poly,range(19).map(t=>floor(t,0)),.009);
  stitch(t=>add(floor(t,.781),0,.0008),167,.00049);
  // The A-pillar tweeter is embedded in the triangular leather sail panel.
  const sail=(t,k)=>{
   const p=lerp(edge(.291*t,.64),floor(.167*(1-t),.72),k);
   return add(p,-s*.004*sin(k*PI),-.01*(1-t),.003);
  };
  panel(M.felt,range(20),range(12),sail,uvTile(1,1.3));
  const inset=transform(add(floor(.079,.641),-s*.008,.019,.009),-.41,-s*.758,-s*.077);
  ring(B,M.frame,inset,[[.031,-.031],[.029,-.016],[.026,.001],[.021,.003],[.001,.003]],1,.899,38);
  ring(B,M.brushed,inset,[[.024,.001],[.023,.004],[.021,.004]],1,.899,42);
  panel(M.hole,range(12),range(34,0,TAU),(r,t)=>inset(.021*r*cos(t),.0187*r*sin(t),.0045),
   (r,t)=>[1.3*r*cos(t),1.3*r*sin(t)]);
  const door=(t,k)=>{
   const p=floor(t,1);
   const sculpt=.065*sin(PI*k)+.027*k+.012*exp(-(((k-.072)/.038)**2))+.038*exp(-(((k-.431)/.097)**2));
   return add(p,-s*sculpt,-.614*k,.054*k);
  };
  const strip=(t,k)=>add(door(t,.069+.115*t+.024*sin(1.7*PI*t)+k*.16),-s*(.008+.016*sin(PI*k)));
  panel(M.hide,range(42),range(49),door,uvTile(6,10));
  panel(M.carbon,range(48),range(12),strip,uvTile(3,35));
  // Wrap the handle and the canopy-band into the same rising sweep.
  const ledge=(q,[r,h])=>{
   const t=.04+q*.889,taper=.075+.925*smooth(.0,.173,1-q);
   return add(strip(t,0),-s*(.002+(.004+r*.001)*taper),.001*h*taper);
  };
  panel(M.poly,range(48),[[-5,5],[1,4],[5,-9],[-2,-12]],ledge);
  panel(M.brushed,range(48),[[-6,3],[1,3],[4,1],[5,-1],[4,-4],[1,-5],[-1,-6]],ledge);
  panel(M.silver,range(51),[[2,2.5],[4,1.3],[4.5,.6]],ledge);
  const handle=transform(add(door(.452,.206),-s*.028,.001,.024),0,-s*1.48,-s*.11);
  const ellipse=(r,d,a)=>handle(.119*cos(a)*r,.036*sin(a)*r,d);
  panel(M.poly,[[1,-.06],[1,-.004],[.976,.003],[.84,.005],[0,.006]],range(64,0,TAU),([r,d],a)=>ellipse(r,d,a));
  panel(M.frame,[[.96,.003],[.93,.006],[.86,.007],[.82,.005]],range(64,0,TAU),([r,d],a)=>ellipse(r,d,a));
  panel(M.black,[.84,0],range(64,0,TAU),(r,a)=>ellipse(r,.007,a));
  const pull=(u,a)=>{
   const r=Math.pow(max(0,sin(PI*u)),.43);
   return handle(s*(.186*u-.088),.012*r+.010*r*cos(a)-.002-.015*u,.007+.029*sin(u*PI)+.006*r*sin(a));
  };
  panel(M.brushed,range(30),range(14,0,TAU),pull,uvTile(1,4));
  panel(M.silver,range(26),[.74,.92],(u,t)=>add(pull(u,t),-s*.00015));
  // Perforated speaker diaphragm is seated under a machined rolled lip.
  const woofer=transform(add(door(.289,.596),-s*.051),0,-s*1.41);
  ring(B,M.poly,woofer,[[.09,-.082],[.089,-.006],[.085,-.001],[.07,.001],[0,.001]],1,.97,60);
  ring(B,M.frame,woofer,[[.086,-.004],[.083,.001],[.08,.002],[.074,.001]],1,.97,60);
  ring(B,M.brushed,woofer,[[.081,.001],[.079,.003],[.077,.002]],1,.97,60);
  panel(M.hole,range(14),range(52,0,TAU),(r,t)=>woofer(.076*r*cos(t),.073*r*sin(t),.002+.006*(1-r*r)),
   (r,t)=>[4.5*r*cos(t),4.5*r*sin(t)]);
  const pad=transform(add(door(.637,.46),-s*.026),0,-s*1.541,-.01);
  box(M.leather,pad,.665,.108,.14,.049);
  wire(M.poly,range(32,-.29,.29).map(x=>pad(x,.017,.070)),.0014);
  stitch(t=>pad(.58*(t-.5),.024,.067),87,.00048);
  box(M.frame,pad,.147,.032,.097,.013,-.142,.037,.009);
  for(let i=0;i<3;i++)box(M.poly,pad,.033,.012,.05,.004,-.181+i*.041,.054,.021);
  stitch(t=>add(door(t,.37),-s*.00095),167,.00049);

  const upper=t=>add(window(1,t),0,-.015,0);
  wire(M.felt,range(16).map(upper),.035,9);
  wire(M.poly,range(16).map(t=>add(upper(t),0,-.03)),.009);
  // The kick panel and exterior sill close off the underside at extreme yaw.
  panel(M.poly,range(17),[0,1],(u,r)=>add(door(u,1),-s*.505*r,-.141*r));
  panel(M.poly,range(16),[0,1],(u,r)=>add(window(0,u),s*.151*r,-.044*r));
 }
 const cap=(t,k)=>{
  const x=mix(-.454,1.126,t);
  return [x,.16+.014*(x-.34)**2+.019*sin(k*PI),-.399+.56*k+.073*(x-.341)**2];
 };
 panel(M.felt,range(39),range(22),cap,uvTile(5,12));
 wire(M.poly,range(28).map(t=>cap(t,0)),.009);
 // Subtle brushed inlay on the underside of the roof rail.
 panel(M.frame,range(49),[0,1],(t,k)=>add(cap(t,.019+.009*k),0,-.005));
 stitch(t=>add(cap(t,.035),0,-.001),156);
 for(const x of [-.065,.721]){
  const f=transform([x,.164,-.281],.074);
  box(M.felt,f,.454,.032,.177,.015);
  box(M.leather,f,.404,.026,.115,.013,0,-.008,.016);
 }
}
function mirrors(B,M){
 const {panel,box,wire}=B,parts={};
 function pane(tag,f,w,h,round,slope,depth){
  const mat=new T.MeshBasicMaterial({name:'Rear view | '+tag,color:0x6c899d,side:T.DoubleSide,toneMapped:false});
  const mesh=screen(B,mat,f,w,h,depth,round,slope);
  parts[tag]=mesh;
 }
 const center=transform([.226,.148,-.527],.183,-.174,.018);
 box(M.poly,center,.303,.087,.041,.019);
 box(M.frame,center,.296,.081,.018,.009,0,0,.017);
 box(M.black,center,.293,.078,.013,.006,0,0,.021);
 pane('center',center,.284,.068,.012,.003,.028);
 box(M.frame,center,.059,.024,.019,.005,0,-.037,.009);
 box(M.mint,center,.012,.002,.003,.001,.017,-.042,.024);

 wire(M.poly,[center(0,.015,-.02),[.253,.197,-.591],[.266,.196,-.41]],.014,10);
 box(M.felt,transform([.235,.207,-.435]),.104,.041,.071,.019);
 for(const s of [-1,1]){
  const left=s<0,f=transform([left?-.646:1.312,-.105,-.742],-.055,-s*.372,-s*.052);
  const outline=(t,a)=>{
   const [r,d]=t;
   const u=cos(a),v=sin(a),sx=Math.sign(u)*abs(u)**.72,sy=Math.sign(v)*abs(v)**.78;
   return f((.119*sx-.006*s*sy)*r,(.056*sy-.002*s*sx)*r,d);
  };
  const profile=[[.01,-.121],[.43,-.104],[.77,-.076],[.961,-.041],[1,-.014],[.99,0],[.961,.006],[.896,.008],[.86,.004],[.851,-.006]];
  panel(M.hood,profile.slice(0,7),arc(64),outline);
  panel(M.poly,profile.slice(6),arc(64),outline);
  panel(M.carbon,profile.slice(1,7),range(35,PI+.057,TAU-.067),([r,d],a)=>outline([r*1.009,d],a),uvTile(8,2));
  box(M.poly,f,.208,.084,.034,.017,0,0,-.017);
  pane(left?'left':'right',f,.202,.082,.028,.008,.001);
  const p=left?[-.535,-.279,-.733]:[1.231,-.269,-.742];
  const shoe=transform(p,0,-s*.11);
  box(M.poly,shoe,.068,.042,.107,.018);
  box(M.frame,shoe,.051,.021,.089,.009,0,.011);
  panel(M.poly,range(12),range(8),(v,t)=>{
   const q=left?[-.534,-.222,-.816]:[1.217,-.223,-.911];
   const outer=add(p,s*.019,-.021,.041-.071*v);
   return lerp(add(q,0,.116*v,.074*v),outer,t);
  });
  wire(M.frame,[p,add(p,s*.021,.027,-.021),f(-s*.048,-.049,-.049)],.019,12);
  wire(M.carbon,[add(p,s*.008,0,.017),f(-s*.016,-.048,-.032)],.011,8);
 }
 return parts;
}
// Air register. Each spiral fin ends inside the nested flared throat.
// Dimensional profile is in mm, going from the soft dash pad into the duct.
function vent(B,M,f,side){
 const {panel}=B;
 const turn=(m,points,N=80)=>ring(B,m,f,points.map(([r,z])=>[r*.001,z*.001]),1,1,N);
 turn(M.black,[[69,-80],[69,-16],[67,-4],[64,1],[58,2],[48,-13],[0,-14]]);
 turn(M.hide,[[70,-16],[69,-4],[68,-1],[65,1],[63,0],[61,-3]]);
 turn(M.frame,[[62,-3],[62,1],[60,5],[58,6],[57,6]]);
 turn(M.brushed,[[59,4],[57,8],[53,9],[52,7],[50,1]]);
 turn(M.silver,[[58.5,5],[57.4,7.9],[56.3,8.5]]);
 turn(M.poly,[[52.8,8],[51,8.5],[47,7.5],[46,4],[45,-9],[42,-11]]);
 turn(M.silver,[[48.5,8.4],[48,8.7],[47.5,8.3]]);
 for(let i=0;i<11;i++){
  const vane=(r,b)=>{
   const a=TAU*i/11+side*(r*.51-.27*b);
   const d=.012+.034*r;
   return f(d*cos(a),d*sin(a),.0048-.013*b-.005*sin(PI*r)+.0016*r);
  };
  panel(M.frame,range(9),[0,.067,.18,.56,1],vane);
  panel(M.brushed,range(9),[0,.036],(r,t)=>add(vane(r,t),0,0,.00048));
 }
 turn(M.black,[[14,-13],[15,6],[12,10],[0,10]],48);
 turn(M.brushed,[[14,7],[12,11],[10,12],[7,11]],48);
 turn(M.poly,[[10,11],[10,11.8],[8,12],[0,12.2]],48);
 turn(M.silver,[[6.1,12.2],[5.6,12.7],[5.1,12.2]],48);
 for(let i=0;i<72;i++){
  const a=TAU*i/72;
  panel(M.frame,[.052,.0546],[a,a+.026],(r,t)=>f(r*cos(t),r*sin(t),.008-.29*(r-.0546)));
 }
 // milled actuator in the outer rim
 B.box(M.black,f,.023,.006,.006,.002,0,-.055,.008);
 B.box(M.brushed,f,.019,.004,.005,.0018,0,-.055,.011);
}
function dash(B,M){
 const {panel,box,wire,stitch}=B;
 box(M.black,transform([.327,-.778,-.887]),1.862,.52,.345,.068);
 box(M.felt,transform([.284,-.987,-.431]),1.7,.172,1.483,.038);
 // Continuous section loft from the demister to the waterfall return.
 // The seam depresses into the nappa under the two swollen edges.
 const loft=(u,v)=>{
  const x=.335+u*.864,far=smooth(.24,.9,x),nose=1-smooth(.174,.314,abs(x));
  const crown=.029*exp(-((x-.462)**2)/.036)+.019*exp(-((x+.334)**2)/.008);
  const lip=.136*max(0,v-.835)**1.42;
  const seam=.00175*exp(-(((v-.709)/.018)**2));
  return [x,-.229-.037*u*u-.048*v*v-.012*v+v*crown-.102*nose*v*v-lip-seam,
    -1.075+.173*u*u+(.376-.098*u*u+.021*far)*v-.038*(v**12)-.185*nose*v*v+.046*smooth(.515,.787,x)*v*v];
 };
 const edge=(u,k)=>{
  const a=loft(u,1),y=k*.422;
  return add(a,0,-y,.009*sin(PI*k*4)+.051*k-.015*smooth(.022,.069,k)-.032*sin(PI*k)-.048*smooth(.52,.88,k)+.033*sin(PI*k*1.44));
 };
 const path=range(112,-1,1);
 panel(M.leather,path,[...range(15,0,.662),...range(6,.676,.74),...range(16,.75,1)],loft,uvTile(4.1,18));
 panel(M.hide,path,range(40,0,.554),edge,uvTile(2.6,17));
 panel(M.leather,path,range(20,.554,1),edge,uvTile(2.2,17));
 // A continuous leather glovebox lid with a rolled seam and a recessed release.
 const flap=(t,k)=>{
  const u=.209+.641*t,drop=.289-.072*smooth(.64,.98,t);
  return add(edge(u,drop+.24*k),0,0,.003+.008*sin(PI*k)*sin(PI*t));
 };
 panel(M.hide,range(37),range(14),flap,uvTile(1,6));
 wire(M.poly,range(51).map(t=>flap(t,0)),.002);
 wire(M.poly,range(51).map(t=>flap(t,1)),.0014);
 stitch(t=>add(flap(t,.087),0,0,.00055),95,.00051);
 for(const t of [0,1])wire(M.poly,range(18).map(k=>flap(t,k)),.00165);
 for(const u of [-1,1]){
  panel(M.felt,range(27),[0,1],(k,v)=>add(edge(u,k),0,0,-.15*v),uvTile(1.7,4));
 }
 
 for(const u0 of [-.851,.69]){
  panel(M.hole,range(20,u0-.08,u0+.14),range(10,.32,.51),(u,v)=>add(loft(u,v),0,.0021),uvTile(4,11));
 }
 for(const a of [-.945,-.336,.29]){
  panel(M.black,range(24,a,a+.54),[.105,.203],(u,v)=>add(loft(u,v),0,.0022));
  for(let i=0;i<3;i++)wire(M.poly,range(29,a+.005,a+.535).map(u=>add(loft(u,.121+i*.034),0,.0033)),.00155);
  for(let i=0;i<15;i++)wire(M.frame,[.115,.195].map(v=>add(loft(a+.023+i*.035,v),0,.003)),.0008);
 }
 // A satin blade casts into the recessed carbon waist, then fades into the door.
 for(const s of [-1,1]){
  const sample=t=>(s*mix(.165,s<0?.542:1.18,t)-.335)/.864;
  const fascia=(t,v)=>{
   const taper=.4+.6*smooth(.0,.1,1-t);
   const w=.052+.016*sin(t*PI)+.19*v*taper;
   return add(edge(sample(t),w),0,0,.004+.012*taper*sin(PI*v));
  };
  panel(M.carbon,range(72),range(10),fascia,uvTile(3,s<0?8:28));
  const blade=(t,[k,d])=>add(fascia(t,0),0,k*.001*(.22+.78*smooth(.0,.12,1-t)),.001*d);
  panel(M.black,range(64),[[4,0],[0,3],[-11,1],[-14,-4]],blade);
  panel(M.brushed,range(64),[[1,2],[1,5],[0,7],[-2,7.8],[-5,5],[-6,0]],blade);
  panel(M.silver,range(64),[[.8,5],[.18,7.4],[-.3,7.5]],blade);
  stitch(t=>add(loft(sample(t),.678),0,.00074),s<0?51:158,.00046);
  wire(M.poly,range(58).map(t=>add(loft(sample(t),.708),0,.0009)),.00072);
 }
 vent(B,M,transform([-.338,-.351,-.647],-.32,.423),-1);
 vent(B,M,transform([.716,-.352,-.611],-.201,-.611),1);
 const f=transform([0,-.316,-.784],-.324);
 // A sculpted double curvature hood with a pulled return. No bright outline.
 const arc=spline([[-.239,-.087,0],[-.221,.017,0],[-.188,.069,0],[-.123,.089,0],[-.057,.12,0],[0,.129,0],[.057,.12,0],[.123,.089,0],[.188,.069,0],[.221,.017,0],[.239,-.087,0]]);
 const cowl=(t,k)=>{
  const [x,y]=arc(t);
  return f(x*(1+.036*k),y-.162*k*k+.011*sin(PI*k),.131-.31*k-.028*cos(t*TAU));
 };
 panel(M.leather,range(96),range(19),cowl,uvTile(3.6,8));
 const fold=(t,a)=>{
  const [x,y]=arc(t);
  return f(x*(1-.041*(1-cos(a))),y-.009*(1-cos(a)),.131-.028*cos(t*TAU)+.010*sin(a));
 };
 panel(M.leather,range(96),range(12,0,2.06),fold,uvTile(.35,8));
 panel(M.felt,range(96),[2.06,2.28,2.65,PI],fold,uvTile(.2,8));
 wire(M.hide,range(89).map(t=>fold(t,.31)),.00135,8);
 stitch(t=>add(fold(.043+.914*t,1.25),0,.00026,.00029),109,.00056);
 panel(M.felt,range(96),range(7),(t,v)=>{
  const [x,y]=arc(t);
  return lerp(fold(t,PI),f(x*.917,y-.024,.043),v);
 },uvTile(1,8));
 box(M.black,f,.446,.213,.098,.042,0,-.018,-.017);
 box(M.frame,f,.431,.166,.031,.014,0,-.003,.021);
 box(M.poly,f,.422,.16,.019,.009,0,-.003,.034);

 // Passenger display and two knurled climate knobs on the centre stack.
 const nav=transform([.432,-.336,-.636],-.319,-.53);
 box(M.black,nav,.374,.364,.132,.016,0,-.082,-.075);
 box(M.carbon,nav,.376,.354,.079,.012,0,-.076,-.032);
 box(M.frame,nav,.357,.369,.061,.026,0,-.067,-.021);
 box(M.poly,nav,.348,.358,.052,.023,0,-.067,-.011);
 box(M.frame,nav,.324,.08,.034,.015,0,-.116,.003);
 box(M.leather,nav,.373,.189,.114,.026,0,0,-.039);
 box(M.brushed,nav,.359,.163,.025,.012,0,0,.016);
 box(M.frame,nav,.356,.16,.028,.012,0,0,.018);
 box(M.black,nav,.351,.155,.016,.004,0,0,.029);

 for(const x of [-.129,.129]){
  const knob=transform(nav(x,-.117,.018),-.25,-.382);
  ring(B,M.black,knob,[[.037,-.016],[.036,.019],[.002,.02]]);
  ring(B,M.brushed,knob,[[.035,.011],[.033,.027],[.028,.029],[.025,.024]]);
  ring(B,M.poly,knob,[[.026,.025],[.001,.025]]);
  ring(B,M.silver,knob,[[.023,.026],[.021,.026]]);
  const temp=raster(192,112,(ctx,w,h)=>{
   ctx.fillStyle='#0d1117';ctx.fillRect(0,0,w,h);
   ctx.textAlign='center';ctx.fillStyle='#ecf8ff';ctx.font='bold 78px Arial';
   ctx.fillText(x<0?'20°':'21°',w*.5,87);
  });
  const tempMat=new T.MeshBasicMaterial({name:'Climate dial',map:temp,side:T.DoubleSide,toneMapped:false});
  screen(B,tempMat,knob,.032,.021,.0263,.005);
  box(M.trim,knob,.002,.008,.003,.0008,0,.021,.027);
  for(let n=0;n<15;n++){
   const t=.171+n*(TAU-.35)/14;
   panel(n<11?M.brushed:M.orange,[.037,.0395],[0,.025],(r,v)=>knob(r*sin(t+v),-r*cos(t+v),.011));
  }
  for(let i=0;i<42;i++){
   const a=i*TAU/42;
   panel(M.frame,[0,.053],[.013,.026],(k,z)=>knob(.034*cos(a+k),.034*sin(a+k),z));
  }
 }
 for(let i=0;i<5;i++){
  const x=.037*(i-2);
  box(M.black,nav,.036,.044,.028,.006,x,-.117,.021);
  box(i===2?M.orange:M.frame,nav,.031,.032,.026,.005,x,-.114,.026);
  box(M.brushed,nav,.029,.003,.006,.001,x,-.127,.038);
  if(i===2){
   wire(M.silver,[nav(x-.008,-.118,.039),nav(x,-.104,.039),nav(x+.008,-.118,.039),nav(x-.008,-.118,.039)],.0011,6);
  }else box(i===1?M.mint:M.brushed,nav,.012,.002,.002,.0006,x,-.115,.039);
 }
 // A separate engraved plaque on the passenger-side rib.
 const script=raster(1024,164,(c,w,h)=>{
  c.fillStyle='#191e21';c.fillRect(0,0,w,h);
  c.fillStyle='#d8d8d5';c.font='bold italic 91px Arial';c.fillText('A U R O R A',25,111,666);
  c.fillStyle='#cbb690';c.font='bold italic 119px Arial';c.fillText('V12',762,125);
 });
 const badge=new T.MeshStandardMaterial({name:'V12 inlay',map:script,roughness:.34,metalness:.29,side:T.DoubleSide});
 const plaque=transform(add(flap(.615,.543),0,0,.011),.027,-.148);
 box(M.frame,plaque,.162,.028,.024,.004,0,0,-.006);
 box(M.brushed,plaque,.153,.026,.005,.002,0,0,.004);
 screen(B,badge,plaque,.149,.023,.0069,.002);
 for(const s of [-1,1]){
  const bar=(t,r)=>nav(s*(.182+.007*sin(t*PI)+.003*r),.059-.284*t,.003-.052*r);
  panel(M.carbon,range(15),range(4),bar,uvTile(1.8,6));
  wire(M.brushed,range(13).map(t=>bar(t,0)),.0037);
 }
 box(M.poly,nav,.303,.062,.047,.014,0,-.191,.004);
 for(let i=0;i<5;i++)box(M.brushed,nav,.041,.014,.043,.006,.056*(i-2),-.186,.036);
 return {f,nav};
}
// The sapphire, chapter ring, pointer and brass collet sit at separate depths.
// Light reflected by both instrument lenses comes from the same live probe
// as the windscreen-side rails, with a restricted aperture under the hood.
function crystal(opts,lens){
 Object.assign(opts.uniforms,lens);
 opts.vertexShader=`varying vec2 st; varying vec3 ray;
 void main(){
  st=uv;
  vec3 N=normalize(normalMatrix*normal);
  vec4 p=modelViewMatrix*vec4(position,1.);
  ray=reflect(normalize(p.xyz),N)*mat3(viewMatrix);
  gl_Position=projectionMatrix*p;
 }`;
 opts.fragmentShader=`
 varying vec2 st; varying vec3 ray;
 uniform samplerCube reflection;
 uniform mat3 orientation;
 uniform vec3 env;
 vec3 coated(vec3 c,float curvature){
  vec3 r=normalize(ray+vec3((st-.5)*curvature,0.));
  float opening=smoothstep(.07,.56,abs(r.x)+.43*r.y);
  vec3 sky=textureLod(reflection,orientation*r,1.85).rgb;
  float band=1.-smoothstep(0.,.28,abs(r.x+.53*r.y+.29));
  float strip=smoothstep(.0,.07,r.y-.18*r.x+.12);
  float fall=pow(1.-abs(r.z),2.);
  vec3 flare=min(sky,vec3(1.7))*((.018+fall*.17)*opening+.007);
  flare+=env*(.016*band+.011*strip)+vec3(.002,.003,.005)*strip;
  return c+flare;
 }
 `+opts.fragmentShader;
 return displayPass(opts);
}
function cluster(B,M,f,lens){
 const ivory='#fff8ea',brass='#e5c293';
 const atlas=raster(1280,160,c=>{
  c.fillStyle='black';c.fillRect(0,0,1280,160);
  c.fillStyle='white';c.textAlign='center';c.font='600 170px Barlow, Arial';
  for(let i=0;i<10;i++)c.fillText(i,64+128*i,140);
 });
 const face=raster(1024,416,(c,w,h)=>{
  const label=(text,x,y,px,col=ivory,weight=600)=>{
   c.fillStyle=col;c.font=weight+' '+px+'px Barlow, Arial';c.textAlign='center';c.fillText(text,x,y);
  };
  const gr=c.createLinearGradient(0,0,0,h);
  gr.addColorStop(0,'#11191d');gr.addColorStop(.54,'#070b10');gr.addColorStop(1,'#141419');
  c.fillStyle=gr;c.fillRect(0,0,w,h);
  label('K M / H',160,270,25,'#dfd5c7');
  label('G E A R',849,270,24,'#dfd5c7');
  label('ERS',133,314,22,'#ddc292');
  label('%',247,314,22,'#ddc292');
  c.fillStyle='#555458';c.fillRect(776,299,125,2);
  label('A U R O R A',837,339,19,brass);
  for(const s of [-1,1]){
   let x=512+s*355;
   c.strokeStyle='#635b4d';c.lineWidth=2;
   c.beginPath();c.moveTo(x-72,92);c.lineTo(x+72,92);c.stroke();
  }
 },false);
 const u={face:{value:face},atlas:{value:atlas},live:{value:new T.Vector4()},boost:{value:0}};
 const material=crystal({name:'ATELIER telemetry',side:T.DoubleSide,toneMapped:false,uniforms:u,
  fragmentShader:`uniform sampler2D face,atlas;uniform vec4 live;uniform float boost;
  float number(vec2 p,vec2 size,float value,float places){
   p=p/size;
   float x=p.x+places*.5;
   float ix=floor(x);
   if(abs(p.y)>.5||ix<0.||ix>=places)return 0.;
   float place=places-ix-1.;
   float digit=floor(value/(place>1.5?100.:place>.5?10.:1.));
   float u=.5+(fract(x)-.5)*.832;
   vec2 uv=vec2((mod(digit,10.)+u)*.1,.5-p.y);
   return textureLod(atlas,uv,.68).r;
  }
  float digits(vec2 p,vec2 size,float value){
   return number(p,size,value,value>=100.?3.:value>=10.?2.:1.);
  }
  void main(){
   vec2 p=vec2(st.x,1.-st.y)*vec2(1024.,416.);
   vec3 c=texture2D(face,st).rgb,ivory=vec3(1.,.935,.83);
   c=mix(c,ivory*1.14,digits(p-vec2(155.,170.),vec2(53.,149.),live.x));
   c=mix(c,mix(ivory,vec3(1.55,.14,.045),smoothstep(.958,.996,live.z)),number(p-vec2(851.,170.),vec2(92.,163.),live.y,1.));
   c+=ivory*digits(p-vec2(197.,305.),vec2(18.,36.),live.w);
   float e=(p.x-112.)/148.;
   if(abs(p.y-335.)<3.&&e>=0.&&e<=1.)c+=mix(vec3(.86,.57,.26),ivory,boost)*mix(.07,.92,step(e,live.w));
   gl_FragColor=vec4(coated(c,.065),alphaOut);
  }`},lens);
 screen(B,material,f,.406,.146,.0445,.011);
 const dial=(r,z,a)=>f(r*cos(a),.006+r*sin(a),z);
 const bezel=(m,row)=>B.panel(m,row,arc(132),([r,z],t)=>dial(.001*r,.001*z,t));
 bezel(M.black,[[104,20],[104,48],[102,52],[0,52]]);
 bezel(M.frame,[[103,47],[102,54],[99,61],[96,64],[94,64]]);
 bezel(M.brushed,[[101,56],[99.5,60],[98,62],[96,64],[94,63],[92,61]]);
 bezel(M.silver,[[97,63.2],[96.4,64.1],[95.6,64.3],[95,64]]);
 bezel(M.poly,[[94,63],[93,64],[90.5,64],[88,58],[86,55]]);
 bezel(M.silver,[[89,60.4],[88.5,59.8],[87.8,58.1]]);
 const start=PI*1.232,sweep=PI*1.464;
 const plate=raster(1024,1024,(c,w,h)=>{
  c.translate(512,512);
  const disc=c.createRadialGradient(0,-130,33,0,-23,524);
  disc.addColorStop(0,'#373638');disc.addColorStop(.51,'#191b20');disc.addColorStop(.91,'#111316');disc.addColorStop(1,'#050608');
  c.fillStyle=disc;c.fillRect(-512,-512,w,h);
  const arc=(r,a,b,cx,width)=>{
   c.beginPath();c.arc(0,0,r,a,b);c.lineWidth=width;c.strokeStyle=cx;c.stroke();
  };
  for(let r=18;r<410;r+=4)arc(r,0,TAU,'#ccc1ad18',1.3);
  arc(493,-start,sweep-start,'#cbb28f',3);
  arc(283,0,TAU,'#595551',2);
  arc(275,0,TAU,'#0a0a0c',6);
  arc(471,sweep*.88-start,sweep-start,'#971f13',46);
  c.textAlign='center';c.textBaseline='middle';
  for(let i=0;i<=90;i++){
   const a=sweep*i/90-start,major=i%10===0,mid=i%5===0;
   c.save();c.rotate(a);
   c.fillStyle=i>=80?'#ffdbb1':major?ivory:mid?brass:'#bbb8ae';
   c.fillRect(major?408:mid?436:455,major?-6:-3,major?78:mid?50:31,major?12:6);
   c.restore();
   if(major){
    c.font='600 94px Barlow, Arial';c.fillStyle=i>=80?'#ff5531':ivory;
    c.fillText(i/10,352*cos(a),352*sin(a));
   }
  }
  c.fillStyle=brass;c.font='italic 600 76px Barlow, Arial';c.fillText('V12',0,-162);
  c.font='600 43px Barlow, Arial';c.fillStyle=ivory;c.fillText('RPM',0,148);
  c.font='600 37px Barlow, Arial';c.fillStyle='#cabb9c';c.fillText('× 1000',0,201);
 },false);
 const v={plate:{value:plate},pointer:{value:new T.Vector2()}};
 const enamel=crystal({name:'Sapphire · 9000',side:T.DoubleSide,toneMapped:false,uniforms:v,
  fragmentShader:`uniform sampler2D plate;uniform vec2 pointer;
  void main(){
   vec3 base=texture2D(plate,st).rgb;
   float b=length(st-.5);
   vec3 c=base*(.9-.37*smoothstep(.42,.506,b));
   // Optical depth between the hand, its enamel dial and the crystal.
   vec2 p=st-.5-vec2(.009,-.016);
   float along=dot(p,pointer);
   float clearance=abs(dot(p,vec2(-pointer.y,pointer.x)));
   float occlusion=(1.-smoothstep(.001,.030,clearance))*smoothstep(-.12,-.08,along)*(1.-smoothstep(.45,.48,along));
   vec2 r=normalize(st-.5+vec2(.00001));
   float sunray=pow(abs(dot(r,normalize(vec2(.53,.79)+ray.xy*.64))),9.);
   c=c*(1.-.68*occlusion)+vec3(.019,.017,.015)*sunray;
   gl_FragColor=vec4(coated(c,.31),alphaOut);
  }`},lens);
 B.panel(enamel,[0,.55,.91,1],arc(128),(r,a)=>dial(.089*r,.056+.0016*(1-r*r),a),
  (r,a)=>[.5+.50*r*cos(a),.5+.50*r*sin(a)],true);
 // The centre cap and needle use independent depth, producing real parallax.
 const blade=new T.MeshStandardMaterial({color:0xeb3414,emissive:0xfc2e08,emissiveIntensity:.84,roughness:.28,metalness:.35,side:T.DoubleSide});
 blade.name='Vermilion pointer';
 const needle=B.panel(blade,[-.018,0,.067,.083],[-1,0,1],(r,t)=>[r,t*(.0031-.021*r),.0012*(1-abs(t))],null,true);
 // Raised, satin-finished baton indices backing each luminous marking.
 for(let i=0;i<=9;i++){
  const a=start-sweep*i/9;
  B.panel(M.brushed,[.071,.072,.085,.0865],[-1,-.68,.68,1],(r,t)=>{
   const p=dial(r,.0575-.00072*abs(t),a);
   return add(p,-.0017*t*sin(a),.0017*t*cos(a));
  });
  B.panel(i>=8?M.orange:M.mint,[.072,.085],[-1,1],(r,t)=>add(dial(r,.0576,a),-.00088*t*sin(a),.00088*t*cos(a)));
 }
 const axis=V(0,0,1);
 needle.position.set(...f(0,.006,.06));
 bezel(M.frame,[[14,59],[14,63],[12,66],[0,66]]);
 bezel(M.silver,[[12,66],[11,67],[9,67],[8.5,66]]);
 bezel(M.poly,[[9,66],[8,67],[0,67.8]]);
 return a=>{
  const angle=start-sweep*a.rpm;
  needle.quaternion.setFromAxisAngle(axis,angle).premultiply(f.q);
  v.pointer.value.set(cos(angle),sin(angle));
  u.live.value.set(Math.round(a.speed*3.6),a.gear,a.rpm,Math.round(100*a.energy));u.boost.value=+!!a.boost;
 };
}
function navigation(B,nav,lens){
 const track=new Track(),tex=raster(864,384,null,false);
 if(tex){tex.generateMipmaps=false;tex.minFilter=T.LinearFilter;tex.anisotropy=1}
 const material=crystal({name:'Atlas / route',side:T.DoubleSide,toneMapped:false,
  uniforms:{paper:{value:tex}},fragmentShader:`uniform sampler2D paper;
    void main(){gl_FragColor=vec4(coated(texture2D(paper,st).rgb,.105),alphaOut);}`},lens);
 screen(B,material,nav,.342,.144,.038,.005,.0);
 if(!tex)return ()=>{};
 const c=tex.image.getContext('2d');c.scale(1.5,1.5);
 // Reuse one cached relief engraving. Its contour lines are decorative.
 // The highlighted route, turn call and finish distance all use Track data.
 const paper=raster(648,648,(g,w,h)=>{
  g.fillStyle='#0f1317';g.fillRect(0,0,w,h);
  for(let i=-17;i<73;i++){
   const y=i*12;
   g.beginPath();
   for(let x=0;x<=w+4;x+=5){
    const v=y+44*sin(y*.011+x*.018)+27*sin(x*.046-y*.013)+31*cos(x*.009+y*.007)+12*sin(x*.016+sin(y*.018)*2);
    g.lineTo(x,v);
   }
   g.lineWidth=i%5===0?1.35:.8;g.strokeStyle=i%5===0?'#605749':'#323334';g.stroke();
  }
  g.fillStyle='#545154';
  for(let y=0;y<h;y+=64)for(let x=0;x<w;x+=64){
   g.fillRect(x-3,y,7,1);g.fillRect(x,y-3,1,7);
  }
 }).image;
 const label=(s,x,y,px,color,align='left')=>{
  c.fillStyle=color;c.font='600 '+px+'px Barlow, Arial';c.textAlign=align;c.fillText(s,x,y);
 };
 let at=-Infinity,clock=1,sector=0;
 return (dt,a)=>{
  clock+=dt;
  const stage=min(5,1+(a.splits?.length||0));
  if(clock<.115&&abs(a.s-at)<12&&sector===stage)return;
  if(a.s===at&&stage===sector&&a.speed<.1)return;
  at=a.s;clock=0;sector=stage;
  const f=track.at(at),next=preview(track,at,a.speed);
  c.fillStyle='#0f1317';c.fillRect(0,0,576,256);
  c.save();c.translate(166,128);c.rotate(-.735-Math.atan2(f.t.x,-f.t.z));
  c.drawImage(paper,-324+33*sin(at*.005),-324+48*sin(at*.0051));c.restore();
  const trace=range(80,-116,345).map(d=>{
   const q=track.at(at+d).p.clone().sub(f.p);
   return [166+q.dot(f.r)*1.48,183-q.dot(f.t)*.704];
  });
  c.save();c.beginPath();c.rect(0,0,324,256);c.clip();
  for(const [width,color] of [[41,'#040509'],[25,'#655f58'],[22,'#202124'],[6,'#caa777']]){
   c.beginPath();c.lineWidth=width;c.strokeStyle=color;trace.forEach(p=>c.lineTo(...p));c.stroke();
  }
  c.beginPath();c.lineWidth=4;c.strokeStyle='#d4cbb9';c.setLineDash([6,10]);
  trace.slice(0,20).forEach(p=>c.lineTo(...p));c.stroke();c.setLineDash([]);
  if(abs(next.k)>.0017){
   const q=trace[min(79,Math.round((next.dist+116)/5.7625))];
   c.fillStyle='#fff7e9';c.beginPath();c.arc(q[0],q[1],10,0,TAU);c.fill();
  }
  c.restore();
  const x=166+(a.x||0)*1.48;
  const pulse=c.createRadialGradient(x,185,9,x,185,86);
  pulse.addColorStop(0,'#e1b87533');pulse.addColorStop(1,'#e1b87500');
  c.fillStyle=pulse;c.fillRect(x-87,98,174,174);
  c.strokeStyle='#e5c597';c.lineWidth=1.4;c.beginPath();c.arc(x,191,42,0,TAU);c.stroke();
  c.fillStyle='#ca8d43';c.beginPath();c.moveTo(x,158);c.lineTo(x-21,211);c.lineTo(x,203);c.lineTo(x+21,211);c.closePath();c.fill();
  c.strokeStyle='white';c.lineWidth=3;c.stroke();
  c.fillStyle='#0a0e13';c.beginPath();c.moveTo(331,0);c.lineTo(576,0);c.lineTo(576,256);c.lineTo(288,256);c.fill();
  c.strokeStyle='#817358';c.lineWidth=2;c.beginPath();c.moveTo(331,0);c.lineTo(288,256);c.stroke();
  const ivory='#fcf5e4',brass='#e5bf8d';
  const arrive=(max(0,track.length-at)*.001).toFixed(2);
  label('S E C T O R    0'+stage,349,52,19,brass);
  label(arrive,341,123,58,ivory);
  label('km',478,123,25,'#c6bfae');
  c.fillStyle='#33312e';c.fillRect(341,148,182,2);
  c.fillStyle='#d8bd94';c.fillRect(341,148,182*clamp(at/track.length),2);
  const turn=abs(next.k)<.0017?0:Math.sign(next.k);
  label(turn?next.dist+' m':'Straight',389,209,32,ivory);
  c.save();c.translate(353,193);
  c.lineWidth=3.5;c.strokeStyle=brass;c.lineJoin='round';c.lineCap='round';
  c.beginPath();c.moveTo(-turn*9,19);
  if(turn){
   c.lineTo(-turn*9,5);c.quadraticCurveTo(-turn*9,-6,turn*2,-6);
   c.lineTo(turn*14,-6);c.moveTo(turn*5,-15);c.lineTo(turn*14,-6);c.lineTo(turn*5,3);
  }else{
   c.lineTo(0,-15);c.moveTo(-9,-6);c.lineTo(0,-15);c.lineTo(9,-6);
  }
  c.stroke();c.restore();
  tex.needsUpdate=true;
 };
}
export function makeCabin(){
 const root=new T.Group();root.name='ATELIER V12 · cockpit';
 const B=shop(root),M=finishes();B.stitch.material=M.stitch;
 shell(B,M);root.userData.mirrors=mirrors(B,M);
 const {f,nav}=dash(B,M);
 const lens=root.userData.lens={reflection:{value:null},orientation:{value:new T.Matrix3()},env:{value:V(.46,.55,.73)}};
 const telemetry=cluster(B,M,f,lens),route=navigation(B,nav,lens);
 B.finish();
 root.userData.update=(dt,a)=>{
  telemetry(a);route(dt,a);
 };
 root.userData.update(0,{speed:0,rpm:.11,gear:1,energy:1,s:0,x:0,splits:[]});
 return root;
}
