/* 온라인 대전. index.html 안에 끼워 넣어 같은 스크립트 범위에서 돌아간다. */
var NET={
  on:false, live:false, role:0, phase:'pick', sel:0, code:'', join:'',
  status:'', peer:null, conn:null, gen:0, going:false, leaving:false,
  frame:0, sent:0, delay:3, waitT:0, goodT:0, rng:1, buf:[{},{}], _inp:null, psig:''
};
var ALPHA='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
var realRandom=Math.random;
var BTN_X=390, BTN_W=500, BTN_H=96, BTN_Y=[270,400];

function makeCode(){
  var s='', i;
  for(i=0;i<4;i++) s+=ALPHA[Math.floor(realRandom()*ALPHA.length)];
  return s;
}
function packInp(I){
  var n=0, keys=['left','right','up','down','atk','sp','sp2','ult'], i;
  for(i=0;i<8;i++) if(I[keys[i]]) n|=1<<i;
  for(i=0;i<8;i++) if(I[keys[i]+'P']) n|=1<<(8+i);
  return n;
}
function unpackInp(n){
  var o={}, keys=['left','right','up','down','atk','sp','sp2','ult'], i;
  n=n|0;
  for(i=0;i<8;i++){ o[keys[i]]=(n&(1<<i))!==0; o[keys[i]+'P']=(n&(1<<(8+i)))!==0; }
  return o;
}
function netRand(){
  NET.rng|=0;
  NET.rng=NET.rng+0x6D2B79F5|0;
  var t=Math.imul(NET.rng^NET.rng>>>15, 1|NET.rng);
  t=t+Math.imul(t^t>>>7, 61|t)^t;
  return ((t^t>>>14)>>>0)/4294967296;
}
function simCall(fn){
  var prevR=Math.random, prevS=sfx;
  Math.random=netRand;
  sfx=function(k,vol,rate){
    Math.random=realRandom;
    try{ return prevS(k,vol,rate); }
    finally{ Math.random=netRand; }
  };
  try{ fn(); }
  finally{ Math.random=prevR; sfx=prevS; }
}
function netSend(m){
  try{ if(NET.conn&&NET.conn.open) NET.conn.send(m); }catch(e){}
}
function netReset(){
  NET.gen++;
  NET.live=false; NET.on=false; NET.going=false; NET._inp=null;
  NET.frame=0; NET.sent=0; NET.buf=[{},{}]; NET.psig=''; NET.waitT=0; NET.goodT=0;
  acc=0;
  var c=NET.conn, p=NET.peer;
  NET.conn=null; NET.peer=null;
  try{ if(c) c.close(); }catch(e){}
  try{ if(p) p.destroy(); }catch(e){}
}
function netLobby(msg){
  if(NET.leaving) return;
  NET.leaving=true;
  netReset();
  _toTitle();
  state='online';
  paused=false;
  NET.phase='pick';
  NET.sel=0;
  NET.join='';
  NET.status=msg==null?'':msg;
  NET.leaving=false;
  try{ cv.focus(); }catch(e){}
}
function ensurePeer(){
  if(typeof Peer==='function') return true;
  NET.status='연결 도구를 불러오지 못했어요. 인터넷을 확인해 주세요';
  return false;
}
function peerFail(err){
  var t=err&&err.type||'';
  if(t==='peer-unavailable') return '그 코드의 방이 없어요';
  if(t==='network'||t==='server-error'||t==='socket-error'||t==='disconnected') return '연결 서버에 닿지 못했어요';
  return '';
}
function wireConn(c, g){
  NET.conn=c;
  c.on('data', function(m){ if(g===NET.gen) netOn(m); });
  c.on('open', function(){
    if(g!==NET.gen) return;
    NET.on=true;
    cpu.on=false;
    mode='battle';
    NET.status='';
    toSelect();
    pick[0].cur=0; pick[0].skin=0; pick[0].lock=false;
    pick[1].cur=1; pick[1].skin=0; pick[1].lock=false;
    NET.psig='';
    netPushPick();
    toast(NET.role===0?'상대가 들어왔어요':'방에 들어왔어요');
  });
  c.on('close', function(){ if(g===NET.gen) netDrop(); });
  c.on('error', function(){ if(g===NET.gen) netDrop(); });
}
function localPack(){
  var a=readInputOrig(0), b=readInputOrig(1), o={}, keys=['left','right','up','down','atk','sp','sp2','ult'], i;
  for(i=0;i<8;i++){
    o[keys[i]]=!!(a[keys[i]]||b[keys[i]]);
    o[keys[i]+'P']=!!(a[keys[i]+'P']||b[keys[i]+'P']);
  }
  return o;
}
function netHost(tryN){
  if(!ensurePeer()) return;
  netReset();
  var g=NET.gen;
  tryN=tryN||0;
  NET.role=0;
  NET.code=makeCode();
  NET.phase='wait';
  NET.status='';
  var peer=new Peer('sd'+NET.code);
  NET.peer=peer;
  peer.on('open', function(){ if(g===NET.gen) NET.status=''; });
  peer.on('connection', function(c){
    if(g!==NET.gen) return;
    if(NET.conn){ try{ c.close(); }catch(e){} return; }
    wireConn(c, g);
  });
  peer.on('error', function(err){
    if(g!==NET.gen) return;
    if(err&&err.type==='unavailable-id' && tryN<4){ netHost(tryN+1); return; }
    netLobby(peerFail(err)||'방을 만들지 못했어요');
  });
}
function netJoin(code){
  if(!ensurePeer()) return;
  code=String(code||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4);
  if(code.length<4 || code.split('').some(function(ch){ return ALPHA.indexOf(ch)<0; })){
    NET.status='코드 4글자를 넣어 주세요';
    return;
  }
  netReset();
  var g=NET.gen;
  NET.role=1;
  NET.code=code;
  NET.phase='wait';
  NET.status='';
  var peer=new Peer();
  NET.peer=peer;
  peer.on('open', function(){
    if(g!==NET.gen) return;
    wireConn(peer.connect('sd'+code, {reliable:true}), g);
  });
  peer.on('error', function(err){
    if(g!==NET.gen) return;
    netLobby(peerFail(err)||'들어가지 못했어요');
  });
}
function netPushPick(){
  var s=pick[NET.role];
  var sig=s.cur+'|'+s.skin+'|'+(s.lock?1:0);
  if(sig===NET.psig) return;
  NET.psig=sig;
  netSend({t:'pk', cur:s.cur|0, skin:s.skin|0, lock:!!s.lock});
}
function applyPicks(p){
  if(!p||!p[0]||!p[1]) return;
  pick[0].cur=p[0].cur|0; pick[0].skin=p[0].skin|0; pick[0].lock=true;
  pick[1].cur=p[1].cur|0; pick[1].skin=p[1].skin|0; pick[1].lock=true;
}
function beginOnlineMatch(seed){
  if(NET.live) return;
  NET.rng=seed>>>0||1;
  NET.frame=0; NET.sent=0; NET.buf=[{},{}]; NET.delay=3; NET.waitT=0; NET.goodT=0; NET.acc=0; NET._inp=null;
  NET.live=true; NET.going=true; paused=false;
  simCall(function(){ startMatch(); });
}
function netOn(m){
  if(!m||typeof m!=='object') return;
  if(m.t==='bye'){ netLobby('상대가 나갔어요'); return; }
  if(m.t==='pk'){
    var i=1-NET.role;
    pick[i].cur=m.cur|0; pick[i].skin=m.skin|0; pick[i].lock=!!m.lock;
    return;
  }
  if(m.t==='go'){
    applyPicks(m.p);
    beginOnlineMatch(m.seed|0);
    return;
  }
  if(m.t==='in'){
    var f=m.f|0;
    if(f>=NET.frame) NET.buf[1-NET.role][f]=m.n|0;
  }
}
function netDrop(){
  if(NET.leaving) return;
  netLobby('연결이 끊겼어요');
}
function inMatch(){
  return state==='count'||state==='play'||state==='roundEnd'||state==='matchEnd';
}
function netSelectTick(dt){
  var I=localPack();
  var s=pick[NET.role];
  if(!s.lock){
    var NS=CHARS.length+1;
    if(I.leftP){ s.cur=(s.cur+NS-1)%NS; sfx('tick',.4); }
    if(I.rightP){ s.cur=(s.cur+1)%NS; sfx('tick',.4); }
    if(I.upP||I.downP){ s.cur=s.cur<17?Math.min(s.cur+17,NS-1):s.cur-17; sfx('tick',.4); }
    if(I.sp2P){ s.skin=(s.skin+1)%SKINS.length; sfx('tick',.4); }
    if(I.ultP){ s.skin=(s.skin+SKINS.length-1)%SKINS.length; sfx('tick',.4); }
    if(I.spP){ netLobby(null); return; }
    if(I.atkP&&s.cur===CHARS.length){
      var c=Math.floor(realRandom()*CHARS.length);
      s.cur=c; s.lock=true; sfx('ready',.7); toast('랜덤: '+CHARS[c].name);
    }else if(I.atkP){ s.lock=true; sfx('ready',.7); }
  }else if(I.spP){ s.lock=false; sfx('close',.5); }
  if(clickReq){
    var k=selAt(clickX,clickY);
    if(k>=0&&!s.lock){
      if(s.cur===k){
        if(k===CHARS.length){ var rc=Math.floor(realRandom()*CHARS.length); s.cur=rc; toast('랜덤: '+CHARS[rc].name); }
        s.lock=true; sfx('ready',.7);
      }else{ s.cur=k; sfx('tick',.4); }
    }
  }
  netPushPick();
  if(pick[0].lock&&pick[1].lock){
    selReadyT+=dt;
    if(selReadyT>.7 && NET.role===0 && !NET.going && !NET.live){
      var seed=(realRandom()*0x7fffffff)|1;
      netSend({t:'go', seed:seed, p:[
        {cur:pick[0].cur|0, skin:pick[0].skin|0},
        {cur:pick[1].cur|0, skin:pick[1].skin|0}
      ]});
      beginOnlineMatch(seed);
    }
  }else{
    selReadyT=0;
    NET.going=false;
  }
  clearLatch();
}
function hitBtn(i){
  return clickX>=BTN_X && clickX<=BTN_X+BTN_W && clickY>=BTN_Y[i] && clickY<BTN_Y[i]+BTN_H;
}
function netMenuTick(dt){
  var a=readInputOrig(0), b=readInputOrig(1);
  var hit=a.atkP||b.atkP, back=a.spP||b.spP;
  var left=a.leftP||a.upP||b.leftP||b.upP;
  var right=a.rightP||a.downP||b.rightP||b.downP;
  if(NET.phase==='pick'){
    if(left){ NET.sel=0; sfx('tick',.35); }
    if(right){ NET.sel=1; sfx('tick',.35); }
    if(clickReq){
      if(hitBtn(0)){ NET.sel=0; hit=true; }
      else if(hitBtn(1)){ NET.sel=1; hit=true; }
    }
    if(hit){
      if(NET.sel===0) netHost(0);
      else { NET.phase='join'; NET.join=''; NET.status=''; }
    }
  }else if(NET.phase==='wait'){
    if(back || (clickReq && clickY>520)) netLobby(null);
  }else if(NET.phase==='join'){
    if(back && !NET.join.length) NET.phase='pick';
    if(hit && NET.join.length>=4) netJoin(NET.join);
  }
  world(dt,[NOINPUT,NOINPUT]);
  clearLatch();
}
function netPump(dt){
  if(!inMatch()) return;
  paused=false;
  NET.acc=(NET.acc||0)+Math.min(dt||0,0.1);
  if(NET.acc>STEP*5) NET.acc=STEP*5;
  var steps=0;
  while(NET.acc>=STEP && steps<5 && NET.live && inMatch()){
    while(NET.sent<=NET.frame+NET.delay-1){
      var f=NET.sent;
      NET.buf[NET.role][f]=packInp(localPack());
      netSend({t:'in', f:f, n:NET.buf[NET.role][f]});
      NET.sent++;
      clearLatch();
    }
    if(NET.buf[0][NET.frame]==null || NET.buf[1][NET.frame]==null){
      NET.waitT+=STEP;
      NET.goodT=0;
      if(NET.frame>45 && NET.waitT>=STEP*4 && NET.delay<6){ NET.delay++; NET.waitT=0; }
      break;
    }
    NET.waitT=0;
    NET.goodT=(NET.goodT||0)+STEP;
    if(NET.goodT>1.5 && NET.delay>2){ NET.delay--; NET.goodT=0; }
    NET._inp=[unpackInp(NET.buf[0][NET.frame]), unpackInp(NET.buf[1][NET.frame])];
    delete NET.buf[0][NET.frame];
    delete NET.buf[1][NET.frame];
    simCall(function(){ tick(STEP); });
    NET.frame++;
    NET.acc-=STEP;
    steps++;
  }
}

