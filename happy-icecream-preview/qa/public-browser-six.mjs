import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {makeServer} from '../server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const temp=makeServer();
temp.listen(0,'127.0.0.1');await once(temp,'listening');
const port=temp.address().port;await new Promise(r=>temp.close(r));
const base='http://127.0.0.1:'+port;
const server=makeServer({preview:{origin:base,passcode:'browser-fixture-only-secret-passcode-2468'},publicLaunch:true,countdownMs:400,anticipationMs:250});
server.listen(port,'127.0.0.1');await once(server,'listening');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox']});
try{
 const pages=await Promise.all(Array.from({length:6},async()=>{const ctx=await browser.newContext({viewport:{width:320,height:760},isMobile:true,hasTouch:true});return ctx.newPage();}));
 const [host,...guests]=pages;
 const names=['確認いち','確認に','確認さん','確認よん','確認ご','確認ろく'];
 await host.goto(base+'/play/');
 await host.getByRole('link',{name:'← 🎪 おもちゃ箱へ戻る'}).waitFor();
 await host.getByRole('textbox',{name:'なまえ'}).fill(names[0]);
 const players=host.getByRole('combobox',{name:'人数'});
 assert.deepEqual(await players.locator('option').allTextContents(),['選んでね','2人','3人','4人','5人','6人']);
 await players.selectOption('6');
 const rounds=host.getByRole('combobox',{name:'ラウンド数'});
 assert.equal(await rounds.inputValue(),'3');
 assert.deepEqual(await rounds.locator('option').allTextContents(),['3ラウンド','4ラウンド','5ラウンド','6ラウンド','7ラウンド','8ラウンド']);
 await host.getByRole('button',{name:/この設定で部屋をつくる/}).click();
 const code=await host.locator('.room-code').innerText();
 assert.match(code,/^[A-F0-9]{12}$/);
 for(const [i,p] of guests.entries()){
   await p.goto(base+'/play/?room='+code);
   assert.equal(await p.getByRole('textbox',{name:'部屋のコード'}).inputValue(),code);
   await p.getByRole('textbox',{name:'なまえ'}).fill(names[i+1]);
   await p.getByRole('button',{name:/いっしょに遊ぶ/}).click();
   await p.locator('.room-code').waitFor();
 }
 await Promise.all(pages.map(p=>p.getByText('6 / 6人',{exact:true}).waitFor()));
 await host.getByRole('button',{name:'みんなで、はじめる！'}).click();
 const pick=async(p,answer)=>{await p.getByRole('button',{name:new RegExp(answer)}).click();await p.getByRole('button',{name:'この答えにする！'}).click();};
 const buzz=async p=>p.locator('#buzz').tap();
 await Promise.all(pages.map((p,i)=>pick(p,['ねこ','いぬ','うさぎ'][Math.floor(i/2)])));
 await buzz(pages[1]);await buzz(pages[3]);await buzz(pages[5]);
 await host.getByRole('button',{name:/次のひらめきへ/}).click();
 const different=['りんご','トマト','夕焼け','いちご','流れ星','みかん'];
 await Promise.all(pages.map(async(p,i)=>{const x=p.locator('#free-answer');await x.fill(different[i]);await p.getByRole('button',{name:'この答えにする！'}).click();}));
 await host.getByRole('heading',{name:'あら、みんなちがう！'}).waitFor();
 await host.getByRole('button',{name:/次のひらめきへ/}).click();
 await Promise.all(pages.map(p=>pick(p,'ドーナツ')));
 await buzz(pages[3]);await host.getByRole('button',{name:/できあがりを見る/}).click();
 for(const p of pages){
   await p.getByRole('heading',{name:/わたしたちのアイス/}).waitFor();
   assert.deepEqual(await p.locator('.scoop-label').allTextContents(),['0 scoop','1 scoop','0 scoop','2 scoop','0 scoop','1 scoop']);
   assert.deepEqual(await p.locator('.player .name').allTextContents().then(rows=>rows.map(x=>x.replace(' あなた',''))),await host.locator('.player .name').allTextContents().then(rows=>rows.map(x=>x.replace(' あなた',''))));
   assert.equal(new Set(await p.locator('.player').evaluateAll(cards=>cards.map(c=>c.getBoundingClientRect().top))).size,2);
   const layout=await p.locator('.player').evaluateAll(cards=>cards.map(c=>[c.querySelector('.mini-stack').getBoundingClientRect().top>=c.querySelector('.name').getBoundingClientRect().bottom,c.querySelectorAll('.mini-stack i').length]));
   assert.deepEqual(layout,[[true,0],[true,1],[true,0],[true,2],[true,0],[true,1]]);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 }
 await host.getByRole('button',{name:'同じメンバーでもう一回'}).click();
 await Promise.all(pages.map(p=>p.getByRole('heading',{name:'いま、会いたいのは？'}).waitFor()));
 const alternate=await browser.newPage({viewport:{width:320,height:760},isMobile:true,hasTouch:true});
 await alternate.goto(base+'/play/');
 await alternate.getByRole('textbox',{name:'なまえ'}).fill('長め確認');
 await alternate.getByRole('combobox',{name:'人数'}).selectOption('2');
 await alternate.getByRole('combobox',{name:'ラウンド数'}).selectOption('8');
 await alternate.getByRole('button',{name:/この設定で部屋をつくる/}).click();
 await alternate.getByText(/全8ラウンド/).waitFor();
 assert.equal(await alternate.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 console.log('6 independent 320px mobile viewports, 3 rounds, three pairs, different answers, synchronized scores; no name/score overlap or horizontal overflow');
}finally{await browser.close();await new Promise(r=>server.close(r));}
