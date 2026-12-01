import {createGame,submitAnswer,revealAnswers,buzz,nextRound,resetGame,getPublicView} from './engine.js';
// In-memory, same-device play only. This deliberately provides no anti-cheat or remote authentication.
export function makeLocalTransport({prompts,now=()=>Date.now(),countdownMs=2400,anticipationMs=1000,onChange=()=>{}}) {
  let room=null;
  const validName=(x)=>{const n=String(x||'').normalize('NFKC').trim();if(!n||n.length>20||!n.replace(/[\u200B-\u200D\u2060\uFEFF]/gu,'').trim()||/[\u0000-\u001F\u007F]/u.test(n))throw Error('名前は読める文字で1〜20文字にしてください。');return n;};
  const view=(seat)=>{if(room.game?.phase==='ready'&&now()>=room.revealAt){room.game=revealAnswers(room.game);room.buzzAt=room.revealAt+anticipationMs;}const v=room.game?getPublicView(room.game):null;const result={code:'LOCAL',capacity:room.players.length,totalRounds:room.totalRounds,hostId:'p1',selfId:seat.id,roster:room.players,view:v,prompt:v?prompts[(v.roundNumber-1)%prompts.length]:null,revealAt:room.revealAt,buzzAt:room.buzzAt,serverNow:now(),localOnly:true};onChange(result);return result;};
  const identity=(id)=>({code:'LOCAL',token:id});
  async function request(path,b={}) {
    try {
      if(path==='create') {
        if(!Number.isInteger(b.players)||b.players<2||b.players>12||!Number.isInteger(b.rounds)||b.rounds<1||b.rounds>20)throw Error('試す人数とラウンド数を選んでください。');
        const players=Array.from({length:b.players},(_,i)=>({id:'p'+(i+1),name:validName(i===0?b.name:(b.names?.[i-1]?.trim()||'プレイヤー'+(i+1)))}));
        room={players,totalRounds:b.rounds,game:null,revealAt:null,buzzAt:null};return {ok:true,status:200,json:async()=>({token:'p1',...view(players[0])})};
      }
      if(!room)throw Error('まず、おためしゲームを作ってね。');const seat=room.players.find(p=>p.id===b.token);if(!seat)throw Error('操作する人を選んでください。');
      view(seat);
      if(['answer','buzz','next','reset'].includes(path)&&(!room.game||b.roundId!==room.game.roundId))throw Error('前のラウンドの操作です。');
      if(['start','next','reset'].includes(path)&&seat.id!=='p1')throw Error('最初の人の画面から操作してください。');
      if(path==='start'){if(room.game)throw Error('すでに始まっています。');room.game=createGame({players:room.players,totalRounds:room.totalRounds,prompts:prompts.map(p=>p.text)});}
      else if(path==='answer'){const p=prompts[(room.game.roundNumber-1)%prompts.length];if(p.options&&!p.options.includes(b.answer))throw Error('選択肢から選んでね。');room.game=submitAnswer(room.game,seat.id,b.answer,{roundId:b.roundId});if(room.game.phase==='ready'&&!room.revealAt)room.revealAt=now()+countdownMs;}
      else if(path==='buzz'){if(!room.buzzAt||now()<room.buzzAt)throw Error('合図を待ってね！');room.game=buzz(room.game,seat.id,{roundId:b.roundId});}
      else if(path==='next'){room.game=nextRound(room.game,{roundId:b.roundId});room.revealAt=null;room.buzzAt=null;}
      else if(path==='reset'){room.game=resetGame(room.game);room.revealAt=null;room.buzzAt=null;}
      else if(path!=='state')throw Error('この操作はありません。');
      return {ok:true,status:200,json:async()=>view(seat)};
    }catch(error){return {ok:false,status:400,json:async()=>({error:error.message})};}
  }
  return {request,identity};
}
