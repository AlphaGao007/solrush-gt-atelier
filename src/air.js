import * as T from 'three';
import {rng} from './track.js';
// Residual rain outside the wiper sweep. Red/green encode lens slopes,
// blue the water rim and alpha the meniscus. Each bead has a unique contact
// angle. The texture is attached to the glass, not to the screen.
export function windshield(){
 const w=1536,h=768,raw=new Uint8Array(w*h*4),rand=rng(38522);
 for(let i=0;i<w*h;i++){
  raw[i*4]=raw[i*4+1]=128;
  raw[i*4+2]=Math.floor(rand()**4*20);
 }
 function bead(x,y,r){
  const k=.68+rand()*.54,skew=(rand()-.5)*.19;
  for(let j=Math.floor(y-r*1.6);j<y+r*1.6;j++)for(let i=Math.floor(x-r*1.2);i<x+r*1.2;i++){
   if(i<0||i>=w||j<0||j>=h)continue;
   const a=(i-x)/r,b=(j-y)/r*k;
   const d=Math.sqrt(a*a+b*b)*(1.+skew*a*b+.085*b);
   if(d>1.07)continue;
   const o=(j*w+i)*4,wet=Math.min(1,Math.max(0,7*(1.07-d)));
   raw[o]=Math.floor(128+a*wet*93);raw[o+1]=Math.max(0,Math.min(255,Math.round(128+b*wet*91)));
   raw[o+2]=Math.max(0,Math.floor((1.-Math.abs(d-.89))*255*wet));raw[o+3]=255*wet;
  }
 }
 for(let i=0;i<3400;i++){
  const x=rand()*w,y=rand()*h;
  const u=x/w,v=y/h;
  const l=Math.hypot((u-.584)*2,v-.174);
  const r=Math.hypot((u-.818)*2,v-.158);
  const wiped=l<.59&&v>.33-.25*(u-.5)||r<.52&&v>.30;
  if(wiped&&rand()>.027)continue;
  const radius=.52+rand()**5*(wiped?1.5:4.3);
  bead(x,y,radius);
  if(radius>3.3)bead(x+rand()*7,y+radius*1.9,.92);
 }
 const tex=new T.DataTexture(raw,w,h);
 tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.generateMipmaps=true;
 tex.needsUpdate=true;return tex;
}
export const glassGLSL=`
 uniform mat4 glassRay;
 uniform sampler2D beads;
 uniform float interior,glassPower;
 vec3 laminated(vec3 sceneColor,vec3 glare,vec2 localUV,float z,float hot,float noise){
  if(interior<.5||z<2.1||glassPower<.1)return sceneColor;
  vec3 d=normalize((glassRay*vec4(localUV*2.-1.,.4,1.)).xyz);
  vec2 uv=vec2(.5,.482)+vec2(.276,.546)*d.xy/max(.29,-d.z+.75*d.y);
  if(max(abs(uv.x-.5),abs(uv.y-.5))>.5)return sceneColor;
  vec4 drop=texture2D(beads,uv);
  vec2 N=(drop.xy-.502)*2.;
  float r=length(localUV-sun.xy);
  float rho=hot*exp(-r*5.);
  float rim=clamp(dot(N,vec2(.2,-1.)),0.,1.);
  if(drop.w>.02){
   vec3 dist=texture2D(img,clamp(localUV-N*vec2(.006,.014),.001,.999)).rgb;
   sceneColor=mix(sceneColor,dist*.84,.78*drop.w);
   sceneColor+=vec3(.56,.66,.77)*drop.b*drop.w*(.1+rim*.56+rho*1.8+glare.r*.2);
  }
  // A second, weak image of the dash in the low windscreen, attenuated
  // towards the centre to keep the racing line and both arrows readable.
  vec2 guv=vec2(.5+(localUV.x-.5)*.85,.62-localUV.y-.038*pow(localUV.x-.5,2.));
  vec4 dash=texture2D(img,guv);
  float shadow=(1.-dash.a)*smoothstep(.28,.44,localUV.y)*(1.-smoothstep(.44,.63,localUV.y))*(1.-smoothstep(.25,.59,abs(localUV.x-.5)));
  sceneColor+=min(dash.rgb,vec3(.46))*.043*shadow;
  sceneColor*=mix(vec3(1.),vec3(.81,.92,.971),smoothstep(.60,.815,uv.y));
  sceneColor+=vec3(.86,.66,.49)*rho*(.009+drop.b*.105);
  return sceneColor;
 }
`;
// Half-precision quarter-resolution integration through the actual solar
// shadow texture. Rays are capped at the near shadow volume; the mountain
// shader handles long-range atmospheric extinction.
export const mistShader=`
 #include <packing>
 varying vec2 v;
 uniform sampler2D zTex,depthLight;
 uniform vec2 limits;
 uniform mat4 rayTransform,lightVP,beamLocal;
 uniform vec3 origin,towardsSun;
 uniform float tunnel,phase;
 float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
 void main(){
  float d=texture2D(zTex,v).r;
  float depthMetres=limits.x*limits.y/(limits.x+(1.-d)*(limits.y-limits.x));
  vec3 ray=(rayTransform*vec4(v*2.-1.,.5,1.)).xyz;
  vec3 rd=normalize(ray);
  float lengthMax=min(92.,length(ray)*depthMetres);
  float phaseG=max(0.,dot(rd,towardsSun));
  float seed=hash(gl_FragCoord.xy);
  vec3 st=(lightVP*vec4(origin,1.)).xyz;
  vec3 delta=(lightVP*vec4(rd,0.)).xyz;
  vec3 a=(beamLocal*vec4(origin,1.)).xyz,b=(beamLocal*vec4(rd,0.)).xyz;
  vec2 scatter=vec2(0.);
  if(lengthMax>2.5){
   for(int i=0;i<18;i++){
    float t=(float(i)+seed)/18.*lengthMax;
    if(tunnel<.995){
     vec3 p=st+t*delta;
     if(max(abs(p.x-.5),abs(p.y-.5))<.498){
      float z=unpackRGBAToDepth(texture2D(depthLight,p.xy));
      scatter.x+=step(p.z-.00007,z);
     }
    }
    if(tunnel>.005){
     vec3 p=a+t*b;
     float dist=-p.z;
     if(dist>2.&&dist<47.){
      vec2 dir=vec2(abs(p.x)-.73,(p.y-.427)*2.8)/(1.+dist*.18);
      scatter.y+=exp(-dot(dir,dir))*(1.-dist*.019);
     }
    }
   }
  }
  scatter*=lengthMax/18.;
  float mist=(.000054+.00051*pow(phaseG,7.)+.0012*pow(phaseG,44.))*scatter.x;
  vec3 warm=mix(vec3(.96,.78,.58),vec3(1.1,.52,.276),phase);
  vec3 color=mix(warm*mist,vec3(.0023,.0031,.0043)*scatter.y,tunnel);
  gl_FragColor=vec4(color,min(1.,lengthMax*.025));
 }
`;
export const metering=`
 varying vec2 v;
 uniform sampler2D imageIn,previous,depthIn;uniform vec3 disc;
 uniform float interval,seed,inside;
 void main(){
  float total=0.;
  for(int i=-3;i<=3;i++)for(int j=-2;j<=2;j++){
   vec2 p=vec2(.5+float(i)*.104,.535+float(j)*.073);
   vec3 c=texture2D(imageIn,p).rgb;
   float y=clamp(dot(c,vec3(.2126,.7152,.0722)),.015,2.);
   total+=log2(y);
  }
  float target=clamp(exp2((mix(-2.65,-3.27,inside)-total/35.)*.168),.78,1.26);
  float prior=texture2D(previous,vec2(.5)).r*2.;
  float rate=target>prior?2.7:5.4;
  float adjusted=seed>.5?target:mix(prior,target,1.-exp(-interval*rate));
  // One solar visibility query per frame, shared by all output pixels.
  float hot=0.;
  if(disc.z>0.){
   for(int i=0;i<12;i++){
    float a=float(i)*2.399963;
    hot+=step(.9999997,texture2D(depthIn,disc.xy+sqrt((float(i)+.5)/12.)*.007*vec2(cos(a),sin(a))).r)/12.;
   }
   hot*=smoothstep(.0,.08,min(min(disc.x,disc.y),min(1.-disc.x,1.-disc.y)));
  }
  gl_FragColor=vec4(adjusted*.5,hot,0.,1.);
 }
`;
