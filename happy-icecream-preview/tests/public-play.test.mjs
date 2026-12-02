import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {makeServer} from '../server.mjs';

test('public 2–6 player entry is independent of the protected preview',async t=>{
  const origin='https://games.example.invalid';
  const passcode='test-fixture-only-example-passcode-123456';
  let time=1_800_000_000_000;
  const server=makeServer({preview:{origin,passcode},publicLaunch:true,now:()=>time,countdownMs:60,anticipationMs:40});
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port;
  const post=async(path,body={},headers={})=>{
    const r=await fetch(url+path,{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body)});
    return {status:r.status,...await r.json()};
  };
  const cfg={name:'確認',players:4,rounds:3};
  const landing=await fetch(url+'/play/');
  assert.equal(landing.status,200);
  assert.equal(landing.headers.get('referrer-policy'),'same-origin');
  const html=await landing.text();
  assert.match(html,/<body data-public-play data-public-max-players="6" data-public-default-rounds="3" data-public-max-rounds="8">/);
  assert.match(html,/href="\/play\/style.css"/);
  assert.match(html,/src="\/play\/app.js"/);
  assert.match(html,/<nav [^>]*><a class="title-return-link" href="https:\/\/fabdemnt-dev\.github\.io\/wa-awesome\/toybox\/">← 🎪 おもちゃ箱へ戻る<\/a><\/nav><header>/);
  assert.equal((html.match(/おもちゃ箱へ戻る/g)||[]).length,1);
  assert.match(await (await fetch(url+'/')).text(),/試遊の合言葉/);
  assert.equal((await fetch(url+'/play/invite-gate.mjs')).status,404);
  assert.equal((await post('/api/create',cfg)).status,401);
  assert.equal((await post('/play/api/create',{...cfg,players:7})).status,400);
  for(const rounds of [2,9,3.5,'8',null])assert.equal((await post('/play/api/create',{...cfg,rounds})).status,400);
  assert.equal((await post('/play/api/create',cfg,{origin:'https://elsewhere.example.invalid'})).status,403);
  const room=await post('/play/api/create',cfg);
  assert.equal(room.status,200);assert.equal(room.localOnly,false);assert.match(room.code,/^[A-F0-9]{12}$/);
  assert.equal((await post('/play/api/state',{code:room.code})).status,403);
  const six=await post('/play/api/create',{...cfg,players:6});
  assert.equal(six.status,200);
  assert.equal(six.capacity,6);
  const hostAuth={code:six.code,token:six.token};
  assert.equal((await post('/play/api/start',hostAuth)).status,400);
  for(let seat=2;seat<=6;seat++){
    const guest=await post('/play/api/join',{code:six.code,name:'参加者'+seat});
    assert.equal(guest.status,200);
    assert.equal(guest.roster.length,seat);
  }
  const full=await post('/play/api/join',{code:six.code,name:'追加参加者'});
  assert.equal(full.status,400);
  assert.match(JSON.stringify(full),/満員/);
  assert.equal((await post('/play/api/start',hostAuth)).view.players.length,6);
  assert.equal((await post('/play/api/create',{...cfg,players:5})).status,200);
  const admission=await fetch(url+'/preview-access',{method:'POST',headers:{origin},body:new URLSearchParams({pass:passcode}),redirect:'manual'});
  assert.equal(admission.status,303);
  const cookie=admission.headers.get('set-cookie').split(';')[0];
  const separate=await post('/api/create',{...cfg,players:2},{cookie});
  assert.equal(separate.status,200);assert.match(separate.code,/^[A-F0-9]{6}$/);
  assert.equal((await post('/api/join',{code:room.code,name:'参加者'},{cookie})).status,404);
  assert.equal((await post('/play/api/join',{code:separate.code,name:'参加者'})).status,404);
  for(let i=0;i<9;i++)assert.equal((await post('/play/api/create',cfg)).status,200);
  assert.equal((await post('/play/api/create',cfg)).status,429);
  time+=60_001;
  assert.equal((await post('/play/api/create',cfg)).status,200);
});

test('public play defaults to three and supports a full eight-round game without repeating a prompt',async t=>{
  const origin='https://games.example.invalid';
  let now=1_800_000_000_000;
  const server=makeServer({preview:{origin,passcode:'test-fixture-only-example-passcode-123456'},publicLaunch:true,now:()=>now,countdownMs:60,anticipationMs:40});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const api=async(path,body)=>{
    const r=await fetch(base+'/play/api/'+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
    const data=await r.json();
    assert.equal(r.status,200,path+': '+data.error);
    return data;
  };
  assert.equal((await api('create',{name:'初期値',players:2})).totalRounds,3);
  for(const rounds of [4,5,6,7])assert.equal((await api('create',{name:'人数確認',players:2,rounds})).totalRounds,rounds);
  const h=await api('create',{name:'ホスト',players:2,rounds:8});
  const g=await api('join',{code:h.code,name:'ゲスト'});
  assert.equal(g.totalRounds,8);
  const act=(p,path,fields={})=>api(path,{code:h.code,token:p.token,...fields});
  const prompts=new Set();
  let state=await act(h,'start');
  for(let i=1;i<=8;i++){
    assert.equal(state.view.roundNumber,i);
    const roundId=state.view.roundId;
    prompts.add(state.prompt.text);
    const all=state.prompt.options??['りんご','トマト'];
    await act(h,'answer',{roundId,answer:all[0]});
    await act(g,'answer',{roundId,answer:all[1]});
    now+=101;
    assert.equal((await act(g,'state')).view.phase,'roundComplete');
    state=await act(h,'next',{roundId});
  }
  assert.equal(prompts.size,8);
  assert.equal(state.view.phase,'finished');
  assert.equal((await act(g,'state')).view.totalRounds,8);
  const replay=await act(h,'reset',{roundId:state.view.roundId});
  assert.equal(replay.view.roundNumber,1);
  assert.equal(replay.view.totalRounds,8);
});
