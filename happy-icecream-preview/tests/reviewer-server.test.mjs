import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { makeServer } from '../server.mjs';

async function fixture(t, options={}) {
  let time=10_000;
  const server=makeServer({now:()=>time,countdownMs:100,anticipationMs:50,...options});
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base=`http://127.0.0.1:${server.address().port}`;
  async function api(path, payload={}, headers={}) {
    const response=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(payload)});
    return {status:response.status,...await response.json()};
  }
  async function room(count,rounds=2) {
    const host=await api('create',{players:count,rounds,name:'Host'}); assert.equal(host.status,200);
    const seats=[host];
    for(let i=1;i<count;i++) seats.push(await api('join',{code:host.code,name:`Guest ${i}`}));
    const credentials=seats.map(s=>({code:s.code,token:s.token}));
    const start=await api('start',credentials[0]); assert.equal(start.status,200);
    return {seats,credentials,roundId:start.view.roundId};
  }
  return {api,room,base,advance:n=>{time+=n;}};
}

test('reviewer: API keeps answers and participant tokens private until reveal',async t=>{
  const f=await fixture(t),r=await f.room(4);
  const answers=['ねこ','ねこ','いぬ','いぬ'];
  for(let i=0;i<4;i++) {
    const result=await f.api('answer',{...r.credentials[i],answer:answers[i],roundId:r.roundId});
    assert.equal(result.status,200); assert.equal(result.view.answers,null); assert.deepEqual(result.view.groups,[]);
    assert.equal('token' in result,false);
    assert.ok(result.roster.every(p=>!('token' in p)));
    assert.ok(result.view.players.every(p=>!('token' in p)&&!('answer' in p)));
  }
  const pending=await f.api('state',r.credentials[1]);assert.equal(pending.view.phase,'ready');
  f.advance(99);assert.equal((await f.api('state',r.credentials[3])).view.answers,null);
  f.advance(1);const revealed=await f.api('state',r.credentials[2]);
  assert.equal(revealed.view.phase,'revealed');assert.deepEqual(revealed.view.answers.map(a=>a.text),answers);
});

test('reviewer: concurrent 2+2 groups score once per group and block next until both resolved',async t=>{
  const f=await fixture(t),r=await f.room(4);
  const answer=await Promise.all(r.credentials.map((c,i)=>f.api('answer',{...c,roundId:r.roundId,answer:i<2?'ねこ':'いぬ'})));
  assert.ok(answer.every(a=>a.status===200));
  f.advance(100);
  assert.equal((await f.api('buzz',{...r.credentials[0],roundId:r.roundId})).status,400);
  f.advance(50);
  const first=await Promise.all([0,1,0,1,0,1].map(i=>f.api('buzz',{...r.credentials[i],roundId:r.roundId})));
  assert.ok(first.some(x=>x.status===200));
  const partial=await f.api('state',r.credentials[0]);
  assert.equal(partial.view.phase,'revealed');assert.equal(partial.view.players.reduce((n,p)=>n+p.scoops,0),1);
  assert.equal((await f.api('next',{...r.credentials[0],roundId:r.roundId})).code,'ROUND_UNRESOLVED');
  await Promise.all([2,3,2,3,2,3].map(i=>f.api('buzz',{...r.credentials[i],roundId:r.roundId})));
  const complete=await f.api('state',r.credentials[0]);
  assert.equal(complete.view.phase,'roundComplete');assert.equal(complete.view.players.reduce((n,p)=>n+p.scoops,0),2);
  assert.equal(complete.view.groups.filter(g=>g.winnerId!==null).length,2);
  assert.ok(complete.view.players.every(p=>p.scoops<=1));
  const next=await f.api('next',{...r.credentials[0],roundId:r.roundId});
  assert.equal(next.view.roundNumber,2);assert.equal(next.view.answers,null);
  assert.equal((await f.api('next',{...r.credentials[0],roundId:r.roundId})).status,409);
});

