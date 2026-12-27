import {visibility} from './ambience.js';
import * as T from 'three';
import {extend,eachMaterial} from './light.js';
import {clamp,ease,smooth} from './track.js';
const V=(...a)=>new T.Vector3(...a);
const seat=V(-.342,1.061,.215);

import {makeProjection} from './projection.js';
import {rearward} from './optics.js';

// Geometry stays close to local zero even at the last bend. A world shadow
// transform maps the same bridge cables and trees onto the interior materials.
export function makePilot(renderer,world,key,track,road,type,cabin,wheel,liveMap){
 const scene=new T.Scene(),eye=new T.PerspectiveCamera(),mount=new T.Matrix4();
 const rear=rearward(renderer,world,road,type,cabin.userData.mirrors,eye);
 scene.environment=world.environment;
 scene.add(cabin,wheel);
 const lens=cabin.userData.lens; lens.reflection.value=liveMap;
 // One byte per vertex from a short-range, two-sided visibility bake.
 // Apply only to the ambient lobes. Direct sunlight still uses live shadows.
 for(const mesh of cabin.children){
  if(!mesh.castShadow||!visibility[mesh.name])continue;
  const raw=atob(visibility[mesh.name]),g=mesh.geometry;
  if(raw.length!==g.attributes.position.count)continue;
  g.setAttribute('aperture',new T.BufferAttribute(Uint8Array.from(raw,v=>v.charCodeAt(0)),1,true));
  extend(mesh.material,'cavity',s=>{
   s.vertexShader='attribute float aperture;varying float lightAccess;\n'+s.vertexShader
    .replace('#include <begin_vertex>','#include <begin_vertex>\nlightAccess=aperture;');
   s.fragmentShader='varying float lightAccess;\n'+s.fragmentShader
    .replace('#include <aomap_fragment>',`
     #include <aomap_fragment>
     reflectedLight.indirectDiffuse*=mix(.20,1.,lightAccess);
     reflectedLight.indirectSpecular*=mix(.16,1.,lightAccess);
    `);
  });
 }
 // Early-Z: the opaque cockpit goes first. Keep glass and the collimated
 // direction guide for the last, blended pass into the same MSAA target.
 const glazing=new T.Scene();
 const side=cabin.children.find(m=>m.name==='Side glass');
 if(side){
  glazing.add(side);
  side.material=new T.ShaderMaterial({name:'Laminated side windows',side:T.DoubleSide,
   depthWrite:false,transparent:true,forceSinglePass:true,uniforms:lens,
   vertexShader:`varying vec3 d;varying vec3 n;
   void main(){d=position-cameraPosition;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec3 d;varying vec3 n;uniform samplerCube reflection;uniform mat3 orientation;
   void main(){
    vec3 r=normalize(d),N=normalize(n);
    vec3 mirror=reflect(r,N);
    vec3 through=textureLod(reflection,orientation*mirror,2.4).rgb;
    float k=pow(1.-abs(dot(r,N)),3.);
    gl_FragColor=vec4(through*.37+vec3(.009,.024,.036),.058+.14*k);
   }`
  });
 }
 const project=makeProjection(glazing,track);
 const sun=new T.DirectionalLight(0xffe1b4,3.9),bounce=new T.DirectionalLight(0xaccbff,.78);
 sun.castShadow=true;sun.shadow.normalBias=.0013;sun.shadow.bias=-.00034;
 sun.shadow.mapSize.set(1536,1536);
 sun.target.position.set(.24,-.21,-.65);
 Object.assign(sun.shadow.camera,{left:-1.52,right:1.52,top:1.52,bottom:-1.52,near:.4,far:6.5});
 sun.shadow.camera.updateProjectionMatrix();
 const ambient=new T.HemisphereLight(0xddefff,0xcc9480,1.22);
 const lamps=[new T.PointLight(0xffa963,0,10,1.5),new T.PointLight(0xffdc9a,0,10,1.5)];
 bounce.position.set(.4,.1,1.8);
 scene.add(sun,sun.target,ambient,bounce,...lamps);
 const u={fromBody:{value:new T.Matrix4()},outsideDepth:{value:null},externalShadow:{value:new T.Matrix4()},
          apertureLight:{value:new T.Vector4()},stratus:{value:null},shadowDrift:{value:new T.Vector4()}};
 eachMaterial(scene,m=>{
  if(!m.isMeshStandardMaterial&&!m.isMeshBasicMaterial)return;
  const polish=m.isMeshStandardMaterial&&m.roughness<.48;
  extend(m,polish?'polished':'driver',shader=>{
   if(!m.transparent)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor.a=0.;');
   if(m.isMeshBasicMaterial)return;
   Object.assign(shader.uniforms,u);
   if(polish){
    shader.uniforms.onboard={value:liveMap};
    const env=T.ShaderChunk.envmap_physical_pars_fragment.replace('return envMapColor.rgb * envMapIntensity;',`
     vec3 dir=mat3(fromBody)*reflectVec;
     vec3 exterior=textureLod(onboard,dir,roughness*6.8).rgb;
     float opening=smoothstep(-.13,.16,reflectVec.y)*(1.-smoothstep(.55,.94,reflectVec.y));
     #ifdef USE_CLEARCOAT
      return mix(exterior,envMapColor.rgb,.095)*envMapIntensity;
     #else
      return mix(envMapColor.rgb,exterior*.78,opening*.72)*envMapIntensity;
     #endif
    `);
    shader.fragmentShader='uniform samplerCube onboard;\n'+shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',env);
   }
   const code=T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',`
    getDirectionalLightInfo( directionalLight, directLight );
    #if UNROLLED_LOOP_INDEX == 0
     directLight.color*=screening;
    #endif
   `);
   shader.fragmentShader=`
    uniform mat4 externalShadow,fromBody;
    uniform sampler2D outsideDepth,stratus;
    uniform vec4 shadowDrift,apertureLight;
   `+shader.fragmentShader.replace('#include <lights_fragment_begin>',`
    vec3 localPosition=cameraPosition-vViewPosition*mat3(viewMatrix);
    vec3 worldPt=(fromBody*vec4(localPosition,1.)).xyz;
    vec3 projected=(externalShadow*vec4(localPosition,1.)).xyz;
    float through=0.;
    for(int axis=0;axis<4;axis++){
     vec2 shift=(vec2(axis/2,axis%2)-.5)*.00033;
     float tap=unpackRGBAToDepth(texture2D(outsideDepth,projected.xy+shift));
     through+=.25*step(projected.z-.00016,tap);
    }
    float screening=(.04+.96*through)*texture2D(stratus,(worldPt.xz+worldPt.y*shadowDrift.zw)/680.+shadowDrift.xy).r;
   `+code).replace('#include <lights_fragment_end>',`
    #include <lights_fragment_end>
    // Broad window fill: light falls off below the scuttle and takes the
    // colour of the near environment. The source also moves under bridges.
    vec3 bodyN=normal*mat3(viewMatrix);
    float bounceAccess=smoothstep(-.73,-.22,localPosition.y);
    float sideWindow=abs(bodyN.x)*smoothstep(.21,.79,abs(localPosition.x-.342));
    float windshield=saturate(.5+.5*bodyN.y-.42*bodyN.z);
    float incident=bounceAccess*(windshield+.42*sideWindow);
    vec3 cabinFill=mix(vec3(.55,.61,.71),apertureLight.rgb,
      saturate(incident)*(.43+.57*screening));
    reflectedLight.indirectDiffuse*=cabinFill;
    reflectedLight.indirectSpecular*=mix(cabinFill,vec3(.91),.46);
    // Soft proximity shadow of the rim on the lower instrument housing.
    vec3 offset=localPosition-vec3(0.,-.355,-.50);
    float profile=abs(length(offset.xy*vec2(.92,1.24))-.20);
    float contact=saturate(1.-profile*9.)*smoothstep(-.32,-.05,offset.z)*(1.-smoothstep(-.05,.02,offset.z));
    reflectedLight.indirectDiffuse*=1.-.42*contact;
   `);
  });
 });
 let last=0,acc=0,lean=0,tilt=0,preview=0,shift=0,gear=1;
 const first=track.zones.find(z=>z.name==='tunnel').start+2.57;
 const warmLamp=V(.88,.44,.17),inv=new T.Quaternion(),localDir=V();
 function aim(camera,car,state,f,opts,dt,cut,aspect){
  const {speed=0,s=0,burst=0,hit=0,steer=0,slide=0,time=0}=state;
  const v=clamp(speed/85),shake=clamp(hit*2),phase=opts.time||time;
  if(cut){last=speed;acc=lean=preview=tilt=shift=0;gear=state.gear}
  if(dt>0){
   if(gear!==state.gear)shift=1;
   gear=state.gear;shift=ease(shift,0,15,dt);
   acc=ease(acc,clamp((speed-last)/dt*.048,-1,1),7,dt);last=speed;
   lean=ease(lean,clamp(f.k*speed*speed*.027+steer*.27,-1,1),6,dt);
   tilt=ease(tilt,clamp(-acc*.013+shift*.006,-.02,.02),11,dt);
   preview=ease(preview,clamp(track.at(s+speed*.28).k*speed*.18,-.105,.105),6,dt);
  }
  const vibration=Math.sin(phase*54)+.63*Math.sin(s*1.76);
  eye.position.set(-lean*.021+shake*.006*Math.cos(phase*57),-.005*shift+(v*.00125+shake*.009)*vibration,.019*acc+.015*burst);
  const roll=-.023*lean+.009*shake*Math.sin(phase*69);
  eye.rotation.set(-.095-tilt+(opts.pitch||0)+.002*shake*vibration,
   (opts.look||0)-preview+slide*.64,roll,'YXZ');
  eye.updateMatrixWorld();
  camera.clearViewOffset();camera.zoom=1;
  camera.fov=(opts.fov??(62+v*1.4+burst*2.1))*clamp(1.3/aspect,1,1.41);
  mount.makeRotationFromQuaternion(car.quaternion).setPosition(seat.clone().applyQuaternion(car.quaternion).add(car.position));
  camera.position.copy(eye.position).applyMatrix4(mount);
  camera.quaternion.copy(car.quaternion).multiply(eye.quaternion);
 }
 function prepare(camera,car,state,f,opts,dt,light,frame,cut){
  const {s=0}=state,inside=light.inside;
  eye.projectionMatrix.copy(camera.projectionMatrix);
  eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  inv.copy(car.quaternion).invert();
  lens.orientation.value.setFromMatrix4(mount);
  lens.env.value.set(.53+.36*light.warmth,.65,.82-.41*light.warmth).lerp(warmLamp,inside);
  scene.environmentRotation.setFromQuaternion(inv);
  scene.environmentIntensity=(.62-.15*light.warmth)*(1.-inside*.79);
  localDir.copy(light.sun).applyQuaternion(inv);
  sun.position.copy(sun.target.position).addScaledVector(localDir,3.6);
  sun.color.copy(key.color);sun.intensity=key.intensity*1.19;
  const sideSun=localDir.x,fall=light.warmth;
  u.apertureLight.value.set(1.36+fall*.47,1.23-.11*fall,1.13-.50*fall,inside);
  ambient.intensity=1.42-.15*fall-inside*.99;
  ambient.color.setRGB(.955+.12*fall,1.,1.1-.33*fall);
  bounce.position.set(-1.8*sideSun,.57,1.5);
  bounce.color.setRGB(.94+.08*fall,.885-.09*fall,.816-.16*fall);
  bounce.intensity=.88-.65*inside;
  

  const n=Math.floor((s-first)/7.8);
  for(let i=0;i<2;i++){
   const lamp=lamps[i],d=first+(n+i)*7.8-s;
   lamp.position.set(.31+Math.sin(s*.079)*.65-(state.x||0)*.5,1.86,-d);
   lamp.intensity=inside*(1.-smooth(3.2,7.75,Math.abs(d)))*8.4;
  }
  u.fromBody.value.copy(mount);u.externalShadow.value.multiplyMatrices(key.shadow.matrix,mount);
  u.outsideDepth.value=key.shadow.map?.texture||null;
  u.stratus.value=light.clouds.value;u.shadowDrift.value.copy(light.drift.value);
  const instruments={x:0,gear:1,steer:0,energy:1,rpm:.12,speed:0,splits:[],...state,inside,time:opts.time,zone:f.zone,length:track.length,track};
  cabin.userData.update?.(dt,instruments);
  wheel.userData.update?.(dt,instruments);
  project(dt,instruments,opts,cut);
  rear(car,light.quality,frame,cut);
 }
 return {aim,prepare,eye,scene,draw(){
  renderer.shadowMap.needsUpdate=sun.intensity>.01||!sun.shadow.map;
  renderer.render(scene,eye);
 },glaze(){
  renderer.render(glazing,eye);
 }};
}
