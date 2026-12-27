import {execFileSync} from 'node:child_process';
import {statSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {basename} from 'node:path';
mkdirSync('qa/cache',{recursive:true});
export const opts={bundle:true,write:false,legalComments:'none',minify:true,loader:{'.woff2':'dataurl'},target:['chrome105','safari16','firefox105'],plugins:[{name:'shared-multisample-resolve',setup(build){
 // Pin to r180. Both eye-space scenes draw into the same four-sample
 // renderbuffer. The intermediate color AND depth blits are unnecessary.
 build.onLoad({filter:/three\.module\.js$/},({path})=>{
  const code=readFileSync(path,'utf8');
  const resolve='textures.updateMultisampleRenderTarget( _currentRenderTarget );';
  if(!code.includes(resolve))throw new Error('Check the MSAA resolve hook against this Three.js version');
  return {contents:code.replace(resolve,'if (!_currentRenderTarget.deferResolve) '+resolve),loader:'js'};
 });
}},{name:'compress',setup(build){
 build.onLoad({filter:/\.(jpg|png)$/},({path})=>{
  let cache='qa/cache/'+basename(path)+'.webp';
  if((statSync(cache,{throwIfNoEntry:false})?.mtimeMs||0)<statSync(path).mtimeMs){
   try{writeFileSync(cache,execFileSync('cwebp',['-q',path.includes('massif')?'95':'88','-quiet',path,'-o','-'],{maxBuffer:16000000}))}
   catch{return {contents:'export default "data:image/'+(path.endsWith('.jpg')?'jpeg':'png')+';base64,'+readFileSync(path,'base64')+'"',loader:'js'}}
  }
  return {contents:'export default "data:image/webp;base64,'+readFileSync(cache,'base64')+'"',loader:'js'};
 })
}}]};
