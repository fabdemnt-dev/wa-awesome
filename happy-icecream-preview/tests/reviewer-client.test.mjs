import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// This is a deliberately small DOM/state harness, not a browser/layout test.
// Suppress only bootstrap timers; execute production accept/render/action/poll.
const source=(await readFile(new URL('../app.js',import.meta.url),'utf8')).replace(/setInterval\(updateTimers,60\);entry\(\);poll\(\);\s*$/,'');
function harness() {
  const nodes=new Map(),timers=[];let fetchImpl,document;
  const decodeAttribute=value=>value.replace(/&(amp|lt|gt|quot|#39);/g,(_,entity)=>({amp:'&',lt:'<',gt:'>',quot:'\"','#39':"'"}[entity]));
  function element(id) {return {id,style:{},classList:{add(){},remove(){},toggle(){}},textContent:'',value:'',disabled:false,handlers:{},addEventListener(type,fn){this.handlers[type]=fn;},setAttribute(){},querySelectorAll(){return [];},replaceChildren(){},append(){},focus(){document.activeElement=this;},setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}};}
  const app=element('app');Object.defineProperty(app,'innerHTML',{get(){return this.html||'';},set(html){this.html=html;if(document?.activeElement?.id)document.activeElement={tagName:'BODY'};for(const id of [...nodes.keys()])if(!['app','toast','party'].includes(id))nodes.delete(id);for(const m of html.matchAll(/\bid="([^"]+)"[^>]*>([^<]*)/g)){const e=element(m[1]);e.textContent=m[2];nodes.set(m[1],e);}for(const m of html.matchAll(/\bid="([^"]+)"/g))if(!nodes.has(m[1]))nodes.set(m[1],element(m[1]));for(const match of html.matchAll(/<input\b([^>]*)>/g)){const id=/\bid="([^"]*)"/.exec(match[1])?.[1];if(id&&nodes.has(id)){const input=nodes.get(id);input.tagName='INPUT';input.value=decodeAttribute(/\bvalue="([^"]*)"/.exec(match[1])?.[1]??'');}}}});
  nodes.set('app',app);nodes.set('toast',element('toast'));nodes.set('party',element('party'));
  const storage=new Map();
  document={querySelector:s=>nodes.get(s.slice(1))??null,querySelectorAll:()=>[],addEventListener(){},activeElement:{tagName:'BODY'},createElement:()=>element('')};
  const context=vm.createContext({console,URL,Date,Math,JSON,Error,Object,String,Number,Array,document,
    sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    location:{href:'http://127.0.0.1:8743/',origin:'http://127.0.0.1:8743'},history:{replaceState(){}},navigator:{},window:{},confirm:()=>true,
    matchMedia:()=>({matches:true}),setTimeout:(f,ms)=>{timers.push([f,ms]);return timers.length;},clearTimeout(){},setInterval(){},
    fetch:(...args)=>fetchImpl(...args),
  });
  vm.runInContext(source,context,{filename:'app.js'});
  const run=code=>vm.runInContext(code,context);
  const room={code:'ABCDEF',capacity:2,totalRounds:2,hostId:'p1',selfId:'p1',roster:[{id:'p1',name:'Host'}],view:null,prompt:null,revealAt:null,buzzAt:null,serverNow:Date.now(),localOnly:true};
  context.room=room;run("credentials={code:room.code,token:'token'};accept(room)");
  return {nodes,run,context,room,fetch:fn=>{fetchImpl=fn;},response:data=>({ok:true,json:async()=>data})};
}

test('reviewer: in-flight poll must not undo viewing entry',async()=>{
  const h=harness();let resolve;
  h.fetch(()=>new Promise(r=>resolve=r));
  const pending=h.run('poll()');
  h.nodes.get('leave').onclick();assert.ok(h.nodes.has('entry-form'));
  resolve(h.response({...h.room}));await pending;
  assert.ok(h.nodes.has('entry-form'),'late state response must not reopen room');
});

test('reviewer: successful unchanged poll restores the connection label',async()=>{
  const h=harness();h.fetch(async()=>{throw new Error('offline');});await h.run('poll()');
  assert.match(h.nodes.get('connection').textContent,/途切れ/);
  h.fetch(async()=>h.response({...h.room}));await h.run('poll()');
  h.run('updateTimers()'); // the real UI interval runs every 60ms
  assert.match(h.nodes.get('connection').textContent,/接続中/);
});

test('reviewer: a poll response older than an action must not regress room data',async()=>{
  const h=harness();let resolve;
  h.fetch(path=>path.endsWith('/state')?new Promise(r=>resolve=r):Promise.resolve(h.response({...h.room,roster:[...h.room.roster,{id:'p2',name:'Guest'}]})));
  const pending=h.run('poll()');
  await h.run("action('start')");assert.equal(h.run('data.roster.length'),2);
  resolve(h.response({...h.room}));await pending;
  assert.equal(h.run('data.roster.length'),2,'older in-flight poll must not replace newer action state');
});