var readInputOrig=readInput;
readInput=function(i){
  if(NET.live && NET._inp) return NET._inp[i]||NOINPUT;
  return readInputOrig(i);
};
var _tick=tick;
tick=function(dt){
  if(state==='online'){ netMenuTick(dt); return; }
  if(NET.on && state==='select' && !NET.live){ netSelectTick(dt); return; }
  _tick(dt);
};
var _frame=frame;
frame=function(now){
  if(NET.live && inMatch()){
    var raw=(now-last)/1000; last=now;
    pollPads();
    netPump(Math.min(0.1, raw));
    render();
    drawTouch();
    if(NET.waitT>1){
      ctx.setTransform(RS,0,0,RS,0,0);
      text('상대 입력을 기다리는 중', W/2, 70, 28, INK);
    }
    requestAnimationFrame(frame);
    return;
  }
  _frame(now);
};
var _render=render;
render=function(){
  _render();
  if(state==='online') drawOnline();
  else if(NET.on && state==='select'){
    ctx.setTransform(RS,0,0,RS,0,0);
    text(NET.role===0?'온라인 · 방장':'온라인 · 손님', 20, 52, 22, GREY, 'left', false, 700);
  }
};
var _toTitle=toTitle;
toTitle=function(){
  if(window.__SD_ONLINE){ netLobby(null); return; }
  _toTitle();
};
var _toSelect=toSelect;
toSelect=function(){
  NET.live=false;
  NET.going=false;
  NET.frame=0;
  NET.sent=0;
  NET.buf=[{},{}];
  NET._inp=null;
  NET.psig='';
  _toSelect();
  cpu.on=false;
};

