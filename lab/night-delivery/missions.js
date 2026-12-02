import {parcels} from './engine.js?v=2';

const entries=[
 ['n01',[4,9,13],['florist-bridge']],
 ['n02',[4,8,13],['home-library']],
 ['n03',[4,13,9],[]],
 ['n04',[4,14,9],['home-library']],
 ['n05',[7,5,12],[]],
 ['n06',[9,5,14],['florist-home']],
 ['n07',[14,5,9],[]],
 ['n08',[15,5,10],['home-library']],
];
export const missions=entries.map(([id,deadlines,closed],i)=>({
 id,number:i+1,closed,parcels:parcels.map((p,j)=>({...p,due:deadlines[j]}))
}));
export const historyKey='wa-awesome:night-delivery:shuffle-v1';
export function readHistory(storage){
 try{return JSON.parse(storage?.getItem(historyKey)??'null');}catch{return null;}
}
export function saveHistory(storage,value){
 try{storage?.setItem(historyKey,JSON.stringify(value));}catch{/* keep the session history if storage is unavailable */}
}
export function draw(previous,random=Math.random){
 const ids=missions.map(m=>m.id);
 const seen=Array.isArray(previous?.seen)?[...new Set(previous.seen.filter(id=>ids.includes(id)))]:[];
 const last=ids.includes(previous?.last)?previous.last:null;
 const cycle=Math.min(999999,Number.isSafeInteger(previous?.cycle)&&previous.cycle>=1?previous.cycle:1);
 const reset=seen.length===ids.length, choices=ids.filter(id=>reset?id!==last:!seen.includes(id));
 const id=choices[Math.floor(random()*choices.length)];
 const history={cycle:reset?cycle+1:cycle,seen:reset?[id]:[...seen,id],last:id};
 return {stage:missions.find(m=>m.id===id),history};
}
