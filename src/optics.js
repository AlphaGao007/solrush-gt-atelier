import * as T from 'three';

// Each aperture has its own optical centre and camera. Centre glass
// looks back from the rear deck. The two convex mirrors look down the
// sides of the car, including the real flank of the moving vehicle.
export function rearward(renderer,scene,road,type,mirrors,eye){
 const vp=new T.Matrix4(),frustum=new T.Frustum();
 const slots=Object.entries(mirrors).map(([tag,pane])=>{
  const side=tag==='left'?-1:tag==='right'?1:0;
  const w=side?352:704,h=side?154:184;
  const rt=new T.WebGLRenderTarget(w,h,{type,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const camera=new T.PerspectiveCamera(side?23.9:16.9,w/h,.064,16000);
  const offset=side?new T.Vector3(1.076*side,.981,-.48):new T.Vector3(-.11,1.114,2.37);
  const tilt=new T.Quaternion().setFromEuler(new T.Euler(side?-.107:-.074,Math.PI+.329*side,0,'YXZ'));
  pane.material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{rear:{value:rt.texture},wing:{value:Math.abs(side)}},
   vertexShader:`varying vec2 tc;void main(){tc=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec2 tc;uniform sampler2D rear;uniform float wing;
    void main(){
     vec2 q=(tc-.5)*vec2(-1.,1.);
     vec2 lens=q*(.975-.08*wing+dot(q,q)*.193*wing);
     vec3 c=texture2D(rear,lens+.5).rgb;
     float rim=smoothstep(.38,.497,max(abs(q.x),abs(q.y)));
     c*=mix(vec3(.69,.803,.908),vec3(.588,.744,.84),wing)*(1.-.43*dot(q,q)-.135*rim);
     gl_FragColor=vec4(c+.006+vec3(.007,.017,.036)*rim,0.);
    }`
  });
  return {pane,camera,rt,side,offset,tilt,seen:false};
 });
 const visible=[];
 return (car,quality,frame,cut)=>{
  // Render only mirrors intersecting the driver's view, even at full lock.
  vp.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse);
  frustum.setFromProjectionMatrix(vp);
  const active=road.active.value,bodyOn=car.visible;
  road.active.value=0;
  for(const o of slots){
   const {camera,rt,side,offset,tilt}=o;
   o.pane.updateWorldMatrix(true,false);
   if(!frustum.intersectsObject(o.pane)){o.seen=false;continue}
   if(!cut&&o.seen&&frame%(quality===0?3:quality===1?2:1)!==0)continue;
   o.seen=true;
   camera.position.copy(offset).applyMatrix4(car.matrixWorld);
   camera.quaternion.copy(car.quaternion).multiply(tilt);camera.updateMatrixWorld();
   if(side){
    car.visible=true;
    // Outside the narrow mirror cone the interior, brakes, unseen
    // underside and wheels make up most of the exterior mesh cost.
    for(const part of car.children)if(part.visible&&(!part.isMesh||!['Vermilion pearl','Smoked glass','Twill composite','Satin trim'].includes(part.material.name))){
     visible.push(part);part.visible=false;
    }
   }else car.visible=false;
   renderer.setRenderTarget(rt);renderer.render(scene,camera);
   while(visible.length)visible.pop().visible=true;
  }
  car.visible=bodyOn;road.active.value=active;
 };
}
