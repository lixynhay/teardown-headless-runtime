import fs from 'node:fs';
import path from 'node:path';
import {readGraph,selectLeaves,bakeLeaf,rebaseParts} from './vox-graph.mjs';
import {parseVox,materialInfo} from './vox-base.mjs';
import {XMLParser,XMLValidator} from 'fast-xml-parser';
const inside=(root,file)=>{const r=path.relative(root,file);return r===''||(!path.isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+path.sep))};
export function resolveInside(root,candidate){
 const realRoot=fs.realpathSync(root), p=path.resolve(candidate);
 if(!inside(path.resolve(root),p))throw Error('resource escapes root: '+candidate);
 const rp=fs.realpathSync(p);if(!inside(realRoot,rp))throw Error('resource symlink escapes root: '+candidate);return rp;
}
export function bundleMod(root,entry='main.lua'){
 const rr=fs.realpathSync(root), stack=new Set(), files=[], units=[];
 function visit(candidate){
  const filename=resolveInside(rr,candidate);if(stack.has(filename))throw Error('include cycle: '+filename);
  if(stack.size>=64||files.length>=512)throw Error('include budget exceeded');
  stack.add(filename);files.push(path.relative(rr,filename)); const index=units.length+1;units.push(null);
  let src=fs.readFileSync(filename,'utf8').replace(/^\uFEFF/,'');
  // Preprocessor supports trusted Teardown source directives on their own lines.
  // Source that embeds directives in multiline strings/comments is not supported.
  src=src.replace(/^\s*#version\s+([^\r\n]+)$/gm,(_,v)=>{
   if(v.trim()!=='2')throw Error('only version 2 supported: '+filename);return '-- #version 2';
  }).replace(/^[\t ]*#include[\t ]+"([^"\r\n]+)"[\t ]*$/gm,(_,ref)=>{
   const next=ref.startsWith('MOD/')?path.join(rr,ref.slice(4)):path.resolve(path.dirname(filename),ref);
   return '__hr_include('+visit(next)+')';
  });
  if(/^[\t ]*#(?:include|version)\b/m.test(src))throw Error('unsupported directive: '+filename);
  stack.delete(filename);units[index-1]={name:path.relative(rr,filename),source:src};return index;
 }
 const entryIndex=visit(path.join(rr,entry)); return {entry:entryIndex,units,files};
}
export function luaString(value){
 const b=Buffer.isBuffer(value)?value:Buffer.from(value,'utf8');let out='"';
 for(const c of b)out+=c===34?'\\"':c===92?'\\\\':c>=32&&c<=126?String.fromCharCode(c):'\\'+String(c).padStart(3,'0');
 return out+'"';
}
export function luaValue(v){
 if(v===null||v===undefined)return 'nil';
 if(typeof v==='number'){if(!Number.isFinite(v))throw Error('non-finite');return String(v);}
 if(typeof v==='boolean')return String(v);
 if(typeof v==='string'||Buffer.isBuffer(v))return luaString(v);
 if(Array.isArray(v))return '{'+v.map(luaValue).join(',')+'}';
 return '{'+Object.entries(v).map(([k,x])=>'['+luaString(k)+']='+luaValue(x)).join(',')+'}';
}
// Keep numeric palette keys numeric in Lua, unlike normal object keys.
function sceneLua(spec){
 return '{minimum='+luaValue(spec.minimum)+',maximum='+luaValue(spec.maximum)+',player='+luaValue(spec.player)+',playerRot='+luaValue(spec.playerRot)+',bodies='+luaValue(spec.bodies)+',shapes={'+spec.shapes.map(s=>{
  const {palette,...rest}=s;
  return '{'+Object.entries(rest).map(([k,v])=>'['+luaString(k)+']='+luaValue(v)).join(',')+(palette?',palette={'+Object.entries(palette).map(([k,v])=>'['+Number(k)+']='+luaValue(v)).join(',')+'}':'')+'}';
 }).join(',')+'}}';
}
const vector=(v,n,def)=>{if(v===undefined)return def;const a=String(v).trim().split(/\s+/).map(Number);if(a.length!==n||a.some(x=>!Number.isFinite(x)))throw Error('invalid vector '+v);return a};
const mul=(a,b)=>{const [x,y,z,w]=a,[X,Y,Z,W]=b;return [w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z]};
const euler=a=>{const [x,y,z]=a.map(v=>v*Math.PI/360);return mul(mul([0,Math.sin(y),0,Math.cos(y)],[Math.sin(x),0,0,Math.cos(x)]),[0,0,Math.sin(z),Math.cos(z)])};
const rotate=(q,v)=>{const r=mul(mul(q,[...v,0]),[-q[0],-q[1],-q[2],q[3]]);return r.slice(0,3)};
const compose=(a,b)=>({pos:rotate(a.rot,b.pos).map((x,i)=>x+a.pos[i]),rot:mul(a.rot,b.rot)});
const ident=()=>({pos:[0,0,0],rot:[0,0,0,1]});
export async function importScene(filename,{rawVox=false,graphVox=false,geometryPreview=false}={}){
 if(rawVox&&(graphVox||geometryPreview))throw Error('choose raw VOX or graph geometry preview');
 graphVox=graphVox||geometryPreview;
 const file=fs.realpathSync(filename),root=path.dirname(file);
 const spec={minimum:[-128,-16,-128],maximum:[128,96,128],player:[0,2,0],playerRot:[0,0,0,1],bodies:[],shapes:[]};
 const notes=new Set(),scripts=[],stack=new Set(),cache=new Map();
 let serial=0,expanded=0,packedCount=0,cutCount=0,frozen=0,joints=0,instances=0;
 function loadXml(p){
  const text=fs.readFileSync(p,'utf8');
  if(text.length>8*1024*1024)throw Error('XML preview budget exceeded');
  if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('DTD/entities unsupported');
  const valid=XMLValidator.validate(text);if(valid!==true)throw Error('XML invalid: '+JSON.stringify(valid));
  return new XMLParser({ignoreAttributes:false,preserveOrder:true,attributeNamePrefix:'',parseAttributeValue:false,processEntities:false}).parse(text);
 }
 function tags(a){return Object.fromEntries(String(a.tags||'').trim().split(/\s+/).filter(Boolean).map(tag=>{const i=tag.indexOf('=');return i<0?[tag,'']:[tag.slice(0,i),tag.slice(i+1)]}))}
 function shapeInfo(a,t,body){
  const scale=a.scale===undefined?.1:Number(a.scale)*.1,density=a.density===undefined?1:Number(a.density);
  if(!Number.isFinite(scale)||scale<=0||!Number.isFinite(density)||density<=0)throw Error('invalid shape scale/density');
  return {id:'shape'+(++serial),...(body?{body}:{}),pos:t.pos,rot:t.rot,scale,density,tags:tags(a)}
 }
 function push(s){
  if(s.packed){packedCount+=s.packed.length/4;if(packedCount>1500000)throw Error('scene occupancy preview budget exceeded');}
  spec.shapes.push(s);
 }
 function resource(ref,source){
  if(!ref)throw Error('missing resource path');
  if(ref.startsWith('MOD/'))return resolveInside(root,path.join(root,ref.slice(4)));
  if(ref.startsWith('LEVEL/'))return resolveInside(root,path.join(path.dirname(source),path.basename(source,'.xml'),ref.slice(6)));
  throw Error('unsupported resource path: '+ref);
 }
 function assets(ref,source){
  const p=resource(ref,source);let a=cache.get(p);if(a)return a;
  if(fs.statSync(p).size>16*1024*1024)throw Error('VOX exceeds preview budget: '+ref);
  const buffer=fs.readFileSync(p),v=parseVox(buffer);
  if(v.models.length>512||v.models.reduce((n,m)=>n+m.voxelCount,0)>1500000)throw Error('VOX resource occupancy/model budget: '+ref);
  a={v,graph:graphVox?readGraph(buffer,v.models.length):null};cache.set(p,a);return a;
 }
 function paletteFor(v,graph,packed,ref){
  const rgba=v.palette.rgba,palette={};if(!rgba)notes.add(ref+': no RGBA chunk; neutral preview colors used');let unknown=0,unphysical=0;
  let at=0;const kept=Buffer.alloc(packed.length);
  for(let i=0;i<packed.length;i+=4){
   const p=packed[i+3],mapped=graph?.imap?graph.imap[p-1]:p,info=materialInfo(mapped);
   if(!palette[p]){
    if(!graphVox&&(!info.material||info.material==='unphysical'))throw Error('unsupported voxel palette entry '+p);
    palette[p]={name:info.material||'unknown',entry:mapped||p,rgba:rgba?Array.from(rgba.subarray((p-1)*4,p*4),v=>v/255):[1,1,1,info.material==='glass'?.3:1]};
   }
   if(palette[p].name==='unphysical'){unphysical++;continue;}
   if(palette[p].name==='unknown')unknown++;
   packed.copy(kept,at,i,i+4);at+=4;
  }
  if(unknown)notes.add(ref+': reserved palette entries treated as occupied unknown (no mass calibration)');
  if(unphysical)notes.add(ref+': unphysical palette entries omitted from physical occupancy');
  if(graph?.imap)notes.add(ref+': IMAP applied to material slots; original RGBA retained (game agreement pending)');
  return {packed:kept.subarray(0,at),palette};
 }
 function parts(ref,object,source){
  const {v,graph}=assets(ref,source);
  if(rawVox){
   if(object||v.models.length!==1)throw Error('raw VOX requires single unnamed model');
   const m=v.models[0];if(m.voxelCount>250000)throw Error('VOX raw occupancy budget');
   const [nx,ny,nz]=m.size,packed=Buffer.alloc(m.voxelCount*4);
   for(let i=0;i<m.voxels.length;i+=4){const [x,y,z,p]=m.voxels.subarray(i,i+4);packed.set([x,z,ny-1-y,p],i);}
   notes.add('raw VOX '+ref+': graph, IMAP and Teardown pivot not applied');
   return [{size:[nx,nz,ny],lower:[0,0,0],...paletteFor(v,null,packed,ref)}];
  }
  if(!graphVox)throw Error('VOX graph import requires --graph-vox or --geometry-preview (pivot not validated against game)');
  const leaves=selectLeaves(graph,object),baked=rebaseParts(leaves.map(l=>bakeLeaf(v.models[l.model],l)));
  notes.add('VOX graph: discrete rotation/translation preserved, asset origin rebased to bottom center; game pivot not calibrated');
  return baked.map(p=>({...p,...paletteFor(v,graph,p.packed,ref)}));
 }
 function vox(a,t,body,source){
  for(const p of parts(a.file,a.object,source)){
   const info=shapeInfo(a,t,body),shift=p.lower.map(x=>x*info.scale);
   push({...info,pos:compose(t,{pos:shift,rot:[0,0,0,1]}).pos,size:p.size,packed:p.packed,palette:p.palette});
  }
 }
 function tileBrush(a,t,body,source,size){
  if(!geometryPreview)throw Error('brush voxbox requires --geometry-preview');
  if(size.some(n=>n>256)||size.reduce((x,y)=>x*y,1)>500000)throw Error('brush voxel budget exceeded');
  const ps=parts(a.brush,a.object,source);if(ps.length!==1)throw Error('multi-part brush unsupported');
  const p=ps[0],n=p.size,grid=new Uint8Array(n[0]*n[1]*n[2]);
  const key=(x,y,z)=>x+n[0]*(y+n[1]*z);
  for(let i=0;i<p.packed.length;i+=4){const [x,y,z,c]=p.packed.subarray(i,i+4);grid[key(x,y,z)]=c;}
  const ofs=String(a.offset||'').trim().split(/\s+/).filter(Boolean).map(Number);
  if(ofs.length>3||ofs.some(v=>!Number.isInteger(v)))throw Error('unsupported brush offset');
  const wrap=(v,m)=>((v%m)+m)%m,out=Buffer.alloc(size[0]*size[1]*size[2]*4);let at=0;
  for(let z=0;z<size[2];z++)for(let y=0;y<size[1];y++)for(let x=0;x<size[0];x++){
   const c=grid[key(wrap(x+(ofs[0]||0),n[0]),wrap(y+(ofs[1]||0),n[1]),wrap(z+(ofs[2]||0),n[2]))];
   if(c){out.set([x,y,z,c],at);at+=4;}
  }
  const palette=Object.fromEntries(Object.entries(p.palette).map(([k,v])=>[k,a.material?{...v,name:a.material}:v]));
  push({...shapeInfo(a,t,body),size,packed:out.subarray(0,at),palette});
  notes.add('brush occupancy repeats selected oriented pattern; offset/cropping semantics approximate');
 }
 const local=(t,p)=>rotate([-t.rot[0],-t.rot[1],-t.rot[2],t.rot[3]],p.map((x,i)=>x-t.pos[i]));
 const corners=(t,size)=>{const a=[];for(let x=0;x<2;x++)for(let y=0;y<2;y++)for(let z=0;z<2;z++)a.push(compose(t,{pos:[x*size[0],y*size[1],z*size[2]],rot:[0,0,0,1]}).pos);return a;};
 function carve(a,t,body,size){
  if(!geometryPreview)throw Error('subtractive brush requires --geometry-preview');
  const scale=a.scale===undefined?.1:Number(a.scale)*.1;
  if(!Number.isFinite(scale)||scale<=0)throw Error('invalid hole scale');
  const dims=size.map(n=>n*scale),bounds=corners(t,dims);let removed=0;
  for(const s of spec.shapes){
   if((s.body||null)!==(body||null))continue;
   const tr={pos:s.pos,rot:s.rot},pts=bounds.map(p=>local(tr,p));
   const lo=[0,1,2].map(i=>Math.max(0,Math.floor(Math.min(...pts.map(p=>p[i]))/s.scale)));
   const hi=[0,1,2].map(i=>Math.min(s.size[i]-1,Math.floor(Math.max(...pts.map(p=>p[i]))/s.scale)));
   if(lo.some((n,i)=>n>hi[i]))continue;
   const covered=(x,y,z)=>{
    if([x,y,z].some((n,i)=>n<lo[i]||n>hi[i]))return false;
    const point=compose(tr,{pos:[x,y,z].map(v=>(v+.5)*s.scale),rot:[0,0,0,1]}).pos;
    return local(t,point).every((v,i)=>v>=-1e-8&&v<dims[i]-1e-8);
   };
   if(s.packed){
    const out=Buffer.alloc(s.packed.length);let at=0;
    for(let i=0;i<s.packed.length;i+=4){const [x,y,z]=s.packed.subarray(i,i+3);if(covered(x,y,z)){removed++;continue;}s.packed.copy(out,at,i,i+4);at+=4;}
    s.packed=out.subarray(0,at);
   }else if(s.fill){
    const volume=hi.reduce((n,v,i)=>n*(v-lo[i]+1),1);if(volume>500000)throw Error('hole preview budget exceeded');
    const seen=new Set((s.removed||[]).map(c=>c.join(',')));s.removed=s.removed||[];
    for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){
     const k=[x,y,z].join(',');if(!seen.has(k)&&covered(x,y,z)){s.removed.push([x,y,z]);seen.add(k);removed++;}
    }
   }
  }
  cutCount+=removed;notes.add('hole brush subtracts occupied voxel centers from prior same-body shapes, before child geometry; approximation');
 }
 function walk(nodes,parent,body,source){
  for(const node of nodes){
   const kind=Object.keys(node).find(k=>k!==':@');if(!kind||kind==='#text'||kind==='?xml'||kind==='#comment')continue;
   if(++expanded>10000)throw Error('scene expansion budget');
   const a=node[':@']||{}, children=node[kind]||[],t=compose(parent,{pos:vector(a.pos,kind==='vertex'?2:3,[0,0,0]),rot:euler(vector(a.rot,3,[0,0,0]))});
   if(kind==='scene'||kind==='group'||kind==='compound'||kind==='prefab')walk(children,t,body,source);
   else if(kind==='body'){
    if(body)throw Error('nested bodies unsupported');const id='body'+(++serial),dynamic=a.dynamic==='true';
    if(geometryPreview&&dynamic)frozen++;
    spec.bodies.push({id,dynamic:dynamic&&!geometryPreview,tags:tags(a),...t});walk(children,ident(),id,source);
   }else if(kind==='voxbox'){
    const size=vector(a.size,3);if(!size||size.some(x=>!Number.isInteger(x)||x<=0))throw Error('invalid voxbox');
    if(a.brush==='hole')carve(a,t,body,size);
    else if(a.brush)tileBrush(a,t,body,source,size);
    else {if(a.object)throw Error('unbound voxbox object');push({...shapeInfo(a,t,body),size,fill:a.material||'rock'});if(!a.material)notes.add('voxbox default rock is runtime approximation');}
    walk(children,t,body,source);
   }else if(kind==='vox'){
    if(a.prop==='true'&&!geometryPreview)throw Error('dynamic prop VOX unsupported');
    if(a.prop==='true'&&geometryPreview){frozen++;notes.add('prop=true imported as fixed geometry in preview');}
    vox(a,t,body,source);walk(children,t,body,source);
   }else if(kind==='instance'){
    if(!geometryPreview)throw Error('prefab instance requires --geometry-preview');
    if(stack.size>=16)throw Error('prefab depth exceeded');const p=resource(a.file,source);if(stack.has(p))throw Error('prefab cycle');
    const tree=loadXml(p);const prefab=tree.find(n=>n.prefab);if(!prefab)throw Error('expected prefab root');
    stack.add(p);instances++;
    // A single saved group is the authoring anchor, replaced by instance placement.
    const real=prefab.prefab.filter(n=>!n['#text']&&!n['#comment']);
    if(real.length===1&&real[0].group){walk(real[0].group,t,body,p);notes.add('prefab single root group anchor replaced by instance transform (game parity pending)');}
    else walk(prefab.prefab,t,body,p);
    stack.delete(p);
   }else if(kind==='spawnpoint'){if(body)throw Error('spawnpoint under body unsupported');spec.player=t.pos;spec.playerRot=t.rot;walk(children,t,body,source);}
   else if(kind==='boundary'){
    const points=children.filter(c=>c.vertex).map(c=>vector(c[':@']?.pos,2));if(points.length){
     spec.minimum[0]=Math.min(...points.map(x=>x[0]));spec.maximum[0]=Math.max(...points.map(x=>x[0]));
     spec.minimum[2]=Math.min(...points.map(x=>x[1]));spec.maximum[2]=Math.max(...points.map(x=>x[1]));
     notes.add('boundary polygon reduced to XZ bounding rectangle; vertical extents fixture-specific');
    }
   }else if(kind==='script'){scripts.push(a.file||'(inline)');walk(children,t,body,source);}
   else if(geometryPreview&&['joint','rope','vehicle','wheel','water'].includes(kind)){
    if(kind==='joint'||kind==='rope')joints++;notes.add('geometry preview ignores '+kind+' physics; retains child geometry');walk(children,t,body,source);
   }else if(['environment','light','layers','location'].includes(kind)){notes.add('ignored visual/nonphysical entity: '+kind);walk(children,t,body,source);}
   else throw Error('unsupported scene entity: '+kind);
  }
 }
 stack.add(file);walk(loadXml(file),ident(),null,file);stack.delete(file);
 if(geometryPreview)notes.add('GEOMETRY PREVIEW: dynamic props/bodies frozen, no contact, joint, water, or vehicle simulation');
 return {spec,lua:sceneLua(spec),notes:[...notes],scripts,stats:{resources:cache.size,expanded,cutVoxels:cutCount,frozen,joints,instances}};
}
