// Seamless, pore-scale leather height field. A cell represents roughly 1 mm.
// RG normal, blue slope complement and alpha cavity. Filter all four together.
import * as T from 'three';
import {rng,clamp,smooth} from './track.js';
import {extend} from './light.js';

function texture(suede){
 const n=512,N=64,r=rng(suede?413:9543),h=new Float32Array(n*n);
 const seeds=Float32Array.from({length:N*N*3},r);
 const bytes=new Uint8Array(n*n*4);
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  let x=i/8+.14*Math.sin(j*Math.PI/16),y=j/8+.15*Math.cos(i*Math.PI/32);
  let d1=5,d2=5,a=0;
  if(!suede)for(let u=Math.floor(x)-1;u<=Math.floor(x)+1;u++)for(let v=Math.floor(y)-1;v<=Math.floor(y)+1;v++){
   let k=3*((u&63)+N*(v&63)),dx=x-u-.06-.88*seeds[k],dy=y-v-.06-.88*seeds[k+1];
   let e=dx*dx+.87*dy*dy;
   if(e<d1){d2=d1;d1=e;a=seeds[k+2]}else if(e<d2)d2=e;
  }
  const crest=suede?.51+.109*Math.sin((j+2*Math.sin(i*.4))*Math.PI/2)+.074*Math.cos((j+i)*Math.PI/32)
    :(.5+a*.25)*smooth(0,.32,d2-d1);
  h[i+n*j]=crest+(r()-.5)*(suede?.7:.21)-(r()>.976?.36:0);
 }
 const H=(x,y)=>h[(x&511)+n*(y&511)];
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const k=(j*n+i)*4,dx=H(i-1,j)-H(i+1,j),dy=H(i,j-1)-H(i,j+1),q=127/Math.sqrt(1+dx*dx+dy*dy);
  bytes[k]=128+q*dx;bytes[k+1]=128+q*dy;bytes[k+2]=128+q;
  bytes[k+3]=255*clamp(.24+.9*H(i,j));
 }
 const t=new T.DataTexture(bytes,n,n);
 t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
 t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;t.needsUpdate=true;
 return t;
}
export function hides(){
 const nappa=texture(false),nap=texture(true);
 return (name,color,suede=false)=>{
  const m=new T.MeshStandardMaterial({name,color,roughness:suede?.8:.515,metalness:0,
   side:T.DoubleSide,normalMap:suede?nap:nappa,normalScale:new T.Vector2().setScalar(suede?.36:.28)});
  extend(m,suede?'velour':'nappa',s=>{
   s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`
    float pore = texture2D(normalMap,vNormalMapUv).a;
    diffuseColor.rgb*=.74+.44*pore;
    float roughnessFactor=roughness+.18*(.62-pore);
   `).replace('#include <opaque_fragment>',`
    float edge=1.-saturate(dot(normalize(vViewPosition),normal));
    ${suede?'outgoingLight+=diffuseColor.rgb*edge*edge*(.32+.95*pore);':'outgoingLight+=.16*diffuseColor.rgb*edge*edge;'}
    #include <opaque_fragment>
   `);
  });
  return m;
 };
}
