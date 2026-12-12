import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {replaySgf} from "../scripts/historical-replay-audit.js";
import {createMatch,playMatchMove,BLACK,WHITE} from "../src/session.js";
import {extractLocalBoardHistory,findLocalBoardRepetitions,extractReciprocalKoPairs} from "../src/local-ko-evidence.js";
const readFixture=n=>readFile(new URL(`./fixtures/${n}`,import.meta.url),"utf8");
const m=(color,point,capturedPoints=[])=>({color,point,capturedPoints});
const pattern=n=>Array.from({length:n},(_,i)=>[m(i%2?WHITE:BLACK,100+i,[200+i]),m(i%2?BLACK:WHITE,200+i,[100+i])]).flat();
test("known-answer reciprocal exchanges distinguish single, double, triple and complex candidates",()=>{for(const [n,k] of [[1,"single-ko-candidate"],[2,"double-ko-candidate"],[3,"triple-ko-candidate"],[4,"complex-ko-candidate"]]){const r=extractReciprocalKoPairs(pattern(n));assert.equal(r.kind,k);assert.equal(r.distinctExchanges,n);assert.equal(r.confidence,"candidate-only");}});
test("multi-stone and non-reciprocal captures are not classified as simple ko",()=>{const r=extractReciprocalKoPairs([m(BLACK,100,[200,201]),m(WHITE,200,[100]),m(BLACK,300,[301])]);assert.equal(r.kind,"no-reciprocal-ko-evidence");});
test("local cycle requires exact repeated local state",()=>{const h=[{stateAfterMove:0,anchor:"aa",key:"BW/.."},{stateAfterMove:1,anchor:"aa",key:"WB/.."},{stateAfterMove:2,anchor:"aa",key:"BW/.."}];assert.deepEqual(findLocalBoardRepetitions(h),[{anchor:"aa",priorMove:0,repeatAtMove:2,period:2}]);assert.deepEqual(findLocalBoardRepetitions(h.slice(0,2)),[]);});
test("1975 record remains unresolved unless local closure and referee rule are independently proven",async()=>{const [sgf,a]=await Promise.all([readFixture("kato-masao-cho-chikun-triple-ko-1975.sgf"),readFixture("historical-local-board-audit.json")]);const replay=replaySgf(sgf),audit=JSON.parse(a);assert.equal(replay.moveCount,156);assert.deepEqual(replay.errors,[]);assert.deepEqual(replay.repeats,[]);const anchors=audit.tripleKo1975.cwiTopologyAnchors.anchors;assert.equal(anchors.length,4);for(const p of anchors){const h=extractLocalBoardHistory(replay.snapshots,replay.size,p.pointSgf,3);assert.equal(h.length,157);assert.deepEqual(h[p.stateAfterMove].rows,p.window.rows);}
const evidence=extractReciprocalKoPairs(replay.moves,{fromMove:134,toMove:156});assert.equal(evidence.confidence,"candidate-only");assert.match(evidence.warning,/do not prove a local cycle/);
const moves=[...sgf.matchAll(/;([BW])\[([a-s]{2})?\]/g)].map(x=>({color:x[1]==="B"?BLACK:WHITE,coord:x[2]||""}));let game=createMatch();for(let i=0;i<moves.length;i++){assert.equal(moves[i].color,i%2?WHITE:BLACK);game=playMatchMove(game,moves[i].coord.charCodeAt(0)-97,moves[i].coord.charCodeAt(1)-97);}assert.equal(game.moveNumber,156);assert.equal(game.phase,"playing");assert.equal(game.repetition,null);assert.equal(game.result,null);});
