import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { makeInviteGate } from './invite-gate.mjs';
import { fileURLToPath } from 'node:url';
import { createGame, submitAnswer, revealAnswers, buzz, nextRound, resetGame, getPublicView } from './engine.js';

export const promptBank = [
  { text: 'いま、会いたいのは？', options: ['ねこ','いぬ','うさぎ','パンダ'], icons: ['🐈','🐕','🐇','🐼'] },
  { text: '赤いものといえば？', options: null },
  { text: 'ひとくち、甘いもの！', options: ['プリン','ケーキ','アイス','ドーナツ'], icons: ['🍮','🍰','🍨','🍩'] },
  { text: '夏といえば？', options: null },
  { text: 'おやすみの日、どこ行く？', options: ['海','山','映画館','おうち'], icons: ['🏖️','⛰️','🎬','🏠'] },
  { text: '黄色いものといえば？', options: null },
  { text: '好きなアイスの味は？', options: ['いちご','チョコ','バニラ','抹茶'], icons: ['🍓','🍫','🌼','🍵'] },
  { text: 'ふわふわしたものといえば？', options: null },
];
const json = (res, status, body) => { res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}); res.end(JSON.stringify(body)); };
const PUBLIC_MAX_PLAYERS=6;
const PUBLIC_DEFAULT_ROUNDS=3;
const PUBLIC_MAX_ROUNDS=promptBank.length;
const fail = (message, status=400) => Object.assign(new Error(message), {status});
function boundedInteger(value,min,max) { if (!Number.isInteger(value)||value<min||value>max) throw fail(`試作の設定範囲は${min}〜${max}です。`); return value; }
function name(value) { if (typeof value !== 'string') throw fail('名前を入力してください。'); const s=value.normalize('NFKC').trim(); if(!s||!s.replace(/[\u200B-\u200D\u2060\uFEFF]/gu,'').trim()||/[\u0000-\u001F\u007F]/u.test(s)||s.length>20) throw fail('名前は1〜20文字にしてください。'); return s; }
function equal(a,b) { if(typeof a!=='string'||typeof b!=='string'||!/^[a-f0-9]{48}$/.test(a)||!/^[a-f0-9]{48}$/.test(b)) return false; return timingSafeEqual(Buffer.from(a),Buffer.from(b)); }
async function body(req) { let s=''; for await(const c of req) {s+=c;if(s.length>8192)throw fail('入力が長すぎます。',413);} try {return JSON.parse(s);}catch{throw fail('入力を読み取れませんでした。');} }