addEventListener('keydown', function(e){
  if(!window.__SD_ONLINE) return;
  if(NET.live && (e.code==='KeyP'||e.code==='Escape')){
    e.preventDefault();
    e.stopImmediatePropagation();
    if(!e.repeat && e.code==='Escape') netLobby(null);
    return;
  }
  if(NET.on && state==='select' && e.code==='Escape'){
    e.preventDefault();
    e.stopImmediatePropagation();
    if(!e.repeat) netLobby(null);
    return;
  }
  if(state!=='online' || NET.phase!=='join') return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if(e.repeat) return;
  if(e.code==='Escape'){ NET.phase='pick'; NET.status=''; return; }
  if(e.code==='Backspace'){
    if(!NET.join.length) NET.phase='pick';
    else NET.join=NET.join.slice(0,-1);
    return;
  }
  var atk=(MAP[0].atk||[]).concat(MAP[1].atk||[]);
  if(e.code==='Enter'||e.code==='NumpadEnter'||atk.indexOf(e.code)>=0){
    if(NET.join.length>=4) netJoin(NET.join);
    return;
  }
  var ch='';
  if(e.code.slice(0,3)==='Key' && e.code.length===4) ch=e.code.slice(3);
  else if(e.code.slice(0,5)==='Digit') ch=e.code.slice(5);
  else if(e.code.slice(0,6)==='Numpad' && e.code.length===7) ch=e.code.slice(6);
  if(ALPHA.indexOf(ch)<0) return;
  if(NET.join.length<4){ NET.join+=ch; sfx('tick',.3); }
}, true);

