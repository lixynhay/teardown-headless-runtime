#version 2
#include "probe.lua"
function server.init()
 shared.frames=0
 shared.enabled=false
end
function server.enable()
 shared.enabled=true
end
function server.tick(dt)
 shared.frames=shared.frames+1
 if shared.enabled then
  local p=GetPlayerTransform().pos
  shared.hit,shared.distance,shared.shape=probeDown(p)
 end
end
function client.init()
 ServerCall("server.enable")
end
function client.tick(dt)
 assert(shared.frames>=1)
end
