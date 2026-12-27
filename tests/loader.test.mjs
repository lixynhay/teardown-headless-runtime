import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { bundleMod, importScene, luaString } from '../tools/loader.mjs';
test('separate include units and explicit cycle rejection',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'tdhr-loader-'));
 const files=['main.lua','sub.lua','cycle.lua','escape.lua'];
 try{
  fs.writeFileSync(path.join(root,'main.lua'),'#version 2\n#include "sub.lua"\nfunction server.tick() end');
  fs.writeFileSync(path.join(root,'sub.lua'),'#version 2\nlocal x=1');
  fs.writeFileSync(path.join(root,'cycle.lua'),'#include "cycle.lua"');
  fs.writeFileSync(path.join(root,'escape.lua'),'#include "../outside.lua"');
  const b=bundleMod(root);assert.equal(b.units.length,2);assert.match(b.units[0].source,/__hr_include\(2\)/);assert.equal(b.entry,1);
  assert.throws(()=>bundleMod(root,'cycle.lua'),/cycle/);
  assert.throws(()=>bundleMod(root,'escape.lua'),/escapes root/);
 }finally{for(const f of files){try{fs.unlinkSync(path.join(root,f))}catch(e){if(e.code!=='ENOENT')throw e}}fs.rmdirSync(root)}
});
test('binary-safe Lua string encoding',()=>{
 assert.equal(luaString(Buffer.from([0,34,92,255])),'"\\000\\"\\\\\\255"');
});
test('nested transforms, location children and scene tags',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'tdhr-scene-')),file=path.join(root,'main.xml');
 try{
  fs.writeFileSync(file,'<scene><group pos="10 0 0" rot="0 90 0"><location pos="1 0 0"><voxbox tags="wall id=one" size="10 10 1" material="wood"/></location></group></scene>');
  const s=await importScene(file);assert.equal(s.spec.shapes.length,1);const shape=s.spec.shapes[0];assert.ok(Math.abs(shape.pos[0]-10)<1e-8);assert.ok(Math.abs(shape.pos[2]+1)<1e-8);assert.equal(shape.tags.id,'one');
  fs.writeFileSync(file,'<scene><instance file="no.xml"/></scene>');await assert.rejects(importScene(file),/prefab instance requires --geometry-preview/);
  fs.writeFileSync(file,'<!DOCTYPE scene><scene/>');await assert.rejects(importScene(file),/DTD/);
 }finally{fs.unlinkSync(file);fs.rmdirSync(root)}
});
