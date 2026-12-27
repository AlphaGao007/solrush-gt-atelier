// World coordinates in metres. Four separate divides, with a serrated
// watershed and several kilometres of rock between the crest and the lake.
// No part of the relief follows the camera.
import * as T from 'three';

const TAU=Math.PI*2;
const mix=(a,b,t)=>a+(b-a)*t;
function smooth(a,b,x){const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
function hash(x,y){
 let n=Math.imul(x,0x3176a91b)^Math.imul(y,0x563a19bd);
 n=Math.imul(n^(n>>>15),0x85ebca6b);
 n=Math.imul(n^(n>>>13),0xc2b2ae35);
 return ((n^(n>>>16))>>>0)/2147483648-1;
}
function noise(x,y){
 const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
 return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);
}
function line(profile,x,col=1){
 let lo=0,hi=profile.length-1;
 while(hi>lo+1){const i=(hi+lo)>>1;if(profile[i][0]<x)lo=i;else hi=i}
 const a=profile[lo],b=profile[hi];
 return mix(a[col],b[col],(x-a[0])/(b[0]-a[0]));
}
// Azimuth, elevation and horizontal material coordinate on the alpine atlas.
// A lower passage between the two main summits keeps the sunset visible
// throughout the drive, including the lowest elevation of the evening sun.
const divide=[
 [-Math.PI,1470,777],[-2.94,2580,957],[-2.83,2240,1050],[-2.70,3350,941],
 [-2.48,2070,761],[-2.27,2740,618],[-2.14,1750,497],
 [-1.78,2870,182],[-1.53,2090,2],[-1.46,2360,62],[-1.378,3650,156],[-1.26,3420,264],
 [-1.181,4120,350],[-1.135,4300,396],[-1.066,4030,450],[-.96,3310,522],
 [-.91,2700,565],[-.862,3260,607],[-.81,2540,666],[-.762,2960,709],
 [-.724,2750,750],[-.677,3190,802],[-.596,2050,913],[-.557,1660,998],
 [-.516,843,1100],[-.459,588,1220],[-.351,365,1360],[-.241,725,1470],
 [-.166,1430,1541],[-.106,1720,1606],[-.064,1470,1651],[-.017,2230,1693],
 [.018,2410,1740],[.07,2070,1804],[.127,2700,1860],[.215,2980,1960],
 [.297,3410,2056],[.465,2560,2166],[.68,1770,1991],[.93,2650,1833],
 [1.37,2210,1604],[1.71,1460,1437],[1.82,2060,1387],[2.22,2890,1196],
 [2.46,2290,1083],[2.81,2480,925],[Math.PI,1470,777]
];
// Per-column safety bounds for the snow/rock swatches. These are UV limits,
// independent from the 3D profile: sky pixels never paint the glacier.
const top=[
 [0,286],[38,267],[80,242],[117,219],[154,208],[194,230],[228,183],[263,168],
 [293,172],[350,127],[373,137],[396,119],[432,146],[448,139],[476,167],[521,223],
 [548,245],[566,243],[593,260],[607,250],[627,274],[668,291],[707,267],[736,274],
 [764,268],[785,273],[801,257],[825,273],[862,305],[895,323],[915,315],[944,337],
 [967,340],[998,327],[1027,353],[1050,355],[1084,383],[1127,410],[1170,410],
 [1219,406],[1260,427],[1291,424],[1336,452],[1370,455],[1427,437],[1468,430],
 [1505,413],[1540,401],[1576,407],[1607,377],[1646,388],[1692,353],[1727,360],
 [1740,350],[1795,375],[1822,373],[1862,336],[1891,338],[1930,320],[1964,310],
 [1983,317],[2060,277],[2111,301],[2131,304],[2172,330]
];

