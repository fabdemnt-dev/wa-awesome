import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
const sha = s => createHash('sha256').update(s).digest();
const sessionMs = 4 * 60 * 60 * 1000;
const validRoom = s => /^[A-F0-9]{6}$/.test(s ?? '') ? s : '';
const tokenName = 'happy_icecream_preview';
const headers = {
  'Cache-Control':'no-store',
  // Preserve the Origin header on same-origin browser POSTs, but omit cross-site referrers.
  'Referrer-Policy':'same-origin',
  'X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow, noarchive',
  'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
function page(res,status,{room='',error=''}={}) {
  res.writeHead(status,{...headers,'Content-Type':'text/html; charset=utf-8'});
  res.end(`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>招待制のおためし | ハッピーアイスクリーム</title>
  <style>body{margin:0;padding:24px 16px;background:#dff8fc;color:#352743;font:16px/1.6 system-ui,sans-serif}main{box-sizing:border-box;max-width:440px;margin:8vh auto 0;padding:24px;border:3px solid;border-radius:24px;background:#fffdf2;box-shadow:5px 5px}h1{font-size:clamp(22px,6vw,30px);line-height:1.3}label,input,button{display:block;width:100%;box-sizing:border-box;font:inherit}input,button{margin-top:8px;min-height:48px;border:2px solid;border-radius:12px;padding:10px;color:inherit}button{margin-top:16px;background:#ffe681;font-weight:750}label{font-weight:700}small{font-size:14px}.error{color:#851747}</style>
  <main><small>🍦 招待制のおためし</small><h1>ハッピーアイスクリーム</h1><p>招待を受け取った人だけ遊べます。合言葉を入れてね。</p><form method="post" action="/preview-access"><input type="hidden" name="room" value="${room}"><label for="pass">試遊の合言葉</label><input type="password" id="pass" name="pass" required maxlength="128" autocomplete="current-password" autocapitalize="none" spellcheck="false"><button>試遊に入る</button></form>${error?`<p class="error" role="alert">${error}</p>`:''}</main></html>`);
}
async function form(req) {
  const chunks=[]; let length=0;
  for await(const chunk of req){length+=chunk.length;if(length>1024)return null;chunks.push(chunk);}
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}
export function makeInviteGate({passcode,origin,now=Date.now,secure=true}) {
  if(!/^[a-zA-Z0-9_-]{32,128}$/.test(passcode??''))throw new Error('PREVIEW_PASSCODE must be a randomly generated URL-safe secret of at least 32 characters.');
  const expected=sha(passcode);
  const key=randomBytes(32);
  const sign = payload => createHmac('sha256',key).update(payload).digest('base64url');
  let failureWindow = 0, failures = 0;
  function admitted(req) {
    const cookie=(req.headers.cookie??'').split(';').map(s=>s.trim()).find(s=>s.startsWith(tokenName+'='))?.slice(tokenName.length+1);
    const match=/^(\d{13}\.[a-zA-Z0-9_-]{22})\.([a-zA-Z0-9_-]{43})$/.exec(cookie??'');
    return !!match && Number(match[1].split('.')[0])>now() && timingSafeEqual(Buffer.from(match[2]),Buffer.from(sign(match[1])));
  }
  return async(req,res,url)=>{
    res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
    res.setHeader('Referrer-Policy','same-origin');
    if(req.method==='GET'&&url.pathname==='/healthz'){res.writeHead(200,{...headers,'Content-Type':'text/plain'});res.end('ok');return false;}
    if(req.method==='POST'&&url.pathname==='/preview-access'){
      if(req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded'){page(res,403);return false;}
      const data=await form(req);
      if(!data){page(res,413);return false;}
      const room=validRoom(data.get('room'));
      if(!timingSafeEqual(sha(data.get('pass')??''),expected)){
        if(now()>=failureWindow){failureWindow=now()+60_000;failures=0;}
        if(++failures>20){page(res,429,{room,error:'何度か試したようです。少し待ってね。'});return false;}
        page(res,401,{room,error:'合言葉が違うみたい。もう一度確かめてね。'});return false;
      }
      const payload=`${now()+sessionMs}.${randomBytes(16).toString('base64url')}`;
      res.writeHead(303,{...headers,Location:room?'/?room='+room:'/','Set-Cookie':`${tokenName}=${payload}.${sign(payload)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sessionMs/1000}${secure?'; Secure':''}`});res.end();return false;
    }
    if(admitted(req))return true;
    if(req.method==='GET'&&(url.pathname==='/'||url.pathname==='/index.html')){
      page(res,200,{room:validRoom(url.searchParams.get('room')?.toUpperCase())});return false;
    }
    res.writeHead(401,{...headers,'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify({code:'PREVIEW_SIGN_IN',error:'試遊の合言葉を入れ直してください。'}));return false;
  };
}
