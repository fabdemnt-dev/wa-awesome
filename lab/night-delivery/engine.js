export const town={
 bakery:{name:'パン屋',icon:'🥖',x:177,y:224}, square:{name:'街灯広場',icon:'💡',x:52,y:151},
 florist:{name:'花屋',icon:'🌷',x:50,y:49}, bridge:{name:'月見橋',icon:'🌙',x:180,y:48},
 home:{name:'丘の家',icon:'🏠',x:265,y:152}, library:{name:'夜の図書館',icon:'📚',x:311,y:49},
};
export const roads=[
 ['bakery','square',2,104,196],['bakery','home',3,232,198,true],
 ['square','florist',2,35,101],['square','home',3,150,161],
 ['florist','bridge',2,112,37],['florist','home',2,145,100,true],
 ['bridge','home',2,229,98],['bridge','library',3,246,38],
 ['home','library',4,306,101],
];
export const parcels=[
 {id:'flowers',name:'花束',icon:'💐',place:'florist',due:5},
 {id:'cake',name:'ケーキ',icon:'🍰',place:'home',due:8,fragile:true},
 {id:'books',name:'本',icon:'📕',place:'library',due:12},
];
export const statusNames={pickup:'受け取り待ち',waiting:'配達待ち',delivered:'お届け済み',broken:'崩れた',late:'時間切れ'};
export function clock(t){const n=19*60+48+t;return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');}
export const roadKey=([a,b])=>a+'-'+b;
export const tutorial={id:'tutorial',parcels,closed:[]};
export const WAIT='wait-for-oven';
export const openRoads=stage=>(stage.roads??roads).filter(r=>!stage.closed.includes(roadKey(r)));
export function start(stage=tutorial){
 const at=stage.start??'bakery';
 return {stage,at,time:0,route:[at],status:Object.fromEntries(stage.parcels.map(p=>[p.id,p.pickup?'pickup':'waiting'])),events:[]};
}
export const finished=s=>s.stage.parcels.every(p=>!['waiting','pickup'].includes(s.status[p.id]));
export const delivered=s=>s.stage.parcels.filter(p=>s.status[p.id]==='delivered').length;
export function arrival(s,to){
 if(finished(s))return null;
 const waiting=to===WAIT;
 const ready=waiting?s.stage.parcels.find(p=>s.status[p.id]==='pickup'&&p.pickup.place===s.at&&p.pickup.ready>s.time):null;
 const road=waiting?null:openRoads(s.stage).find(([a,b])=>(a===s.at&&b===to)||(b===s.at&&a===to));
 if(waiting?!ready:!road)return null;
 const place=waiting?s.at:to, minutes=waiting?ready.pickup.ready-s.time:road[2],rough=Boolean(road?.[5]),time=s.time+minutes;
 const events=[];
 for(const p of s.stage.parcels){
   const status=s.status[p.id];
   if(status!=='waiting'&&status!=='pickup')continue;
   let reason=null;
   if(status==='pickup')reason=time>p.due?'late':p.pickup.place===place&&time>=p.pickup.ready?'picked':null;
   else reason=rough&&p.fragile?'broken':time>p.due?'late':p.place===place?'delivered':null;
   if(reason)events.push({id:p.id,reason});
 }
 return {to,place,minutes,rough,time,events,waiting};
}
export function choices(s){
 if(finished(s))return [];
 const moves=openRoads(s.stage).filter(([a,b])=>a===s.at||b===s.at).map(([a,b])=>arrival(s,a===s.at?b:a));
 const wait=arrival(s,WAIT);return wait?[...moves,wait]:moves;
}
export function step(s,to){
 const move=arrival(s,to);if(!move)return null;
 const status={...s.status};for(const e of move.events)status[e.id]=e.reason==='picked'?'waiting':e.reason;
 return {stage:s.stage,at:move.place,time:move.time,status,route:move.waiting?s.route:[...s.route,move.place],events:move.events};
}
