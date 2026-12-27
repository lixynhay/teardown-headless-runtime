-- Lightweight room, window wall, high roof and massive implicit ground.
return {
 minimum={0,0,0},maximum={128,96,128},player={66,2,66},
 shapes={
  {id="floor",size={960,10,1280},pos={0,0,0},fill="rock"},
  {id="wall",size={10,40,60},pos={62,1,63},fill="brick"},
  {id="ceiling",size={80,2,60},pos={62,4,63},fill="wood"},
  {id="high_roof",size={40,10,40},pos={64,64,64},fill="wood"},
  {id="vertical",size={10,70,70},pos={63.5,1,61},fill="rock"}
 }
}
