// Terrain in metres. A deformed road-aligned grid matches both verges exactly.
// Farther up the slope, the cross-sections rotate toward world X, so the
// mountainside never folds across the highway on a tight bend.
import * as T from 'three';
import {clamp,smooth,rng} from './track.js';

const V=(...x)=>new T.Vector3(...x);
const LS=[-142,-117,-96,-80,-70,-62,-55,-50,-46,-42,-39,-36,-31,-27,-24,-21,-18,-16,-14.5,-13,-12,-11,-10,-9.25,-8.6,-8,-7.3,-6.34,-5.6,0,5.6,6.34,7.3,8,8.6,9.25,10,11,12,13,14.5,16,18,20,22,24,27,30,34,39,45,51,58,66,75,85,96,108,121,135,150,166,185,206,229,255,286,320,365,417,477];
const N=LS.length, START=-174, STRIDE=1.5, ROWS=80, SPAN=STRIDE*ROWS;
const rocksRange=[112,175,288,430],gridRange=[236,478,810];
const mix=(a,b,t)=>a+(b-a)*t;
const ramp=(a,b,x)=>clamp((x-a)/(b-a));
function hash(x,y) {
 let a=Math.imul(x,1597334677)^Math.imul(y,3812015801);
 a=Math.imul(a^(a>>>16),2246822519);
 a=Math.imul(a^(a>>>13),3266489917);
 return ((a^(a>>>16))>>>0)/4294967296;
}
function noise(x,y=0){
 const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
 return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);
}
function terrainMaterial(maps,station,side=T.FrontSide){
 const m=new T.MeshStandardMaterial({roughness:.86,side});
 m.name='Wet limestone / humus';
 const {soil,soilN,rock,rockN}=maps;
 if(!rock||!soil||!rockN||!soilN){m.color.set(0x8a7a68);return m}
 m.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{
   talusRock:{value:rock},talusRockN:{value:rockN},talusSoil:{value:soil},talusSoilN:{value:soilN},station
  });
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
   attribute vec3 geological;
   #ifndef USE_INSTANCING
    attribute vec3 simplify;
    attribute vec2 transition;
    uniform float station;
   #endif
   varying vec3 strata;
   varying vec3 terrainPosition;
  `).replace('#include <begin_vertex>',`#include <begin_vertex>
   #ifdef USE_INSTANCING
    float end=-geological.z;
    float range=length(instanceMatrix[3].xz-cameraPosition.xz);
    transformed*=1.-smoothstep(.78*end,end,range);
   #else
    float radius=abs(station-transition.x);
    transformed+=simplify*smoothstep(transition.y*.83,transition.y,radius);
   #endif
  `).replace('#include <project_vertex>',`#include <project_vertex>
   strata=geological;
   strata.z=max(0.,strata.z);
   vec4 geoVertex=vec4(transformed,1.);
   #ifdef USE_INSTANCING
    geoVertex=instanceMatrix*geoVertex;
   #endif
   terrainPosition=(modelMatrix*geoVertex).xyz;
  `);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
   uniform sampler2D talusRock,talusRockN,talusSoil,talusSoilN;
   varying vec3 strata,terrainPosition;
  `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   // Triplanar rock normals as surface gradients. Both the detailed cliff
   // texture and tilted, larger bedding planes continue across the boulders.
   vec3 gn=normalize(normal*mat3(viewMatrix));
   vec3 aw=gn*gn;
   aw=max(aw*aw-.012,vec3(0.));
   aw/=max(dot(aw,vec3(1.)),.001);
   vec3 gp=terrainPosition;
   vec3 macro=texture2D(talusRock,vec2(.84*gp.z+.37*gp.x,gp.y-.17*gp.z-.29*gp.x)*.034).rgb;
   float stone=smoothstep(.10,.76,max(strata.x,1.45-1.55*gn.y)+clamp((macro.g-.14)*1.9,-.12,.22));
   // Broad bends in the exposed strata vary the orientation and scale of
   // the fissures, without sliding the smaller grains as the camera moves.
   vec3 seam=gp+1.05*sin(gp.yzx*.194+gp.zxy*.123+gp*.087);
   seam.y+=.57*sin(gp.z*.512-gp.x*.315+gp.y*.25);
   vec2 lx=vec2(seam.z+.14*seam.y,seam.y-.145*seam.z)*.152;
   vec2 ly=vec2(seam.x,-seam.z)*.166;
   vec2 lz=vec2(seam.x-.12*seam.y,seam.y+.13*seam.x)*.147;
   vec2 suv=vec2(gp.x+.09*gp.y,-gp.z+.3*gp.y)*.298;
   vec2 x0=dFdx(lx),x1=dFdy(lx),y0=dFdx(ly),y1=dFdy(ly);
   vec2 z0=dFdx(lz),z1=dFdy(lz),s0=dFdx(suv),s1=dFdy(suv);
   vec3 cr=vec3(0.),dr=vec3(0.),ds=vec3(0.),cs=vec3(0.);
   // Explicit gradients keep the anisotropic footprint stable across the
   // cutoffs. Skip empty axes and unused layers instead of fetching all nine.
   if(aw.x>.001&&stone>.004){
    cr+=textureGrad(talusRock,lx,x0,x1).rgb*aw.x;
    vec2 n=textureGrad(talusRockN,lx,x0,x1).xy*2.-1.;
    dr+=vec3(0.,n.y+.14*n.x,n.x-.145*n.y)*aw.x;
   }
   if(aw.y>.001&&stone>.004){
    cr+=textureGrad(talusRock,ly,y0,y1).rgb*aw.y;
    vec2 n=textureGrad(talusRockN,ly,y0,y1).xy*2.-1.;
    dr+=vec3(n.x,0.,-n.y)*aw.y;
   }
   if(aw.z>.001&&stone>.004){
    cr+=textureGrad(talusRock,lz,z0,z1).rgb*aw.z;
    vec2 n=textureGrad(talusRockN,lz,z0,z1).xy*2.-1.;
    dr+=vec3(n.x+.13*n.y,n.y-.12*n.x,0.)*aw.z;
   }
   if(stone<.996){
    cs=textureGrad(talusSoil,suv,s0,s1).rgb;
    vec2 n=textureGrad(talusSoilN,suv,s0,s1).xy*2.-1.;
    ds=vec3(n.x,0.,-n.y);
   }
   float wet=1.-smoothstep(.06,.88,gp.y+macro.r*.46);
   float ice=strata.z*smoothstep(.38,.88,gn.y);
   float moss=smoothstep(.36,.63,macro.g+.25*strata.y-.08*strata.x);
   // The forest floor changes in the lee of the crags. Interleave moss,
   // dry ochre litter and moister loam using two differently scaled sources.
   float woodland=smoothstep(.24,.58,macro.g*1.34+.22*gn.y+.13*(1.-strata.y));
   float litter=smoothstep(.032,.21,cs.r-cs.g+.5*macro.g);
   vec3 mulch=mix(vec3(.59,.86,.46),vec3(.91,.85,.66),litter);
   vec3 land=cs*mix(mulch,vec3(.38,.88,.53),max(moss,woodland*.78));
   land*=1.-.22*woodland;
   land*=clamp(.66+macro.g*1.75,.62,1.14);
   // Linear traces of bedding, interrupted by eroded iron veins.
   float vein=gp.y-.17*gp.z-.29*gp.x+.33*sin(.13*gp.z)+macro.g*3.1;
   float oxides=smoothstep(.32,1.32,sin(vein*1.62)+.49*sin(.61*vein)+.24*cos(vein*4.7));
   vec3 shale=cr*vec3(.62,.89,1.31)*clamp(.50+macro.g*3.42,.49,1.55);
   shale*=mix(vec3(1.03,1.04,1.07),vec3(.76,.69,.61),oxides*(1.-.8*gn.y));
   // Iron seams follow the rock planes across the cut and loose talus.
   // A pinched profile provides lips and dark occluded fissures at close
   // range, with a footprint filter for the narrow, more distant cracks.
   float phase=vein*1.42+2.2*cr.r+.31*sin(gp.y*4.71+.61*gp.z);
   float hair=abs(fract(phase*.15915494+.5)-.5);
   float width=fwidth(phase)*.119;
   float crack=(1.-smoothstep(.001,.019+width,hair))*(1.-smoothstep(.009,.081,width));
   float ledge=(1.-smoothstep(.015,.068+width,hair))*(1.-smoothstep(.015,.14,width));
   float erosion=clamp(2.72*macro.g-.13+.79*cr.r,.0,.95);
   shale*=1.-erosion*(.48*crack+.25*ledge);
   shale*=mix(vec3(1.),vec3(.52,.73,.52),woodland*smoothstep(.34,.61,gn.y)*.7);
   float fine=clamp(strata.y,.18,1.28);
   vec3 dg=mix(ds,dr,stone)*(1.18-.62*ice);
   dg+=vec3(-.29,1.,-.17)*sign(sin(phase))*erosion*stone*(ledge-crack)*.27;
   vec3 bed=mix(land,shale,stone);
   float detail=1.-smoothstep(17.,57.,length(vViewPosition));
   float speckle=0.;
   if(detail>.001){
    // A non-repeating second scale with explicit derivatives. Blend the
    // fine fracture normals into the larger stone slabs or leaf litter.
    bool side=aw.x>aw.y&&aw.x>aw.z,top=aw.y>aw.z&&!side;
    vec2 u=side?lx:top?ly:lz;
    vec2 du=side?x0:top?y0:z0,dv=side?x1:top?y1:z1;
    mat2 turn=mat2(3.52,-1.91,1.91,3.52);
    vec2 fineUV=turn*u;
    vec3 grit=textureGrad(talusRockN,fineUV,turn*du,turn*dv).rgb;
    vec2 cuts=(grit.xy*2.-1.)*.35;
    vec3 fineN=side?vec3(0.,cuts.y,cuts.x):top?vec3(cuts.x,0.,-cuts.y):vec3(cuts,0.);
    float strength=detail*smoothstep(.36,.84,max(max(aw.x,aw.y),aw.z));
    dg+=fineN*strength;
    speckle=(textureGrad(talusRock,fineUV,turn*du,turn*dv).g-.13)*strength;
    float patina=smoothstep(.43,.73,speckle*1.6+macro.r+.36*gn.y)*stone;
    bed*=mix(vec3(1.),vec3(.63,.85,.59),patina*detail);
    bed*=clamp(1.+speckle*1.53,.62,1.28);
    // Inclined cracks gather copper leaves and moss where the damp
    // stone meets the forest. A flake has a glint only on the upper edge.
    float copper=smoothstep(.16,.31,speckle+cs.r-cs.g)*litter*detail;
    bed=mix(bed,vec3(.166,.059,.019),.43*copper*(1.-stone));
    bed+=vec3(.061,.056,.051)*stone*erosion*detail*max(0.,ledge-crack)*step(0.,sin(phase));
   }
   bed=mix(bed,vec3(.59,.66,.75)*(.94+macro.g),ice);
   diffuseColor.rgb*=bed*fine*(1.-.49*wet);
   normal=normalize(mat3(viewMatrix)*(gn+dg-gn*dot(gn,dg)));
   roughnessFactor=clamp(.89-.23*stone+stone*.57*(cr.g-.14)-.29*wet+.26*ice+.44*speckle,.28,.97);
  `).replace('#include <aomap_fragment>',`
   #include <aomap_fragment>
   // The forest litter absorbs most of the environment glint. Limestone
   // retains the neutral, harder reflection of damp rock.
   float reflectivity=mix(.19,1.,stone)*smoothstep(0.,.79,fine);
   reflectedLight.indirectSpecular*=reflectivity;
   reflectedLight.directSpecular*=mix(.31,1.,stone);
  `);
 };
 return m;
}

function bands(track,s){
 const f=track.pose(s);
 let ridge=0,pass=-1000,bridge=-1000;
 for(const {start,end,name} of track.zones){
  const overlap=Math.min(s-start,end-s);
  if(name==='ridge'||name==='tunnel')ridge=Math.max(ridge,smooth(-46,46,overlap));
  if(name==='tunnel')pass=Math.max(pass,overlap);
  if(name==='bridge')bridge=Math.max(bridge,overlap);
 }
 const n=noise(s/88,12),m=noise(s/46,24);
 const cut=ridge*smooth(.12,.69,.7*n+.3*m);
 const hood=smooth(-22,-.7,pass);
 const scarp=8.7+3.7*m+4.1*(1-cut);
 const scale=24+62*noise(s/109,4)+19*m;
 const sinuous=5+13*noise(s/38,48)+9*noise(s/16,17);
 const apron=.18+.21*n+.36*ridge;
 const summit=156+28*noise(s/160,-29);
 const coast=18+.73*f.p.y+30*noise(s/71,11)+26*smooth(.42,.88,noise(s/106,58));
 return {p:f.p,r:f.r,s,bridge,ridge,cut,hood,pass,scarp,scale,sinuous,apron,summit,coast};
}
function placeRow(track,s,geometry,layer,base){
 const {p,r,bridge,ridge,cut,hood,pass,scarp,scale,sinuous,apron,summit,coast}=bands(track,s);
 for(let i=0;i<N;i++){
  const x=LS[i],d=Math.abs(x),j=base+3*i;
  const dx=Math.sign(x)*(Math.min(d,25)+13*(1-Math.exp(-Math.max(0,d-25)/13)));
  const X=p.x+dx*r.x+(x-dx),Z=p.z+dx*r.z;
  const a=noise(s*.13,d*.18),b=noise(s*.43,d*.63),c=noise(s*.041,d*.065);
  const small=(a-.5)*1.3+(b-.5)*.84;
  const fill=smooth(7.2,10.8,d);
  let h=p.y-.088,stone=0,ao=1,frost=0;
  if(d<6){
   h-=.64;
  }else if(x<0){
   // A shelf above the water, alternating with small bays and promontories.
   const gully=noise(s*.049+d*.016,d*.028);
   const shelf=noise(s*.015-d*.018,d*.048);
   const width=coast*(.78+.28*noise(s/83,d/37)+.19*(gully-.5));
   const drop=smooth(8.1+5.7*shelf,width,d);
   const rim=(.32*(shelf-.46)+.28*(gully-.5)+.19*(c-.5)+.061*small)*p.y;
   h=mix(h,-9,drop)+smooth(8,19,d)*(1-smooth(.64,.99,drop))*rim;
   stone=smooth(8.6,14,d)*(.58+a*.55);
  }else{
   // Shallow forest floor, with a steeper exposed road cut at the ridges.
   const bedding=noise(s*.126+d*.07,d*.35)-.5;
   const shelf=ramp(scarp-1.5,scarp+3.7+a*2.2,d+bedding*1.75);
   const height=cut*(sinuous+2.7*small);
   h+=fill*(Math.min(d-7,55)*apron+(c-.52)*(.15*d+1)+small*(.12+Math.min(.023*d,.81)))+height*shelf;
   const hills=noise(s/85,d/74);
   const crest=ramp(70,summit,d)*(1.-smooth(summit,300,d));
   const teeth=1.-Math.abs(2*noise(Z*.007,X*.009)-1);
   const face=1.-Math.abs(2*noise(Z*.018,X*.021)-1);
   const mass=p.y+scale*(.21+.32*hills)+crest*(.14+.10*ridge)*(37+68*teeth+face*36+6*small);
   h=mix(h,mass,smooth(48,118,d));
   h=mix(h,-19,smooth(170,390+54*noise(s/30,14),d));
   stone=clamp(.13+.23*small+.12*c+cut*(1.-smooth(scarp+3,scarp+15,d))*smooth(scarp-2,scarp+.4,d)+smooth(212,389,d)*.57);
   frost=smooth(285,374,h+(a-.45)*29);
  }
  if(pass>-55&&d>7.5){
   const climb=ramp(7.66,10.07,d);
   const hill=p.y+climb*(14+4*a+small)+smooth(9,32,d)*((x<0?4:26)+7*c+3*small);
   const dome=x<0
    ?mix(hood,smooth(-55,-2,pass),smooth(12,32,d))*(1-smooth(17,coast+8+17*noise(s/55,16),d))
    :hood*(1-smooth(32,105,d));
   h=mix(h,Math.max(h,hill),dome);
   stone=Math.max(stone,hood*smooth(7.5,10,d)*(1-smooth(23,54,d)));
  }
  if(bridge>0){
   const bank=smooth(10,105,d)*(1-smooth(156,370,d));
   const foot=(.78+.48*noise(s/51,d/29))*(13+Math.sqrt(Math.min(120,d))*2.86)
      +bank*(40+68*noise(d/59,21));
   const taper=smooth(0,foot,bridge);
   h=mix(h,-7,taper)+bank*Math.sin(taper*Math.PI)*(3*small+17*(c-.5)+11*(a-.47));
   stone=Math.max(stone,clamp(taper*1.12));
  }
  const damp=Math.max(1-smooth(7.4,10,d),.57*hood*(1-smooth(8,16,d)));
  ao=(.68+.48*c+.22*small)*(1.-.37*damp);
  geometry[j]=X;geometry[j+1]=h;geometry[j+2]=Z;
  layer[j]=stone;layer[j+1]=ao;layer[j+2]=frost;
 }
}

function gridIndices(step,exposed,base){
 const a=new Uint16Array(ROWS/step*(N-1)*6);
 let cursor=0;
 for(let j=0;j<ROWS;j+=step) for(let x=0;x<N-1;x++){
  const i=j*N+x,k=i+step*N;
  const lo=base+i,hi=base+k;
  if(exposed[lo]|exposed[lo+1]|exposed[hi]|exposed[hi+1]){
   a[cursor++]=i;a[cursor++]=i+1;a[cursor++]=k;
   a[cursor++]=k;a[cursor++]=i+1;a[cursor++]=k+1;
  }
 }
 return new T.BufferAttribute(a.subarray(0,cursor),1);
}
function surface(scene,material,track){
 const chunks=Math.ceil((track.length+220-START)/SPAN);
 const count=(chunks*ROWS+1)*N;
 const xyz=new Float32Array(count*3),strata=new Float32Array(count*3),normals=new Float32Array(count*3);
 for(let i=0;i<=ROWS*chunks;i++)placeRow(track,START+i*STRIDE,xyz,strata,i*N*3);
 const n=V(),a=V(),b=V(),c=V();
 for(let i=0;i<count;i++){
  const l=i%N?i-1:i,r=(i+1)%N?i+1:i,j=i<N?i:i-N,k=i+N<count?i+N:i;
  a.fromArray(xyz,r*3).sub(c.fromArray(xyz,l*3)).normalize();
  b.fromArray(xyz,k*3).sub(c.fromArray(xyz,j*3)).normalize();
  n.crossVectors(a,b).normalize().toArray(normals,i*3);
  // Bake broad horizon occlusion on the lower side of a concavity.
  const h=xyz[i*3+1];
  const cave=(xyz[l*3+1]+xyz[r*3+1]-2*h)/(1+LS[r%N]-LS[l%N])+(xyz[j*3+1]+xyz[k*3+1]-2*h)*.25;
  strata[i*3+1]*=1.-.36*clamp(cave);
 }
 // Each row collapses into the next coarser grid before its indices are
 // retired. Shared boundary rows never move, including across tight bends.
 const deltas=new Float32Array(count*3),transition=new Float32Array(count*2);
 for(let j=0;j<=ROWS*chunks;j++){
  const step=j&-j;
  const mid=START+(Math.floor(j/ROWS)+.5)*SPAN;
  const threshold=step===1?gridRange[0]:step===2?gridRange[1]:gridRange[2];
  for(let i=j*N;i<(j+1)*N;i++){
   transition[i*2]=mid;transition[i*2+1]=threshold;
   if(step>0&&step<8)for(let k=3*i;k<=3*i+2;k++){
    const d=3*step*N;
    deltas[k]=.5*(xyz[k-d]+xyz[k+d])-xyz[k];
   }
  }
 }
 // Omit submerged cells on the bridge and lake bed. Check both endpoints
 // of the geomorph before omitting them to retain a watertight shore.
 const exposed=new Uint8Array(count);
 for(let i=0;i<count;i++){
  const k=3*i+1;
  exposed[i]=xyz[k]+Math.max(0,deltas[k])>-.75;
 }
 const parts=[];
 for(let j=0;j<chunks;j++){
  const g=new T.BufferGeometry();
  const low=j*ROWS*N*3,high=low+(ROWS+1)*N*3;
  const steps=[1,2,4,8].map(step=>gridIndices(step,exposed,low/3));
  g.setAttribute('transition',new T.BufferAttribute(transition.subarray(low/3*2,high/3*2),2));
  for(const [field,arr] of [['position',xyz],['geological',strata],['normal',normals],['simplify',deltas]]){
   g.setAttribute(field,new T.BufferAttribute(arr.subarray(low,high),3));
  }
  const m=new T.Mesh(g,material);
  m.matrixAutoUpdate=false;
  m.receiveShadow=true;
  m.name='Alpine shore '+j;g.setIndex(steps[0]);
  // Unused underwater vertices extend hundreds of metres beyond the
  // shore. Exclude them from frustum tests. Include every indexed LOD
  // and both positions of each geomorph so every triangle stays inside.
  const active=new Uint8Array((ROWS+1)*N);
  for(const level of steps)for(const vertex of level.array)active[vertex]=1;
  const bounds=new T.Box3();
  for(let k=0;k<active.length;k++)if(active[k]){
   a.fromArray(xyz,low+3*k);b.fromArray(deltas,low+3*k);
   bounds.expandByPoint(a);bounds.expandByPoint(a.add(b));
  }
  g.boundingSphere=new T.Sphere();bounds.getCenter(g.boundingSphere.center);
  let radius=0;
  for(let k=0;k<active.length;k++)if(active[k]){
   a.fromArray(xyz,low+3*k);b.fromArray(deltas,low+3*k);
   const center=g.boundingSphere.center;
   radius=Math.max(radius,a.distanceToSquared(center),a.add(b).distanceToSquared(center));
  }
  g.boundingSphere.radius=Math.sqrt(radius)+.1;
  scene.add(m);
  parts.push({m,s:START+(j+.5)*SPAN,rocks:[],steps});
 }
 // Match the same diagonal as the GPU mesh. Both trees and verge debris use
 // this lookup, so their roots touch the actual triangle at full resolution.
 function sample(s,x,slope=false){
  let i=0,k=N-1;
  while(k-i>1){const j=(k+i)>>1;if(LS[j]<x)i=j;else k=j}
  const row=clamp((s-START)/STRIDE,0,chunks*ROWS-.0001),r=Math.floor(row);
  let v=row-r,u=clamp((x-LS[i])/(LS[k]-LS[i]));
  const side=u+v>1?-1:1,index=(r*N+i+(side===1?0:N+1))*3;
  if(side<0){v=1-v;u=1-u}
  a.fromArray(xyz,index);
  b.fromArray(xyz,index+3*side).sub(a);
  c.fromArray(xyz,index+N*3*side).sub(a);
  if(slope)return n.crossVectors(b,c).normalize().y;
  return a.clone().addScaledVector(b,u).addScaledVector(c,v);
 }
 // Tree roots subtly occlude the diffuse light at their contact with the
 // slope. Bake this once during planting, including shared chunk edges.
 function shade(s,x,radius){
  const j0=Math.max(0,Math.floor((s-radius-START)/STRIDE)),j1=Math.min(ROWS*chunks,Math.ceil((s+radius-START)/STRIDE));
  const i0=LS.findIndex(a=>a>x-radius);
  if(i0<0)return;
  for(let j=j0;j<=j1;j++)for(let i=i0;i<N&&LS[i]<x+radius;i++){
   const dist=((START+j*STRIDE-s)**2+(LS[i]-x)**2)/(radius*radius);
   const k=(j*N+i)*3+1;
   strata[k]*=1-.57*(1-clamp(dist))**2;
  }
 }
 return {parts,point:(s,x)=>sample(s,x),slope:(s,x)=>sample(s,x,true),shade};
}

// At the portals, a separate stone lintel keeps the bore completely clear.
// Each portal's concrete facade reaches 10.4 m; the cap starts behind it.
function mountainPass(scene,track,material,zone){
 const start=zone.start+.86,end=zone.end-.86;
 const meshRows=Math.ceil((end-start)/1.75),cross=16;
 const xyz=[],data=[],idx=[];
 function row(s,base){
  const f=track.pose(s);
  for(let i=0;i<=cross;i++){
   const x=(i/cross*2-1)*11.5,k=xyz.length/3;
   const n=noise(s*.056,x*.05),d=noise(s*.16,x*.19),u=noise(s*.55,x*.6);
   const crown=12.3+n*10+Math.cos(.12*x)*5.4+6*d+2.6*u+smooth(0,51,Math.min(s-start,end-s))*(13+14*n);
   const h=base?8.26:mix(crown,11.8,smooth(8,11.5,Math.abs(x)));
   xyz.push(f.p.x+f.r.x*x,f.p.y+h,f.p.z+f.r.z*x);
   data.push(1,base?.4:.65+.48*d,.0);
   if(i&&k>cross)idx.push(k-cross-2,k-cross-1,k-1,k-1,k-cross-1,k);
  }
 }
 row(start,true);
 for(let i=0;i<=meshRows;i++)row(mix(start,end,i/meshRows),false);
 row(end,true);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 g.setAttribute('geological',new T.Float32BufferAttribute(data,3));
 g.setAttribute('simplify',new T.Float32BufferAttribute(new Float32Array(xyz.length),3));
 g.setAttribute('transition',new T.Float32BufferAttribute(new Float32Array(xyz.length/3*2).fill(1),2));
 g.setIndex(idx);g.computeVertexNormals();
 const m=new T.Mesh(g,material);m.matrixAutoUpdate=false;m.name='Mountain overburden';m.castShadow=m.receiveShadow=true;scene.add(m);
 return (s,x)=>{
  if(s<start+2||s>end-2||Math.abs(x)>10)return;
  const u=(x+11.5)*cross/23,v=(s-start)/(end-start)*meshRows;
  const i=Math.floor(u),j=Math.floor(v),r=u-i,t=v-j;
  const side=r+t>1?-1:1,k=((j+1)*(cross+1)+i+(side===1?0:cross+2))*3;
  const a=V().fromArray(xyz,k),b=V().fromArray(xyz,k+side*3).sub(a);
  const c=V().fromArray(xyz,k+side*3*(cross+1)).sub(a);
  return a.addScaledVector(b,side===1?r:1-r).addScaledVector(c,side===1?t:1-t);
 };
}

// Rounded jointed crystalline rock. Start with a tessellated sphere, cut it
// with a family of cleavage planes, then fracture the bedding layers.
function stoneShape(seed,resolution){
 const rand=rng(seed),g=new T.IcosahedronGeometry(1,resolution);
 const pos=g.attributes.position,normal=g.attributes.normal;
 const chips=new Float32Array(pos.count*3);
 const v=V(),q=V(),s=V(),t=V(),e=V();
 const planes=[];
 for(let i=0;i<18;i++){
  const y=rand()*2-1,theta=i*2.4,d=Math.sqrt(1-y*y);
  planes.push(V(d*Math.cos(theta),y,d*Math.sin(theta)).multiplyScalar(1.06+.24*rand()));
 }
 planes.push(V(0,1.16,.09),V(-1.24,.15,.11),V(0,-1.27,.11),V(1.05,-.13,0));
 for(let j=0;j<pos.count;j++){
  v.fromBufferAttribute(pos,j);
  let k=.81;
  for(const dir of planes)k=Math.max(k,v.dot(dir));
  const eroded=.95+.12*noise(v.x*3.5+seed,v.y*3.2+v.z);
  v.multiplyScalar(eroded/k);
  const joint=Math.sin(v.y*12+.91*v.x-.71*v.z)*.041;
  v.x+=.18*v.y+joint;v.z-=.15*v.y+joint;
  v.y+=.13*v.z;
  pos.setXYZ(j,v.x,v.y,v.z);
  const patina=.8+.18*noise(v.z*4,v.y*4)+.16*v.y;
  chips.set([1,patina,0],3*j);
 }
 for(let j=0;j<pos.count;j+=3){
  v.fromBufferAttribute(pos,j);q.fromBufferAttribute(pos,j+1);s.fromBufferAttribute(pos,j+2);
  t.crossVectors(q.sub(v),s.sub(v)).normalize();
  for(let i=0;i<3;i++){
   e.fromBufferAttribute(normal,j+i).lerp(t,.78).normalize();
   normal.setXYZ(j+i,e.x,e.y,e.z);
  }
 }
 g.setAttribute('geological',new T.BufferAttribute(chips,3));return g;
}

function debris(scene,track,material,grid){
 const shapes=[stoneShape(11,0),stoneShape(21,1),stoneShape(44,2),stoneShape(136,3)];
 const distant=[shapes[0],stoneShape(21,0),stoneShape(44,1),stoneShape(136,1)];
 for(let k=0;k<shapes.length;k++)for(const g of [shapes[k],distant[k]]){
  const strata=g.getAttribute('geological');
  for(let i=0;i<strata.count;i++)strata.setZ(i,-(rocksRange[k]-SPAN*.53));
 }
 const rand=rng(98976),obj=new T.Object3D(),matrix=new T.Matrix4();
 const roll=(lo,hi)=>lo+(hi-lo)*rand();
 for(const part of grid.parts){
  const groups=shapes.map(()=>[]);
  function stone(s,x,rx,ry,rz,kind,tilt=0,water=false){
   // Leave the road, road furniture, and tunnel interior entirely clear.
   if(Math.abs(x)<6.8+Math.max(rx,rz)*1.45)return;
   const frame=track.at(s);
   if((frame.zone==='bridge'||frame.zone==='tunnel')&&Math.abs(x)<12)return;
   const up=grid.slope(s,x);
   if(!water&&kind<=2&&up<(kind<2?.74:.51))return;
   const p=grid.point(s,x),scale=.33;
   if(water)p.y=-.21*ry;
   if(p.y< -ry&&!water)return;
   if(!water&&Math.abs(x)>8)p.y-=scale*ry;
   const yaw=Math.atan2(-frame.r.z,frame.r.x);
   obj.position.copy(p);obj.rotation.set(roll(-.18,.18),yaw+roll(-.38,.38),tilt+roll(-.19,.19),'YXZ');
   obj.scale.set(rx,ry,rz);obj.updateMatrix();
   groups[kind].push(matrix.copy(obj.matrix).clone());
   if(!water&&kind>0)grid.shade(s,x,1.42*Math.max(rx,rz));
  }
  for(let s=part.s-SPAN/2;s<part.s+SPAN/2;s+=roll(6,12)){
   const f=track.at(s);
   if(f.zone==='bridge'){
    if(f.zoneDist<137)for(let i=0;i<16;i++){
     const x=roll(17,227),h=grid.point(s,x).y;
     if(h<-1||h>24)continue;
     const r=roll(2.1,6.5);
     stone(s,x,r,r*roll(.52,1.34),r*roll(.68,1.12),2,.19);
    }
    continue;
   }
   if(f.zone==='tunnel')continue;
   const ridge=f.zone==='ridge';
   const n=noise(s/25,19),baseTilt=roll(.08,.36);
   // Exposed rock shelves and stacks follow the wall's underlying strata.
   if(f.zoneDist>9&&(ridge||n>.64)){
    const anchor=ridge?roll(11.6,16.6):roll(17.5,25.7);
    for(let i=0;i<(ridge?3:2);i++){
     const r=roll(2.15,3.94),x=anchor+i*1.55;
     stone(s+roll(-3,3),x,r,r*roll(1.14,2.1),r*roll(.74,1.33),3,baseTilt);
    }
   }
   if(n>.3||ridge){
    const x=roll(10.35,13.45);
    for(let i=0;i<5;i++){
     const r=roll(.43,1.86);
     stone(s+roll(-3,3),x+roll(-.5,2),r,r*roll(.52,1.13),r*roll(.8,1.64),2,baseTilt);
    }
   }
   // Small scree, including thin, flat stones where erosion meets the verge.
   const side=rand()<.27?-1:1;
   for(let i=0;i<13;i++){
    const r=.09+rand()**2*.56;
    stone(s+roll(-3,3),side*roll(7.57,10.88),r,r*roll(.31,.88),r*roll(.58,1.48),i<6?0:1,baseTilt);
   }
   if(f.zoneDist>15&&n>.57){
    let lx=-15;
    while(lx> -66&&grid.point(s,lx).y>0)lx-=1.8;
    for(let i=0;i<4;i++){
     const r=roll(.83,3.6);
     stone(s+roll(-6,6),lx-roll(-2,6),r,r*roll(.63,1.45),r*roll(.75,1.23),2,baseTilt,true);
    }
   }
  }
  // Horizontal carbonate benches project from the steeper faces. Plant
  // these against the sampled cliff rather than randomly along the road.
  const fracture=rng(319+part.s*13);
  for(let s=part.s-SPAN/2;s<part.s+SPAN/2;s+=3.14+fracture()*3.57){
   const frame=track.at(s);
   if(frame.zone!=='ridge'||frame.zoneDist<8)continue;
   const yaw=Math.atan2(-frame.r.z,frame.r.x);
   for(let x=9.54+fracture();x<17;x+=.71){
    const up=grid.slope(s,x);
    if(up>.49||up<.04)continue;
    const p=grid.point(s,x);
    const reach=Math.min((x-7.9)/1.99,.46+.94*fracture());
    const width=Math.min((x-7.5)/1.61,1.15+fracture()*1.37);
    obj.position.copy(p).addScaledVector(frame.r,.35*reach);
    obj.rotation.set(.19+.11*fracture(),yaw+.12*fracture()-.06,.12+.25*fracture(),'YXZ');
    obj.scale.set(reach,.38+fracture()*.67,width*1.08);obj.updateMatrix();
    groups[1].push(obj.matrix.clone());grid.shade(s,x,1.4*reach);
    if(fracture()<.69)break;
    x+=1.52;
   }
  }
  for(let i=0;i<groups.length;i++){
   const matrices=groups[i];
   if(!matrices.length)continue;
   const m=new T.InstancedMesh(shapes[i],material,matrices.length);
   m.matrixAutoUpdate=false;
   m.name='Crags '+i;m.castShadow=i>0;m.receiveShadow=true;
   matrices.forEach((value,k)=>m.setMatrixAt(k,value));
   m.computeBoundingSphere();
   // A whole cell beyond the last fragment of its morph contributes
   // nothing. Test this once per view rather than once per rock vertex.
   const centres=new T.Box3(),q=V();
   for(const transform of matrices)centres.expandByPoint(q.setFromMatrixPosition(transform));
   const reach=rocksRange[i]-SPAN*.53,total=matrices.length;
   m.onAfterRender=()=>{m.count=total};
   m.onBeforeRender=(renderer,scene,camera)=>{
    const eye=camera.matrixWorld.elements;
    const dx=Math.max(centres.min.x-eye[12],0,eye[12]-centres.max.x);
    const dz=Math.max(centres.min.z-eye[14],0,eye[14]-centres.max.z);
    m.count=dx*dx+dz*dz>reach*reach?0:total;
   };
   scene.add(m);part.rocks.push({m,kind:i,near:shapes[i],far:distant[i]});
  }
 }
}
export function buildTerrain(scene,track,maps={}){
 const station={value:0};
 const material=terrainMaterial(maps,station);
 const grid=surface(scene,material,track);
 let crown;
 for(const zone of track.zones)if(zone.name==='tunnel')crown=mountainPass(scene,track,terrainMaterial(maps,station,T.DoubleSide),zone);
 debris(scene,track,material,grid);
 function update(s){
  station.value=s;
  for(const part of grid.parts){
   const d=part.s-s,range=Math.abs(d);
   const lod=range<gridRange[0]?0:range<gridRange[1]?1:range<gridRange[2]?2:3;
   part.m.visible=part.steps[lod].count>0&&d> -560&&d<1910;
   if(part.m.geometry.index!==part.steps[lod])part.m.geometry.setIndex(part.steps[lod]);
   for(const {m,kind,near,far} of part.rocks){
    m.visible=range<rocksRange[kind];
    if(!m.visible)continue;
    m.geometry=range<157?near:far;
   }
  }
 }
 update(0);
 return {update,point:grid.point,slope:grid.slope,crown,shade:grid.shade};
}
