import * as T from 'three';
import {preview} from './drive.js';
import {smooth,ease} from './track.js';

// Collimated turn advisory. The atlas contains both directions, in the
// same 8 m increments as the route preview. No per-frame canvas upload.
export function makeProjection(scene,track){
 const atlas=document.createElement('canvas');atlas.width=640;atlas.height=128*26;
 const c=atlas.getContext('2d');c.lineJoin='round';c.lineCap='round';
 for(let i=0;i<26;i++)for(const sign of [-1,1]){
  c.save();c.translate(sign===1?320:0,i*128);
  c.strokeStyle='white';c.fillStyle='white';c.shadowColor='#07100e';c.shadowBlur=8;
  c.save();c.translate(64,0);c.scale(sign,1);c.lineWidth=8;
  c.beginPath();c.moveTo(-18,91);c.bezierCurveTo(-18,67,-15,49,30,49);c.stroke();
  c.beginPath();c.moveTo(11,30);c.lineTo(31,49);c.lineTo(11,68);c.stroke();c.restore();
  c.font='600 60px Barlow,Arial,sans-serif';c.textAlign='right';c.fillText(i*8,222,82);
  c.font='600 36px Barlow,Arial,sans-serif';c.textAlign='left';c.fillText('m',238,82);
  c.restore();
 }
 const tex=new T.CanvasTexture(atlas);tex.minFilter=T.LinearMipMapLinearFilter;tex.anisotropy=2;
 const u={marks:{value:tex},entry:{value:new T.Vector2()},strength:{value:0},warn:{value:0}};
 const m=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,depthTest:true,
  vertexShader:`varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 p;uniform vec2 entry;uniform float strength,warn;uniform sampler2D marks;
   void main(){
    vec2 uv=(p+entry)/vec2(2.,26.);
    float ink=texture2D(marks,uv).a;
    float halo=textureLod(marks,uv,3.8).a;
    vec3 tint=mix(vec3(1.48,1.28,.86),vec3(1.9,.5,.072),warn);
    gl_FragColor=vec4(mix(vec3(.008,.013,.016),tint,ink),strength*min(.95,ink+.86*halo));
   }`
 });
 const pane=new T.Mesh(new T.PlaneGeometry(.274,.1096),m);
 pane.position.set(-.441,-.264,-2.12);pane.rotation.y=.163;
 pane.frustumCulled=false;pane.renderOrder=2048;scene.add(pane);
 let side=0;
 return (dt,a,opts,cut)=>{
  const hint=preview(track,a.s,a.speed),d=hint.dist;
  const active=opts.projection!==false&&!opts.seat&&a.speed>12&&Math.abs(hint.k)>.0036&&d>12&&d<154;
  const intensity=active ? .82*(1.-smooth(122,154,d))*smooth(11,29,d):0;
  if(active){
   if(side!==Math.sign(hint.k))u.strength.value=0;
   side=Math.sign(hint.k);
   u.entry.value.set(side>0?1:0,25-Math.round(d/8));
   u.warn.value=smooth(.97,1.26,a.speed/hint.limit);
  }
  u.strength.value=cut?intensity:ease(u.strength.value,intensity,11,dt);
  if(opts.projection===false||opts.seat)u.strength.value=0;
  pane.visible=u.strength.value>.008;
 };
}
