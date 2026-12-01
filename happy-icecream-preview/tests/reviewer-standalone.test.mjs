import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {makeLocalTransport} from '../local-transport.js';

const prompts=[{text:'同じ動物は？',options:['ねこ','いぬ','うさぎ','パンダ'],icons:['🐈','🐕','🐇','🐼']},{text:'自由回答',options:null}];
function fixture(){
  let time=10000;const changes=[];
  const transport=makeLocalTransport({prompts,now:()=>time,countdownMs:100,anticipationMs:50,onChange:r=>changes.push(r)});
  const request=async(path,payload={})=>{const r=await transport.request(path,payload);return {ok:r.ok,status:r.status,...await r.json()};};
  const seat=i=>transport.identity('p'+i);
  const game=async(count=4,rounds=2)=>{assert.equal((await request('create',{players:count,rounds,name:'Host'})).ok,true);return await request('start',seat(1));};
  return {request,seat,game,advance:n=>time+=n,changes};
}

test('reviewer standalone: explicit configuration, arbitrary valid counts, no CPU or external seats',async()=>{
  const f=fixture();
  for(const invalid of [{},{players:1,rounds:1},{players:13,rounds:1},{players:2,rounds:0},{players:2,rounds:21},{players:'2',rounds:1}])assert.equal((await f.request('create',{name:'Host',...invalid})).ok,false);
  for(const count of [2,3,4,7,12]){
    const c=await f.request('create',{players:count,rounds:20,name:'Ｈｏｓｔ',names:['Guest']});
    assert.equal(c.ok,true);assert.equal(c.roster.length,count);assert.equal(c.totalRounds,20);assert.equal(c.roster[0].name,'Host');assert.equal(c.roster[1].name,'Guest');
  }
  assert.equal((await f.request('join',{name:'Other'})).ok,false);
  assert.equal((await f.request('state',{token:'not-a-seat'})).ok,false);
});

test('reviewer standalone: 2+2 secrets, anticipation guard, concurrent buzz conservation and next',async()=>{
  const f=fixture(),start=await f.game();const id=start.view.roundId;
  for(let i=1;i<=4;i++){
    const r=await f.request('answer',{...f.seat(i),roundId:id,answer:i<=2?'ねこ':'いぬ'});assert.equal(r.ok,true);assert.equal(r.view.answers,null);assert.deepEqual(r.view.groups,[]);
  }
  assert.ok(f.changes.every(r=>r.view===null||r.view.answers===null));
  f.advance(100);const open=await f.request('state',f.seat(2));assert.equal(open.view.phase,'revealed');assert.equal(open.view.groups.length,2);
  assert.equal((await f.request('buzz',{...f.seat(1),roundId:id})).ok,false);f.advance(50);
  await Promise.all([1,2,1,2].map(i=>f.request('buzz',{...f.seat(i),roundId:id})));
  const partial=await f.request('state',f.seat(1));assert.equal(partial.view.phase,'revealed');assert.equal(partial.view.players.reduce((n,p)=>n+p.scoops,0),1);
  assert.equal((await f.request('next',{...f.seat(1),roundId:id})).ok,false);
  await Promise.all([3,4,3,4].map(i=>f.request('buzz',{...f.seat(i),roundId:id})));
  const complete=await f.request('state',f.seat(1));assert.equal(complete.view.phase,'roundComplete');assert.equal(complete.view.players.reduce((n,p)=>n+p.scoops,0),2);
  const next=await f.request('next',{...f.seat(1),roundId:id});assert.equal(next.view.roundNumber,2);assert.equal(next.view.answers,null);
  assert.equal((await f.request('next',{...f.seat(1),roundId:id})).ok,false);
});