function drawBtn(label, y, on){
  sketchRect(BTN_X, y, BTN_W, BTN_H, on?'#ffe56b':'#fffdf8', 4, on?2:5);
  text(label, BTN_X+BTN_W/2, y+62, 40, INK);
}
function drawCode(code){
  var i, x0=W/2-270;
  for(i=0;i<4;i++){
    sketchRect(x0+i*140, 280, 120, 120, '#fffdf8', 4, i+3);
    text(code.charAt(i)||'', x0+i*140+60, 358, 68, INK);
  }
}
function drawOnline(){
  ctx.setTransform(RS,0,0,RS,0,0);
  ctx.fillStyle=PAPER;
  ctx.fillRect(0,0,W,H);
  ctx.save();
  ctx.strokeStyle='rgba(170,196,224,.45)';
  ctx.lineWidth=1;
  var y;
  for(y=36;y<H;y+=28){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
  ctx.strokeStyle='rgba(226,138,138,.55)';
  ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(78,0); ctx.lineTo(78,H); ctx.stroke();
  ctx.restore();
  boilText('온라인 대전', W/2, 128, 78, INK);
  text('각자 한 명씩, 같은 코드로 들어와요', W/2, 188, 28, GREY, 'center', false, 400);
  if(NET.phase==='pick'){
    drawBtn('방 만들기', BTN_Y[0], NET.sel===0);
    drawBtn('코드로 들어가기', BTN_Y[1], NET.sel===1);
    text('방향 키로 고르고, 공격 키로 결정', W/2, 560, 26, GREY, 'center', false, 400);
  }else if(NET.phase==='wait'){
    drawCode(NET.code||'');
    text(NET.role===0?'이 코드를 상대에게 알려 주세요':'들어가는 중', W/2, 450, 30, INK, 'center', false, 400);
    text('특수기 키로 취소', W/2, 560, 26, GREY, 'center', false, 400);
  }else if(NET.phase==='join'){
    drawCode(NET.join||'');
    text('코드 4글자를 누르고 공격 키', W/2, 450, 30, INK, 'center', false, 400);
    text('지우기는 백스페이스, 취소는 Esc', W/2, 560, 26, GREY, 'center', false, 400);
  }
  if(NET.status) text(NET.status, W/2, 640, 28, '#c4523a');
}
