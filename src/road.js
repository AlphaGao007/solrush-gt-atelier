import * as T from 'three';
import {rng} from './track.js';
function drift(){
 const random=rng(1732),n=512,data=new Uint8Array(n*n);
 const noise=Float32Array.from({length:n*n},random);
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  let sum=0;
  for(let k=0;k<=6;k++){
   const m=8<<k,x=i*m/n,z=j*m/n,x0=x|0,z0=z|0;
   const u=x-x0,v=z-z0,f=u*u*(3-2*u),g=v*v*(3-2*v),at=(i,j)=>noise[(j%m)*n+i%m];
   sum+=T.MathUtils.lerp(T.MathUtils.lerp(at(x0,z0),at(x0+1,z0),f),T.MathUtils.lerp(at(x0,z0+1),at(x0+1,z0+1),f),g)*.395*.62**k;
  }
  data[j*n+i]=Math.min(255,sum*255);
 }
 const tex=new T.DataTexture(data,n,n,T.RedFormat);tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.needsUpdate=true;return tex;
}
export function buildRoad(scene,track,maps,type){
 const group=new T.Group();scene.add(group);group.name='La corniche';
 const target=new T.WebGLRenderTarget(800,450,{type,depthTexture:new T.DepthTexture(800,450,T.UnsignedIntType),generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
 const mirror=new T.PerspectiveCamera(),vp=new T.Matrix4(),sub=track.zones.find(z=>z.name==='tunnel');
 const mat=new T.MeshStandardMaterial({map:maps.road,normalMap:maps.roadN,normalScale:new T.Vector2(.27,.27),roughness:.59});
 const active={value:1},slopeInv=new T.Vector4();
 const uniforms={wetDepth:{value:target.depthTexture},wetSlope:{value:slopeInv},wetFrame:{value:vp},pools:{value:drift()},bitumen:{value:maps.roadR},wetMap:{value:target.texture},wetVP:{value:vp},wetEnabled:active,bore:{value:new T.Vector2(sub.start,sub.end)}};
 mat.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader='varying vec4 reflected;uniform mat4 wetVP;\n'+shader.vertexShader.replace('#include <project_vertex>',`
   #include <project_vertex>
   reflected=wetVP*modelMatrix*vec4(transformed,1.);
  `);
  shader.fragmentShader=`
   varying vec4 reflected;
   uniform float wetEnabled;
   uniform mat4 wetFrame;
   uniform vec4 wetSlope;
   uniform sampler2D wetDepth;
   uniform sampler2D wetMap,bitumen,pools;
   uniform vec2 bore;
   float mark(float d,float w){float edge=max(.003,.54*fwidth(d));return 1.-smoothstep(w-edge,w+edge,abs(d));}
  `+shader.fragmentShader.replace('#include <map_fragment>',`
   vec2 m=vMapUv*5.4;
   float x=abs(m.x),z=m.y;
   vec3 asphalt=texture2D(map,vMapUv).rgb;
   float r=texture2D(bitumen,vMapUv).r;
   float grime=texture2D(pools,m*vec2(.23,.008)).r;
   float pool=texture2D(pools,m*vec2(.066,.039)+.073*grime).r;
   float cracks=texture2D(pools,m*.45).r;
   float grooves=abs(abs(x-2.79-.12*sin(z*.05))-.81);
   float rubber=1.-smoothstep(.0,.55,grooves+.4*(grime-.5));
   float verge=smoothstep(5.44,6.45,x);
   float tunnel=smoothstep(0.,12.,min(z-bore.x,bore.y-z));
   // Camber drains water into the shallow wheel grooves. The runoff and
   // rubber share track coordinates, so the fine rivulets stay in place.
   float crown=texture2D(pools,vec2(m.x*.106,m.y*.015)+grime*.065).r;
   float channel=texture2D(pools,vec2(.35*abs(m.x)+.063*grime,.025*m.y)).r;
   float shoulder=smoothstep(4.1,5.62,x);
   float water=pool+.22*(r-.55)+.26*(crown-.5)+.18*(channel-.5)
       +.07*verge+.057*shoulder-.112*rubber-.042*(1.-smoothstep(.17,.8,x));
   float wet=smoothstep(.416,.628,water)*(1.-tunnel*.57);
   // Secondary granulation is phase shifted across the lane. The worn
   // flanks of the tyre lines expose rough aggregate and less standing water.
   vec2 grainUV=mat2(.77,-.64,.64,.77)*m*1.88+vec2(.071,.438);
   vec3 chips=texture2D(map,grainUV).rgb;
   vec2 grit=texture2D(normalMap,grainUV).rg-.5;
   float small=1.-smoothstep(3.,22.,length(vViewPosition));
   float gritMask=clamp((.82-chips.g*3.1+grit.x*2.)*.91,0.,1.);
   asphalt*=1.+(chips*5.6-.68)*.46*small*(1.-.72*wet);
   float patina=texture2D(pools,vec2(m.x*4.8,m.y*.087)+grime*.13).r;
   float rut=rubber*small*smoothstep(.32,.81,patina);
   float trail=small*(1.-smoothstep(.048,.25,grooves))*(1.-smoothstep(.57,.88,patina));
   asphalt*=1.-.21*rut-.095*trail;
   wet=clamp(wet-.086*small*gritMask+.075*rut,0.,1.);
   float median=mark(x-.107+small*.009*(gritMask-.5),.05);
   float edgeLine=mark(x-5.45,.101);
   float stripe=max(edgeLine,median);
   stripe*=smoothstep(.13,.36,r*1.22+cracks*.5-.24);
   stripe*=1.-small*.59*smoothstep(.52,.88,patina*.61+gritMask*.39);
   float tar=mark(x-4.85,.012)+mark(x-.84,.009);
   float joint=mark(mod(z+9.,18.)-9.,.018);
   vec3 base=asphalt*(.56+.45*grime-.22*rubber-.35*wet-.20*verge)*(1.-.32*tar-.34*joint);
   diffuseColor.rgb=mix(base,vec3(.8,.78,.7)*(.42+.62*r),stripe);
   float pin=mark(x-5.22,.038)*mark(mod(z+5.,10.)-5.,.075);
   diffuseColor.rgb+=vec3(.95,.6,.2)*pin;
  `).replace('#include <roughnessmap_fragment>',`
   float roughnessFactor=clamp(.34+.39*(r-.45)-.21*wet+.29*stripe+small*.085*(gritMask-.52)-.047*rut+.12*trail,.108,.78);
  `).replace('#include <normal_fragment_maps>',`
   vec3 macroNormal=normal;
   #include <normal_fragment_maps>
   normal=normalize(mix(normal,macroNormal,wet*.91)
     +tbn*vec3(grit*small*(.27-.235*wet),0.));
  `).replace('#include <opaque_fragment>',`
   if(wetEnabled>.5&&reflected.w>.02){
   vec2 ndc=reflected.xy/reflected.w;
   vec2 uvWet=ndc*.5+.5;
   // Reconstruct the mirror hit from oblique depth. Reproject from
   // the real asphalt point along its own reflected ray, including grade.
   float rearZ=texture2D(wetDepth,uvWet).r;
   float hitZ=1./max(.0003,dot(wetSlope,vec4(ndc,rearZ*2.-1.,1.)));
   vec3 worldRay=reflect(-normalize(vViewPosition),macroNormal)*mat3(viewMatrix);
   vec4 deltaWet=wetFrame*vec4(worldRay,0.);
   float travel=clamp((hitZ-reflected.w)/max(.08,deltaWet.w),0.,2800.);
   vec4 solved=reflected+travel*deltaWet;
   vec2 fix=.5*(solved.xy/max(.01,solved.w)-ndc);
   uvWet+=clamp(fix,vec2(-.075),vec2(.075))*(1.-smoothstep(42.,97.,reflected.w));
   vec2 disturbance=texture2D(normalMap,vNormalMapUv).xy-.5;
   float front=1.-max(0.,dot(normalize(vViewPosition),macroNormal));
   float fresnel=.062+.52*pow(front,4.);
   float weight=wetEnabled*smoothstep(.0,.06,min(min(uvWet.x,uvWet.y),min(1.-uvWet.x,1.-uvWet.y)));
   weight*=1.-smoothstep(43.,155.,length(vViewPosition));
   vec2 q=uvWet+disturbance*vec2(.036,.105)*(1.-.93*wet)+vec2(.0,.005*(cracks-.5));
   float blur=clamp(3.48-3.23*wet+small*.29*(gritMask-.44),.06,4.);
   vec3 shine=textureLod(wetMap,q,blur).rgb;
   float edge=smoothstep(.18,.82,wet)*(1.-smoothstep(.82,.98,wet));
   shine*=1.+.07*edge;
   if(blur>1.1){
    vec2 spread=vec2(.00046,.00154)*blur*blur;
    shine=shine*.5+.25*(textureLod(wetMap,q-spread,blur).rgb+textureLod(wetMap,q+spread,blur).rgb);
   }
   float ripple=clamp(.38+.66*wet+.31*(cracks-.5)-.35*rubber-.48*stripe-.15*trail,0.,1.);
   outgoingLight=outgoingLight*(1.-.4*wet)+shine*(weight*fresnel*ripple);
   }
   float cadence=mod(z-bore.x-2.57+3.9,7.8)-3.9;
   outgoingLight+=tunnel*vec3(.91,.43,.145)*(.05+.17*exp(-.16*cadence*cadence-.56*pow(abs(x-4.02),2.)))*(.43+.38*wet);
   #include <opaque_fragment>
  `);
 };
 for(let a=-150;a<track.length+190;a+=120){
  const pos=[],uv=[],indices=[];
  for(let i=0;i<=120;i++){
   for(const x of [-6.58,6.58]){
    pos.push(...track.pose(a+i,x).p.toArray());uv.push(x/5.4,(a+i)/5.4);
   }
   let k=i*2;if(i<120)indices.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  const mesh=new T.Mesh(g,mat);mesh.receiveShadow=true;group.add(mesh);
 }
 return {target,active,group,reflect(renderer,camera,frame,seat,opts={}){
  const n=new T.Vector3().crossVectors(frame.r,frame.t).normalize(),eye=camera.position;
  mirror.position.copy(eye).addScaledVector(n,-2*eye.clone().sub(frame.p).dot(n));
  mirror.up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(n);
  mirror.lookAt(camera.getWorldDirection(new T.Vector3()).reflect(n).add(mirror.position));
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  // Restrict the reflection frustum to the footprint of the wet road.
  // The same HDR texels now cover a smaller vertical field of view.
  const proj=mirror.projectionMatrix.elements;
  if(!opts.view||opts.view==='drive'){
   const crop=seat?1.48:1.24;
   proj[5]*=crop;proj[9]=proj[9]*crop-(crop-1.)*.82;
  }
  mirror.updateMatrixWorld();
  // Oblique near clipping at the local road tangent removes geometry under the deck.
  const plane=new T.Plane().setFromNormalAndCoplanarPoint(n,frame.p).applyMatrix4(mirror.matrixWorldInverse);
  const v=new T.Vector4(...plane.normal.toArray(),plane.constant),p=mirror.projectionMatrix.elements;
  const far=new T.Vector4((Math.sign(v.x)+p[8])/p[0],(Math.sign(v.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
  v.multiplyScalar(2/v.dot(far));p[2]=v.x;p[6]=v.y;p[10]=v.z+1;p[14]=v.w;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  const inv=mirror.projectionMatrixInverse.elements;
  slopeInv.set(inv[3],inv[7],inv[11],inv[15]);
  vp.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
  group.visible=false;renderer.setRenderTarget(target);renderer.render(scene,mirror);group.visible=true;
 }};
}
