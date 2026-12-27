// AURORA V12. Lofted coachwork in metres. X is transverse, -Z faces forward.
// Positions for the lamps, shut lines, wheel arch returns and cooling apertures
// all follow the same set of body surfaces.
import * as T from 'three';

const {sin,cos,PI,pow,max,min,abs,exp,sqrt}=Math;
const signs=[-1,1], tau=2*PI;
const span=(a,b,n)=>Array.from({length:n+1},(_,i)=>a+(b-a)*i/n);
const seq=n=>span(0,1,n);
const sat=x=>min(1,max(0,x));
const smooth=x=>sat(x)**2*(3-2*sat(x));
const mix=(x,y,t)=>x+(y-x)*t;
const interp=(p,q,t)=>[mix(p[0],q[0],t),mix(p[1],q[1],t),mix(p[2],q[2],t)];
const add=([x,y,z],dx=0,dy=0,dz=0)=>[x+dx,y+dy,z+dz];
const vec=p=>new T.Vector3(...p);
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const white=0xffffff, black=0x08090c, gun=0x33353a;
const rgb=n=>new T.Color(n);
const tone=x=>new T.Color(x,x,x);
const circle=n=>span(0,tau,n);

// Nonuniform natural cubic splines provide C2 continuity across stations, which
// is especially important where reflections travel over the rear haunches.
function spline(rows){
 const xs=rows.map(k=>k[0]),n=xs.length, widths=xs.map((v,i)=>v-xs[i-1]);
 const channels=rows[0].slice(1).map((_,idx)=>{
  const y=rows.map(k=>k[idx+1]);
  const z=xs.map(()=>0),q=xs.map(()=>0);
  for(let i=1;i<n-1;i++){
   const h=widths[i],b=widths[i+1];
   const denom=2*(h+b)-h*q[i-1];
   q[i]=b/denom;
   z[i]=(6*((y[i+1]-y[i])/b-(y[i]-y[i-1])/h)-h*z[i-1])/denom;
  }
  for(let i=n-2;i>0;i--)z[i]-=q[i]*z[i+1];
  return {y,z};
 });
 return v=>{
  let k=0;
  while(k<n-2&&xs[k+1]<v)k++;
  const h=widths[k+1],t=sat((v-xs[k])/h),u=1-t,p=h*h/6;
  return channels.map(({y,z})=>y[k]*u+y[k+1]*t+p*((u*u*u-u)*z[k]+(t*t*t-t)*z[k+1]));
 };
}

// Merge by finish while keeping independent normals at each physical edge.
function builder(root){
 const bin=new Map();
 function grid(m,rows,cols,get,tint=white,uv=null,opts={}){
  if(!bin.has(m))bin.set(m,{positions:[],normals:[],colors:[],uvs:[],indices:[]});
  const {positions:P,normals:N,colors:C,uvs:U,indices:I}=bin.get(m);
  const start=P.length/3,w=cols.length,h=rows.length,solid=typeof tint==='function'?null:rgb(tint);
  const dU=V(),dV=V();
  for(let i=0;i<h;i++)for(let j=0;j<w;j++){
   const r=rows[i],c=cols[j],k=start+i*w+j;
   P.push(...get(r,c,i,j));
   const col=solid||rgb(tint(r,c,i,j));
   C.push(col.r,col.g,col.b);
   U.push(...(uv?uv(r,c,i,j):[j/(w-1),i/(h-1)]));
   if(i&&j)I.push(k-w-1,k-w,k,k-w-1,k,k-1);
  }
  // Finite differences are less sensitive to irregular station spacing than
  // area-weighted face normals. Closed rows have a shared seam normal.
  function diff(v,a,b){
   a*=3;b*=3;
   v.set(P[b]-P[a],P[b+1]-P[a+1],P[b+2]-P[a+2]);
  }
  for(let i=0;i<h;i++)for(let j=0;j<w;j++){
   const k=start+i*w+j;
   diff(dU,j?k-1:opts.wrapU?k+w-2:k,j<w-1?k+1:opts.wrapU?k-w+2:k);
   diff(dV,i?k-w:opts.wrapV?k+(h-2)*w:k,i<h-1?k+w:opts.wrapV?k-(h-2)*w:k);
   if(opts.flank){
    // Differentiate at constant height. Neighbouring arc stations don't
    // share Y coordinates, especially at the vertical ends of the arch.
    const z=rows[i],y=P[3*k+1],s=opts.flank;
    const a=flank(z-.001,y,s),b=flank(z+.001,y,s);
    dV.set(b[0]-a[0],0,b[2]-a[2]);
   }
   if(!j&&opts.symX)dU.y=dU.z=0;
   if(!i&&opts.transverse)dV.y=dV.z=0;
   if(j===w-1&&opts.vertical)dU.x=0;
   if(!j&&opts.verticalIn)dU.x=0;
   dU.cross(dV).normalize();
   N.push(dU.x,dU.y,dU.z);
  }
  // Normal bias is applied in the shadow pass before DoubleSide can flip
  // back-facing fragments. Wind each mirrored patch outward as a whole.
  let facing=0;
  for(let k=3*start;k<N.length;k+=3){
   facing+=N[k]*P[k]+N[k+1]*(P[k+1]-.41)+N[k+2]*P[k+2]*.55;
  }
  if(facing<0){
   for(let k=3*start;k<N.length;k++)N[k]=-N[k];
   for(let k=I.length-6*(h-1)*(w-1);k<I.length;k+=3){
    const a=I[k];I[k]=I[k+1];I[k+1]=a;
   }
  }
 }
 function strip(m,p,q,col){grid(m,p.map((_,i)=>i),[0,1],(i,j)=>j?q[i]:p[i],col)}
 function quad(m,p,q,r,s,col){strip(m,[p,s],[q,r],col)}
 function cap(m,pts,col){
  const center=pts.reduce((v,p)=>v.add(vec(p)),V()).multiplyScalar(1/pts.length).toArray();
  const rim=[...pts,pts[0]];
  strip(m,rim,rim.map((p,i)=>interp(center,p,.0001)),col);
 }
 function extrude(m,pts,delta,col,side=col){
  const outer=pts.map(p=>add(p,...delta));
  for(let i=0;i<pts.length;i++){
   const j=(i+1)%pts.length;
   quad(m,pts[i],pts[j],outer[j],outer[i],side);
  }
  cap(m,pts,col);cap(m,outer,col);
 }
 function rod(m,p,q,r,col,n=8,r2=r){
  const a=vec(p),b=vec(q),dir=b.clone().sub(a).normalize();
  const dx=(abs(dir.y)>.85?V(1,0,0):V(0,1,0)).cross(dir).normalize(),dy=dir.clone().cross(dx);
  grid(m,[0,1],circle(n),(t,theta)=>{
   const rad=mix(r,r2,t);
   return (t?b:a).clone().addScaledVector(dx,cos(theta)*rad).addScaledVector(dy,sin(theta)*rad).toArray();
  },col,null,{wrapU:true});
 }
 function tube(m,line,r,col,n=6){
  let dx=null;
  const points=line.map((p,i)=>{
   const tangent=vec(line[min(line.length-1,i+1)]).sub(vec(line[max(0,i-1)])).normalize();
   if(!dx)dx=abs(tangent.y)>.87?V(1,0,0):V(0,1,0);
   const dy=tangent.clone().cross(dx).normalize();dx=dy.clone().cross(tangent);
   return {p:vec(p),u:dx,v:dy};
  });
  grid(m,points,circle(n),({p,u,v},a)=>p.clone().addScaledVector(u,cos(a)*r).addScaledVector(v,sin(a)*r).toArray(),col,null,{wrapU:true});
 }
 function finish(){
  for(const [material,buf] of bin){
   const geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.Float32BufferAttribute(buf.positions,3));
   geo.setAttribute('normal',new T.Float32BufferAttribute(buf.normals,3));
   geo.setAttribute('color',new T.Float32BufferAttribute(buf.colors,3));
   geo.setAttribute('uv',new T.Float32BufferAttribute(buf.uvs,2));
   geo.setIndex(buf.indices);
   const mesh=new T.Mesh(geo,material);mesh.name='AURORA | '+material.name;
   mesh.castShadow=material.isMeshStandardMaterial&&!material.transparent;
   mesh.receiveShadow=material.isMeshStandardMaterial;
   root.add(mesh);
  }
 }
 return {grid,strip,quad,cap,extrude,rod,tube,finish};
}
function canvasMap(w,h,draw){
 if(typeof document==='undefined')return null;
 const c=document.createElement('canvas');c.width=w;c.height=h;
 draw(c.getContext('2d'),w,h);
 const tex=new T.CanvasTexture(c);
 tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
 tex.wrapS=tex.wrapT=T.RepeatWrapping;
 return tex;
}
function carbonMap(){
 const size=64,arr=new Uint8Array(4*size*size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=(y*size+x)*4;
  const a=(x+y+64)%size,b=(x-y+64)%size;
  const diag=((a>>3)+(b>>3))%4<2;
  const t=diag?a:b;
  const v=(((diag?33:17)+9*sin((t%8+.5)*PI/8)+4*(t%2))*(.95+.05*sin(a*.8)))|0;
  arr.set([v,v+1,v+3,255],i);
 }
 const tex=new T.DataTexture(arr,size,size);
 tex.generateMipmaps=true;tex.minFilter=T.LinearMipMapLinearFilter;tex.magFilter=T.LinearFilter;
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4;
 tex.repeat.set(24,6);tex.colorSpace=T.SRGBColorSpace;tex.needsUpdate=true;return tex;
}
function finishes(color){
 const base={side:T.DoubleSide,vertexColors:true};
 const standard=(name,metalness,roughness,envMapIntensity=1,props={})=>new T.MeshStandardMaterial({...base,name,metalness,roughness,envMapIntensity,...props});
 const basic=(name,color=white,props={})=>new T.MeshBasicMaterial({...base,color,name,toneMapped:false,...props});
 const paint=new T.MeshPhysicalMaterial({...base,name:'Vermilion pearl',color,metalness:.53,roughness:.24,clearcoat:1,clearcoatRoughness:.096,envMapIntensity:1});
 const glass=new T.MeshPhysicalMaterial({...base,name:'Smoked glass',color:0x0a1719,metalness:.065,roughness:.068,clearcoat:.55,clearcoatRoughness:.034,envMapIntensity:.87,
  // Two passes put far glass behind near glass. Blend transmitted radiance
  // separately from the post pass velocity mask (zero on moving bodywork).
  transparent:true,depthWrite:true,blending:T.CustomBlending,
  blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
  blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.ZeroFactor});
 return {
  paint,glass,
  carbon:standard('Twill composite',.23,.31,.56,{map:carbonMap()}),
  alloy:standard('Forged metal',.65,.27,1.15),
  satin:standard('Satin trim',.29,.45,.56),
  dark:standard('Intake walls',.12,.65,.18),
  rubberStamp:standard('Tyre embossing',.04,.75,.31,{alphaTest:.3,map:canvasMap(2048,96,(c,w,h)=>{
   c.fillStyle='#56555a';c.textAlign='center';c.font='italic bold 84px Arial';
   c.fillText('S T R A T O',w*.26,79,657);
   c.fillText('V 1 2   •   G T',w*.76,79,603);
   c.fillStyle='#42434a';c.font='bold 35px Arial';
   for(const [x,str] of [[.047,'RADIAL'],[.46,'TUBELESS'],[.55,'ZR 21'],[.96,'Y  107']])c.fillText(str,w*x,65,134);
   for(const k of [166,754,1199,1770])for(let j=0;j<4;j++){
    c.beginPath(); const x=k+24*j;
    c.moveTo(x,75);c.lineTo(x+26,23);c.lineTo(x+41,23);c.lineTo(x+15,75);c.fill();
   }
  })}),
  rubber:standard('Rubber',.07,.75,.33),
  chrome:standard('Polished titanium',.78,.18,1.21),
  line:basic('Panel gap',0x100b0a),
  led:basic('Crimson LED',new T.Color(4.2,.003,.033)),
  diode:basic('Lamp core',new T.Color(5.5,.045,.079)),
  stop:basic('High stop lamp',new T.Color(.04,.001,.003)),
  whiteLed:basic('White LED',new T.Color(1.9,2.5,3.6)),
  lens:standard('Dark lens',.32,.16,.52),
 };
}

