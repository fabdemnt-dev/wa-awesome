export const SIDE=6, BUY_LIMIT=2;
export const SHOPS=['☕','📚','🌷','🍞','🍰','🧺','🪴','🎁'];
export const STREETS=[
 ['あんず通り','杏','#f4be98','#522719'],['すずらん通り','鈴','#c8dec1','#214432'],
 ['ソーダ横丁','泡','#bfdbeb','#20495f'],['すみれ小路','菫','#e2d1ef','#492b60']
];
export const coord=i=>'ABCDEF'[i%SIDE]+(1+Math.floor(i/SIDE));
export const neighbors=i=>[i%SIDE?i-1:-1,i%SIDE<SIDE-1?i+1:-1,i>=SIDE?i-SIDE:-1,i<SIDE*(SIDE-1)?i+SIDE:-1].filter(x=>x>=0);
export const active=(g,k)=>g.board.some(c=>c?.street===k);
export const size=(g,k)=>g.board.filter(c=>c?.street===k).length;
export const price=(g,k)=>100+50*size(g,k);
export const current=g=>g.players[g.turn%g.players.length];
export const money=n=>n.toLocaleString('ja-JP')+' コイン';
export const CPU_NAMES=['コトリ店長','こぐま店長','こねこ店長'];
export const cpuChoices=h=>Array.from({length:5-h-Math.max(0,2-h)},(_,i)=>i+Math.max(0,2-h));
export const roundsFor=n=>n===4?6:8;
export function create(humans=1,cpus=1,random=Math.random){
 if(!Number.isInteger(humans)||humans<1||humans>4||!cpuChoices(humans).includes(cpus))throw new RangeError('Invalid seat counts');
 const players=Array.from({length:humans+cpus},(_,i)=>({
   name:i>=humans?CPU_NAMES[i-humans]:humans===1?'あなた':'プレイヤー'+(i+1),
   cpu:i>=humans,cash:1000,shares:STREETS.map(()=>0)
 }));
 const g={board:Array(36).fill(null),types:Array.from({length:36},(_,i)=>i%SHOPS.length),players,humans,cpus,rounds:roundsFor(players.length),turn:0,phase:'place',hand:[],queue:[],log:[],last:null};
 for(let i=35;i>0;i--){const j=Math.floor(random()*(i+1));[g.types[i],g.types[j]]=[g.types[j],g.types[i]];}
 for(const i of [7,10,25,28])g.board[i]={street:null};
 g.queue=g.board.flatMap((c,i)=>c?[]:[i]);
 for(let i=g.queue.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[g.queue[i],g.queue[j]]=[g.queue[j],g.queue[i]];}
 deal(g);
 return g;
}
function deal(g){
 g.hand=g.queue.splice(0,Math.min(4,g.queue.length));
 const next=g.queue.findIndex(i=>neighbors(i).some(j=>g.board[j]));
 if(next>=0&&!g.hand.some(i=>neighbors(i).some(j=>g.board[j]))){
   const [adj]=g.queue.splice(next,1,g.hand[0]);g.hand[0]=adj;
 }
}
export function proposal(g,i){
 if(!g.hand.includes(i)||g.board[i]||g.phase!=='place')return null;
 const loose=new Set(),touch=new Set(),front=[i];
 while(front.length)for(const j of neighbors(front.pop())){
   const cell=g.board[j];if(!cell)continue;
   if(cell.street!==null)touch.add(cell.street);
   else if(!loose.has(j)){loose.add(j);front.push(j);}
 }
 const chain=[...touch].sort((a,b)=>size(g,b)-size(g,a)||a-b);
 const fresh=loose.size>0&&!chain.length?STREETS.findIndex((_,k)=>!active(g,k)):-1;
 const target=chain[0]??(fresh<0?null:fresh),absorbed=chain.slice(1);
 const payouts=g.players.map(()=>0),bonus=g.players.map(()=>0);
 for(const k of absorbed){
   const top=Math.max(...g.players.map(p=>p.shares[k]));
   const holders=g.players.filter(p=>top>0&&p.shares[k]===top).length;
   g.players.forEach((p,j)=>{
     if(top>0&&p.shares[k]===top)bonus[j]+=Math.floor(400/holders);
     payouts[j]+=p.shares[k]*price(g,k);
   });
 }
 return {i,loose:[...loose],target,fresh:fresh>=0,absorbed,payouts:payouts.map((p,j)=>p+bonus[j]),bonus};
}
export function place(g,i){
 const m=proposal(g,i);if(!m)return false;
 for(const c of g.board)if(c&&m.absorbed.includes(c.street))c.street=m.target;
 g.players.forEach((p,j)=>{p.cash+=m.payouts[j];for(const k of m.absorbed)p.shares[k]=0;});
 for(const k of [i,...m.loose])g.board[k]={street:m.target};
 if(m.fresh)current(g).shares[m.target]++;
 g.last=i;g.queue.push(...g.hand.filter(j=>j!==i));g.hand=[];
 if(m.absorbed.length)g.log.unshift(STREETS[m.target][0]+'が'+m.absorbed.map(k=>STREETS[k][0]).join('・')+'を吸収。'+g.players.map((p,j)=>p.name+' ＋'+m.payouts[j]).join('／'));
 else if(m.fresh)g.log.unshift(STREETS[m.target][0]+'が誕生。'+current(g).name+'に創業株1枚。');
 g.phase='buy';g.bought=0;return true;
}
export function buy(g,k){
 if(g.phase!=='buy'||!active(g,k)||g.bought>=BUY_LIMIT||current(g).cash<price(g,k))return false;
 const p=current(g);p.cash-=price(g,k);p.shares[k]++;g.bought++;return true;
}
export function advance(g){
 if(g.phase!=='buy')return false;
 g.turn++;
 if(g.turn===g.rounds*g.players.length){g.phase='end';return true;}
 if(g.turn===g.players.length*g.rounds/2){
   const festival=g.players.map(p=>p.shares.reduce((s,n)=>s+50*n,0));
   g.players.forEach((p,j)=>p.cash+=festival[j]);
   g.log.unshift('週末マルシェの配当（株1枚につき50）：'+g.players.map((p,j)=>p.name+' ＋'+festival[j]).join('／'));
 }
 g.phase='place';deal(g);return true;
}
export function score(g,p){return p.cash+p.shares.reduce((sum,n,k)=>sum+n*price(g,k),0);}
export function cpu(g){
 const p=current(g);if(!p?.cpu||g.phase!=='place')return false;
 const index=g.players.indexOf(p);
 const rivals=g.players.filter(q=>q!==p);
 const scoreMove=m=>{
   const extendsStreet=m.target!==null&&!m.fresh?p.shares[m.target]*26:0;
   const rivalPayout=Math.max(...m.payouts.filter((_,j)=>j!==index));
   return m.payouts[index]-rivalPayout*.9+(m.fresh?170:0)+extendsStreet+(m.target!==null?40:0)+m.loose.length*8;
 };
 const m=g.hand.map(i=>proposal(g,i)).sort((a,b)=>scoreMove(b)-scoreMove(a))[0];if(!m)return false;
 place(g,m.i);
 const bids=STREETS.map((_,k)=>k).filter(k=>active(g,k)).sort((a,b)=>{
   const value=k=>55*(p.shares[k]-Math.max(...rivals.map(q=>q.shares[k])))-14*size(g,k);
   return value(b)-value(a);
 });
 for(const k of bids.slice(0,2))buy(g,k);
 return advance(g);
}
