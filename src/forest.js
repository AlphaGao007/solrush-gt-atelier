// All distances are in metres. One atlas holds the boughs, trunk, undergrowth,
// and smaller views of the same spruce species for the middle/far slopes.
import * as T from 'three';
import {rng,smooth} from './track.js';
import {brushCell,drawUnderstory} from './undergrowth.js';

const W=2048,H=2048;
const tau=2*Math.PI;
const bark=[1124,1260,122,270];
const twig=i=>[(i&1)*626+3,(i>>1)*626+3,620,620];
const spruce=i=>[1260+(i%3)*262,Math.floor(i/3)*768,262,768];
const grass=i=>[i*280,1258,280,278];

function plantAtlas(source){
 const rand=rng(7730),roll=(a,b)=>a+(b-a)*rand();
 const canvas=document.createElement('canvas');
 canvas.width=W;canvas.height=H;
 const ctx=canvas.getContext('2d');
 ctx.drawImage(source.image,0,0,1254,1254);
 // Macroscopic bark fissures are dark below the branches.
 ctx.fillStyle='#634d3c';ctx.fillRect(...bark);
 for(let i=0;i<2400;i++){
  const x=bark[0]+rand()*114,y=bark[1]+rand()*235;
  ctx.fillStyle=rand()<.48?'#211d1944':'#ac997733';
  ctx.fillRect(x,y,1+rand()*4,3+rand()**2*30);
 }
 // Build distant trees from the original needle clusters so that tree
 // identity, colours and irregular outlines persist across detail levels.
 for(let k=0;k<6;k++){
  const [x,y,w,h]=spruce(k),mx=x+w*.5;
  ctx.save();ctx.beginPath();ctx.rect(x+4,y+4,w-8,h-8);ctx.clip();
  ctx.fillStyle='#493931';ctx.beginPath();ctx.moveTo(mx-9,y+h);ctx.lineTo(mx,y+5);
  ctx.lineTo(mx+8,y+h);ctx.fill();
  const form=k%3;
  // Bare, irregular lower trunks distinguish firs, wind-pruned larches
  // and dense spruces. Side growth comes in discontinuous radial whorls.
  const cutoff=[.86,.68,.92][form]-rand()*.071;
  const rings=[25,21,30][form],drift=roll(-.073,.073);
  for(let j=0;j<rings;j++){
   const t=roll(.12,.86)/rings+j/rings;
   const scale=t**[.79,.57,.98][form];
   const ridge=roll(.67,1.09)*(rand()<.126?.58:1);
   const lift=[-.41,-.1,-.26][form]+.43*t;
   const y0=y+h*(.035+cutoff*t);
   for(let m=0;m<6;m++){
    const side=m%2?1:-1;
    const span=17+scale*[116,119,94][form];
    const len=Math.min(123,span*ridge*roll(.63,1.2))*(m>3?.55:1);
    const depth=roll(.42,.73);
    ctx.save();ctx.translate(mx+roll(-3,3)+drift*22*t,y0+roll(-11,13));
    ctx.rotate(side*(1.57+lift+roll(-.31,.35)));ctx.scale(rand()<.5?-1:1,1);
    ctx.drawImage(canvas,...twig(Math.floor(rand()*4)),-len*depth*.5,-len,len*depth,len);
    ctx.restore();
   }
  }
  ctx.drawImage(canvas,...twig(1),mx-15,y+2,30,78);
  ctx.restore();
 }
 // Bent grass blades with sun-bleached seed heads, a darker, denser base,
 // and a few scattered autumn flowers. Four tufts share the same atlas.
 for(let k=0;k<4;k++){
  const [x,y,w,h]=grass(k);
  ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(3,3,w-6,h-6);ctx.clip();
  for(let j=0;j<270;j++){
   const sx=roll(33,w-33),height=roll(36,238)*(1-.54*Math.abs(2*sx/w-1));
   const ex=sx+roll(-.38,.37)*height+(sx-w*.5)*.29,ey=h-height;
   const cx=sx+.15*(ex-sx),cy=h-height*.75,thick=roll(1.1,4.35);
   const tone=roll(26,48)+(k===1?10:0);
   const fade=ctx.createLinearGradient(0,ey,0,h);
   fade.addColorStop(0,'hsl('+roll(50,73)+' 42% '+(tone+9)+'%)');
   fade.addColorStop(1,'#4b4930');
   ctx.fillStyle=fade;
   ctx.beginPath();ctx.moveTo(sx-thick,h);ctx.quadraticCurveTo(cx-thick*.5,cy,ex,ey);
   ctx.quadraticCurveTo(cx+thick*.75,cy,sx+thick,h);ctx.fill();
   if(height>94&&rand()<.063){
    ctx.fillStyle=k===3?'#e69d38':k===2?'#e6dfcf':'#b69a65';
    ctx.beginPath();ctx.ellipse(ex,ey,roll(1.7,3.5),k>1?3.3:12,Math.atan2(ex-cx,cy-ey),0,tau);ctx.fill();
   }
  }
  ctx.restore();
 }
 drawUnderstory(ctx);
 const map=new T.CanvasTexture(canvas);
 map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;
 return map;
}
function foliage(map){
 const breeze={value:0},sunset={value:0},driver={value:new T.Vector2()};
 const m=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true,map,alphaTest:.36});
 const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide,map,alphaTest:.39});
 m.name='Spruce, fir, larch and alpine scrub';
 // One stable species selection for both passes. The wind moves tips more
 // than roots. Only a shallow swaying motion reaches the distant stands.
 function move(shader){
  Object.assign(shader.uniforms,{breeze,sunset,driver});
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`
   #include <common>
   attribute float tier;
   uniform float breeze;
   uniform vec2 driver;
   varying float leafLight;
  `).replace('#include <begin_vertex>',`
   #include <begin_vertex>
   vec2 tree=instanceMatrix[3].xz;
   float d=length(tree-driver);
   // The crowns behind this envelope have already reached their distant
   // shape. Discard only triangles collapsed by the geometric transition.
   if((tier<-.5&&d>=78.)||(tier>1.5&&d>=102.)){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
   }
   float blend=smoothstep(51.,78.,d);
   float h=max(0.,position.y);
   float form=fract(tree.x*.863+tree.y*.3736);
   float species=floor(form*2.999);
   bool low=tier>1.5;
   if(tier<-.5){
    transformed.xz*=1.-blend;
    if(tier> -1.5){
     float needle=length(position.xz);
     float droop=sin(h*1.7+form*11.);
     float tierShape=.82+.24*fract(form*23.)+.14*droop;
     transformed.y+=needle*(.186*(species-1.)+.17*droop);
     transformed.xz*=tierShape*(1.-smoothstep(3.4,6.1,4.+species-h*.31)*.37);
    }
   }else if(low){
    transformed*=(1.-smoothstep(73.,102.,d));
    if(tier>2.5&&tier<4.5)vMapUv.x+=species*.25;
   }else{
    vMapUv.x+=species*(262./2048.);
    if(tier>.5){
     transformed.xz*=1.+.431325*blend;
     if(transformed.y<10.)transformed.y-=1.63*blend;
    }
   }
   // Far and near crowns share the same asymmetric habit and lean.
   if(!low){
    transformed.xz*=1.+.032*species+.057*fract(form*9.);
    transformed.x+=h*h*(.0047*(form-.5));
   }
   float wave=dot(tree,vec2(.14,.23))+breeze*1.57;
   float wind=sin(wave)*.61+.39*sin(wave*2.13+form*5.+breeze*.87);
   float flex=tier>3.5?h*h*.006:low?h*h*.091:h*h*.00078;
   transformed.xz+=vec2(.90,.41)*flex*wind;
   if(tier<-.5&&tier> -1.5)
    transformed.y+=.027*length(transformed.xz)*sin(h*3.1+wave*2.6);
   leafLight=(tier< -1.5||tier>4.5)?0.:(low?.74:.34+.57*smoothstep(2.,14.,h));
   leafLight*=mix(1.,.29+.25*form,smoothstep(41.,174.,d));
  `);
 }
 depth.onBeforeCompile=move;
 m.onBeforeCompile=shader=>{
  move(shader);
  shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`
   #include <color_vertex>
   if(tier< -1.5||tier>4.5)vColor.rgb=mix(vColor.rgb,vec3(.63,.66,.69),.72);
  `).replace('#include <project_vertex>',`
   #include <project_vertex>
   if(tier>.5&&tier<1.5)vColor.rgb*=mix(1.,h>10.?1.16/.84:.32/.35,blend);
   if(tier>-.5&&tier<1.5){
    // Directional tint from surrounding trees is stable in every camera.
    float clearing=sin(tree.x*.112+tree.y*.099)*sin(tree.x*.135-tree.y*.074);
    vColor.rgb*=mix(vec3(.67,.74,.83),vec3(.91,.95,.97),clearing*.5+.5);
   }
  `);
  // Use the sun colour attenuated by this tree's shadow, not the fill
  // light, for transmission through the needles and fine leaf edges.
  const sun=T.ShaderChunk.lights_fragment_begin.replace(
   'vDirectionalShadowCoord[ i ] ) : 1.0;',
   'vDirectionalShadowCoord[ i ] ) : 1.0;\n#if UNROLLED_LOOP_INDEX == 0\n leafSun=directLight.color;\n#endif');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`
   #include <common>
   varying float leafLight;
   uniform float sunset;
  `).replace('#include <normal_fragment_begin>',`
   #include <normal_fragment_begin>
   normal*=faceDirection;
  `).replace('#include <lights_fragment_begin>',`
    vec3 leafSun=vec3(0.);
    ${sun}
  `).replace('#include <opaque_fragment>',`
   #if NUM_DIR_LIGHTS > 0
    float forward=max(0.,-dot(normalize(vViewPosition),directionalLights[0].direction));
    float scatter=pow(forward,5.)*.39+pow(forward,16.)*.53;
    vec3 transmitted=mix(vec3(.94,.91,.43),vec3(1.2,.85,.39),sunset);
    outgoingLight+=diffuseColor.rgb*leafLight*(vec3(.137,.16,.20)+transmitted*leafSun*(.027+scatter*.74));
   #endif
   float intensity=dot(outgoingLight,vec3(.2126,.7152,.0722));
   outgoingLight=mix(outgoingLight,vec3(intensity),.181);
   // Concentrate transmitted highlights on partial needle coverage,
   // darkening dense overlaps without suppressing back-lit tips.
   outgoingLight*=1.+leafLight*(.56-.69*diffuseColor.a);
   #include <opaque_fragment>
  `);
 };
 return {material:m,depth,breeze,sunset,driver};
}

