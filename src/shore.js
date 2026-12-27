import * as T from 'three';

// Water pass: share the physical shoreline / viaduct vertices, draw the
// same forest positions with their distant silhouette. No below-water roots.
export function shores(world,waterScene,sky){
 const nodes=[];
 const tree=world.getObjectByName('Treeline');
 const make=(trees,bridge)=>new T.ShaderMaterial({
  uniforms:{key:sky.sunDir,light:sky.daylight,leaf:{value:tree?.material.map??null}},
  side:T.DoubleSide,vertexColors:trees||bridge,defines:{TREES:+trees,BRIDGE:+bridge},
  vertexShader:`
    uniform vec3 key;varying vec2 tex;varying vec3 tint;varying float waterLine;
    void main(){
     vec4 p=vec4(position,1.);tex=uv;
     #if TREES
      vec2 root=instanceMatrix[3].xz;
      float form=fract(root.x*.863+root.y*.3736);
      float species=floor(2.999*form);
      float height=max(0.,p.y);
      p.xz*=1.+.032*species+.057*fract(form*9.);
      p.x+=height*height*(.0047*(form-.5));
      tex.x+=species*(262./2048.);
      p=instanceMatrix*p;tint=color*instanceColor*vec3(.59,.71,.81);
     #else
      float lambert=clamp(dot(normal,key),0.,1.);
      #if BRIDGE
        tint=color*(vec3(.36,.41,.47)+lambert*vec3(1.2,.85,.56));
      #else
        tint=mix(vec3(.046,.055,.073),vec3(.04,.072,.052),smoothstep(.41,.81,normal.y));
        tint*=.72+lambert*1.54;
      #endif
     #endif
     waterLine=p.y;gl_Position=projectionMatrix*viewMatrix*p;
    }`,
  fragmentShader:`
    uniform float light;uniform sampler2D leaf;varying vec2 tex;varying vec3 tint;varying float waterLine;
    void main(){
      if(waterLine<0.)discard;
      vec3 c=tint;
      #if TREES
       vec4 a=texture2D(leaf,tex);if(a.a<.28)discard;
       c*=a.rgb;
      #endif
      c=mix(c,vec3(.135,.204,.293),smoothstep(20.,1930.,1./gl_FragCoord.w));
      gl_FragColor=vec4(c*light,1.);
    }`
 });
 const foliage=make(true,false),ground=make(false,false),civil=make(false,true);
 world.traverse(o=>{
  if(!o.isMesh)return;
  const spruce=o.name==='Spruce'||o.name==='Treeline',structure=['Pass viaduct','Viaduct fascia','Fan stays'].includes(o.name);
  if(!spruce&&!structure&&!o.name.startsWith('Alpine shore'))return;
  let proxy;
  if(spruce&&tree){
   proxy=new T.InstancedMesh(tree.geometry,foliage,0);
   proxy.instanceMatrix=o.instanceMatrix;proxy.instanceColor=o.instanceColor;proxy.count=o.count;
   proxy.boundingSphere=o.boundingSphere;
  }else proxy=new T.Mesh(o.geometry,structure?civil:ground);
  proxy.matrixAutoUpdate=false;waterScene.add(proxy);nodes.push([o,proxy]);
 });
 return ()=>{for(const [source,reflection] of nodes)reflection.visible=source.visible};
}
