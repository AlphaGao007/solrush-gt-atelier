import * as T from 'three';

// Metres. A section is built once in world space and batched by finish, so
// bridge cable count, individual barriers and wall seams don't imply draw calls.
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), UP=v(0,1,0);
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const mix=(x,y,t)=>x+(y-x)*t;
const paints=new Map();
function paint(c){
 if(typeof c!=='number')return c;
 if(!paints.has(c))paints.set(c,new T.Color(c));
 return paints.get(c);
}
const value=(c,k)=>paint(c).clone().multiplyScalar(k);
const warm=value(0xffd399,4.3), amber=value(0xff761c,3.4),white=value(0xffedcf,3.3);
const red=value(0xff2105,4.4),green=value(0x17ffa7,3.3);

function surfaceMap(isSteel){
 // Periodic mill streaks, patchy aggregate, tiny pores and rain streaking.
 const n=isSteel?256:512,rgba=new Uint8Array(n*n*4);
 let key=isSteel?998:671;
 const rand=()=>((key=Math.imul(1664525,key)+1013904223>>>0)/4294967296);
 const seeds=Float32Array.from({length:n*n},rand);
 const at=(x,y)=>seeds[(y%n)*n+(x%n)];
 function noise(x,y,a,b=a){
  const u=x*a/n,w=y*b/n,i=u|0,j=w|0,tx=u-i,ty=w-j,g=(dx,dy)=>at((i+dx)%a,(j+dy)%b);
  return mix(mix(g(0,0),g(1,0),tx),mix(g(0,1),g(1,1),tx),ty);
 }
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=4*(n*y+x);
  let light;
  if(isSteel){
   light=180+noise(x,y,6,100)*25+at(0,y)*18+at(x,y)*33;
  }else{
   const marble=30*noise(x,y,4)+20*noise(x,y,13)+18*noise(x,y,47);
   const stain=noise(x,y,110,6)*22+noise(x,y,480,5)*10;
   const grain=46*at(x,y)+(at(x,y)<.032?-49:0);
   light=130+marble+stain+grain;
   if(x<2||y<2)light*=.63;
   if(y===2||x===2)light*=1.13;
   const u=x%256,d=y%256;
   if((Math.min(u,256-u)-24)**2+(Math.min(d,256-d)-30)**2<15)light*=.66;
  }
  rgba[i]=rgba[i+1]=rgba[i+2]=clamp(light,0,255);rgba[i+3]=255;
 }
 const tex=new T.DataTexture(rgba,n,n);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
 tex.generateMipmaps=true;tex.anisotropy=4;tex.needsUpdate=true;
 return tex;
}

function finishBanner(){
 const c=document.createElement('canvas');c.width=2048;c.height=180;
 const ctx=c.getContext('2d');
 ctx.fillStyle='#151b20';ctx.fillRect(0,0,c.width,c.height);
 ctx.fillStyle='#ff5323';ctx.fillRect(0,0,2048,6);ctx.fillRect(0,174,2048,6);
 ctx.save();ctx.translate(1024,0);ctx.transform(1,0,-.15,1,0,0);
 ctx.fillStyle='#faf8ed';ctx.textAlign='center';ctx.font='900 128px Arial, sans-serif';
 ctx.fillText('SOLRUSH',18,135);
 ctx.restore();
 for(let j=0;j<2;j++)for(let x=0;x<12;x++)for(let y=0;y<4;y++){
  if((x+y)&1)continue;
  ctx.fillStyle='#eeeadd';ctx.fillRect((j?1564:32)+x*38,14+y*38,38,38);
 }
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
 return map;
}

