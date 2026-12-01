import test from 'node:test';
import assert from 'node:assert/strict';
import {standaloneHarness} from '../qa/reviewer-standalone-harness.mjs';

test('reviewer standalone script: full shared-screen roundtrip, secret answers and independent pads',async()=>{
  const h=await standaloneHarness(),r=h.review;
  assert.ok(h.nodes.has('entry-form'));
  r.accept(await r.api('create',{players:4,rounds:2,name:'Host',names:['B','C','D']}));
  assert.equal(h.nodes.get('local-seats').querySelectorAll('[data-seat]').length,4);
  await r.action('start');
  for(let i=1;i<=4;i++){
    await h.context.setLocalIdentity(r.transport.identity('p'+i));
    await r.action('answer',{answer:i<=2?'ねこ':'いぬ'});
    assert.equal(r.getData().view.answers,null);
  }
  assert.equal(r.getData().view.phase,'ready');
  h.advance(3400);await h.context.setLocalIdentity(r.transport.identity('p1'));h.tick();
  assert.equal(r.getData().view.phase,'revealed');assert.equal(h.nodes.get('local-pads').querySelectorAll('[data-buzz-seat]').length,4);
  await r.localBuzz('p1');assert.equal(r.getData().view.phase,'revealed');
  assert.equal(h.nodes.get('local-pads').querySelectorAll('[data-buzz-seat]').length,2);
  await r.localBuzz('p3');assert.equal(r.getData().view.phase,'roundComplete');assert.equal(h.nodes.get('local-pads').querySelectorAll('[data-buzz-seat]').length,0);
  assert.equal(r.getData().view.players.reduce((n,p)=>n+p.scoops,0),2);
  await h.context.setLocalIdentity(r.transport.identity('p1'));await r.action('next');
  assert.equal(r.getData().view.roundNumber,2);
  for(let i=1;i<=4;i++){await h.context.setLocalIdentity(r.transport.identity('p'+i));await r.action('answer',{answer:'答え'+i});}
  h.advance(3400);await h.context.setLocalIdentity(r.transport.identity('p1'));assert.equal(r.getData().view.phase,'roundComplete');
  await r.action('next');assert.equal(r.getData().view.phase,'finished');
  await r.action('reset');assert.equal(r.getData().view.phase,'answering');assert.ok(r.getData().view.players.every(p=>p.scoops===0));
  assert.equal(h.networkCalls.length,0);
});

test('reviewer standalone script: new same-size game restores pads after previous game cleared them',async()=>{
  const h=await standaloneHarness(),r=h.review;
  for(let iteration=0;iteration<2;iteration++){
    r.accept(await r.api('create',{players:2,rounds:1,name:'Host'}));await r.action('start');
    for(let i=1;i<=2;i++){await h.context.setLocalIdentity(r.transport.identity('p'+i));await r.action('answer',{answer:'ねこ'});}
    // State can first be read after the anticipation window if this tab was suspended.
    h.advance(3400);await h.context.setLocalIdentity(r.transport.identity('p1'));h.tick();
    assert.equal(h.nodes.get('local-pads').querySelectorAll('[data-buzz-seat]').length,2,'buzzer pads must return in new game '+iteration);
    await r.localBuzz('p1');assert.equal(r.getData().view.phase,'roundComplete');
    await h.context.setLocalIdentity(r.transport.identity('p1'));await r.action('next');assert.equal(r.getData().view.phase,'finished');
  }
});
