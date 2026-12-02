import {missions} from './missions.js?v=2';
export const feedbackKey='wa-awesome:night-delivery:feedback-v1';
export const labels={
 fun:'おもしろかった',
 hard:'むずかしかった',
 similar:'前の問題に似てた',
 repeat:'同じ問題が出た'
};
export function clean(value){
 return Object.fromEntries(missions.flatMap(({id})=>{
   const keys=Array.isArray(value?.[id])?Object.keys(labels).filter(k=>value[id].includes(k)):[];
   return keys.length?[[id,keys]]:[];
 }));
}
export function loadFeedback(storage){
 try{const raw=storage?.getItem(feedbackKey);return raw==null?null:clean(JSON.parse(raw));}catch{return null;}
}
export function saveFeedback(storage,value){
 try{if(!storage)return false;storage.setItem(feedbackKey,JSON.stringify(clean(value)));return true;}catch{return false;}
}
export function toggleFeedback(value,id,key){
 const next=clean(value);
 if(!missions.some(m=>m.id===id)||!Object.hasOwn(labels,key))return next;
 const old=next[id]??[];
 next[id]=old.includes(key)?old.filter(k=>k!==key):[...old,key];
 return clean(next);
}
export function summary(value){
 const valid=clean(value);
 const lines=missions.flatMap(({id,number})=>valid[id]?
   ['No.'+number+'：'+valid[id].map(key=>labels[key]).join('、')]:[]);
 return lines.length?['おやすみ配達便｜おまかせ配達の感想',...lines].join('\n'):'';
}
