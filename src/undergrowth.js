// Botanical atlas swatches, generated in memory. A pale herb, bilberry,
// and two hazel forms use the same metres-to-pixels ratio and root position.
import {rng} from './track.js';

export const brushCell=k=>[512*k+3,1540,506,504];
export function drawUnderstory(ctx){
 const r=rng(4392),roll=(a,b)=>a+r()*(b-a);
 for(let k=0;k<4;k++){
  const [x,y,w,h]=brushCell(k);
  ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(3,3,w-6,h-6);ctx.clip();
  const herbs=k===3,blue=k===2,branchCount=herbs?72:17;
  const buds=[];
  function stroke(x0,y0,x1,y1,width){
   ctx.lineCap='round';ctx.lineWidth=width;
   ctx.strokeStyle=herbs?'#8b8d56':'#665038';
   ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
  }
  function leaf(x,y,length,a,exposure){
   const b=length*(herbs?.162:roll(.28,.54));
   ctx.save();ctx.translate(x,y);ctx.rotate(a);
   const hue=(herbs?70:blue?96:k===1?62:74)+roll(-12,13);
   const pigment=(herbs?21:blue?24:30)+roll(-11,16);
   const value=(26+exposure*18+roll(-9,8))*(1-.38*(y/h));
   ctx.beginPath();ctx.moveTo(0,0);
   ctx.quadraticCurveTo(-b,-length*.38,.15*b,-length);
   ctx.quadraticCurveTo(b,-length*.68,0,0);
   ctx.fillStyle='hsl('+hue+' '+pigment+'% '+value+'%)';ctx.fill();
   ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(.15*b,-length);
   ctx.quadraticCurveTo(b,-length*.68,0,0);
   ctx.fillStyle='rgba(240,226,159,.16)';ctx.fill();ctx.restore();
  }
  const arm=(sx,sy,a,len,depth)=>{
   const ex=sx+Math.sin(a)*len,ey=sy-Math.cos(a)*len;
   stroke(sx,sy,ex,ey,depth*1.45+.75);
   if(depth>0){
    arm(ex,ey,a+roll(-.51,.51)-a*.28,len*roll(.57,.88),depth-1);
    arm(ex,ey,a+(r()<.5?-1:1)*roll(.42,1.09),len*roll(.52,.82),depth-1);
   }else{
    for(let j=0;j<7;j++){
     const t=r();
     buds.push([ex+roll(-9,9)-Math.sin(a)*t*len,ey+roll(-10,10)+Math.cos(a)*t*len,
      roll(15,37),a+(r()<.5?-1:1)*roll(.1,1.9)]);
    }
   }
  };
  for(let i=0;i<branchCount;i++){
   const a=roll(-1,1),x=w*.5+roll(-40,40),len=roll(95,147)*(1-.46*Math.abs(a));
   if(!herbs)arm(x,h,a,len,3);
   else{
    const endX=Math.max(22,Math.min(w-22,x+Math.sin(a)*242)),endY=h-len*roll(1.6,3.2);
    stroke(x,h,endX,endY,2.3);
    for(let j=0;j<13;j++){
     const t=.16+j*.059;
     leaf(x+(endX-x)*t,h+(endY-h)*t,(1.25-t)*roll(31,72),a*.37+(j%2?1:-1)*roll(.51,1.27),r());
    }
    for(let j=0;j<5;j++){
     ctx.fillStyle=r()<.23?'#e5b554':'#e7e1ca';
     ctx.beginPath();ctx.arc(endX+roll(-8,8),endY+roll(-6,6),roll(2.5,5.83),0,Math.PI*2);ctx.fill();
    }
   }
  }
  for(let i=0;i<buds.length;i++)leaf(...buds[i],.45*r()+.55*i/buds.length);
  ctx.restore();
 }
}
