import {parcels} from './engine.js?v=6';

export const bakeryStage={
 id:'bakery-trial',
 start:'depot',
 title:'焼きたて便・川べりの街',
 closed:[],
 town:{
   depot:{name:'配達所',icon:'🚲',x:45,y:222},
   square:{name:'川べり広場',icon:'🌿',x:135,y:183},
   library:{name:'夜の図書館',icon:'📚',x:66,y:59},
   oven:{name:'パン屋',icon:'🥖',x:198,y:56},
   florist:{name:'花屋',icon:'🌷',x:244,y:151},
   home:{name:'丘の家',icon:'🏠',x:312,y:207},
 },
 river:'M98 -16 Q150 19 148 70 T134 155 Q121 211 177 279',
 roads:[
   ['depot','square',2,89,209],['depot','library',3,43,138],
   ['square','oven',2,152,117],['square','florist',2,184,179],
   ['library','oven',3,130,45],['oven','florist',3,203,109],
   ['oven','home',3,271,111],['florist','home',2,289,168,true],
 ],
 parcels:parcels.map(p=>p.id==='cake'?{...p,due:15,pickup:{place:'oven',ready:7}}:{...p,due:p.id==='flowers'?9:6}),
};
