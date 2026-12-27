import {coachwork} from './finishes.js';
import {makePilot} from './pilot.js';
import {makeCabin} from './cabin.js';
import {makeWheel} from './wheel.js';
import * as T from 'three';
import {loadMaps} from './maps.js';
import {buildLight} from './light.js';
import {skyAndWater} from './sky.js';
import {buildTerrain} from './terrain.js';
import {buildRoad} from './road.js';
import {buildStructures} from './structures.js';
import {makeCar} from './car.js';
import {compositor} from './post.js';
import {clamp} from './track.js';
import {buildSpray} from './spray.js';
import {buildForest} from './forest.js';
const V=(...p)=>new T.Vector3(...p);
function reflections(renderer,scene,road,car,type){
 const rt=new T.WebGLCubeRenderTarget(384,{type,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
 const probe=new T.CubeCamera(.12,16000,rt);
 const centers=Array.from({length:6},()=>V());
 const local={value:new T.Matrix3()};
 for(const material of [car.userData.glass,car.userData.paint]){
  material.onBeforeCompile=s=>{
   s.uniforms.liveMap={value:rt.texture};s.uniforms.origins={value:centers};s.uniforms.boxInverse=local;
   const env=T.ShaderChunk.envmap_physical_pars_fragment.replace('return envMapColor.rgb * envMapIntensity;',`
    // Compensate for the probe's displacement since each face was
    // captured. Inside the lane envelope use parallax-corrected rays.
    vec3 m=abs(reflectVec);
    int face=m.x>=max(m.y,m.z)?(reflectVec.x>0.?0:1):(m.y>=m.z?(reflectVec.y>0.?2:3):(reflectVec.z>0.?4:5));
    vec3 shift=cameraPosition-vViewPosition*mat3(viewMatrix)-origins[face];
    vec3 boxDir=boxInverse*reflectVec;
    vec3 edge=vec3(7.35,boxDir.y<0.?1.08:18.,36.);
    vec3 span=(edge-sign(boxDir)*(boxInverse*shift))/max(abs(boxDir),vec3(.0001));
    float range=max(.45,min(span.x,min(span.y,span.z)));
    vec3 corrected=normalize(reflectVec*range+shift);
    float fix=1.-smoothstep(.17,.68,reflectVec.y);
    vec3 street=textureLod(liveMap,normalize(mix(reflectVec,corrected,fix*.83)),roughness*7.).rgb;
    return mix(street,envMapColor.rgb,.055+smoothstep(.2,.86,roughness)*.85)*envMapIntensity;
   `);
   s.fragmentShader='uniform samplerCube liveMap;uniform vec3 origins[6];uniform mat3 boxInverse;\n'+s.fragmentShader.replace('#include <envmap_physical_pars_fragment>',env);
  };
 }
 // The HDR target alpha is a velocity mask. The chase camera moves with
 // the body, so world-space reprojection is invalid on its silhouette.
 const body=new Set();
 car.traverse(m=>{if(m.material&&!m.material.transparent)body.add(m.material)});
 for(const m of body){
  const original=m.onBeforeCompile.bind(m),key=m.customProgramCacheKey();
  m.onBeforeCompile=(shader,renderer)=>{
   original(shader,renderer);
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor.a=0.0;');
  };
  m.customProgramCacheKey=()=>key+'-bodyMask';
 }
 let face=0;
 const refresh=(all,skip)=>{
  const visible=car.visible;car.visible=false;road.active.value=0;
  probe.position.copy(car.position);probe.position.y+=1.08;
  local.value.setFromMatrix4(car.matrixWorld).transpose();
  if(all){for(const c of centers)c.copy(probe.position);probe.update(renderer,scene)}
  else if(!skip){
   probe.updateMatrixWorld();
   const id=[0,1,5,4,2,3][face++%6];
   centers[id].copy(probe.position);renderer.setRenderTarget(rt,id);renderer.render(scene,probe.children[id]);
  }
  car.visible=visible;road.active.value=1;
 };
 return {refresh,texture:rt.texture};
}
export async function garage(canvas,track){
 const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',alpha:false,antialias:false});
 const hdr=!!renderer.extensions.get('EXT_color_buffer_float'),type=hdr?T.HalfFloatType:T.UnsignedByteType;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
 renderer.info.autoReset=false;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1,.115,16000);
 const maps=await loadMaps(renderer);
 const sky=skyAndWater(scene,renderer,maps);
 scene.fog=new T.FogExp2(0x4e6374,.00104);
 const hemi=new T.HemisphereLight(0xc3dbff,0xd3ac98,1.15);
 const key=new T.DirectionalLight(0xffd19c,3.25);
 key.castShadow=true;key.shadow.mapSize.set(3072,3072);
 key.shadow.bias=-.00021;key.shadow.normalBias=.027;
 Object.assign(key.shadow.camera,{near:1,far:360,left:-56,right:56,bottom:-56,top:56});key.shadow.camera.updateProjectionMatrix();
 const fill=new T.DirectionalLight(0xc4dfff,.68);fill.position.set(5,3,2);scene.add(hemi,key,key.target,fill);
 const road=buildRoad(scene,track,maps,type);
 const terrain=buildTerrain(scene,track,maps);
 const structures=buildStructures(scene,track);
 const updateForest=buildForest(scene,track,terrain,maps);
 const spray=buildSpray(scene,track);
 const car=makeCar({color:0xff4711});scene.add(car);
 // Draw opaque occluders before layered foliage and distant water.
 car.traverse(m=>{if(m.isMesh&&!m.material.transparent)m.renderOrder=-6});
 scene.traverse(m=>{if(m.isMesh&&m.name==='Tunnel lining')m.renderOrder=-5});
 road.group.renderOrder=-3;

 const capture=reflections(renderer,scene,road,car,type);
 const post=compositor(renderer,type);
 const pilot=makePilot(renderer,scene,key,track,road,type,makeCabin(),makeWheel(),capture.texture);
 coachwork(car,pilot.scene);
 let quality=2,frame=0,old=-1000,mode='',aspect=1,oldCamera=-1,previousSeat=false,dirty=true;
 const daylight=buildLight(scene,track,car,key,fill,hemi);
 function resize(w,h,q=quality,scale=1,photo=false){
  quality=q;dirty=true;aspect=w/h;
  const px=photo?Math.min(3840/Math.max(w,h),Math.sqrt(8294400/w/h)):Math.min(scale,[1,1.5,2.5][q],Math.sqrt([1080000,2100000,5600000][q]/w/h));
  w=Math.max(2,Math.round(w*px));h=Math.max(2,Math.round(h*px));
  camera.aspect=aspect;renderer.setSize(w,h,false);
  post.resize(w,h,photo?0:[0,2,4][q]);
  road.target.setSize(Math.floor(w*[.4,.6,photo?1:.875][q]),Math.floor(h*[.32,.5,photo?1:.625][q]));
 }
 function render(state,opts={}){
  const {s=0,x=0,speed=0,steer=0,slide=0,boost=false,countdown=0}=state;
  const {time=0,dt=1/60,view='drive',cam=0}=opts;
  const hero=view==='home',photo=view==='photo',still=hero||photo;
  const drivingSeat=cam===3&&(!still||opts.seat);
  camera.near=drivingSeat?.056:.115;
  const cut=Math.abs(s-old)>15||mode!==view||cam!==oldCamera||!!drivingSeat!==previousSeat||dirty;
  old=s;mode=view;oldCamera=cam;previousSeat=!!drivingSeat;dirty=false;
  const f=track.pose(s,x);
  terrain.update(s);structures(s,time,countdown);
  const yaw=Math.atan2(-f.t.x,-f.t.z);
  car.position.copy(f.p);
  car.rotation.set(Math.asin(f.t.y),yaw-slide,steer*.011*Math.min(1,speed*.11),'YXZ');
  car.userData.update(dt,{...state,time});
  car.visible=!drivingSeat&&(still||cam!==2);
  spray(state,dt,time,still||cam===2);
  const target=f.p.clone(),pos=camera.position;
  camera.up.set(0,1,0);
  if(drivingSeat){
   pilot.aim(camera,car,state,f,opts,dt,cut,aspect);
  }else if(still){
   const a=opts.angle??.91,d=opts.distance??7.5;
   const framing=hero&&aspect>1.1?1.74:1.30;
   camera.zoom=Math.min(1.2,aspect/framing);
   pos.copy(f.p).addScaledVector(f.r,Math.sin(a)*d).addScaledVector(f.t,-Math.cos(a)*d);
   pos.y+=opts.height??1.13;target.y+=opts.aim??.71;
   camera.fov=opts.fov??32;
   camera.setViewOffset(aspect*1000,1000,(opts.shift??(hero&&aspect>1.1?-.156:0))*aspect*1000,hero&&aspect<=1.1?-88:0,aspect*1000,1000);
  }else{
   camera.clearViewOffset();camera.zoom=1;
   const v=clamp(speed/95),turbo=state.burst||0;
   const dist=[6.95,5.32,-1.65][cam],height=[2.36,1.36,.92][cam];
   const other=track.pose(s+Math.max(4,speed*.21),x*.87,.88);
   pos.copy(f.p).addScaledVector(f.t,-dist).addScaledVector(f.r,-slide*dist*.19);
   pos.y+=height+.028*Math.sin(time*33)*turbo+.009*v*Math.sin(s*1.2);
   target.copy(f.p).addScaledVector(f.t,11).lerp(other.p,.53);target.y+=cam===2?.14:-.24;
   camera.fov=([56,59,68][cam]+v*7+turbo*6)*clamp(1.62/aspect,1,1.39);
  }
  if(!drivingSeat){camera.lookAt(target);if(!still)camera.rotateZ(steer*.024*clamp(speed/40))}
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
  const light=daylight(f,state,opts,dt,cut,still,quality,time);
  updateForest(s,false,light);
  sky(time,camera.position,light,camera);
  renderer.info.reset();renderer.shadowMap.needsUpdate=cut||(!still&&light.inside<.995);
  renderer.setRenderTarget(null);
  // Render the shadow map once, with all hero meshes casting into the reflection.
  if(cut||!hero||frame%2===0)road.reflect(renderer,camera,f,drivingSeat,opts);
  if(cut||!still||drivingSeat){
   updateForest(s,true);
   if(cut||!still)capture.refresh(cut,quality===0&&frame%2===1);
   if(drivingSeat)pilot.prepare(camera,car,state,f,opts,dt,light,frame,cut);
   updateForest(s,false);
  }
  post.render(scene,camera,{time,dt,light,key,cut,glass:opts.glass!==false,pilot:drivingSeat?pilot:null,focus:pos.distanceTo(target),iris:still&&!drivingSeat?(opts.iris??.0029):0,
   motion:cut||still||opts.blur===false?0:clamp(speed/67)*clamp(.009/Math.max(.004,dt),.14,.9),
   exposure:(opts.exposure??1.06)*light.env});
  frame++;
 }
 return {render,resize,renderer,camera,scene,hdr,car,pilot};
}
