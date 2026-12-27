import * as T from 'three';
import {clamp,rng,smooth} from './track.js';

// All particles stay in world space after leaving the wheel or guardrail.
// The same batch can be seen in a road reflection and the chase camera.
function particles(root,capacity,mist){
 const g=new T.InstancedBufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
 g.setIndex([0,1,2,0,2,3]);
 const field=(name,size)=>{
  const attr=new T.InstancedBufferAttribute(new Float32Array(capacity*size),size);
  attr.setUsage(T.DynamicDrawUsage);g.setAttribute(name,attr);return attr;
 };
 const centers=field('origin',3),axes=field('axis',4),colors=field('tint',4);
 const mat=new T.ShaderMaterial({
  depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true,
  blending:mist?T.NormalBlending:T.AdditiveBlending,
  vertexShader:`
   attribute vec3 origin;
   attribute vec4 axis,tint;
   varying vec4 radiance;
   varying vec2 q;
   void main(){
    q=position.xy;
    vec4 p=viewMatrix*vec4(origin,1.);
    radiance=vec4(tint.xyz,tint.w*smoothstep(.44,1.98,-p.z));
    ${mist?`
    vec2 u=axis.xy;
    p.xy+=axis.w*(u*q.x+vec2(-u.y,u.x)*q.y*axis.z);
    `:`
    vec3 v=mat3(viewMatrix)*axis.xyz;
    vec2 u=normalize(v.xy+vec2(.00001,0.));
    p.xyz+=v*q.y;
    p.xy+=axis.w*(vec2(-u.y,u.x)*q.x+u*q.y);
    `}
    gl_Position=projectionMatrix*p;
   }`,
  fragmentShader:`
   varying vec4 radiance;
   varying vec2 q;
   void main(){
    ${mist?`
    float r=dot(q,q);
    float puff=.68+.21*sin(q.x*10.+1.9*sin(q.y*5.))*cos(q.y*9.)
                  +.11*sin(q.x*22.-6.*q.y)*sin(q.y*26.+q.x);
    float alpha=pow(max(0.,1.-r),2.2)*puff;
    `:`
    float alpha=exp(-3.7*q.x*q.x)*(1.-smoothstep(.12,1.,abs(q.y)));
    `}
    gl_FragColor=vec4(radiance.rgb,radiance.a*alpha);
   }`
 });
 const mesh=new T.Mesh(g,mat);mesh.name=mist?'Wheel wake':'Droplets and rail sparks';
 mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=mist?4:5;root.add(mesh);
 const pool=Array.from({length:capacity},()=>({life:0}));
 let cursor=0;
 function take(){
  const p=pool[cursor];cursor=(cursor+1)%capacity;return p;
 }
 function reset(){
  for(const p of pool)p.life=0;
  g.instanceCount=0;mesh.visible=false;
 }
 function update(dt,f,speed){
  let n=0;
  for(const p of pool){
   if(p.life<=0)continue;
   p.age+=dt;
   if(p.age>=p.life){p.life=0;continue}
   const age=p.age,t=age/p.life;
   const travel=(1-Math.exp(-age*p.drag))/p.drag;
   let y=p.y+p.dy*travel-p.gravity*age*age;
   if(y<0){
    if(!p.spark){p.life=0;continue}
    y=-.28*y;
   }
   centers.setXYZ(n,p.x+p.dx*travel,p.base+p.rise*travel+y,p.z+p.dz*travel);
   let alpha=p.a*(1-t)*(1-t);
   if(mist){
    const theta=p.angle+t*p.spin;
    axes.setXYZW(n,Math.cos(theta),Math.sin(theta),p.aspect,p.size+p.grow*age);
    alpha*=.52+.48*smooth(0,.022,age);
   }else{
    const blur=p.exposure;
    axes.setXYZW(n,(p.dx-f.t.x*speed)*blur,(p.dy-2*p.gravity*age)*blur,(p.dz-f.t.z*speed)*blur,p.size);
    if(p.spark)alpha*=.65+.35*Math.sin(p.angle+age*103);
   }
   colors.setXYZW(n,p.r,p.g,p.b,alpha);n++;
  }
  mesh.visible=n>0;g.instanceCount=n;
  if(n)for(const attr of [centers,axes,colors]){
   attr.clearUpdateRanges();attr.addUpdateRange(0,n*attr.itemSize);attr.needsUpdate=true;
  }
 }
 return {take,reset,update};
}

