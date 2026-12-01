import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { makeServer } from '../server.mjs';
const origin='https://happy-icecream.example.invalid';
const fakePass='test-only-fixture-value-not-used-for-hosting';
async function fixture(t,publicLaunch=false){
  let now=1_800_000_000_000;
  const server=makeServer({now:()=>now,countdownMs:100,anticipationMs:50,preview:{origin,passcode:fakePass},publicLaunch});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port;
  const get=(path='/',cookie)=>fetch(url+path,{headers:cookie?{cookie}:{}});
  const enter=(pass,room='',gateOrigin=origin)=>fetch(url+'/preview-access',{method:'POST',headers:{Origin:gateOrigin},body:new URLSearchParams({pass,room}),redirect:'manual'});
  async function api(path,payload={},cookie='',requestOrigin=origin){
    const headers={'Content-Type':'application/json'};if(requestOrigin)headers.Origin=requestOrigin;if(cookie)headers.Cookie=cookie;
    const response=await fetch(url+(publicLaunch?'/play':'')+'/api/'+path,{method:'POST',headers,body:JSON.stringify(payload)});
    return {status:response.status,...await response.json()};
  }
  async function admit(room=''){
    const r=await enter(fakePass,room);
    assert.equal(r.status,303);
    assert.equal(r.headers.get('location'),room?'/?room='+room:'/');
    const cookie=r.headers.get('set-cookie');
    assert.match(cookie,/; HttpOnly; SameSite=Lax; Max-Age=14400; Secure$/);
    return cookie.split(';')[0];
  }
  return {get,enter,admit,api,advance:n=>now+=n};
}
test('preview requires a configured high-entropy invite and locks app and API to admitted browsers',async t=>{
  assert.throws(()=>makeServer({preview:{origin,passcode:''}}),/PREVIEW_PASSCODE/);
  const f=await fixture(t);
  const page=await f.get('/?room=A1B2C3');
  assert.match(await page.text(),/name="room" value="A1B2C3"/);
  assert.match(page.headers.get('x-robots-tag'),/noindex/);
  assert.equal(page.headers.get('referrer-policy'),'same-origin');
  assert.equal((await f.get('/healthz')).status,200);
  assert.equal((await f.get('/app.js')).status,401);
  assert.equal((await f.api('create',{name:'ひとり',players:2,rounds:1})).status,401);
  const incorrect=await f.enter('incorrect');
  assert.equal(incorrect.status,401);assert.equal(incorrect.headers.get('set-cookie'),null);
  assert.equal((await f.enter(fakePass,'','https://another.example.invalid')).status,403);
  const session=await f.admit('A1B2C3');
  const entrance=await f.get('/',session);
  assert.equal(entrance.headers.get('referrer-policy'),'same-origin');
  const document=await entrance.text();
  assert.match(document,/<body data-invite-preview>/);
  assert.match(document,/ハッピーアイスクリーム｜招待制の試遊/);
  assert.doesNotMatch(document,/このコンピューター内だけで動作/);
  assert.equal((await f.get('/app.js',session)).status,200);
  const style=await (await f.get('/style.css',session)).text();
  const scoreRow=[...style.matchAll(/\.mini-stack\{([^}]+)\}/g)];
  assert.equal(scoreRow.length,1,'no mobile override may put the score on top of the name');
  assert.doesNotMatch(scoreRow[0][1],/position\s*:\s*absolute/);
  assert.match(style,/\.mini-stack:has\(i\)::before/,'cone only appears when a scoop is earned');
  assert.equal((await f.api('create',{name:'おためし',players:2,rounds:1},session,null)).status,403);
  f.advance(4*60*60*1000+1);
  assert.equal((await f.get('/app.js',session)).status,401);
  assert.match(await (await f.get('/',session)).text(),/試遊の合言葉/);
});
test('two invited clients complete a round: dot can supply the second test seat',async t=>{
  const f=await fixture(t),hostCookie=await f.admit();
  const host=await f.api('create',{name:'試遊１',players:2,rounds:1},hostCookie);
  assert.equal(host.status,200);assert.equal(host.localOnly,false);
  const guestCookie=await f.admit(host.code);assert.notEqual(guestCookie,hostCookie);
  const guest=await f.api('join',{name:'dot（相手役）',code:host.code},guestCookie);
  assert.equal(guest.status,200);
  const h={code:host.code,token:host.token},g={code:guest.code,token:guest.token};
  const roundId=(await f.api('start',h,hostCookie)).view.roundId;
  assert.equal((await f.api('answer',{...h,roundId,answer:'ねこ'},hostCookie)).view.answers,null);
  assert.equal((await f.api('state',g,guestCookie)).view.answers,null);
  assert.equal((await f.api('answer',{...g,roundId,answer:'ねこ'},guestCookie)).view.answers,null);
  f.advance(150);
  const a=await f.api('state',h,hostCookie),b=await f.api('state',g,guestCookie);
  assert.deepEqual(a.view,b.view);assert.equal(b.view.groups[0].playerIds.length,2);
  assert.equal((await f.api('buzz',{...g,roundId},guestCookie)).status,200);
  const final=await f.api('next',{...h,roundId},hostCookie);
  assert.equal(final.view.phase,'finished');
  assert.deepEqual(final.view.players.map(x=>x.scoops),[0,1]);
  assert.deepEqual((await f.api('state',g,guestCookie)).view,final.view);
});

