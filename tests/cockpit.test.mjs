import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeCabin} from '../src/cabin.js';
import {visibility} from '../src/ambience.js';
import {initial} from '../src/drive.js';

const cabin=makeCabin();
test('static occlusion covers every trim vertex and the assembled geometry is finite',()=>{
 let checked=0;
 for(const m of cabin.children){
  if(!m.isMesh)continue;
  const g=m.geometry;
  for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite),m.name);
  assert.equal(g.index.count%3,0);
  assert.ok(g.index.array.every(i=>i<g.attributes.position.count),m.name);
  if(!m.castShadow||m.name==='Vermilion pearl')continue;
  assert.ok(visibility[m.name],m.name);
  assert.equal(Buffer.from(visibility[m.name],'base64').length,g.attributes.position.count,m.name);
  checked++;
 }
 assert.ok(checked>=12);
});
test('three separate mirror meshes and a physical dial in front of the display',()=>{
 const {center,left,right}=cabin.userData.mirrors;
 assert.equal(new Set([center.geometry,right.geometry,left.geometry]).size,3);
 const glass=cabin.getObjectByName('Sapphire · 9000'),screen=cabin.getObjectByName('ATELIER telemetry');
 const axis=new T.Vector3(0,0,1).applyAxisAngle(new T.Vector3(1,0,0),-.324);
 function bounds(mesh){
  const p=mesh.geometry.attributes.position,d=Array.from({length:p.count},(_,i)=>new T.Vector3().fromBufferAttribute(p,i).dot(axis));
  return [Math.min(...d),Math.max(...d)];
 }
 assert.ok(bounds(glass)[0]>bounds(screen)[1]+.008);
 assert.ok(cabin.getObjectByName('Atlas / route').isMesh);
});
test('the hand follows the 0–9 scale and the electronic readouts track the simulation',()=>{
 const needle=cabin.getObjectByName('Vermilion pointer');
 const display=cabin.getObjectByName('ATELIER telemetry').material.uniforms;
 const plate=cabin.getObjectByName('Sapphire · 9000').material.uniforms;
 const axis=new T.Vector3(1,0,0);
 for(const rpm of [0,.11,.5,.945,1]){
  const data={...initial(),rpm,speed:56,gear:5,energy:.135,boost:true};
  cabin.userData.update(1/60,data);
  const a=Math.PI*(1.232-rpm*1.464);
  const dir=axis.clone().applyQuaternion(needle.quaternion).applyAxisAngle(axis,.324);
  assert.ok(dir.distanceTo(new T.Vector3(Math.cos(a),Math.sin(a),0))<.00001);
  assert.ok(plate.pointer.value.distanceTo(new T.Vector2(dir.x,dir.y))<.00001);
  assert.deepEqual(display.live.value.toArray(),[202,5,rpm,14]);assert.equal(display.boost.value,1);
 }
});