// A seamless, ridged height field in contour space. Bake erosion, east-west
// gradients, moisture and small forest clearings once rather than evaluating
// six octaves in every pixel of every view, including all the mirrors.
function drainage(){
 const size=512,mask=size-1;
 const index=(x,y)=>(x&mask)+size*(y&mask);
 const relief=new Float32Array(size*size),data=new Uint8Array(size*size*4);
 function field(x,y,width,height){
  x*=width;y*=height;
  const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
  const a=i&(width-1),b=(i+1)&(width-1),c=j&(height-1),d=(j+1)&(height-1);
  return mix(mix(hash(a,c),hash(b,c),u),mix(hash(a,d),hash(b,d),u),v);
 }
 const encode=x=>Math.round(255*Math.max(0,Math.min(1,x)));
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const q=index(i,j),u=i/size,v=j/size;
  const plain=field(u,v,4,4),wall=field(u,v,16,8),wash=field(u,v,32,16);
  const x=u+plain*.07+wall*.016+wash*.007,y=v+plain*.032;
  let ridge=0,weight=.56;
  for(let k=0;k<6;k++){
   const g=1-Math.abs(field(x+.27,y,8<<k,4<<k));
   const spine=g*g;
   ridge+=weight*spine;
   weight*=.34+.28*spine;
  }
  relief[q]=.84*ridge+.11*wall+.08*plain;
  data[4*q]=encode(relief[q]);
  data[4*q+2]=encode(.5+.46*plain+.20*wall+.23*wash+.09*field(x,y,64,64));
  data[4*q+3]=encode(.48+.38*hash(i,j)+.27*field(u,v,128,128)+.19*wash);
 }
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const gap=k=>relief[index(i-k,j)]-relief[index(i+k,j)];
  data[index(i,j)*4+1]=encode(.5+1.75*gap(1)+.58*gap(4)+.34*gap(10));
 }
 const tex=new T.DataTexture(data,size,size);tex.name='Tarn watersheds';
 tex.generateMipmaps=true;tex.wrapT=tex.wrapS=T.RepeatWrapping;
 tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
 tex.needsUpdate=true;return tex;
}