test('reviewer standalone: group plus singleton, final results, replay, host controls and reset',async()=>{
  const f=fixture(),start=await f.game(3,1);const id=start.view.roundId;
  for(let i=1;i<=3;i++)assert.equal((await f.request('answer',{...f.seat(i),roundId:id,answer:i<3?'ねこ':'いぬ'})).ok,true);
  f.advance(150);assert.equal((await f.request('buzz',{...f.seat(3),roundId:id})).ok,false);
  for(let i=0;i<3;i++)assert.equal((await f.request('buzz',{...f.seat(2),roundId:id})).ok,true);
  assert.equal((await f.request('next',{...f.seat(2),roundId:id})).ok,false);
  const end=await f.request('next',{...f.seat(1),roundId:id});assert.equal(end.view.phase,'finished');assert.deepEqual(end.view.players.map(p=>p.scoops),[0,1,0]);
  assert.equal((await f.request('next',{...f.seat(1),roundId:id})).view.phase,'finished');
  assert.equal((await f.request('reset',{...f.seat(2),roundId:id})).ok,false);
  const reset=await f.request('reset',{...f.seat(1),roundId:id});assert.equal(reset.view.phase,'answering');assert.notEqual(reset.view.roundId,id);assert.deepEqual(reset.view.players.map(p=>p.scoops),[0,0,0]);
  for(const path of ['answer','buzz','next','reset']){
    assert.equal((await f.request(path,{...f.seat(1),roundId:id,answer:'ねこ'})).ok,false);
    assert.equal((await f.request(path,{...f.seat(1),answer:'ねこ'})).ok,false);
  }
});

test('reviewer standalone: all-distinct and free-answer aliases remain engine-consistent',async()=>{
  const f=fixture(),start=await f.game(4,2);let id=start.view.roundId;
  for(const [index,answer] of ['ねこ','いぬ','うさぎ','パンダ'].entries())await f.request('answer',{...f.seat(index+1),roundId:id,answer});
  f.advance(150);assert.equal((await f.request('state',f.seat(1))).view.phase,'roundComplete');
  id=(await f.request('next',{...f.seat(1),roundId:id})).view.roundId;
  for(const [index,answer] of ['猫','ﾈｺ','犬','イヌ'].entries())await f.request('answer',{...f.seat(index+1),roundId:id,answer});
  f.advance(150);const open=await f.request('state',f.seat(1));assert.deepEqual(open.view.groups.map(g=>g.playerIds),[['p1','p2'],['p3','p4']]);
});

test('reviewer standalone: invalid names and choices cannot poison configuration or lock a bad answer',async()=>{
  const f=fixture();
  for(const name of ['\u200b','\0','x'.repeat(21)])assert.equal((await f.request('create',{players:2,rounds:1,name})).ok,false);
  const g=await f.game(2,1);assert.equal((await f.request('answer',{...f.seat(1),roundId:g.view.roundId,answer:'選択肢にない'})).ok,false);
  const state=await f.request('state',f.seat(1));assert.equal(state.view.players[0].submitted,false);
});

test('reviewer standalone: generated single-file HTML has valid classic script and no external assets/storage',async()=>{
  const html=await readFile(new URL('../happy-icecream-play.html',import.meta.url),'utf8');
  const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length,1);assert.doesNotMatch(scripts[0][1],/src=|type=.module/);
  assert.doesNotThrow(()=>new vm.Script(scripts[0][2]));
  assert.doesNotMatch(html,/<(?:script|link|img|iframe|audio|video|source)\b[^>]*(?:src|href)\s*=/i);
  assert.doesNotMatch(html,/@import\b|url\(\s*['"]?https?:/i);
  assert.doesNotMatch(scripts[0][2],/\b(?:sessionStorage|localStorage|WebSocket|XMLHttpRequest|sendBeacon)\b/);
  assert.match(scripts[0][2],/window\.fetch\s*=\s*async/);
  assert.match(html,/人数・ラウンド数は試すたびに選べます/);
  assert.match(html,/通信・保存・CPUはありません/);
  assert.match(html,/\[hidden\]\s*\{\s*display\s*:\s*none\s*!important/, 'offline-only hidden controls need an author-level CSS guard');
});
