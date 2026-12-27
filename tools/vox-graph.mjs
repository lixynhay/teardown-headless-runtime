// MagicaVoxel scene graph, independently implemented from the published format:
// https://github.com/ephtracy/voxel-model/blob/master/MagicaVoxel-file-format-vox-extension.txt
const I=[[1,0,0],[0,1,0],[0,0,1]];
const B=[[1,0,0],[0,0,1],[0,-1,0]]; // VOX Z-up -> right-handed Y-up
const mv=(m,v)=>m.map(r=>r.reduce((s,x,i)=>s+x*v[i],0));
const mm=(a,b)=>a.map(r=>[0,1,2].map(j=>r.reduce((s,x,k)=>s+x*b[k][j],0)));
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const determinant=m=>m[0][0]*(m[1][1]*m[2][2]-m[1][2]*m[2][1])-m[0][1]*(m[1][0]*m[2][2]-m[1][2]*m[2][0])+m[0][2]*(m[1][0]*m[2][1]-m[1][1]*m[2][0]);
export function decodeRotation(value='4'){
 const r=Number(value),a=r&3,b=(r>>2)&3;
 if(!Number.isInteger(r)||r<0||r>127||a>2||b>2||a===b)throw Error('invalid VOX rotation '+value);
 const c=3-a-b,m=[[0,0,0],[0,0,0],[0,0,0]];
 [a,b,c].forEach((axis,i)=>m[i][axis]=(r&(1<<(4+i)))?-1:1);
 if(Math.abs(determinant(m))!==1)throw Error('invalid VOX signed permutation '+value);
 return m;
}
function translation(s='0 0 0'){
 const v=s.trim().split(/\s+/).map(Number);
 if(v.length!==3||!v.every(x=>Number.isSafeInteger(x)&&Math.abs(x)<=1e7))throw Error('invalid VOX translation '+s);
 return v;
}
function reader(buf){
 let p=0;const take=n=>{if(n<0||p+n>buf.length)throw Error('truncated VOX scene node');const q=p;p+=n;return q};
 const int=()=>buf.readInt32LE(take(4));
 const text=()=>{const n=int();return buf.toString('utf8',take(n),p)};
 const count=(label,min=0,max=100000)=>{const n=int();if(n<min||n>max)throw Error('invalid '+label+' count');return n};
 const dict=()=>{const n=count('dictionary',0,4096);const o=Object.create(null);for(let i=0;i<n;i++){const k=text(),v=text();if(Object.hasOwn(o,k))throw Error('duplicate VOX attribute');o[k]=v;}return o};
 return {int,count,dict,done:()=>{if(p!==buf.length)throw Error('unexpected trailing VOX node payload')}};
}
export function readGraph(buffer,modelCount){
 if(buffer.length<20||buffer.toString('ascii',0,4)!=='VOX '||buffer.toString('ascii',8,12)!=='MAIN')throw Error('invalid VOX container');
 const nodes=new Map(),layers=new Map();let imap=null,visits=0;
 const set=(id,node)=>{if(id<0||nodes.has(id))throw Error('invalid or duplicate VOX node '+id);nodes.set(id,node)};
 function scan(start,end,depth){
  if(depth>32)throw Error('VOX chunk depth exceeded');
  for(let at=start;at<end;){
   if(++visits>200000||at+12>end)throw Error('invalid VOX chunk header');
   const type=buffer.toString('ascii',at,at+4),size=buffer.readUInt32LE(at+4),child=buffer.readUInt32LE(at+8),c0=at+12,c1=c0+size,next=c1+child;
   if(next>end)throw Error('invalid VOX chunk range');
   const content=buffer.subarray(c0,c1),r=reader(content);
   if(type==='nTRN'){
    const id=r.int(),attr=r.dict(),childId=r.int(),reserved=r.int(),layer=r.int(),n=r.count('transform frames',1);
    if(reserved!==-1)throw Error('invalid nTRN reserved field');
    const frames=Array.from({length:n},()=>r.dict());r.done();
    if(n!==1)throw Error('animated VOX transform unsupported');
    set(id,{kind:'transform',attr,children:[childId],layer,rot:decodeRotation(frames[0]._r),pos:translation(frames[0]._t)});
   }else if(type==='nGRP'){
    const id=r.int(),attr=r.dict(),n=r.count('children'),children=Array.from({length:n},()=>r.int());r.done();set(id,{kind:'group',attr,children});
   }else if(type==='nSHP'){
    const id=r.int(),attr=r.dict(),n=r.count('shape models',1),models=Array.from({length:n},()=>({id:r.int(),attr:r.dict()}));r.done();
    if(n!==1)throw Error('animated/multi-frame VOX shape unsupported');
    const model=models[0].id;if(model<0||model>=modelCount)throw Error('invalid VOX model reference '+model);
    set(id,{kind:'shape',attr,children:[],model});
   }else if(type==='LAYR'){
    const id=r.int(),attr=r.dict();r.int();r.done();if(layers.has(id))throw Error('duplicate VOX layer '+id);layers.set(id,attr);
   }else if(type==='IMAP'){
    if(imap||size!==256||new Set(content).size!==256)throw Error('invalid or duplicate VOX IMAP');
    imap=Buffer.from(content);
   }
   if(child)scan(c1,next,depth+1);
   at=next;
  }
 }
 const end=20+buffer.readUInt32LE(12)+buffer.readUInt32LE(16);
 if(end!==buffer.length)throw Error('invalid VOX MAIN bounds');scan(20+buffer.readUInt32LE(12),end,0);
 if(!nodes.size)return {leaves:modelCount===1?[{model:0,rot:I,pos:[0,0,0],names:[],hidden:false}]:[],imap,hasGraph:false};
 const parents=new Map();
 for(const [id,n] of nodes)for(const child of n.children){if(!nodes.has(child))throw Error('missing VOX child '+child);if(parents.has(child))throw Error('multiple VOX parents '+child);parents.set(child,id);}
 const roots=[...nodes.keys()].filter(id=>!parents.has(id));if(!roots.length)throw Error('VOX graph cycle');
 const visited=new Set(),leaves=[];
 function walk(id,rot,pos,names,hidden,depth){
  if(depth>128||visited.has(id))throw Error('VOX graph cycle or depth exceeded');visited.add(id);
  const n=nodes.get(id),nextNames=n.attr._name?[...names,{name:n.attr._name,id}]:names;
  const h=hidden||n.attr._hidden==='1'||(n.layer!==undefined&&layers.get(n.layer)?._hidden==='1');
  if(n.kind==='transform'){pos=add(pos,mv(rot,n.pos));rot=mm(rot,n.rot);}
  if(n.kind==='shape')leaves.push({model:n.model,rot,pos,names:nextNames,hidden:h});
  for(const child of n.children)walk(child,rot,pos,nextNames,h,depth+1);
 }
 for(const root of roots)walk(root,I,[0,0,0],[],false,0);
 if(visited.size!==nodes.size)throw Error('disconnected VOX cycle');
 return {leaves,imap,hasGraph:true};
}
export function selectLeaves(graph,object){
 if(!object){const leaves=graph.leaves.filter(l=>!l.hidden);if(!leaves.length)throw Error('no visible VOX geometry');return leaves;}
 const names=new Set(graph.leaves.flatMap(l=>l.names.filter(n=>n.name===object).map(n=>n.id)));
 if(names.size!==1)throw Error(names.size?'ambiguous VOX object '+object:'unknown VOX object '+object);
 const id=[...names][0];const leaves=graph.leaves.filter(l=>!l.hidden&&l.names.some(n=>n.id===id));
 if(!leaves.length)throw Error('hidden VOX object '+object);return leaves;
}
// Bake the discrete signed permutation into occupancy. Centers are placed in
// editor coordinates, then the selected asset is rebased to its bottom-center.
export function bakeLeaf(model,leaf){
 const size=model.size;
 if(!size||size.some(n=>!Number.isInteger(n)||n<1||n>256))throw Error('invalid VOX dimensions');
 if(model.voxels.length!==model.voxelCount*4)throw Error('invalid VOX XYZI length');
 const r=mm(B,leaf.rot),t=mv(B,leaf.pos),axis=r.map(row=>row.findIndex(v=>v!==0)),outSize=axis.map(i=>size[i]);
 const lower=t.map((v,i)=>v-outSize[i]/2),packed=Buffer.alloc(model.voxels.length);
 const seen=new Set();
 for(let at=0;at<model.voxels.length;at+=4){
  const c=[...model.voxels.subarray(at,at+3)],p=model.voxels[at+3];
  if(p===0||c.some((n,i)=>n>=size[i]))throw Error('invalid VOX occupied coordinate');
  const q=axis.map((a,i)=>r[i][a]>0?c[a]:size[a]-1-c[a]);const k=q[0]+outSize[0]*(q[1]+outSize[1]*q[2]);
  if(seen.has(k))throw Error('duplicate VOX occupied coordinate');seen.add(k);packed.set([...q,p],at);
 }
 return {size:outSize,lower,packed,model:leaf.model,names:leaf.names.map(n=>n.name)};
}
export function rebaseParts(parts){
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(const p of parts)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p.lower[i]);hi[i]=Math.max(hi[i],p.lower[i]+p.size[i]);}
 const origin=[(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2];
 return parts.map(p=>({...p,lower:p.lower.map((v,i)=>v-origin[i])}));
}
