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
   ['oven','home',3,271,111],['florist','home',2,266,189,true],
 ],
 parcels:parcels.map(p=>p.id==='cake'?{...p,due:15,pickup:{place:'oven',ready:7}}:{...p,due:p.id==='flowers'?9:6}),
};

// Each course has its own map, deadlines and bake time. The first course stays
// exactly as it was; these are independent from the numbered shuffle puzzles.
const courseParcels=(flowers,cake,books,ready)=>parcels.map(p=>p.id==='cake'
  ? {...p,due:cake,pickup:{place:'oven',ready}}
  : {...p,due:p.id==='flowers'?flowers:books});

export const bakeryCourses=[
 {name:'川べりの街',stage:bakeryStage},
 {name:'星灯りの通り',stage:{
   id:'bakery-starlight',start:'depot',title:'焼きたて便・星灯りの通り',closed:[],
   town:{
     depot:{name:'配達所',icon:'🚲',x:47,y:217},
     florist:{name:'花屋',icon:'🌷',x:57,y:58},
     oven:{name:'パン屋',icon:'🥖',x:176,y:125},
     home:{name:'灯りの家',icon:'🏠',x:303,y:55},
     square:{name:'星見広場',icon:'✨',x:166,y:221},
     library:{name:'夜の図書館',icon:'📚',x:303,y:218},
   },
   river:'M102 -14 C73 45 112 94 114 140 S104 221 123 285',
   roads:[
     ['depot','florist',3,34,136],['depot','square',2,107,237],
     ['florist','oven',3,123,73],['oven','square',2,153,174],
     ['oven','home',3,234,76],['home','library',3,323,132],
     ['square','library',2,233,237],['oven','library',2,250,149,true],
   ],
   parcels:courseParcels(3,9,12,6),
 }},
 {name:'風車の丘',stage:{
   id:'bakery-windmill',start:'depot',title:'焼きたて便・風車の丘',closed:[],
   town:{
     depot:{name:'配達所',icon:'🚲',x:49,y:215},
     oven:{name:'パン屋',icon:'🥖',x:52,y:64},
     home:{name:'風車の家',icon:'🏠',x:173,y:58},
     library:{name:'夜の図書館',icon:'📚',x:302,y:63},
     florist:{name:'花屋',icon:'🌷',x:306,y:219},
     square:{name:'丘の広場',icon:'🌿',x:176,y:214},
   },
   river:'M213 -18 C232 41 218 87 230 143 S273 213 257 283',
   roads:[
     ['depot','oven',2,32,142],['depot','square',2,113,233],
     ['oven','home',2,112,43],['oven','square',4,91,149],
     ['square','home',2,199,135,true],['home','library',3,239,44],
     ['library','florist',3,327,141],['square','florist',4,242,237],
   ],
   parcels:courseParcels(13,7,10,5),
 }},
];
