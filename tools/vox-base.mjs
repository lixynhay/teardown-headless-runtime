// Independent reader for the public MagicaVoxel VOX container, v150/v200.
// https://github.com/ephtracy/voxel-model/blob/master/MagicaVoxel-file-format-vox.txt
export function parseVox(buffer){
 if(!Buffer.isBuffer(buffer)||buffer.length<20||buffer.toString('ascii',0,4)!=='VOX ')throw Error('invalid VOX magic/header');
 const version=buffer.readUInt32LE(4);if(version!==150&&version!==200)throw Error('unsupported VOX version '+version);
 if(buffer.toString('ascii',8,12)!=='MAIN')throw Error('missing VOX MAIN');
 const contents=buffer.readUInt32LE(12),end=20+contents+buffer.readUInt32LE(16);
 if(contents!==0||end!==buffer.length)throw Error('invalid VOX MAIN range');
 const models=[];let size=null,rgba=null,pack=null,total=0,visits=0;
 function scan(start,end,depth){
  if(depth>32)throw Error('VOX chunk depth exceeded');
  for(let off=start;off<end;){
   if(++visits>200000||off+12>end)throw Error('invalid VOX chunk header');
   const type=buffer.toString('ascii',off,off+4),length=buffer.readUInt32LE(off+4),children=buffer.readUInt32LE(off+8),c0=off+12,c1=c0+length,next=c1+children;
   if(next>end)throw Error('VOX chunk exceeds container');
   const b=buffer.subarray(c0,c1);
   if(type==='PACK'){
    if(length!==4||pack!==null)throw Error('invalid PACK');pack=b.readUInt32LE(0);if(pack<1||pack>512)throw Error('PACK model limit');
   }else if(type==='SIZE'){
    if(size||length!==12)throw Error('unpaired or invalid SIZE');
    size=[b.readUInt32LE(0),b.readUInt32LE(4),b.readUInt32LE(8)];
    if(size.some(n=>n<1||n>256))throw Error('invalid VOX model size');
   }else if(type==='XYZI'){
    if(!size||length<4)throw Error('unpaired or invalid XYZI');
    const count=b.readUInt32LE(0);if(length!==4+count*4)throw Error('invalid XYZI length');
    total+=count;if(total>1500000||models.length>=512)throw Error('VOX occupancy/model limit');
    const voxels=b.subarray(4),seen=new Set();
    for(let i=0;i<voxels.length;i+=4){const x=voxels[i],y=voxels[i+1],z=voxels[i+2],p=voxels[i+3];
     if(x>=size[0]||y>=size[1]||z>=size[2]||p===0)throw Error('invalid occupied coordinate/palette');
     const k=x+size[0]*(y+size[1]*z);if(seen.has(k))throw Error('duplicate occupied coordinate');seen.add(k);
    }
    models.push({index:models.length,size,voxelCount:count,voxels});size=null;
   }else if(type==='RGBA'){
    if(rgba||length!==1024)throw Error('invalid RGBA palette');rgba=Buffer.from(b);
   }
   if(children)scan(c1,next,depth+1);
   off=next;
  }
 }
 scan(20,end,0);
 if(size||!models.length||pack!==null&&pack!==models.length)throw Error('incomplete VOX model list');
 return {version,models,palette:{rgba}};
}
// Teardown palette material bands are numerical API conventions, not
// copied game palette RGB data. Unknown bands remain uncalibrated.
const bands=[
 [1,8,'glass'],[9,24,'grass'],[25,40,'dirt'],[41,56,'rock'],[57,72,'wood'],
 [73,88,'concrete'],[89,104,'brick'],[105,120,'plaster'],[121,136,'weak metal'],
 [137,152,'heavy metal'],[153,168,'plastic'],[169,176,'hard metal'],
 [177,184,'hard masonry'],[225,240,'unphysical']
];
export function materialInfo(slot){
 const b=bands.find(([a,z])=>Number.isInteger(slot)&&slot>=a&&slot<=z);
 return {material:b?b[2]:null};
}