function rangeGeometry(config){
 const {columns,rows,id,rx,rz,relief}=config;
 const stride=rows+1,n=(columns+1)*stride;
 const positions=new Float32Array(n*3),fabric=new Float32Array(n*3),crest=new Float32Array(n);
 const idx=[],chunks=12,block=columns/chunks;
 for(let i=0;i<=columns;i++){
  const a=((i%columns)/columns-.5)*TAU,s=Math.sin(a),c=Math.cos(a);
  const u=58*s+id*23,v=58*c+id*7;
  const atlas=line(divide,a,2);
  const spine=noise(u*.058,v*.058);
  const g=noise(u*.15,v*.15);
  // The reverse side exposes lower rock strata. Keep adequate horizontal
  // texel density even in the parts seen through the side windows.
  const reverse=1-smooth(-2.23,-1.53,a)+smooth(.465,.735,a);
  const summit=line(top,atlas);
  const y0=summit+reverse*(49+18*g+13*spine);
  const spire=noise(u*.61,v*.61)*.41+noise(u*1.57,v*1.57)*.27+noise(u*4.9,v*4.9)*.19+noise(u*13,v*13)*.11;
  const corner=smooth(.021,.36,Math.abs(a+.365));
  const ellipse=1/Math.sqrt((s/rx)**2+(c/rz)**2);
  const distance=ellipse*(1+.052*spine+.019*g+.0019*spire);
  const scale=relief*(.67+.25*spine+.205*g+.05*spire);
  let height=id===0?((580-y0)*6.77+line(divide,a)*.081)*(1+.014*spire+.005*g):scale*(.34+.66*corner);
  if(id){
   // Pinched cirques between the high shoulders. Avoid the smooth wall of
   // rock that would otherwise hide the foot of the glacier around the lake.
   const ravine=1-Math.abs(noise(u*.34+spine,v*.39+g));
   height*=1-.14*ravine*ravine+.024*noise(u*1.52,v*1.73);
   if(id===1)height*=.905;
   height+=(id===3?2.4:id===2?4:6.5)*hash(i%columns,1);
  }
  // The road runs from z=0 down to -4810. Reserve a sightline from
  // both sides of the lake to the low sun across that whole interval.
  const valley=smooth(.048,.319,Math.abs(a+.357));
  const west=.845+.155*smooth(-1.068,-.78,a);
  const east=1+.24*smooth(-.12,.18,a)-.39*smooth(.27,.47,a)+.38*smooth(.55,.89,a);
  const flank=1-.36*(1-smooth(-1.74,-1.35,a));
  const stretch=id===0?mix((.415+.585*valley)*west*east*flank,.92,smooth(2.56,Math.PI,Math.abs(a))):.71+.29*valley;
  height*=stretch;
  const crag=id===0?1+(1-smooth(-1.57,-1.24,a)+smooth(.47,.80,a))
   *(.099*noise(u*.14,v*.14)+.08*noise(u*.36,v*.36)+.043*spire):1;
  height*=crag;
  for(let j=0;j<=rows;j++){
   const t=Math.pow(j/rows,1.25),k=i*stride+j;
   const rift=noise(u*.31+3.2*t,v*.27-2.1*t);
   const split=noise(u*.92-4.5*t+rift*.58,v*.87+1.8*t);
   const spur=1-Math.abs(noise(u*1.85+rift*1.1,v*1.85+t*8.7));
   const fine=noise(u*5.6+3*t,v*5.6+14*t);
   const ridge=(.54*rift+.49*split+.55*(spur-.6)+.17*fine)*Math.sin(t*Math.PI);
   const d=distance*(1-config.depth*(t+.057*ridge));
   // Folded buttresses project out from the main spine. Their projected
   // position changes independently as the camera moves along the shore.
   const angle=a+(.0018*rift+.00046*split)*Math.sin(Math.PI*t);
   const base=Math.pow(1-t,id<2?1.07:.76);
   const h=height*(base+(id ? .103:.064)*ridge)-36*t;
   positions[3*k]=Math.sin(angle)*d;
   positions[3*k+1]=h;crest[k]=h-height;
   positions[3*k+2]=-2390-Math.cos(angle)*d;
   const x=atlas;
   const y=Math.min(581,581-h*.1315*distance/(stretch*d*crag));
   fabric[3*k]=id===0?x/2172:(i/columns-.5)*[0,27,18,13][id];
   fabric[3*k+1]=id===0?1-y/724:h*.00142+(1-t)*.083;
   fabric[3*k+2]=.5+ridge*.41+.22*spire+.1*fine;
   if(j&&i){
    const q=k-stride-1;
    idx.push(q,q+1,q+stride,q+stride,q+1,q+stride+1);
   }
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(positions,3));
 g.setAttribute('fabric',new T.BufferAttribute(fabric,3));
 g.setIndex(idx);g.computeVertexNormals();
 const sections=[];
 for(let c=0;c<chunks;c++){
  const a=c*block*stride,b=a+(block+1)*stride;
  const part=new T.BufferGeometry();
  for(const [name,attribute] of Object.entries(g.attributes))
   part.setAttribute(name,new T.BufferAttribute(attribute.array.subarray(3*a,3*b),3));
  const indices=idx.slice(c*block*rows*6,(c+1)*block*rows*6).map(x=>x-a);
  part.setAttribute('crest',new T.BufferAttribute(crest.subarray(a,b),1));
  part.setIndex(indices);
  part.computeBoundingSphere();
  // Ripples on the lake filter the finest edges of the reflected ridges.
  // Use the same vertices at a lower sampling rate for the mirror pass.
  const mirrorPart=new T.BufferGeometry(),coarse=[];
  for(const [name,attribute] of Object.entries(part.attributes))mirrorPart.setAttribute(name,attribute);
  for(let i=0;i<block;i+=2)for(let j=0;j<rows;j+=2){
   const q=i*stride+j,r=q+2*stride,h=Math.min(rows-j,2);
   coarse.push(q,q+h,r,r,q+h,r+h);
  }
  mirrorPart.setIndex(coarse);mirrorPart.boundingSphere=part.boundingSphere;
  sections.push({part,mirrorPart});
 }
 return sections;
}
// A contour of several thousand small, single-sided spires is cheaper as
// one repeating alpha mask than a second forest. The horizon frequencies
// are in real metres, with the roots anchored to the highest row of rock.
function skyline(){
 const bits=new Uint8Array(2048);
 for(let i=0;i<bits.length;i++){
  const x=(i+.5)/4;
  let h=.12;
  for(let k=Math.floor(x)-1;k<=Math.floor(x)+1;k++){
   const m=k&511,center=k+.52+.31*hash(m,11),width=.46+.19*hash(m,22);
   const t=Math.max(0,1-Math.abs(x-center)/width);
   h=Math.max(h,(.62+.28*hash(m,7))*t+.086*hash(i,12));
  }
  bits[i]=255*h;
 }
 const tex=new T.DataTexture(bits,2048,1,T.RedFormat);
 tex.generateMipmaps=true;tex.wrapS=T.RepeatWrapping;
 tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
 tex.needsUpdate=true;return tex;
}

const vert=`
 attribute vec3 fabric;
 attribute float crest;
 varying float topY;
 varying vec3 materialUV,worldSpace,cliff;
 void main(){
  materialUV=fabric;cliff=normal;worldSpace=position;
  topY=crest;
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
 }`;
const frag=`
 uniform sampler2D peaks,limestone,crack,divideMap,foliage;
 varying float topY;
 uniform vec3 sunDir;
 uniform float daylight,warmth,band;
 varying vec3 materialUV,worldSpace,cliff;
 void main(){
  vec3 P=worldSpace;
  vec3 toEye=normalize(cameraPosition-P);
  float depth=length(P-cameraPosition);
  vec3 n=normalize(cliff);
  if(dot(n,toEye)<0.)n=-n;
  float forward=max(0.,dot(-toEye,sunDir));
  float flare=pow(forward,22.);
  float slope=1.-clamp(n.y,0.,1.);
  vec2 r=vec2(dot(P.xz,vec2(.81,-.57)),P.y+.24*P.x)*.0031;
  vec3 striae=texture2D(limestone,r).rgb;
  vec2 relief=texture2D(crack,r).xy-.5;
  n=normalize(n+vec3(.57*relief.x,.86*relief.y,.44*relief.x));
  
  float key=clamp(dot(n,sunDir),0.,1.);
  float fold=clamp(materialUV.z,0.,1.);
  vec3 c;
  if(band<.5){
   vec3 glacier=texture2D(peaks,materialUV.xy,-.53).rgb;
   vec3 chalk=vec3(.42,.58,.80)*(.87+.74*striae.r);
   float snow=smoothstep(850.,2610.,P.y+620.*fold+1800.*(n.y-.62)+780.*(striae.r-.12));
   float light=smoothstep(.24,.74,key)*smoothstep(1450.,3110.,P.y)*.061;
   vec3 rock=vec3(.046,.098,.156)*(.61+2.36*striae.g);
   vec3 screen=mix(rock,chalk,snow);
   c=mix(glacier,screen,.054)*(.85+.33*fold+.012*n.y);
   c*=clamp(.85+.96*striae.g,.78,1.21);
   c+=light*mix(vec3(.77,.74,.63),vec3(1.75,.74,.22),warmth)*(.22+snow*.66)*daylight;
   c+=vec3(.035,.019,.008)*warmth*smoothstep(1900.,3350.,P.y)*daylight;
  }else{
   vec2 uv=materialUV.xy;
   // UV is stationary on the slope, not in screen space. The same profile
   // passes through the lower mixed woods and the higher exposed scree.
   vec4 land=texture2D(divideMap,uv,-.28);
   vec4 scar=texture2D(divideMap,uv*vec2(4.,2.7)+vec2(.513,.023));
   float channel=.68*land.r+.32*scar.r;
   float ridgeLight=(.74*land.g+.26*scar.g-.5);
   vec2 radial=normalize(P.xz+vec2(0.,2390.));
   float rake=dot(vec2(-radial.y,radial.x),sunDir.xz);
   float lit=clamp(.085+.89*key+ridgeLight*rake+.41*(channel-.5),0.,1.);
   float lichen=.66*land.b+.34*scar.b;
   float bank=1.-smoothstep(.48,.88,slope+.39*(channel-.5));
   float shelf=smoothstep(.50,.78,.29*slope+.43*channel+.21*fold+.10*striae.r+.18*(.5-lichen)+P.y*.00017);
   vec3 slate=vec3(.035,.062,.091)*(.48+3.3*striae.g+.36*channel);
   vec3 pine=mix(vec3(.003,.011,.014),vec3(.016,.032,.027),lichen);
   pine*=.34+.41*land.a+.78*scar.a+.21*bank+.20*fold;
   float screenHeight=smoothstep(680.,1040.,P.y+250.*(lichen-.5));
   c=mix(pine,slate,max(shelf,screenHeight));
   c*=.35+.41*fold+.64*channel+.42*ridgeLight*rake;
   vec2 tuv=vec2(.032+.364*abs(fract(uv.x*.397)*2.-1.),.192+.105*min(uv.y,.99));
   vec3 trees=texture2D(peaks,tuv,-.28).rgb;
   c=(.58*c+trees*(.24+.46*channel+.24*scar.g+.47*scar.a))*(.54+.88*scar.a);
   c+=lit*daylight*mix(vec3(.023,.021,.017),vec3(.049,.022,.009),warmth)*(.23+channel*.84+shelf*.58);
   float high=1.-smoothstep(1.,3.,band);
   // Wisps condensed in the shaded gullies, brightened towards the sun.
   float height=P.y-127.-153.*high+215.*(lichen-.5)+52.*(scar.a-.5);
   float wisp=(1.-smoothstep(8.,115.,abs(height)))*smoothstep(.33,.82,land.b+.12*scar.b);
   vec3 airlight=mix(vec3(.022,.052,.096),vec3(.069,.147,.213),high);
   c=mix(c,airlight,.042+.13*high+.022*band+.077*(1.-channel));
   c+=wisp*vec3(.065,.074,.091)*(.38+high*.48+flare*.34);
  }
  // Cool aerial perspective and low bands of valley haze, with a warmer
  // contribution for slopes facing into the last light.
  float mist=exp(-max(0.,P.y)*.0021);
  float air=smoothstep(410.,10600.,depth);
  vec3 haze=mix(vec3(.030,.071,.093),vec3(.205,.248,.294),air);
  c=mix(c,haze,clamp((.065+.38*mist)*air+.22*mist,0.,.86));
  c+=vec3(.105,.077,.055)*flare*(.44+.64*air)*(.4+mist)*daylight;
  c*=mix(vec3(.28,.43,.64),vec3(.99,1.,1.04),daylight);
  #ifdef CROWNS
    float crown=texture2D(foliage,vec2(materialUV.x*2.,.5)).r;
    if(topY+15.5>crown*17.5)discard;
    c*=1.-.22*smoothstep(-29.,-12.,topY);
  #endif
  gl_FragColor=vec4(c,1.);
 }`;

export function buildMountains(main,mirror,uniforms,maps){
 maps.massif.anisotropy=4;
 const divideMap={value:drainage()},foliage={value:skyline()};
 const ranges=[
  {id:0,columns:3072,rows:14,rx:9020,rz:9440,relief:4200,depth:.173},
  {id:1,columns:1632,rows:8,rx:5270,rz:6580,relief:1210,depth:.218},
  {id:2,columns:1248,rows:8,rx:3020,rz:4780,relief:530,depth:.195},
  {id:3,columns:2016,rows:6,rx:1650,rz:3570,relief:201,depth:.163}
 ];
 for(const config of ranges){
  const mat=new T.ShaderMaterial({
   defines:config.id===3?{CROWNS:1}:{},
   uniforms:{...uniforms,divideMap,foliage,band:{value:config.id},limestone:{value:maps.rock},crack:{value:maps.rockN}},
   side:T.DoubleSide,vertexShader:vert,fragmentShader:frag
  });
  for(const {part,mirrorPart} of rangeGeometry(config)){
   const mesh=new T.Mesh(part,mat);mesh.matrixAutoUpdate=false;
   mesh.name=['Ice divide','Granite ridge','Forested cirque','Lakeside wood'][config.id];
   mesh.renderOrder=8-config.id;
   const reflection=mesh.clone(false);reflection.geometry=mirrorPart;
   main.add(mesh);mirror.add(reflection);
  }
 }
}