export function makeServer({now=()=>Date.now(), countdownMs=2400, anticipationMs=1000, roomTtlMs=2*60*60*1000, preview=null, publicLaunch=false}={}) {
  const gate=preview?makeInviteGate({...preview,now}):null;
  if(publicLaunch&&!gate)throw new Error('Public play requires an exact hosting origin.');
  const previewRooms=new Map(), publicRooms=new Map();
  let recentCreates=[];
  const localOnly=!preview;
  const publicRoom=(r, seat)=>{
    if(r.game?.phase==='ready'&&now()>=r.revealAt) {r.game=revealAnswers(r.game); r.buzzAt=r.revealAt+anticipationMs;}
    const view=r.game?getPublicView(r.game):null;
    return {code:r.code, capacity:r.capacity,totalRounds:r.totalRounds,hostId:r.players[0].id,selfId:seat.id,roster:r.players.map(({id,name})=>({id,name})),view,prompt:view?promptBank[(view.roundNumber-1)%promptBank.length]:null,revealAt:r.revealAt,buzzAt:r.buzzAt,serverNow:now(),localOnly};
  };
  const member=(r, token)=>{const p=r.players.find(x=>equal(x.token,token)); if(!p)throw fail('この画面の参加情報がありません。入口から参加してください。',403);return p;};
  const getRoom=(rooms,code)=>{const r=rooms.get(code);if(!r)throw fail('部屋が見つかりません。',404);if(now()-r.createdAt>roomTtlMs){rooms.delete(code);throw fail('試作の部屋の有効時間が終了しました。',410);}return r;};
  const server=http.createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,'http://localhost');
      const isPublic=publicLaunch&&url.pathname.startsWith('/play/');
      if(!isPublic&&gate&&!await gate(req,res,url))return;
      const path=isPublic?url.pathname.slice('/play'.length):url.pathname;
      const rooms=isPublic?publicRooms:previewRooms;
      if(isPublic)res.setHeader('Referrer-Policy','same-origin');
      if(req.method==='GET'&&!path.startsWith('/api/')) {
        const files={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/style.css':'style.css'};
        const file=files[path];if(!file)throw fail('ページがありません。',404);
        const mime=file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'text/html';
        res.writeHead(200,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});
        const content=await readFile(new URL(file,import.meta.url),'utf8');
        const document=isPublic&&file==='index.html'?content
          .replace('<body>',`<body data-public-play data-public-max-players="${PUBLIC_MAX_PLAYERS}" data-public-default-rounds="${PUBLIC_DEFAULT_ROUNDS}" data-public-max-rounds="${PUBLIC_MAX_ROUNDS}">`)
          .replace('ハッピーアイスクリーム｜ローカル試作','ハッピーアイスクリーム｜おもちゃ箱')
          .replace('ローカル通信試作',`オンライン · 2〜${PUBLIC_MAX_PLAYERS}人`)
          .replace('href="/"','href="/play/"')
          .replace('<header>','<nav class="title-navigation" aria-label="ゲーム外への移動"><a class="title-return-link" href="https://fabdemnt-dev.github.io/wa-awesome/toybox/">← 🎪 おもちゃ箱へ戻る</a></nav><header>')
          .replace('href="/style.css"','href="/play/style.css"')
          .replace('src="/app.js"','src="/play/app.js"')
          .replace(/<footer>[^<]*(?:<br>[^<]*)?<\/footer>/,`<footer>オンラインで2〜${PUBLIC_MAX_PLAYERS}人、${PUBLIC_DEFAULT_ROUNDS}〜${PUBLIC_MAX_ROUNDS}ラウンド（初期設定は${PUBLIC_DEFAULT_ROUNDS}）。部屋と結果は長期保存されません。</footer>`)
          :gate&&file==='index.html'?content
          .replace('<body>','<body data-invite-preview>')
          .replace('ハッピーアイスクリーム｜ローカル試作','ハッピーアイスクリーム｜招待制の試遊')
          .replace('ローカル通信試作','招待制のおためし')
          .replace('この試作はこのコンピューター内だけで動作します。','招待された人だけで試せます。試合は長期保存されません。'):content;
        res.end(document);return;
      }
      if(req.method!=='POST')throw fail('この操作は対応していません。',405);
      if(preview ? req.headers.origin!==preview.origin : req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`)throw fail('別のページからの操作はできません。',403);
      const b=await body(req);
      if(path==='/api/create') {
        for(const [key,r] of rooms)if(now()-r.createdAt>roomTtlMs)rooms.delete(key);
        if(rooms.size>=(isPublic?40:100))throw fail('部屋がいっぱいです。時間をおいてもう一度試してください。',429);
        const capacity=boundedInteger(b.players,2,isPublic?PUBLIC_MAX_PLAYERS:12),totalRounds=isPublic
          ?boundedInteger(b.rounds===undefined?PUBLIC_DEFAULT_ROUNDS:b.rounds,PUBLIC_DEFAULT_ROUNDS,PUBLIC_MAX_ROUNDS)
          :boundedInteger(b.rounds,1,20);
        const playerName=name(b.name),token=randomBytes(24).toString('hex');
        if(isPublic){
          const at=now();
          recentCreates=recentCreates.filter(x=>at-x<60_000);
          if(recentCreates.length>=12)throw fail('部屋を作る操作が混み合っています。少し待ってね。',429);
          recentCreates.push(at);
        }
        let code;do{code=randomBytes(isPublic?6:3).toString('hex').toUpperCase();}while(rooms.has(code));
        const player={id:'p1',name:playerName,token};
        const r={code,capacity,totalRounds,players:[player],game:null,revealAt:null,buzzAt:null,createdAt:now()};rooms.set(code,r);
        json(res,200,{token,...publicRoom(r,player)});return;
      }
      const r=getRoom(rooms,String(b.code||'').toUpperCase());
      if(path==='/api/join') {
        if(r.game)throw fail('この部屋はもう始まっています。');if(r.players.length>=r.capacity)throw fail('この部屋は満員です。');
        const player={id:'p'+(r.players.length+1),name:name(b.name),token:randomBytes(24).toString('hex')};r.players.push(player);json(res,200,{token:player.token,...publicRoom(r,player)});return;
      }
      const seat=member(r,b.token);publicRoom(r,seat);
      const host=()=>{if(seat.id!==r.players[0].id)throw fail('部屋を作った人だけが操作できます。',403);};
      if(['/api/answer','/api/buzz','/api/next','/api/reset'].includes(path)&&(!r.game||typeof b.roundId!=='string'||b.roundId!==r.game.roundId))throw fail('前のラウンドの操作です。画面を確認してもう一度お試しください。',409);
      if(path==='/api/start') {
        host();if(r.game)throw fail('すでに始まっています。');if(r.players.length!==r.capacity)throw fail('みんながそろうまで待ってください。');
        r.game=createGame({players:r.players.map(({id,name})=>({id,name})),totalRounds:r.totalRounds,prompts:promptBank.map(x=>x.text)});
      } else if(path==='/api/answer') {
        if(!r.game)throw fail('まだ始まっていません。');
        const question=promptBank[(r.game.roundNumber-1)%promptBank.length];
        if(question.options&&!question.options.includes(b.answer))throw fail('表示された選択肢から選んでください。');
        r.game=submitAnswer(r.game,seat.id,b.answer,{roundId:b.roundId});
        if(r.game.phase==='ready'&&!r.revealAt)r.revealAt=now()+countdownMs;
      } else if(path==='/api/buzz') {
        if(!r.game||!r.buzzAt||now()<r.buzzAt)throw fail('合図が出てから押してね！');
        r.game=buzz(r.game,seat.id,{roundId:b.roundId});
      } else if(path==='/api/next') {
        host();if(!r.game)throw fail('まだ始まっていません。');r.game=nextRound(r.game,{roundId:b.roundId});r.revealAt=null;r.buzzAt=null;
      } else if(path==='/api/reset') {
        host();if(!r.game)throw fail('まだ始まっていません。');r.game=resetGame(r.game);r.revealAt=null;r.buzzAt=null;
      } else if(path!=='/api/state')throw fail('操作がありません。',404);
      json(res,200,publicRoom(r,seat));
    }catch(e){json(res,e.status||400,{error:e.message||'操作できませんでした。',code:e.code||null});}
  });
  return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const isPreview=process.env.ICECREAM_MODE==='invite-preview';
  if(process.env.RENDER==='true'&&!isPreview)throw new Error('Render requires invite-preview mode.');
  let preview=null;
  if(isPreview){
    const rawOrigin=process.env.RENDER_EXTERNAL_URL||process.env.PREVIEW_ORIGIN;
    const url=new URL(rawOrigin);
    if(url.origin!==rawOrigin||url.protocol!=='https:')throw new Error('Invite preview requires one exact HTTPS origin.');
    preview={origin:url.origin,passcode:process.env.PREVIEW_PASSCODE};
  }
  const server=makeServer({preview,publicLaunch:isPreview});
  const port=Number(process.env.PORT||(isPreview?10000:8743));
  server.listen(port,isPreview?'0.0.0.0':'127.0.0.1',()=>console.log(isPreview?'Happy Ice Cream invite preview is listening.':`Happy Ice Cream local prototype: http://127.0.0.1:${port} (localhost only; no Firebase; memory only)`));
}
