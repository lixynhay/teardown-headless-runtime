function probeDown(position)
 local origin=VecAdd(position,Vec(0,1,0))
 QueryRequire("physical static")
 local hit,distance,normal,shape=QueryRaycast(origin,Vec(0,-1,0),200)
 if hit then
  assert(IsHandleValid(shape))
  DrawLine(origin,VecAdd(origin,Vec(0,-distance,0)),.2,.9,.3,1)
 end
 return hit,distance,shape
end