function plantGeometry(type){
 const random=rng(3305),roll=(a,b)=>a+random()*(b-a);
 const xyz=[],normals=[],uv=[],tint=[],indices=[],tier=[];
 function vertex(x,y,z,nx,ny,nz,u,v,light,rect){
  xyz.push(x,y,z);
  tier.push(type==='grass'?2:type==='brush'?3:type==='rowan'?(rect===bark?5:4):type==='distant'?0:rect===bark?-2:rect[0]>1254?1:-1);
  const s=1/Math.hypot(nx,ny,nz);
  normals.push(nx*s,ny*s,nz*s);
  uv.push((rect[0]+rect[2]*u)/W,1-(rect[1]+rect[3]*(1-v))/H);
  tint.push(light,light,light);
 }
 function quad(){
  const i=xyz.length/3-4;
  indices.push(i,i+1,i+2,i+2,i+1,i+3);
 }
 if(type==='rowan'){
  // A broken, multi-stem crown for the young broadleaf trees growing among
  // the conifers. The outermost clusters lean outward like real branches.
  for(let i=0;i<9;i++){
   const a=i*2.4,dx=Math.cos(a),dz=Math.sin(a);
   const r=i===0?0:roll(.48,1.23),y=3.08-r*1.43+roll(-.37,.34);
   const x=dx*r,z=dz*r;
   for(let j=0;j<4;j++){
    const top=j>=2,k=(j%2-.5)*(top?.036:.103);
    vertex((top?x:0)-dz*k,top?y+.21:-.28,(top?z:0)+dx*k,dx,.3,dz,
     j%2?.81:.09,top?.96:.02,top?.69:.46,bark);
   }
   quad();
   const width=roll(.86,1.18);
   for(let j=0;j<4;j++){
    const top=j>=2,k=(j%2-.5)*width*2;
    vertex(x-dz*k+(top?.37:0)*dx,y+(top?2.05:-.24),z+dx*k+(top?.37:0)*dz,
     dx,top?.82:.28,dz,j%2,top?1:0,top?1.46:.45,brushCell(0));
   }
   quad();
  }
 }else if(type==='tree'){
  // A flared root and a tapered trunk. Coordinates use a 15-metre tree.
  for(let i=0;i<8;i++){
   const t=tau*i/8,dt=tau/8;
   for(const [lo,hi,ra,rb] of [[-.42,1.4,.31,.18],[1.4,14.52,.18,.025]]){
    for(let j=0;j<4;j++){
     const a=t+dt*(j%2),r=j>=2?rb:ra,h=j>=2?hi:lo;
     vertex(Math.cos(a)*r,h,Math.sin(a)*r,Math.cos(a),.03,Math.sin(a),i%2*.39+.03+.39*(j%2),j<2?.04:.96,j<2?.56:.81,bark);
    }
    quad();
   }
  }
  // Successive rings follow a golden-angle phyllotaxis. The outer half of
  // each branch lifts at its tip, the older inner needles hang below it.
  for(let j=0;j<84;j++){
   const t=j/84,h=3.05+t*11.42+roll(-.27,.27),a=j*2.4+roll(-.23,.23);
   const nx=Math.cos(a),nz=Math.sin(a),length=(2.21*(1-t)**.79+.22)*roll(.71,1.17);
   const width=length*roll(.36,.55),drop=length*(roll(-.59,-.04)+t*.63);
   const tilt=roll(-.31,.31),rect=twig(Math.floor(random()*4));
   for(let row=0;row<3;row++){
    const f=row*.5,bend=row===1?-.145*length:0;
    for(const side of [-1,1]){
     const trim=row===1?1:row===0?.46:.59;
     const left=side*width*trim;
     const x=nx*f*length-nz*left,z=nz*f*length+nx*left;
     const y=h+drop*f+bend+tilt*left;
     vertex(x,y,z,nx,.33+f*.73,nz,.5+.5*side*trim,f,(.31+.79*f)*(.69+.34*t),rect);
    }
    if(row)quad();
   }
  }
  for(let i=0;i<2;i++){
   for(let j=0;j<4;j++){
    // The inner crown grows to match the distant projection exactly before
    // the 72 m cell changes meshes. Trim the empty corners in both passes.
    const side=j%2?1:-1,trim=j<2?1:.265,x=side*2.075*trim;
    vertex(i?0:x,j<2?1.18:15,i?x:0,i?0:side,.55,i?side:0,.5+.5*side*trim,j<2?0:1,j<2?.35:.84,spruce(i*3));
   }
   quad();
   for(let j=0;j<4;j++){
    const x=(j%2-.5)*.74;
    vertex(i?0:x,j<2?13.84:15,i?x:0,i?0:x,.75,i?x:0,j%2,j<2?0:1,1,twig(1));
   }
   quad();
  }
 }else{
  const turf=type==='grass',brush=type==='brush';
  // Crossed projections at the middle and far distances. They work for
  // the reflection camera and do not turn to follow the player.
  for(let i=0;i<(brush?3:2);i++){
   const a=Math.PI*i/(brush?3:2),nx=Math.cos(a),nz=Math.sin(a);
   const rect=brush?brushCell(0):turf?(i?brushCell(3):grass(2)):spruce(i*3);
   for(let j=0;j<4;j++){
    const side=j%2?1:-1,top=j>=2;
    const w=brush?.93:turf?.61:2.97;
    const trim=top?(brush?.71:turf?.86:.265):1;
    const x=side*w*trim;
    const h=brush?(top?1.43:-.35):turf?(top?.91:-.23):(top?15:-.45);
    vertex(x*nx,h,x*nz,nx*side,turf?1.7:brush?1.19:.55,nz*side,.5+.5*side*trim,top?1:0,top?1.16:.32,rect);
   }
   quad();
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('tier',new T.Float32BufferAttribute(tier,1));
 for(const [name,values,size] of [['position',xyz,3],['normal',normals,3],['uv',uv,2],['color',tint,3]])
  g.setAttribute(name,new T.Float32BufferAttribute(values,size));
 if(type==='tree'){
  // The centre crown, trunk and one bough in three preserve the dappled
  // shadow, with only a fraction of the overlapping alpha-tested cards.
  const first=96,last=indices.length-24;
  const main=[...indices.slice(0,first),...indices.slice(last)],fill=[];
  for(let j=first;j<last;j+=12)(j%36===24?main:fill).push(...indices.slice(j,j+12));
  g.userData.shadowCount=main.length;
  g.setIndex(main.concat(fill));
 }else g.setIndex(indices);
 g.computeBoundingSphere();
 return g;
}
export function buildForest(scene,track,terrain,maps){
 if(!maps?.spruce?.image)return ()=>{};
 const {material,depth,breeze,sunset,driver}=foliage(plantAtlas(maps.spruce));
 const near=plantGeometry('tree'),distant=plantGeometry('distant'),herbs=plantGeometry('grass'),thicket=plantGeometry('brush'),rowan=plantGeometry('rowan');
 const rand=rng(92821),roll=(a,b)=>a+rand()*(b-a);
 const groups=[],transform=new T.Object3D(),shade=new T.Color();
 const span=72;
 for(let start=-147;start<track.length+190;start+=span){
  const mid=start+span*.5;
  const local=[],hills=[],tufts=[],copse=[],young=[];
  function plant(set,p,r,h,tint,tilt){
   transform.position.copy(p);
   transform.scale.set(r,h,r);transform.rotation.set(roll(-tilt,tilt),rand()*tau,roll(-tilt,tilt),'YXZ');
   transform.updateMatrix();set.push([transform.matrix.clone(),tint.clone()]);
  }
  function tree(s,x,outer){
   const f=track.at(s);
   if((f.zone==='bridge'&&x<17)||(x<0&&s<225))return;
   const cap=f.zone==='tunnel'&&Math.abs(x)<10;
   const slope=terrain.slope(s,x);
   if(!cap&&slope<(f.zone==='bridge'?.42:outer?.55:.64))return;
   if(cap&&Math.abs(x)>6.5)return;
   if(!cap&&!outer&&Math.abs(terrain.point(s,x+1.3).y-terrain.point(s,x-1.3).y)>3.8)return;
   let p=cap?terrain.crown?.(s,x):terrain.point(s,x);
   if(!p||p.y<1.15||p.y>244)return;
   // Vary canopy density on several scales, leaving rocky openings and
   // narrow bands of pale larches on the sunward side of the mountains.
   const cluster=.63+.16*Math.sin(s*.047+x*.107)+.2*Math.sin(x*.052-s*.089)+.14*Math.cos(s*.148);
   if(rand()>cluster||rand()<smooth(144,235,p.y))return;
   const age=.5+.5*Math.sin(.21*s-.089*x)*Math.cos(.24*x+.039*s);
   const size=roll(.39,1.29)*(x<0&&!cap?(outer?.76:.48):1)*(outer?.64+.46*age:1);
   if(outer&&x<0&&p.y+size*11>f.p.y)return;
   const width=size*roll(.69,1.41)*(outer?1.21:1);
   if(!cap&&Math.abs(x)<7.1+width*2.48)return;
   if(!cap&&Math.abs(x)<7.36+width*2.76){
    x=Math.sign(x)*(7.36+width*2.76);
    p=terrain.point(s,x);
   }
   const autumn=Math.sin(.017*s+.112*x)+Math.cos(.023*s-.15*x)>.98&&rand()<.53;
   if(autumn)shade.setRGB(1.88,1.05,.55);
   else shade.setRGB(roll(.48,.72),roll(.7,.91),roll(1.08,1.57));
   const edge=.5+.5*Math.sin(s*.031-x*.147+Math.cos(s*.19));
   shade.r+=.18*edge;shade.b+=.15*(1.-edge);
   shade.multiplyScalar(roll(.61,1.19)*(.91+.19*edge));
   p.y-=outer?1.8:.42;
   if(outer){
    shade.multiplyScalar(.76+.33*age);
    shade.r*=.81+.31*age;
    shade.b*=1.14-.19*age;
   }
   if(!cap){
    // The canopy and root collar have different footprints. At a distance
    // those two soft occlusion lobes keep roots embedded in the slope.
    terrain.shade?.(s,x,2.5+2.33*width);
    terrain.shade?.(s,x,1.35+1.15*width);
   }
   plant(outer?hills:local,p,width,size,shade,.038);
   // Keep the lake lookout unobstructed at the hairpin.
   if(!outer&&x<0&&s>1120&&s<1159)local.pop();
  }
  for(let s=start;s<start+span;s+=4){
   for(let x=10.32;x<35;x+=4.46)tree(s+roll(-1.72,1.72),x+roll(-1.81,1.81),false);
   if(rand()<.14)tree(s,-roll(9.2,12.5),false);
   if(track.at(s).zone==='tunnel'){
    for(let x=-8;x<9;x+=4)tree(s+roll(-1.6,1.6),x+roll(-1.6,1.6),false);
   }
  }
  for(let s=start;s<start+span;s+=6){
   for(let x=-19;x>-99;x-=5.06){
    tree(s+roll(-2.65,2.65),x+roll(-2.3,2.3),true);
   }
   for(let x=38;x<217;x+=6.55+x*.009){
    tree(s+roll(-2.62,2.62),x+roll(-2.93,2.93),true);
   }
  }
  // A wooded headland is seen almost in profile when crossing the lake.
  // Fill its sloping outer edge with a separate, denser grove.
  const headland=track.zones.some(z=>z.name==='bridge'&&
   (Math.abs(mid-z.end)<190||Math.abs(mid-z.start)<190));
  if(headland)for(let s=start;s<start+span;s+=4){
   for(let x=37;x<369;x+=4.23){
    tree(s+roll(-1.81,1.81),x+roll(-1.91,1.91),true);
   }
  }
  for(let s=start;s<start+span;s+=.59){
   const f=track.at(s);
   if(f.zone==='bridge'||f.zone==='tunnel'||f.zoneDist<1)continue;
   const side=rand()<.28?-1:1,n=side<0?2:4;
   const centre=side*roll(7.94,side<0?8.72:11.3);
   for(let j=0;j<n;j++){
    const x=centre+roll(-.41,.41),pos=s+roll(-.69,.69);
    if(terrain.slope(pos,x)<.74)continue;
    const p=terrain.point(pos,x);
    if(p.y<.03||Math.abs(p.y-f.p.y)>2.3)continue;
    if(Math.abs(p.y-terrain.point(pos,x-.68).y)>.48)continue;
    shade.setRGB(roll(.61,.99),roll(.73,1.03),roll(.58,.86));
    const size=roll(.43,1.08);
    plant(tufts,p,size,size*roll(.42,.79),shade,.14);
   }
  }
  // A separate stream keeps the large trees stable when the understory
  // changes. Low vegetation follows moist gullies and the edge of clearings.
  const bud=rng(62023+start*3137),jitter=(a,b)=>a+(b-a)*bud();
  for(let s=start;s<start+span;s+=jitter(1.3,3.25)){
   const zone=track.at(s);
   if(zone.zone==='bridge'||zone.zone==='tunnel'||zone.zoneDist<4)continue;
   const cx=bud()<.103?-jitter(10.2,13):jitter(10.12,29);
   const thick=.5+.28*Math.sin(.083*s-.45*cx)+.22*Math.sin(s*.191+cx*.19);
   for(let j=0;j<2+thick*6;j++){
    const x=cx+jitter(-2.7,2.7),pos=s+jitter(-2.52,2.52);
    if(Math.abs(x)<8.64||terrain.slope(pos,x)<.71)continue;
    const p=terrain.point(pos,x);
    if(p.y<.5||Math.abs(p.y-terrain.point(pos,x-.68).y)>.55)continue;
    const span=jitter(.48,Math.min(1.64,Math.abs(x)-7.56));
    const amber=smooth(.54,.92,thick)*jitter(.15,1);
    shade.setRGB(.55+amber*1.04,.69+amber*.22,.44+.31*bud());
    shade.multiplyScalar(jitter(.68,1.16));
    transform.position.copy(p);transform.scale.set(span,span*jitter(.57,1.22),span);
    transform.rotation.set(jitter(-.09,.09),tau*bud(),jitter(-.11,.11),'YXZ');
    transform.updateMatrix();copse.push([transform.matrix.clone(),shade.clone()]);
    terrain.shade?.(pos,x,span*1.3);
   }
  }
  // Ferns and litter in the dim spaces under the main trees. They
  // share the hazel batch; there is no extra pass or separate material.
  const fringe=rng(1281+start*73);
  for(let s=start;s<start+span;s+=2.2){
   const zone=track.at(s);
   if(zone.zone==='bridge'||zone.zone==='tunnel'||zone.zoneDist<5)continue;
   const x=9.2+fringe()*20;
   const up=terrain.slope(s,x),p=terrain.point(s,x);
   if(up<.56||p.y<.55)continue;
   const golden=fringe(),radius=.65+fringe()*1.05;
   shade.setRGB(.55+golden*.55,.81+golden*.14,.47+.1*golden);
   transform.position.copy(p);
   transform.scale.set(radius,.24+fringe()*.49,radius);
   transform.rotation.set(fringe()*.25,tau*fringe(),.5*(1-up),'YXZ');
   transform.updateMatrix();copse.push([transform.matrix.clone(),shade.clone()]);
   terrain.shade?.(s,x,radius);
  }
  for(let s=start;s<start+span;s+=jitter(3.4,6.1)){
   const zone=track.at(s);
   if(zone.zone==='bridge'||zone.zone==='tunnel'||zone.zoneDist<9)continue;
   const gx=jitter(11.41,26.1);
   const patch=Math.cos(s*.083+gx*.31)+Math.sin(.046*s);
   if(patch<-.56)continue;
   for(let j=0;j<1+bud()*2.8;j++){
    const pos=s+jitter(-2,2),x=Math.max(11.39,gx+jitter(-1.3,1.4));
    if(terrain.slope(pos,x)<.69)continue;
    const p=terrain.point(pos,x);
    const autumn=smooth(.05,1.68,patch);
    const size=jitter(.48,1.36);
    shade.setRGB(.87+autumn*1.47,1.23-autumn*.19,.89-.43*autumn);
    shade.multiplyScalar(jitter(.82,1.32));
    transform.position.copy(p);transform.scale.set(size,size*jitter(.79,1.25),size);
    transform.rotation.set(jitter(-.08,.08),tau*bud(),jitter(-.08,.08),'YXZ');
    transform.updateMatrix();young.push([transform.matrix.clone(),shade.clone()]);
    terrain.shade?.(pos,x,1.8*size);
   }
  }
  function add(set,geometry,label){
   if(!set.length)return;
   const mesh=new T.InstancedMesh(geometry,material,set.length);
   mesh.name=label;mesh.matrixAutoUpdate=false;
   if(geometry===near){
    mesh.customDepthMaterial=depth;
    mesh.onBeforeShadow=()=>near.setDrawRange(0,near.userData.shadowCount);
    mesh.onAfterShadow=()=>near.setDrawRange(0,Infinity);
   }
   set.forEach(([matrix,tint],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint)});
   mesh.computeBoundingSphere();mesh.receiveShadow=geometry!==distant;
   scene.add(mesh);return mesh;
  }
  groups.push({s:mid,canopy:add(local,near,'Spruce'),back:add(hills,distant,'Treeline'),verge:add(tufts,herbs,'Meadow'),brush:add(copse,thicket,'Hazel'),young:add(young,rowan,'Rowan')});
 }
 function update(s,reflection=false,light){
  if(light){breeze.value=light.time||0;sunset.value=light.warmth||0}
  const frame=track.at(s);driver.value.set(frame.p.x,frame.p.z);
  const underground=frame.zone==='tunnel'&&frame.zoneDist>38;
  const detail=(reflection||underground)?0:115;
  for(const {s:mid,canopy,back,verge,brush,young} of groups){
   const d=mid-s,r=Math.abs(d);
   if(canopy){
    canopy.visible=d>-172&&d<974;
    canopy.geometry=r<detail?near:distant;
    canopy.castShadow=r<detail;
   }
   if(back)back.visible=d>-238&&d<(reflection?520:1488);
   if(young)young.visible=!reflection&&!underground&&d>-89&&d<142;
   if(brush)brush.visible=!reflection&&!underground&&d>-88&&d<138;
   if(verge)verge.visible=!reflection&&!underground&&d>-89&&d<137;
  }
 }
 update(0);return update;
}
