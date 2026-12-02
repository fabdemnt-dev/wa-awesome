import test from 'node:test';
import assert from 'node:assert/strict';
import {start,arrival,choices,step,finished,delivered,clock} from './engine.js';
const walk=(...places)=>places.reduce(step,start());
test('preview is side-effect free and inaccessible destinations cannot be selected',()=>{
 const s=start(),before=structuredClone(s);
 assert.deepEqual(choices(s).map(m=>m.to),['square','home']);
 assert.equal(arrival(s,'florist'),null);
 assert.equal(step(s,'bakery'),null);
 assert.equal(arrival(s,'home').rough,true);
 assert.deepEqual(s,before);
});
test('rough roads crush only an undelivered cake',()=>{
 const bad=walk('home');
 assert.equal(bad.status.cake,'broken');
 assert.deepEqual(bad.events,[{id:'cake',reason:'broken'}]);
 const safe=walk('square','home','florist');
 assert.equal(safe.status.cake,'delivered');
 assert.equal(safe.status.flowers,'late');
});
test('deadlines are inclusive; crossing one minute after forfeits only the relevant parcel',()=>{
 const s=walk('square','florist','bridge','home');
 assert.equal(s.time,8);assert.equal(s.status.cake,'delivered');assert.equal(s.status.books,'waiting');
 const missed=walk('square','florist','bridge','library');
 assert.equal(missed.status.cake,'late');assert.equal(delivered(missed),2);
 assert.equal(clock(0),'19:48');assert.equal(clock(12),'20:00');
});
test('all legal routes contain one perfect route and a full run ends without extra moves',()=>{
 const wins=[];
 function explore(s){
   if(finished(s)){
     assert.deepEqual(choices(s),[]);assert.equal(step(s,'bakery'),null);
     if(delivered(s)===3)wins.push(s.route);
     return;
   }
   for(const move of choices(s))explore(step(s,move.to));
 }
 explore(start());
 assert.deepEqual(wins,[['bakery','square','florist','bridge','home','library']]);
});

import {missions,draw,readHistory,saveHistory,historyKey} from './missions.js';
import {openRoads,roadKey,roads,tutorial} from './engine.js';
test('tutorial and eight replay routes are all solvable, unique and force four distinct delivery orders',()=>{
 const routes=new Set(),orders=new Set();
 for(const mission of [tutorial,...missions]){
   const winners=[];
   function explore(s,order){
     if(finished(s)){
       if(delivered(s)===3)winners.push({route:s.route,order});
       return;
     }
     for(const m of choices(s)){
       if(m.events.some(e=>e.reason==='late'||e.reason==='broken'))continue;
       explore(step(s,m.to),[...order,...m.events.map(e=>e.id)]);
     }
   }
   explore(start(mission),[]);
   assert.equal(winners.length,1,mission.id);
   assert.ok(!routes.has(winners[0].route.join('/')),'not just a deadline variation');
   routes.add(winners[0].route.join('/'));orders.add(winners[0].order.join('/'));
   for(const key of mission.closed){
     assert.ok(roads.some(r=>roadKey(r)===key));
     assert.ok(!openRoads(mission).some(r=>roadKey(r)===key));
   }
 }
 assert.equal(orders.size,4);
});
test('shuffle draws all eight without repeats, persists between reloads and avoids the prior cycle’s last puzzle',()=>{
 const records=new Map(), storage={getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)};
 const ids=[];
 for(let i=0;i<missions.length;i++){
   const next=draw(readHistory(storage),()=>.57);
   ids.push(next.stage.id);assert.equal(next.history.seen.length,i+1);assert.equal(next.history.cycle,1);
   saveHistory(storage,next.history);
 }
 assert.equal(new Set(ids).size,8);
 const next=draw(readHistory(storage),()=>.57);
 assert.notEqual(next.stage.id,ids.at(-1));
 assert.deepEqual(next.history.seen,[next.stage.id]);assert.equal(next.history.cycle,2);
 records.set(historyKey,'not json');assert.equal(readHistory(storage),null);
 assert.doesNotThrow(()=>saveHistory({setItem(){throw Error('denied');}},next.history));
});
