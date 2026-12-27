import * as T from 'three';
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js';
import {glassGLSL,mistShader,metering,windshield} from './air.js';
const vertexShader=`
varying vec2 v;
void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
const pass=(uniforms,fragmentShader)=>new FullScreenQuad(new T.ShaderMaterial({uniforms,fragmentShader,vertexShader,depthTest:false,depthWrite:false}));
export function compositor(renderer,type){
 const sceneRT=new T.WebGLRenderTarget(4,4,{type,depthTexture:new T.DepthTexture(4,4,T.UnsignedIntType),samples:4});
 const chain=Array.from({length:5},()=>new T.WebGLRenderTarget(4,4,{type,depthBuffer:false}));
 const blur={src:{value:null},size:{value:new T.Vector2()},cut:{value:0}};
 const down=pass(blur,`
 varying vec2 v;uniform sampler2D src;uniform vec2 size;uniform float cut;
 void main(){
  vec2 h=size*1.18;
  vec3 c=texture2D(src,v).rgb*4.+texture2D(src,v+h).rgb+texture2D(src,v-h).rgb+texture2D(src,v+h*vec2(-1,1)).rgb+texture2D(src,v+h*vec2(1,-1)).rgb;
  c*=.125;
  float l=max(c.x,max(c.y,c.z));
  gl_FragColor=vec4(min(c*max(.0,l-cut)/max(.001,l),vec3(8.)),1.);
 }`);
 const adapted=[0,1].map(()=>new T.WebGLRenderTarget(1,1,{type,depthBuffer:false}));
 const atmosphere=new T.WebGLRenderTarget(256,144,{type,depthBuffer:false});
 const atm={zTex:{value:sceneRT.depthTexture},depthLight:{value:null},limits:{value:null},rayTransform:{value:new T.Matrix4()},lightVP:{value:null},beamLocal:{value:null},origin:{value:null},towardsSun:{value:null},tunnel:{value:0},phase:{value:0}};
 const meter={imageIn:{value:sceneRT.texture},previous:{value:null},interval:{value:0},seed:{value:0},inside:atm.tunnel,depthIn:atm.zTex,disc:{value:new T.Vector3()}};
 const mist=pass(atm,mistShader),expose=pass(meter,metering);
 const u={glassRay:{value:new T.Matrix4()},interior:{value:0},beads:{value:windshield()},glassPower:{value:1},
  volumeTex:{value:atmosphere.texture},meterTex:{value:null},img:{value:sceneRT.texture},depth:{value:sceneRT.depthTexture},inv:{value:new T.Vector2()},toOld:{value:new T.Matrix4()},
  sun:{value:new T.Vector3()},focus:{value:6},iris:{value:0},motion:{value:0},exposure:{value:1},clock:{value:0},nf:{value:new T.Vector2()}};
 chain.forEach((rt,i)=>u['b'+i]={value:rt.texture});
 const grade=pass(u,`
 varying vec2 v;
 uniform sampler2D volumeTex,meterTex;
 uniform sampler2D img,depth,b0,b1,b2,b3,b4;
 uniform vec2 inv,nf;uniform vec3 sun;uniform float focus,iris,motion,exposure,clock;uniform mat4 toOld;
 ${glassGLSL}
 float zAt(vec2 p){float d=texture2D(depth,p).x;return nf.x*nf.y/(nf.y+d*(nf.x-nf.y));}
 float random(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
 vec3 lens(vec2 p,float z,float noise){
  vec3 c=texture2D(img,p).rgb;
  if(iris>0.){
   float radius=clamp(abs(1.-focus/z)*iris,0.,.013);
   if(radius<inv.y*.36)return c;
   vec2 r=vec2(cos(noise*6.28),sin(noise*6.28))*radius;
   vec3 w=vec3(1.);
   for(int k=0;k<20;k++){
    r=mat2(-.73737,.67549,-.67549,-.73737)*r;
    vec2 q=p+r*vec2(inv.x/inv.y,1.)*sqrt((float(k)+.5)*.05);
    vec3 x=texture2D(img,q).rgb;
    float amount=smoothstep(.06,.45,abs(1.-focus/zAt(q)))+.06;
    vec3 b=amount*(1.+min(x,vec3(4.))*1.9);
    c+=x*b;w+=b;
   }
   return c/w;
  }
  if(motion>.01&&z>3.&&texture2D(img,p).a>.49){
   vec4 h=toOld*vec4(vec3(p,texture2D(depth,p).r)*2.-1.,1.);
   vec2 d=clamp(h.xy/h.w*.5+.5-p,vec2(-.065),vec2(.065))*motion;
   if(dot(d/inv,d/inv)<.16)return c;
   float weight=1.;
   for(int i=1;i<=8;i++){
    vec2 q=p+d*((float(i)+noise-1.)*.125-.5);
    float k=smoothstep(.1,.86,zAt(q)/z);
    vec4 sampleColor=texture2D(img,q);k*=sampleColor.a;c+=sampleColor.rgb*k;weight+=k;
   }
   return c/weight;
  }
  return c;
 }
 vec3 film(vec3 x){
  x=max(vec3(0.),x);
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
 }
 void main(){
  vec2 p=v-.5;float noise=random(gl_FragCoord.xy+fract(clock)*64.);
  float z=zAt(v);
  vec3 c=lens(v,z,noise);
  if(z<2.1&&interior>.5){
   // Evaluate local contact occlusion in metres at the scale of the rim,
   // leather joints, paddles and the lip around the instrument cluster.
   vec2 dir=vec2(cos(noise*6.28),sin(noise*6.28));
   vec2 ratio=vec2(inv.x/inv.y,1.);
   float cavity=0.;
   for(int j=0;j<12;j++){
    dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
    float rad=(.0012+float(j)*.00165);
    vec2 dq=dir*ratio*rad/max(.4,z);
    float delta=z-zAt(v+dq);
    float horizon=smoothstep(.0004+rad*.54,.002+rad*2.4,delta);
    cavity+=horizon*(1.-smoothstep(.038,.128,delta));
   }
   c*=max(.47,1.-.081*cavity);
  }else if(z<60.){
   float ao=0.;
   vec2 dir=vec2(cos(noise*6.28),sin(noise*6.28))*vec2(inv.x/inv.y,1.);
   for(int j=1;j<=8;j++){
    dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
    float a=z-zAt(v+dir*float(j)*min(.002,.019/z));
    ao+=smoothstep(.015,.16,a)*(1.-smoothstep(.18,1.3,a));
   }
   c*=1.-ao*.037;
  }
  vec3 bloom=texture2D(b0,v).rgb*.075+texture2D(b1,v).rgb*.088+texture2D(b2,v).rgb*.10+texture2D(b3,v).rgb*.13+texture2D(b4,v).rgb*.16;
  vec4 mist=texture2D(volumeTex,v);
  float glassSun=0.;
  c+=bloom;
  if(z>2.2)c+=mist.rgb*min(1.,z*.08);

  if(sun.z>0.){
   vec2 aspect=vec2(inv.y/inv.x,1.);
   vec2 delta=(v-sun.xy)*aspect;
   float hot=texture2D(meterTex,vec2(.5)).g;
   glassSun=hot;
   vec2 ghost=(p+(sun.xy-.5)*.67)*aspect;
   float d=length(delta);
   float shafts=0.;
   if(hot>0.)for(int i=0;i<12;i++){
    vec2 uv=mix(v,sun.xy,(float(i)+noise)*.081);
    shafts+=step(.9999997,texture2D(depth,uv).x);
   }
   c+=hot*mix(1.,.31,interior*step(z,2.1))*(vec3(1.,.59,.29)*(.005*shafts*exp(-3.5*d)+.085*exp(-abs(delta.y)*148.-abs(delta.x)*4.))
     +vec3(.011,.024,.016)*(1.-smoothstep(.09,.102,length(ghost)))+vec3(.029,.013,.006)*exp(-98.*abs(length(ghost)-.105)));
  }
  c=laminated(c,bloom,v,z,glassSun,noise);
  c*=1.-dot(p,p)*.48;
  float automatic=texture2D(meterTex,vec2(.5)).r*2.;
  c*=mix(automatic,1.,step(z,2.)*interior*.48);

  c=film(c*exposure*.83);
  c=mix(vec3(dot(c,vec3(.22,.68,.1))),c,1.08);
  c+=vec3(.004,.006,.011)*(1.-smoothstep(.0,.35,c.g));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(noise-.5)/218.;
 }`);
 const prev=new T.Matrix4(),vp=new T.Matrix4(),direction=new T.Vector3();
 return {
  resize(w,h,samples){
   if(sceneRT.samples!==samples){sceneRT.dispose();sceneRT.samples=samples}
   atmosphere.setSize(Math.max(4,w>>2),Math.max(4,h>>2));sceneRT.setSize(w,h);u.inv.value.set(1/w,1/h);
   chain.forEach((rt,i)=>rt.setSize(Math.max(2,w>>(i+1)),Math.max(2,h>>(i+1))));
  },
  render(scene,camera,{focus,iris,motion,exposure,time,dt,light,pilot,key,cut,glass}){
   renderer.setRenderTarget(sceneRT);
   // Identical projection and clip planes. Keep MSAA samples live until
   // the cockpit and the translucent side windows have been composited.
   if(pilot){
    const clear=renderer.autoClear;
    sceneRT.deferResolve=true;
    pilot.draw();
    renderer.autoClear=false;
    renderer.render(scene,camera);
    sceneRT.deferResolve=false;
    pilot.glaze();
    renderer.autoClear=clear;
   }else renderer.render(scene,camera);
   vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
   u.toOld.value.copy(vp).invert().premultiply(prev);prev.copy(vp);
   u.nf.value.set(camera.near,camera.far);u.clock.value=time;
   u.sun.value.copy(light.sun).multiplyScalar(400).add(camera.position).project(camera).multiplyScalar(.5).addScalar(.5);
   u.sun.value.z=camera.getWorldDirection(direction).dot(light.sun);
   u.focus.value=focus;u.iris.value=iris;u.motion.value=motion;u.exposure.value=exposure;
   u.interior.value=pilot?1:0;u.glassPower.value=glass?1:0;
   if(pilot)u.glassRay.value.extractRotation(pilot.eye.matrixWorld).multiply(camera.projectionMatrixInverse);
   atm.rayTransform.value.extractRotation(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
   atm.limits.value=u.nf.value;atm.depthLight.value=key.shadow.map.texture;
   atm.lightVP.value=key.shadow.matrix;atm.origin.value=camera.position;
   atm.towardsSun.value=light.sun;atm.tunnel.value=light.inside;atm.phase.value=light.warmth;
   atm.beamLocal.value=light.beam.value;
   renderer.setRenderTarget(atmosphere);mist.render(renderer);
   meter.disc.value.copy(u.sun.value);meter.interval.value=dt;meter.seed.value=cut||!dt?1:0;
   meter.previous.value=adapted[1].texture;
   renderer.setRenderTarget(adapted[0]);expose.render(renderer);
   u.meterTex.value=adapted[0].texture;adapted.reverse();
   let from=sceneRT;
   for(const rt of chain){
    blur.src.value=from.texture;blur.cut.value=from===sceneRT?.76:0;
    blur.size.value.set(1/from.width,1/from.height);
    renderer.setRenderTarget(rt);down.render(renderer);from=rt;
   }
   renderer.setRenderTarget(null);grade.render(renderer);
  }
 };
}
