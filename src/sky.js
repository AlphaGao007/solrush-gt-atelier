import * as T from 'three';
import {shores} from './shore.js';
import {buildMountains} from './mountains.js';

export const SUN=new T.Vector3(-.34,.225,-1).normalize();
const alpine=`
uniform sampler2D peaks;
uniform vec3 sunDir;
uniform float warmth,daylight,time;
vec3 alps(vec3 d){
 float a=atan(d.x,-d.z)-atan(sunDir.x,-sunDir.z);
 a=atan(sin(a),cos(a));
 float y=asin(clamp(d.y,-1.,1.));
 // Keep a uniform angular texel density, including straight out the side
 // windows. Both cloud strips wrap at the back of the panorama.
 float side=abs(a);
 float x=.625+.318309886*a+.018*sin(time*.009);
 float column=1.-abs(mod(x,2.)-1.);
 float h=437.-672.*max(0.,y);
 vec3 c=texture2D(peaks,vec2(x,1.-max(4.,h)/724.)).rgb;
 float limit=mix(428.,247.,smoothstep(.0,.235,abs(column-.625)));
 limit=min(limit,mix(97.,264.,smoothstep(.232,.335,column)));
 vec3 horizon=mix(vec3(1.,.58,.23),vec3(.264,.326,.418),smoothstep(.10,.96,side));
 float bank=abs(fract(.477464829*a+.001*time+.14)*2.-1.);
 vec2 lowUV=vec2(.456+.363*bank,1.-max(7.,301.-410.*max(0.,y)+10.*sin(3.*a))/724.);
 vec3 lowCloud=texture2D(peaks,lowUV).rgb;
 horizon=mix(horizon,lowCloud,.58*smoothstep(.24,.96,side));
 c=mix(horizon,c,1.-smoothstep(limit-44.,limit,h));
 c*=1.08+1.7*c.r*c.r;
 c=mix(c,vec3(.053,.159,.274),smoothstep(.54,.94,y));
 c=mix(c,vec3(.077,.168,.274),.59*smoothstep(.9,2.,side));
 c*=mix(vec3(.23,.29,.47),vec3(1.08,1.,1.),daylight);
 c*=mix(vec3(.83,.96,1.11),vec3(1.06,1.,.97),warmth);
 float r=length(d-sunDir);
 vec3 tint=mix(vec3(1.,.78,.59),vec3(1.,.49,.17),warmth);
 c+=tint*(25.*(1.-smoothstep(.011,.0125,r))+2.7*exp(-44.*r)+.7*exp(-8.*r))*daylight;
 return mix(c,vec3(.029,.044,.062),smoothstep(.0,.13,-d.y));
}`;

// A low-resolution mirror of the real mountain meshes. Reprojecting the
// cached view is sufficient between frames with only small changes in pose.
function lakeMirror(scene,renderer,world,sky){
 let sync;
 const mirror=new T.PerspectiveCamera();
 const direction=new T.Vector3(),lastDirection=new T.Vector3(),lastPosition=new T.Vector3(0,1e6,0);
 const projection=new T.Matrix4();
 const hdr=renderer.extensions.has('EXT_color_buffer_float');
 const rt=new T.WebGLRenderTarget(640,360,{type:hdr?T.HalfFloatType:T.UnsignedByteType});
 const uniforms={mountainView:{value:rt.texture},waterVP:{value:projection},hasMirror:{value:0}};
 let frame='',lastLight=0;
 function update(cam,light){
  if(!cam?.isPerspectiveCamera||light?.inside>.95)return;
  const q=light?.quality??2,w=[512,832,1280][q],h=Math.round(w/cam.aspect);
  const state=[q,h,cam.fov.toFixed(0),cam.zoom.toFixed(2),cam.view?.offsetX??0].join('/');
  const sun=light?.sunlight??1;
  cam.getWorldDirection(direction);
  if(state===frame&&lastPosition.distanceTo(cam.position)<[10,5,3][q]&&
   lastDirection.dot(direction)>.99976&&Math.abs(lastLight-sun)<.012)return;
  sync??=shores(world,scene,sky);sync();
  frame=state;lastDirection.copy(direction);lastPosition.copy(cam.position);lastLight=sun;
  rt.setSize(w,Math.max(128,Math.min(1216,h)));
  mirror.position.copy(cam.position);mirror.position.y*=-1;
  mirror.up.set(0,1,0).applyQuaternion(cam.quaternion);mirror.up.y*=-1;
  direction.y*=-1;
  mirror.lookAt(direction.add(mirror.position));mirror.updateMatrixWorld();
  mirror.projectionMatrix.copy(cam.projectionMatrix);
  for(const i of [0,5,8,9])mirror.projectionMatrix.elements[i]*=.79;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  projection.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
  const old=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel();
  const sm=renderer.shadowMap,needsUpdate=sm.needsUpdate,enabled=sm.enabled;
  try{
   sm.enabled=false;renderer.setRenderTarget(rt);renderer.render(scene,mirror);
   uniforms.hasMirror.value=1;
  }finally{
   renderer.setRenderTarget(old,face,level);sm.enabled=enabled;sm.needsUpdate=needsUpdate;
  }
 }
 return {uniforms,update};
}

