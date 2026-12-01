import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

// Minimal DOM model: test script wiring/state, not CSS/layout or a real browser.
export async function standaloneHarness(){
  let time=10000;const nodes=new Map(),roots=[],timers=[],networkCalls=[];
  const document={activeElement:{tagName:'BODY'},querySelector:s=>nodes.get(s.slice(1))??null,querySelectorAll:s=>roots.flatMap(r=>r.querySelectorAll(s)),addEventListener(){},createElement:tag=>element(tag)};
  function element(tag='div',attrs={}){
    const e={tagName:tag.toUpperCase(),id:attrs.id||'',dataset:{},value:attrs.value||'',textContent:'',style:{},className:attrs.class||'',disabled:'disabled' in attrs,children:[],handlers:{},attributes:attrs,
      classList:{add(){},remove(){},toggle(){}},addEventListener(type,fn){this.handlers[type]=fn;},setAttribute(name,value){this.attributes[name]=value;},append(child){this.children.push(child);},
      querySelectorAll(selector){const m=/^\[([^\]]+)\]$/.exec(selector);return m?this.children.filter(c=>m[1] in c.attributes):[];},
      replaceChildren(){this.innerHTML='';},focus(){document.activeElement=this;},setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;},
    };
    for(const [k,v]of Object.entries(attrs))if(k.startsWith('data-'))e.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=v;
    Object.defineProperty(e,'innerHTML',{get(){return this.html||'';},set(html){this.html=html;if(this.children.includes(document.activeElement))document.activeElement={tagName:'BODY'};for(const child of this.children)if(child.id)nodes.delete(child.id);this.children=[];for(const match of html.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi)){
      const attrs={};for(const a of match[2].matchAll(/([a-z][a-z0-9-]*)(?:="([^"]*)"|'([^']*)')?/gi))attrs[a[1]]=a[2]??a[3]??'';
      const child=element(match[1],attrs);this.children.push(child);if(child.id)nodes.set(child.id,child);
    }}});
    return e;
  }
  for(const id of ['app','local-seats','local-pads','toast','party']){const node=element('div',{id});nodes.set(id,node);roots.push(node);}
  const html=await readFile(new URL('../happy-icecream-play.html',import.meta.url),'utf8');
  let script=html.match(/<script[^>]*>([\s\S]*?)<\/script>/i)[1];
  script=script.replace(/\}\)\(\);\s*$/,'globalThis.review={api,accept,action,transport,localBuzz,renderPads,updateTimers,getData:()=>data,getLatest:()=>latest};})();');
  class FakeDate extends Date{static now(){return time;}}
  const context=vm.createContext({console,URL,Date:FakeDate,Math,JSON,Error,Object,String,Number,Array,document,
    location:{href:'file:///happy-icecream-play.html',origin:'null'},history:{replaceState(){}},navigator:{},
    matchMedia:()=>({matches:true}),setInterval:(fn,ms)=>timers.push({fn,ms}),setTimeout:()=>0,clearTimeout(){},
    fetch:(...args)=>{networkCalls.push(args);throw Error('unexpected external request');},
  });context.window=context;
  vm.runInContext(script,context,{filename:'happy-icecream-play.html'});
  return {context,nodes,networkCalls,advance:n=>time+=n,tick:()=>timers.forEach(x=>x.fn()),review:context.review,html};
}
