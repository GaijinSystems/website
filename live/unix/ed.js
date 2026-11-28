/* origin: phosphor:engine/commands/ed.js @ v1.0.0 */
/* PHOSPHOR-9 terminal: ed, the standard editor. It says "?" when you are wrong, as it should.
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE.
   Written from its manual page: addresses, a i c d p n l = s g v m t j k u w r e f q Q h H. */
(function(P){
'use strict';
function v7ed(){return P.profile.v7||P.profile.bsd43} /* V7's ed.c; 4.3BSD's bin/ed.c is the same program */

function old(){return P.profile.year<1990} /* n, h and H came later */
/* V7's encryption (ed's x and -x): the key goes through makekey, which is crypt(3) of its first eight characters with its first two as the
   salt (libc gen/crypt.c, the DES of the time), and that seeds crinit()'s rotors; crblock() turns each byte by its place in the file, the
   same both ways. A file written so keeps its bytes as they are (raw), for the next ed that has the key */
var DES=(function(){
  var IP=[58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6,64,56,48,40,32,24,16,8,57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7],
    FP=[40,8,48,16,56,24,64,32,39,7,47,15,55,23,63,31,38,6,46,14,54,22,62,30,37,5,45,13,53,21,61,29,36,4,44,12,52,20,60,28,35,3,43,11,51,19,59,27,34,2,42,10,50,18,58,26,33,1,41,9,49,17,57,25],
    PC1C=[57,49,41,33,25,17,9,1,58,50,42,34,26,18,10,2,59,51,43,35,27,19,11,3,60,52,44,36],PC1D=[63,55,47,39,31,23,15,7,62,54,46,38,30,22,14,6,61,53,45,37,29,21,13,5,28,20,12,4],
    SH=[1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1],PC2C=[14,17,11,24,1,5,3,28,15,6,21,10,23,19,12,4,26,8,16,7,27,20,13,2],PC2D=[41,52,31,37,47,55,30,40,51,45,33,48,44,49,39,56,34,53,46,42,50,36,29,32],
    e=[32,1,2,3,4,5,4,5,6,7,8,9,8,9,10,11,12,13,12,13,14,15,16,17,16,17,18,19,20,21,20,21,22,23,24,25,24,25,26,27,28,29,28,29,30,31,32,1],
    SB=[14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13,15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9,10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12,7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14,2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3,12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13,4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12,13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11],
    Pm=[16,7,20,21,29,12,28,17,1,15,23,26,5,18,31,10,2,8,24,14,32,27,3,9,19,13,30,6,22,11,4,25];
  return function crypt(pw,salt){ /* crypt.c: crypt(pw, salt), the thirteen characters */
    var block=[],i,j,c,C=[],D=[],KS=[],E=e.slice(),io='';
    for(i=0;i<66;i++)block[i]=0;
    for(i=0,j=0;j<pw.length&&i<64;j++){c=pw.charCodeAt(j)&127;for(var k=0;k<7;k++,i++)block[i]=(c>>(6-k))&1;i++}
    for(i=0;i<28;i++){C[i]=block[PC1C[i]-1];D[i]=block[PC1D[i]-1]}
    for(i=0;i<16;i++){
      for(k=0;k<SH[i];k++){C.push(C.shift());D.push(D.shift())}
      KS[i]=[];for(j=0;j<24;j++){KS[i][j]=C[PC2C[j]-1];KS[i][j+24]=D[PC2D[j]-28-1]}
    }
    for(i=0;i<66;i++)block[i]=0;
    for(i=0;i<2;i++){
      c=i<salt.length?salt.charCodeAt(i):0;io+=String.fromCharCode(c);
      if(c>90)c-=6;if(c>57)c-=7;c-=46;
      for(j=0;j<6;j++)if((c>>j)&1){var t=E[6*i+j];E[6*i+j]=E[6*i+j+24];E[6*i+j+24]=t}
    }
    for(var n=0;n<25;n++){ /* encrypt(block, 0) */
      var LR=[];for(j=0;j<64;j++)LR[j]=block[IP[j]-1];
      var L=LR.slice(0,32),R=LR.slice(32);
      for(var ii=0;ii<16;ii++){
        var tl=R.slice(),pre=[],f=[];
        for(j=0;j<48;j++)pre[j]=R[E[j]-1]^KS[ii][j];
        for(j=0;j<8;j++){var x=6*j,v=SB[j*64+((pre[x]<<5)+(pre[x+1]<<3)+(pre[x+2]<<2)+(pre[x+3]<<1)+pre[x+4]+(pre[x+5]<<4))];for(k=0;k<4;k++)f[4*j+k]=(v>>(3-k))&1}
        for(j=0;j<32;j++)R[j]=L[j]^f[Pm[j]-1];
        L=tl;
      }
      var LR2=R.concat(L);for(j=0;j<64;j++)block[j]=LR2[FP[j]-1];
    }
    for(i=0;i<11;i++){c=0;for(j=0;j<6;j++){c<<=1;c|=block[6*i+j]}c+=46;if(c>57)c+=7;if(c>90)c+=6;io+=String.fromCharCode(c)}
    if(io.charCodeAt(1)===0)io=io.charAt(0)+io.charAt(0)+io.slice(2);
    return io;
  };
})();
P.makekey=function(k){var b=(k+"\u0000".repeat(8)).slice(0,8);return DES(b.replace(/\u0000+$/,""),b.charAt(0)+b.charAt(1))}; /* makekey(8): the key's first eight characters through crypt(3), salted with its first two (crypt(1)) */
function crinit(key){ /* ed.c crinit(): the rotors from makekey's thirteen characters, or null for an empty key */
  if(!key)return null;
  var b=(key+'\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000').slice(0,8);b=DES(b.replace(/\u0000+$/,''),b.charAt(0)+b.charAt(1));
  var t1=[],t2=[],t3=[],seed=123,i,k,ic,tmp,rnd;
  for(i=0;i<13;i++)seed=(Math.imul(seed,b.charCodeAt(i))+i)|0;
  for(i=0;i<256;i++){t1[i]=i;t3[i]=0}
  for(i=0;i<256;i++){
    seed=(Math.imul(5,seed)+b.charCodeAt(i%13))|0;
    rnd=(seed%65521)&0xFFFF;
    k=255-i;ic=(rnd&255)%(k+1);rnd>>=8;
    tmp=t1[k];t1[k]=t1[ic];t1[ic]=tmp;
    if(t3[k]!==0)continue;
    ic=(rnd&255)%k;
    while(t3[ic]!==0)ic=(ic+1)%k;
    t3[k]=ic;t3[ic]=k;
  }
  for(i=0;i<256;i++)t2[t1[i]&255]=i;
  return [t1,t2,t3];
}
function crblock(perm,s,at){ /* each byte of s, from the file's place at on */
  var t1=perm[0],t2=perm[1],t3=perm[2],o='';
  for(var i=0;i<s.length;i++){
    var p=at+i,n1=p&255,n2=(p>>8)&255,c=s.charCodeAt(i)&255;
    o+=String.fromCharCode((t2[(t3[(t1[(c+n1)&255]+n2)&255]-n2)&255]-n1)&255);
  }
  return o;
}
function Ed(name,xflag){
  var perm=null,buf=[],dot=0,file=name||'',dirty=false,warned=false,undo=null,lastRe=null,lastErr='',verbose=false,marks={},lastRep=null,done=false;
  function bytes(T){return T.reduce(function(n,t){return n+t.length+1},0)} /* the size ed reports: the text and its newlines */
  function wrap(L){return L.map(function(t){return {t:t}})}
  function fail(why,said){var e=new Error(why);e.ed=true;e.said=said;throw e} /* said: what V7's error(s) prints after its ? (a file's name) */
  function snapshot(){return {buf:buf.slice(),texts:buf.map(function(x){return x.t}),dot:dot}}
  function save(){undo=snapshot()}
  function compile(src,flags){
    if(src===''){if(!lastRe)fail('no previous pattern');return P.safeRe(lastRe.source,flags||'')}
    try{lastRe=P.safeRe(P.bre(src),flags||'')}catch(e){fail('bad pattern')}
    return lastRe;
  }
  function delim(s,i,d){ /* the text up to an unescaped d, and where it ended */
    var o='';
    for(;i<s.length;i++){
      var c=s.charAt(i);
      if(c==='\\'&&i+1<s.length){
        if(s.charAt(i+1)===d)o+=d;else o+=c+s.charAt(i+1);
        i++;continue;
      }
      if(c===d)return {text:o,end:i+1,closed:true};
      o+=c;
    }
    return {text:o,end:i,closed:false};
  }
  function search(re,from,step){
    var n=buf.length;
    for(var k=1;k<=n;k++){
      var at=((from-1+step*k)%n+n)%n;
      if(re.test(buf[at].t))return at+1;
    }
    fail('no match');
  }
  function address(s,st){ /* one address at s[st.i], or null */
    var seen=false,v=0,c,m;
    for(;;){
      c=s.charAt(st.i);
      if(c==='.'){v=dot;seen=true;st.i++}
      else if(c==='$'){v=buf.length;seen=true;st.i++}
      else if(/[0-9]/.test(c)&&!seen){m=s.slice(st.i).match(/^\d+/);v=+m[0];seen=true;st.i+=m[0].length}
      else if(c==='/'||c==='?'){
        var d=delim(s,st.i+1,c);
        if(!buf.length)fail('no match');
        v=search(compile(d.text),seen?v:dot,c==='/'?1:-1);seen=true;st.i=d.end;
      }
      else if(c==="'"){
        var k=s.charAt(st.i+1);
        if(!marks[k]||buf.indexOf(marks[k])<0)fail('no such mark');
        v=buf.indexOf(marks[k])+1;seen=true;st.i+=2;
      }
      else if(c==='+'||c==='-'){
        var base=seen?v:dot,sign=c==='+'?1:-1;st.i++;
        m=s.slice(st.i).match(/^\d+/);
        var cnt=m?+m[0]:1;if(m)st.i+=m[0].length;
        v=base+sign*cnt;seen=true;
      }
      else if(c===' '){st.i++}
      else break;
    }
    return seen?v:null;
  }
  function parseRange(s,st){
    var a=address(s,st),b=a,given=a===null?0:1;
    while(s.charAt(st.i)===','||s.charAt(st.i)===';'){
      var sep=s.charAt(st.i++);
      if(a===null&&given===0){if(v7ed())fail('unknown command');a=sep===','?1:dot;b=buf.length;given=2} /* V7's has no , or ; standing for the whole buffer */
      else a=b;
      if(sep===';')dot=a;
      var n=address(s,st);
      if(n!==null){b=n;given=2}
      else if(given===1){b=a;given=2}
    }
    return {a:a,b:b,given:given};
  }
  function need(r,da,db){ /* fill in defaults, then check the range is real */
    if(!r.given){r.a=da;r.b=db}
    if(r.a<1||r.b>buf.length||r.a>r.b)fail('bad address');
  }
  function show(a,b,num,list){
    var out=[];
    for(var i=a;i<=b;i++){
      var t=buf[i-1].t;
      if(list)t=t.replace(/\\/g,'\\\\').replace(/\t/g,'\\t')+'$';
      out.push((num?i+'\t':'')+t);
    }
    P.say(out);
    dot=b;
  }
  function readIn(then){ /* lines up to a lone dot */
    var got=[];
    (function more(){
      P.ask('',function(line){
        if(line===P.INT){then(got);P.typeLine('?');return}
        if(line===null||line==='.'){then(got);return}
        got.push(line);
        more();
      },true);
    })();
  }
  function insert(at,L){
    var items=wrap(L);
    Array.prototype.splice.apply(buf,[at,0].concat(items));
    if(L.length){dot=at+L.length;dirty=true}
    else dot=Math.min(at,buf.length);
  }
  function loadFile(f){
    var n=P.unread(P.named(f));
    if(!n||n.type==='d'||n.prot)fail('cannot open input file',v7ed()?f:undefined);
    if(perm){var pt=crblock(perm,P.bytes(n),0).split('\n');if(pt[pt.length-1]==='')pt.pop();return pt} /* read with the key: its bytes turned back */
    return P.text(n);
  }
  function substitute(r,rest,inGlobal){
    var c=rest.charAt(0),src,rep,fl='';
    if(!c||/[\s]/.test(c)){
      if(!lastRep)fail('no previous substitution');
      src=lastRep.src;rep=lastRep.rep;fl=rest.trim();
    } else {
      var d1=delim(rest,1,c);
      if(!d1.closed&&!d1.text)fail('bad substitution');
      var d2=delim(rest,d1.end,c);
      src=d1.text;rep=d2.text;fl=rest.slice(d2.end);
      lastRep={src:src,rep:rep};
    }
    var g=/g/.test(fl),re=compile(src,g?'g':''),hit=0;
    if(!inGlobal)save();
    for(var k=r.a;k<=r.b;k++){
      var line=buf[k-1],changed=false,nt=line.t.replace(re,function(all){
        changed=true;
        var args=arguments;
        return rep.replace(/\\(.)|&/g,function(m,e){
          if(m==='&')return all;
          if(/[1-9]/.test(e))return +e>args.length-3||args[+e]===undefined?'':args[+e];
          return e==='n'?'\n':e;
        });
      });
      if(changed){line.t=nt;hit=k;dirty=true}
    }
    if(!hit){if(!inGlobal)fail('no match');return}
    dot=hit;
    if(/p/.test(fl))show(dot,dot,false,false);
    if(/n/.test(fl))show(dot,dot,true,false);
    if(/l/.test(fl))show(dot,dot,false,true);
  }
  function exec(s,inGlobal){
    var st={i:0},r=parseRange(s,st);
    var c=s.charAt(st.i),rest=s.slice(st.i+1),arg=rest.trim(),L,n,dst;
    if(r.given&&(r.a<0||r.b<0||r.b>buf.length))fail('bad address');
    switch(c){
      case '':
        if(!r.given){r.a=r.b=dot+1}
        if(r.b<1||r.b>buf.length)fail('bad address');
        show(r.b,r.b,false,false);
        return;
      case 'a':
        if(!r.given)r.b=dot;
        save();readIn(function(g){insert(r.b,g)});
        return;
      case 'i':
        if(!r.given)r.b=dot;
        save();readIn(function(g){insert(Math.max(0,r.b-1),g)});
        return;
      case 'c':
        need(r,dot,dot);save();
        readIn(function(g){buf.splice(r.a-1,r.b-r.a+1);dirty=true;insert(r.a-1,g)});
        return;
      case 'd':
        need(r,dot,dot);
        if(!inGlobal)save();
        buf.splice(r.a-1,r.b-r.a+1);dirty=true;
        dot=Math.min(r.a,buf.length);
        return;
      case 'p':case 'P':need(r,dot,dot);show(r.a,r.b,false,false);return;
      case 'n':if(old())fail('unknown command');need(r,dot,dot);show(r.a,r.b,true,false);return;
      case 'l':need(r,dot,dot);show(r.a,r.b,false,true);return;
      case '=':P.typeLine(String(r.given?r.b:buf.length));return;
      case 's':
        need(r,dot,dot);substitute(r,rest,inGlobal);return;
      case 'g':case 'v':
        if(inGlobal)fail('cannot nest global');
        need(r,1,buf.length);
        var dg=delim(rest,1,rest.charAt(0));
        var reg=compile(dg.text),todo=[];
        for(n=r.a;n<=r.b;n++)if(reg.test(buf[n-1].t)===(c==='g'))todo.push(buf[n-1]);
        var cmd=rest.slice(dg.end)||'p';
        save();
        todo.forEach(function(item){
          var at=buf.indexOf(item);
          if(at<0)return;
          dot=at+1;
          exec(cmd,true);
        });
        return;
      case 'm':case 't':
        need(r,dot,dot);
        var dstState={i:st.i+1};
        dst=address(s,dstState);
        if(dst===null)dst=dot;
        if(dst<0||dst>buf.length)fail('bad address');
        save();
        var block=buf.slice(r.a-1,r.b);
        if(c==='m'){
          if(dst>=r.a&&dst<r.b)fail('bad destination');
          buf.splice(r.a-1,r.b-r.a+1);
          if(dst>=r.b)dst-=block.length;
          Array.prototype.splice.apply(buf,[dst,0].concat(block));
        } else {
          block=wrap(block.map(function(x){return x.t}));
          Array.prototype.splice.apply(buf,[dst,0].concat(block));
        }
        dot=dst+block.length;dirty=true;
        return;
      case 'j':
        need(r,dot,dot+1);
        save();
        buf[r.a-1].t=buf.slice(r.a-1,r.b).map(function(x){return x.t}).join('');
        buf.splice(r.a,r.b-r.a);
        dot=r.a;dirty=true;
        return;
      case 'k':
        need(r,dot,dot);
        marks[rest.charAt(0)]=buf[r.b-1];
        return;
      case 'u':
        if(!undo)fail('nothing to undo');
        var was=snapshot();
        buf=undo.buf;undo.texts.forEach(function(t,i){buf[i].t=t});
        dot=undo.dot;undo=was;
        return;
      case 'w':case 'W':
        var to=arg||file;
        if(!to)fail('no current filename');
        if(r.given)need(r,1,buf.length); /* 0,$w or 3,1w: no such lines */
        L=(r.given?buf.slice(r.a-1,r.b):buf).map(function(x){return x.t});
        if(perm){ /* with the key: the bytes turned, the file holding them (V7's putfile and crblock) */
          var old=c==='W'?P.named(to):null,start=old&&typeof old.raw==='string'?old.raw:'',cr=start+crblock(perm,L.map(function(x){return x+'\n'}).join(''),start.length),CL=cr.split('\n');
          if(CL[CL.length-1]==='')CL.pop();else CL.open=true;
          if(!P.writeFile(to,CL,false))fail('cannot open output file');
          var wn=P.named(to);if(wn){wn.raw=cr;wn.size=cr.length}
        }
        else if(!P.writeFile(to,L,c==='W'))fail('cannot open output file');
        if(!file)file=to;
        if(!r.given)dirty=false;
        P.typeLine(String(bytes(L)));
        return;
      case 'r':
        var from=arg||file;
        if(!from)fail('no current filename');
        L=loadFile(from);
        save();
        insert(r.given?r.b:buf.length,L);
        P.typeLine(String(bytes(L)));
        return;
      case 'e':case 'E':
        if(c==='e'&&dirty&&!warned){warned=true;fail('warning: file modified')}
        var en=arg||file;
        if(!en)fail('no current filename');
        if(v7ed()){buf=[];dot=0;file=en;dirty=false;marks={};undo=null} /* V7: filename(), then init() empties the buffer before the file is opened */
        L=loadFile(en);
        buf=wrap(L);dot=buf.length;file=en;dirty=false;marks={};undo=null;
        P.typeLine(String(bytes(L)));
        return;
      case 'f':
        if(arg)file=arg;
        if(!file)fail('no current filename');
        P.typeLine(file);
        return;
      case 'q':
        if(dirty&&!warned){warned=true;fail('warning: file modified')}
        done=true;return;
      case 'Q':done=true;return;
      case 'h':if(old())fail('unknown command');if(lastErr)P.typeLine(lastErr);return;
      case 'H':if(old())fail('unknown command');verbose=!verbose;if(verbose&&lastErr)P.typeLine(lastErr);return;
      case 'x':if(!v7ed())fail('unknown command'); /* V7's: encryption, its key read with the echo off */
        if(r.given||arg)fail('unknown command');
        P.typeLine('Entering encrypting mode!');askKey();
        return;
      default:fail('unknown command');
    }
  }
  function step(line){
    var keep=warned;
    try{exec(line,false)}
    catch(e){
      if(!e.ed)throw e;
      lastErr=e.message;
      P.typeLine('?'+(e.said||''));
      if(verbose)P.typeLine(lastErr);
      return;
    }
    if(keep&&line.trim()!=='q'&&line.trim()!=='e')warned=false;
  }
  function loop(){
    P.ask('',function(line){
      if(line===P.INT){P.typeLine('?');lastErr='interrupt';loop();return}
      if(line===null){
        if(dirty&&!warned){warned=true;P.typeLine('?');lastErr='warning: file modified';loop();return}
        return;
      }
      step(line);
      if(!done)P.queue(function(){if(!done)loop()});
    },true);
  }
  function askKey(then){P.typeLine('Key:');P.ask('',function(k){if(k!==P.INT)perm=crinit(k||'');if(then)then()},true,true)} /* read with the echo off; an interrupt keeps the key there was */
  if(xflag){askKey(start);return}
  start();
  function start(){
    if(file){
      var n0=P.unread(P.named(file));
      if(n0&&n0.type!=='d'&&!n0.prot){var T=loadFile(file);buf=wrap(T);dot=buf.length;P.typeLine(String(bytes(T)))}
      else{P.typeLine('?'+file);if(n0)lastErr='cannot open input file'}
    }
    loop();
  }
}

P.command({names:['ed'],path:'/bin',
  man:{what:'text editor',syn:'ed [ file ]',desc:[
    'edits a file. a line is addressed by its number, . for the current line, $ for the last, /pattern/ for the next match, or +n and -n from any of those, and two addresses separated by a comma make a range.',
    '',
    'a i c   add, insert or change text, up to a line holding only a dot.',
    'd p l   delete, print, print showing the invisible.',
    's/old/new/g   substitute; & is the match, and \\( \\) make \\1.',
    'g/pattern/command   do a command on every matching line; v on every other.',
    'm t j k   move, copy, join, mark.   u   undo.   =   line number.',
    'w r e f   write, read, edit, filename.   q   quit.   Q   quit regardless.',
    'W   write, adding to the end of the file.   E   edit regardless.   P   the same as p.',
    's/old/new/p   also prints the changed line; n and l after it print it numbered or showing the invisible.',
    'on later systems only: n prints with numbers, h explains the last ? and H always explains.'],bugs:[
    'there is no prompt. there is no help. when you are wrong it says ?, and it is your job to know why.']},
  run:function(a){
    if(!v7ed()){Ed(a[0]);return}
    var x=false; /* V7's options first: - (no counts), -q, -x (the key, asked for at once) */
    while(a.length&&a[0].charAt(0)==='-'){if(a[0].charAt(1)==='x')x=true;a=a.slice(1)}
    Ed(a[0],x);
  }});

})(window.Phosphor);
