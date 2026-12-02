import test from 'node:test';
import assert from 'node:assert/strict';
import {create,cpuChoices,roundsFor,current,neighbors,proposal,place,buy,advance,price,cpu,score} from './engine.js';
const fixture=()=>{const g=create(2,0,()=>.5);g.board.fill(null);g.hand=[0,2,26];return g;};
test('placement preview has no side effects; isolated shops are independent',()=>{
 const g=fixture(),before=structuredClone(g);
 assert.equal(proposal(g,0).target,null);
 assert.deepEqual(g,before);assert.equal(proposal(g,1),null);
 assert.ok(place(g,0));assert.equal(g.board[0].street,null);assert.equal(buy(g,0),false);
 assert.deepEqual(neighbors(5),[4,11]);
});
test('connected shops found a street, grant a share and allow only two purchases',()=>{
 const g=fixture();g.board[1]={street:null};
 assert.equal(proposal(g,0).fresh,true);
 assert.ok(place(g,0));assert.equal(g.board[1].street,0);
 assert.equal(g.players[0].shares[0],1);assert.equal(price(g,0),200);
 assert.ok(buy(g,0));assert.ok(buy(g,0));assert.equal(buy(g,0),false);assert.equal(g.players[0].cash,600);
});
test('merger respects pre-merger values, pays both players and clears absorbed shares',()=>{
 const g=fixture();for(const i of [0,1,6])g.board[i]={street:0};for(const i of [3,4])g.board[i]={street:1};
 g.players[0].shares[1]=1;g.players[1].shares[1]=2;
 const m=proposal(g,2);assert.deepEqual(m.absorbed,[1]);assert.deepEqual(m.payouts,[200,800]);
 assert.ok(place(g,2));assert.equal(g.board[4].street,0);
 assert.deepEqual(g.players.map(p=>p.cash),[1200,1800]);assert.deepEqual(g.players.map(p=>p.shares[1]),[0,0]);
 assert.equal(price(g,0),400);
});
test('ties in a merger use stable street order and split majority bonus',()=>{
 const g=fixture();g.board[1]={street:0};g.board[0]={street:0};g.board[3]={street:1};g.board[4]={street:1};
 g.players.forEach(p=>p.shares[1]=1);const m=proposal(g,2);
 assert.equal(m.target,0);assert.deepEqual(m.payouts,[400,400]);
});
test('festival pays once and eight rounds finish with cash plus remaining shares',()=>{
 const g=create(1,1,()=>.5);
 for(let round=1;round<=g.rounds;round++){
   assert.equal(g.hand.length,4);
   assert.equal(new Set(g.hand).size,4);
   const m=g.hand.map(i=>proposal(g,i)).find(p=>p.fresh)||proposal(g,g.hand[0]);assert.ok(place(g,m.i));
   assert.ok(advance(g));assert.ok(cpu(g));
 }
 assert.equal(g.turn,16);assert.equal(g.phase,'end');assert.equal(advance(g),false);
 assert.equal(g.log.filter(x=>x.startsWith('週末マルシェ')).length,1);
 assert.ok(g.players.every(p=>score(g,p)>=p.cash));
});
test('across 200 shuffled games, every offered move is legal and all stocks settle cleanly',()=>{
 for(let seed=1;seed<=200;seed++){
   let n=seed;
   const rnd=()=>((n=Math.imul(n,1664525)+1013904223|0)>>>0)/4294967296;
   const g=create(1,1,rnd);
   while(g.phase!=='end'){
     assert.ok(g.hand.every(i=>!g.board[i]&&proposal(g,i)));
     if(g.turn%2){assert.ok(cpu(g));continue;}
     const m=g.hand.map(i=>proposal(g,i)).find(p=>p.absorbed.length||p.fresh)||proposal(g,g.hand[0]);
     assert.ok(place(g,m.i));
     for(let k=0;k<4;k++)buy(g,k);
     assert.ok(advance(g));
   }
   assert.equal(g.board.filter(Boolean).length,20);
   assert.ok(g.players.every(p=>Number.isInteger(score(g,p))&&p.cash>=0));
   for(const p of g.players)for(let k=0;k<4;k++)if(!g.board.some(c=>c?.street===k))assert.equal(p.shares[k],0);
 }
});
test('all nine legal human/CPU setups, default, and bounds',()=>{
 assert.deepEqual([1,2,3,4].map(cpuChoices),[[1,2,3],[0,1,2],[0,1],[0]]);
 for(const h of [1,2,3,4])for(const c of cpuChoices(h)){
   const g=create(h,c);
   assert.equal(g.humans,h);assert.equal(g.cpus,c);
   assert.deepEqual(g.players.map(p=>p.cpu),[...Array(h).fill(false),...Array(c).fill(true)]);
   assert.equal(new Set(g.players.map(p=>p.name)).size,h+c);
   assert.equal(g.rounds,roundsFor(h+c));assert.equal(g.rounds,h+c===4?6:8);
 }
 for(const seats of [[1,0],[2,3],[4,1],[0,2],[5,0],[2,1.5]])
   assert.throws(()=>create(...seats),RangeError);
 assert.deepEqual([create().humans,create().cpus],[1,1]);
});
test('three-way maximum shareholder split is integral and a fourth player can receive nothing',()=>{
 const g=create(4,0,()=>.5);g.board.fill(null);g.hand=[2];g.board[0]={street:0};g.board[1]={street:0};g.board[3]={street:1};g.board[4]={street:1};
 for(let i=0;i<3;i++)g.players[i].shares[1]=1;
 const expected=[333,333,333,0];
 assert.deepEqual(proposal(g,2).payouts,expected);
 assert.ok(place(g,2));
 assert.deepEqual(g.players.map(p=>p.cash),expected.map(v=>v+1000));
});
test('all nine setups finish across different mixes; every seat gets equal turns and festival pays once',()=>{
 for(const h of [1,2,3,4])for(const c of cpuChoices(h))for(let seed=1;seed<=48;seed++){
   let n=seed;
   const rnd=()=>((n=Math.imul(n,1664525)+1013904223|0)>>>0)/4294967296;
   const g=create(h,c,rnd), actions=Array(h+c).fill(0);
   while(g.phase!=='end'){
     const seat=g.players.indexOf(current(g));actions[seat]++;
     const m=g.hand.map(i=>proposal(g,i));
     assert.equal(m.length,4);assert.ok(m.every(Boolean));
     if(current(g).cpu){assert.ok(cpu(g));continue;}
     assert.equal(cpu(g),false);
     assert.ok(place(g,(m.find(p=>p.absorbed.length||p.fresh)||m[0]).i));
     for(let k=0;k<4;k++)buy(g,k);
     assert.ok(advance(g));
   }
   assert.deepEqual(actions,Array(h+c).fill(g.rounds));
   assert.equal(g.board.filter(Boolean).length,4+g.rounds*(h+c));
   assert.equal(g.log.filter(l=>l.startsWith('週末マルシェ')).length,1);
   assert.ok(g.players.every(p=>Number.isInteger(score(g,p))&&p.cash>=0));
 }
});