const nose=-2.17,tail=2.16;
const axles=[{z:-1.364,r:.346,a:.373,x:.815,tread:.284},{z:1.389,r:.363,a:.392,x:.844,tread:.338}];
function axleHeight(z){
 for(const a of axles)if(abs(z-a.z)<=a.a+1e-9)return a.r+sqrt(max(0,a.a**2-(z-a.z)**2));
 return .146;
}
// Section fields: half width, central spine height, lateral fender height,
// flank draw-in, hood channel depth. Lower arcs meet the roof at a vertical tangent.
const body=spline([
 [nose,.926,.520,.573,.010,.014],
 [-2.074,.961,.549,.623,.014,.021],
 [-1.84,.986,.591,.722,.021,.029],
 [-1.59,.996,.630,.799,.013,.042],
 [-1.325,.991,.664,.824,.011,.053],
 [-1.08,.967,.704,.806,.026,.039],
 [-.84,.932,.729,.765,.067,.013],
 [-.49,.909,.724,.731,.095,.008],
 [-.04,.912,.709,.730,.108,.011],
 [.33,.931,.724,.761,.125,.016],
 [.68,.974,.746,.818,.108,.028],
 [.96,1.008,.756,.865,.043,.039],
 [1.28,1.039,.766,.899,.018,.048],
 [1.5,1.044,.780,.906,.017,.045],
 [1.758,1.033,.799,.887,.024,.031],
 [1.972,1.012,.818,.865,.029,.021],
 [2.085,.991,.852,.872,.026,.010],
 [tail,.973,.884,.886,.018,.003]
]);
const zAt=(z,u)=>z-.154*smooth((nose+.438-z)/.438)*(1-1.34*u**4)+.141*smooth((z-tail+.381)/.381)*(1-1.28*u**5);
const topCross=spline([
 [0,0,0,0,0],
 [.17,.207,.015,.175,0],
 [.315,.379,.035,.718,0],
 [.414,.476,.076,1,0],
 [.5,.551,.213,.849,0],
 [.59,.651,.586,.31,0],
 [.68,.742,.881,.056,0],
 [.754,.823,1,0,0],
 [.809,.881,.999,0,.039],
 [.874,.942,1,0,.204],
 [.927,.984,1,0,.469],
 [.972,.998,1,0,.78],
 [1,1,1,0,1],
]);
function roofSkin(z,u,s=1,h=0){
 const [w,c,f,,d]=body(z),[x,v,g,b]=topCross(u);
 return [s*w*x,mix(c,f,v)-d*g-.083*b+h,zAt(z,x)];
}
function flank(z,y,s=1,offset=0){
 const [w,,f,d]=body(z),t=sat((f-.083-y)/max(.08,f-.083-.145));
 const scoop=smooth((z+.29)/.83)*(1-smooth((z-.69)/.39));
 const inset=d*(.86*smooth(t/.735)-.14*smooth((t-.72)/.28))+.019*smooth(t/.23)*(1-smooth((t-.22)/.35));
 // The shoulder folds smoothly into the negative side blade. Keep this
 // displacement inside the door so the cut line and sill can share it.
 const waist=smooth((z+.95)/.52)*(1-smooth((z-.55)/.44));
 const valley=.468+.14*sin(z*3.62-1.3);
 const crease=.017*exp(-((t-valley)**2)/.011)-.014*exp(-((t-valley-.185)**2)/.031);
 const undercut=.042*scoop*sin(PI*t)**2-waist*crease*sin(PI*t);
 const aft=smooth((z-1.767)/.288),fore=smooth((-z-1.758)/.29);
 const chamfer=(.041*aft+.025*fore)*smooth((t-.36)/.64);
 const x=w-inset-undercut+.011*smooth((t-.79)/.21)-chamfer;
 return [s*(x+offset),y,zAt(z,x/w)];
}
function sideSkin(z,t,s=1,offset=0){
 return flank(z,mix(body(z)[2]-.083,.146,t),s,offset);
}
function lipHeight(z){return body(z)[2]-.083}
function bodywork(B,M){
 const {grid,strip,quad,tube,rod}=B,{paint,satin,carbon,line,alloy,dark}=M;
 const zs=span(nose,tail,145);
 for(const {z,a} of axles){
  for(const t of span(-PI/2,PI/2,60))zs.push(z+sin(t)*a);
 }
 zs.sort((a,b)=>a-b);
 for(const s of signs){
  const top=(z,u,h=0)=>roofSkin(z,u,s,h);
  const side=(z,v,o)=>sideSkin(z,v,s,o);
  grid(paint,zs,seq(44),(z,u)=>top(z,u),white,null,{symX:true,vertical:true});
  // A horizontal belt through the hubs splits the vertical arches and the
  // rocker returns. This keeps triangles on the same side of the wheel hole.
  const belt=z=>mix(axles[0].r,axles[1].r,smooth((z+.951)/1.921));
  const tint=(z,k)=>tone(1-.18*smooth(k));
  grid(paint,zs,seq(15),(z,k)=>{
   const t=mix(lipHeight(z),max(belt(z),axleHeight(z)),k);
   return flank(z,t,s);
  },(z,k)=>tint(z,k*.65),null,{verticalIn:true,flank:s});
  const [f,r]=axles;
  for(const [a,b] of [[nose,f.z-f.a],[f.z+f.a,r.z-r.a],[r.z+r.a,tail]]){
   grid(paint,zs.filter(z=>z>=a-1e-7&&z<=b+1e-7),seq(8),(z,k)=>
    flank(z,mix(belt(z),.146,k),s),(z,k)=>tint(z,.65+.35*k),null,{flank:s});
  }
  // Inner returns hide the tyre backs even at extreme steering angles.
  for(const a of axles){
   const th=span(-PI/2,PI/2,60);
   const radial=(theta,d=0,o=0)=>{
    const z=a.z+(a.a+d)*sin(theta),y=a.r+(a.a+d)*cos(theta);
    return flank(z,y,s,o);
   };
   grid(paint,th,[-.002,0,.002,.007,.014,.024],(t,d)=>radial(t,d,.0009+.0038*exp(-((d-.004)**2)/.000033)-.0016*smooth((d-.009)/.016)));
   for(const v of signs){
    grid(paint,seq(12),[-.002,0,.002,.007,.014,.024],(k,d)=>{
     const z=a.z+v*(a.a+d),y=mix(a.r,.146,k),o=.0009+.0038*exp(-((d-.004)**2)/.000033)-.0016*smooth((d-.009)/.016);
     return flank(z,y,s,o*(1-.75*k));
    });
   }
   grid(satin,th,[0,1],(t,i)=>add(radial(t,-.002,.002),-s*i*.018,-i*.005),0x121218);
   const cover=[flank(a.z-a.a,.146,s),...th.map(t=>radial(t)),flank(a.z+a.a,.146,s)];
   const inset=cover.map(([x,y,z])=>[s*.633,min(y,body(z)[1]-.032),z]);
   strip(dark,cover,inset,0x111114);B.cap(dark,inset,black);
  }
  // The wheel wells exhaust through two recessed vertical slots with
  // staggered vanes and a short, flared carbon rocker beneath each slot.
  for(const end of signs){
   const aft=end>0,z0=aft?1.815:-1.772,z1=aft?2.11:-2.146;
   const skirt=(k,t)=>{
    const z=mix(z0-.032*end,z1+.011*end,k);
    const y=mix(.094+.017*k,.143+.031*k+.033*sin(PI*k),t);
    return flank(z,y,s,.013*(1-t)+.003);
   };
   grid(carbon,seq(24),[0,.11,.88,1],skirt);
   grid(carbon,seq(24),[0,1],(k,t)=>add(skirt(k,0),-s*.133*t,.009*t));
   if(aft){
    const slot=(t,k,o=0)=>{
     const y=.649-.421*t+.018*k;
     const z=1.904+.035*t+.117*k*(.74+.26*sin(PI*t))+.073*t*t;
     return flank(z,y,s,.005+o);
    };
    grid(dark,seq(25),seq(8),(t,k)=>slot(t,k),0x09090b);
    for(const k of [0,1])tube(satin,seq(19).map(t=>slot(t,k,.001)),.004,0x29292d,6);
    for(let i=0;i<7;i++){
     const vane=(r,k)=>slot(.062+.131*i+.071*r,k,.002+.019*r*sin(PI*k));
     grid(carbon,[0,.88,1],seq(8),vane);
     grid(satin,[.83,1],seq(8),(r,k)=>add(vane(r,k),s*.00068),0x71767f);
    }
    grid(satin,seq(19),[0,1],(r,t)=>slot(r,.34+.034*t,.006),0x39393b);
   }
  }
  // Sculpted sill with polished rail and asymmetric side intake.
  const sill=spline([[-.986,.939,.112,.146],[-.86,.948,.097,.156],[-.53,.941,.089,.162],[.074,.936,.089,.164],[.49,.955,.095,.192],[.82,.989,.10,.246],[.98,.982,.112,.168]]);
  const edge=(z,t)=>{
   const [x,low,high]=sill(z);
   return [s*(x-.02*t),mix(low,high,t),z];
  };
  grid(carbon,span(-.986,.98,39),[0,.08,.82,1],(z,t)=>edge(z,t));
  grid(satin,span(-.986,.98,39),[0,1],(z,k)=>k?flank(z,edge(z,1)[1],s,-.015):edge(z,1),gun);
  grid(paint,span(-.932,.928,44),[.079,.177],(z,t)=>add(edge(z,t),s*.0014));
  const duct=spline([[0,.302,.774,.018],[.08,.329,.859,.026],[.25,.45,.899,.067],[.45,.518,.883,.127],[.7,.614,.838,.138],[.9,.645,.775,.078],[1,.66,.693,.02]]);
  const vent=(t,k)=>{
   const [z0,z1,o]=duct(t),z=mix(z0,z1,k),f=mix(.046,.923,t);
   return side(z,f,.008+o*(.21+.79*k));
  };
  grid(dark,seq(38),seq(14),(t,k)=>vent(t,k),0x07090a);
  for(const k of [0,1]){
   grid(k?paint:carbon,seq(40),seq(6),(t,r)=>{
    const p=vent(t,k),[z0,z1]=duct(t);
    const end=smooth(t/.184);
    const target=side(k?mix(z1,.986,.82):z0-.072*end,mix(.046,.935,t),-.0018);
    const q=interp(p,target,r);
    return add(q,s*sin(PI*r)*(k?.016:.005));
   });
  }
  // Rounded lip into the deep triangular airbox. Each curved fin has a
  // pressure face and a thin polished return on the leading edge.
  const crease=(q,r)=>add(vent(.039+q*.893,.012+.054*r),s*(.001+.0056*sin(PI*r)));
  grid(carbon,seq(24),[0,.18,.56,1],crease);
  tube(alloy,seq(24).map(t=>crease(t,.36)),.00175,0x756e65,5);
  for(let i=0;i<3;i++){
   const fin=(t,k,o)=>add(vent(.073+t*.799,.563+.115*i+k*.085),s*(.0015+o*sin(PI*t)));
   grid(satin,seq(17),[[0,0],[.075,.016],[.192,.025],[.276,.026],[1,0]],(t,[u,d])=>fin(t,u,d),0x282932);
   tube(alloy,seq(17).map(t=>fin(t,.245,.026)),.00198,0x8b8a82,5);
  }
  for(const j of [0,1]){
   const cap=(k,t)=>{
    const [z0,z1]=duct(j);
    const p=vent(j,k),q=side(mix(z0,z1,k),j?.95:.036,-.0014);
    return add(interp(p,q,t),s*.007*sin(PI*t)*sin(PI*k));
   };
   grid(carbon,seq(14),[0,.24,.88,1],cap);
   if(!j)tube(satin,seq(14).map(k=>cap(k,.23)),.0025,0x4a4d4e,6);
  }
  // Door cut line, recessed handle and lower rocker.
  const lineZ=spline([[0,-.714,0],[.15,-.754,.49],[.29,-.75,.812],[.36,-.674,.934],[.45,-.325,.958],[.56,.121,.953],[.64,.312,.852],[.76,.356,.604],[.92,.277,.202],[1,.234,0]]);
  const joint=t=>{const [z,u]=lineZ(t);return side(z,u,.0012)};
  tube(line,seq(68).map(joint),.00235,white,5);
  for(const t of [0,1]){
   const [z]=lineZ(t);
   tube(line,span(1,.71,17).map(u=>top(z+.01*(1-u),u,.0016)),.0023,white,5);
  }
  grid(satin,seq(14),[-1,0,1],(t,k)=>side(.014+.151*t,.185+.021*k*(.38+.62*sin(PI*t)**.42),.005),0x141518);
  grid(satin,seq(17),[0,.18,.72,1],(t,k)=>side(.023+.136*t,.172+.028*k,.005+.005*sin(PI*t)*sin(PI*k)),0x47484c);
  tube(alloy,seq(17).map(t=>side(.027+.127*t,.1785,.0085+.0024*sin(PI*t))),.0023,0x9e978a,6);
  // Bonnet panel gaps, carbon channels, LED projector pockets and louvers.
  const seam=t=>top(-2.127+.989*t,.488+.141*t,.0021);
  tube(line,[...seq(26).map(t=>top(-2.151-.008*sin(PI*t),.462*t,.0021)),
   ...span(.1,PI/2,7).map(a=>top(-2.151+.024*(1-cos(a)),.462+.026*sin(a),.0021))],.0021,white,5);
  tube(line,seq(42).map(seam),.00235,white,5);
  // Heat extractor with a pressed rim and six inclined, rolled vanes.
  const heat=(t,r,h)=>{
   const width=.0025+.13*pow(max(0,sin(PI*t)),.68);
   return top(-1.973+.724*t+.041*(r-.5)*sin(PI*t),.321+.058*t+width*(r-.5),h-.0048*abs(2*t-1)**62);
  };
  grid(dark,seq(38),seq(9),(t,r)=>heat(t,r,.0038),0x11141a);
  for(const r of [0,1])tube(dark,seq(38).map(t=>heat(t,r,.004)),.0044,0x17181b);
  for(let i=0;i<6;i++){
   const t=.178+i*.111;
   grid(satin,[[0,.001],[.04,.009],[.064,.018],[.068,.018],[.073,.001]],seq(7),([q,h],r)=>heat(t+q,.045+.91*r,.0042+h*sin(PI*r)**.46),([q])=>q>.068?0x22242b:0x404147);
   tube(alloy,seq(10).map(r=>heat(t+.066,.045+.91*r,.0048+.018*sin(PI*r)**.46)),.0019,0x888686,5);
  }
  // A gently crowned polycarbonate cover spans staggered projector cells.
  // Tight corners at the inner tip, rounded shoulders towards the fender.
  const lamp=(t,r,h)=>{
   const round=(1-(2*r-1)**8)**.5;
   const z=-2.156+.352*t+.009*r+.023*(1-round)*(1-2*t);
   const p=.593+.217*t+(.251-.128*t)*r;
   return top(z,p,h);
  };
  grid(dark,seq(26),seq(16),(t,r)=>lamp(t,r,.003),0x06080b);
  const border=[...seq(32).map(t=>[t,0]),...seq(16).slice(1).map(r=>[1,r]),
                ...seq(32).slice(1).map(t=>[1-t,1]),...seq(16).slice(1).map(r=>[0,1-r])];
  grid(satin,[[0,.0008],[.005,.0055],[.013,.009],[.017,.007]],border,
    ([a,h],[t,r])=>lamp(mix(t,.5,a),mix(r,.5,a*2),h),0x34353b);
  tube(alloy,border.map(([t,r])=>lamp(mix(t,.5,.016),mix(r,.5,.034),.0091)),.0013,0x9c9b94,5);
  const arcLift=(t,r)=>.008+.023*max(0,sin(PI*t)*sin(PI*r))**.63;
  grid(M.glass,seq(28),seq(16),(t,r)=>lamp(t,r,arcLift(t,r)));
  for(const [a,b,j] of [[.084,.126,0],[.846,.896,1]]){
   const runner=(t,r,h)=>{
    const u=.045+.906*t;
    const v=mix(a,b,r)+.008*(2*j-1)*sin(PI*t);
    return lamp(u,v,h+.004*sin(PI*t));
   };
   grid(M.lens,seq(22),[-.63,1.63],(t,r)=>runner(t,r,.005),0x4c6177);
   grid(M.whiteLed,seq(22),[0,1],(t,r)=>runner(t,r,.0079),0xc8d6e9);
  }
  for(let i=0;i<3;i++){
   const tc=.235+i*.228;
   const ring=(a,k,d)=>lamp(tc+.089*sin(a)*k,.472+.272*cos(a)*k,.005+d);
   const rim=(m,rows,col)=>grid(m,rows,circle(22),([k,h],a)=>ring(a,k,h),col,null,{wrapU:true});
   rim(alloy,[[1.02,0],[.976,.005],[.886,.007],[.83,.006],[.742,.002]],([r])=>r>.97?0x4a535f:0x989eaa);
   rim(M.lens,[[.75,.002],[.633,.006],[.37,.009],[.001,.01]],0x1b3554);
   // The cut-off edge of the projector is illuminated more strongly than
   // its pupil, keeping an identifiable optic visible through the cover.
   grid(M.whiteLed,span(.16,PI-.16,16),[.754,.846],(a,k)=>ring(-a,k,.006),0xb2cae4);
   grid(M.whiteLed,[-1,0,1],seq(8),(t,r)=>lamp(tc+.021*t+.004*sin(PI*r),.315+.315*r,.0208+.0009*sin(PI*r)),0xe4efff);
   grid(alloy,[0,1],seq(6),(t,r)=>lamp(tc+.086+.005*t,.256+.461*r,.009),0x8c97a8);
  }
  for(let j=0;j<5;j++)grid(M.whiteLed,[0,1],[0,1],(t,r)=>lamp(.599+.067*j+.049*t,.917+.029*r,.007),0xee8a30);
  // Small front arch extractors offset from the forward wheel centre.
  for(let j=0;j<5;j++){
   const z=-1.258+j*.044;
   grid(satin,[0,1],seq(9),(k,r)=>top(z+.016*k+.069*r,.774+.112*r,.0035),0x15171c);
  }
 }
 quad(dark,[-.834,.132,nose],[.834,.132,nose],[.846,.132,tail],[-.846,.132,tail],black);
}

