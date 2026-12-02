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
export const statusNames={waiting:'配達待ち',delivered:'お届け済み',broken:'崩れた',late:'時間切れ'};
export function clock(t){const n=19*60+48+t;return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');}
export const roadKey=([a,b])=>a+'-'+b;
export const tutorial={id:'tutorial',parcels,closed:[]};
export const openRoads=stage=>roads.filter(r=>!stage.closed.includes(roadKey(r)));
export function start(stage=tutorial){return {stage,at:'bakery',time:0,route:['bakery'],status:Object.fromEntries(stage.parcels.map(p=>[p.id,'waiting'])),events:[]};}
export const finished=s=>s.stage.parcels.every(p=>s.status[p.id]!=='waiting');
export const delivered=s=>s.stage.parcels.filter(p=>s.status[p.id]==='delivered').length;
export function arrival(s,to){
 if(finished(s))return null;
 const road=openRoads(s.stage).find(([a,b])=>(a===s.at&&b===to)||(b===s.at&&a===to));
 if(!road)return null;
 const minutes=road[2],rough=Boolean(road[5]),time=s.time+minutes;
 const events=[];
 for(const p of s.stage.parcels){
   if(s.status[p.id]!=='waiting')continue;
   const reason=rough&&p.fragile?'broken':time>p.due?'late':p.place===to?'delivered':null;
   if(reason)events.push({id:p.id,reason});
 }
 return {to,minutes,rough,time,events};
}
export function choices(s){
 if(finished(s))return [];
 return openRoads(s.stage).filter(([a,b])=>a===s.at||b===s.at).map(([a,b])=>arrival(s,a===s.at?b:a));
}
export function step(s,to){
 const move=arrival(s,to);if(!move)return null;
 const status={...s.status};for(const e of move.events)status[e.id]=e.reason;
 return {stage:s.stage,at:to,time:move.time,status,route:[...s.route,to],events:move.events};
}
