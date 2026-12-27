local W=require("runtime.world")
local V=require("runtime.math3d")
local H=require("runtime.host")
local function near(a,b) assert(math.abs(a-b)<1e-6,tostring(a).." ~= "..tostring(b)) end
local function filter() return {layers={},shapes={},bodies={}} end
local w=W.new()
local floor=w:addShape(1,{size={2000,1,2000},pos={-100,-.1,-100},fill="rock"})
assert(w:shape(floor).count==4000000 and next(w:shape(floor).cells)==nil)
local wall=w:addShape(1,{size={1,10,10},pos={1,0,0},fill="wood"})
local h,d,n,s=w:ray({0,.55,.55},{1,0,0},10,filter());assert(h and s==wall and n[1]==-1);near(d,1)
w:setVoxel(wall,0,5,5,nil)
h=w:ray({0,.55,.55},{1,0,0},10,filter());assert(not h)
h,d=w:ray({0,.65,.55},{1,0,0},10,filter());assert(h);near(d,1)
assert(w:materialAtIndex(wall,0,5,5)=="")
assert(w:materialAtIndex(wall,0,6,5)=="wood")
local rot=w:addShape(1,{size={10,10,1},pos={4,0,1},rot=V.QuatAxisAngle({0,1,0},90),fill="brick"})
h,d,n,s=w:ray({3,.5,.5},{1,0,0},3,filter());assert(h and s==rot);near(d,1);near(n[1],-1)
local b=w:addBody({dynamic=true,pos={8,1,1}})
local sh=w:addShape(b,{size={5,5,5},fill="wood",density=.1})
local m,c=w:massInfo(b);near(m,5);near(c[1],.25)
w:impulse(b,{8.25,1.25,1.25},{10,0,0});near(w:body(b).velocity[1],2)
w:setVoxel(sh,0,0,0,nil);near(w:massInfo(b),4.96)
local imported=w:addBody({dynamic=true,pos={10,0,0}})
local packed=w:addShape(imported,{size={2,1,1},packed=string.char(0,0,0,57,1,0,0,57),palette={[57]={name="wood",entry=57,rgba={1,1,1,1}}}})
near(w:massInfo(imported),.8);w:removeShape(packed)
local cut=w:addShape(1,{size={2,2,2},fill="rock",removed={{1,1,1}}})
assert(w:shape(cut).count==7 and w:materialAtIndex(cut,1,1,1)=="");w:removeShape(cut)
local host=H.new(w);host:load([[
function server.init() shared.ready=true;shared.count=0 end
function client.init() assert(shared.ready);ServerCall("server.ping",nil,3) end
function server.ping(a,b) assert(a==nil and b==3);shared.count=b end
function server.update(dt) shared.fixed=(shared.fixed or 0)+1 end
function server.tick(dt) shared.count=shared.count+1 end
function client.tick(dt) assert(shared.count>=4) end
]])
host:step(1/120);host:step(1/120);assert(host.serverEnv.shared.fixed==1)
local api=host.serverEnv
api.QueryRequire("physical dynamic")
local list=api.QueryAabbShapes({-100,-1,-100},{100,20,100})
assert(#list==1 and list[1]==sh)
list=api.QueryAabbShapes({-100,-1,-100},{100,20,100});assert(#list==4)
api.QueryRejectShape(wall)
local hit,_,_,shape=api.QueryRaycast({0,.65,.55},{1,0,0},10);assert(hit and shape~=wall)
assert(api.QueryRaycast({0,.65,.55},{1,0,0},10))
assert(not pcall(api.QueryRaycast,{0,0,0},{1,0,0},3,1))
assert(not pcall(host.clientEnv.SetGravity,{0,-9,0}))
w:removeShape(wall);assert(not api.IsHandleValid(wall))
local faulty=H.new(W.new());faulty:load("function client.tick() shared.bad=true end")
assert(not pcall(function() faulty:step(1/60) end))
print("PASS voxel occupancy, implicit floor, rotation, mass, impulses, filters, handles, RPC, scheduler, shared isolation")