for(const publicLaunch of [false,true])for(const count of [3,4])test(count+(publicLaunch?' public':' invited')+' devices synchronize three rounds and only matching winners score',async t=>{
  const f=await fixture(t,publicLaunch), seats=[];
  for(let i=0;i<count;i++){
    const cookie=publicLaunch?'':await f.admit(seats[0]?.keys.code), name='確認'+(i+1);
    const r=i?await f.api('join',{name,code:seats[0].keys.code},cookie):await f.api('create',{name,players:count,rounds:3},cookie);
    assert.equal(r.status,200);seats.push({id:r.selfId,cookie,keys:{code:r.code,token:r.token}});
  }
  const call=(i,path,payload={})=>f.api(path,{...seats[i].keys,...payload},seats[i].cookie);
  const same=async()=>{
    const views=await Promise.all(seats.map((_,i)=>call(i,'state')));
    for(const x of views){assert.equal(x.status,200);assert.deepEqual(x.view,views[0].view);}
    return views[0].view;
  };
  assert.equal((await call(1,'start')).status,403);
  let r=(await call(0,'start')).view;
  async function reveal(answers,eligible){
    const roundId=r.roundId;
    for(let i=0;i<count;i++){
      assert.equal((await call(i,'answer',{roundId,answer:answers[i]})).status,200);
      assert.equal((await same()).answers,null);
    }
    f.advance(100);
    assert.deepEqual((await same()).players.map(p=>p.canBuzz),eligible);
    if(eligible[0])assert.equal((await call(0,'buzz',{roundId})).status,400);
    f.advance(50);
    return roundId;
  }
  let roundId=await reveal(['ねこ','ねこ','いぬ','いぬ'],count===3?[true,true,false]:[true,true,true,true]);
  if(count===3)assert.equal((await call(2,'buzz',{roundId})).code,'NO_MATCH');
  const pair=await Promise.all([0,1].map(i=>call(i,'buzz',{roundId})));
  assert.deepEqual(pair.map(x=>x.status).sort(),[200,400]);
  const winner=pair.findIndex(x=>x.status===200);
  if(count===4){
    assert.equal((await same()).phase,'revealed');
    assert.equal((await call(0,'next',{roundId})).code,'ROUND_UNRESOLVED');
    assert.equal((await call(3,'buzz',{roundId})).status,200);
  }
  const wanted=seats.map((_,i)=>Number(i===winner||i===3));
  assert.deepEqual((await same()).players.map(p=>p.scoops),wanted);
  r=(await call(0,'next',{roundId})).view;
  assert.notEqual(r.roundId,roundId);
  assert.equal((await call(0,'answer',{roundId,answer:'りんご'})).status,409);
  roundId=await reveal(['りんご','いちご','夕焼け','トマト'],Array(count).fill(false));
  assert.equal((await same()).phase,'roundComplete');
  r=(await call(0,'next',{roundId})).view;
  roundId=await reveal(Array(count).fill('アイス'),Array(count).fill(true));
  assert.equal((await call(2,'buzz',{roundId})).status,200);wanted[2]++;
  assert.equal((await call(0,'next',{roundId})).view.phase,'finished');
  assert.deepEqual((await same()).players.map(p=>p.scoops),wanted);
});