// The glasshouse is a continuous compound surface. Sashes and buttresses sit on
// local offsets of that surface, so the glazing cannot detach at the C pillars.
const canopy=spline([
 [-1.219,.632,.414,.666],[-1.055,.741,.44,.69],[-.838,.862,.485,.711],
 [-.558,1.012,.511,.728],[-.349,1.112,.522,.742],[-.182,1.166,.533,.741],
 [.044,1.192,.536,.737],[.349,1.183,.533,.735],[.613,1.131,.511,.735],
 [.934,1.032,.48,.73],[1.355,.927,.451,.713],[1.688,.852,.434,.675],[1.947,.803,.368,.60]
]);
const canopySection=spline([[0,0,0,0],[.28,.421,0,.009],[.55,.825,0,.032],[.623,.941,0,.044],[.67,1,0,.062],[.713,1,.136,.122],[.78,1,.374,.278],[.869,1,.671,.548],[.958,1,.921,.85],[1,1,1,1]]);
function greenhouse(z,u,s=1,off=0){
 const [h,top,base]=canopy(z),edge=roofSkin(z,base);
 const [a,b,v]=canopySection(u);
 const x=top*a+(edge[0]-top)*b;
 const apron=.15*smooth((-z-.993)/.214)*smooth((u-.258)/.415);
 const y=mix(h,edge[1]-.009,v)-apron;
 return [s*(x+off*smooth(u)),y+off*(1-.33*u),z];
}
function cabin(B,M){
 const {grid,tube,rod}=B,{paint,carbon,glass,line,alloy,satin,dark}=M;
 const stations=span(-1.219,1.947,115);
 for(const s of signs){
  const shell=(z,u,h=0)=>greenhouse(z,u,s,h);
  grid(glass,stations,seq(42),(z,u)=>shell(z,u),white,null,{symX:true});
  grid(dark,span(-1.17,-1.018,11),seq(23),(z,u)=>shell(z,.716*u,.0024),0x111317);
  // Recessed wiper at the cowl.
  tube(satin,seq(20).map(t=>shell(-1.058+.048*t,.577*t+.018,.009)),.0073,0x181818);
  const pillar=(z,r)=>{
   const rise=smooth((-z-.145)/.935),rear=smooth((z-.35)/.918);
   const u=mix(.641+.069*rise-.052*rear,.714+.224*rise+.295*rear,r);
   return shell(z,u,.007+.006*sin(PI*r)+rear*.012*sin(PI*r));
  };
  const edge=span(-1.161,1.845,108);
  grid(paint,edge,seq(13),pillar);
  for(const r of [0,1])tube(line,edge.map(z=>pillar(z,r)),.0049,white,6);
  const roof=(t,r,h)=>shell(mix(-.199+.09*r**2,.544+.09*r**2,t),r*.647,h);
  grid(carbon,seq(30),seq(24),(t,r)=>roof(t,r,.0063));
  for(const t of [0,1])tube(line,seq(27).map(r=>roof(t,r,.0074)),.0048,white,5);
  // Thin dual thread stripe continues from nose to engine bay.
  for(const [a,b] of [[.016,.044],[.049,.054]]){
   const thread=a<.03?paint:alloy;
   const col=thread===paint?white:0xffd8aa;
   grid(thread,seq(26),[a,b],(t,r)=>roof(t,r,.008),col);
   grid(carbon,span(-2.158,-1.081,41),[a,b],(z,u)=>roofSkin(z,u*.72,s,.003));
   grid(carbon,span(1.844,tail,13),[a,b],(z,u)=>roofSkin(z,u*.72,s,.003));
  }
  grid(satin,span(-1.047,1.15,63),[.947,.984,1],(z,u)=>shell(z,u,.009),0x0a0b0f);
  grid(satin,seq(9),seq(13),(t,r)=>shell(.266+.027*t+.145*r,.723+.256*r,.0073),0x0b0c10);
  // Wrap-around carbon induction plenum and six transverse engine-window vanes.
  grid(satin,seq(12),seq(12),(t,r)=>shell(.613+.053*t,.616*r,.008),0x0e1118);
  for(let i=0;i<6;i++){
   const z=.719+i*.174;
   const vane=(u,v,h)=>shell(z+.049*u**2+.077*v,.571*u,h+v*.025);
   grid(carbon,seq(17),[0,.065,.9,1],(u,v)=>vane(u,v,.014));
   grid(satin,seq(17),[0,1],(u,k)=>vane(u,1,.014-k*.042),0x111218);
   tube(alloy,seq(17).map(u=>vane(u,1,.013)),.0035,0x72787e,5);
  }
  // Pillar-mounted teardrop mirrors. The housing has a physical chamfer and
  // independent, recessed reflective pane.
  const stalk0=shell(-.62,.947,.004);
  const stalk1=[s*1.032,.866,-.633];
  rod(carbon,stalk0,stalk1,.024,white,12,.015);
  rod(satin,add(stalk0,0,.019,.031),add(stalk1,0,.012,.028),.011,0x20232a,9,.007);
  const mirror=(a,r,d)=>{
   const x=cos(a)*r;
   return [s*(1.059+.121*x),.893+.053*sin(a)*r-.009*x,-.548+d+.017*x];
  };
  const profile=[[.01,-.16],[.42,-.148],[.72,-.123],[.875,-.095],[.975,-.053],[1,-.02],[.994,-.005],[.964,.003],[.921,.006],[.871,.004],[.836,-.009]];
  grid(carbon,profile,circle(28),([r,d],a)=>mirror(a,r,d),white,null,{wrapU:true});
  grid(M.chrome,[[.001,-.011],[.452,-.011],[.847,-.01]],circle(26),([r,d],a)=>mirror(a,r,d),0x7b8794,null,{wrapU:true});
  grid(paint,profile.slice(0,8),span(.04,PI-.04,21),([r,d],a)=>add(mirror(a,r,d),0,.0012));
  grid(M.whiteLed,[[.89,-.087],[.92,-.078]],span(.02,.194,7),([r,d],a)=>add(mirror(a,r,d),s*.003));
 }
}

