import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
export const runtimeRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let cached;
export function findLua(){
 if(cached)return cached;
 const configured=process.env.TEARDOWN_LUA51;
 const fallback=path.join(os.homedir(),'.local','share','lua','lua-5.1.5',process.platform==='win32'?'lua5.1.exe':'lua');
 const candidates=configured?[configured]:['lua5.1','lua51','lua',...(fs.existsSync(fallback)?[fallback]:[])];
 for(const exe of candidates){
  const r=spawnSync(exe,['-v'],{encoding:'utf8',timeout:5000,windowsHide:true});
  if(!r.error&&r.status===0&&/\bLua 5\.1(?:\.|\s|$)/.test((r.stdout||'')+' '+(r.stderr||'')))return cached=exe;
 }
 throw Error('Lua 5.1 executable not found. Set TEARDOWN_LUA51 to a native Lua 5.1 executable, or put Lua 5.1 on PATH.');
}
export function runProgram(exe,args,cwd=runtimeRoot,input){
 const p=spawnSync(exe,args,{cwd,input,encoding:'utf8',maxBuffer:16*1024*1024,timeout:180000,windowsHide:true});
 if(p.error)throw p.error;if(p.stdout)process.stdout.write(p.stdout);if(p.stderr)process.stderr.write(p.stderr);
 if(p.status!==0)throw Error('process failed: '+exe+' ('+p.status+')');
 return p.stdout;
}
export function runLua(source){return runProgram(findLua(),['-'],runtimeRoot,source)}
