import path from 'node:path';
import { bundleMod, importScene, luaValue } from './tools/loader.mjs';
import { runProgram, runLua, runtimeRoot } from './tools/execute.mjs';
import { maps } from './fixtures/game-maps.mjs';
const args=process.argv.slice(2);
const get=k=>{const at=args.indexOf(k);return at<0?null:args[at+1]};
const game=get('--game-root')||process.env.TEARDOWN_GAME_ROOT||(process.platform==='win32'?'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Teardown':null);
const options=()=>({rawVox:args.includes('--raw-vox'),graphVox:args.includes('--graph-vox'),geometryPreview:args.includes('--geometry-preview')});
function bundle(mod,entry='main.lua'){
 const b=bundleMod(mod,entry);console.log(JSON.stringify({bundled:b.files.length}));return luaValue({entry:b.entry,units:b.units});
}
async function loadScene(filename,opts={}){
 if(!filename)throw Error('--scene requires XML file');
 const scene=await importScene(filename,opts);
 console.log(JSON.stringify({import:{shapes:scene.spec.shapes.length,bodies:scene.spec.bodies.length,notes:scene.notes,sceneScriptsNotExecuted:scene.scripts,stats:scene.stats}}));
 return scene;
}
function probeBundle(){return bundle(path.join(runtimeRoot,'examples','geometry-probe'));}
function core(){
 runProgram(process.execPath,['--test','tests/loader.test.mjs','tests/vox-graph.test.mjs','tests/vox-base.test.mjs']);
 runLua('dofile("tests/core.lua")');
 const code=probeBundle();
 runLua('local W=require("runtime.scene");local w=W.instantiate(dofile("fixtures/room.lua"));local test=assert(loadfile("tests/map-smoke.lua"));test('+code+',w,false)');
}
async function gameMaps(){
 if(!game)throw Error('--maps requires --game-root or TEARDOWN_GAME_ROOT');
 const code=probeBundle();
 for(const map of maps){
  console.log('MAP '+map.name);
  const scene=await loadScene(path.join(game,map.file),{rawVox:map.rawVox,graphVox:map.graphVox,geometryPreview:map.geometryPreview});
  if(map.cutVoxels!==undefined && map.cutVoxels!==scene.stats.cutVoxels)throw Error('map opening-count drift');
  runLua('local S=require("runtime.scene");local V=require("runtime.math3d");local w=S.instantiate('+scene.lua+');'+
   (map.player?'w.player=V.Transform('+luaValue(map.player)+');':'')+
   'local count=0;local shapes=0;for _,s in pairs(w.shapes) do count=count+s.count;shapes=shapes+1 end;'+
   'assert(count=='+map.voxels+' and shapes=='+map.shapes+',"map content drift");print("Occupied voxels:",count,"shapes:",shapes);'+
   'local test=assert(loadfile("tests/map-smoke.lua"));test('+code+',w,'+(map.interior?'true':'false')+')');
 }
}
try {
 if(args.includes('--test'))core();
 else if(args.includes('--maps'))await gameMaps();
 else if(args.includes('--run')){
  const mod=get('--run');if(!mod)throw Error('--run requires mod root');
  const count=Number(get('--frames')||120);if(!Number.isInteger(count)||count<1||count>10000)throw Error('invalid frame count');
  const code=bundle(mod,get('--entry')||'main.lua'),scene=get('--scene')?await loadScene(get('--scene'),options()):null;
  runLua('local H=require("runtime.host");local S=require("runtime.scene");local w=S.instantiate('+
   (scene?scene.lua:'dofile("fixtures/room.lua")')+');local h=H.new(w);h:load('+code+');for i=1,'+ count+
   ' do h:step(1/60);print(string.format(\'{"frame":%d,"time":%.6f,"queries":%d,"lines":%d,"impulses":%d}\',i,h.time,(h.calls.QueryRaycast or 0)+(h.calls.QueryAabbShapes or 0)+(h.calls.QueryAabbBodies or 0),#h.lines,#w.impulses)) end');
 }else if(args.includes('--scene')){
  const scene=await loadScene(get('--scene'),options());
  runLua('local S=require("runtime.scene");local w=S.instantiate('+scene.lua+');local total=0;for _,s in pairs(w.shapes) do total=total+s.count end;print("Imported occupied voxels:",total)');
 }else console.log('Teardown Headless Runtime v0.2.0\nnode runner.mjs --test\nnode runner.mjs --maps [--game-root <game directory>]\nnode runner.mjs --scene <main.xml> [--raw-vox|--graph-vox|--geometry-preview]\nnode runner.mjs --run <mod directory> [--entry main.lua] [--scene <main.xml>] [--raw-vox|--graph-vox|--geometry-preview] [--frames 120]');
}catch(e){console.error(e.message);process.exitCode=1;}