// The exterior camera sees through both panes into a separate, lightweight
// version of the cockpit. Everything below the shoulder line is hidden by
// the monocoque. Geometry goes into the existing material batches.
function saloon(B,M){
 const {grid,tube,rod}=B,{carbon,alloy,satin,dark}=M;
 for(const s of signs){
  const side=(z,u,t)=>greenhouse(z,u,s,t);
  // Frit border, hand-polished bottom edge and satin window channel.
  const sideEdge=span(-1.029,1.104,65);
  const topEdge=z=>.714+.224*smooth((-z-.145)/.935)+.295*smooth((z-.35)/.918);
  grid(satin,sideEdge,[0,.018],(z,t)=>side(z,min(.992,topEdge(z)+t),.0054),0x16181b);
  tube(alloy,span(-.967,1.029,58).map(z=>side(z,.957,.011)),.0028,0x797575);
  const frame=r=>side(.28+.145*r,.726+.228*r,.0082);
  tube(alloy,seq(14).map(frame),.002,0x666973);
  grid(satin,seq(15),[0,.6,1],(t,r)=>side(-.211+.087*r*r+.038*t,.66*r,.002),0x07080a);
  // Shelf follows the window waist. A lower coaming and a leather-wrapped
  // dashboard catch light through the windscreen and cast onto each other.
  const shelf=(z,t)=>{
   const p=side(z,1,-.004);
   return [p[0]*t,mix(.745+.015*z,p[1]+.018,t*t),z];
  };
  grid(dark,span(-.974,.685,44),seq(12),shelf,0x101115);
  grid(dark,span(-1.058,-.915,13),seq(16),(z,u)=>side(z,.72*u,-.007),0x14161a);
  grid(dark,span(-.974,.685,44),[.94,1],(z,u)=>side(z,u,-.012),0x202128);
  grid(satin,span(-.938,-.36,13),seq(13),(z,t)=>{
   const p=shelf(z,t);
   const h=.061*smooth((z+.938)/.4)*(1-smooth((t-.7)/.28));
   return add(p,0,h+.005);
  },0x232831);
  const dash=(t,k)=>[-.342+.224*cos(t),.765+.107*sin(t)-.018*k,-.343-.17*k];
  if(s===-1){
   grid(satin,span(0,PI,28),[0,.16,1],dash,0x262830);
   grid(dark,span(0,PI,28),[0,1],(t,k)=>add(dash(t,1),0,-.11*k,.02*k),0x18191e);
  }
  if(s===-1)tube(alloy,span(.02,PI-.02,30).map(t=>dash(t,.05)),.005,0x90867a);
  // Moulded seat shell, two inboard pads and shoulder harness guides.
  const bucket=spline([[0,.714,.229,.066,.186],[.29,.815,.224,.084,.21],
    [.53,.907,.187,.055,.273],[.62,.928,.137,.05,.292],
    [.72,1.021,.113,.038,.321],[.96,1.094,.102,.039,.344],[1,1.108,.055,.031,.346]]);
  const seat=(t,a)=>{
   const [h,w,d,z]=bucket(t),x=sin(a);
   return [s*(.342+w*x),h,z+.078-d*cos(a)-x*x*(.006+.098*(1-smooth((t-.26)/.54)))];
  };
  grid(carbon,seq(22),circle(16),seat,white,null,{wrapU:true});
  B.cap(dark,circle(16).slice(0,-1).map(a=>seat(1,a)),0x24262a);
  grid(dark,seq(22),span(-1.25,1.25,11),(t,a)=>add(seat(t,a),0,0,-.009),0x363637);
  for(const r of [-1,1]){
   tube(satin,seq(23).map(t=>add(seat(t,r*1.24),0,0,-.006)),.0054,0x91342c);
   grid(dark,span(.015,.59,8),[-1,0,1],(t,u)=>add(seat(t,.385*r+.13*u),0,0,-.015),0x661b14);
   rod(alloy,add(seat(.58,.18*r),0,0,-.019),add(seat(.58,.585*r),0,0,-.019),.009,0x8f8172,8);
  }
  // Inner door card closes the gap from scuttle to quarter window.
  grid(dark,span(-.89,.5,24),[0,1],(z,t)=>add(side(z,.943,-.031),0,-.104*t),0x25272a);
  // Angled divider separates the engine bay from the occupants.
  grid(dark,seq(16),[0,.9,1],(t,k)=>{
   const p=side(.501+t*.11,t,-.013);
   return [p[0],mix(.73,p[1],k),p[2]];
  },0x111317);
  grid(dark,span(.571,1.819,20),seq(12),(z,u)=>side(z,u,-.018),0x12161b);
  // Two V12 cam covers, with longitudinal ribs behind the deck louvres.
  const bank=(z,t)=>side(z,t,-.012);
  grid(satin,span(.667,1.693,18),[.156,.19,.44,.478],bank,0x75231b);
  for(const r of [.227,.411])tube(alloy,span(.702,1.61,14).map(z=>bank(z,r)),.005,0x958777);
  for(let j=0;j<6;j++)tube(alloy,seq(6).map(t=>bank(.721+.152*j+.06*t,.024+.163*t)),.022,0x535251,8);
 }
 // Mirror binnacle, boss, glass and sensor shroud.
 rod(dark,[0,1.136,-.215],[0,1.066,-.155],.013,0x17191c);
 B.extrude(satin,[[-.127,1.045,-.181],[.127,1.045,-.181],[.116,1.105,-.169],[-.116,1.105,-.169]],[0,0,.038],0x1c2025);
 // Forward-facing driver, graphite shell with champagne pinstripe,
 // recessed eye port and a single smoked iridium visor.
 const section=spline([[0,.849,.086,.104,.168],[.12,.887,.125,.16,.155],[.3,.951,.135,.155,.18],
   [.55,1.015,.138,.15,.193],[.74,1.087,.121,.132,.203],[.925,1.132,.081,.086,.215],[1,1.147,.001,.001,.214]]);
 const helmet=(t,a,d=0)=>{
  const [h,w,l,z]=section(t);
  return [-.342+(w+d)*sin(a),h,z-(l+d)*cos(a)];
 };
 grid(dark,seq(27),circle(32),(t,a)=>helmet(t,a),0x43454a,null,{wrapU:true});
 for(const [t,end,col] of [[.26,.317,0x822313],[.326,.338,0xb49a72],[.704,.722,0xb3af9d]])
  grid(satin,[t,end],circle(32),(u,a)=>helmet(u+.029*cos(a*2),a,.0012),col,null,{wrapU:true});
 const arc=span(-1.475,1.475,25);
 grid(dark,[.362,.612],arc,(t,a)=>helmet(t,a,.005),0x101014);
 grid(M.lens,span(.397,.619,9),arc,(t,a)=>helmet(t+.015*cos(a),a,.009),0x362820);
 tube(alloy,arc.map(a=>helmet(.615+.015*cos(a),a,.01)),.003,0xa98561);
 for(const s of signs){
  const x=-.342,u=x+.18*s;
  rod(dark,[x,.815,.159],[x+s*.171,.793,.13],.106,0x27282c,14,.091);
  const shoulder=(a,t)=>[x+s*(.172+.068*cos(a)*cos(t)),.803+.076*sin(a)*cos(t),.116+.092*sin(t)];
  grid(dark,circle(12),span(-PI*.49,PI*.49,9),shoulder,0x303037,null,{wrapV:true});
  tube(satin,span(0,PI,9).map(a=>shoulder(a,-.12)),.004,0x853423,6);
  if(s<0)rod(dark,[x,.835,.175],[x,.913,.178],.103,0x17191b,14,.091);
  tube(satin,seq(9).map(t=>[x+s*(.137-.014*t),.742+.12*t,.036+.08*t*t]),.024,0x6f2012);
  grid(dark,seq(9),circle(12),(t,a)=>{
   const r=.058-.021*t;
   return [mix(x+s*.162,u,t)+s*r*sin(a),.791+.021*t-.024*sin(PI*t)+r*cos(a),.136-.349*t];
  },0x282b2e,null,{wrapU:true});
  for(let i=0;i<3;i++)rod(satin,[u,.81,-.2+i*.022],[u,.821,-.21+i*.022],.047,0x3d4146,10);
  rod(satin,[u,.805,-.223],[u,.846,-.258],.037,0x2e3135,11,.037);
  tube(satin,seq(15).map(t=>[x+s*.148*t,.8,-.277+.018*sin(t*PI)]),.023,0x26292b);
  tube(alloy,seq(15).map(t=>[x+s*.148*t,.819,-.274+.018*sin(t*PI)]),.003,0x6b625a);
  rod(alloy,helmet(.47,s*1.48,.009),helmet(.47,s*1.48,.014),.015,0x988873,10);
  B.cap(satin,circle(12).slice(0,-1).map(a=>add(helmet(.47,s*1.48,.014),0,.014*sin(a),.014*cos(a))),0x403a32);
  tube(satin,seq(17).map(t=>[x+s*(.113+.066*sin(t*2.12)),.714+.128*t,-.275-.031*t]),.019,0x222327);
 }
}

