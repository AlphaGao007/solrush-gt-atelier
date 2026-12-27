// Offline hemispherical visibility in driver's coordinates. Evaluate against
// the actual upholstery, turned bezels and panels. No ray traversal at runtime.
import {makeCabin} from '../src/cabin.js';
import {writeFile} from 'node:fs/promises';
const shell=makeCabin(),meshes=shell.children.filter(m=>m.castShadow&&m.material.name!=='Vermilion pearl');
const tris=[],stride=9;
for(const mesh of meshes){
 if(mesh.name==='Silica thread')continue;
 const {index,attributes:a}=mesh.geometry,p=a.position.array;
 for(let j=0;j<index.count;j+=3){
  const x=index.array[j]*3,y=index.array[j+1]*3,z=index.array[j+2]*3;
  tris.push(...p.subarray(x,x+3),...p.subarray(y,y+3),...p.subarray(z,z+3));
 }
}
const v=new Float32Array(tris),order=Uint32Array.from({length:v.length/stride},(_,i)=>i*stride);
function build(i,j){
 const a={x:8,y:8,z:8,X:-8,Y:-8,Z:-8,i,j,left:null,right:null};
 for(let k=i;k<j;k++)for(let n=order[k];n<order[k]+9;n+=3){
  a.x=Math.min(v[n],a.x);a.X=Math.max(v[n],a.X);
  a.y=Math.min(v[n+1],a.y);a.Y=Math.max(v[n+1],a.Y);
  a.z=Math.min(v[n+2],a.z);a.Z=Math.max(v[n+2],a.Z);
 }
 if(j-i>7){
  const w=[a.X-a.x,a.Y-a.y,a.Z-a.z],u=w.indexOf(Math.max(...w));
  order.subarray(i,j).sort((l,r)=>v[l+u]+v[l+u+3]+v[l+u+6]-v[r+u]-v[r+u+3]-v[r+u+6]);
  const h=(i+j)>>1;a.left=build(i,h);a.right=build(h,j);
 }
 return a;
}
const root=build(0,order.length);
let x,y,z,dx,dy,dz,ix,iy,iz,dist;
function trace(b){
 let u=(b.x-x)*ix,w=(b.X-x)*ix,l=(b.y-y)*iy,m=(b.Y-y)*iy,f=(b.z-z)*iz,h=(b.Z-z)*iz;
 if(Math.min(dist,Math.max(u,w),Math.max(l,m),Math.max(f,h))<Math.max(0,Math.min(u,w),Math.min(l,m),Math.min(f,h)))return;
 if(b.left){trace(b.left);trace(b.right);return}
 for(let j=b.i;j<b.j;j++){
  const k=order[j],a=x-v[k],c=y-v[k+1],d=z-v[k+2],
  e=v[k+3]-v[k],g=v[k+4]-v[k+1],i=v[k+5]-v[k+2],p=v[k+6]-v[k],q=v[k+7]-v[k+1],r=v[k+8]-v[k+2];
  const A=dy*r-dz*q,B=dz*p-dx*r,C=dx*q-dy*p,t=1/(A*e+B*g+C*i);
  const s=t*(a*A+c*B+d*C);if(s<0||s>1)continue;
  const L=c*i-d*g,M=d*e-a*i,N=a*g-c*e;
  const w=t*(L*dx+M*dy+N*dz);if(w<0||s+w>1)continue;
  const hit=t*(L*p+M*q+N*r);if(hit>.00029&&hit<dist)dist=hit;
 }
}
const rays=+(process.env.RAYS||128);
const dirs=Array.from({length:rays},(_,i)=>{
 const a=(.5+i)*2.3999632297,y=2*(i+.5)/rays-1,r=Math.sqrt(1-y*y);
 return [r*Math.cos(a),y,r*Math.sin(a)];
});
function cast(px,py,pz,nx,ny,nz){
 let oc=0,ws=0;
 const sign=nx*px+ny*py+nz*pz<0?1:-1;
 x=px+.00043*nx*sign;y=py+.00043*ny*sign;z=pz+.00043*nz*sign;
 for(let j=0;j<rays;j++){
  const d=dirs[j];dx=d[0];dy=d[1];dz=d[2];
  const k=(nx*dx+ny*dy+nz*dz)*sign;if(k<=0)continue;
  ix=1/dx;iy=1/dy;iz=1/dz;dist=.24;trace(root);
  ws+=k;oc+=k*(1-dist/.24)/(1+dist*15);
 }
 return Math.round(255*Math.max(.15,1-.94*oc/(ws+.00001))**1.7);
}
const data={};
for(const m of meshes){
 const a=m.geometry.attributes,p=a.position.array,n=a.normal.array;
 const ao=Buffer.alloc(a.position.count);
 for(let j=0;j<ao.length;j++){
  const k=3*j;
  if(m.name==='Silica thread'){ao[j]=211;continue}
  ao[j]=cast(p[k],p[k+1],p[k+2],n[k],n[k+1],n[k+2]);
 }
 console.log(m.name,ao.length,Math.round(ao.reduce((a,b)=>a+b,0)/ao.length));
 data[m.name]=ao.toString('base64');
}
await writeFile('src/ambience.js','// Static visibility from tools/cabin-bake.mjs\nexport const visibility='+JSON.stringify(data,null,1)+';\n');
