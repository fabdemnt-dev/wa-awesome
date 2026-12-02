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