class Batch{
 constructor(){this.pos=[];this.cols=[];this.uv=[];this.idx=[];}
 vertex(p,c,u,w,power=1){
  this.pos.push(p.x,p.y,p.z);this.cols.push(c.r*power,c.g*power,c.b*power);this.uv.push(u,w);
 }
 quad(a,b,c,d,col,u=0,v=0,du=0,dv=0,top=col,first=1,last=1){
  const n=this.pos.length/3;
  if(!du)du=a.distanceTo(b)*.25;
  if(!dv)dv=a.distanceTo(d)*.25;
  const l=paint(col),h=paint(top);
  // Tint along the second axis bakes contact darkening and pools of light.
  this.vertex(a,l,u,v,first);this.vertex(b,l,u+du,v,last);this.vertex(c,h,u+du,v+dv,last);this.vertex(d,h,u,v+dv,first);
  this.idx.push(n,n+1,n+2,n,n+2,n+3);
 }
 triangle(a,b,c,col){
  const n=this.pos.length/3,rgb=paint(col);
  this.vertex(a,rgb,0,0);this.vertex(b,rgb,1,0);this.vertex(c,rgb,.5,1);
  this.idx.push(n,n+1,n+2);
 }
 span(a,b,w,h,col,axis=UP,w2=w,h2=h){
  // Extruded rectangular beam. The projection of axis defines its height.
  const along=b.clone().sub(a).normalize(),x=v().crossVectors(along,axis);
  if(x.lengthSq()<.0001)x.set(1,0,0);else x.normalize();
  const y=v().crossVectors(x,along).normalize();
  const point=(o,q,r)=>o.clone().addScaledVector(x,q*.5).addScaledVector(y,r*.5);
  const l=point(a,-w,-h),r=point(a,w,-h),u=point(a,w,h),t=point(a,-w,h);
  const L=point(b,-w2,-h2),R=point(b,w2,-h2),U=point(b,w2,h2),T=point(b,-w2,h2);
  this.quad(l,r,u,t,col);this.quad(R,L,T,U,col);
  this.quad(l,L,R,r,col);this.quad(t,u,U,T,col);
  this.quad(l,t,T,L,col);this.quad(r,R,U,u,col);
 }
 tube(a,b,r,col,sides=6,rEnd=r){
  const axis=b.clone().sub(a).normalize(),u=v().crossVectors(axis,Math.abs(axis.y)>.93?v(1,0,0):UP).normalize(),w=v().crossVectors(axis,u);
  let lastA,lastB;
  for(let k=0;k<=sides;k++){
   const angle=k*Math.PI*2/sides,dir=u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(w,Math.sin(angle));
   const A=a.clone().addScaledVector(dir,r),B=b.clone().addScaledVector(dir,rEnd);
   if(k)this.quad(lastA,A,B,lastB,col);
   lastA=A;lastB=B;
  }
 }
 disc(p,x,y,r,col,n=8){
  let last;
  for(let i=0;i<=n;i++){
   const a=i*Math.PI*2/n,next=p.clone().addScaledVector(x,Math.cos(a)*r).addScaledVector(y,Math.sin(a)*r);
   if(i)this.triangle(p,last,next,col);
   last=next;
  }
 }
 geometry(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(this.cols,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
  g.setIndex(this.idx);g.computeVertexNormals();g.computeBoundingSphere();return g;
 }
}

// Local forward +z follows increasing station. Keep poles vertical on gradients.
function frame(track,s){
 const {p,r,t}=track.pose(s,0,0);
 const X=r.clone().setY(0).normalize(),Z=t.clone().setY(0).normalize();
 const point=(x,h,z=0)=>{const pos=p.clone().addScaledVector(X,x).addScaledVector(Z,z);pos.y+=h;return pos};
 point.R=X;point.F=Z;
 return point;
}
function box(batch,F,x,y,z,w,h,d,c){
 batch.span(F(x,y,z-d*.5),F(x,y,z+d*.5),w,h,c);
}
function strip(B,A,C,x1,h1,x2,h2,c,s=0,e=0,top=c,first=1,last=1){
 B.quad(A(x1,h1),C(x1,h1),C(x2,h2),A(x2,h2),c,s*.2,h1*.3,(e-s)*.2,0,top,first,last);
}

function delineator(core,light,F,d,bridge){
 const x=d*6.69,y=bridge?1.22:1.118;
 box(core,F,x,y-.175,0,.103,.43,.082,0xe5e2d6);
 box(core,F,x,y-.043,-.043,.105,.177,.009,0x12181d);
 box(light,F,x,y-.049,-.051,.067,.105,.011,d>0?value(0xff5821,1.28):value(0xfff5d7,1.22));
}
function chevron(B,F,d){
 const x=7.12*d,y=1.68;
 const post=F(x,y),dir=F.R.clone().multiplyScalar(-d*.83).addScaledVector(F.F,.56);
 const orient=F.F.clone().multiplyScalar(-.83).addScaledVector(F.R,-d*.56);
 const q=(a,b,o=0)=>post.clone().addScaledVector(dir,a).addScaledVector(UP,b).addScaledVector(orient,.054+o);
 B.tube(F(x,0),F(x,2.04),.05,0x8c8e88);
 B.quad(q(-.55,-.64),q(.55,-.64),q(.55,.64),q(-.55,.64),0x393437);
 B.quad(q(-.53,-.62,.01),q(.53,-.62,.01),q(.53,.62,.01),q(-.53,.62,.01),value(0xffcd49,2.18));
 B.quad(q(-.458,-.557,.02),q(-.03,-.557,.02),q(.462,0,.02),q(.035,0,.02),0x131821);
 B.quad(q(.035,0,.02),q(.462,0,.02),q(-.03,.557,.02),q(-.458,.557,.02),0x131821);
}

function roadLight(B,L,F,d,bridge){
 const x=7.14*d,H=bridge?10.1:8.6,bend=bridge?1.06:.22;
 const start=F(x,0),elbow=F(x-bend*d,H-1.52),end=F(x-2.8*d,H);
 B.tube(start,elbow,.107,0x4a5257,9,.062);
 B.tube(elbow,end,.069,0x535f60,9,.051);
 B.tube(start,F(x,.85),.16,0x444746,9,.13);
 B.span(F(x-bend*(H-2.7)/(H-1.52)*d,H-2.7),F(x-mix(bend,2.8,.546)*d,H-.69),.041,.062,0x565f5d);
 box(B,F,x-3.13*d,H,0,1.15,.128,.36,0x22292c);
 box(L,F,x-3.11*d,H-.075,0,1.04,.05,.283,warm);
 box(B,F,x,.08,0,.52,.18,.58,0x8b8881);
}
function warning(B,F,d,dir){
 const x=d*7.14,y=2.2;
 B.tube(F(x,0),F(x,y+.12),.042,0x989a90);
 const P=(u,v,z=-.057)=>F(x+u,y+v,z);
 B.triangle(P(-.72,-.53),P(.72,-.53),P(0,.72),value(0xe52f0b,2.14));
 B.triangle(P(-.55,-.42,-.069),P(.55,-.42,-.069),P(0,.535,-.069),value(0xeee8d8,1.53));
 B.quad(P(-.045,-.32,-.079),P(.045,-.32,-.079),P(.045,.018,-.079),P(-.045,.018,-.079),0x191b1d);
 B.quad(P(-dir*.045,-.016,-.079),P(dir*.045,-.016,-.079),P(dir*.233,.104,-.079),P(dir*.124,.14,-.079),0x191b1d);
 B.quad(P(dir*.124,.14,-.079),P(dir*.233,.104,-.079),P(dir*.15,.26,-.079),P(dir*.065,.26,-.079),0x191b1d);
}
function shoulder(track,state,start,end,zone){
 const B=new Batch(),L=new Batch(),K=new Batch(),D=new Batch();
 const bridge=zone==='bridge';
 // A rolled W section, with turned-back edges and an unlit underside.
 const edge=[[6.585,.346],[6.49,.382],[6.471,.424],[6.54,.526],[6.478,.624],[6.476,.667],[6.592,.715]];
 const finish=[0x77766d,0xb8b6ab,0xd0d0c9,0x9d9f9f,0xc1c3bf,0xe0e2db];
 const n=Math.ceil((end-start)/2.2);
 let F=frame(track,start);
 for(let i=1;i<=n;i++){
  const a=mix(start,end,(i-1)/n),b=mix(start,end,i/n);
  const N=frame(track,b);
  for(const d of [-1,1]){
   for(let k=0;k<edge.length-1;k++){
    const [x,y]=edge[k],[X,Y]=edge[k+1];
    strip(B,F,N,d*x,y,d*X,Y,finish[k],a,b);
   }
   strip(K,F,N,6.18*d,-.115,6.18*d,.074,0x888780,a,b,0xd5d0c1);
   strip(K,F,N,6.18*d,.074,6.231*d,.112,0xd0cabc,a,b);
   strip(K,F,N,6.231*d,.112,(bridge?8:6.93)*d,.112,0x99968d,a,b);
   if(bridge){
    strip(B,F,N,6.69*d,.934,6.69*d,1.008,0x858885,a,b);
    strip(B,F,N,6.69*d,1.008,6.84*d,1.008,0xced2cc,a,b);
   }
  }
  F=N;
 }
 for(let s=Math.ceil(start/3.5)*3.5;s<end;s+=3.5){
  const A=frame(track,s);
  for(const d of [-1,1]){
   const h=bridge?1.01:.743;
   box(B,A,d*6.672,(h-.02)*.5,0,.129,h+.04,.116,0x666a6b);
   box(B,A,d*6.581,.526,0,.105,.166,.191,0x545b5f);
   box(D,A,d*6.663,h,0,.15,.018,.144,0xc4c3b9);
   for(const z of [-.057,.057]){
    D.disc(A(6.523*d,.526,z),A.F,UP,.028,0x393f45,7);
    D.disc(A(6.512*d,.526,z),A.F,UP,.02,0xd1d2c8,6);
   }
   if((s/3.5)%4===0)delineator(B,L,A,d,bridge);
  }
 }
 for(let s=Math.ceil(start/15)*15;s<end;s+=15){
  const curve=track.at(s).k;
  if(Math.abs(curve)>.0057&&!bridge&&s>61&&s<track.length-50)chevron(B,frame(track,s),-Math.sign(curve));
 }
 if(!bridge)for(let s=Math.ceil(start/12)*12;s<end;s+=12){
  const ahead=track.at(s+58).k;
  if(Math.abs(ahead)>.0082&&Math.abs(track.at(s+46).k)<=.0082&&Math.abs(track.at(s).k)<.004&&s>60&&s<track.length-75){
   warning(B,frame(track,s),1,Math.sign(ahead));
  }
 }
 for(let s=Math.ceil((start-14)/48)*48+14;s<end;s+=48){
  if(!bridge&&(s>=track.length-94||s>80&&s<=183)){
   for(const d of [-1,1])roadLight(B,L,frame(track,s),d,bridge);
  }
 }
 state.add(B,'steel',start,end,620,'W-beam');
 state.add(K,'precast',start,end,670,'Shoulders');
 state.add(D,'steel',start,end,75,'Fasteners',false);
 state.add(L,'emit',start,end,420,'Catseyes',false);
}

function bridge(track,state,start,end){
 const steel=new Batch(),pylons=new Batch(),lights=new Batch(),stays=new Batch();
 const stayPoints=[];
 const length=end-start;
 const ivory=0xe4ddcb,alloy=0x50585a,accent=0xb5371e;
 const anchors=[start+length*.258,start+length*.742];
 const segments=Math.ceil(length/4);
 let last=frame(track,start);
 for(let i=1;i<=segments;i++){
  const s=mix(start,end,i/segments),F=frame(track,s);
  for(const d of [-1,1]){
   strip(pylons,last,F,d*8,.11,d*8,-.53,0xd2ccbc,s-4,s);
   strip(steel,last,F,d*8,-.49,d*7.92,-.68,accent,s-4,s);
   strip(steel,last,F,d*7.92,-.68,d*5.45,-2.16,0x465055,s-4,s);
   strip(steel,last,F,d*5.45,-2.16,d*5.45,-2.55,0x2e373c,s-4,s);
   if(i%3===1)steel.span(F(7.94*d,-.62),F(5.4*d,-2.46),.29,.28,alloy);
  }
  strip(pylons,last,F,5.52,-2.56,-5.52,-2.56,0x485254,s-4,s);
  last=F;
 }
 for(let j=0;j<2;j++){
  const s=anchors[j],F=frame(track,s),sea=-track.at(s).p.y;
  box(pylons,F,0,sea+.5,0,29,4.6,14,0x777a75);
  box(pylons,F,0,sea+2.8,0,28.8,.59,13.8,0x999489);
  box(pylons,F,0,-3.16,0,24.6,3.1,8.28,0xafa99d);
  for(const d of [-1,1]){
   const x=10.57*d;
   box(pylons,F,x,sea*.5,0,4.32,-sea+7,8.7,0xb2ad9f);
   // Splayed pier legs converge above the carriageway. A shadow joint
   // delineates the load-bearing faceted spine from its tapered fairing.
   const f=(y,z=0,dx=0)=>F(d*(10.57-8.95*clamp((y-3)/44)+dx),y,z);
   pylons.span(f(2.72),f(47),4.34,8.78,ivory,F.F,2.61,6.12);
   pylons.span(f(46.89),f(75.1),2.62,6.13,ivory,F.F,2.14,3.74);
   steel.span(f(2.58,0,-2.16),f(46.98,0,-1.32),.116,4.7,0x787976,F.F,.127,3.12);
   for(const z of [-1,1]){
    steel.span(f(-2,4.37*z),f(3.3,4.37*z),2.05,.148,alloy,F.F);
    steel.span(f(3.18,4.39*z),f(47,3.06*z),2.06,.156,alloy,F.F,1.21,.15);
    steel.span(f(3.19,4.49*z),f(47,3.16*z),1.56,.093,accent,F.F,.89,.1);
    lights.span(f(3.27,4.54*z,-.48),f(46.87,3.22*z,-.28),.056,.05,amber,F.F,.047,.05);
    steel.span(f(46.95,3.09*z),f(75.12,1.87*z),1.22,.17,0x465056,F.F,.98,.13);
    steel.span(f(46.96,3.18*z),f(74.98,1.97*z),.82,.111,accent,F.F,.68,.088);
   }
   box(steel,F,d*1.62,75.21,0,2.28,.33,3.85,0x51575a);
   steel.tube(f(75.4),f(78.72),.104,alloy);
   steel.tube(f(75.4,-1),f(76.15,-1),.13,alloy);
   lights.tube(f(76.14,-1),f(76.51,-1),.135,red);
   for(const z of [-1,1]){
    const side=z<0?j===0?start:(start+end)/2:j===0?(start+end)/2:end;
    const reach=Math.abs(side-s)-10;
    for(let n=0;n<13;n++){
     const t=mix(.16,1,n/12),h=49+n*1.91,baseStation=s+z*t*reach;
     const foot=frame(track,baseStation);
     const top=f(h,z*(3-(h-47)*.042)),base=foot(d*7.68,.845);
     // The sag is intentionally very slight under stay tension.
     const delta=base.clone().sub(top);
     const arc=t=>top.clone().addScaledVector(delta,t).addScaledVector(UP,-2.4*t*(1-t));
     for(let k=0;k<28;k++)stayPoints.push(arc(1-k*.394/(h-1)));
     for(let k=0;k<5;k++)stays.tube(arc(k*.2),arc((k+1)*.2),.096,0xcfc8b4,5);
     steel.tube(arc(-.001),arc(.034),.227,0x383e41,7,.177);
     steel.tube(arc(.943),arc(1.001),.165,alloy,9,.239);
     steel.tube(arc(.942),arc(.944),.191,0x9c9d91,9);
     steel.tube(arc(.974),arc(.980),.24,accent,9);
     steel.tube(arc(.981),arc(.982),.251,0x967968,9);
     steel.tube(arc(.995),arc(.998),.29,0x222930,9);
     box(pylons,foot,d*7.68,.407,0,.65,.97,1.72,0xd3cbb7);
     box(steel,foot,d*7.66,.827,0,.71,.142,1.86,0x3f494c);
    }
   }
  }
  for(let i=0;i<5;i++)box(steel,F,0,47.6+6.4*i,0,2.4,.62,1.76,0x333b40);
  pylons.span(F(-4.26,34.55),F(.03,40.12),2.8,1.65,ivory,F.F);
  pylons.span(F(4.26,34.55),F(-.03,40.12),2.8,1.65,ivory,F.F);
  box(steel,F,0,74.5,0,2.88,.74,2,0x465056);
 }
 for(const s of [start+28,end-28]){
  const F=frame(track,s),sea=-track.at(s).p.y;
  for(const d of [-1,1]){
   pylons.span(F(d*4.2,sea-4),F(d*4.2,-2.48),2.2,4.8,0x858581,F.F,2.5,4.8);
   box(pylons,F,d*4.2,sea+.5,0,4,2.6,6.5,0x6e7371);
  }
  box(pylons,F,0,-2.82,0,13.5,1.1,5.45,0xaba899);
 }
 // Keep the complete arms clear of the sloping cables. Project sampled points
 // onto the candidate lamp frame on both sides of the carriageway.
 for(let center=start+31;center<end-10;center+=47){
  for(let n=0;n<=32;n++){
   const s=center+(n%2?1:-1)*Math.ceil(n/2)*.5;
   const F=frame(track,s),base=F(0,0);
   if(stayPoints.some(p=>{
    const x=p.x-base.x,z=p.z-base.z,y=p.y-base.y;
    if(Math.abs(x*F.F.x+z*F.F.z)>.97||y>10.48)return false;
    const offset=Math.abs(x*F.R.x+z*F.R.z);
    const stem=7.14-1.06*clamp(y/8.58);
    return y<=1.1||offset<=stem+.48&&offset>=(y<6.9?stem-.48:3.1);
   }))continue;
   for(const d of [-1,1])roadLight(steel,lights,F,d,true);
   break;
  }
 }
 state.add(pylons,'precast',start,end,1600,'Pass viaduct');
 state.add(steel,'steel',start,end,1500,'Viaduct fascia');
 state.add(stays,'wire',start,end,1350,'Fan stays');
 state.add(lights,'emit',start,end,1300,'Aircraft beacons',false);
}

function jetFan(B,F,x){
 const axis=z=>F(x,6.72,z);
 B.tube(axis(-2.24),axis(2.24),.518,0x717475,18);
 for(const d of [-1,1]){
  B.tube(axis(d*1.81),axis(d*2.28),.554,0x9a9b98,18,.614);
  B.tube(axis(d*2.21),axis(d*2.32),.631,0x3d4043,18);
  B.disc(axis(d*2.333),F.R,UP,.617,0x15181c,18);
  B.tube(axis(d*1.05),axis(d*1.24),.554,0x303638,18);
  for(const u of [-.43,.43])box(B,F,x+u,7.42,d*1.14,.08,.96,.147,0x383835);
 }
 const q=(a,r)=>F(x+Math.cos(a)*r,6.72+Math.sin(a)*r,-2.343);
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4;
  B.quad(q(a,.115),q(a-.28,.518),q(a+.044,.518),q(a+.31,.115),0x494c4c);
 }
 B.disc(axis(-2.366),F.R,UP,.173,0x737269,12);
}

