import * as T from 'three';
import {smooth,clamp,rng,ease} from './track.js';
const V=(...a)=>new T.Vector3(...a);

// Tileable multi-scale optical depth. Cloud cover is sampled in world space,
// projected along the current solar vector, including on the player's body.
function overcast(){
 const n=256,bytes=new Uint8Array(n*n),rand=rng(1111);
 const data=Float32Array.from({length:n*n},rand);
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  let val=0;
  for(let k=0;k<6;k++){
   const m=4<<k,x=i*m/n,y=j*m/n,u=x|0,v=y|0;
   const a=smooth(0,1,x-u),b=smooth(0,1,y-v),p=(x,y)=>data[(x%m)+n*(y%m)];
   val+=((p(u,v)*(1-a)+p(u+1,v)*a)*(1-b)+(p(u,v+1)*(1-a)+p(u+1,v+1)*a)*b)*.515*.5**k;
  }
  bytes[i+j*n]=Math.round(255*(1.-.78*smooth(.421,.69,val)));
 }
 const out=new T.DataTexture(bytes,n,n,T.RedFormat);
 out.wrapS=out.wrapT=T.RepeatWrapping;out.minFilter=out.magFilter=T.LinearFilter;out.needsUpdate=true;return out;
}

export function extend(material,tag,fn){
 const prior=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey();
 material.onBeforeCompile=(shader,renderer)=>{prior(shader,renderer);fn(shader)};
 material.customProgramCacheKey=()=>key+'-'+tag;
}
export function eachMaterial(group,fn){
 const handled=new Set();
 group.traverse(o=>{if(o.material)for(const m of [].concat(o.material))if(!handled.has(m)){handled.add(m);fn(m)}});
}
const worldGLSL=`
 uniform sampler2D stratus;
 uniform vec4 shadowDrift;
 uniform mat4 carInverse;
 uniform vec4 beamPower;
 vec3 worldAt(vec3 pos){return cameraPosition+pos*mat3(viewMatrix);}
 float cloudCoverage(vec3 wp){
   vec2 ground=wp.xz+wp.y*shadowDrift.zw;
   return texture2D(stratus,ground/680.+shadowDrift.xy).r;
 }
 // Two asymmetric dipped beams with a horizontal cutoff and a broader
 // near field. Falloff follows the mounted headlamp coordinate frame.
 vec3 projectors(vec3 p){
  float d=-p.z-1.78;
  float h=max(.15,d);
  float y=(p.y-.51)/h;
  float c=(.12+.88*(1.-smoothstep(-.014,.015,y-.011*sign(p.x))))*
    smoothstep(-.62,-.035,y)*(1.-smoothstep(34.,76.,h));
  float focus=(abs(p.x)-.74-.017*h)/(.72+.144*h);
  float high=exp(-focus*focus)*.67;
  float wide=exp(-dot(p.xz*vec2(1.,.14),p.xz*vec2(1.,.14))*.029);
  float cut=smoothstep(.15,3.5,d);
  vec3 low=vec3(.54,.79,1.)*cut*(high+wide*.8)*c;
  float tail=smoothstep(1.95,2.55,p.z)*exp(-.25*pow(abs(p.z-2.),2.)-1.98*pow(abs(abs(p.x)-.68),2.));
  return (low*beamPower.x + tail*vec3(1.,.021,.008)*beamPower.y);
 }
`;
function worldShader(shader,uniforms,beams){
 Object.assign(shader.uniforms,uniforms);
 const lit=T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',`
   getDirectionalLightInfo( directionalLight, directLight );
   #if UNROLLED_LOOP_INDEX == 0
    directLight.color*=skyLight;
   #endif
 `);
 shader.fragmentShader=worldGLSL+shader.fragmentShader.replace('#include <lights_fragment_begin>',`
  vec3 pApex=worldAt(-vViewPosition);
  float skyLight=cloudCoverage(pApex);
 `+lit).replace('#include <opaque_fragment>',(beams?`
  vec3 veh=(carInverse*vec4(pApex,1.)).xyz;
  if(abs(veh.x)<23.&&veh.z>-77.&&veh.z<12.){
   outgoingLight+=projectors(veh)*(.125+diffuseColor.rgb*.87);
  }
 `:'')+'\n#include <opaque_fragment>');
}
export function buildLight(scene,track,car,key,fill,hemi){
 const sub=track.zones.find(z=>z.name==='tunnel');
 const uniforms={stratus:{value:overcast()},shadowDrift:{value:new T.Vector4()},carInverse:{value:new T.Matrix4()},beamPower:{value:new T.Vector4()}};
 const body=new Set();eachMaterial(car,m=>body.add(m));
 eachMaterial(scene,m=>{
  if(m.isMeshStandardMaterial||m.isMeshPhongMaterial){
   const beams=!body.has(m);
   extend(m,beams?'headlight':'sun',shader=>worldShader(shader,uniforms,beams));
  }
 });
 const l={sun:V(),sunlight:1,warmth:0,inside:0,quality:2,env:1,drift:uniforms.shadowDrift,clouds:uniforms.stratus,beam:uniforms.carInverse};
 const east=V(),up=V();
 let adaptation=0;
 return function update(f,state,opts,dt,cut,still,quality,time){
  const {s=0}=state;
  const inside=smooth(-3,15,Math.min(s-sub.start,sub.end-s));
  const clock=opts.solar??0;
  const phase=clock===1?.06:clock===2?.97:clamp(s/track.length);
  const warmth=smooth(.08,1,phase);
  const sun=l.sun.set(-.334-.093*warmth,.235-.102*warmth,-1).normalize();
  const sunlight=1-.17*warmth-.16*smooth(.19,.285,phase)*(1.-smooth(.285,.38,phase));
  Object.assign(l,{inside,sunlight,warmth,quality,time});
  const twilight=smooth(.73,1,phase);
  const drift=uniforms.shadowDrift.value;
  drift.set(.14+time*.0068,.274+time*.0014,-sun.x/sun.y,-sun.z/sun.y);
  car.updateMatrixWorld();
  uniforms.carInverse.value.copy(car.matrixWorld).invert();
  uniforms.beamPower.value.set(.075+inside*.72+twilight*.22,.27+(state.brake?2.1:.04)+inside*.4,0,0);
  // Align the orthographic shadow box with its texel grid to keep stationary
  // details (railings and bridge wire) stable while the camera advances.
  const p=key.target.position.copy(f.p).addScaledVector(f.t,still?0:29);
  east.crossVectors(key.up,sun).normalize();up.crossVectors(sun,east);
  const cell=112/key.shadow.mapSize.x;
  for(const axis of [east,up]){const offset=axis.dot(p);p.addScaledVector(axis,Math.round(offset/cell)*cell-offset)}
  key.position.copy(p).addScaledVector(sun,175);
  key.color.setRGB(1,.688-.225*warmth,.43-.21*warmth);
  key.intensity=(3.85+warmth*.6)*sunlight*(1.-inside);
  fill.intensity=(still?1.29:.67)*(1.-inside*.94);
  scene.environmentIntensity=(.66-.15*warmth)*(1.-inside*.902);
  hemi.intensity=(1.19-.34*warmth)*(1.-inside*.88);
  // The eye adapts more slowly on entry. Headlamps are independent of EV.
  adaptation=cut?inside:ease(adaptation,inside,inside>adaptation?2.7:6.1,dt);
  l.env=1.+.53*adaptation+.09*twilight;
  return l;
 };
}
