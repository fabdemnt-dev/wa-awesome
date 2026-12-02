import {town,roads,roadKey,tutorial,statusNames,clock,start,finished,delivered,choices,step} from './engine.js?v=6';
import {bakeryCourses} from './bakery.js?v=8';
import {missions,readHistory,saveHistory,draw} from './missions.js?v=2';
import {loadFeedback,saveFeedback,toggleFeedback,summary} from './feedback.js?v=4';
const get=id=>document.getElementById(id);
const sections=Object.fromEntries(['feedback','feedback-mission','copy-feedback','feedback-export','feedback-status','tutorial','random','bakery-mode','bakery-courses','pickup-brief','next-mission','mission-label','time','current','counter','parcels','map','options','preview','event','undo','restart','result'].map(k=>[k,get(k)]));
const parcel=id=>state.stage.parcels.find(p=>p.id===id);
const isBakery=()=>bakeryCourses.some(c=>c.stage===state.stage);
const isRandom=()=>state.stage!==tutorial&&!isBakery();
const currentTown=()=>state.stage.town??town;
let storage;try{storage=window.localStorage;}catch{/* private storage is optional */}
let state=start(), past=[], selected=null, notice='', history=readHistory(storage);
let feedback=loadFeedback(storage)??{}, lastBakery=bakeryCourses[0].stage;
sections['bakery-courses'].innerHTML=bakeryCourses.map(({name,stage})=>
  `<button type="button" data-bakery-course="${stage.id}" aria-pressed="false">${name}</button>`).join('');