function meshScreen(B,M,corners,nx,ny,deep=-.01){
 // Real, individually recessed hexagons. The bevel alternates highlight and
 // occlusion around each cell, with no alpha masked texture at glancing angles.
 const {grid}=B;
 const [p,q,r,s]=corners;
 const pt=(u,v,d)=>add(interp(interp(p,q,u),interp(s,r,u),v),0,0,d);
 const rx=1/(nx*1.732),ry=1/(ny*1.50),angles=span(PI/6,PI/6+tau,6);
 for(let i=0;i<ny;i++)for(let j=0;j<nx;j++){
  const u=(j+.5+.5*(i%2))/nx,v=(i+.5)/ny;
  if(u>.995)continue;
  grid(M.satin,[[1,0],[.833,.001],[.791,deep]],angles,([k,d],a)=>pt(u+rx*cos(a)*k,v+ry*sin(a)*k,d),([k])=>k===1?0x53585c:k>.8?0x37383c:0x121418);
 }
}

// The lamp mask, aperture and lower body use continuous, rounded rear sections
// so the black tail cavity recedes from the paint instead of floating above it.
function stern(B,M){
 const {grid,rod,quad,tube,extrude}=B,{paint,carbon,alloy,dark,satin,lens,led,diode,chrome}=M;
 const top=body(tail),maxW=top[0];
 const path=seq(62);
 const shape=(u)=>.161*u**4+.016*u**8;
 for(const s of signs){
  const rear=(u,y,d=0)=>{
   const x=flank(tail,y,1)[0]*u;
   return [s*x,y,zAt(tail,x/maxW)+d*(1-smooth((u-.9)/.1))];
  };
  const ridge=u=>.829-.079*u**5;
  const cut=u=>.526+.068*u**3;
  // Rounded trailing lip with a hollow return.
  grid(paint,seq(44),[0,.24,.56,.82,.94,1],(u,t)=>{
   const p=roofSkin(tail,u,s),x=abs(p[0])/maxW;
   const q=rear(x,ridge(x));
   return add(interp(p,q,t),s*.008*sin(PI*t)*x,0,.016*sin(PI*t)*(1-.76*x**3));
  },white,null,{transverse:true});
  grid(paint,path,[0,.16,1],(u,t)=>rear(u,ridge(u)-.012*t,-.089*t),(u,t)=>tone(1-.84*t));
  grid(dark,path,[0,.5,1],(u,t)=>rear(u,mix(ridge(u),cut(u)-.04,t),-.091),0x08090a);
  // Faceted side returns around the outer corners.
  grid(paint,seq(15),seq(8),(t,k)=>{
   const u=1-k*(.032+.058*t);
   return rear(u,mix(ridge(u),cut(u),t),-.081*k);
  },(t,k)=>tone(1-.64*k));
  const lampY=x=>.766+.018*smooth((x-.17)/.48)-.038*x**5;
  const lamp=(x,h=0,d=0)=>[s*x,lampY(x)+h,2.282-shape(x/maxW)+d];
  const lampPath=span(0,.926,68);
  grid(lens,lampPath,[[.048,-.054],[.04,-.012],[.034,-.003],[-.032,-.003],[-.041,-.01],[-.047,-.053]],(x,[h,d])=>lamp(x,h,d),0x280810);
  // Dual-depth light guide. Recessed ruby facets catch daylight behind
  // a continuous smoked lens. The inner emitter is linked to the brake.
  grid(M.glass,lampPath,[[.044,-.011],[.037,.006],[.012,.012],[-.016,.012],[-.039,.006],[-.044,-.012]],(x,[h,d])=>lamp(x,h,d));
  grid(led,lampPath,[-.009,.009],(x,h)=>lamp(x,h,.004),0xd6585a);
  grid(diode,lampPath,[-.003,.003],(x,h)=>lamp(x,h,.005));
  tube(alloy,lampPath.map(x=>lamp(x,.036,-.0008)),.0026,0x715850,5);
  tube(satin,lampPath.map(x=>lamp(x,.017,.0019)),.0024,0x331219,5);
  for(let i=0;i<28;i++){
   const x=.313+.0215*i;
   const prism=(q,r,h)=>lamp(x+q*.018+.006*r,-.016-.014*r,h);
   grid(lens,[0,1],[0,.51,1],(r,q)=>prism(q,r,.001+.003*sin(PI*q)),0x911122);
   grid(led,[.03,.68],[.08,.95],(r,q)=>prism(q,r,.0044),0xa3282e);
  }
  for(let k=0;k<3;k++){
   const beam=(t,v)=>lamp(.827-k*.091-.063*t+(.028-.011*t)*v,-.026-t*(.066+.007*k),.002);
   grid(lens,[0,1],[-.32,1.34],beam,0x370408);
   grid(led,[0,1],[0,1],(t,v)=>add(beam(t,v),0,0,.003),0xd55760);
   grid(diode,[0,1],[.33,.54],(t,v)=>add(beam(t,v),0,0,.0043));
   grid(alloy,[0,1],[-.32,-.201],(t,v)=>add(beam(t,v),0,0,.001),0x756b6e);
   for(let j=0;j<5;j++)grid(led,[0,1],[.59,1],(t,v)=>add(beam(.045+.2*j+.117*t,v),0,0,.0033));
  }
  const grilleP=(x,y,d)=>[s*x,y,2.235-shape(x)+d];
  for(let j=0;j<6;j++){
   const start=.15*j,end=.15*(j+1);
   const line=(x,t)=>grilleP(x,mix(.537+.063*x*x,.719,t),0);
   meshScreen(B,M,[line(start,0),line(end,0),line(end,1),line(start,1)],6,6);
  }
  // Body-coloured lower cheeks sweep away from a satin central console.
  const low=u=>.31+.107*smooth((u-.5)/.35)-.143*u**8;
  grid(paint,path,seq(17),(u,t)=>{
   const y=mix(cut(u),.146,t);
   return rear(u,y,-.063+.047*sin(t*PI*1.18)-.015*u*u);
  },(u,t)=>tone(.943-.61*smooth(t/.74)));
  grid(paint,path,[0,.035,.225,.86,1],(u,t)=>rear(u,cut(u)-.01*(1-t),mix(-.087,-.061,t)),(u,t)=>tone(.22+.78*t));
  const bumper=(u,t)=>{
   const y=mix(.59-.043*smooth((u-.22)/.12)-.104*smooth((u-.542)/.13)-.187*smooth((u-.765)/.235),.126,t);
   return rear(u,y,-.021+.035*sin(PI*t)-.054*t);
  };
  grid(carbon,path,seq(15),bumper);
  tube(satin,path.map(u=>bumper(u,0)),.009,0x1c2024);
  grid(paint,span(.319,.937,48),seq(8),(u,t)=>{
   const y=mix(.357+.075*smooth((u-.528)/.18)-.109*u**11,.539+.032*u*u,t);
   return rear(u,y,.001+.018*sin(PI*t));
  },(u,t)=>tone(.52+.48*smooth(t)));
  // Close the diffuser returns against the carbon side sponsons.
  grid(carbon,seq(9),seq(5),(k,t)=>rear(.91+.09*k,mix(.173,.086+.026*k,t),-.022-.046*t));
  // Short outboard rear reflectors and vertical diffuser vents.
  grid(lens,span(.675,.873,18),[0,1],(x,t)=>rear(x,.46+.025*t+.004*x*x,.023),0x7b0710);
  grid(led,span(.69,.859,18),[0,1],(x,t)=>rear(x,.467+.006*t+.004*x*x,.025),0x751418);
  const flankPath=[[.859,.394],[.911,.432],[.967,.236],[.93,.195]];
  const p=flankPath.map(([u,y])=>rear(u,y,.02));
  quad(satin,...p,0x0d1013);
  // Multi-piece titanium exhaust tips, heat tint and acoustic perforations.
  const outlet=(a,r,d)=>[s*(.425+cos(a)*r),.446+sin(a)*r*.912,2.336+d-.16*r*sin(a)];
  const ring=(mat,coords,col,n=44)=>grid(mat,coords,circle(n),([r,d],a)=>outlet(a,r,d),col,null,{wrapU:true});
  ring(dark,[[.151,-.178],[.133,-.013],[.118,.012],[.094,.009]],0x0b0b0d);
  ring(carbon,[[.129,-.043],[.128,.009],[.12,.016],[.109,.013]],white);
  ring(chrome,[[.108,-.039],[.106,.03],[.099,.039],[.093,.041],[.087,.036],[.085,.029]],([r,d])=>r<.102?0xe3d1b7:d>0?0xb3accb:0x422c49);
  ring(dark,[[.086,.034],[.079,.017],[.0001,.014]],0x030407);
  ring(M.line,[[.067,.024],[.001,.024]],0x13151a);
  ring(alloy,[[.076,.019],[.073,.022],[.068,.023],[.064,.017]],0x423c3a);
  for(let i=0;i<28;i++){
   const a=tau*i/28;
   grid(satin,[[.086,.023],[.079,.018]],span(a,a+.084,2),([r,d],k)=>outlet(k,r,d),0x464346);
  }
  // Diffuser tray, stepped fins and stone guard.
  const diff=(u,t)=>rear(.96*u,mix(low(u),.095+.027*u*u,t),.024+.041*sin(PI*t)-.095*t);
  grid(carbon,path,seq(10),diff);
  tube(alloy,path.map(u=>diff(u,0)),.007,0x777a7e);
  tube(alloy,path.map(u=>diff(u,.92)),.0035,0x606368);
  for(let i=0;i<7;i++){
   const t=i*.12+.088;
   const top=diff(t,.142);
   rod(chrome,top,add(top,0,0,.005),.005,0xb2b3b4,6);
  }
  for(const i of [.12,.263,.572,.697,.829,.929]){
   const p=diff(i,0),q=diff(i,1),b=add(q,s*.026,-.019,.105),a=add(p,0,-.01,.038);
   const edge=[p,a,add(a,s*.008,-.04,.018),b,add(q,0,0,-.34)];
   extrude(carbon,edge,[-s*.014,0,0]);
   rod(alloy,add(a,s*.008,-.04,.018),b,.0031,0xa6a6a7,6);
  }
 }
}