// Integrate emissive density in two small boxes mounted to the titanium
// outlets. Ray direction follows the actual pass camera, including mirrors.
function afterburn(root){
 const mat=new T.ShaderMaterial({
  transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  uniforms:{seconds:{value:0},thrust:{value:0}},
  vertexShader:`
   varying vec3 point,eye;
   varying float salt;
   void main(){
    mat4 nozzle=modelMatrix*instanceMatrix;
    vec3 offset=vec3(0.,0.,.57);
    eye=(inverse(nozzle)*vec4(cameraPosition,1.)).xyz+offset;
    point=position+offset;
    salt=instanceMatrix[3].x*7.;
    gl_Position=projectionMatrix*viewMatrix*nozzle*vec4(position,1.);
   }`,
  fragmentShader:`
   varying vec3 point,eye;
   varying float salt;
   uniform float seconds,thrust;
   void main(){
    if(eye.z<0.)discard;
    vec3 ray=normalize(point-eye);
    vec3 bound=vec3(.21,.21,.57);
    vec3 limits=(sign(ray)*bound+vec3(0.,0.,.57)-point)/(ray+vec3(1.e-7));
    float ds=min(limits.x,min(limits.y,limits.z))/20.;
    float phase=seconds*56.+salt;
    float reach=.12+(.58+.11*sin(phase)+.063*cos(phase*2.57))*thrust;
    vec3 sum=vec3(0.);
    for(int i=0;i<20;i++){
     vec3 p=point+ray*ds*(.5+float(i));
     float u=p.z/reach;
     if(u>1.13)continue;
     float wobble=phase-42.*p.z;
     p.xy+=u*vec2(.023*sin(wobble*.52),.019*cos(.54*wobble)-.034*u);
     float width=.069+.019*sin(wobble+.54*sin(97.*p.z))-.05*u*u;
     float r=length(p.xy)/max(width,.016);
     float density=(1.-smoothstep(.14,1.36,r))*(1.-smoothstep(.39,1.11,u));
     vec3 jet=mix(vec3(.15,.32,1.4),vec3(1.65,.27,.048),smoothstep(.12,.72,u));
     jet+=vec3(1.56,1.32,1.55)*exp(-5.1*r*r-2.*u);
     sum+=jet*density;
    }
    gl_FragColor=vec4(sum*ds*10.*thrust,1.);
   }`
 });
 const jets=new T.InstancedMesh(new T.BoxGeometry(.42,.42,1.14),mat,2);
 for(let i=0;i<2;i++)jets.setMatrixAt(i,new T.Matrix4().makeTranslation(i?.425:-.425,.446,2.366+.57));
 jets.name='Exhaust afterfire';jets.frustumCulled=false;jets.visible=false;jets.renderOrder=6;
 root.add(jets);
 return (p,q,time,power)=>{
  jets.visible=power>.03;
  if(!jets.visible)return;
  jets.position.copy(p);jets.quaternion.copy(q);
  mat.uniforms.thrust.value=power;mat.uniforms.seconds.value=time%120;
 };
}

