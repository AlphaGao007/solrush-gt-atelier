import * as T from 'three';
import {extend} from './light.js';
import {rng} from './track.js';

// Object-space micro finish. Independent clear coat and base lobe. Filtering
// through mip levels integrates subpixel pigment while the car moves.
function particles(){
 const n=512,t=new Uint8Array(n*n*4),random=rng(177);
 for(let i=0;i<t.length;i+=4){
  t[i]=random()*255;t[i+1]=random()*255;t[i+2]=random()*255;
  t[i+3]=random()>.85?255:Math.round(random()*42);
 }
 const tex=new T.DataTexture(t,n,n);
 tex.generateMipmaps=true;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4;
 tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.needsUpdate=true;return tex;
}
export function coachwork(...groups){
 const fleck={value:particles()},unique=new Set();
 for(const group of groups)group.traverse(o=>{
  const m=o.material;if(!m||unique.has(m))return;unique.add(m);
  const paint=m.name==='Vermilion pearl',glass=m.name==='Smoked glass';
  const metal=m.name==='Forged metal'||m.name==='Satin trim';
  if(!paint&&!glass&&!metal)return;
  if(paint){m.metalness=.636;m.roughness=.208;m.clearcoatRoughness=.069;m.envMapIntensity=1.178}
  if(glass){m.roughness=.052;m.envMapIntensity=.94}
  extend(m,paint?'prismatic enamel':glass?'coated glass':'turned alloy',s=>{
   s.uniforms.particulates=fleck;
   s.vertexShader='varying vec3 panelXYZ;\n'+s.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    panelXYZ=position;
   `);
   s.fragmentShader='varying vec3 panelXYZ;uniform sampler2D particulates;\n'+s.fragmentShader.replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    vec2 lacquerUV=panelXYZ.xz+panelXYZ.y*vec2(.857,-.754);
    vec4 metalFlakes=texture2D(particulates,lacquerUV*1.64);
    vec2 orangePeel=texture2D(particulates,lacquerUV*.284).xy-.5;
    float faceFlake=metalFlakes.w-.218;
    ${paint?`
     roughnessFactor=clamp(roughnessFactor-.096*faceFlake+.022*orangePeel.x,.095,.31);
     // Dark lower returns and a warmer copper midcoat under the clear.
     // Local height applies only to the exterior car, not the cockpit hood.
     float bodyFalloff=panelXYZ.y<.0?1.:smoothstep(.11,.73,panelXYZ.y);
     diffuseColor.rgb*=mix(vec3(.61,.41,.61),vec3(1.09,.89,.78),bodyFalloff)*(1.+.29*faceFlake);
    `:glass?`
     roughnessFactor+=.032*abs(orangePeel.y);
    `:`
     vec2 brushUV=vec2(lacquerUV.x*.038,lacquerUV.y+lacquerUV.x*.22);
     float stria=texture2D(particulates,brushUV).x-.5;
     roughnessFactor+=stria*.19;
     diffuseColor.rgb*=1.+stria*.22;
    `}
   `).replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    float nvFinish=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
    ${paint?`
     // Apply grain on the local tangent plane so the pearl
     // flake pattern stays bonded to the surface as the camera orbits.
     vec2 microGrain=(metalFlakes.xy-.5)*.057+orangePeel*.008;
     vec3 axisU=normalize(dFdx(vViewPosition)+vec3(.0000001,0.,0.));
     normal=normalize(normal+microGrain.x*axisU+microGrain.y*cross(normal,axisU));
     diffuseColor.rgb*=mix(vec3(.774,.61,.74),vec3(1.3,1.32,1.2),smoothstep(.02,.9,nvFinish));
    `:glass?`
     diffuseColor.rgb*=mix(vec3(.52,.52,.49),vec3(.82,.94,.97),nvFinish);
    `:`
     normal=normalize(normal+vec3(.002,.027,0.)*stria);
    `}
   `).replace('#include <clearcoat_normal_fragment_maps>',`
    #include <clearcoat_normal_fragment_maps>
    #ifdef USE_CLEARCOAT
     clearcoatNormal=normalize(clearcoatNormal+vec3(orangePeel*${paint?'.010':'.0014'},0.));
    #endif
   `);
   if(glass)s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
    // Laminated windscreen, darkened rear quarter glass and lamp covers.
    // Fresnel already contributes to outgoingLight in the physical shader.
    float grazing=pow(nvFinish,4.);
    float quarter=smoothstep(.24,.51,panelXYZ.z);
    float lampCover=step(1.79,abs(panelXYZ.z));
    float tint=mix(.512,.816,quarter);
    float opticalLoss=mix(tint,.095,lampCover);
    float extinction=mix(opticalLoss,.965,grazing);
    diffuseColor.a=extinction;
    outgoingLight*=mix(vec3(.83,.99,1.13),vec3(.95),lampCover);
    if(!gl_FrontFacing)outgoingLight*=.32;
    #include <opaque_fragment>
   `);
  });
 });
}