test('reviewer: group plus singleton; authorization, finish, repeat, reset, stale action guards',async t=>{
  const f=await fixture(t),r=await f.room(3,1);
  for(let i=0;i<3;i++)await f.api('answer',{...r.credentials[i],roundId:r.roundId,answer:i<2?'ねこ':'いぬ'});
  f.advance(150);
  assert.equal((await f.api('buzz',{...r.credentials[2],roundId:r.roundId})).code,'NO_MATCH');
  for(let i=0;i<3;i++)assert.equal((await f.api('buzz',{...r.credentials[0],roundId:r.roundId})).status,200);
  assert.equal((await f.api('next',{...r.credentials[1],roundId:r.roundId})).status,403);
  const end=await f.api('next',{...r.credentials[0],roundId:r.roundId});assert.equal(end.view.phase,'finished');
  const endAgain=await f.api('next',{...r.credentials[0],roundId:r.roundId});assert.equal(endAgain.view.phase,'finished');
  assert.deepEqual(end.view.players.map(p=>p.scoops),[1,0,0]);
  assert.equal((await f.api('reset',{...r.credentials[1],roundId:r.roundId})).status,403);
  const reset=await f.api('reset',{...r.credentials[0],roundId:r.roundId});assert.equal(reset.status,200);
  assert.equal(reset.view.roundNumber,1);assert.equal(reset.view.phase,'answering');assert.deepEqual(reset.view.players.map(p=>p.scoops),[0,0,0]);
  assert.notEqual(reset.view.roundId,r.roundId);
  for(const path of ['answer','buzz','next','reset']) {
    assert.equal((await f.api(path,{...r.credentials[0],roundId:r.roundId,answer:'ねこ'})).status,409,path+' stale');
    assert.equal((await f.api(path,{...r.credentials[0],answer:'ねこ'})).status,409,path+' missing token');
  }
  const state=await f.api('state',r.credentials[0]);assert.equal(state.view.roundId,reset.view.roundId);
});

test('reviewer: input routing, source file allowlist, origin and authentication boundaries',async t=>{
  const f=await fixture(t),r=await f.room(2);
  for(const path of ['/engine.js','/server.mjs','/package.json','/tests/engine.test.mjs','/../server.mjs','/references/video1-contact.jpg']) {
    assert.equal((await fetch(f.base+path)).status,404,path);
  }
  const root=await fetch(f.base+'/');assert.equal(root.status,200);assert.match(root.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal((await fetch(f.base+'/api/state')).status,405);
  assert.equal((await f.api('state',r.credentials[0],{Origin:'https://outside.invalid'})).status,403);
  assert.equal((await f.api('state',{code:r.seats[0].code,token:'x'.repeat(48)})).status,403);
  assert.equal((await f.api('state',{code:r.seats[0].code,token:'😀'.repeat(24)})).status,403,'Unicode invalid token should be normal auth rejection');
});

test('reviewer: invalid invisible/control names rejected before poisoning a full lobby',async t=>{
  const f=await fixture(t);
  for(const invalid of ['\u200b','\u0000','\u200d\u2060','hello\u0000world']) {
    const created=await f.api('create',{players:2,rounds:1,name:invalid});
    assert.equal(created.status,400,`create must reject ${JSON.stringify(invalid)}`);
  }
  const host=await f.api('create',{players:2,rounds:1,name:'Host'});
  const badJoin=await f.api('join',{code:host.code,name:'\u200b'});assert.equal(badJoin.status,400);
  const validJoin=await f.api('join',{code:host.code,name:'Guest'});assert.equal(validJoin.status,200);
  assert.equal((await f.api('start',{code:host.code,token:host.token})).status,200);
});

test('reviewer: final-seat concurrent joins cannot exceed capacity and room expiry is enforced',async t=>{
  const f=await fixture(t,{roomTtlMs:500});
  const host=await f.api('create',{players:2,rounds:1,name:'Host'});
  const attempts=await Promise.all(Array.from({length:8},(_,i)=>f.api('join',{code:host.code,name:`Guest ${i}`})));
  assert.equal(attempts.filter(x=>x.status===200).length,1);
  const state=await f.api('state',{code:host.code,token:host.token});assert.equal(state.roster.length,2);
  f.advance(501);assert.equal((await f.api('state',{code:host.code,token:host.token})).status,410);
});