function bow(B,M){
 const {grid,tube}=B;
 const {paint,carbon,satin,alloy,dark}=M;
 for(const s of signs){
  const front=(u,y,d=0)=>{
   const x=flank(nose,y,1)[0]*u;
   return [s*x,y,zAt(nose,x/body(nose)[0])-d*(1-.94*u**7)];
  };
  const cut=u=>.396+.039*u**2-.062*u**12;
  grid(paint,seq(58),seq(22),(u,t)=>{
   const p=roofSkin(nose,u,s),q=front(abs(p[0])/body(nose)[0],cut(abs(p[0])/body(nose)[0]));
   const back=roofSkin(nose+.043,u,s);
   const handle=interp(p,back,-1.17),bottom=add(q,0,.021,-.036);
   const a=interp(p,handle,t),b=interp(handle,bottom,t),c=interp(bottom,q,t);
   const pt=interp(interp(a,b,t),interp(b,c,t),t);
   const rim=front(abs(p[0])/body(nose)[0],pt[1]);
   return interp(pt,rim,smooth((u-.81)/.19));
  },white,null,{transverse:true});
  // Two raised swept strokes form the crest in the upper nose.
  grid(M.chrome,seq(4),seq(9),(t,k)=>front(.007+.041*k+.012*t,.356-.056*k,.019),0xe1d6b5);
  grid(satin,seq(4),seq(9),(t,k)=>front(.0001+.041*k+.025*t,.363-.071*k,.015),0x202326);
  grid(dark,seq(46),seq(12),(u,t)=>front(u,mix(cut(u),.127,t),-.045),0x0b0c0f);
  grid(paint,seq(36),[0,1],(u,t)=>front(u,cut(u)-.014*t,-.048*t),(_,t)=>tone(1-t*.72));
  const cheek=(t,r)=>{
   const u=.445+.172*t+.053*r-.031*sin(PI*t);
   return front(u,mix(cut(u)+.007,.151,t),.014*sin(PI*t));
  };
  grid(paint,seq(27),seq(7),cheek);
  for(const e of [0,1])grid(paint,seq(27),seq(4),(t,r)=>add(cheek(t,e),0,0,.069*r),(_,r)=>tone(1-.84*r));
  {
   const frame=(t,r)=>{
    const u=.825+.031*t,y=mix(cut(u),.15,t);
    return front(u,y,.021*sin(PI*t)-.067*r);
   };
   grid(paint,seq(20),seq(4),frame,(_,r)=>tone(1-.84*r));
  }
  for(let j=0;j<3;j++){
   const cell=(t,k)=>front(t*(.433+.183*k),mix(.388,.175,k),-.029);
   const p=j/3,q=(j+1)/3;
   meshScreen(B,M,[cell(p,0),cell(q,0),cell(q,1),cell(p,1)],5,7,.012);
  }
  grid(paint,seq(19),seq(9),(t,r)=>{
   const u=mix(.825+.031*t,1,r);
   return front(u,mix(cut(u),.136,t),.021*sin(PI*t));
  });
  grid(carbon,seq(39),seq(8),(u,t)=>front(u,.161+.026*u**3-.068*t,.037+.036*sin(PI*t)));
  tube(paint,seq(45).map(u=>front(u,.156+.024*u**3,.049)),.0053);
  for(let i=0;i<6;i++){
   const h=.178+.036*i;
   grid(dark,[[0,-.027],[.001,.004],[.007,.004],[.007,-.027]],seq(19),([dy,d],r)=>front((.59-.029*i)*r,h+dy,d),0x313034);
  }
  for(let i=0;i<3;i++){
   const slat=(v,r)=>{
    const [h,d]=v,u=.607-.041*i+r*(.256+.027*i);
    return front(u,.194+.067*i+.023*r+h,d-.049*(2*r-1)**6);
   };
   grid(dark,[[0,-.034],[.002,.016],[.009,.021],[.015,.016],[.023,-.037]],seq(22),slat,0x1d1e22);
   grid(dark,[[.005,.021],[.009,.022]],seq(21),slat,0x282a2c);
  }
  for(const x of [.126,.274,.399])grid(satin,[0,1],seq(4),(t,k)=>front(x+.004*t,.168+.218*k,.003),0x52565a);
 }
}
function wing(B,M){
 const {grid,extrude,rod}=B;
 const wingCross=spline([[0,-.158,-.021],[.10,-.137,-.002],[.26,-.043,.003],[.42,.096,.019],[.53,.145,.034],[.64,.116,.013],[.81,-.021,-.03],[.94,-.133,-.039],[1,-.158,-.021]]);
 const blade=(s,u,t)=>{
  const [z,y]=wingCross(t);
  return [s*1.004*u,1.043+.035*u**3+y,2.022+z+.092*u**2];
 };
 for(const s of signs){
  grid(M.carbon,seq(32),seq(32),(u,t)=>blade(s,u,t),white,null,{wrapU:true});
  grid(M.satin,seq(32),[.49,.551],(u,t)=>add(blade(s,u,t),0,.001,0),0x787e84);
  const fin=[[1.053,1.942],[1.119,2.101],[1.147,2.245],[1.117,2.308],[1.04,2.295],[.996,2.19],[.993,2.054]].map(([y,z])=>[s*1.006,y,z]);
  extrude(M.carbon,fin,[-s*.014,0,0]);
  // A milled recess and two shaped fasteners in the endplate.
  B.tube(M.satin,[fin[0],fin[1],fin[2],fin[3]].map(p=>add(p,s*.001,-.001)),.00265,0x6d7176,6);
  B.tube(M.paint,[fin[1],fin[2],fin[3]].map(p=>add(p,s*.002,-.009,-.004)),.00285);
  const mark=(x,y)=>[s*1.007,y,x];
  B.quad(M.alloy,mark(2.103,1.042),mark(2.131,1.091),mark(2.137,1.082),mark(2.118,1.042),0xe8d6b8);
  B.quad(M.alloy,mark(2.131,1.091),mark(2.16,1.042),mark(2.145,1.042),mark(2.124,1.08),0xe8d6b8);
  for(const [y,z] of [[1.04,2.068],[1.052,2.199]]){
   rod(M.chrome,[s*1.005,y,z],[s*1.009,y,z],.0072,0xb5b0ac,7);
  }
  const plate=(coords,x=.377)=>coords.map(([z,y])=>[s*x,y,z]);
  // Twin aerofoil uprights with an actual radiused lightening slot.
  const leg=(t,u,k=0)=>[s*(.377+.038*k),mix(.794,1.045,t),1.79+.248*t+u*(.112-.03*t)];
  for(const v of [0,1]){
   grid(M.carbon,seq(14),[0,1],(t,u)=>leg(t,v,u));
   for(const r of [0,1]){
    const rim=t=>.5+(r-.5)*.54*sqrt(sat(1-((t-.515)/.353)**8));
    grid(M.carbon,seq(24),[0,1],(t,k)=>leg(t,mix(rim(t),r,k),v));
    if(!v)grid(M.satin,span(.162,.868,17),[0,1],(t,k)=>leg(t,rim(t),k),0x424349);
   }
   B.tube(M.satin,seq(5).map(t=>leg(t,1,v)),.0025,0x6a6663);
  }
  extrude(M.alloy,plate([[1.762,.799],[1.932,.794],[1.96,.813],[1.79,.819]],.361),[s*.071,0,0],0x3a3b40);
  // A recessed high stop lamp under the centre of the aerofoil.
  const stop=(u,t,d=0)=>[s*.201*u,1.014+t*.023+.006*u,2.089+d+.018*u*u];
  grid(M.lens,seq(13),[0,1],(u,t)=>stop(u,t),0x300713);
  grid(M.stop,seq(11),[.28,.75],(u,t)=>stop(u*.966,t,.003));
  for(const [y,z] of [[.823,1.866],[.998,2.039]]){
   rod(M.chrome,[s*.413,y,z],[s*.421,y,z],.009,0x979799,10);
  }
 }
}

