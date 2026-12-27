-- Independent voxel occupancy; full cuboids are implicit, sparse models explicit.
local V=require("runtime.math3d")
local W={};W.__index=W
local EPS=1e-8
local materials={grass=.35,plastic=.35,wood=.40,dirt=.75,glass=.75,brick=1,concrete=1,plaster=1,["hard masonry"]=1,rock=1.5,metal=1.5,["heavy metal"]=1.5,["hard metal"]=1.5,["weak metal"]=1.5}
local entries={grass=9,plastic=153,glass=1,wood=57,dirt=25,brick=89,concrete=73,plaster=105,rock=41,metal=121,["weak metal"]=121,["heavy metal"]=137,["hard metal"]=169,["hard masonry"]=177}
local function copy(t) if type(t)~="table" then return t end;local o={};for k,v in pairs(t) do o[k]=copy(v) end;return o end
local function sorted(t) local r={};for h in pairs(t) do r[#r+1]=h end;table.sort(r);return r end
local function overlap(a,b,c,d)
 for i=1,3 do if b[i]<c[i] or d[i]<a[i] then return false end end;return true
end
local function inside(s,x,y,z) return x>=0 and y>=0 and z>=0 and x<s.n[1] and y<s.n[2] and z<s.n[3] end
local function key(s,x,y,z) return x+s.n[1]*(y+s.n[2]*z) end
local function voxel(s,x,y,z)
 if not inside(s,x,y,z) then return nil end
 local m=s.cells[key(s,x,y,z)]
 if m==false then return nil end
 return m or s.fill
end
local function properties(m)
 if type(m)=="table" then return m.name,m.entry or 0,m.rgba or {1,1,1,1},m.mass or materials[m.name] end
 return m,entries[m] or 1,{1,1,1,m=="glass" and .3 or 1},materials[m]
end
function W.new(lo,hi)
 local self=setmetatable({next=2,bodies={},shapes={},revision=0,gravity=V.Vec(0,-9.81,0),player=V.Transform(V.Vec(0,2,0)),velocity=V.Vec(),bounds={lo or {-64,-16,-64},hi or {64,96,64}},impulses={}},W)
 self.bodies[1]={dynamic=false,transform=V.Transform(),velocity=V.Vec(),shapes={},tags={}}
 return self
end
function W:alloc() local h=self.next;self.next=h+1;return h end
function W:body(h) return assert(self.bodies[h],"invalid body "..tostring(h)) end
function W:shape(h) return assert(self.shapes[h],"invalid shape "..tostring(h)) end
function W:addBody(spec)
 spec=spec or {};local h=self:alloc()
 self.bodies[h]={dynamic=spec.dynamic==true,transform=V.Transform(spec.pos,spec.rot),velocity=V.Vec(unpack(spec.velocity or {})),shapes={},tags=copy(spec.tags or {})}
 self.revision=self.revision+1;return h
end
function W:addShape(body,spec)
 local b=self:body(body);local n=spec.size;assert(type(n)=="table" and #n==3,"voxel size required")
 for i=1,3 do assert(n[i]>=1 and n[i]%1==0,"invalid dimensions") end
 local scale=spec.scale or .1;assert(scale>0 and scale<math.huge)
 assert(n[1]*n[2]*n[3]<=2^48,"voxel key overflow")
 local h=self:alloc();local s={body=body,n=copy(n),scale=scale,transform=V.Transform(spec.pos,spec.rot),fill=copy(spec.fill),cells={},count=0,density=spec.density or 1,tags=copy(spec.tags or {}),physical=spec.physical~=false}
 assert(s.density>0,"invalid density")
 if s.fill then s.count=n[1]*n[2]*n[3] end
 for _,c in ipairs(spec.voxels or {}) do
  local x,y,z=c[1],c[2],c[3];assert(inside(s,x,y,z) and x%1==0 and y%1==0 and z%1==0,"invalid voxel")
  local k=key(s,x,y,z);if not voxel(s,x,y,z) then s.count=s.count+1 end;s.cells[k]=copy(assert(c[4],"material required"))
 end
 if spec.packed then
  assert(type(spec.packed)=="string" and #spec.packed%4==0,"bad packed voxel stream")
  local palette=copy(assert(spec.palette,"missing palette"))
  for at=1,#spec.packed,4 do
   local x,y,z,p=spec.packed:byte(at,at+3);assert(inside(s,x,y,z),"packed coordinate outside shape")
   local k=key(s,x,y,z);assert(not s.cells[k],"duplicate packed voxel")
   if not voxel(s,x,y,z) then s.count=s.count+1 end;s.cells[k]=assert(palette[p],"unknown packed palette index")
  end
 end
 self.shapes[h]=s;b.shapes[#b.shapes+1]=h;self.revision=self.revision+1
 for _,c in ipairs(spec.removed or {}) do self:setVoxel(h,c[1],c[2],c[3],nil) end
 return h
end
function W:worldTransform(h)
 local s=self:shape(h);return V.TransformToParentTransform(self:body(s.body).transform,s.transform)
end
function W:shapeBounds(h)
 local s=self:shape(h);local t=self:worldTransform(h);local lo={math.huge,math.huge,math.huge};local hi={-math.huge,-math.huge,-math.huge}
 for x=0,1 do for y=0,1 do for z=0,1 do
  local p=V.TransformToParentPoint(t,{x*s.n[1]*s.scale,y*s.n[2]*s.scale,z*s.n[3]*s.scale})
  for i=1,3 do lo[i]=math.min(lo[i],p[i]);hi[i]=math.max(hi[i],p[i]) end
 end end end
 return lo,hi
end
function W:bodyBounds(h)
 local b=self:body(h);local lo,hi
 for _,s in ipairs(b.shapes) do if self.shapes[s] and self.shapes[s].count>0 then
  local a,z=self:shapeBounds(s)
  if not lo then lo,hi=a,z else for i=1,3 do lo[i]=math.min(lo[i],a[i]);hi[i]=math.max(hi[i],z[i]) end end
 end end
 return lo or copy(b.transform.pos),hi or copy(b.transform.pos)
end
function W:materialAtIndex(h,x,y,z)
 local m=voxel(self:shape(h),x,y,z)
 if not m then return "",0,0,0,0,0 end
 local name,entry,rgba=properties(m);return name,rgba[1],rgba[2],rgba[3],rgba[4],entry
end
function W:materialAtPosition(h,p,includeUnphysical)
 local s=self:shape(h);if not s.physical and not includeUnphysical then return "",0,0,0,0,0 end
 local v=V.TransformToLocalPoint(self:worldTransform(h),p)
 return self:materialAtIndex(h,math.floor(v[1]/s.scale),math.floor(v[2]/s.scale),math.floor(v[3]/s.scale))
end
function W:setVoxel(h,x,y,z,m)
 local s=self:shape(h);assert(inside(s,x,y,z) and x%1==0 and y%1==0 and z%1==0)
 local old=voxel(s,x,y,z);if not old and not m then return false end
 if old and not m then s.count=s.count-1 elseif not old and m then s.count=s.count+1 end
 s.cells[key(s,x,y,z)]=m and copy(m) or false;self.revision=self.revision+1;return true
end
function W:removeShape(h)
 local s=self:shape(h);local b=self:body(s.body)
 for i=#b.shapes,1,-1 do if b.shapes[i]==h then table.remove(b.shapes,i) end end
 self.shapes[h]=nil;self.revision=self.revision+1
end
local function accepts(w,h,f)
 local s=w.shapes[h];local b=w.bodies[s.body]
 if s.count==0 or f.shapes[h] or f.bodies[s.body] then return false end
 for layer in pairs(f.layers) do
  if layer=="physical" and not s.physical or layer=="dynamic" and not b.dynamic or layer=="static" and b.dynamic then return false end
 end
 return true
end
function W:aabb(lo,hi,f,bodyQuery)
 local result,seen={},{}
 for _,h in ipairs(sorted(self.shapes)) do if accepts(self,h,f) then
  local a,z=self:shapeBounds(h)
  if overlap(lo,hi,a,z) then
   local id=bodyQuery and self.shapes[h].body or h
   if not seen[id] then seen[id]=true;result[#result+1]=id end
  end
 end end
 table.sort(result);return result
end
-- Slab entry followed by Amanatides-Woo grid traversal. Tie planes are
-- advanced together, so zero-volume edge touches do not create false hits.
local function castLocal(s,o,d,maxDist,transparent)
 local enter,leave=0,maxDist;local normal=V.Vec()
 for i=1,3 do
  local max=s.n[i]*s.scale
  if math.abs(d[i])<EPS then if o[i]<0 or o[i]>=max then return nil end
  else
   local a,b=-o[i]/d[i],(max-o[i])/d[i];local near,far=math.min(a,b),math.max(a,b)
   if near>enter or (near>=0 and near==enter and V.VecLength(normal)==0) then enter=near;normal=V.Vec();normal[i]=d[i]>0 and -1 or 1 end
   leave=math.min(leave,far);if enter>leave then return nil end
  end
 end
 if leave<0 or enter>maxDist or leave-enter<=EPS and enter==0 then return nil end
 local t=enter
 -- A ray starting exactly on a boundary must enter the approached voxel.
 local start=V.VecAdd(o,V.VecScale(d,t+math.min(s.scale*1e-6,1e-7)))
 local idx,step,nextT,delta={},{},{},{}
 for i=1,3 do
  idx[i]=math.floor(start[i]/s.scale)
  if math.abs(d[i])<EPS then step[i]=0;nextT[i]=math.huge;delta[i]=math.huge
  else step[i]=d[i]>0 and 1 or -1
   local face=(idx[i]+(step[i]>0 and 1 or 0))*s.scale
   nextT[i]=(face-o[i])/d[i];delta[i]=s.scale/math.abs(d[i])
  end
 end
 if not inside(s,idx[1],idx[2],idx[3]) then return nil end
 if V.VecLength(normal)==0 then
  local a=1;for i=2,3 do if math.abs(d[i])>math.abs(d[a]) then a=i end end
  normal[a]=d[a]>0 and -1 or 1
 end
 while t<=leave+EPS and inside(s,idx[1],idx[2],idx[3]) do
  local m=voxel(s,idx[1],idx[2],idx[3])
  if m then local name,_,rgba=properties(m)
   if not transparent or (name~="glass" and rgba[4]>=1) then return t,normal end
  end
  local nt=math.min(nextT[1],nextT[2],nextT[3]);if nt>leave+EPS or nt==math.huge then break end
  normal=V.Vec();local selected=false
  for i=1,3 do if math.abs(nextT[i]-nt)<=EPS then
   idx[i]=idx[i]+step[i];nextT[i]=nextT[i]+delta[i]
   if not selected then normal[i]=-step[i];selected=true end
  end end
  t=nt
 end
end
function W:ray(o,d,maxDist,f,transparent)
 local norm=V.VecLength(d);assert(norm>EPS,"zero ray direction")
 d=V.VecScale(d,1/norm);assert(maxDist>=0 and maxDist<math.huge,"invalid ray distance")
 local best,bn,bh
 for _,h in ipairs(sorted(self.shapes)) do if accepts(self,h,f) then
  local s=self.shapes[h];local t=self:worldTransform(h)
  local dist,n=castLocal(s,V.TransformToLocalPoint(t,o),V.TransformToLocalVec(t,d),best or maxDist,transparent)
  if dist and (not best or dist<best-EPS) then best,bn,bh=dist,V.TransformToParentVec(t,n),h end
 end end
 if best then return true,best,bn,bh end
 return false,0,V.Vec(),0
end
-- Mass and COM from occupied volume. Measured density=1 calibration,
-- not the proprietary solver. Only dynamic bodies have reported mass.
local function massPer(m) local name,_,_,mass=properties(m);return assert(mass,"unknown calibrated material: "..tostring(name)) end
function W:massInfo(h)
 local b=self:body(h);if not b.dynamic then return 0,V.Vec() end
 local mass,moment=0,V.Vec()
 for _,sh in ipairs(b.shapes) do
  local s=self:shape(sh);local localMass,localMoment=0,V.Vec();local factor=(s.scale/.1)^3*s.density
  if s.fill then
   localMass=massPer(s.fill)*s.n[1]*s.n[2]*s.n[3]*factor
   localMoment=V.VecScale({s.n[1]*s.scale/2,s.n[2]*s.scale/2,s.n[3]*s.scale/2},localMass)
  end
  for k,m in pairs(s.cells) do
   local x=k%s.n[1];local y=math.floor(k/s.n[1])%s.n[2];local z=math.floor(k/(s.n[1]*s.n[2]))
   local dm=((m and massPer(m) or 0)-(s.fill and massPer(s.fill) or 0))*factor
   localMass=localMass+dm;localMoment=V.VecAdd(localMoment,V.VecScale({(x+.5)*s.scale,(y+.5)*s.scale,(z+.5)*s.scale},dm))
  end
  mass=mass+localMass
  moment=V.VecAdd(moment,V.VecAdd(V.TransformToParentVec(s.transform,localMoment),V.VecScale(s.transform.pos,localMass)))
 end
 if mass<=0 then return 0,V.Vec() end
 return mass,V.VecScale(moment,1/mass)
end
function W:impulse(h,p,j)
 local b=self:body(h);assert(b.dynamic,"impulse to static body")
 local m,c=self:massInfo(h);assert(m>0,"body without mass")
 local com=V.TransformToParentPoint(b.transform,c)
 assert(V.VecLength(V.VecCross(V.VecSub(p,com),j))<1e-6,"unsupported off-center impulse (no angular solver)")
 b.velocity=V.VecAdd(b.velocity,V.VecScale(j,1/m))
 self.impulses[#self.impulses+1]={body=h,point=copy(p),impulse=copy(j)}
end
function W:closest(h,p)
 -- Exact closest point to the shape's occupied volume is not implemented.
 -- For unmodified solid cuboids only, the clamp is exact.
 local s=self:shape(h);assert(s.fill and next(s.cells)==nil,"unsupported closest point on sparse/modified shape")
 local t=self:worldTransform(h);local q=V.TransformToLocalPoint(t,p)
 for i=1,3 do q[i]=math.max(0,math.min(s.n[i]*s.scale,q[i])) end
 return true,V.TransformToParentPoint(t,q),V.VecNormalize(V.VecSub(p,V.TransformToParentPoint(t,q)))
end
W.copy=copy;W.sorted=sorted
return W
