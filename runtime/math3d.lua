-- Lua 5.1 vector/quaternion/rigid transform math (Y up, meters).
local M={}
function M.Vec(x,y,z) return {x or 0,y or 0,z or 0} end
function M.VecAdd(a,b) return {a[1]+b[1],a[2]+b[2],a[3]+b[3]} end
function M.VecSub(a,b) return {a[1]-b[1],a[2]-b[2],a[3]-b[3]} end
function M.VecScale(a,s) return {a[1]*s,a[2]*s,a[3]*s} end
function M.VecDot(a,b) return a[1]*b[1]+a[2]*b[2]+a[3]*b[3] end
function M.VecCross(a,b) return {a[2]*b[3]-a[3]*b[2],a[3]*b[1]-a[1]*b[3],a[1]*b[2]-a[2]*b[1]} end
function M.VecLength(a) return math.sqrt(M.VecDot(a,a)) end
function M.VecNormalize(a) local l=M.VecLength(a); if l<1e-14 then return M.Vec() end; return M.VecScale(a,1/l) end
function M.Quat(x,y,z,w) return {x or 0,y or 0,z or 0,w==nil and 1 or w} end
function M.QuatNormalize(q)
 local l=math.sqrt(q[1]^2+q[2]^2+q[3]^2+q[4]^2)
 assert(l>1e-14,"zero quaternion");return {q[1]/l,q[2]/l,q[3]/l,q[4]/l}
end
function M.QuatMul(a,b)
 local x,y,z,w=a[1],a[2],a[3],a[4]
 local X,Y,Z,W=b[1],b[2],b[3],b[4]
 return {w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z}
end
function M.QuatAxisAngle(axis,degrees)
 local u=M.VecNormalize(axis);local a=degrees*math.pi/360
 return {u[1]*math.sin(a),u[2]*math.sin(a),u[3]*math.sin(a),math.cos(a)}
end
function M.QuatRotateVec(q,v)
 local u={q[1],q[2],q[3]};local t=M.VecScale(M.VecCross(u,v),2)
 return M.VecAdd(v,M.VecAdd(M.VecScale(t,q[4]),M.VecCross(u,t)))
end
function M.QuatInverse(q) return {-q[1],-q[2],-q[3],q[4]} end
function M.Transform(p,q) return {pos=M.Vec(unpack(p or {})),rot=M.QuatNormalize(q or M.Quat())} end
function M.TransformToParentVec(t,v) return M.QuatRotateVec(t.rot,v) end
function M.TransformToLocalVec(t,v) return M.QuatRotateVec(M.QuatInverse(t.rot),v) end
function M.TransformToParentPoint(t,v) return M.VecAdd(t.pos,M.TransformToParentVec(t,v)) end
function M.TransformToLocalPoint(t,v) return M.TransformToLocalVec(t,M.VecSub(v,t.pos)) end
function M.TransformToParentTransform(a,b) return M.Transform(M.TransformToParentPoint(a,b.pos),M.QuatMul(a.rot,b.rot)) end
return M