test('reviewer: in-flight action must not undo viewing entry',async()=>{
  const h=harness();let resolve;
  h.fetch(()=>new Promise(r=>resolve=r));
  const pending=h.run("action('start')");
  h.nodes.get('leave').onclick();assert.ok(h.nodes.has('entry-form'));
  resolve(h.response({...h.room}));await pending;
  assert.ok(h.nodes.has('entry-form'),'late action response must not reopen room');
});

test('reviewer: stale failed poll cannot mark a newer successful action disconnected',async()=>{
  const h=harness();let reject;
  h.fetch(path=>path.endsWith('/state')?new Promise((resolve,r)=>reject=r):Promise.resolve(h.response({...h.room})));
  const pending=h.run('poll()');
  await h.run("action('start')");
  reject(new Error('old request failed'));await pending;
  assert.equal(h.run('connected'),true);
});

function freeAnswerRoom(h,{round=2,peerSubmitted=false}={}){
  const roster=[{id:'p1',name:'Host'},{id:'p2',name:'Guest'}];
  const room={...h.room,roster,totalRounds:4,prompt:{text:'赤いものといえば？',options:null},view:{
    players:roster.map((p,i)=>({...p,scoops:0,submitted:i===1&&peerSubmitted,canBuzz:false})),
    totalRounds:4,roundNumber:round,roundId:'0:'+round,prompt:'赤いものといえば？',phase:'answering',groups:[],answers:null,
  }};
  h.context.nextRoom=room;h.run('accept(nextRoom)');return room;
}
function freeAnswerMarkup(h){
  const input=h.nodes.get('app').innerHTML.match(/<input\b(?=[^>]*\bid="free-answer")[^>]*>/)?.[0];
  assert.ok(input,'rendered HTML must contain the free-answer input');return input;
}
function enterDraft(h,text){
  const input=h.nodes.get('free-answer');input.value=text;input.handlers.input({target:input});return input;
}

test('reviewer: first free-answer render expands the HTML value to an empty string',()=>{
  const h=harness();freeAnswerRoom(h);
  assert.match(freeAnswerMarkup(h),/\bvalue=""(?:\s|>)/);
  assert.equal(h.nodes.get('free-answer').value,'');
  assert.doesNotMatch(freeAnswerMarkup(h),/\$\{esc\(draft\)\}/,'template source must never appear as the initial value');
});

test('reviewer: untouched free-answer field cannot submit a template placeholder',()=>{
  const h=harness();freeAnswerRoom(h);let requests=0;
  h.fetch(()=>{requests++;throw new Error('blank input should not send an answer');});
  h.nodes.get('answer-form').handlers.submit({preventDefault(){}});
  assert.equal(requests,0);assert.equal(h.run('busy'),false);
});

test('reviewer: free-answer HTML escapes special characters and preserves their actual value',()=>{
  const h=harness();freeAnswerRoom(h);
  const text='猫 & "星" <img src=x onerror="bad()"> \'月\' &quot; ${draft}';
  enterDraft(h,text);freeAnswerRoom(h,{peerSubmitted:true});
  const expected='猫 &amp; &quot;星&quot; &lt;img src=x onerror=&quot;bad()&quot;&gt; &#39;月&#39; &amp;quot; ${draft}';
  assert.equal(/\bvalue="([^"]*)"/.exec(freeAnswerMarkup(h))[1],expected);
  assert.equal(h.nodes.get('free-answer').value,text,'HTML entity decoding must round-trip once');
  assert.doesNotMatch(h.nodes.get('app').innerHTML,/<img\b/,'draft text must not create markup');
});

test('reviewer: peer submission retains free-answer draft, focus, and caret through rerender',()=>{
  const h=harness();freeAnswerRoom(h);
  const input=enterDraft(h,'赤いりんご');input.focus();input.setSelectionRange(2,4);
  freeAnswerRoom(h,{peerSubmitted:true});
  const replacement=h.nodes.get('free-answer');
  assert.notStrictEqual(replacement,input,'peer submission exercises a real HTML replacement in the model');
  assert.equal(replacement.value,'赤いりんご');assert.match(freeAnswerMarkup(h),/value="赤いりんご"/);
  assert.strictEqual(h.context.document.activeElement,replacement);
  assert.equal(replacement.selectionStart,2);assert.equal(replacement.selectionEnd,4);
});

test('reviewer: a later free-answer round starts empty instead of reusing the previous draft',()=>{
  const h=harness();freeAnswerRoom(h);enterDraft(h,'前のラウンドの言葉');
  freeAnswerRoom(h,{round:4});
  assert.equal(h.nodes.get('free-answer').value,'');assert.match(freeAnswerMarkup(h),/\bvalue=""(?:\s|>)/);
  assert.equal(h.run('draft'),'');
});