function refuge(B,L,F,d){
 box(B,F,d*6.89,1.35,-.12,.31,2.21,1.33,0x15272a);
 box(B,F,d*6.71,1.35,-.12,.075,1.98,1.02,0x285346);
 box(B,F,d*6.65,1.36,-.12,.076,.093,.86,0x87988a);
 box(B,F,d*6.65,1.91,-.12,.055,.27,.57,0x18272e);
 box(B,F,d*6.82,2.616,0,.952,.591,.168,0x203338);
 // Outward arrows and the open door are legible in a quick peripheral glance.
 const x=d*6.768;
 box(L,F,x,2.616,-.095,.748,.441,.028,value(0x009869,1.34));
 box(L,F,x+.12*d,2.616,-.119,.044,.298,.016,white);
 box(L,F,x+.256*d,2.616,-.119,.126,.298,.016,white);
 box(L,F,x-.16*d,2.616,-.119,.235,.044,.016,white);
 L.triangle(F(x-.075*d,2.51,-.13),F(x+.062*d,2.616,-.13),F(x-.075*d,2.726,-.13),white);
}

// A true swept profile matching the vertical road alignment. Wall cassettes
// and conduits share the same stations, preventing leaks on the bend.
function tunnel(track,state,start,end){
 const concrete=new Batch(),hardware=new Batch(),glow=new Batch();
 const arch=(side,q)=>[7.086*side*Math.cos(q*Math.PI/2),2.3+5.49*Math.sin(q*Math.PI/2)];
 const steps=Math.ceil((end-start)/2);
 const bounce=u=>.39+.53*(1-clamp(Math.min(u-start,end-u)/17))+.108*Math.cos((u-start-2.57)*Math.PI*2/7.8);
 let F=frame(track,start);
 for(let i=1;i<=steps;i++){
  const a=mix(start,end,(i-1)/steps),s=mix(start,end,i/steps),N=frame(track,s);
  const first=bounce(a),last=bounce(s);
  for(const d of [-1,1]){
   strip(concrete,F,N,d*6.18,-.1,d*6.18,.23,0x514a44,a,s,0xb2a692);
   strip(concrete,F,N,d*6.18,.23,d*7.1,.23,0x797263,a,s);
   strip(concrete,F,N,d*7.086,.2,d*7.086,.88,0x232424,a,s,0x968467,first,last);
   strip(concrete,F,N,d*7.086,.88,d*7.086,2.3,0xa2896d,a,s,0xeac494,first,last);
   strip(hardware,F,N,d*7.048,.95,d*7.048,1.28,0xba4d16,a,s);
   strip(glow,F,N,d*7.044,1.31,d*7.044,1.366,value(0xffaa45,1.8),a,s);
   for(let j=0;j<13;j++){
    const [x,y]=arch(d,j/13),[X,Y]=arch(d,(j+1)/13);
    const dim=t=>value(0xb8a289,.87-.65*t+.64*Math.exp(-90*(t-.61)**2));
    concrete.quad(F(x,y),N(x,y),N(X,Y),F(X,Y),dim(j/13),a/4,j/5,(s-a)/4,.2,dim((j+1)/13),first,last);
   }
   for(const q of [.19,.247,.39,.735]){
    const [x,y]=arch(d,q);
    hardware.tube(F(x*.977,y-.09),N(x*.977,y-.09),q<.24?.086:.052,0x242927,5);
   }
   for(const q of [.596,.655]){
    const [x,y]=arch(d,q);
    strip(hardware,F,N,x*.969,y-.175,x*.969-.13*d,y-.152,0x252827,a,s);
   }
  }
  F=N;
 }
 for(let s=start+2.4;s<end-1.8;s+=7.8){
  const F=frame(track,s),close=frame(track,s+.193);
  for(const d of [-1,1]){
   // Narrow ribs cast small shadows on adjoining wall panels.
   hardware.span(F(d*7.025,.18),F(d*7.025,2.31),.068,.19,0x5b5751,F.F);
   for(let j=0;j<16;j++){
    const [x,y]=arch(d,j/16),[u,w]=arch(d,(j+1)/16);
    hardware.quad(F(x*.988,y-.055),close(x*.988,y-.055),close(u*.988,w-.055),F(u*.988,w-.055),0x444340);
   }
   box(hardware,F,d*4.02,6.545,.17,.43,.22,5.87,0x262d31);
   box(glow,F,d*4.02,6.408,.17,.342,.072,5.59,value(0xffbc6f,4.4));
   box(hardware,F,d*6.374,4.1,0,.21,.42,.7,0x202325);
   box(glow,F,d*6.27,4.038,0,.15,.202,.61,white);
   box(glow,F,d*6.47,.276,0,.132,.072,.147,amber);
   if((Math.round((s-start-2.4)/7.8)+1)%6===0){
    refuge(hardware,glow,F,d);
   }
  }
 }
 for(let s=start+46;s<end-22;s+=78){
  const F=frame(track,s);
  for(const x of [-.84,.84])jetFan(hardware,F,x);
 }
 for(const [s,z] of [[start,-1],[end,1]]){
  const F=frame(track,s);
  // Concrete annulus with recessed soffit and rust-coloured steel lining.
  for(const d of [-1,1]){
   box(concrete,F,d*8.713,1.064,0,3.59,2.472,2.78,0x9b9a91);
   hardware.span(F(6.54*d,.527,.02*z),F(6.972*d,.527,-1.08*z),.146,.352,0xaba79a);
   box(concrete,F,d*9.68,6.31,0,1.67,8.18,2.78,0xb8b6ac);
   box(hardware,F,d*8.17,6.42,z*1.47,.284,6.19,.31,0x4b5155);
   box(glow,F,d*8.17,6.42,z*1.643,.075,5.52,.081,amber);
   for(let i=0;i<22;i++){
    const [x,y]=arch(d,i/22),[xx,yy]=arch(d,(i+1)/22);
    const P=(a,b,depth,scale)=>F(a*scale,2.3+(b-2.3)*scale,z*depth);
    const A=P(x,y,1.4,.976),B=P(xx,yy,1.4,.976),C=P(xx,yy,1.4,1.19),D=P(x,y,1.4,1.19);
    concrete.quad(A,B,C,D,0xc1c0b8);
    const I=P(x,y,-.21,.976),J=P(xx,yy,-.21,.976);
    concrete.quad(A,I,J,B,0x6e706e);
    hardware.quad(I,P(x,y,-.53,1.012),P(xx,yy,-.53,1.012),J,0x454949);
    const U=F(8.91*d,D.y-F(0,0).y,z*1.39),W=F(8.91*d,C.y-F(0,0).y,z*1.39);
    concrete.quad(D,C,W,U,0xb9b5ab);
    hardware.quad(P(x,y,1.419,1.02),P(xx,yy,1.419,1.02),P(xx,yy,1.419,1.089),P(x,y,1.419,1.089),0x353a3b);
    glow.quad(P(x,y,1.436,1.045),P(xx,yy,1.436,1.045),P(xx,yy,1.436,1.058),P(x,y,1.436,1.058),warm);
   }
   box(hardware,F,d*7.47,1.13,z*1.45,.46,2.38,.14,0x343839);
   box(glow,F,d*7.47,1.13,z*1.54,.063,2.38,.05,warm);
  }
  box(concrete,F,0,9.48,0,17.85,1.31,2.78,0xb7b6ad);
  box(concrete,F,0,10.19,0,21.43,.49,3.07,0xa69f92);
  box(hardware,F,0,10.29,z*1.64,21.62,.118,.32,0x3d423f);
  box(hardware,F,0,8.77,z*1.55,6.38,1.01,.32,0x212b29);
  for(const dx of [-2.1,0,2.1]){
   glow.span(F(dx-.32,8.89,z*1.74),F(dx,8.61,z*1.74),.089,.13,green,F.F);
   glow.span(F(dx+.32,8.89,z*1.74),F(dx,8.61,z*1.74),.089,.13,green,F.F);
  }
 }
 state.add(concrete,'precast',start,end,780,'Tunnel lining');
 state.add(hardware,'steel',start,end,630,'Conduits');
 state.add(glow,'emit',start,end,650,'Arc lights',false);
}

