import {cpuChoices,roundsFor,BUY_LIMIT,SHOPS,STREETS,coord,active,size,price,current,money,create,proposal,place,buy,advance,score,cpu} from './engine.js?v=4p1';
const app=document.querySelector('#app'),menu=app.innerHTML;
let game=null, picked=null, timer=null, setup={humans:1,cpus:1};
const street=k=>STREETS[k][0];
const palette=k=>k===null?'':`--tile:${STREETS[k][2]};--tone:${STREETS[k][3]}`;
const isCpu=()=>game.phase!=='end'&&current(game).cpu;
const round=()=>Math.min(game.rounds,Math.floor(game.turn/game.players.length)+1);
const focus=sel=>app.querySelector(sel)?.focus({preventScroll:true});
function render(){
 const phase=game.phase, who=current(game), pIndex=game.turn%game.players.length, cpuNow=isCpu();
 const p=picked!==null?proposal(game,picked):null;
 const hint=phase==='end'?'結果を見よう。':cpuNow?who.name+'が考えています…':phase==='place'?'手札から置くお店を選んでね。':`株をあと ${BUY_LIMIT-game.bought} 枚買えるよ。買わずに終えてもOK。`;
 const map=game.board.map((c,i)=>{
  const hand=phase==='place'&&!cpuNow&&game.hand.includes(i), type=SHOPS[game.types[i]], k=c?.street??null;
  const label=`${coord(i)} ${c||hand?type+' ':''}${c?(k===null?'独立店':street(k)):hand?'手札':'空き'}`;
  return `<button type="button" class="cell${c?' taken':''}${hand?' can':''}${i===picked?' chosen':''}${i===game.last?' last':''}" ${hand?`data-select="${i}" aria-pressed="${i===picked}"`:'disabled'} aria-label="${label}" style="${palette(k)}"><span aria-hidden="true">${c||hand?type:'·'}</span><small aria-hidden="true">${k!==null?STREETS[k][1]:coord(i)}</small></button>`;
 }).join('');
 const market=STREETS.map(([label,mark],k)=>{
  if(!active(game,k))return '';
  const cost=price(game,k), canBuy=phase==='buy'&&!cpuNow&&game.bought<BUY_LIMIT&&who.cash>=cost;
  return `<div class="stock" style="${palette(k)}"><div><strong>${mark}｜${label}</strong><small>${size(game,k)}店・1株 ${cost} コイン</small><small>${game.players.map(q=>q.name+' '+q.shares[k]+'株').join(' ／ ')}</small></div><button data-buy="${k}" aria-label="${label}の株を1株買う" ${canBuy?'':'disabled'}>1株買う</button></div>`;
 }).join('')||'<p class="hint">商店街ができると、ここで株を買えます。</p>';
 const preview=p?`<div class="preview" aria-live="polite"><p><strong>${SHOPS[game.types[p.i]]} ${coord(p.i)} に置くと…</strong></p><p>${p.absorbed.length?`${street(p.target)}が${p.absorbed.map(street).join('・')}を吸収`:p.fresh?`${street(p.target)}が誕生。創業株1枚を獲得`:p.target===null?'独立店になる':`${street(p.target)}に加わる`}</p>${p.absorbed.length?`<p>受取額：${game.players.map((q,j)=>q.name+' ＋'+money(p.payouts[j])).join(' ／ ')}</p>`:''}<button class="primary" id="place">ここにお店を置く</button></div>`:'';
 const hand=phase==='place'&&!cpuNow?`<div class="hand" aria-label="手札">${game.hand.map(i=>`<button data-hand="${i}" aria-pressed="${picked===i}">${SHOPS[game.types[i]]} ${coord(i)}</button>`).join('')}</div>`:'';
 const rows=game.players.map(q=>({q,total:score(game,q)})).sort((a,b)=>b.total-a.total);
 app.innerHTML=`
  <p class="status" aria-live="polite">${phase==='end'?'おわり':round()+' / '+game.rounds+' ラウンド ・ '+who.name+'の手番'}</p>
  <div class="wallets" data-seats="${game.players.length}">${game.players.map((q,j)=>`<div class="wallet${phase!=='end'&&pIndex===j?' on':''}"><strong>${q.name}</strong><br>${money(q.cash)} ／ 評価額 ${money(score(game,q))}</div>`).join('')}</div>
  ${phase==='end'?`<section class="panel over"><h2 id="result" tabindex="-1">${rows[0].total===rows[1].total?rows.filter(r=>r.total===rows[0].total).map(r=>r.q.name).join('・')+'が同点1位！':rows[0].q.name+'の勝ち！'}</h2><p>${rows.map(({q,total})=>q.name+' '+money(total)).join(' ／ ')}</p><div class="actions"><button id="again" class="primary">もう一度</button><button id="menu">対戦モードを選び直す</button></div></section>`:''}
  <div class="grid"><section class="panel"><h2>まちの地図</h2><div class="board" aria-label="商店街の地図">${map}</div><p class="hint" id="hint" aria-live="polite">${hint}</p>${hand}${preview}</section>
  <aside class="panel side"><h2 id="marketTitle" tabindex="-1">株売り場</h2><div class="market">${market}</div>
  ${phase==='buy'&&!cpuNow?'<div class="sticky"><button class="primary" id="next">この手番を終える</button></div>':''}
  <h3>まちのニュース</h3>${game.log.length?`<ul class="log">${game.log.slice(0,5).map(l=>`<li>${l}</li>`).join('')}</ul>`:'<p class="hint">まだ静かなまち。最初のお店を置いてみよう。</p>'}</aside></div>`;
}
function init(humans,cpus){
 clearTimeout(timer);setup={humans,cpus};game=create(humans,cpus);picked=null;render();
}
function refreshSetup(){
 const h=app.querySelector('#humans'), c=app.querySelector('#cpus');if(!h||!c)return;
 const humans=Number(h.value),choices=cpuChoices(humans);
 const cpus=Math.max(choices[0],Math.min(choices.at(-1),setup.cpus));
 c.innerHTML=choices.map(n=>`<option value="${n}">${n?n+'人':'なし'}</option>`).join('');
 c.value=String(cpus);setup={humans,cpus};
 app.querySelector('#setup-summary').textContent=`人間${humans}人 ＋ CPU${cpus?cpus+'人':'なし'} · ${humans+cpus}人戦（1人${roundsFor(humans+cpus)}手）`;
 app.querySelector('#start').disabled=false;
}
function showSetup(){
 game=null;app.innerHTML=menu;app.querySelector('#humans').value=String(setup.humans);
 refreshSetup();focus('#humans');
}
function runCpu(){
 if(!isCpu())return;
 timer=setTimeout(()=>{
   if(!game||!isCpu())return;
   cpu(game);render();
   if(game.phase==='end')app.querySelector('#result')?.focus();
   else runCpu();
 },450);
}
app.addEventListener('change',e=>{
 if(e.target.id==='humans')refreshSetup();
 if(e.target.id==='cpus'){setup.cpus=Number(e.target.value);refreshSetup();}
});
app.addEventListener('submit',e=>{
 if(e.target.id!=='setup')return;
 e.preventDefault();init(setup.humans,setup.cpus);
});
refreshSetup();
app.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(!game)return;
 if(b.id==='menu'){showSetup();return;}
 if(b.id==='again'){init(game.humans,game.cpus);return;}
 if(isCpu())return;
 const key=b.dataset.select!==undefined?'select':b.dataset.hand!==undefined?'hand':null;
 if(key){const i=Number(b.dataset[key]);picked=picked===i?null:i;render();focus(`[data-${key}="${i}"]`);return;}
 if(b.id==='place'&&picked!==null&&place(game,picked)){
   picked=null;render();const el=app.querySelector('#marketTitle');el?.focus();return;
 }
 if(b.dataset.buy!==undefined&&buy(game,Number(b.dataset.buy))){
   render();const next=app.querySelector(`[data-buy="${b.dataset.buy}"]:not([disabled])`)??app.querySelector('#next');next?.focus({preventScroll:true});return;
 }
 if(b.id==='next'&&advance(game)){
   render();
   if(game.phase==='end'){app.querySelector('#result')?.focus();return;}
   app.querySelector('.board')?.scrollIntoView({block:'nearest'});
   runCpu();
 }
});
