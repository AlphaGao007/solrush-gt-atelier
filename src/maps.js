import * as T from 'three';
import rock from '../assets/rock.jpg';
import rockN from '../assets/rockN.jpg';
import soil from '../assets/soil.jpg';
import soilN from '../assets/soilN.jpg';
import road from '../assets/road.jpg';
import roadN from '../assets/roadN.jpg';
import roadR from '../assets/roadR.jpg';
import massif from '../assets/massif.png';
import spruce from '../assets/spruce.png';
export async function loadMaps(renderer){
 const maps={},loader=new T.TextureLoader();
 await Promise.all(Object.entries({rock,rockN,soil,soilN,road,roadN,roadR,massif,spruce}).map(async ([key,url])=>{
  let tex=maps[key]=await loader.loadAsync(url);
  tex.name=key;
  if(!/[NR]$/.test(key))tex.colorSpace=T.SRGBColorSpace;
  if(key==='massif')tex.wrapS=T.MirroredRepeatWrapping;
  else if(key!=='spruce'){
   tex.wrapS=tex.wrapT=T.RepeatWrapping;
   tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  }
 }));
 return maps;
}