function timing(track,state){
 const terminals=[],beacons=new Batch(),steel=new Batch(),concrete=new Batch();
 const F=frame(track,26);
 for(const side of [-1,1]){
  const x=side*7.11;
  box(concrete,F,x,.22,0,1.08,.45,1.59,0x898883);
  box(steel,F,x,2.54,0,.294,4.78,.49,0x222731);
  box(steel,F,x,3.64,-.35,.98,2.64,.36,0x252b2b);
  box(steel,F,x+side*.53,3.58,-.34,.112,2.97,.49,0xdb4919);
  for(let k=0;k<3;k++){
   const y=4.4-k*.77;
   box(steel,F,x,y+.321,-.73,.759,.051,.4,0x252931);
   steel.disc(F(x,y,-.552),F.R,UP,.337,0x0c1216,20);
   beacons.disc(F(x,y,-.566),F.R,UP,.27,0x190a08,24);
   terminals.push([k,(beacons.pos.length/3)-72]);
  }
 }
 state.add(steel,'steel',23,27,290,'Start light housings');
 state.add(concrete,'precast',23,27,290,'Footings');
 const signal=state.add(beacons,'emit',23,27,260,'Starting sequence',false);
 let previous=-1;
 state.signals=countdown=>{
  const phase=countdown>0?clamp(4-Math.ceil(countdown),1,3):4;
  if(previous===phase)return;
  const attr=signal.geometry.getAttribute('color');
  for(const [id,i] of terminals){
   const c=phase===4?green:id<phase?red:paint(0x140a08);
   for(let j=i;j<i+72;j++)attr.setXYZ(j,c.r,c.g,c.b);
  }
  attr.needsUpdate=true;previous=phase;
 };
 const s=track.length,G=frame(track,s),frameSteel=new Batch(),fin=new Batch(),banner=new Batch();
 for(const d of [-1,1]){
  for(const z of [-1.1,1.1]){
   frameSteel.span(G(d*7.82,-.54,z),G(d*7.41,8.42,z*.48),.348,.39,0x363e47,G.F);
   frameSteel.span(G(d*7.68,1.3,z),G(d*4.97,7.23,z*.31),.392,.22,0xb23d19,G.F,.265,.21);
  }
  box(frameSteel,G,d*7.53,4.02,0,.62,8.13,1.31,0x202932);
  fin.span(G(d*7.778,.34,-1.257),G(d*7.443,7.706,-.795),.078,.054,amber,G.F);
  box(frameSteel,G,d*7.45,8.16,0,.85,.78,1.69,0xdd4814);
  for(let j=1;j<=7;j++){
   const u=frame(track,s-15.3*j),x=d*7.38;
   frameSteel.tube(u(x,0),u(x,5.56),.033,0x2c3134);
   // A single narrow pair of dark, pennant-shaped speed markers.
   const A=u(x,5.56),B=u(x+d*.51,5.28,.17),C=u(x+d*.73,4.91,.35),D=u(x+d*.63,1.59,.02),E=u(x,1.35);
   frameSteel.triangle(A,B,E,0x343737);
   frameSteel.quad(E,B,C,D,0x353b3b);
   frameSteel.quad(u(x,2.11,-.04),u(x+d*.63,2.35,.04),u(x+d*.641,2.89,.076),u(x,2.65,-.04),0xe94919);
  }
 }
 box(frameSteel,G,0,7.72,0,15.17,1.69,1.16,0x242a30);
 box(fin,G,0,6.86,-.6,14.55,.063,.15,warm);
 banner.quad(G(-7.32,7.05,-.612),G(7.32,7.05,-.612),G(7.32,8.39,-.612),G(-7.32,8.39,-.612),0xffffff,0,0,1,1);
 state.add(frameSteel,'steel',s-115,s+4,700,'Finish gantry');
 state.add(fin,'emit',s-1,s+1,550,'Timing beam',false);
 state.add(banner,'banner',s-1,s+1,550,'Finish face',false);
}