function wheel(root,M,side,axle){
 const s=side,{x,r,z,tread}=axle;
 const steering=new T.Group(),spin=new T.Group();
 steering.position.set(s*x,r,z);steering.add(spin);root.add(steering);
 const B=builder(spin),{grid,rod}=B;
 const outer=tread*.5,depth=outer-.009;
 const p=(d,k,theta)=>[s*d,k*cos(theta),k*sin(theta)];
 const turn=(m,profile,col,n=60)=>grid(m,profile,circle(n),([d,k],a)=>p(d,k,a),col,null,{wrapU:true});
 const lip=r-.073;
 const treadPath=[[-outer+.038,.01],[-outer+.02,r-.121],[-outer,r-.051],[-outer+.002,r-.024],[-outer+.011,r-.011],[-outer+.024,r-.003],[-outer+.039,r],[outer-.041,r],[outer-.022,r-.003],[outer-.01,r-.011],[outer-.002,r-.024],[outer+.001,r-.042],[outer-.002,r-.062],[outer-.008,lip],[outer-.014,lip-.009]];
 turn(M.rubber,treadPath,([d,k])=>k>r-.005?0x18191d:k<r-.092?0x07090e:0x202127,84);
 for(const radius of [r-.059,r-.053,r-.03]){
  const d=radius>r-.035?outer:outer+.001;
  turn(M.rubber,[[d-.003,radius-.002],[d+.0006,radius],[d-.002,radius+.0018]],0x2b2c31,58);
 }
 for(const a of [0,PI]){
  grid(M.rubberStamp,[0,1],seq(96),(t,u)=>p(outer+.002,r-.055+.028*t,a+s*(.25-u)*PI),white);
 }
 for(const off of [-.081,-.034,.034,.081]){
  turn(M.dark,[[off-.004,r+.0005],[off+.004,r+.0005]],0x050509,52);
 }
 for(let i=0;i<38;i++)for(const side of signs){
  const a=i*tau/38;
  grid(M.dark,[0,1],[-.046*side,.039*side,.087*side],(t,u)=>p(u,r+.0008,a+u*.31*side+t*.008),0x0b0b0f);
 }
 turn(M.alloy,[[depth-.147,lip-.021],[depth-.027,lip-.023],[depth,lip-.017],[depth+.006,lip-.008],[depth+.003,lip],[depth-.006,lip+.002]],0x696a6c,76);
 turn(M.chrome,[[depth+.004,lip-.004],[depth+.005,lip-.009]],0xd3d2cf,84);
 turn(M.dark,[[depth-.089,lip-.02],[depth-.09,.01]],0x090a0d);
 // Cross-drilled brake discs behind the spoke plane.
 const disc=lip-.039;
 turn(M.alloy,[[depth-.069,.053],[depth-.068,disc],[depth-.062,disc],[depth-.062,disc-.008],[depth-.062,.147],[depth-.062,.119],[depth-.062,.117],[depth-.062,.074]],([d,r])=>r<.119?0x454549:r<.121?0x666569:r>disc-.007?0x55565c:0x797878,66);
 for(let j=0;j<7;j++){
  const k=disc-.012-j*.012;
  turn(M.alloy,[[depth-.0615,k-.0007],[depth-.0614,k+.0007]],j%2?0x636468:0xa0a1a2,64);
 }
 for(let j=0;j<10;j++){
  const a=tau*j/10;
  rod(M.chrome,p(depth-.062,.094,a),p(depth-.056,.094,a),.0053,0xb0a396,6);
 }
 for(let i=0;i<36;i++){
  for(let j=0;j<3;j++){
   const k=disc-.017-.024*j,a=i*tau/36+j*.043;
   const row=(t,u)=>p(depth-.0612,k+t*.008,a+u*.043);
   grid(M.dark,[-.5,.5],[-.5,.5],row,0x07090c);
  }
 }
 for(let i=0;i<5;i++){
  const a=i*tau/5;
  // Split forged Y spokes with a machined chamfer on each outside edge.
  for(const d of signs){
   const profile=t=>{
    const radius=mix(.049,lip-.013,t);
    const angle=a+.135*t+.078*d+.174*d*smooth((t-.23)/.77);
    const width=mix(.189,.062,t**.73);
    const x=depth-.021+.025*t+.002*sin(PI*t);
    return {radius,angle,width,x};
   };
   const path=(t,v)=>{
    const {radius,angle,width,x}=profile(t),[k,u]=v;
    return p(x+k,radius,angle+width*u);
   };
   const shape=[[-.028,-1],[-.006,-1],[0,-.76],[.001,-.42],[-.001,-.16],[-.001,.61],[0,.8],[-.006,1],[-.026,1]];
   grid(M.alloy,seq(8),shape,path,(t,[k])=>k<-.01?0x222428:k<0?0x817e78:0x999a9c);
   grid(M.chrome,seq(8),[[-.004,-.981],[.0003,-.692]],path,0xdad8d3);
   grid(M.satin,span(.234,.972,8),[[-.0003,-.166],[-.0003,.571]],path,0x28282b);
  }
  const a2=a+PI*.2;
  rod(M.chrome,p(depth-.018,.047,a2),p(depth-.004,.047,a2),.0078,0xb0aaaa,8);
 }
 turn(M.alloy,[[depth-.076,.07],[depth-.022,.069],[depth-.01,.058],[depth-.015,.003]],0x3d3d42,35);
 turn(M.chrome,[[depth-.014,.036],[depth-.004,.034],[depth-.001,.023]],0xb4a179,12);
 turn(M.satin,[[depth-.002,.024],[depth-.002,.001]],0x26262a,24);
 for(const d of signs){
  const A=(k,u)=>[s*(depth-.001),.014-.026*k,d*(.012*k+.003*u)];
  grid(M.chrome,[0,1],[0,1],A,0xe1af66);
 }
 for(let i=0;i<40;i++){
  const a=tau*i/40;
  grid(M.alloy,[0,1],[-1,1],(t,k)=>p(depth+.006,lip-.015+t*.004,a+k*.006),0x918e88);
 }
 // The brake caliper follows steering but remains fixed to the upright.
 const C=builder(steering),base=z>0?1.47:4.75;
 C.grid(M.satin,span(base-.357,base+.357,17),[[depth-.074,disc+.005],[depth-.046,disc+.009],[depth-.034,disc-.008],[depth-.034,disc-.063],[depth-.061,disc-.082]],(a,[d,k])=>p(d,k,a),0xdd3810);
 C.grid(M.satin,span(base-.245,base+.245,11),[0,1],(a,k)=>p(depth-.033,disc-.062+.048*k,a),0xa31809);
 for(const a of [base-.28,base,base+.28])C.rod(M.chrome,p(depth-.034,disc-.037,a),p(depth-.031,disc-.037,a),.0073,0x858485);
 C.finish();B.finish();
 return (dt,speed,steer,drift)=>{
  spin.rotation.x-=speed*dt/r;
  steering.rotation.y=z<0?-(drift?-.152:.149)*steer:0;
 };
}
function markings(B,M){
 const plate=canvasMap(1024,272,(ctx,w,h)=>{
  ctx.fillStyle='#15171b';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#8f908a';ctx.lineWidth=6;ctx.strokeRect(12,12,w-24,h-24);
  ctx.fillStyle='#fbf4dc';ctx.font='bold 176px Arial';ctx.textAlign='center';ctx.fillText('SOLRUSH',w/2,200,853);
  for(const x of [41,w-41]){ctx.beginPath();ctx.arc(x,h/2,10,0,tau);ctx.fill()}
 });
 const badge=canvasMap(1024,148,(ctx,w,h)=>{
  ctx.fillStyle='#f1efe5';ctx.font='bold italic 112px Arial';ctx.textAlign='center';
  for(let i=0;i<6;i++)ctx.fillText('AURORA'[i],(i+.5)*w/6,114);
 });
 const badgeMat=new T.MeshStandardMaterial({name:'Aurora badge',map:badge,alphaTest:.5,roughness:.31,metalness:.57});
 const plateMat=new T.MeshStandardMaterial({name:'Solrush plate',map:plate,roughness:.39,metalness:.18});
 B.extrude(M.satin,[[-.224,.51,2.309],[.224,.51,2.309],[.224,.376,2.309],[-.224,.376,2.309]],[0,0,.045],0x15161e);
 const slab=(m,w,y,h,z)=>B.grid(m,[0,1],[0,1],(t,r)=>[w*(r-.5),y+(t-.5)*h,z]);
 slab(plateMat,.423,.443,.116,2.355);
 slab(badgeMat,.321,.658,.046,2.255);
}
function ground(root){
 const map=canvasMap(256,512,(c,w,h)=>{
  const pixels=c.createImageData(w,h);
  for(let i=0;i<w*h;i++){
   const x=abs((i%w+.5)/w*2-1),z=abs((Math.floor(i/w)+.5)/h*2-1);
   const d=(x**6+z**6)**(1/6);
   const body=1-smooth((d-.463)/.52);
   const contact=exp(-(((x-.492)*11)**2+((z-.432)*12)**2));
   pixels.data.set([255,255,255,Math.round(255*sat(.89*body+.59*contact))],i*4);
  }
  c.putImageData(pixels,0,0);
 });
 const shadow=new T.Mesh(new T.PlaneGeometry(3.31,6.4),new T.MeshBasicMaterial({name:'Contact occlusion',color:0x010204,map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}));
 shadow.rotation.x=-PI/2;shadow.position.y=.014;shadow.renderOrder=1;root.add(shadow);
}
export function makeCar({color=0xff4213}={}){
 const root=new T.Group();root.name='AURORA V12';
 const B=builder(root),M=finishes(color);
 bodywork(B,M);cabin(B,M);saloon(B,M);bow(B,M);stern(B,M);wing(B,M);markings(B,M);B.finish();
 const wheels=signs.flatMap(s=>axles.map(a=>wheel(root,M,s,a)));
 ground(root);
 root.userData.paint=M.paint;root.userData.glass=M.glass;
 root.userData.update=(dt,{speed=0,steer=0,brake=false,drift=false}={})=>{
  M.led.color.setRGB(brake?7.8:4.2,brake ? .013 : .003,.033);
  M.stop.color.setRGB(brake?8.1:.04,brake ? .058 : .001,brake ? .083 : .003);
  M.diode.color.setRGB(brake?10:5.5,brake ? .38 : .045,brake ? .24 : .079);
  for(const tick of wheels)tick(dt,speed,steer,drift);
 };
 return root;
}
