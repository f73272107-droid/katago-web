import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { replaySgf } from "../scripts/historical-replay-audit.js";
// CWI source topology and SGF replay snapshots are checked independently of referee status.
const readFixture=(name)=>readFile(new URL(`./fixtures/${name}`,import.meta.url),"utf8");
const col=(x)=>String.fromCharCode(65+x+(x>=8?1:0));
const patch=(snap,c,r=3)=>{const x0=c.charCodeAt(0)-97,y0=c.charCodeAt(1)-97,rows=[];for(let y=Math.max(0,y0-r);y<=Math.min(18,y0+r);y++){let row="";for(let x=Math.max(0,x0-r);x<=Math.min(18,x0+r);x++)row+=snap[y*19+x];rows.push(row);}return{origin:`${col(Math.max(0,x0-r))}${19-Math.max(0,y0-r)}`,rows};};
test("1975 triple-ko topology anchors match the CWI-described J19, T17, T16 and L18 board windows",async()=>{
 const report=JSON.parse(await readFixture("historical-local-board-audit.json"));
 const sgf=await readFixture("kato-masao-cho-chikun-triple-ko-1975.sgf");
 const replay=replaySgf(sgf),anchors=report.tripleKo1975.cwiTopologyAnchors.anchors;
 assert.equal(anchors.length,4);
 for(const a of anchors) assert.deepEqual(a.window,patch(replay.snapshots[a.stateAfterMove],a.pointSgf));
 assert.deepEqual(anchors.map(a=>[a.stateAfterMove,a.pointGo]),[[134,"J19"],[146,"T17"],[146,"T16"],[146,"L18"]]);
});
