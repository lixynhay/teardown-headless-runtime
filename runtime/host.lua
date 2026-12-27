-- Real Lua 5.1 execution, one script's server/client in distinct environments.
-- This is a trusted local-mod test host, not a security sandbox for hostile Lua.
local V=require("runtime.math3d")
local W=require("runtime.world")
local H={};H.__index=H
local function filter() return {layers={},shapes={},bodies={}} end
local function equal(a,b)
 if type(a)~=type(b) then return false end
 if type(a)~="table" then return a==b end
 for k,v in pairs(a) do if not equal(v,b[k]) then return false end end
 for k in pairs(b) do if a[k]==nil then return false end end;return true
end
local function safeLibrary(t) local r={};for k,v in pairs(t) do r[k]=v end;return r end
local function noVehicle(h) assert(h==0 or h==nil,"vehicle API unsupported") end
function H.new(world,opts)
 opts=opts or {};local self=setmetatable({world=world,registry={},frame=0,time=0,acc=0,dt=0,lines={},logs={},calls={},input={},previous={},params={},walking=1.6,seed=opts.seed or 12345,rpc={},draw=opts.draw==true},H)
 return self
end
function H:makeEnv(side)
 local w=self.world;local e={};local f=filter();local rng=self.seed+(side=="client" and 777 or 0)
 for _,n in ipairs({"assert","error","ipairs","pairs","next","pcall","xpcall","select","tonumber","tostring","type","unpack","setmetatable","getmetatable","rawget","rawset","rawequal"}) do e[n]=_G[n] end
 e.math=safeLibrary(math);e.string=safeLibrary(string);e.table=safeLibrary(table);e.coroutine=safeLibrary(coroutine)
 e.math.randomseed=function(s) rng=math.floor(s)%2147483647;if rng<=0 then rng=rng+2147483646 end end
 e.math.random=function(a,b) rng=rng*16807%2147483647;local u=(rng-1)/2147483646
  if not a then return u end;if not b then b=a;a=1 end;assert(a<=b);return a+math.floor(u*(b-a+1)) end
 e._G=e;e.server={};e.client={};e.shared={}
 local function bind(n,fn,serverOnly)
  e[n]=function(...)
   self.calls[n]=(self.calls[n] or 0)+1
   assert(not serverOnly or side=="server","server-only API: "..n)
   return fn(...)
  end
 end
 local function take() local a=f;f=filter();return a end
 for k,v in pairs(V) do if type(v)=="function" then bind(k,v) end end
 bind("QueryRequire",function(layers)
  local parsed={};for layer in layers:gmatch("%S+") do
   assert(layer=="physical" or layer=="static" or layer=="dynamic","unsupported filter: "..layer);parsed[layer]=true
  end;f.layers=parsed
 end)
 bind("QueryRejectShape",function(h) f.shapes[h]=true end)
 bind("QueryRejectBody",function(h) f.bodies[h]=true end)
 bind("QueryRejectVehicle",noVehicle)
 bind("QueryRaycast",function(o,d,dist,radius,transparent)
  local use=take();assert(not radius or radius==0,"unsupported thick ray")
  return w:ray(o,d,dist or 100,use,transparent)
 end)
 bind("QueryAabbShapes",function(lo,hi) return w:aabb(lo,hi,take(),false) end)
 bind("QueryAabbBodies",function(lo,hi) return w:aabb(lo,hi,take(),true) end)
 local function entity(h) return assert(w.shapes[h] or w.bodies[h],"invalid entity "..tostring(h)) end
 bind("IsHandleValid",function(h) return w.shapes[h]~=nil or w.bodies[h]~=nil end)
 bind("GetEntityType",function(h) return w.shapes[h] and "shape" or w.bodies[h] and "body" or "" end)
 bind("GetEntityChildren",function(h,tag,recursive,kind)
  local b=w.bodies[h];entity(h);local r={}
  if b and (not kind or kind=="" or kind=="shape") then
   for _,sh in ipairs(b.shapes) do if not tag or tag=="" or w:shape(sh).tags[tag]~=nil then r[#r+1]=sh end end
  end;return r
 end)
 bind("SetTag",function(h,k,x) entity(h).tags[k]=x==nil and "" or tostring(x) end,true)
 bind("HasTag",function(h,k) return entity(h).tags[k]~=nil end)
 bind("GetTagValue",function(h,k) return entity(h).tags[k] or "" end)
 bind("GetProperty",function(h,k) local s=w.shapes[h];assert(s and k=="density","unsupported property "..tostring(k));return s.density end)
 bind("SetProperty",function(h,k,v) assert(k=="density" and w.shapes[h] and v>0,"unsupported property "..tostring(k));w:shape(h).density=v end,true)
 bind("GetWorldBody",function() return 1 end)
 bind("GetBoundaryBounds",function() return W.copy(w.bounds[1]),W.copy(w.bounds[2]) end)
 bind("FindBodies",function(tag,global)
  local r={};for _,h in ipairs(W.sorted(w.bodies)) do if h~=1 and (not tag or tag=="" or w:body(h).tags[tag]~=nil) then r[#r+1]=h end end;return r
 end)
 bind("FindVehicles",function() return {} end) -- fixture explicitly contains no vehicles
 bind("GetBodyVehicle",function(h) w:body(h);return 0 end)
 bind("GetBodyShapes",function(h) return W.copy(w:body(h).shapes) end)
 bind("GetBodyBounds",function(h) return w:bodyBounds(h) end)
 bind("GetBodyTransform",function(h) return W.copy(w:body(h).transform) end)
 bind("GetBodyVelocity",function(h) return W.copy(w:body(h).velocity) end)
 bind("GetBodyMass",function(h) local m=w:massInfo(h);return m end)
 bind("GetBodyCenterOfMass",function(h) local _,c=w:massInfo(h);return c end)
 bind("IsBodyDynamic",function(h) return w:body(h).dynamic end)
 bind("IsBodyActive",function(h) return w:body(h).dynamic end)
 bind("GetJointedBodies",function(h) assert(w:body(h).dynamic,"static body");return {h} end)
 bind("ApplyBodyImpulse",function(h,p,j) return w:impulse(h,p,j) end,true)
 bind("GetShapeBody",function(h) return w:shape(h).body end)
 bind("GetShapeBounds",function(h) return w:shapeBounds(h) end)
 bind("GetShapeLocalTransform",function(h) return W.copy(w:shape(h).transform) end)
 bind("GetShapeWorldTransform",function(h) return w:worldTransform(h) end)
 bind("GetShapeSize",function(h) local s=w:shape(h);return s.n[1],s.n[2],s.n[3],s.scale end)
 bind("GetShapeVoxelCount",function(h) return w:shape(h).count end)
 bind("GetShapeMaterialAtIndex",function(...) return w:materialAtIndex(...) end)
 bind("GetShapeMaterialAtPosition",function(...) return w:materialAtPosition(...) end)
 bind("GetShapeClosestPoint",function(...) return w:closest(...) end)
 bind("SetShapeDensity",function(h,d) assert(d>0);w:shape(h).density=d end,true)
 bind("IsStaticShapeDetached",function(h) w:shape(h);return false end)
 bind("GetAllPlayers",function() return {1} end)
 bind("GetLocalPlayer",function() return 1 end)
 bind("GetPlayerTransform",function() return W.copy(w.player) end)
 bind("GetPlayerCameraTransform",function() return V.Transform(V.VecAdd(w.player.pos,V.Vec(0,1.5,0)),w.player.rot) end)
 bind("GetCameraTransform",e.GetPlayerCameraTransform)
 bind("GetPlayerVelocity",function() return W.copy(w.velocity) end)
 bind("GetPlayerVehicle",function() return 0 end)
 bind("GetPlayerGrabBody",function() return 0 end)
 bind("IsPlayerGrounded",function() return w.grounded~=false end)
 bind("GetPlayerWalkingSpeed",function() return self.walking end)
 bind("SetPlayerWalkingSpeed",function(x) self.walking=x end,true)
 bind("SetPlayerParam",function(k,x) self.params[k]=x end,true)
 bind("GetPlayerAimInfo",function(o,dist)
  local d=V.TransformToParentVec(w.player,V.Vec(0,0,-1));local hit,dd,n,h=w:ray(o,d,dist or 100,filter())
  return hit,W.copy(o),V.VecAdd(o,V.VecScale(d,hit and dd or dist or 100)),d,n,dd,h
 end)
 bind("SetGravity",function(v) w.gravity=W.copy(v) end,true)
 bind("GetTime",function() return self.time end)
 bind("GetTimeStep",function() return self.dt end)
 bind("GetEventCount",function() return 0 end) -- no events in static fixture
 bind("GetEvent",function() error("event fixture is empty") end)
 bind("SetFloat",function(k,v) self.registry[k]=assert(tonumber(v)) end)
 bind("GetFloat",function(k) return tonumber(self.registry[k]) or 0 end)
 bind("SetString",function(k,v) self.registry[k]=tostring(v) end)
 bind("GetString",function(k) return tostring(self.registry[k] or "") end)
 bind("InputPressed",function(k) return self.input[k]==true and not self.previous[k] end)
 bind("InputDown",function(k) return self.input[k]==true end)
 bind("InputValue",function(k) local v=self.input[k];return type(v)=="number" and v or v and 1 or 0 end)
 bind("PauseMenuButton",function() return false end)
 local function line(p,q,r,g,b,a)
  self.lines[#self.lines+1]={a=W.copy(p),b=W.copy(q),color={r or 1,g or 1,b or 1,a or 1},side=side}
 end
 bind("DrawLine",line);bind("DebugLine",line)
 bind("DebugCross",function(p,r,g,b,a)
  for axis=1,3 do local u=V.Vec();u[axis]=.1;line(V.VecSub(p,u),V.VecAdd(p,u),r,g,b,a) end
 end)
 bind("DebugPrint",function(x) self.logs[#self.logs+1]=tostring(x) end)
 bind("ServerCall",function(name,...)
  assert(side=="client","ServerCall outside client");self:queue("server",name,...)
 end)
 bind("ClientCall",function(player,name,...)
  assert(side=="server","ClientCall outside server");assert(player==0 or player==1,"unsupported player");self:queue("client",name,...)
 end)
 -- Unknown declared APIs fail at call time with their exact name; optional
 -- feature probes still see nil, matching an unimplemented environment.
 return e
end
function H:queue(side,name,...)
 local prefix,fn=name:match("^(%a+)%.([%w_]+)$")
 assert(prefix==side and fn,"invalid RPC "..tostring(name))
 local args={n=select("#",...),...};self.rpc[#self.rpc+1]={side=side,fn=fn,args=W.copy(args)}
end
function H:load(code,name)
 assert(not self.serverEnv,"host already loaded")
 for _,side in ipairs({"server","client"}) do
  local env=self:makeEnv(side);self[side.."Env"]=env
  if type(code)=="table" then
   env.__hr_include=function(i)
    local unit=assert(code.units[i],"invalid include unit")
    local f=assert(loadstring(unit.source,"@"..unit.name));setfenv(f,env);return f()
   end
   env.__hr_include(code.entry)
  else
   local f=assert(loadstring(code,"@"..(name or "mod")));setfenv(f,env);f()
  end
 end
 local callbacks=0
 for _,side in ipairs({"server","client"}) do
  local env=self[side.."Env"]
  assert(not (env.init or env.tick or env.update or env.draw),"version-1 callbacks unsupported")
  for _,name in ipairs({"init","tick","update"}) do if type(env[side][name])=="function" then callbacks=callbacks+1 end end
 end
 assert(callbacks>0,"no supported version-2 lifecycle callbacks")
 self:invoke("server","init");self:sync();self:invoke("client","init");self:drain()
 return self
end
function H:sync() self.clientEnv.shared=W.copy(self.serverEnv.shared) end
function H:invoke(side,name,...)
 local env=self[side.."Env"];local fn=env[side][name]
 if not fn then return false end
 local snapshot=side=="client" and W.copy(env.shared) or nil
 fn(...)
 if snapshot then assert(equal(snapshot,env.shared),"client wrote shared state") end
 return true
end
function H:drain()
 local n=0
 while #self.rpc>0 do
  n=n+1;assert(n<=1000,"RPC cascade limit")
  local r=table.remove(self.rpc,1);if r.side=="client" then self:sync() end
  assert(self:invoke(r.side,r.fn,unpack(r.args,1,r.args.n)),"missing RPC target "..r.side.."."..r.fn)
 end
 self:sync()
end
function H:step(dt,input)
 assert(dt>0 and dt<=1/30+1e-8,"frame dt outside supported range")
 self.frame=self.frame+1;self.dt=dt;self.time=self.time+dt;self.lines={};self.calls={};self.input=input or {}
 -- Fixed update and variable ticks. Phase ordering is a documented runtime
 -- choice pending differential tests against the game, not a parity claim.
 self.acc=self.acc+dt
 local steps=0
 while self.acc>=1/60-1e-10 and steps<2 do
  self:invoke("server","update",1/60);self:sync();self:invoke("client","update",1/60)
  self.acc=self.acc-1/60;steps=steps+1
 end
 self:invoke("server","tick",dt);self:sync()
 self:invoke("client","tick",dt);self:drain()
 if self.draw then self:invoke("client","draw");self:drain() end
 self.previous=W.copy(self.input)
end
function H:lineCounts()
 local c={total=#self.lines,green=0,cyan=0,cells=0}
 for _,l in ipairs(self.lines) do local r,g=l.color[1],l.color[2]
  if r==.2 and g==.9 then c.green=c.green+1 elseif r==.2 and g==.85 then c.cyan=c.cyan+1
  elseif (r==.1 and g==.8) or r==.25 or (r==.95 and g==.2) or (r==1 and g==.65) or r==.65 or r==.60 then c.cells=c.cells+1 end
 end
 return c
end
return H
