local code,w,interior=...
local H=require("runtime.host")
local V=require("runtime.math3d")
local h=H.new(w);h:load(code,"geometry-probe/main.lua")
for i=1,3 do h:step(1/60) end
assert(h.serverEnv.shared.enabled and h.serverEnv.shared.frames==3)
assert(h.serverEnv.shared.hit==true and h.serverEnv.shared.distance>=0,"probe did not find floor")
assert(h.clientEnv.shared.frames==3 and #h.lines==1,"client synchronization or debug capture failed")
if interior then
 local p=V.VecAdd(w.player.pos,{0,.55,0});local function filter() return {layers={physical=true,static=true},shapes={},bodies={}} end
 local hit,dist,n=w:ray(p,{0,-1,0},4,filter());assert(hit and n[2]>.5,"missing interior floor")
 local floorY=p[2]-dist
 hit,dist,n=w:ray(p,{0,1,0},4,filter());assert(hit and n[2]<-.5,"missing interior ceiling")
 local ceilingY=p[2]+dist;assert(ceilingY-floorY>.5)
 print(string.format("Interior ray heights %.3f / %.3f m",floorY,ceilingY))
end
print("PASS generic Lua map probe")
