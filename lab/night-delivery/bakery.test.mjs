import test from 'node:test';
import assert from 'node:assert/strict';
import {start,arrival,choices,step,finished,delivered,WAIT} from './engine.js';
import {bakeryStage} from './bakery.js';
import {missions} from './missions.js';
const walk=(...path)=>path.reduce(step,start(bakeryStage));
test('cake starts at the bakery and can only be picked up after it is ready',()=>{
 const s=start(bakeryStage);
 assert.equal(s.at,'depot');assert.equal(s.status.cake,'pickup');
 assert.equal(arrival(s,WAIT),null);
 const early=walk('square','oven');
 assert.equal(early.time,4);assert.equal(early.status.cake,'pickup');
 const wait=arrival(early,WAIT);assert.equal(wait.time,7);
 assert.deepEqual(wait.events,[{id:'cake',reason:'picked'},{id:'books',reason:'late'}]);
 const picked=step(early,WAIT);
 assert.equal(picked.at,'oven');assert.equal(picked.status.cake,'waiting');
 assert.deepEqual(picked.route,early.route);assert.equal(early.status.cake,'pickup');
 assert.equal(arrival(picked,WAIT),null);
 assert.equal(walk('square','florist','oven').status.cake,'waiting');
});
test('a steep road will not damage an uncollected cake, but will after pickup',()=>{
 assert.equal(walk('square','florist','home').status.cake,'pickup');
 assert.equal(walk('square','florist','oven','florist','home').status.cake,'broken');
});
test('an on-time route exists and the original eight mission IDs are unchanged',()=>{
 const winners=[];
 function visit(s,actions){
   if(finished(s)){if(delivered(s)===3)winners.push({time:s.time,actions});return;}
   for(const m of choices(s)){
     if(m.events.some(e=>['late','broken'].includes(e.reason)))continue;
     visit(step(s,m.to),[...actions,m.to]);
   }
 }
 visit(start(bakeryStage),[]);
 assert.deepEqual(winners,[{time:15,actions:['library','oven','florist','oven','home']}]);
 assert.deepEqual(missions.map(m=>[m.id,m.number]),Array.from({length:8},(_,i)=>['n0'+(i+1),i+1]));
});
