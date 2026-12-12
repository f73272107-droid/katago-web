import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { replaySgf } from "../scripts/historical-replay-audit.js";
const readFixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const col = (x) => String.fromCharCode(65 + x + (x >= 8 ? 1 : 0));
const go = (s) => `${col(s.charCodeAt(0)-97)}${19-(s.charCodeAt(1)-97)}`;
const patch = (snap,c) => {
 const x0=c.charCodeAt(0)-97,y0=c.charCodeAt(1)-97,rows=[];
 for(let y=Math.max(0,y0-3);y<=Math.min(18,y0+3);y++){let row="";for(let x=Math.max(0,x0-3);x<=Math.min(18,x0+3);x++)row+=snap[y*19+x];rows.push(row);}
 return {origin:`${col(Math.max(0,x0-3))}${19-Math.max(0,y0-3)}`,rows};
};
test("1975 prelude moves 142-143 retain replay-derived multi-stone capture snapshots",async()=>{
 const report=JSON.parse(await readFixture("fixtures/historical-local-board-audit.json"));
 const sgf=await readFixture("fixtures/kato-masao-cho-chikun-triple-ko-1975.sgf");
 const replay=replaySgf(sgf),items=report.tripleKo1975.preludeCaptures.moves;
 assert.deepEqual(items.map(x=>[x.move,x.playedSgf,x.capturedSgf]),[[142,"sc",["sd","se"]],[143,"sd",["sc"]]]);
 for(const item of items) for(const local of item.localSnapshots){
  const n=item.move,c=local.capturedSgf;
  assert.deepEqual(local.before,patch(replay.snapshots[n-1],c));
  assert.deepEqual(local.after,patch(replay.snapshots[n],c));
  assert.equal(local.capturedGo,go(c));
 }
});