export function buildStructures(scene,track){
 const stone=surfaceMap(false),steel=surfaceMap(true);
 const common={side:T.DoubleSide,vertexColors:true};
 const materials={
  steel:new T.MeshStandardMaterial({...common,map:steel,roughness:.41,metalness:.54}),
  wire:new T.MeshStandardMaterial({...common,roughness:.51,metalness:.32}),
  precast:new T.MeshStandardMaterial({...common,map:stone,roughness:.87,metalness:.054}),
  emit:new T.MeshBasicMaterial({...common,toneMapped:false}),
  banner:new T.MeshBasicMaterial({...common,map:finishBanner()})
 };
 const root=new T.Group();root.name='V12 / Works';scene.add(root);
 const draws=[];
 const state={
  add(data,finish,a,b,far,name,shadow=true){
   if(!data.pos.length)return null;
   const mesh=new T.Mesh(data.geometry(),materials[finish]);
   mesh.name=name;
   mesh.castShadow=mesh.receiveShadow=shadow;
   root.add(mesh);draws.push({mesh,a:a-far,b:b+Math.min(far,370)});
   return mesh;
  }
 };
 for(const {start,end,name} of track.zones){
  if(name==='tunnel'){tunnel(track,state,start,end);continue}
  const pieces=Math.ceil((end-start)/204);
  for(let i=0;i<pieces;i++){
   shoulder(track,state,mix(start,end,i/pieces),mix(start,end,(i+1)/pieces),name);
  }
  if(name==='bridge')bridge(track,state,start,end);
 }
 timing(track,state);
 const sub=track.zones.find(z=>z.name==='tunnel');
 // Keep the light count stable across the portal transition, avoiding a
 // mid-race shader recompile. Their power approaches zero outside the tunnel.
 const lamps=[];
 if(sub)for(let i=0;i<2;i++){
  const l=new T.PointLight(0xffbd81,0,28,1.75);l.name='Tunnel sodium';root.add(l);lamps.push(l);
 }
 function update(s,time=0,countdown=0){
  for(const entry of draws)entry.mesh.visible=entry.a<=s&&entry.b>=s;
  state.signals(countdown);
  for(let i=0;i<lamps.length;i++){
   // Fixed fixtures, paired to two stable light slots. Fade a fixture
   // out before reassigning its slot to the next bank down the tunnel.
   const first=sub.start+2.57,idx=Math.floor((s-first+7.8)/7.8),k=idx+(i===(idx&1)?0:1);
   const lamp=lamps[i],u=first+7.8*k;
   const power=(u<sub.start||u>sub.end)?0:Math.max(0,1-Math.abs(u-s-7.8)/7.8);
   lamp.intensity=power*65;
   if(power>0)lamp.position.copy(track.pose(u,0,5.9).p);
  }
 }
 update(0,0,3);return update;
}
