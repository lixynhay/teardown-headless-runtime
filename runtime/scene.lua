-- Scene specs use meters, Y-up, and local rigid transforms.
local V=require("runtime.math3d")
local W=require("runtime.world")
local S={}
function S.instantiate(spec)
 local w=W.new(spec.minimum,spec.maximum);w.player=V.Transform(spec.player or {0,2,0},spec.playerRot)
 local ids={}
 for _,b in ipairs(spec.bodies or {}) do
  assert(type(b.id)=="string" and not ids[b.id],"duplicate body ID");ids[b.id]=w:addBody(b)
 end
 for i,s in ipairs(spec.shapes or {}) do
  local h=s.body and assert(ids[s.body],"unknown body") or 1
  local sh=w:addShape(h,s);if s.id then assert(not ids[s.id],"duplicate shape ID");ids[s.id]=sh end
 end
 return w,ids
end
return S