export function skyAndWater(scene,renderer,maps){
 const uniforms={sunDir:{value:SUN.clone()},peaks:{value:maps.massif},time:{value:0},daylight:{value:1},warmth:{value:.82}};
 const sky=new T.Mesh(new T.SphereGeometry(10,48,24),new T.ShaderMaterial({
  uniforms,depthWrite:false,side:T.BackSide,
  vertexShader:`varying vec3 ray;
   void main(){ray=position;gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*ray,1.)).xyww;}`,
  fragmentShader:`varying vec3 ray;`+alpine+`
   void main(){gl_FragColor=vec4(alps(normalize(ray)),1.);}`
 }));
 sky.name='Evening cloud layer';sky.frustumCulled=false;sky.renderOrder=990;
 const reflectionScene=new T.Scene();
 scene.add(sky);reflectionScene.add(sky.clone(false));
 buildMountains(scene,reflectionScene,uniforms,maps);
 const pm=new T.PMREMGenerator(renderer);
 scene.environment=pm.fromScene(reflectionScene,.016,.5,16000,{size:256}).texture;pm.dispose();
 const mirror=lakeMirror(reflectionScene,renderer,scene,uniforms);
 const lake=new T.Mesh(new T.PlaneGeometry(21000,21000),new T.ShaderMaterial({
  uniforms:{...uniforms,...mirror.uniforms,swells:{value:maps.roadN}},side:T.FrontSide,
  vertexShader:`varying vec3 wp;
   void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
  fragmentShader:`varying vec3 wp;uniform sampler2D swells,mountainView;uniform mat4 waterVP;uniform float hasMirror;`+alpine+`
   void main(){
    vec3 d=normalize(wp-cameraPosition);
    vec2 uv=wp.xz*vec2(.005,.013);
    vec2 a=texture2D(swells,uv+time*.002).rg-.5;
    vec2 b=texture2D(swells,uv*3.6-time*.003).rg-.5;
    vec3 n=normalize(vec3((a.x+b.x)*.18,1.,(a.y+b.y)*.33));
    vec3 r=reflect(d,n);
    vec4 coord=waterVP*vec4(wp,1.);
    vec2 projected=.5+.5*coord.xy/max(.01,coord.w);
    vec2 q=projected+n.xz*vec2(.16,.47);
    vec2 border=min(q,1.-q);
    float coverage=smoothstep(.0,.046,min(border.x,border.y))*hasMirror;
    vec3 reflected=texture2D(mountainView,q).rgb;
    if(coverage<.999)reflected=mix(alps(r),reflected,coverage);
    vec3 deep=vec3(.011,.076,.104)*(.54+.46*daylight);
    float grazing=pow(1.-abs(dot(d,n)),4.);
    vec3 c=mix(deep,reflected,.083+.62*grazing);
    c+=vec3(1.,.58,.28)*pow(max(0.,dot(r,sunDir)),700.)*.76*daylight;
    gl_FragColor=vec4(mix(c,vec3(.044,.117,.176),smoothstep(210.,1500.,length(wp-cameraPosition))*.28),1.);
   }`
 }));
 lake.rotation.x=-Math.PI/2;lake.position.z=-2400;lake.name='Lac du Vent';lake.renderOrder=22;scene.add(lake);
 return (time,camPos,light,camera)=>{
  uniforms.time.value=time;
  uniforms.daylight.value=light?.sunlight??1;
  uniforms.warmth.value=light?.warmth??.82;
  uniforms.sunDir.value.copy(light?.sun??SUN);
  mirror.update(camera,light);
 };
}
