import * as T from 'three';
import {extend} from './light.js';
import {wheelBake} from './wheel-bake.js';

// Geometry is drawn in millimetres in the plane of the steering wheel.
// +Z points towards the driver's chest. The steering column sets the rake.
const V=(...a)=>new T.Vector3(...a),Y=V(0,1,0),X=V(1,0,0),Z=V(0,0,1);
const {PI,sin,cos,abs,exp,min,max}=Math,TAU=2*PI;
const clamp=x=>min(1,max(0,x)),mix=(a,b,t)=>a+(b-a)*t;
const steps=(n,a=0,b=1)=>Array.from({length:n+1},(_,i)=>mix(a,b,i/n));
const colorTable=new Map();
function color(c){
 if(typeof c!=='number')return c;
 if(!colorTable.has(c))colorTable.set(c,new T.Color(c));
 return colorTable.get(c);
}
const tint=(c,a)=>color(c).clone().multiplyScalar(a);
const carbon=0x403f3e,graphite=0x484747,ink=0x111115,alloy=0xaaa7a1;
const champagne=0xbd9e77,thread=0x836453,porcelain=0xfff6e5;
function profile(rows,t){
 const n=rows.length-1,u=clamp(t)*n,i=min(n-1,Math.floor(u)),q=u-i;
 const a=rows[max(i-1,0)],b=rows[i],c=rows[i+1],d=rows[min(i+2,n)];
 return b.map((x,k)=>x+.5*q*(c[k]-a[k]+q*(2*a[k]-5*x+4*c[k]-d[k]+q*(3*(x-c[k])+d[k]-a[k]))));
}

// Periodic microrelief. Map and tangent-space normal map share a height
// field so the nap, knit loops and individual tows catch light together.
function grain(name){
 let seed=67721;
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 const N=256,h=new Float32Array(N*N),diffuse=new Uint8Array(N*N*4),normal=new Uint8Array(N*N*4);
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
  const q=i+j*N;
  let z=0,l=0;
  if(name==='Twill'){
   const x=i/8,y=j/8,fx=x%1,fy=y%1;
   const over=((Math.floor(x)+Math.floor(y))%4)<2;
   const u=over?fx:fy,v=over?fy:fx;
   z=sin(u*PI)**.35*(.87+.08*cos(PI*v)+.05*sin(TAU*7*u));
   l=.24+(over?.59:.29)*z+.083*rand();
  }else if(name==='Brush'){
   z=.69*Math.sin(j*27.317)+.22*Math.sin(j*38.5143)+.09*rand();
   l=.93+z*.053;
  }else if(name==='Glove'){
   const x=i/8,y=j/8;
   const nap=.69*rand()+.14*rand()+.04*sin(TAU*x+1.77*cos(PI*y))+.08*cos(TAU*y);
   z=nap+.14*sin(TAU*j/64+sin(TAU*i/32));
   l=.57+.42*z+.21*(rand()-.5);
  }else{
   const row=j>>4,dx=(i+(row%2)*8)%16-8,dy=j%16-8;
   const cavity=clamp(1.29-.103*(dx*dx+dy*dy));
   z=rand()*.44+.135*sin(TAU*i/8+3*sin(TAU*j/32))+.08*cos(TAU*j/32)-cavity;
   l=(.57+.27*rand()+.21*z)*(1.-.61*cavity);
  }
  h[q]=z;
  diffuse[4*q]=diffuse[4*q+1]=diffuse[4*q+2]=255*clamp(l);
  diffuse[4*q+3]=255;
 }
 const height=(x,y)=>h[(N+x)%N+N*((N+y)%N)];
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
  const p=4*(i+j*N);
  const a=height(i-1,j)-height(i+1,j),b=height(i,j-1)-height(i,j+1);
  const k=127/Math.sqrt(1+a*a+b*b);
  normal.set([128+k*a,128+k*b,128+k,255],p);
 }
 function make(bytes){
  const t=new T.DataTexture(bytes,N,N);t.name=name;t.generateMipmaps=true;t.anisotropy=8;
  t.wrapS=t.wrapT=T.RepeatWrapping;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.needsUpdate=true;
  return t;
 }
 return {map:make(diffuse),normalMap:make(normal)};
}

