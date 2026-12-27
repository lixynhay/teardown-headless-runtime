import test from 'node:test';
import assert from 'node:assert/strict';
import {parseVox,materialInfo} from '../tools/vox-base.mjs';
const n=x=>{const b=Buffer.alloc(4);b.writeUInt32LE(x);return b;};
const cat=(...b)=>Buffer.concat(b);
const chunk=(name,b,children=Buffer.alloc(0))=>cat(Buffer.from(name),n(b.length),n(children.length),b,children);
const vox=(...chunks)=>cat(Buffer.from('VOX '),n(150),chunk('MAIN',Buffer.alloc(0),cat(...chunks)));
const size=chunk('SIZE',cat(n(2),n(2),n(2)));
const points=chunk('XYZI',cat(n(2),Buffer.from([0,0,0,57,1,1,1,57])));
test('base VOX parsing and malformed bounds',()=>{
 const v=parseVox(vox(size,points));assert.equal(v.models[0].voxelCount,2);assert.equal(v.palette.rgba,null);assert.equal(materialInfo(57).material,'wood');
 assert.throws(()=>parseVox(vox(size,chunk('XYZI',cat(n(1),Buffer.from([2,0,0,57]))))),/coordinate/);
 assert.throws(()=>parseVox(vox(size,chunk('XYZI',cat(n(2),Buffer.from([0,0,0,57,0,0,0,57]))))),/duplicate/);
 assert.throws(()=>parseVox(vox(chunk('PACK',n(2)),size,points)),/incomplete/);
 assert.throws(()=>parseVox(vox(size,points).subarray(0,-1)),/range/);
});