export function buildSpray(scene,track){
 const group=new T.Group();group.name='Road spray';scene.add(group);
 const haze=particles(group,384,true),glints=particles(group,768,false),fire=afterburn(group);
 const random=rng(982135),rand=(a,b)=>a+(b-a)*random();
 const wheelCenters=[[-.844,1.52],[.844,1.52],[-.908,-1.17],[.908,-1.17]];
 const axles=wheelCenters.map(()=>({now:new T.Vector3(),last:new T.Vector3(),spray:0,drops:0}));
 const euler=new T.Euler(),rotation=new T.Quaternion(),a=new T.Vector3();
 const tunnel=track.zones.find(z=>z.name==='tunnel');
 let previous=-Infinity,lastHit=0,contact=0;
 return function update(state,dt,time,hidden=false){
  const {s,x=0,speed=0,slide=0,steer=0,hit=0,brake=false,drift=false,burst=0,boost=false}=state;
  const reset=hidden||Math.abs(s-previous)>Math.max(7,speed*dt*2.3)||s<previous-.12;
  if(reset){
   haze.reset();glints.reset();contact=0;lastHit=0;
   for(const w of axles)w.spray=w.drops=0;
  }
  group.visible=!hidden;
  previous=hidden?-Infinity:s;
  if(hidden)return;
  dt=clamp(dt,0,.08);
  const f=track.pose(s,x),{p,t,r}=f;
  rotation.setFromEuler(euler.set(Math.asin(t.y),Math.atan2(-t.x,-t.z)-slide,steer*.011*Math.min(1,speed*.11),'YXZ'));
  const thrust=clamp(Math.max(burst,boost?.53:0))*smooth(4,17,speed);
  fire(p,rotation,time,thrust);
  const v=clamp(speed/86),moving=smooth(4,22,speed),slip=clamp(Math.abs(slide)*3+(drift?.39:0));
  const inside=tunnel?smooth(1,35,Math.min(s-tunnel.start,tunnel.end-s)):0;
  const wake=(.19+.56*v+.36*slip+(brake?.12:0))*moving;
  const distance=speed*dt;
  for(let i=0;i<axles.length;i++){
   const w=axles[i],d=i%2?1:-1,rear=i<2;
   w.now.set(wheelCenters[i][0],.028,wheelCenters[i][1]).applyQuaternion(rotation).add(p);
   if(reset)w.last.copy(w.now).addScaledVector(t,-distance);
   const wet=(.78+.174*Math.sin(s*.73+d*x)+.13*Math.sin(s*.17-d))*(1-.58*inside);
   const spray=moving*distance*(rear?4.6:1.9);
   const drops=moving*distance*wet*(rear?13.3:6.7);
   w.spray+=spray;w.drops+=drops;
   while(w.spray>=1||w.drops>=1){
    const mist=w.spray>=1;
    const age=mist?(--w.spray)/spray:(--w.drops)/drops;
    a.lerpVectors(w.last,w.now,1-age);
    const q=mist?haze.take():glints.take();
    const cross=d*rand(.7,2.8)*(1+.78*slip)-speed*slide*.25;
    const flow=speed*rand(.14,.47);
    q.age=(age-1)*dt;q.life=mist?rand(.17,.32):rand(.096,.248);
    q.drag=mist?3.1:1.52;q.gravity=mist?1.37:5.8;q.spark=false;
    const sx=d*rand(-.098,.143);
    q.x=a.x+r.x*sx;q.z=a.z+r.z*sx;q.base=a.y-.028;
    q.y=rand(.025,.103);q.rise=t.y*flow;
    q.dx=t.x*flow+r.x*cross;q.dz=t.z*flow+r.z*cross;
    q.dy=rand(.42,2.5)*(.54+wake);
    if(mist){
     q.angle=rand(-1.32,1.32);q.spin=rand(-.74,.74);q.aspect=rand(.46,.86);
     q.size=rand(.125,.219);q.grow=rand(2.88,4.33)*(1+slip*.5);
     q.r=.77+inside*.27+(brake&&rear?.41:0);q.g=.84-inside*.28;q.b=.91-inside*.55;
     q.a=wet*wake*(rear?.143:.085);
    }else{
     q.r=1.15;q.g=.96-inside*.35;q.b=.79-inside*.48;
     q.size=rand(.0028,.0085);q.exposure=rand(.00022,.00108);
     q.a=rand(.16,.5)*wake;
    }
   }
   w.last.copy(w.now);
  }
  if(hit>lastHit+.05)contact+=24+Math.floor(v*29);
  if(hit>.36)contact+=distance*7;
  lastHit=hit;
  while(contact>=1){
   contact--;
   const q=glints.take(),d=x>0?1:-1,side=rand(.34,5.24)*-d;
   const flow=speed*rand(.12,.69);
   q.age=-dt*random();q.life=rand(.13,.47);q.drag=2.6;q.gravity=9.4;q.spark=true;
   const back=rand(-.28,1.47);
   const offset=6.349*d-x;
   q.x=p.x+r.x*offset-t.x*back;q.z=p.z+r.z*offset-t.z*back;
   q.y=rand(.35,.68);q.base=p.y-t.y*back;q.rise=t.y*flow;
   q.dx=t.x*flow+r.x*side;q.dz=t.z*flow+r.z*side;
   q.dy=rand(-1.35,4.8);
   q.size=rand(.006,.018);q.exposure=rand(.0014,.0058);q.angle=rand(0,6.28);
   q.r=rand(3.2,6.12);q.g=rand(.88,2.72);q.b=rand(.028,.36);q.a=rand(.75,1);
  }
  haze.update(dt,f,speed);glints.update(dt,f,speed);
 };
}