const labels=['A U R O R A','−','+','MAP','BOOST','TC','ERS','ABS','V12','GT'];
function lettering(){
 const cv=document.createElement('canvas');cv.width=1024;cv.height=1024;
 const ctx=cv.getContext('2d');
 ctx.fillStyle='white';ctx.textAlign='center';ctx.textBaseline='middle';
 labels.forEach((s,i)=>{
  const x=(i%2)*512+256,y=(i>>1)*200+104;
  ctx.font=i===0?'500 150px "Helvetica Neue", Arial, sans-serif':'600 150px "Helvetica Neue", Arial, sans-serif';
  ctx.save();ctx.translate(x,y);ctx.scale(462/ctx.measureText(s).width,1);ctx.fillText(s,0,0);ctx.restore();
 });
 const t=new T.CanvasTexture(cv);t.anisotropy=8;return t;
}
function finishes(){
 const physical=(name,roughness,metalness=0,map=null,relief=.46)=>new T.MeshStandardMaterial({
  name,roughness,metalness,side:T.DoubleSide,vertexColors:true,...map,normalScale:new T.Vector2(relief,relief)
 });
 const letter=lettering();
 // A broad grazing lobe from standing fibres. Keep its energy tied to
 // incident light rather than an emissive rim under all conditions.
 const glove=physical('Brushed microsuede',.79,.012,grain('Glove'),.69);
 extend(glove,'suede-nap',s=>{
  s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>',`
   #include <lights_fragment_end>
   float graze = 1.-saturate(dot(normal,normalize(vViewPosition)));
   reflectedLight.indirectDiffuse *= 1.16+1.9*graze*graze;
   reflectedLight.directDiffuse *= 1.+.62*graze*graze;
  `);
 });
 const fiber=physical('Satin resin / 2×2 twill',.405,.26,grain('Twill'),.17);
 fiber.envMapIntensity=.525;
 const metal=physical('Bead blasted titanium',.284,.76,grain('Brush'),.055);
 metal.envMapIntensity=.91;
 return {
  weave:fiber,
  hide:physical('Perforated leather',.53,.013,grain('Suede'),.66),
  textile:glove,
  frame:metal,
  trim:physical('Soft touch',.51,.09),
  paint:physical('Ceramic inlay',.372,.08),
  print:new T.MeshStandardMaterial({name:'Ivory lettering',map:letter,vertexColors:true,
   alphaTest:.39,roughness:.48,metalness:.067,side:T.DoubleSide}),
  rev:new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
 };
}

// Bake is local to this assembly. Blackened seams and the contact between
// glove and rim stay stable even at low sun angles. No extra texture
// fetches, passes or screen-resolution dependence.
function shadowDetail(root,mats){
 const solids=new Set();
 root.traverse(o=>{
  if(!o.isMesh||o.material===mats.print||o.material===mats.rev)return;
  const g=o.geometry,count=g.attributes.position.count,raw=atob(wheelBake[o.name]||'');
  const visibility=new Uint8Array(count);
  if(raw.length!==count)visibility.fill(255); // unbaked during modelling
  else for(let i=0;i<count;i++)visibility[i]=raw.charCodeAt(i);
  g.setAttribute('wheelSky',new T.BufferAttribute(visibility,1,true));
  solids.add(o.material);
 });
 for(const m of solids)extend(m,'wheel-local-ao',s=>{
  s.vertexShader='attribute float wheelSky;varying float vWheelSky;\n'+s.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nvWheelSky=wheelSky;');
  s.fragmentShader='varying float vWheelSky;\n'+s.fragmentShader.replace('#include <aomap_fragment>',`
   #include <aomap_fragment>
   reflectedLight.indirectDiffuse*=vWheelSky;
   reflectedLight.indirectSpecular*=vWheelSky;
   reflectedLight.directDiffuse*=mix(.59,1.,vWheelSky);
  `);
 });
}

// Batch detail by surface finish. Smooth-contour lofts share indexed vertices,
// keeping the stitched leather and seam details independent of draw count.
class Shell{
 constructor(parent,mats){this.parent=parent;this.mats=mats;this.surfaces={}}
 grid(key,U,W,point,c,uv=null){
  const g=this.surfaces[key]??={p:[],uv:[],c:[],i:[]};
  const stride=W.length;
  for(let i=0;i<U.length;i++)for(let j=0;j<stride;j++){
   const u=U[i],w=W[j],a=point(u,w),k=g.p.length/3;
   const rgb=color(typeof c==='function'?c(u,w):c);
   if(this.clock)a.applyAxisAngle(Z,this.clock);
   g.p.push(a.x,a.y+(this.lift||0),a.z);g.c.push(rgb.r,rgb.g,rgb.b);
   if(uv)g.uv.push(...uv(u,w,a));
   else if(key==='weave')g.uv.push((a.x+a.y)*.017,(a.y-a.x)*.017);
   else g.uv.push(a.x/37,a.y/37);
   if(i&&j)g.i.push(k-stride-1,k-1,k,k-stride-1,k,k-stride);
  }
 }
 rod(a,b,r,c,key='trim',sides=5){
  const n=b.clone().sub(a).normalize(),x=V().crossVectors(n,abs(n.z)>.89?Y:Z).normalize(),y=V().crossVectors(n,x);
  this.grid(key,[a,b],steps(sides,0,TAU),(p,t)=>p.clone().addScaledVector(x,r*cos(t)).addScaledVector(y,r*sin(t)),c);
 }
 lathe(key,x,y,z,rings,c,n=40,phi=0){
  this.grid(key,rings,steps(n,phi,phi+TAU),([r,d],a)=>V(x+r*cos(a),y+r*sin(a),z+d),c);
 }
 bezel(x,y,z,r,key,c,depth=2,n=32){
  this.lathe(key,x,y,z,[[r,-depth],[r,0],[r*.96,.44],[r*.85,.56],[.001,.56]],c,n);
 }
 // Rounded convex panels with a chamfered perimeter and a slightly domed face.
 shell(key,boundary,z,depth,c,r=3,bevel=.05,dome=0){
  const sides=boundary.length;
  const corners=boundary.map(a=>V(a[0],a[1],0));
  const center=corners.reduce((a,b)=>a.add(b),V()).divideScalar(sides),path=[];
  corners.forEach((p,i)=>{
   const edge=k=>{
    const dir=corners[(i+k+sides)%sides].clone().sub(p);
    return p.clone().addScaledVector(dir,min(.35,r/dir.length()));
   };
   const a=edge(-1),b=edge(1);
   for(const t of steps(r<1?1:5))path.push(a.clone().lerp(p,t).lerp(p.clone().lerp(b,t),t));
  });
  path.push(path[0]);
  const rings=[[.974,z-depth],[1,z-depth*.67],[1,z-depth*.27],[1-bevel*.36,z-depth*.07],[1-bevel,z],[.43,z+dome*.86],[.001,z+dome]];
  this.grid(key,rings,path,([k,h],p)=>center.clone().lerp(p,k).setZ(h),([k,h])=>tint(c,h<z-depth*.25?.62:1));
 }
 text(str,x,y,z,width,height,c=porcelain){
  const i=labels.indexOf(str);
  this.grid('print',[0,1],[0,1],(u,v)=>V(x+(u-.5)*width,y+(v-.5)*height,z),c,
   (u,v)=>[(u+i%2)*.5,1-((i>>1)+1-v)*200/1024]);
 }
 finish(){
  for(const [key,b] of Object.entries(this.surfaces)){
   const g=new T.BufferGeometry();
   for(const [name,data,n] of [['position',b.p,3],['color',b.c,3],['uv',b.uv,2]])g.setAttribute(name,new T.Float32BufferAttribute(data,n));
   g.setIndex(b.i);g.computeVertexNormals();
   b.position=g.attributes.position;
   // Articulation keeps the position attribute, never the source arrays.
   b.p=b.uv=b.c=b.i=null;
   const mesh=new T.Mesh(g,this.mats[key]);mesh.name=this.parent.name+' · '+key;
   // Only the broad grip and glove panels need to cast onto the dash.
   // Tiny fasteners and narrow bezel highlights fall below the shadow texel.
   mesh.castShadow=key==='hide'||key==='textile'||key==='weave';
   mesh.receiveShadow=mesh.castShadow||key==='trim'||key==='frame';
   this.parent.add(mesh);
  }
 }
}

// A continuous racing yoke. Its lower carbon crossmember is kept low, with
// swept, chamfered horns and leather thumb grooves at the ten and two positions.
function yoke(B){
 const points=[
  [178,98,-5,16,13],[178,89,-2,18,16],[178,76,1,18,18],
  [176,55,4,22,22],[180,28,2,21,23],[182,0,0,20,21],
  [182,-37,0,18,20],[171,-79,-5,18,20],[147,-103,-10,19,19],
  [101,-122,-10,15,15],[67,-125,-9,13,13],[0,-125,-9,13,13]
 ];
 for(const d of [-1,1]){
  const ring=loft(points,d,Z),squash=x=>Math.sign(x)*abs(x)**.78;
  function shape(t,a,r=0,k=1){
   const c=ring(t,0),q=ring(t,PI),center=c.clone().lerp(q,.5);
   const x=ring(t,PI*.5,r).sub(center),y=ring(t,0,r).sub(center);
   return center.addScaledVector(x,k*squash(sin(a))).addScaledVector(y,k*squash(cos(a)));
  }
  const span=(type,lo,hi,c,r=0,segments=3)=>{
   B.grid(type,steps(segments,lo,hi),steps(24,-PI,PI),(t,a)=>shape(t,a,r),
    (t,a)=>tint(c,.81+.18*cos(a)-.43*exp(-((t-.352)**2)/.017)),(t,a)=>[t*9.19,a*.481]);
  };
  span('weave',0,.103,carbon,0,8);
  span('frame',.103,.118,alloy);
  span('frame',.118,.126,champagne,.28);
  span('trim',.126,.139,0x19191a);
  span('hide',.139,.693,graphite,0,34);
  span('frame',.693,.709,alloy);
  span('weave',.709,1,carbon,0,24);
  B.grid('frame',[.001,.65,.92,1],steps(24,-PI,PI),(s,a)=>shape(0,a,0,s),0xb7afa3);
  span('frame',0,.019,0xc5beaf,.46);
  B.grid('frame',steps(7,.022,.101),steps(9,-1.08,-.69),(u,a)=>shape(u,a,.63),0xaba398);
  B.grid('frame',steps(7,.022,.101),steps(3,-.64,-.55),(u,a)=>shape(u,a,.75),champagne);
  for(const [t,c] of [[.022,0x101010],[.037,0x393533],[.052,0x191919]]){
   B.grid('trim',[t,t+.008],steps(9,-.82,.82),(u,a)=>shape(u,a,.51),c);
  }
  // Waxed lock stitch bites across an inset cord on the inside radius.
  const cord=a=>shape(a,1.09,.34);
  seam(B,u=>cord(.145+u*.543),32,0x121110,1.03);
  for(let i=0;i<39;i++){
   const t=.147+i*.01375;
   for(const a of [.98,1.2])B.rod(shape(t,a,.46),shape(t+.009,a,.46),.43,0x8e6d57,'textile',4);
   B.rod(shape(t,.98,.74),shape(t+.0075,1.2,.74),.43,0x6c4539,'textile',4);
  }
  seam(B,t=>shape(.77+t*.23,.49,.24),14,0x645e57,.53);
 }
}
function fastener(B,x,y,z,r=3.28){
 B.lathe('trim',x,y,z,[[r*1.46,.08],[r*1.16,.29],[r,.17],[r*.9,-.08]],0x080909,16);
 B.lathe('frame',x,y,z,[[r,.12],[r,.46],[r*.86,.8],[r*.54,.8],[r*.49,.63]],alloy,18);
 B.bezel(x,y,z-.09,.57*r,'trim',0x060608,.35,6);
}
function crest(B){
 // Enamel boss and floating three-facet marque in a turned recessed seat.
 B.lathe('trim',0,2,32,[[42,0],[41.9,4],[41.2,5.2],[39.4,5.3],[37,5]],0x0d0e10,68);
 B.lathe('frame',0,2,36,[[40,.31],[39.79,1.66],[39.08,2.4],[38.36,2.4],[37.89,2.1],[37.6,1.1]],0xb0aaa1,68);
 B.lathe('trim',0,2,36,[[38,.75],[36,1.7],[34,2.1],[29,2.9],[20,3.4],[.1,3.71]],0x17181a,68);
 B.lathe('frame',0,2,38.3,[[34,-.17],[33.91,.12],[33.58,.13],[33.48,-.1]],0x615850,68);
 for(const d of [-1,1]){
  B.shell('frame',[[0,26],[d*17,3],[d*11.8,3],[0,18]],41,3,d>0?0xd1b992:0xfff3e2,.68,.117,.53);
  B.shell('frame',[[0,17],[d*7.4,6],[0,6]],40.94,2,d>0?0x706359:champagne,.45,.105);
 }
 B.shell('frame',[[-16,1.4],[16,1.4],[11,4.73],[-11,4.73]],41,3,0xa99f90,.54,.163);
 B.text('A U R O R A',0,-7.1,40.06,43,7.56,0xe5daca);
 B.rod(V(-5,-15,39.63),V(5,-15,39.63),.33,champagne,'frame');
}
function dial(B,d){
 const x=99*d,y=9;
 // Diamond-turned bevels, dark moat between the scale and rotating crown.
 const ring=(z,rows,c,key='frame')=>B.lathe(key,x,y,z,rows,c,56);
 B.bezel(x,y,24.25,24.8,'trim',0x070809);
 ring(24.56,[[23.85,.24],[23.66,1.9],[23,2.33],[22.4,2.29],[22.22,2.03],[22.21,.4]],0x8d8a86);
 ring(24.63,[[22.37,.99],[22.11,1.6],[18.63,1.62],[18.14,.48]],0x101115,'trim');
 ring(24.78,[[17.68,.71],[17.68,6.03],[17.19,7],[15.35,7.31]],0x726457);
 for(let k=0;k<56;k++){
  const a=TAU*k/56;
  if(k%2===0){
   const start=k%4?20.32:19.05;
   B.rod(V(x+start*cos(a),y+start*sin(a),26.37),V(x+21.56*cos(a),y+21.56*sin(a),26.37),k%4?.235:.39,k===14?0xb53422:0xd7cbbe,'paint',4);
  }
 }
 const teeth=steps(112,0,TAU);
 B.grid('frame',[[26.63,17.43],[27.2,17.91],[30.9,17.91],[31.42,17.35]],teeth,
  ([z,r],a)=>{const t=r+.41*cos(56*a);return V(x+t*cos(a),y+t*sin(a),z)},(_,a)=>tint(0xb8b0a2,.72+.26*cos(56*a)));
 ring(31.52,[[17.42,-.22],[17.27,.21],[16.84,.78],[15.67,.93],[15.34,.7],[15.24,.31]],champagne);
 ring(31.7,[[15.37,.14],[15.13,1.22],[14.21,1.51],[13.72,1.51],[13.45,1.24],[12.61,1.21],[.01,1.18]],0x232425,'paint');
 B.text(d===1?'BOOST':'MAP',x,y-.75,33.52,d===1?22:16.7,9.47);
 B.shell('paint',[[x-.94,y+7.29],[x-1.1,y+14.5],[x+1.1,y+14.5],[x+.94,y+7.29]],33.59,.83,d===1?0xcd3921:porcelain,.31);
 B.rod(V(x-2.84,y-8,33.21),V(x+2.84,y-8,33.21),.31,champagne,'frame');
}
// The thumb wheel rolls away into a black pocket at the knuckle. A central
// ceramic witness and the bearing ends are part of the same assembly.
function roller(B,d){
 const p=(u,v,z)=>V(d*(140+.97*u-.24*v),8+.97*v+.24*u,z);
 const rail=(x,r)=>[x,r];
 B.grid('frame',[rail(-10,.06),rail(-10,5.3),rail(-9,6.2),rail(9,6.2),rail(10,5.3),rail(10,.06)],steps(20,0,TAU),([u,r],a)=>p(u,r*cos(a),23.6+r*sin(a)),0x888378);
 for(let j=-6;j<=6;j++){
  const x=j*1.24;
  B.grid(j?'frame':'paint',[[x-.61,6.18],[x-.29,6.7],[x+.29,6.7],[x+.61,6.18]],steps(11,0,PI),([u,r],a)=>p(u,r*cos(a),23.6+r*sin(a)),j?0x484843:0x8d3424);
 }
}
function hardware(B){
 B.lathe('trim',0,0,-110,[[32,0],[41,52],[42,86],[53,96],[51,118]],ink);
 for(const d of [-1,1]){
  const pair=points=>points.map(([x,y])=>[x*d,y]);
  const layer=(key,p,z,h,col,r,b=.064,dome=0)=>B.shell(key,pair(p),z,h,col,r,b,dome);
  // A forged Y carrier. The lower spars sweep back to meet the bottom rim.
  const frame=[[22,34],[68,39],[100,42],[136,36],[171,23],[181,4],[171,-17],[121,-35],[90,-38],[42,-35],[21,-13]];
  layer('frame',frame,13.74,27,0x807c77,14,.06,1.36);
  layer('weave',frame.map(([x,y])=>[x,y*.918]),17.8,11,carbon,14,.059,1.26);
  const stay=[[29,-20],[59,-19],[64,-48],[77,-76],[111,-110],[108,-122],[87,-123],[60,-90],[46,-66]];
  layer('frame',stay,8.64,19,0x74716e,11,.094,1.8);
  layer('weave',[[38,-32],[56,-35],[61,-53],[74,-78],[102,-110],[99,-116],[88,-114],[61,-82]],10.78,8,carbon,9,.107,.95);
  // Offset shoulders cast a fine contact line all around the carrier.
  const pad=[[32,30],[96,39],[121,36],[154,22],[160,6],[153,-7],[113,-21],[58,-26],[37,-20]];
  layer('trim',pad,20.07,7,0x090a0c,12,.045);
  layer('frame',pad.map(([x,y])=>[x,y*.952]),21,5,0x605e59,12,.046);
  layer('trim',pad.map(([x,y])=>[x,y*.894+.44]),23.48,4,0x1d1e21,13,.049,.66);
  for(const k of [0,1]){
   const x=58.25*d,y=18.5-k*20;
   B.bezel(x,y,24.18,9.83,'trim',0x080809,2,28);
   B.lathe('frame',x,y,24.63,[[9.1,.19],[8.93,1.18],[8.23,1.61],[7.86,1.59],[7.71,.61]],0x76726e,30);
   B.lathe('paint',x,y,25,[[7.97,-.32],[7.74,1.69],[7.13,2.16],[6.58,2.22],[5.81,1.99],[.1,1.76]],0x2b2b2a,30);
   B.text(k?(d===1?'ERS':'TC'):d===1?'+':'−',x,y,27.73,k?12:8,k?9:13);
  }
  dial(B,d);
  layer('trim',[[125,14],[130,19],[152,15],[156,10],[153,1],[149,-3],[127,1]],24.53,4,0x09090a,4.2);
  roller(B,d);
  fastener(B,131*d,-16.91,18.59,2.53);
 }
 const hub=[[-55,27],[-34,47],[34,47],[55,27],[50,-19],[22,-48],[-22,-48],[-50,-19]];
 const scaled=(k,h=0)=>hub.map(([x,y])=>[x*k,y*k+h]);
 B.shell('frame',hub,29.4,28,0x706c68,15,.064,1.4);
 B.shell('weave',scaled(.951),32,10,carbon,14,.064,1.79);
 B.shell('trim',scaled(.877),33.67,8,0x161718,12,.067,.83);
 crest(B);
 for(const d of [-1,1]){
  fastener(B,d*39.5,23.3,33.68,2.1);
  fastener(B,d*39.15,-17.54,33.68,2.1);
 }
 // One continuous row of clear domed lenses let into a slim smoked cowl.
 const inset=[[-65,44],[-59,57],[-31,60],[31,60],[59,57],[65,44],[49,41],[-49,41]];
 B.shell('frame',inset,34.1,14,0x716d68,5.7,.06);
 B.shell('trim',inset.map(([x,y])=>[x*.972,50+(y-50)*.849]),36.42,4,0x0a0a0b,6,.085);
 for(let i=0;i<17;i++){
  const x=(i-8)*6.3,y=51-x*x*.0011;
  B.bezel(x,y,36.98,2.91,'frame',0x474548,.76,12);
  B.bezel(x,y,37.5,2.61,'trim',0x111214,.76,12);
  B.lathe('rev',x,y,38,[[2.14,0],[1.91,.47],[.01,.64]],0xffffff,10);
 }
}
function shiftLights(mesh){
 // The clockwork and the painted wheel never change. Restrict uploads to
 // these 17 tiny lenses, and only when the illuminated segment count changes.
 const colors=mesh.geometry.attributes.color.setUsage(T.DynamicDrawUsage);
 const palette=[0xfff4df,0xffa437,0xf53612].map(c=>color(c));
 const stride=colors.count/17;
 let old=-1;
 return (rpm,clock)=>{
  const lit=Math.round(clamp(rpm)*17),phase=rpm>.95&&(clock*7|0)%2;
  const code=lit+32*phase;
  if(code===old)return;
  old=code;
  for(let i=0;i<17;i++){
   const c=palette[i<10?0:i<14?1:2];
   const power=i<lit?(phase?.85:1.52):.027;
   for(let j=0;j<stride;j++){
    const k=power*(j<11?.23:j<22?.71:1.42);
    colors.setXYZ(i*stride+j,k*c.r,k*c.g,k*c.b);
   }
  }
  colors.needsUpdate=true;
 };
}

// Sweep each digit on its own tendon line. The width follows the projected
// transverse axis, preventing the cross-section from flipping at bent joints.
function loft(rows,d,ref=Y){
 const center=t=>{const p=profile(rows,t);return V(p[0],p[1],p[2])};
 const cache=new Map();
 return (t,a,r=0)=>{
  if(!cache.has(t)){
   const n=center(t+.0002).sub(center(t-.0002)).normalize();
   const v=V().crossVectors(n,ref).normalize(),u=V().crossVectors(v,n);
   const row=profile(rows,t);
   cache.set(t,{u,v,p:center(t),w:row[3],h:row[4]});
  }
  const {p,u,v,w,h}=cache.get(t);
  const result=p.clone().addScaledVector(u,cos(a)*(w+r)).addScaledVector(v,sin(a)*(h+r));
  result.x*=d;
  return result;
 };
}
function cover(B,fn,type,c,lo=0,hi=1,w=0,h=TAU,r=0,density=1){
 B.grid(type,steps(max(2,Math.ceil((hi-lo)*24*density)),lo,hi),steps(max(3,Math.ceil((h-w)*4.5)),w,h),
  (t,a)=>fn(t,a,r),c,(t,a)=>[t*2.7,a*.69]);
}
function seam(B,fn,n,col,r=.54,skip=0){
 let p=fn(0);
 for(let k=0;k<n;k++){
  const q=fn((k+1-skip)/n);
  B.rod(p,q,r,col,'textile',5);
  p=skip?fn((k+1)/n):q;
 }
}
// The two control fingers have separate flexion curves. Keep the palm
// anchored to the leather, and roll each fingertip onto the rear of the
// corresponding lever. No independent draws, skinning or per-frame upload
// for the rest of the wheel. Shadow casters use the same displaced points.
function bend(B,d,build){
 const keys=['hide','textile'],start=keys.map(k=>B.surfaces[k].p.length);
 build();
 const parts=keys.map((key,i)=>{
  const b=B.surfaces[key],first=start[i],base=Float32Array.from(b.p.slice(first)),delta=new Float32Array(base.length),wrap=new Float32Array(base.length);
  for(let j=0;j<base.length;j+=3){
   const x=base[j]*d,y=base[j+1],z=base[j+2];
   const distal=clamp((210-x)/58),curl=distal*distal*(3-2*distal);
   const tendon=clamp((12-z)/68),joint=sin(PI*distal);
   delta[j]=d*(.85*joint-(y>55?9.8:8.3)*curl);
   delta[j+1]=-(y>55?.55:1.4)*curl-2.18*tendon*joint;
   delta[j+2]=(.103*y+.45)*curl-2.3*joint*tendon;
   // The glove releases the column-mounted lever when the rack turns.
   // Fingertips curl around the rim, clearing the line of sight to the dials.
   wrap[j]=d*(14*curl-3.1*joint);
   wrap[j+1]=-5*curl;
   wrap[j+2]=32*curl-6.1*joint*tendon;
  }
  return {b,first,base,delta,wrap};
 });
 let old=0,last=0;
 return (travel,angle)=>{
  const u=clamp((abs(angle)-.018)/.145),close=u*u*(3-2*u);
  if(travel===old&&abs(last-close)<.008)return;
  old=travel;last=close;
  for(const {b,first,base,delta,wrap} of parts){
   const pos=b.position,values=pos.array;
   // The renderer empties these ranges after each upload. Limit pending
   // writes if simulation runs separately from drawing (e.g. photo mode).
   if(pos.updateRanges.length>4){pos.clearUpdateRanges();pos.addUpdateRange(0,values.length)}
   for(let j=0;j<base.length;j++)values[first+j]=base[j]+delta[j]*travel+wrap[j]*close;
   pos.addUpdateRange(first,base.length);pos.needsUpdate=true;
  }
 };
}
function glove(B,d){
 const base=loft([[249,-71,108,36,31],[239,-46,78,41,30],[228,-19,46,44,30],
  [226,1,16,48,28],[220,10,-10,45.7,21],[207,16,-29,43,15],[198,16,-35,34,7]],d);
 const palm=(t,a,r=0)=>{
  const fold=.96*sin(t*69+2*cos(a*3))*exp(-((t-.19)**2)/.049);
  const knuckle=2.4*cos(PI*4*cos(a))*exp(-((t-.55)**2)/.017);
  const flex=.74*sin(a*22+sin(t*19))*exp(-((t-.34)**2)/.019);
  return base(t,a,r+fold+knuckle+flex);
 };
 cover(B,palm,'textile',(u,a)=>tint(0x414140,.84+.13*cos(a)),0,1,-PI,PI,0,1.32);
 // Darts run into an elastic cuff, leaving the soft leather across
 // the knuckles unbranded. Pleated pads catch light on alternate faces.
 const pressure=(t,a)=>.82+.14*cos(a)-.36*exp(-((a+1.14)**2)/.17)-.07*cos(PI*4*cos(a));
 cover(B,palm,'hide',(t,a)=>tint(0x585653,pressure(t,a)),.035,.813,-1.91,.32,1.46,1.92);
 for(const a of [-1.91,.32]){
  seam(B,t=>palm(.06+.73*t,a,1.45),24,ink,.83);
  seam(B,t=>palm(.06+.73*t,a+.076*(a<0?1:-1),1.83),27,0x8a7f72,.34,.23);
 }
 const gloveBand=(lo,hi,key,c,r=2.52,pleats=0)=>{
  const stripe=(u,v)=>palm(mix(lo,hi,v)+u*.078-.016*cos(u*TAU),-1.88+u*2.18,r+.95*sin(v*PI)+pleats*.34*sin(v*PI*8));
  B.grid(key,steps(17),steps(pleats?21:7),stripe,(u,v)=>tint(c,1.+pleats*.124*sin(v*PI*8)),(u,v)=>[u*1.44,v*.38]);
 };
 gloveBand(.047,.208,'textile',0x262628);
 seam(B,u=>palm(.186+u*.078-.016*cos(u*TAU),-1.88+u*2.18,3.71),28,thread,.36,.22);
 gloveBand(.074,.106,'textile',0x562926,3.87);
 gloveBand(.474,.627,'textile',0x323232,2.61,1);
 for(const t of [.472,.631])seam(B,u=>palm(t+u*.078-.016*cos(u*TAU),-1.88+u*2.18,3.43),19,0x1b1a19,.77);
 const pad=(u,v,h=0)=>palm(.239+.216*u+.061*v,-.69+.964*v+.37*(1-u)**2,2.23+h+.68*sin(u*PI));
 B.grid('textile',steps(16),steps(11),pad,(u,v)=>tint(0x424042,.75+.28*v),(u,v)=>[u*.74,v*.8]);
 for(const v of [0,1]){
  seam(B,u=>pad(u,v,.04),12,0x171717,.69);
  seam(B,u=>pad(u,.051+.896*v,.27),15,0x8b8179,.29,.23);
 }
 for(let i=0;i<3;i++)seam(B,v=>pad(.48+.15*i+.13*v,.15+.67*v,.33),11,0x29292a,.71);
 // The lower two fingers wrap the back of the rim. The first two reach
 // further, over the column-side edge of the titanium paddle. Grip dimensions
 // include an extra millimetre for the protective hide at the fingertip.
 const fingers=(lo,hi)=>{
  for(let k=lo;k<hi;k++){
   const y=51-k*23.75,w=11.75-.55*k,short=k===3?5:0;
   const rows=k<2?
    [[227,y-12,17,w+2,w+3],[222,y+2,-10,w+2,w+3],[207,y+4,-32,w,w],
     [190,y+4,-46,w,w+1],[172,y+3,-58,w-1,w-.15],[161,y-1,-62,w-1.5,w-1],
     [156,y-3,-63,w-4,w-4],[154,y-4,-63,.15,.15]]:
    [[229,y-13,16,w+2,w+3],[221,y-1,-10,w+2,w+3],[205,y+1,-29,w,w],
     [186,y+3,-38,w-.5,w],[166+short,y+1,-35,w-1,w],[157+short,y-1,-26,w-2,w-1],
     [155+short,y-3,-23,.5,.5]];
   const finger=loft(rows,d);
   cover(B,finger,'hide',(t,a)=>tint(k?0x44413e:0x504d48,.78+.15*cos(a)),0,1,-PI,PI,0,.65);
   cover(B,finger,'textile',k?0x454340:0x585550,.13,.84,-.85,1.09,.68,.72);
   for(const t of [.28,.63])seam(B,u=>finger(t,mix(-.9,1.14,u),.74),10,graphite,.49);
   seam(B,u=>finger(.12+.67*u,-.83,.94),14,0x998c79,.34,.21);
  }
 };
 fingers(2,4);
 const articulate=bend(B,d,()=>fingers(0,2));
 const flex=loft([[231,-36,60,6,8],[220,-21,61,21,20],[205,-2,57,22,21],
  [188,11,50,18.7,17],[173,19,42,15,14],[163,32,34,15.3,14],
  [157,41,21,13.5,12.7],[157.8,43,11,11,9],[159,45,4,.1,.1]],d,X);
 const thumb=(t,a,r=0)=>flex(t,a,r+.61*sin(t*97+.99*sin(a*2))*exp(-((t-.52)**2)/.021));
 const flexShadow=t=>.41+.59*clamp(min(t-.106,.89-t)*6.13);
 cover(B,thumb,'hide',(t,a)=>tint(0x3c3b3a,flexShadow(t)*(.82+.18*sin(-a))),0,1,-PI,PI,0,1.63);
 cover(B,thumb,'textile',(t,a)=>tint(0x565554,flexShadow(t)*(.72+.28*max(0,-sin(a)))),.16,.755,-3.75,-.98,.87,2);
 const patch=(u,v)=>thumb(.167+u*.37,-3.61+v*(1.87-1.15*u),1.49);
 B.grid('textile',steps(18),steps(7),patch,(u,v)=>tint(0x706e6b,.61+.39*clamp(u*3.45)),(u,v)=>[u,v]);
 for(const a of [-3.73,-.98]){
  seam(B,u=>thumb(.151+u*.667,a,.93),22,ink,.68);
  seam(B,u=>thumb(.151+u*.667,a+(a< -2?.123:-.123),1.32),22,0x8f8272,.33,.23);
 }
 for(let j=0;j<5;j++){
  const u=.492+j*.045;
  const band=(t,a,r)=>thumb(t,a,r+.8*sin(PI*(t-u)/.046));
  cover(B,band,'textile',(t,a)=>tint(0x363637,.68+.36*sin(PI*(t-u)/.046)),u,u+.046,-3.67,-1.06,1.82,3.5);
 }
 for(let k=0;k<3;k++)seam(B,u=>thumb(.364+.035*k+u*.041,-2.07+.77*u,1.39),6,0x53524d,.59);
 seam(B,u=>thumb(.222+.289*u,-1.68-1.19*u,2.29),14,0x272521,.69);
 seam(B,u=>thumb(.233+.269*u,-1.75-1.19*u,2.29),16,0xb59677,.36,.23);
 seam(B,u=>thumb(.826,-3.86+2.93*u,1.14),14,0x272628,.85);
 return articulate;
}
function gauntlet(B,d){
 const plain=loft([[-3,8,-10,35,29],[9,-19,18,42,35],[34,-57,65,46,39],
  [47,-86,119,50,46],[61,-123,176,51,52],[92,-184,258,62,59]],d);
 const sleeve=(t,a,r=0)=>plain(t,a,r+(.69*sin(t*80+2*cos(a*3))+.37*cos(t*125+a*2))*sin(t*PI));
 cover(B,sleeve,'textile',0x343435);
 cover(B,sleeve,'textile',0x1e1e20,.046,.284,-PI,PI,3.2,.73);
 seam(B,u=>sleeve(.239,u*TAU,3.73),52,thread,.36,.19);
 cover(B,sleeve,'textile',0x41403f,.085,.193,-PI,PI,4.43,2.22);
 seam(B,u=>sleeve(.173,u*TAU,4.89),37,0x68645f,.39,.31);
 seam(B,u=>sleeve(.268,u*TAU,3.69),40,graphite,.69);
 cover(B,sleeve,'textile',0x343335,.315,.92,-2.1,-1.16,1.18);
 for(const a of [-2.1,-1.16])seam(B,u=>sleeve(.315+.61*u,a,1.34),26,0x706457,.46,.22);
}
function paddle(B,d){
 const p=points=>points.map(([x,y])=>[(x+10)*d,y]);
 const grip=p([[109,79],[120,108],[137,111],[147,99],[129,52],[124,-52],[106,-51]]);
 // Separate the curved grip from the mounting arm.
 B.shell('frame',p([[32,5],[105,34],[119,18],[115,-14],[38,-25]]),1,9,graphite,5);
 B.shell('frame',grip,4,9,alloy,6);
 B.shell('frame',p([[113,78],[122,104],[136,107],[143,99],[126,54],[120,-46],[110,-45]]),6,4,0x292826,4);
 for(let i=0;i<5;i++){
  const x=d*(132-i*1.19),y=76-i*4.1;
  B.rod(V(x-6*d,y,6.23),V(x+6*d,y-1,6.23),.65,0x655e56,'frame',4);
 }
 B.rod(V(d*131.4,101.9,6.44),V(d*145,104.4,6.44),.77,champagne,'frame');
 const white=porcelain;
 B.rod(V(d*130,90,6.97),V(d*145,90,6.97),1.44,white,'paint');
 if(d>0)B.rod(V(d*137.5,82.5,6.97),V(d*137.5,97.5,6.97),1.44,white,'paint');
}
function group(parent,name){
 const g=new T.Group();g.name=name;parent.add(g);return g;
}
export function makeWheel(){
 const root=new T.Group();root.name='AURORA · driver';
 const column=group(root,'Tilting column');
 column.position.set(0,-.326,-.493);column.rotation.x=-.32;column.scale.setScalar(.001);
 const hub=group(column,'Prism Yoke');
 const mats=finishes(),B=new Shell(hub,mats);
 yoke(B);
 // Set the controls just below the axis to keep the gauge bar clear at lock.
 B.lift=-4;hardware(B);B.lift=0;
 const arms=[],paddles=[],fingers=[];
 for(const d of [-1,1]){
  const arm=group(hub,'Cuff '+d),A=new Shell(arm,mats);
  arm.position.set(249*d,-71,108).applyAxisAngle(Z,d*.13);gauntlet(A,d);A.finish();arms.push(arm);
  const lever=group(column,'Shift '+d),L=new Shell(lever,mats);
  lever.position.set(d*6,-4,-49);paddle(L,d);L.finish();paddles.push(lever);
  B.clock=d*.13;fingers.push(glove(B,d));
 }
 B.finish();
 shadowDetail(root,mats);
 for(const k of ['hide','textile'])B.surfaces[k].position.setUsage(T.DynamicDrawUsage);
 const tach=shiftLights(hub.getObjectByName('Prism Yoke · rev'));
 let elapsed=0,gear=0,depress=[0,0],angle=0,load=0,previousSpeed;
 root.userData.update=(dt,state)=>{
  const {steer=0,drift=false,slide=0,speed=0,gear:next=1,hit=0}=state;
  elapsed+=dt;
  // Fixed photo locations show a parked car, without modifying the
  // driver's stored steering and paddle state on the live racing line.
  const parked=state.parked===true;
  if(!parked){
   if(gear&&next!==gear)depress[next>gear?1:0]=1;
   gear=next;
  }
  // Elbows follow the longitudinal load but the wrists stay on the grip.
  if(dt>0){
   const braking=((previousSpeed??speed)-speed)/dt;
   load=mix(load,max(-1,min(1,braking*.052)),1-exp(-dt*8.1));
   previousSpeed=speed;
  }
  // A short-ratio rack keeps both ends of the tachometer in the opening.
  const lock=.245,target=-steer*lock+(drift?slide*2.49:0);
  angle=mix(angle,max(-lock,min(lock,target)),1-exp(-dt*19));
  hub.rotation.z=parked?0:angle+clamp(speed/70)*.0021*sin(elapsed*96)+hit*.036*sin(elapsed*52);
  for(let k=0;k<2;k++){
   arms[k].rotation.z=(k?1:-1)*.13-hub.rotation.z*.95;
   const pressure=parked?0:depress[k];
   arms[k].rotation.x=parked?0:load*.037+(k?1:-1)*angle*.066;
   arms[k].rotation.y=(k?1:-1)*(.049*pressure+.018*(drift?1:0));
   paddles[k].rotation.x=.103*pressure;
   fingers[k](pressure,parked?0:angle);
   depress[k]*=exp(-15*dt);
   if(depress[k]<.012)depress[k]=0;
  }
  tach(state.rpm??.09,elapsed);
 };
 return root;
}