function roadMap(links){
 const mapTown=currentTown(),mapRoads=state.stage.roads??roads;
 const river=state.stage.river??'M125 -15 Q178 16 179 48 T195 112 Q227 157 216 205 T222 280';
 const way=new Set(state.route.slice(1).map((k,i)=>[k,state.route[i]].sort().join(':')));
 const active=new Set(links.map(l=>l.to));
 const lines=mapRoads.map(road=>{
   const [a,b,min,x,y,rough]=road;
   const closed=state.stage.closed.includes(roadKey(road));
   const A=mapTown[a],B=mapTown[b],used=way.has([a,b].sort().join(':')),lit=(a===state.at&&active.has(b))||(b===state.at&&active.has(a));
   const color=closed?'#a881aa':rough?'#ffb275':lit?'#acc5fb':used?'#a3e9bd':'#7184ad';
   return `<g><line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" stroke="#172242" stroke-width="8" stroke-linecap="round"/><line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" stroke="${color}" stroke-width="${lit?4.2:2.7}" stroke-linecap="round" ${closed?'stroke-dasharray="2 5"':rough?'stroke-dasharray="5 5"':''}/><circle cx="${x}" cy="${y}" r="9" fill="#141e3a" stroke="${color}" stroke-width=".7"/><text x="${x}" y="${y+4}" text-anchor="middle" fill="${closed?'#ffc1cd':rough?'#ffcf85':'#f8ecdd'}" font-size="11" font-weight="800">${closed?'×':min}</text></g>`;
 }).join('');
 const lights=Array.from({length:31},(_,i)=>`<circle cx="${9+(i*67)%340}" cy="${13+(i*41)%244}" r="${i%3===0?1.4:.8}" fill="${i%3===0?'#f1c780':'#90a4d7'}" opacity=".55"/>`).join('');
 return `<svg viewBox="0 0 360 268" aria-hidden="true"><defs><pattern id="street-grid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" fill="none" stroke="#8292bc" opacity=".13"/></pattern></defs><rect width="360" height="268" fill="url(#street-grid)"/><path d="${river}" stroke="#3b5284" stroke-width="27" fill="none" opacity=".6"/><path d="${river}" stroke="#6175aa" stroke-width="1" fill="none" opacity=".5"/>${lights}${lines}</svg>`+Object.entries(mapTown).map(([k,t])=>{
   const here=k===state.at, usable=active.has(k);
   return `<button type="button" class="node" style="left:${t.x/3.6}%;top:${t.y/2.68}%" data-node="${k}" ${usable?`data-active aria-pressed="${selected===k}"`:'disabled'} ${here?'aria-current="location"':''}><span class="icon" aria-hidden="true">${t.icon}</span><span>${t.name}</span></button>`;
 }).join('');
}
const eventText=({id,reason})=>{
 const p=parcel(id);
 if(reason==='delivered')return p.icon+' '+p.name+'をお届け。';
 if(reason==='picked')return p.icon+' 焼きたてのケーキを受け取りました。';
 if(reason==='broken')return p.icon+' 石段の坂でケーキが崩れた。';
 return p.icon+' '+p.name+'は締切に間に合わなかった。';
};
const forecast=({id,reason})=>{
 const p=parcel(id);
 if(reason==='delivered')return p.icon+' '+p.name+'を届けられます。';
 if(reason==='picked')return p.icon+' ケーキを受け取れます。';
 if(reason==='broken')return p.icon+' この坂を通るとケーキが崩れます。';
 return p.icon+' '+p.name+'の締切を過ぎます。';
};
function render(){
 const random=isRandom(), bakery=isBakery(), mapTown=currentTown();
 const over=finished(state),links=choices(state),move=links.find(l=>l.to===selected),at=mapTown[state.at],count=delivered(state);
 sections.tutorial.setAttribute('aria-pressed',String(state.stage===tutorial));sections.random.setAttribute('aria-pressed',String(random));
 sections['bakery-mode'].setAttribute('aria-pressed',String(bakery));
 sections['bakery-courses'].hidden=!bakery;
 sections['pickup-brief'].hidden=!bakery;
 if(bakery){
   for(const button of sections['bakery-courses'].querySelectorAll('button')){
     button.setAttribute('aria-pressed',String(button.dataset.bakeryCourse===state.stage.id));
   }
   const {pickup}=parcel('cake');
   sections['pickup-brief'].textContent=`🍰 ケーキは${mapTown[pickup.place].name}で${clock(pickup.ready)}から受け取れます。早く着いたら、待つか別の用事を先に済ませるか選べます。`;
 }
 sections['next-mission'].hidden=!random;
 sections['mission-label'].textContent=random?`おまかせ配達 No.${state.stage.number} · 今の周回 ${history.seen.length} / ${missions.length}問`:bakery?state.stage.title:'固定コース・夜の街';
 renderFeedback(random);
 sections.restart.textContent=random?'この問題をやり直す':'はじめから';
 sections.time.textContent=clock(state.time);sections.current.textContent=at.icon+' '+at.name;sections.counter.textContent=count+' / 3';
 sections.parcels.innerHTML=state.stage.parcels.map(p=>`<li data-state="${state.status[p.id]}"><strong>${p.icon} ${p.name}</strong><span>${mapTown[p.place].name}<br>${clock(p.due)}まで${state.status[p.id]==='pickup'?`<br>${mapTown[p.pickup.place].name}で ${clock(p.pickup.ready)}〜`:''}</span><small>${statusNames[state.status[p.id]]}</small></li>`).join('');
 sections.map.innerHTML=roadMap(links);
 const legend=document.querySelector('.legend');
 if(state.stage.closed.length&&!legend.querySelector('.closed'))legend.insertAdjacentHTML('beforeend','<span class="closed">× 通行止め</span>');
 if(!state.stage.closed.length)legend.querySelector('.closed')?.remove();
 const pickupHere=state.stage.parcels.find(p=>p.pickup?.place===state.at&&state.status[p.id]==='pickup');
 sections.options.innerHTML=(pickupHere?`<p class="hint">🍰 焼き上がりは ${clock(pickupHere.pickup.ready)}。</p>`:'')+links.map(l=>`<button type="button" class="option" data-option="${l.to}" aria-pressed="${l.to===selected}"><span>${l.waiting?'⏳ 焼き上がりまで待つ':mapTown[l.to].icon+' '+mapTown[l.to].name}</span><small>${l.rough?'石段 · ':''}${l.minutes}分</small></button>`).join('');
 sections.preview.innerHTML=move?`<p><strong>${move.waiting?`${clock(move.time)} まで待つ`:`${mapTown[move.to].name}に ${clock(move.time)} 着`}</strong>（＋${move.minutes}分）</p>${move.events.map(e=>`<p class="${['delivered','picked'].includes(e.reason)?'success':'warning'}">${forecast(e)}</p>`).join('')}<button class="primary" id="go" type="button">${move.waiting?'ここで待つ':'この道を進む'}</button>`:'';
 sections.event.textContent=notice||(state.events.length?state.events.map(eventText).join(' '):over?'もう一度、別の道も試せるよ。':'荷物は着いたら自動で渡します。');
 sections.undo.disabled=past.length===0;sections.result.hidden=!over;
 sections.result.innerHTML=over?`<h2 tabindex="-1">${count===3?'3つともお届け！':'今夜の配達はおしまい'}</h2><p>${count} / 3 件お届け · ${clock(state.time)} に終了</p><p>${count===3?'おつかれさま。灯りがひとつずつ消えていくね。':'一手ずつ戻すと、別の道でやり直せるよ。'}</p>`:'';
}
function renderFeedback(random){
 sections.feedback.hidden=!random;
 if(!random)return;
 sections['feedback-mission'].textContent='No.'+state.stage.number;
 const keys=feedback[state.stage.id]??[];
 for(const b of sections.feedback.querySelectorAll('[data-feedback]'))b.setAttribute('aria-pressed',String(keys.includes(b.dataset.feedback)));
 const copy=sections['copy-feedback'], exportBox=sections['feedback-export'];
 const count=Object.keys(feedback).length;
 copy.disabled=!count;
 copy.textContent=count?`感想をまとめてコピー（${count}問）`:'感想をまとめてコピー';
 if(!exportBox.hidden)exportBox.value=summary(feedback);
}
function editFeedback(key){
 feedback=toggleFeedback(loadFeedback(storage)??feedback,state.stage.id,key);
 const saved=saveFeedback(storage,feedback);
 sections['feedback-status'].textContent=saved?'感想をこのブラウザに保存しました。':'このタブを開いている間だけ感想が残ります。';
 renderFeedback(true);
}
async function copyFeedback(){
 const output=summary(feedback);if(!output)return;
 const box=sections['feedback-export'];
 try{
   await navigator.clipboard.writeText(output);
   box.hidden=true;sections['feedback-status'].textContent='コピーしました。チャットに貼り付けられます。';
 }catch{
   box.hidden=false;box.value=output;
   sections['feedback-status'].textContent='下の欄の文章を選択してコピーできます。';
 }
}
function reset(stage,txt=''){
 state=start(stage);past=[];selected=null;notice=txt;
 feedback=loadFeedback(storage)??feedback;
 sections['feedback-status'].textContent='';sections['feedback-export'].hidden=true;render();
}
function nextMission(){
 // Read back before drawing so a different tab's most recent draw is respected.
 history=readHistory(storage)??history;
 const next=draw(history);history=next.history;saveHistory(storage,history);
 reset(next.stage,'締切と地図を確認して、配達の順番を考えよう。');
}
get('game').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.feedback&&isRandom()){editFeedback(b.dataset.feedback);return;}
 if(b.id==='copy-feedback'&&isRandom()){void copyFeedback();return;}
 if(b.id==='tutorial'){if(state.stage!==tutorial)reset(tutorial);return;}
 if(b.id==='random'){if(!isRandom())nextMission();return;}
 if(b.id==='bakery-mode'){if(!isBakery())reset(lastBakery);return;}
 if(b.dataset.bakeryCourse){
   const course=bakeryCourses.find(c=>c.stage.id===b.dataset.bakeryCourse);
   if(course&&state.stage!==course.stage){lastBakery=course.stage;reset(lastBakery);}
   return;
 }
 if(b.id==='next-mission'){nextMission();return;}
 const next=b.dataset.node??b.dataset.option;
 if(next&&choices(state).some(m=>m.to===next)){
   selected=next;notice='';render();
   get('go')?.focus({preventScroll:true});
   if(b.dataset.node)sections.preview.scrollIntoView({block:'nearest'});
   return;
 }
 if(b.id==='go'&&selected){
   const newState=step(state,selected);if(!newState)return;
   past.push(state);state=newState;selected=null;notice='';render();
   if(finished(state))sections.result.querySelector('h2').focus();
   else sections.options.querySelector('button')?.focus({preventScroll:true});
 }else if(b.id==='undo'&&past.length){
   state=past.pop();selected=null;notice='一手戻したよ。違う道を選べます。';render();
 }else if(b.id==='restart'){
   reset(state.stage,currentTown()[state.stage.start??'bakery'].name+'から配達をやり直します。');
 }
});
render();
