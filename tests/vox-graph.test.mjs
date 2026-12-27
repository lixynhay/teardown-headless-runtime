import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { readGraph,selectLeaves,bakeLeaf,rebaseParts,decodeRotation } from '../tools/vox-graph.mjs';
import { importScene } from '../tools/loader.mjs';
const i32=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b};
const cat=(...b)=>Buffer.concat(b);
const str=s=>{const b=Buffer.from(s);return cat(i32(b.length),b)};
const dict=o=>cat(i32(Object.keys(o).length),...Object.entries(o).flatMap(([k,v])=>[str(k),str(v)]));
const chunk=(id,content=Buffer.alloc(0),children=Buffer.alloc(0))=>cat(Buffer.from(id),i32(content.length),i32(children.length),content,children);
const trn=(id,name,child,frame,layer=-1)=>chunk('nTRN',cat(i32(id),dict(name?{_name:name}:{}),i32(child),i32(-1),i32(layer),i32(1),dict(frame)));
const grp=(id,children)=>chunk('nGRP',cat(i32(id),dict({}),i32(children.length),...children.map(i32)));
const shp=(id,m)=>chunk('nSHP',cat(i32(id),dict({}),i32(1),i32(m),dict({})));
const vo=(...chunks)=>cat(Buffer.from('VOX '),i32(150),chunk('MAIN',Buffer.alloc(0),cat(...chunks)));
const size=n=>chunk('SIZE',cat(...n.map(i32)));
const xyzi=points=>chunk('XYZI',cat(i32(points.length),Buffer.from(points.flat())));
const model={size:[2,3,1],voxelCount:2,voxels:Buffer.from([0,0,0,41,1,2,0,41])};
const imap=Buffer.from(Array.from({length:256},(_,i)=>(i+1)%256));
[imap[40],imap[56]]=[imap[56],imap[40]];
const source=vo(size(model.size),xyzi([[0,0,0,41],[1,2,0,41]]),size([1,1,1]),xyzi([[0,0,0,41]]),
 trn(0,'',1,{}),grp(1,[2,4]),trn(2,'beam',3,{_r:'1',_t:'10 0 1'}),shp(3,0),
 trn(4,'panel',5,{_t:'20 0 0'}),shp(5,1),chunk('IMAP',imap));
test('VOX graph, mirrored axes, named instances, material remap and rebasing',()=>{
 const g=readGraph(source,2);assert.equal(g.leaves.length,2);assert.equal(g.imap[40],57);
 assert.deepEqual(decodeRotation('4'),[[1,0,0],[0,1,0],[0,0,1]]);
 assert.throws(()=>decodeRotation('3'),/rotation/);
 const [leaf]=selectLeaves(g,'beam'),part=bakeLeaf(model,leaf);
 assert.deepEqual(part.size,[3,1,2]);assert.deepEqual([...part.packed],[0,0,1,41,2,0,0,41]);
 assert.deepEqual(rebaseParts([part])[0].lower,[-1.5,0,-1]);
 assert.throws(()=>selectLeaves(g,'missing'),/unknown VOX object/);
 assert.throws(()=>readGraph(vo(trn(0,'',1,{}),grp(1,[0])),0),/cycle/);
 assert.throws(()=>readGraph(vo(trn(0,'',7,{})),1),/missing VOX child/);
 assert.throws(()=>readGraph(vo(shp(0,7)),1),/invalid VOX model/);
 assert.throws(()=>readGraph(vo(chunk('IMAP',Buffer.alloc(256))),1),/invalid.*IMAP/);
});
test('named graph object, tiled brush, prior-only hole and prefab anchor',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'tdhr-graph-'));
 const files=['models.vox','main.xml','prefab.xml'];
 try{
  fs.writeFileSync(path.join(root,'models.vox'),source);
  fs.writeFileSync(path.join(root,'prefab.xml'),'<prefab><group pos="99 0 0"><voxbox size="1 1 1" material="wood"/></group></prefab>');
  const main=path.join(root,'main.xml');
  fs.writeFileSync(main,'<scene><vox file="MOD/models.vox" object="beam" pos="2 0 0"/></scene>');
  const graph=await importScene(main,{graphVox:true});
  assert.equal(graph.spec.shapes.length,1);const s=graph.spec.shapes[0];assert.deepEqual(s.size,[3,1,2]);assert.equal(s.palette[41].name,'wood');assert.equal(s.palette[41].entry,57);
  assert.ok(Math.abs(s.pos[0]-1.85)<1e-8);
  fs.writeFileSync(main,'<scene><voxbox size="10 2 2" material="rock"/><voxbox pos=".2 0 0" size="2 2 2" brush="hole"><voxbox size="1 1 1" material="wood"/></voxbox><voxbox pos="2 0 0" size="6 1 2" brush="MOD/models.vox" object="beam"/><instance pos="5 0 0" file="MOD/prefab.xml"/></scene>');
  const a=await importScene(main,{geometryPreview:true});
  assert.equal(a.stats.cutVoxels,8);assert.equal(a.spec.shapes.length,4);assert.equal(a.spec.shapes[0].removed.length,8);
  assert.equal(a.spec.shapes[1].removed,undefined);assert.equal(a.spec.shapes[2].packed.length/4,4);
  assert.equal(a.spec.shapes[3].pos[0],5);
 }finally{for(const f of files){try{fs.unlinkSync(path.join(root,f))}catch(e){if(e.code!=='ENOENT')throw e}}fs.rmdirSync(root)}
});
