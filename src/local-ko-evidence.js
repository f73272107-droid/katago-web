const COORDS="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
export function extractLocalBoardHistory(snapshots,size,coord,radius=3){
 if(!Array.isArray(snapshots)||!Number.isInteger(size)||size<2||!Number.isInteger(radius)||radius<0)throw new TypeError("Invalid local-history arguments.");
 if(typeof coord!=="string"||coord.length!==2)throw new TypeError("A two-letter SGF coordinate is required.");
 const x=COORDS.indexOf(coord[0]),y=COORDS.indexOf(coord[1]);if(x<0||y<0||x>=size||y>=size)throw new RangeError("SGF point outside board.");
 const bounds={minX:Math.max(0,x-radius),maxX:Math.min(size-1,x+radius),minY:Math.max(0,y-radius),maxY:Math.min(size-1,y+radius)};
 return snapshots.map((s,stateAfterMove)=>{if(typeof s!=="string"||s.length!==size*size)throw new TypeError("Invalid board snapshot.");const rows=[];for(let r=bounds.minY;r<=bounds.maxY;r++)rows.push(s.slice(r*size+bounds.minX,r*size+bounds.maxX+1));return{stateAfterMove,anchor:coord,bounds:{...bounds},rows,key:rows.join("/")};});
}
export function findLocalBoardRepetitions(history){
 if(!Array.isArray(history))throw new TypeError("History must be an array.");const seen=new Map(),out=[];
 for(const s of history){if(!s||typeof s.key!=="string"||!Number.isInteger(s.stateAfterMove))throw new TypeError("Malformed local state.");if(seen.has(s.key)){const priorMove=seen.get(s.key);out.push({anchor:s.anchor,priorMove,repeatAtMove:s.stateAfterMove,period:s.stateAfterMove-priorMove});}else seen.set(s.key,s.stateAfterMove);}
 return out;
}
/** Reciprocal single-stone captures are candidates only, not proof of a ko cycle. */
export function extractReciprocalKoPairs(moves,{fromMove=1,toMove=moves?.length}={}){
 if(!Array.isArray(moves)||!Number.isInteger(fromMove)||!Number.isInteger(toMove)||fromMove<1||toMove>moves.length||fromMove>toMove)throw new TypeError("Invalid move interval.");
 const slice=moves.slice(fromMove-1,toMove),pairs=[];
 for(let i=0;i<slice.length;i++){const a=slice[i];if(!a||!Number.isInteger(a.point)||!Array.isArray(a.capturedPoints)||a.capturedPoints.length!==1)continue;const captured=a.capturedPoints[0];
 for(let j=i+1;j<slice.length;j++){const b=slice[j];if(b.color===a.color&&a.color!==undefined)continue;if(b.point===captured&&b.capturedPoints?.length===1&&b.capturedPoints[0]===a.point){pairs.push({firstMove:fromMove+i,recaptureMove:fromMove+j,playedPoint:a.point,capturedPoint:captured});break;}}}
 const exchanges=new Set(pairs.map(p=>[Math.min(p.playedPoint,p.capturedPoint),Math.max(p.playedPoint,p.capturedPoint)].join(":")));
 const n=exchanges.size,kind=n===1?"single-ko-candidate":n===2?"double-ko-candidate":n===3?"triple-ko-candidate":n>3?"complex-ko-candidate":"no-reciprocal-ko-evidence";
 return{kind,confidence:"candidate-only",distinctExchanges:n,pairs,fromMove,toMove,warning:"Reciprocal captures alone do not prove a local cycle or determine a referee ruling."};
}