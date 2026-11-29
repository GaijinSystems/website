/* PHOSPHOR-9 terminal: the engine.
   Copyright (C) 2026 Gaijin Systems.

   This program is free software: you can redistribute it and/or modify it under the terms
   of the GNU Affero General Public License as published by the Free Software Foundation,
   either version 3 of the License, or (at your option) any later version. It is distributed
   WITHOUT ANY WARRANTY; see the LICENSE file for details.

   You should not need to edit this file. Your words go in site/, your own machine in live/, and the
   example machines, each with its own commands, in examples/. index.html loads them in this order:

     engine/phosphor.js        this file: defines window.Phosphor
     examples/machines.js      Phosphor.machines({...}): the machines that can be plugged in
     site/*.js                 Phosphor.content(`...`) text (wins over the machine)
     Phosphor.start()          looks for live/live.js (the site's own machine), loads the chosen
                               machine's files, then boots the terminal
*/
(function(){
'use strict';

var HAS=Object.prototype.hasOwnProperty,PFX='phosphor-9/'; /* PFX: what every key the terminal keeps in this browser starts with */
var ASKED=(new URLSearchParams(location.search).get('machine')||'').toLowerCase(); /* the machine ?machine= names, if any */
function has(o,k){return HAS.call(o,k)}
var LOGIN_NAME=/^[a-z][a-z0-9_]{0,7}$/i;
function lineOf(l){return Array.isArray(l)?l:[l,'']} /* a line is a string or [text,class,options] */
/* the patterns of ed and vi are basic regular expressions: \( \) group, and ( ) + ? | { are ordinary */
function bre(s){
  var o='',i=0,cls=false;
  for(;i<s.length;i++){
    var c=s.charAt(i);
    if(cls){o+=c==='\\'?'\\\\':c;if(c===']')cls=false;continue}
    if(c==='['){
      cls=true;o+=c;
      if(s.charAt(i+1)==='^'){o+='^';i++}
      if(s.charAt(i+1)===']'){o+='\\]';i++}
      continue;
    }
    if(c==='\\'&&i+1<s.length){
      var n=s.charAt(++i);
      o+=/[(){}]/.test(n)?n:'\\'+n;
      continue;
    }
    o+=/[()+?|{}]/.test(c)?'\\'+c:c;
  }
  return o;
}

/* A pattern that cannot freeze the page. grep's, ed's and vi's patterns become RegExps, whose backtracking takes 2^n steps on
   \(a*\)*b against a line of n a's; GNU grep's DFA and glibc's regexec take time in proportion to the line. SafeRe is the
   RegExp with its exec (and so test, replace and match) run by a backtracking matcher that never tries the same instruction at
   the same place twice (RE2's BitState): the same matches, the same leftmost alternative first and the same groups, in steps
   bounded by the pattern's size times the line's. A backreference makes the groups it names part of that place, checked first
   against the pattern with any text in its stead, and then given a budget: past it, exec says no and sets overflow, as
   regexec's REG_ESPACE does. One character repeated (a*, .{0,30000}, \(a\)\{9\}) is a single counted step, whatever its count.
   All the matching one command or key sets off has an allowance of steps as well. A pattern with no repetition or alternation, or with what it does not know (a lookaround of more
   than one character, an octal escape), is the RegExp's own */
var SAFE_BUDGET=5e5,SAFE_STEPS=1e7,SAFE_SET=3e5,SAFE_BURST=3e7,SAFE_GONE=64,SAFE_RUN=0,SAFE_TIME=2000,SAFE_MS=0,SAFE_SPENT=0,SAFE_BAIL={},SAFE_BIG={}; /* steps allowed: BUDGET with a backreference; STEPS without; SET past the table's 1.28e8 places; BURST in all for one command or key (SPENT: so far). TIME: milliseconds of matching in all for one command or key (MS: so far), whatever the steps cost. BIG: a program too large to build */
function reCanon(c){var u=String.fromCharCode(c).toUpperCase();if(u.length!==1)return c;var cu=u.charCodeAt(0);return c>=128&&cu<128?c:cu} /* the spec's Canonicalize, without the u flag */
function reLower(c){var l=String.fromCharCode(c).toLowerCase();return l.length===1?l.charCodeAt(0):c}
function reWord(c){return c>=48&&c<=57||c>=65&&c<=90||c===95||c>=97&&c<=122}
function reSpace(c){return c===9||c===10||c===11||c===12||c===13||c===32||c===0xa0||c===0x1680||c>=0x2000&&c<=0x200a||c===0x2028||c===0x2029||c===0x202f||c===0x205f||c===0x3000||c===0xfeff}
function reParse(src){ /* a RegExp's source (already valid) as a tree, or SAFE_BAIL thrown */
  var i=0,n=src.length,ng=0,gi=0,hard=false,wide=false,refs=[];
  for(var k=0,cl=false;k<n;k++){var ch=src.charAt(k);if(ch==='\\'){k++;continue}if(cl){if(ch===']')cl=false;continue}if(ch==='[')cl=true;else if(ch==='('&&src.charAt(k+1)!=='?')ng++}
  function bail(){throw SAFE_BAIL}
  function alt(){var L=[seq()];while(src.charAt(i)==='|'){i++;L.push(seq())}if(L.length>1)hard=true;return L.length>1?{t:'alt',L:L}:L[0]}
  function seq(){var L=[];while(i<n&&src.charAt(i)!=='|'&&src.charAt(i)!==')')L.push(term());return {t:'seq',L:L}}
  function term(){
    var a=atom(),c=src.charAt(i),q=null,m;
    if(c==='*')q=[0,Infinity];else if(c==='+')q=[1,Infinity];else if(c==='?')q=[0,1];
    else if(c==='{'&&(m=/^\{(\d+)(,(\d*))?\}/.exec(src.slice(i)))){q=[+m[1],m[2]?(m[3]===''?Infinity:+m[3]):+m[1]];i+=m[0].length-1}
    if(!q)return a;
    i++;
    if(a.t==='look')bail();
    var greedy=true;if(src.charAt(i)==='?'){greedy=false;i++}
    hard=true;return {t:'rep',e:a,min:q[0],max:q[1],greedy:greedy};
  }
  function atom(){
    var c=src.charAt(i++);
    if(c==='^')return {t:'bol'};
    if(c==='$')return {t:'eol'};
    if(c==='.')return {t:'any'};
    if(c==='[')return cls();
    if(c==='\\')return esc(false);
    if(c==='('){
      var e,look=null;
      if(src.charAt(i)==='?'){
        if(src.charAt(i+1)===':'){i+=2;e=alt();i++;return {t:'group',n:0,e:e}}
        look=/^\?(=|!|<=|<!)/.exec(src.slice(i));if(!look)bail();i+=look[0].length;
        e=alt();i++;
        var one=e.t==='seq'&&e.L.length===1&&/^(char|set|any)$/.test(e.L[0].t)?e.L[0]:e.t==='seq'&&!e.L.length?null:bail();
        return {t:'look',ahead:look[1].charAt(0)!=='<',neg:/!/.test(look[1]),m:one};
      }
      var g=++gi;e=alt();i++;return {t:'group',n:g,e:e};
    }
    return {t:'char',c:c.charCodeAt(0)};
  }
  function esc(inCls){
    var c=src.charAt(i++),m;
    if(/[dDwWsS]/.test(c)){var f=c.toLowerCase()==='d'?function(x){return x>=48&&x<=57}:c.toLowerCase()==='w'?reWord:reSpace;return {t:'set',f:c===c.toLowerCase()?f:function(x){return !f(x)}}}
    if(c==='b')return inCls?{t:'char',c:8}:{t:'wb',neg:false};
    if(c==='B'&&!inCls)return {t:'wb',neg:true};
    if(c==='0'&&!/\d/.test(src.charAt(i)))return {t:'char',c:0};
    if(/\d/.test(c)){
      if(inCls)bail();
      m=/^\d*/.exec(src.slice(i))[0];var r=+(c+m);if(c==='0'||r>ng)bail();i+=m.length;refs.push(r);hard=true;return {t:'ref',n:r};
    }
    var T={t:9,n:10,v:11,f:12,r:13};if(has(T,c))return {t:'char',c:T[c]};
    if(c==='x'&&(m=/^[0-9a-fA-F]{2}/.exec(src.slice(i)))){i+=2;return {t:'char',c:parseInt(m[0],16)}}
    if(c==='u'&&(m=/^[0-9a-fA-F]{4}/.exec(src.slice(i)))){i+=4;return {t:'char',c:parseInt(m[0],16)}}
    if(c==='c'){if(!/[A-Za-z]/.test(src.charAt(i)))bail();return {t:'char',c:src.charCodeAt(i++)%32}}
    return {t:'char',c:c.charCodeAt(0)};
  }
  function cls(){
    var neg=false,R=[],F=[];
    if(src.charAt(i)==='^'){neg=true;i++}
    function one(){var c=src.charAt(i++);if(c==='\\'){var e=esc(true);return e.t==='char'?{c:e.c}:{f:e.f}}return {c:c.charCodeAt(0)}}
    function add(x){if(x.f)F.push(x.f);else R.push([x.c,x.c])}
    while(i<n&&src.charAt(i)!==']'){
      var a=one();
      if(src.charAt(i)==='-'&&i+1<n&&src.charAt(i+1)!==']'){i++;var b=one();if(a.f||b.f){add(a);add({c:45});add(b)}else R.push([a.c,b.c]);if(R.length+F.length>1000)wide=true;continue}
      add(a);
      if(R.length+F.length>1000)wide=true; /* a class of thousands: each character tried against it would take its time, uncounted */
    }
    i++;
    return {t:'set',f:function(x){for(var k=0;k<R.length;k++)if(x>=R[k][0]&&x<=R[k][1])return true;for(k=0;k<F.length;k++)if(F[k](x))return true;return false},neg:neg};
  }
  var tree=alt();
  if(i<n)bail();
  if(wide&&hard)throw SAFE_BIG; /* with no repetition or alternation it is the RegExp's own, which goes straight through */
  return {tree:tree,ng:ng,hard:hard,refs:refs.filter(function(r,k){return refs.indexOf(r)===k})};
}
function reCompile(T,ic,pre){ /* the tree as a program; pre: each backreference as any text at all */
  var prog=[],act=[],nreg=0;
  var work=0;
  function emit(o){if(prog.length>=20000)throw SAFE_BIG;o.act=act.length?act.slice():null;prog.push(o);return prog.length-1} /* stopped as it grows: (a{1000}){1000} is never built */
  function pred(nd){
    var f=nd.t==='any'?function(x){return x!==10&&x!==13&&x!==0x2028&&x!==0x2029}:nd.t==='char'?(ic?function(x){return reCanon(x)===cc}:function(x){return x===nd.c}):nd.f,cc=ic?reCanon(nd.c):0;
    if(nd.t==='set'&&ic){var g=f;f=function(x){var u=reCanon(x);return g(x)||g(u)||g(reLower(x))||g(reLower(u))}}
    if(nd.neg){var h=f;return function(x){return !h(x)}}
    return f;
  }
  function groups(nd,L){if(nd.t==='group'&&nd.n)L.push(nd.n);if(nd.e)groups(nd.e,L);if(nd.L)nd.L.forEach(function(x){groups(x,L)});return L}
  function comp(nd){
    var k,j,J;
    if(++work>2e5)throw SAFE_BIG; /* (?:){99999999} emits nothing, but would still be gone through that often */
    switch(nd.t){
    case 'char':case 'set':case 'any':emit({op:0,f:pred(nd)});return;
    case 'bol':emit({op:1,f:function(s,p){return p===0}});return;
    case 'eol':emit({op:1,f:function(s,p){return p===s.length}});return;
    case 'wb':emit({op:1,f:function(s,p){var a=p>0&&reWord(s.charCodeAt(p-1)),b=p<s.length&&reWord(s.charCodeAt(p));return (a!==b)!==nd.neg}});return;
    case 'look':
      var lf=nd.m?pred(nd.m):null;
      emit({op:1,f:function(s,p){var q=nd.ahead?p:p-1,y=lf?q>=0&&q<s.length&&lf(s.charCodeAt(q)):true;return y!==nd.neg}});return;
    case 'group':
      if(!nd.n){comp(nd.e);return}
      emit({op:4,k:2*nd.n});comp(nd.e);emit({op:4,k:2*nd.n+1});return;
    case 'seq':nd.L.forEach(comp);return;
    case 'alt':
      J=[];
      for(k=0;k<nd.L.length-1;k++){var s=emit({op:2,x:0,y:0});prog[s].x=s+1;comp(nd.L[k]);J.push(emit({op:3,x:0}));prog[s].y=prog.length}
      comp(nd.L[k]);J.forEach(function(x){prog[x].x=prog.length});return;
    case 'ref':
      if(pre){var l0=emit({op:2,x:0,y:0});emit({op:0,f:function(){return true}});emit({op:3,x:l0});prog[l0].x=l0+1;prog[l0].y=prog.length;return}
      emit({op:6,n:nd.n});return;
    case 'rep':
      var grp=nd.e.t==='group'&&nd.e.e.t==='seq'&&nd.e.e.L.length===1,one=grp?nd.e.e.L[0]:nd.e,cg=grp?nd.e.n:0; /* (a){3}: the group is the last a */
      if(one.t==='char'||one.t==='set'||one.t==='any'){ /* a{30000}, .*: one character, counted: one instruction that takes the run, and one that gives it back a character at a time */
        var pf=pred(one);emit({op:10,f:pf,min:nd.min,max:nd.max,greedy:nd.greedy});emit({op:11,f:pf,min:nd.min,max:nd.max,greedy:nd.greedy,g:cg});return;
      }
      var G=groups(nd.e,[]),clr=function(){if(G.length)emit({op:5,g:G})};
      for(k=0;k<nd.min;k++){clr();comp(nd.e)}
      var opt=function(){var r=nreg++;emit({op:8,r:r});act.push(r);clr();comp(nd.e);emit({op:9,r:r});act.pop()}; /* past its minimum, an iteration that matched nothing fails (RepeatMatcher) */
      if(nd.max===Infinity){var L0=emit({op:2,x:0,y:0});opt();emit({op:3,x:L0});prog[L0].x=nd.greedy?L0+1:prog.length;prog[L0].y=nd.greedy?prog.length:L0+1;return}
      J=[];
      for(k=nd.min;k<nd.max;k++){J.push(emit({op:2,x:0,y:0}));opt()}
      J.forEach(function(x){prog[x].x=nd.greedy?x+1:prog.length;prog[x].y=nd.greedy?prog.length:x+1});return;
    }
  }
  comp(T.tree);emit({op:7});
  prog.nreg=nreg;prog.deep=prog.reduce(function(d,o){return Math.max(d,o.act?o.act.length:0)},0);
  return prog;
}
function reRun(prog,ng,refs,ic,s,from,sticky,budget){ /* the leftmost match from from on: its group bounds, null, or false past the budget */
  var n=s.length,W=n+1,m=prog.length,D=prog.deep+1,big=m*W*D>1.28e8,need=(m*W*D>>3)+1,seen,touched=null,steps=0,t0=Date.now();
  if(SAFE_MS>SAFE_TIME)return false;
  if(refs.length||big)seen=new Set();
  else if(need>1<<20){seen=new Uint8Array(need);steps=need>>8} /* the places been at, a bit each; a large table's making counts as steps */
  else{seen=prog.tab&&prog.tab.length>=need?prog.tab:(prog.tab=new Uint8Array(need));touched=[]} /* a small one is kept, and wiped where it was written: the next match along the same line starts clean at no cost */
  var lim=Math.min(refs.length?budget:big?SAFE_SET:SAFE_STEPS,SAFE_BURST-SAFE_SPENT);
  var caps=[],regs=[],stack=[],runs=prog.rs===s?prog.rr:(prog.rs=s,prog.rr=[]),gone=[],goneN=0,run=++SAFE_RUN,tick=0; /* runs: where each counted character's runs are in this line, kept for the next match along it (grep -o, s///g) */
  try{
  for(var st=from;st<=n;st++){
    for(var k=0;k<2*(ng+1);k++)caps[k]=-1;
    caps[0]=st;stack.length=0;stack.push(0,st,-1);
    if((tick+=ng+1)>4096){tick=0;if(SAFE_MS+Date.now()-t0>SAFE_TIME)return false}
    while(stack.length){
      var z=stack.pop(),pos=stack.pop(),pc=stack.pop();
      if(z>=0){caps[z]=pos;continue} /* a group's bound put back */
      if(z<-1){regs[-2-z]=pos;continue} /* where an iteration began, put back */
      var o=prog[pc];
      if(o.op===11){ /* a counted run, from S, ending at E this time; the next end to try is left behind */
        var E=pos%W,S=(pos-E)/W,A=prog[pc+1].act,U=null,to,v,at;
        if(++steps>lim)return false;
        /* gone: for each end already gone on from (with no iteration starting there, so at the one place), how far the next one not yet
           gone on from is: those between need not be come back to, and are stepped over at once, but for an iteration's start among them */
        if(!refs.length&&!(U=gone[pc])&&(o.n=o.x===run?o.n+1:(o.x=run,1))>SAFE_GONE&&(goneN+=W+2)<=4e6){U=gone[pc]=new Int32Array(W+2);steps+=W>>4} /* kept from the 64th time it comes back in one search: before that there is little to step over */
        if(o.greedy){
          var low=S+o.min;
          if(U){
            to=E;while(to>=0&&U[to])to-=U[to];
            for(v=E;v>to;){at=U[v];U[v]=v-to;v-=at}
            at=-1;if(A)for(k=0;k<A.length;k++){v=regs[A[k]];if(v>to&&v<=E&&v>=low&&v>at)at=v}
            if(at>=0)E=at;
            else{if(to<low)continue;E=to;U[E]=1}
          }
          if(E>low)stack.push(pc,(E-1)+S*W,-1);
        }else{
          var c0=runs[pc-1],top=c0&&S>=c0[0]&&S<=c0[1]?Math.min(c0[1],S+o.max):-1; /* how far the run goes, where that is still known */
          if(U&&top>=0){
            to=E;while(to<=n&&U[to])to+=U[to];
            for(v=E;v<to;){at=U[v];U[v]=to-v;v+=at}
            at=-1;if(A)for(k=0;k<A.length;k++){v=regs[A[k]];if(v>=E&&v<to&&v<=top&&(at<0||v<at))at=v}
            if(at>=0)E=at;
            else{if(to>top)continue;E=to;U[E]=1}
          }
          if(top>=0?E<top:E-S<o.max&&E<n&&o.f(s.charCodeAt(E)))stack.push(pc,(E+1)+S*W,-1);
        }
        if(o.g){stack.push(0,caps[2*o.g],2*o.g,0,caps[2*o.g+1],2*o.g+1);caps[2*o.g]=E>S?E-1:-1;caps[2*o.g+1]=E>S?E:-1}
        pos=E;pc++;
      }
      for(;;){
        o=prog[pc];var e=0; /* e: of the iterations it is inside, how many have matched nothing yet; the loops' starts nest, so that is all they add to the place */
        if(o.act)for(k=0;k<o.act.length;k++)if(regs[o.act[k]]===pos)e++;
        if(refs.length){
          var key=pc+','+pos+','+e;for(k=0;k<refs.length;k++)key+=','+caps[2*refs[k]]+','+caps[2*refs[k]+1];
          if(seen.has(key))break;seen.add(key);
        }else{var kk=(pc*W+pos)*D+e;if(big){if(seen.has(kk))break;seen.add(kk)}else{var bi=kk>>3,bm=1<<(kk&7);if(seen[bi]&bm)break;if(touched&&!seen[bi])touched.push(bi);seen[bi]|=bm}} /* each place once */
        if(++steps>lim)return false;
        if(++tick>4096){tick=0;if(SAFE_MS+Date.now()-t0>SAFE_TIME)return false}
        switch(o.op){
        case 0:if(pos<n&&o.f(s.charCodeAt(pos))){pc++;pos++;continue}break;
        case 1:if(o.f(s,pos)){pc++;continue}break;
        case 2:stack.push(o.y,pos,-1);pc=o.x;continue;
        case 3:pc=o.x;continue;
        case 4:stack.push(0,caps[o.k],o.k);caps[o.k]=pos;pc++;continue;
        case 5:tick+=o.g.length;if(stack.length>2e7)return false;for(k=0;k<o.g.length;k++){ /* thousands of groups cleared each time round: the way back is not kept without end */var g=o.g[k];stack.push(0,caps[2*g],2*g,0,caps[2*g+1],2*g+1);caps[2*g]=caps[2*g+1]=-1}pc++;continue;
        case 6:
          var a=caps[2*o.n],b=caps[2*o.n+1];
          if(a<0||b<0){pc++;continue} /* a group that took part in nothing matches the empty string */
          var len=b-a;if(pos+len>n)break;
          tick+=len;if(tick>4096){tick=0;if(SAFE_MS+Date.now()-t0>SAFE_TIME)return false}
          for(k=0;k<len;k++){var x=s.charCodeAt(a+k),y=s.charCodeAt(pos+k);if(x!==y&&!(ic&&reCanon(x)===reCanon(y)))break}
          if(k<len)break;
          pos+=len;pc++;continue;
        case 7:caps[1]=pos;return caps.slice();
        case 8:stack.push(0,regs[o.r],-2-o.r);regs[o.r]=pos;pc++;continue;
        case 9:if(pos===regs[o.r])break;pc++;continue;
        case 10:
          var c=runs[pc],b; /* the run of its character from here on: found once, and kept */
          if(c&&pos>=c[0]&&pos<=c[1])b=c[1];
          else{
            b=pos;while(b<n&&o.f(s.charCodeAt(b))){b++;if(++steps>lim)return false;if(++tick>4096){tick=0;if(SAFE_MS+Date.now()-t0>SAFE_TIME)return false}if(c&&b===c[0]){b=c[1];break}}
            if(c&&pos<c[0]&&b===c[1])c[0]=pos;else runs[pc]=[pos,b];
          }
          var r=Math.min(b-pos,o.max);
          if(r>=o.min)stack.push(pc+1,(o.greedy?pos+r:pos+o.min)+pos*W,-1);
          break;
        }
        break;
      }
    }
    if(sticky)break;
  }
  return null;
  }finally{
    SAFE_SPENT+=steps;SAFE_MS+=Date.now()-t0;
    if(touched){if(touched.length*16<need)for(k=0;k<touched.length;k++)seen[touched[k]]=0;else seen.fill(0,0,need)}
  }
}
class SafeRe extends RegExp{
  constructor(src,flags){
    super(src,flags);
    var T=null;
    try{if(!/[msuv]/.test(this.flags)){if(this.source.length>2e5){if(/[*+?{|(]/.test(this.source))throw SAFE_BIG;throw SAFE_BAIL} /* megabytes of pattern: not gone through at all */
      T=reParse(this.source);if(!T.hard)T=null;else{T.prog=reCompile(T,this.ignoreCase,false);if(T.refs.length)T.pre=reCompile(T,this.ignoreCase,true)}}}catch(e){if(e===SAFE_BIG||e instanceof RangeError)T={big:true};else if(e!==SAFE_BAIL)throw e;else T=reTame(this.source)?null:{big:true}} /* what it does not know, with a repeat, an alternative or a backreference in it, is not the RegExp's to go round and round on: refused as well */ /* RangeError: nested thousands deep */ /* too big to run safely: it matches nothing, as overflow (regcomp's REG_ESPACE) */
    this.safe=T;this.overflow=false;
    if(!T&&this.source.length>1000){RegExp.prototype.exec.call(this,'');this.lastIndex=0} /* one too large for the RegExp says so now, as a bad pattern, not at its first line */
  }
  exec(s){
    var T=this.safe;
    if(!T)return super.exec(s);
    this.overflow=false;
    if(T.big){this.overflow=true;if(this.global||this.sticky)this.lastIndex=0;return null}
    s=String(s);
    var g=this.global||this.sticky,from=g?Math.max(Math.floor(+this.lastIndex)||0,0):0;
    if(from>s.length){if(g)this.lastIndex=0;return null}
    var pre=T.pre&&reRun(T.pre,T.ng,[],this.ignoreCase,s,from,this.sticky,0),c=pre===false?false:T.pre&&!pre?null:reRun(T.prog,T.ng,T.refs,this.ignoreCase,s,from,this.sticky,SAFE_BUDGET);
    if(c===false){this.overflow=true;c=null}
    if(!c){if(g)this.lastIndex=0;return null}
    if(g)this.lastIndex=c[1];
    var t0=Date.now(),r=[];for(var k=0;k<=T.ng;k++)r.push(c[2*k]>=0&&c[2*k+1]>=0?s.slice(c[2*k],c[2*k+1]):undefined);
    r.index=c[0];r.input=s;r.groups=undefined;
    if(T.ng>64)SAFE_MS+=Date.now()-t0; /* thousands of groups, given back match after match, take their time too */
    return r;
  }
}
function reTame(src){ /* nothing in it to go back over: no repeat, alternative or backreference, classes and escapes apart */
  for(var i=0;i<src.length;i++){
    var c=src.charAt(i),m;
    if(c==='\\'){if(/[1-9k]/.test(src.charAt(i+1)))return false;i++;continue}
    if(c==='['){for(i++;i<src.length&&src.charAt(i)!==']';i++)if(src.charAt(i)==='\\')i++;continue}
    if(c==='('&&src.charAt(i+1)==='?'){if(!(m=/^\(\?(?:<[A-Za-z_$][\w$]*>|<?[=!]|:)/.exec(src.slice(i))))return false;i+=m[0].length-1;continue}
    if(/[*+?{|]/.test(c))return false;
  }
  return true;
}
function safeFresh(){SAFE_SPENT=SAFE_MS=0} /* each command, and each key, has the matcher's whole allowance */
function safeRe(src,flags){return new SafeRe(src,flags)}

function list(v){return v.split(',').map(function(x){return x.trim().toLowerCase()}).filter(Boolean)} /* a, B ,c -> [a,b,c] */
function paths(v){return v.split(',').map(function(x){return x.trim()}).filter(Boolean)} /* the same, keeping case: file names */
function unquote(s){return s.replace(/^(['"])((?:(?!\1).)*)\1$/,'$2')} /* one quoted string only: "a" ; "b" keeps its quotes */
function setAlias(L,from,to,n){ /* a new alias replaces any with the same words. n: csh's count of the words it was given */
  var k=from.join(' ');
  L=L.filter(function(x){return x.from.join(' ')!==k});
  L.push(n===undefined?{from:from,to:to}:{from:from,to:to,n:n});
  return L;
}

var STUBS=new WeakSet(); /* the definitions Phosphor.later made */
var PH=window.Phosphor={
  version:'2.0.1',
  upstream:'https://github.com/GaijinSystems/phosphor', /* default for the source command */
  texts:[],defs:[],hooks:[],seen:Object.create(null),catalog:Object.create(null),allowed:[],offered:[],machine:null,defaultMachine:null,early:[],
  content:function(s){var f=me();PH.texts.push({src:String(s),site:!f||/(^|\/)site\//.test(f)})}, /* settings and == sections == */
  command:function(def){def.from=me();PH.defs.push(def)},  /* a command, see a machine's unix/files.js */
  setup:function(fn){me();PH.hooks.push(fn)},     /* machine hook: runs after the file tree exists */
  shell:function(f){me();if(typeof f==='function')PH.shellFactory=f}, /* the machine's own shell: f(K) makes it (see "the shell" in build) */
  poweron:function(f){me();if(typeof f==='function')PH.startProgram=f}, /* a program that has the glass at power-on instead of the boot and the login (see "boot" in build) */
  machines:function(m){ /* examples/machines.js: what can be plugged in. Entries from live/ are the site's own machine (live:true). Ids are lowercase, as machines: and ?machine= are read */
    var f=me(),live=/(^|\/)live\//.test(f);
    if(!live)PH.catalogFile=f;
    Object.keys(m||{}).forEach(function(k){
      var e=m[k];
      if(!e||typeof e!=='object'){PH.early.push('machine "'+k+'" in '+(f||'the catalog')+' is not a {name, year, dir, files} entry: left out');return}
      if(live)e.live=true;
      if(live&&PH.liveLate){PH.liveLate[k.toLowerCase()]=e;return} /* come after the boot started without it: kept aside, the catalog the running machine was chosen from stays as it is */
      PH.catalog[k.toLowerCase()]=e;
    });
  },
  later:function(files,def){ /* a program that is listed from the start and only loads when first run; files relative to the machine, site/... from the page */
    var d=Object.assign({},def);
    d.run=function(a,raw,w){PH.runLater(files,d,a,raw,w)};
    STUBS.add(d); /* a stub: what the files define replaces it, unless another definition of the name has since (its run may be wrapped) */
    PH.command(d);
  },
  stubs:function(names,say,o){names.forEach(function(n){PH.command(Object.assign({names:[n],run:function(){say(n)}},o))})}, /* programs that are there and won't run */
  setupKey:function(k){ /* a key of the machine's own on SET-UP's f7: {label, help, run(su)}; one with the same label is replaced */
    if(!k||!k.label||typeof k.run!=='function')return;
    var L=String(k.label).toUpperCase();
    PH.setupKeys=PH.setupKeys.filter(function(x){return x.label!==L}).concat([{label:L,help:k.help||'',run:k.run}]);
  },
  setupKeys:[],
  start:start
};

/* Every file index.html loads calls one of the three functions above, which notes the file
   as loaded. A file that is missing, or that has a stray ` or ${ in it, never gets that far,
   so start() can name it on the glass. (The browser's own error event cannot be used: for
   a page opened from disk it hides which file failed.) */
function me(){
  var s=document.currentScript,f=s?(s.getAttribute('src')||''):'';
  if(f)PH.seen[f]=true;
  return f;
}
function notLoaded(){
  var L=[],S=document.querySelectorAll('script[src]');
  for(var i=0;i<S.length;i++){
    var f=S[i].getAttribute('src');
    if(S[i].hasAttribute('data-probe'))continue; /* live/live.js, which may well not be there: start() says what went wrong with it */
    if(/(^|\/)(engine|examples|live|site)\//.test(f)&&!/(^|\/)engine\/phosphor\.js$/.test(f)&&!PH.seen[f])L.push(f); /* only our own files: a page may carry others */
  }
  return L;
}

/* ---------- which machine: chosen before anything is built, because the machine's files
   have to load first. The default is the site's own machine (registered by live/live.js), else the catalog's
   default:true, else its oldest. "machines:" lists what SET-UP's CONNECT offers (all: every one; unset: none);
   ?machine=name picks one of those, or any machine at all when the setting is unset. ---------- */
/* A settings line, key: value, and a == section == head, read without patterns that go back over a long run of spaces */
function keyVal(l){var t=l.trim(),c=t.indexOf(':');return c<0?null:[t.slice(0,c).trimEnd(),t.slice(c+1).trim()]} /* [key, value], trimmed, or null */
function secHead(l){var t=l.trim();return t.length>=4&&t.slice(0,2)==='=='&&t.slice(-2)==='=='?t.slice(2,-2).trim():null} /* what is between the == and ==, or null */
function setting(name){ /* one site setting, read early: settings end at a block's first == section == */
  var v=null;
  PH.texts.forEach(function(t){
    if(!t.site)return;
    var L=t.src.split(/\r?\n/);
    for(var i=0;i<L.length;i++){
      if(secHead(L[i])!==null)break;
      var m=keyVal(L[i]);if(m&&m[0].toLowerCase()===name)v=m[1];
    }
  });
  return v;
}
function firstWith(k){return Object.keys(PH.catalog).filter(function(x){return PH.catalog[x][k]})[0]} /* the catalog's first machine with k set */
function pickMachine(){
  var byYear=function(a,b){return PH.catalog[a].year-PH.catalog[b].year}; /* oldest first, the catalog's order among equals */
  var all=Object.keys(PH.catalog).sort(byYear);
  if(!all.length)return null; /* an index.html that lists its machine's script tags itself */
  var known=function(x){
    if(has(PH.catalog,x))return true;
    PH.early.push('unknown machine "'+x+'": see '+(PH.catalogFile||'the catalog'));
    return false;
  };
  var def=PH.defaultMachine=firstWith('live')||firstWith('default')||all[0];
  var v=(setting('machines')||'').trim(),want=/^all$/i.test(v)?all:list(v).filter(known);
  if(v&&want.indexOf(def)<0)want.push(def); /* the site's own machine is always on the line */
  PH.offered=want.sort(byYear);
  PH.allowed=v?PH.offered:all; /* unset: ?machine= may pick any machine at all */
  PH.machine=PH.allowed.indexOf(ASKED)>=0?ASKED:def;
  return PH.machine;
}
function probeLive(then){ /* live/live.js: the site's own machine, if it has one. Not there: nothing to say */
  if(document.querySelector('script[src="live/live.js"]')){then();return} /* the page loads it itself */
  /* A file that is not there fires error, so the wait is for the file itself, however slow the line. Only a server that never
     answers at all is given up on, after WAIT, and the boot goes on without it; should the file still come after that and bring
     a machine, the page is loaded again, once (the flag in sessionStorage), to start on it */
  var el=document.createElement('script'),WAIT=30000,RK=PFX+'live-reload',over=false,wait=setTimeout(function(){over=true;PH.liveLate=Object.create(null);then()},WAIT);
  function flag(){try{return !!sessionStorage.getItem(RK)}catch(x){return true}} /* no sessionStorage: as if reloaded already */
  function mark(){try{sessionStorage.setItem(RK,'1');return sessionStorage.getItem(RK)==='1'}catch(x){return false}} /* the flag written and read back: no reload without it, so none can repeat */
  function unmark(){try{sessionStorage.removeItem(RK)}catch(x){}}
  function fin(e){
    clearTimeout(wait);el.onload=el.onerror=null;
    var ok=!!(e&&e.type==='load'),live=firstWith('live');
    if(over){ /* the boot has started without it */
      if(ok&&Object.keys(PH.liveLate).length&&!(ASKED&&ASKED===PH.machine)&&!flag()&&mark())location.reload();
      return;
    }
    unmark();
    if(ok&&!live)PH.early.push('live/live.js registered no machine (a stray ` or ${ inside it also stops it loading)');
    then();
  }
  el.src='live/live.js';el.setAttribute('data-probe','');
  el.onload=el.onerror=fin;
  document.body.appendChild(el);
}
function fileOf(dir,f){ /* a machine's file, relative to its folder; site/... (or ../../site/...) is the site's, from the page */
  var s=/^(\.\.\/)*site\//.exec(f);
  return s?f.slice(s[0].length-5):(dir?dir+'/':'')+f;
}
function loadMachine(id,done){ /* in order; a file that fails to load is named on the glass later */
  var M=PH.catalog[id],left=0;
  (M.files||[]).forEach(function(f){
    var src=fileOf(M.dir,f),el;
    if(/\.css$/.test(f)){ /* before the site's theme, so the site still wins */
      el=document.createElement('link');el.rel='stylesheet';el.href=src;
      document.head.insertBefore(el,document.querySelector('link[href^="site/"]'));
      return;
    }
    el=document.createElement('script');el.src=src;el.async=false;left++;
    el.onload=el.onerror=function(){if(!--left)done()};
    document.body.appendChild(el);
  });
  if(!left)done();
}
function start(){
  if(PH.started)return;PH.started=true;
  probeLive(function(){
    var id=pickMachine();
    if(id)loadMachine(id,build);else build();
  });
}

function build(){
var CAT=PH.machine&&PH.catalog[PH.machine]; /* the machine's catalog entry; none when the page lists its machine's files itself */
/* SS: what the terminal and the shell both read and change, kept in one object so that each side reaches it the same way.
   Each is given its first value where it is declared, with what it is. By group:
     glass    bufNode MODE OPEN READ KEYS promptFn TTYH hist hi ASIDE
     pipes    SINK STDIN ERRSINK STATUS PREV
     jobs and signals   GEN inner FGP CURRENT ARGV0 SIGLIVE SHINT SHNL FGN INWAIT DPEND FGJOB
     dialect  CSH DASH DLN0 DSKIP DAT DEVAL (the shell's grammar now: csh's or dash's, as a shell started at the terminal changes it)
     scripts and sessions   SCRIPTS SHLINE RP PENDROOT TRIED VHN HASLATER FULLBY ENV0 PROGS */
var SS={};

/* ---------- content (parsed from every Phosphor.content block, in load order) ---------- */
var SITE=(location.hostname||'').toLowerCase(); /* the real server this page came from ('' when opened as a file) */
var PROFILE=(function(){
  var P={name:'OPERATOR',email:'',speed:1,upper:false,sound:false,protected:[],guestFiles:[],homes:'/usr',loginPrompt:'login: ',rootName:'root',rootPrompt:'# ',loginFailed:'Login incorrect',lsOwner:8,lsSize:8,mailNotice:'you have mail.',notFound:'%s: not found',
    cord:{turns:7,desktop:0,width:18,thickness:3.2,gap:1.8,straight:7.35,sway:2.5},
    title:'',badge:'PHOSPHOR-9',year:CAT&&CAT.year||1979,installed:'',user:'guest',hostname:'',domain:'',source:'',prompt:'$ ',
    offline:'the network is down.',off:[],effects:'auto',
    welcome:null,about:[],mail:[],commands:[],files:[],dirs:[],man:Object.create(null),aliases:[],sec:Object.create(null),raw:Object.create(null),problems:[]};
  var secs=[];
  function yes(v){return !/^(no|false|off|0)$/i.test(v)}
  var CL={turns:[1,40],desktop:[0,40],width:[6,80],thickness:[1,8],gap:[0,10],straight:[0,200],sway:[0,10]},SPEED=[.1,10];
  function setKey(k,v){
    var ck=k.match(/^cord (\w+)$/);
    if(ck&&has(CL,ck[1])){var x=parseFloat(v),L=CL[ck[1]];if(!isNaN(x))P.cord[ck[1]]=Math.min(L[1],Math.max(L[0],x));return}
    if(k==='name'){if(v)P.name=v}
    else if(/^(email|title|badge|installed|offline)$/.test(k))P[k]=v;
    else if(k==='machines'){} /* read before the machine is chosen (setting()) */
    else if(k==='machine')P.problems.push('machine: is no longer a setting: the machine is the one in live/, else the default; machines: lists what connect offers');
    else if(k==='homes'){if(/^\/[\w\/-]*$/.test(v))P.homes=v.replace(/\/+$/,'')} /* where home folders live */
    else if(k==='speed'){var n=parseFloat(v);if(n>0)P.speed=Math.min(SPEED[1],Math.max(SPEED[0],n))} /* clamped, as the cord's are: 0.00001 would type a character an hour */
    else if(k==='sound')P.sound=yes(v);
    else if(k==='uppercase')P.upper=yes(v);
    else if(k==='persist')P.persist=yes(v);             /* no: the visitor's file changes go at a reload, as a reboot */
    else if(k==='destroy')P.destroy=yes(v);             /* yes: root may wreck the system as on the real one (rm -r /, a write onto the disk, a new file system), and it then fails to start until SET-UP's reset */
    else if(k==='teletype')P.teletype=yes(v);           /* a Teletype Model 33 instead of the glass, where the machine has one (V7) */
    else if(k==='effects'){var fx=v.toLowerCase();if(/^(auto|full|lite)$/.test(fx))P.effects=fx;else P.problems.push('effects: auto, full or lite')}
    else if(k==='protected')P.protected=P.protected.concat(paths(v));
    else if(k==='guest files')P.guestFiles=P.guestFiles.concat(paths(v)); /* the guest's own: the machine's shell startup files, and the site's choice */
    else if(k==='core mode'){if(/^-[-r][-w]-[-r][-w]-[-r][-w]-$/.test(v))P.coreMode=v} /* a core dump's mode, as the kernel made it (Linux: -rw-------) */
    else if(k==='immutable')P.immutable=yes(v);           /* the site owner's files in the home carry Linux's immutable attribute (chattr +i) */
    else if(k==='not found')P.notFound=v;
    else if(k==='ls columns'){var lc=v.split(/\s+/);P.lsOwner=+lc[0]||8;P.lsSize=+lc[1]||8;P.lsTight=lc[2]==='tight'}
    else if(k==='mail notice')P.mailNotice=v;
    else if(k==='disk full')P.diskFull=v;                /* what a write says when the disk fills */
    else if(k==='tty')P.tty=v;                           /* the visitor's terminal, as who and tty name it */
    else if(k==='home')P.home=v.replace(/\/+$/,'')||'/'; /* one fixed home instead of homes/user */
    else if(k==='login prompt')P.loginPrompt=v+' ';
    else if(k==='root login')P.rootName=v.toLowerCase();
    else if(k==='also root'){var ar=v.split('/');P.alsoRoot=ar[0].toLowerCase();P.alsoRootWord=ar[1]||''} /* name/password */
    else if(k==='root prompt')P.rootPrompt=v.replace(/^"(.*)"$/,'$1');
    else if(k==='login failed')P.loginFailed=v;
    else if(k==='closed door')P.closedDoor=yes(v);        /* only the accounts it knows may log in */
    else if(k==='shell'){P.dos=/^(dos|dcl)$/i.test(v);P.dcl=/^dcl$/i.test(v);P.bash=/^bash$/i.test(v)} /* dos, dcl: backslash paths; no quotes, $ or ;. bash: tab, !!, $( ) and --help */
    else if(k==='unix')P.noUnix=!yes(v);                  /* leave out the Unix tools: the machine brings its own */
    else if(k==='root password')P.rootPassword=v;
    else if(k==='backdoor')P.backdoor=v.toLowerCase();    /* a login name that needs no password, and is root */
    else if(k==='perror')P.perror=yes(v);                 /* name: reason, the way Berkeley's programs complain */
    else if(k==='csh')P.csh=yes(v);                       /* !! and history, finger, w */
    else if(k==='signals')P.signals=v.toLowerCase();       /* irix: IRIX's signal numbers, not 4.3BSD's */
    else if(k==='sysv')P.sysv=yes(v);                     /* System V's userland: its sh, and its tools' ways and words */
    else if(k==='login')P.noLogin=!yes(v);                /* no login: it just boots */
    else if(k==='case')P.caseless=/^(ignore|insensitive|no)$/i.test(v); /* case: ignore = FILE and file are the same */
    else if(k==='user'){if(LOGIN_NAME.test(v))P.user=v.toLowerCase()}
    else if(k==='hostname')P.hostname=v.toLowerCase();
    else if(k==='domain')P.domain=v.toLowerCase();       /* the machine's domain: its full name is hostname.domain */
    else if(k==='source'){ /* becomes a link: same rule as links in the text */
      if(!v||/^https?:\/\/\S+$/i.test(v))P.source=v;
      else P.problems.push('source: must start with http:// or https://');
    }
    else if(k==='prompt')P.prompt=v.replace(/^"(.*)"$/,'$1');
    else if(k==='commands')list(v).forEach(function(x){ /* commands: -ping, -ifconfig switches them off */
      if(x.charAt(0)==='-')P.off.push(x.slice(1));
      else P.off=P.off.filter(function(o){return o!==x});
    });
    else P.problems.push('unknown setting "'+k+'"');
  }
  P.problems=P.problems.concat(PH.early);
  /* the machine's text first, whatever order the files arrived in: the site wins */
  PH.texts.filter(function(t){return !t.site}).concat(PH.texts.filter(function(t){return t.site})).forEach(function(text){
    var cur=null; /* settings come first in each block, before its first == section == */
    text.src.replace(/\r/g,'').split('\n').forEach(function(raw){
      if(/^\s*#/.test(raw))return;
      var h=secHead(raw);
      if(h!==null){cur={head:h,lines:[],site:text.site};secs.push(cur);return}
      if(cur){cur.lines.push(raw.trimEnd());return}
      var m=keyVal(raw);if(!m||!/^[a-z][a-z _-]*$/i.test(m[0]))return;
      setKey(m[0].toLowerCase().replace(/[\s_-]+/g,' '),m[1]);
    });
  });
  P.teletype=!!(P.teletype&&CAT&&CAT.teletype); /* only a machine that had one offers it: the rest ignore it */
  P.live=P.year===new Date().getFullYear(); /* a machine of today: its clock is the visitor's own (Debian) */
  /* who the machine is, worked out once the settings are known */
  P.owner=P.name.split(/\s+/)[0].replace(/[^a-z0-9]/gi,'').slice(0,8).toLowerCase()||'operator';
  P.host=P.hostname||(SITE.replace(/^www\./,'').split('.')[0]||P.owner).replace(/[^a-z0-9-]/g,'').slice(0,8)||'phosphor';
  var VARS={site:SITE||P.host,hostname:P.host,owner:P.owner,email:P.email,year:String(P.year)};
  function fill(t){return String(t).replace(/\{(site|hostname|owner|email|year)\}/g,function(m,k){return VARS[k]})}
  P.fill=fill;
  P.loginPrompt=fill(P.loginPrompt); /* {hostname} in it: getty's $HOSTNAME (IRIX's /etc/gettydefs) */
  function up(t){return P.upper?String(t).toUpperCase():t}
  P.fold=function(t){return P.caseless?String(t).toLowerCase():String(t)}; /* names, as this machine sees them */
  P.up=up;
  function trimBlank(L){
    L=L.slice();
    while(L.length&&!L[0].trim())L.shift();
    while(L.length&&!L[L.length-1].trim())L.pop();
    return L;
  }
  function lines(L){
    return trimBlank(L).map(function(l){
      if(P.live)l=l.replace(/~~([^~]+?)~~ (\S*\{year\}\S*)/g,function(m,real,era){ /* ~~real date~~ {year} date: here the real one alone, unstruck, ending where the pair ended */
        return ' '.repeat(fill(era).length+1)+real;
      });
      l=fill(l);
      var href=null,k=l.match(/^(.*?)\s+->\s*((?:https?:\/\/|mailto:)\S+)\s*$/i);
      if(k){l=k[1];href=k[2]}
      var m=l.match(/^(\s*)(!|~(?!~))\s?(.*)$/),t=m?up(m[1]+m[3]):up(l),c=m?(m[2]==='~'?'dim':'err'):'';
      t=t.replace(/~~(.+?)~~/g,'\u0001$1\u0002'); /* ~~text~~ = struck through */
      return href?[t,c,{href:href}]:(c?[t,c]:t);
    });
  }
  P.lines=lines;
  P.name=up(P.name);
  var ownBoot=null; /* this machine's own == boot: id == */
  secs.forEach(function(sc){
    var hd=sc.head,body=lines(sc.lines),m;
    if(/^welcome$/i.test(hd))P.welcome=body;
    else if(/^about$/i.test(hd))P.about=body;
    else if(/^mail$/i.test(hd))P.mail=body.map(function(l){ /* project row = has a run of 2+ spaces inside it: */
      var re=/(\S)( {2,})(?=\S)/,x=lineOf(l),s=x[0];             /* that run becomes a squeezable gap */
      if(!re.test(s))return l;
      return [s.replace(re,'$1\u0003$2\u0004'),x[1]||'',Object.assign({row:true},x[2])];
    });
    else if(/^alias(es)?$/i.test(hd))sc.lines.forEach(function(l){
      var a=l.match(/^\s*([^=#]+?)\s*=\s*(.+?)\s*$/);
      if(!a)return;
      P.aliases=setAlias(P.aliases,P.fold(a[1]).split(/\s+/),unquote(fill(a[2]))); /* the command keeps its case: echo Hello prints Hello */
    });
    else if((m=hd.match(/^command\s*:\s*([^|]+?)\s*(?:\|\s*(.*))?$/i))){
      var names=list(m[1]);
      if(!names.length)return;
      P.commands=P.commands.filter(function(c){return c.site!==sc.site||!c.names.some(function(n){return names.indexOf(n)>=0})}); /* the site's pages and a machine's commands apart */
      P.commands.push({names:names,help:up(fill(m[2]||'')),body:body,site:sc.site});
    }
    else if((m=hd.match(/^file\s*:\s*(\S+)$/i)))P.files.push({name:m[1],body:body});
    else if((m=hd.match(/^dir(?:ectory)?\s*:\s*(\S+)$/i)))P.dirs.push(m[1]);
    else if((m=hd.match(/^man\s*:\s*(\S+)$/i)))P.man[m[1].toLowerCase()]=body;
    else if((m=hd.match(/^boot\s*:\s*(.*)$/i))){ /* == boot: linux, bsd ==: on those machines only, over any plain == boot == */
      var ids=list(m[1].toLowerCase()),cat=Object.keys(PH.catalog);
      if(!ids.length)P.problems.push('boot: which machines? == boot: linux, bsd ==');
      ids.forEach(function(x){if(cat.length&&!has(PH.catalog,x))P.problems.push('boot: unknown machine "'+x+'"')});
      if(PH.machine&&ids.indexOf(PH.machine)>=0)ownBoot={body:body,raw:trimBlank(sc.lines).map(fill)};
    }
    else{var key=hd.toLowerCase();P.sec[key]=body;P.raw[key]=trimBlank(sc.lines).map(fill)} /* machine sections: banner, dmesg, ps ... */
  });
  if(ownBoot){P.sec.boot=ownBoot.body;P.raw.boot=ownBoot.raw}
  if(!P.welcome)P.welcome=[up('welcome to '+P.name.toLowerCase()+'.'),[up("the terminal's own controls are under set-up."),'dim']];
  return P;
})();
SS.CSH=!!PROFILE.csh; /* the shell's grammar is csh's: the machine's shell, but for 4.3BSD's /bin/sh while it runs (the shell's bourne()) */
PROFILE.v7=!PROFILE.bash&&!PROFILE.csh&&!PROFILE.noUnix&&!PROFILE.dos;
var V7M=PROFILE.v7; /* Version 7: its sh (and nothing else) is the shell; what only V7's sh and tools do is gated on it */
PROFILE.bsd43=!!(PROFILE.csh&&PROFILE.perror); /* 4.3BSD: csh, with Berkeley's perror wording; what only its csh and tools do is gated on it */
var B43=PROFILE.bsd43;
PROFILE.irix=!!(PROFILE.csh&&PROFILE.sysv); /* IRIX: csh, with System V's userland (SVR3's commands, its sh); what only it does is gated on it */
var IRX=PROFILE.irix;
PROFILE.tty=PROFILE.tty||(IRX?'ttyd2':PROFILE.csh?'tty02':'tty0'); /* IRIX: serial port 2 is ttyd2; 4.3BSD's tty02; V7's tty0 */
var V7={umask:2,ro:Object.create(null),trap:[], /* V7's sh: the umask login.c set (umask(02)), its readonly names, its traps by signal number */
  fresh:function(){this.ro=Object.create(null);this.trap=[]}}; /* a new sh: none of its parent's readonly names or traps */
SS.DASH=false;SS.DLN0=0;SS.DSKIP=0;SS.DAT=0; /* Debian's /bin/sh is dash 0.5.12: while one runs (the shell's bourne()), POSIX grammar and dash's messages. DLN0, DSKIP: where the
                                        lines the one at the terminal has read start, and how many of them were syntax errors, which it does not count; DAT: the
                                        line of the command running, in a compound command typed at its prompt */

function $(s){return document.querySelector(s)}
var term=$('#term'),out=$('#out'),glow=$('#glow'),kb=$('#kb'),svg=$('#cable'),sway=$('#sway');
var cursor=document.createElement('span');cursor.className='cursor';
var calm=matchMedia('(prefers-reduced-motion:reduce)');
/* effects: full, or lite (html.lite in engine/phosphor.css) for a browser that draws the page without a
   graphics chip. auto: lite when WebGL is a software one or missing, or when the warm-up draws slowly. */
var FX={mode:'auto',why:null}; /* why: what auto found ('' = nothing slow; null = not looked yet) */
function fxApply(){document.documentElement.classList.toggle('lite',FX.mode==='lite'||FX.mode==='auto'&&!!FX.why)}
function softGL(){ /* the software renderer's name, 'no WebGL', or '' for a graphics chip */
  try{
    var c=document.createElement('canvas'),g=c.getContext('webgl')||c.getContext('experimental-webgl'),x,r;
    if(!g)return 'no WebGL';
    r=String(g.getParameter(g.RENDERER)||'');
    if(/^webkit webgl$/i.test(r)&&(x=g.getExtension('WEBGL_debug_renderer_info')))r=String(g.getParameter(x.UNMASKED_RENDERER_WEBGL)||r);
    if((x=g.getExtension('WEBGL_lose_context')))x.loseContext();
    r=r.match(/swiftshader|llvmpipe|softpipe|software|basic render/i);
    return r?'software, '+r[0]:'';
  }catch(e){return ''}
}
function fxDetect(){ /* once, for auto: the renderer, then 700 ms of frames, under 25 a second is slow */
  if(FX.mode!=='auto'||FX.why!==null)return;
  FX.why=softGL();
  if(FX.why){fxApply();return}
  var D=[],last=0,end=0,away=false,gone=function(){away=true};
  document.addEventListener('visibilitychange',gone);
  requestAnimationFrame(function f(t){ /* a hidden tab draws nothing: it starts when it shows */
    if(!end)end=t+700;else D.push(t-last);
    last=t;
    if(t<end&&!away){requestAnimationFrame(f);return}
    document.removeEventListener('visibilitychange',gone);
    D=D.slice(2).sort(function(a,b){return a-b});
    var med=D.length?D[D.length>>1]:1e3; /* not even three frames */
    if(!away&&med>40&&!FX.why){FX.why='slow drawing, '+Math.round(1000/med)+' frames a second';fxApply()}
  });
}
/* what screen readers hear: each line once it is finished, not every character of the typing */
var log=document.createElement('div');log.id='log';log.setAttribute('role','log');log.setAttribute('aria-live','polite');
document.body.appendChild(log);
function announce(s){
  if(!s.trim())return;
  var p=document.createElement('div');p.textContent=s;log.appendChild(p);
  trim(log,50);
}
var coarse=matchMedia('(pointer:coarse)').matches,TAPHINT='(tap the screen for a keyboard.)'; /* a touch screen, and what the welcome then says */
var chain=Promise.resolve(),buf='',bufTail=null,HMAX=50;SS.bufNode=null;SS.hist=[];SS.hi=0; /* what was typed, for !n and the arrows: the last HMAX lines */
if(PROFILE.title)document.title=PROFILE.title;
var badge=$('.badge');if(badge)badge.textContent=PROFILE.badge;

/* Output runs through one queue, in order. A step's own queue() calls run inside that step, before
   the next step, so a stage of a pipeline finishes all its output before the next stage starts.
   Ctrl-C bumps GEN: steps queued before it are skipped, unless they must always run (prompts). */
SS.GEN=0;SS.inner=null;SS.FGP=null;var wakers=[];SS.ASIDE=null; /* ASIDE: the aside() a step belongs to, or null for the one queue. FGP: the foreground pipeline ^Z can stop (the shell's fgProc) */
function owner(){return SS.ASIDE&&SS.ASIDE.job||SS.inner&&SS.inner.proc} /* the job a step is part of, or the foreground pipeline ^Z can stop */
function jobOf(x){return x&&(x.resume?x:x.job)} /* a job, or a foreground pipeline's job */
function wakeList(){var o=owner();return o?o.wakers:wakers} /* a background job's waits are its own: ^C does not end them */
function sleep(ms){var own=owner()||null;if(ms>0&&SH.pipeWait())return Promise.resolve();return new Promise(function(r){ /* a write that met SIGPIPE: the process is gone, and so is its sleep */
  var W=wakeList(),done=function(){
    clearTimeout(t);var i=W.indexOf(done);if(i>=0)W.splice(i,1);
    var j=jobOf(own); /* its job, stopped: the time runs on, and the sleep ends once it goes on (nanosleep's restart) */
    if(j&&j.state==='Stopped'&&!j.dead)SH.stopWait(j).then(function(){r()});else r();
  },t=setTimeout(done,ms);
  W.push(done);
})}
var TTY={}; /* thrown by what wants the terminal (a read, the full screen) in a background job: the job stops there */
function queue(fn,always){
  var g=SS.GEN,side=SS.ASIDE,pr=SS.inner&&SS.inner.proc||null,ks=SS.inner&&SS.inner.ks||null,pc=SS.inner&&SS.inner.pc||null,oops=function(e){console.error(e)},step=function(){ /* pc: the pipeline stage it is part of (the shell's pipeNext) */
    var job=side&&side.job||pr&&pr.job||null,sd=side||job&&job.side||null; /* pr: the foreground pipeline it is part of, which a ^Z makes a job (the shell's fgProc) */
    if(job?job.dead&&always!==2:g!==SS.GEN&&!always||side&&side.stopped&&!always)return; /* a job goes on after ^C, until it is killed; then none of its steps run but a redirection's write */
    if(ks&&!always&&ksDead(ks))return; /* ks: the command of the line it belongs to, which a ^C may have ended alone (ksOpen) */
    if(job&&job.state==='Stopped')return SH.stopWait(job).then(step); /* kill -STOP: its next step waits for fg, bg or kill -CONT */
    var sc={p:null,proc:pr,race:null,ks:ks,pc:pc};
    function once(){ /* a job's step runs with the job's own directory, variables, output and status; once it stops for the terminal, again when it is resumed */
      var saved=SS.inner,was=SS.ASIDE,fg=null,ret;
      SS.inner=sc;SS.ASIDE=sd;
      if(job){fg=SH.procGet();SH.procPut(job.ctx)}
      try{ret=fn()}
      catch(e){if(tooDeep(e)){deepSay();return}if(e!==TTY||!job)throw e;ret=Promise.reject(e)}
      finally{SS.inner=saved;SS.ASIDE=was;if(fg){job.ctx=SH.procGet();SH.procPut(fg)}}
      return job?Promise.resolve(ret).catch(function(e){if(e!==TTY)throw e;return SH.ttyStop(job).then(function(go){if(go)return once()})}):ret;
    }
    return Promise.resolve(once()).then(function(){return sc.race?Promise.race([sc.p,sc.race]):sc.p}); /* race: a ^Z lets the shell go on */
  };
  if(SS.inner){SS.inner.p=(SS.inner.p||Promise.resolve()).then(step).catch(oops);return SS.inner.p}
  if(side){side.p=side.p.then(step).catch(oops);return side.p}
  chain=chain.then(step).catch(oops);return chain;
}
/* A queue of its own beside the one queue, for a machine whose program goes on while the terminal reads (VM/370's
   EXEC after an attention): what it types goes in above the line being typed in, which stays as it is; with no read
   up it types as usual. ^C stops it as it stops everything; stop() stops it, the line it is typing finishes;
   end() is a promise of when it is done; live() says it has not stopped or finished */
function aside(fn,job){ /* job: a background job's own queue (see the shell's startJob) */
  var h={p:Promise.resolve(),stopped:false,gen:SS.GEN,over:false,job:job||null,
    stop:function(){h.stopped=true;return h.p},end:function(){return h.p},
    live:function(){return !h.stopped&&!h.over&&h.gen===SS.GEN}};
  var was=SS.ASIDE,saved=SS.inner;SS.ASIDE=h;SS.inner=null;
  try{queue(fn)}finally{SS.ASIDE=was;SS.inner=saved}
  h.p.then(function(){h.over=true});
  return h;
}
function pause(ms){return queue(function(){return sleep(ms)})}
function wakeAll(){wakers.concat(SS.FGP?SS.FGP.wakers:[]).forEach(function(w){w()})} /* a signal's end to the sleeps and waits of the one queue and the foreground pipeline */
/* The commands of a line, each with the steps it queues: a ^C that a shell's trap catches (or that bash's loops and lists go on after) ends
   only the command it reached, and the shell goes on with the next. KS: the ones running now, outermost first */
var KS=[];
function ksDead(k){for(;k;k=k.up)if(k.dead)return true;return false}
SS.DEVAL=0; /* dash running eval's line: a command it cannot find is named as eval's (evalbltin's commandname) */
function deadline(ms,fired){ /* in a step: what it queues from now on (the program timeout(1) starts) is ended after ms as a signal would end it:
                                    a sleep or a read it is in ends, and the rest of its steps do not run; fired() then says what the status is.
                                    Call what this returns once it is all queued. Not in a background job or a pipeline's own queue: there it runs on */
  if(SS.ASIDE||!SS.inner)return function(){};
  var end=ksOpen(),k=SS.inner.ks,over=false,t,fgAt=SS.FGP; /* fgAt: the foreground pipeline it runs in, if any: ^Z puts that aside */
  (function arm(left){t=setTimeout(left>2147483647?function(){arm(left-2147483647)}:function(){ /* setTimeout waits 2^31-1 ms (24.8 days) at most: a longer time in parts */
    if(over)return;
    k.dead=true;k.then=function(){fired()};
    var j=fgAt&&fgAt.job,fg=!j||!!j.fg; /* still in the foreground: not a job ^Z stopped (or bg sent on); SS.inner is not set in a timer */
    if(!j)wakeAll();else j.wakers.slice().forEach(function(w){w()}); /* a job's own sleepers, wherever it is now (a stopped one's sleep waits for its CONT) */
    PROGS.slice().forEach(function(p){for(var q=p.ks;q;q=q.up)if(q===k){var h=p.S&&p.S.hold,off=!!(h&&h.off);p.end();if(off)SH.ttyGone(h);return}}); /* a full-screen program it started: the signal ends it (ncurses puts the terminal back), and the glass comes back; one ^Z had put aside dies there (timeout sends SIGCONT too), and the shell says its job is gone */
    if(fg&&SS.READ){var ln=cursor.parentNode;finishRead(null);if(ln&&ln===out.lastElementChild)SS.OPEN=ln} /* what comes next goes on where the cursor was */
  },Math.min(left,2147483647))})(ms);
  return function(){queue(function(){over=true;clearTimeout(t)},2);end()};
}
function ksOpen(){ /* in a step: what it queues from now on is one command; call what this returns once it is all queued */
  if(SS.ASIDE||!SS.inner)return function(){};
  var k={up:SS.inner.ks||null,dead:false,then:null};SS.inner.ks=k;KS.push(k);
  return function(){queue(function(){var i=KS.indexOf(k);if(i>=0)KS.splice(i,1);SS.inner.ks=k.up;if(k.dead){SS.STATUS=130;SS.SIGLIVE=true;if(k.then){var f=k.then;k.then=null;f()}}},2)}; /* a command ^C ended dies of SIGINT; then: what the shell does once it is gone. 2: in a job killed meanwhile too */
}
/* a line nested too deep for the browser's stack (thousands of ${ or ( deep): bash itself crashes on one deep enough; here the
   command ends with an error, and the shell goes on */
function tooDeep(e){return e instanceof RangeError&&/call stack/i.test(e.message)}
function deepSay(){typeLine((PROFILE.bash?SS.DASH?'sh: ':SH.bashMe():'')+'line too deeply nested','err');SS.STATUS=2}

/* ---------- sound (keyclicks; WebAudio only, no files) ---------- */
var SND={ctx:null,noise:null,clicks:PROFILE.sound};
function actx(){
  if(!SND.ctx){
    var C=window.AudioContext||window.webkitAudioContext;if(!C)return null;
    var c=SND.ctx=new C(),n=(c.sampleRate*.03)|0,b=c.createBuffer(1,n,c.sampleRate),d=b.getChannelData(0);
    c.addEventListener('statechange',function(){if(c.state==='running')unlocked()}); /* resume() starts it a moment after the gesture, however it was started */
    if(c.state==='running')unlocked();
    for(var i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,6);
    SND.noise=b;
  }
  if(SND.ctx.state==='suspended')SND.ctx.resume();
  return SND.ctx;
}
/* browsers refuse audio before a real user gesture, so the boot is silent;
   the first tap/key quietly starts the sound hardware */
var GEST=['pointerdown','touchend','keydown','click'];
function unlockAudio(){if(SND.clicks)actx()}
function unlocked(){GEST.forEach(function(t){document.removeEventListener(t,unlockAudio,true)})} /* the hardware runs: no more to do at each key */
GEST.forEach(function(t){document.addEventListener(t,unlockAudio,true)});
function sndOn(){return SND.clicks&&SND.ctx&&(!TELE||!TELE.on||SND.ctx.state==='running')?SND.ctx:null} /* the sound hardware, when sound is on and it has started; the teletype's sounds only while it runs, or they would all come at once when it resumes */
function noise(c,q){ /* the noise through a band-pass filter of width q and a gain, to the speaker: {s,f,g}, not started */
  var n={s:c.createBufferSource(),f:c.createBiquadFilter(),g:c.createGain()};
  n.s.buffer=SND.noise;n.f.type='bandpass';n.f.Q.value=q;
  n.s.connect(n.f);n.f.connect(n.g);n.g.connect(c.destination);
  return n;
}
function click(vol,freq){
  var c=sndOn();if(!c)return;
  var n=noise(c,1.4);
  n.f.frequency.value=freq||2200+Math.random()*1800;n.g.gain.value=vol;n.s.start();
}

/* ---------- the Teletype Model 33 ("teletype: yes", where the machine had one: V7) ----------
   Paper at ten characters a second, capitals only, through V7's tty driver as getty set it for the
   console teletype: LCASE, CRMOD, XTABS and cr1 (stty tty33). The site offers it, the visitor's teletype command turns it on. */
var TELE={ok:!!PROFILE.teletype,on:false,free:0}; /* ok: offered here; on: in use (the visitor's choice, remembered); free: when the printer is done echoing */
function ttGetty(){ /* the modes getty sets at each login: 110 baud; lcase for a name typed in capitals, as the ASR-33 types it; # and @; echo, cooked */
  TELE.lcase=true;TELE.speed=110;TELE.erase='#';TELE.kill='@';TELE.echo=true;TELE.raw=TELE.cbreak=false;
}
ttGetty();
var TH={l:[],i:0}; /* the lines typed on the teletype, as typed (# and @ and all), for its arrows; hist has them as the shell got them */
var TT_CH=100,TT_CR=5000/60,TT_NL=2*TT_CH+TT_CR,TT_COLS=72; /* 110 baud with two stop bits: eleven bits, a tenth of a second a character; cr1: five clock ticks after a carriage return; NL: CR LF, then cr1; 72 columns of paper */
function ttPrint(t){ /* what the driver sends and the type box prints: with LCASE { } | ~ ` go out as \( \) \! \^ \' and small letters as capitals
                        (in raw mode the driver sends them as they are); V7 sends only the low seven bits of a character, and the
                        type box has 64 characters, so any other code from the lower-case columns prints as its capital-column twin */
  t=String(t);var o='',c,k,j;
  for(var i=0;i<t.length;i++){
    c=t.charAt(i);
    if(c==='\u0005'){o+=c+t.charAt(++i);continue} /* a colour code and its digit */
    k=c.charCodeAt(0);
    if(k>127){ /* the bytes of a character past ASCII, each cut to seven bits: what prints of them, a control code prints nothing */
      if(k>=0xd800&&k<0xdc00&&/[\udc00-\udfff]/.test(t.charAt(i+1)))c+=t.charAt(++i);else if(k>=0xd800&&k<0xe000)c='\ufffd'; /* half a pair alone: its bytes are U+FFFD's, as the browser writes it */
      var u=unescape(encodeURIComponent(c));c='';
      for(var n=0;n<u.length;n++){k=u.charCodeAt(n)&127;if(k>=32&&k<127)c+=String.fromCharCode(k)}
      o+=ttPrint(c);continue;
    }
    if(TELE.lcase&&!TELE.raw&&(j='{}|~`'.indexOf(c))>=0){o+='\\'+'()!^\''.charAt(j);continue}
    o+=k>=96&&k<127?String.fromCharCode(k-32):c;
  }
  return o;
}
function ttTab(col){return 8-(col&7)} /* XTABS: the driver sends a tab as this many spaces, to the next eighth column */
function ttPut(o,c,col){ /* o with c put at column col: the carriage stops at the 72nd column, and what comes after it there strikes over the
                            same place, as V7 did no wrapping (a space strikes nothing) */
  return col>=TT_COLS&&o.length&&o.slice(-1)!=='\n'?(c===' '?o:o.slice(0,-1)+c):o+c;
}
function ttFit(s,col){ /* a line as the teletype prints it from column col (ttTab, ttPut) */
  var o='',c;col=col||0;
  for(var i=0;i<s.length;i++){
    c=s.charAt(i);
    if(c==='\n'||c==='\r'){o+=c;col=0;continue}
    for(var n=c==='\t'?ttTab(col):1;n--;col++)o=ttPut(o,c==='\t'?' ':c,col);
  }
  return o;
}
function ttEcho(b,col){ /* the line being typed, as it was echoed from column col: the kill character is followed by a new line,
                           even after a \ (ttyinput echoes it before canon looks at the line); a tab goes out as spaces (XTABS), any other control character (BEL rings) prints nothing */
  if(!TELE.echo)return '';
  var o='',c;
  for(var i=0;i<b.length;i++){c=b.charAt(i);if(c>=' '||c==='\t')o+=c;if(c===TELE.kill&&!TELE.raw&&!TELE.cbreak)o+='\n'}
  return ttFit(ttPrint(o),col);
}
function ttKey(c){ /* a key as the ASR-33 sends it (capitals only, and no ` { | } ~ keys), then as V7 takes it in: LCASE makes capitals small */
  if(c.length!==1||c.charCodeAt(0)>126||/[`{|}~]/.test(c))return '';
  c=c.toUpperCase();
  return TELE.lcase?c.toLowerCase():c;
}
function ttKeys(s){return s.split('').map(ttKey).join('')}
var TT_MAP={'!':'|',"'":'`','(':'{',')':'}','^':'~'};
function ttCanon(s){ /* V7's canon(): the erase character (#) erases a character, the kill character (@) the line, \ before either keeps it;
                        with LCASE, \x is X and \( \) \! \^ \' are { } | ~ `. In raw or cbreak mode the line comes as typed */
  if(TELE.raw||TELE.cbreak)return s;
  var b=[],c,mc;
  for(var i=0;i<s.length;i++){
    c=s.charAt(i);
    if(b[b.length-1]!=='\\'){
      if(c===TELE.erase){b.pop();continue}
      if(c===TELE.kill){b=[];continue}
    }else{
      mc=c===TELE.erase||c===TELE.kill?c:TT_MAP[c]||(/[a-z]/.test(c)?c.toUpperCase():'');
      if(mc&&(mc===c||TELE.lcase)){if(b[b.length-2]!=='\\')c=mc;b.pop()}
    }
    b.push(c);
  }
  return b.join('');
}
function v7Esc(s){return s.replace(/\\([#@])|\$#/g,function(m,c){return c||''})} /* V7 off the teletype: only canon()'s escape of the erase and kill characters, \# and \@, which reach the
  program as # and @ (real V7 under simh, g1-eng/simh/v7/n1.raw: echo $\# x gives "0 x"), and a $# typed as it is, whose # (the erase character) takes
  the $ away, so that the program never sees either (real: echo $# prints an empty line); other # and @ are not emulated */
function ttLine(s){return TELE.on?ttCanon(s):V7M?v7Esc(s):s} /* a typed line as the terminal driver hands it over */
/* its sounds, made here (no recordings), only once sound is on and the visitor has touched a key: autoplay rules */
function ttNoise(c,t,freq,q,vol,len,rate){
  var n=noise(c,q);
  n.s.playbackRate.value=rate||1;n.f.frequency.setValueAtTime(freq,t);
  n.g.gain.setValueAtTime(vol,t);n.g.gain.exponentialRampToValueAtTime(.0001,t+len);
  n.s.start(t);n.s.stop(t+len+.02);
  return n.f;
}
function ttThump(c,t,f0,f1,vol,len){
  var o=c.createOscillator(),g=c.createGain();
  o.type='triangle';o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+len);
  g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+len);
  o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+len+.02);
}
function ttStrike(ch,at){ /* the type box lifting and the hammer: a hard clack; a space only steps the carriage */
  var c=sndOn();if(!c)return;
  var t=at||c.currentTime,sp=ch===' ';
  ttNoise(c,t,sp?700:1500+Math.random()*900,sp?1.2:2.2,sp?.12:.45,sp?.03:.045);
  ttThump(c,t,sp?110:170,60,sp?.06:.16,.05);
}
function ttStrikes(s){ /* a prompt, which comes up at once: its characters still sound at ten a second */
  var c=sndOn();if(!c)return;
  for(var i=0;i<s.length;i++)ttStrike(s.charAt(i),c.currentTime+i*TT_CH/1000);
}
function ttReturn(){ /* the carriage sliding back, then landing at the margin */
  var c=sndOn();if(!c)return;
  var t=c.currentTime,f=ttNoise(c,t,1100,1.5,.16,.17,.18);
  f.frequency.exponentialRampToValueAtTime(320,t+.16);
  ttThump(c,t+.16,95,38,.45,.14);
  ttNoise(c,t+.16,500,1,.3,.06);
}
function ttBell(){ /* the bell behind the platen: a struck bell's few partials, dying away */
  var c=sndOn();if(!c)return;
  var t=c.currentTime;
  [[1,.22,1.4],[2.76,.09,.7],[5.4,.05,.35]].forEach(function(p){
    var o=c.createOscillator(),g=c.createGain();
    o.type='sine';o.frequency.value=1250*p[0];
    g.gain.setValueAtTime(p[1],t);g.gain.exponentialRampToValueAtTime(.0001,t+p[2]);
    o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+p[2]+.02);
  });
}

function vtBell(){ /* a video terminal's bell (BEL): a short beep from its speaker, only with sound on */
  var c=sndOn();if(!c)return;
  var t=c.currentTime,o=c.createOscillator(),g=c.createGain();
  o.type='square';o.frequency.value=780;
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.06,t+.005);g.gain.setValueAtTime(.06,t+.11);g.gain.exponentialRampToValueAtTime(.0001,t+.14);
  o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+.16);
}
function bell(){if(TELE.on)ttBell();else vtBell()} /* PH.bell: a BEL a machine sends, on whichever terminal is in use */
PH.bell=bell;

/* ---------- afterglow ---------- */
var lastG=0;
function afterglow(top,a,ms,force){
  if(calm.matches||!force&&document.documentElement.classList.contains('lite'))return; /* lite: only the fade at clear (scrolling ones cost a lot) */
  var n=performance.now();
  if(!force&&(n-lastG<90||glow.childElementCount>2))return;
  lastG=n;
  var g=out.cloneNode(true);
  g.removeAttribute('id');g.className='ghost';g.inert=true; /* a copy: its links must not take focus */
  var cs=g.querySelectorAll('.cursor');for(var i=0;i<cs.length;i++)cs[i].remove();
  g.style.transform='translateY('+(-top)+'px)';
  g.style.setProperty('--a',a);g.style.animationDuration=ms+'ms';
  g.addEventListener('animationend',function(){g.remove()});
  glow.appendChild(g);
  trim(glow,3); /* a hidden tab runs no animation, so none ends: the clears of a loop there would pile up copies of the glass */
}
function clearGlass(){afterglow(term.scrollTop,.55,900,true);out.textContent='';log.textContent=''} /* clear, ESC c: the glass fades out empty */
function scrollBottom(){
  var b=term.scrollTop;term.scrollTop=term.scrollHeight;
  if(term.scrollTop-b>1)afterglow(b,.38,460);
}
function trim(box,max){while(box.childElementCount>max)box.firstElementChild.remove()}

/* ---------- typing engine ---------- */
function UP(t){return TELE.on?ttPrint(t):PROFILE.up(t)}
SS.SINK=null;SS.STDIN=null;SS.STATUS=0;var HOLD=false,held=null,BAUD=0; /* where output goes; what a command reads; $?; ^S; stty */
SS.ERRSINK=null;SS.PREV=0;var GLASS={}; /* where error lines go (null or GLASS: the glass); PREV: $? as it was when this command started */
function plain(s){return String(s).replace(/\u0003([^\u0004]*)(\u0004|$)/g,'$1').replace(/\u0005[\s\S]?/g,'').replace(/[\u0001-\u0004]/g,'')}
/* \001 to \005 are the glass's own marks (struck text, squeezable gaps, colours), which plain() takes out of what goes to a pipe or a
   file. Bytes a program wrote (compress, crypt, printf '\001') are kept as they are: a line, or a whole say(), is data when it has a
   control character no mark uses, marks that do not pair up as typeLine makes them, or the caller says so (opt.raw, lines.raw) */
function isData(s){
  s=String(s);
  if(!/[\u0001-\u0005]/.test(s))return false;
  if(/[\u0000\u0006\u000e-\u001a\u001c-\u001f\u007f-\u009f]/.test(s))return true;
  for(var i=0,st=0,gap=false;i<s.length;i++){
    var c=s.charCodeAt(i);
    if(c===5){i++;continue}
    if(c===1){if(st)return true;st=1}else if(c===2){if(!st)return true;st=0}
    else if(c===3){if(gap)return true;gap=true}else if(c===4){if(!gap)return true;gap=false}
  }
  return st!==0;
}
function strip(s,raw){return raw||isData(s)?String(s):plain(s)} /* what goes down a pipe or into a file: marks out, data as it is */
/* The control characters a program writes to the glass, as a VT100-class terminal takes them (xterm's ansi_table and charproc.c, the
   VT100 and VT220 guides; real XTerm(398)): NUL, ENQ, ACK, DLE to US but SUB, and DEL show nothing; BEL rings; BS goes back (not past
   the start of the row); HT to the next stop of 8; VT and FF go down a line in the same column, as LF does without the tty's CR; CR
   goes back to the start of the row; SO and SI shift between G0 and G1 (ESC ( and ESC ) choose them: 0 is DEC's line drawing); CAN
   ends a sequence, SUB ends it and shows the error character (VT100's checkerboard, VT220's reversed ?). ESC sequences are taken
   whole and show nothing, but for ESC 7/8, ESC D/E, ESC c, and CSI's C D G H/f K J and m (bold, underline, reverse and blink as the
   machine's .k1 .k4 .k2 .k5 where its terminal has them, all of those on together). The glass is lines, not a screen: what moves up a row is not followed (a
   CUP's row, CUU, RI), and ESC c, CSI 2J or 3J, and CSI J after a CUP to row 1 clear it as clear does. The attributes and character
   sets are the terminal's (VTS), not the line's: they stay for the lines after it and the prompt until an SGR 0, SI or ESC c changes
   them (xterm charproc.c; real XTerm(398)). old: what the open line it goes on in shows already, col: its column there */
var DECG={_:' ','`':'◆',a:'▒',b:'␉',c:'␌',d:'␍',e:'␊',f:'°',g:'±',h:'␤',i:'␋',j:'┘',k:'┐',l:'┌',m:'└',n:'┼',o:'⎺',p:'⎻',q:'─',r:'⎼',s:'⎽',t:'├',u:'┤',v:'┴',w:'┬',x:'│',y:'≤',z:'≥','{':'π','|':'≠','}':'£','~':'·'};
var VTCTL=/[\u0000\u0006-\u0008\u000b-\u001f\u007f]/;
var VTS={b:0,u:0,rv:0,bl:0,G:['B','B'],gl:0}; /* the terminal's SGR attributes and character sets, as the last line left them */
function kMark(b,u,rv,bl){ /* the colour mark's character for these attributes: one alone is its .k digit (1 4 2 5), more than one together
                              U+E001 to U+E00F, which kCls() gives all their classes for ('' plain) */
  var n=(b?1:0)+(u?2:0)+(rv?4:0)+(bl?8:0);return n===1?'1':n===2?'4':n===4?'2':n===8?'5':n?String.fromCharCode(0xe000+n):'';
}
function kCls(x){ /* the class or classes a colour mark's character gives ('' none: the run is plain) */
  var c=String(x).charCodeAt(0);
  return /^[0-9a-f]$/i.test(x)?'k'+x.toLowerCase():c>0xe000&&c<0xe010?['k1','k4','k2','k5'].filter(function(k,i){return c&1<<i}).join(' '):'';
}
function vtK(){return kMark(VTS.b,VTS.u,VTS.rv,VTS.bl)} /* the mark the next character written gets ('' plain) */
function vtOn(){return !!vtK()||VTS.G[VTS.gl]!=='B'}
function vtLine(s,old,col,data){
  var rows=[[]],r=0,L=rows[0],W=0,clr=false,b=VTS.b,u=VTS.u,rv=VTS.rv,bl=VTS.bl,G=VTS.G.slice(),gl=VTS.gl,sc=0,pre='',homed=false,sub=PROFILE.bash?'␦':'▒',i,x,c;
  for(i=0;i<old.length;i++)L.push({c:old.charAt(i),k:'',p:''});
  if(col===undefined)col=old.length;
  function w(){if(!W)W=Math.max(2,Math.min(cols(),999));return W}
  function rs(){return col<w()?0:col-col%w()} /* where the wrapped row the cursor is in starts */
  function put(ch){
    if(G[gl]==='0'&&has(DECG,ch))ch=DECG[ch];
    while(L.length<col)L.push({c:' ',k:'',p:''});
    L[col++]={c:ch,k:kMark(b,u,rv,bl),p:pre};pre='';
  }
  function down(){r++;L=rows[r]||(rows[r]=[])}
  function clear(){clr=true;rows=[[]];r=0;L=rows[0]}
  function ctl(k){
    if(k===7)bell();else if(k===8){if(col>rs())col--}
    else if(k===9)col=Math.max(col,Math.min(rs()+w()-1,(Math.floor(col/8)+1)*8));
    else if(k===10){down();col=0}else if(k===11||k===12)down();else if(k===13)col=rs();
    else if(k===14)gl=1;else if(k===15)gl=0;else if(k===26)put(sub);
  }
  function csi(){
    var p='',it='',y,yc;
    while(++i<s.length){
      y=s.charAt(i);yc=s.charCodeAt(i);
      if(yc>=0x30&&yc<=0x3f){p+=y;continue}
      if(yc>=0x20&&yc<=0x2f){it+=y;continue}
      if(yc===0x18||yc===0x1a){if(yc===0x1a)put(sub);return}
      if(yc===0x1b){i--;return} /* a new sequence starts */
      if(yc<0x20){ctl(yc);continue} /* a control inside a sequence is done there and then */
      if(yc>=0x40&&yc<=0x7e)break;
    }
    if(i>=s.length||it||/^[<=>?]/.test(p))return;
    var P=p.split(';').map(function(v){return parseInt(v,10)||0}),n=Math.max(1,P[0]);
    if(y==='m')for(var j=0;j<P.length;j++){var v=P[j];if(!v)b=u=rv=bl=0;else if(v===1)b=1;else if(v===4)u=1;else if(v===5)bl=1;else if(v===7)rv=1;else if(v===22)b=0;else if(v===24)u=0;else if(v===25)bl=0;else if(v===27)rv=0;else if((v===38||v===48)&&P[j+1]===5)j+=2;else if((v===38||v===48)&&P[j+1]===2)j+=4}
    else if(y==='C')col=Math.min(rs()+w()-1,col+n);else if(y==='D')col=Math.max(rs(),col-n);
    else if(y==='G'||y==='`')col=rs()+Math.min(w(),n)-1;
    else if(y==='H'||y==='f'){homed=n===1;col=Math.min(w(),Math.max(1,P[1]||1))-1}
    else if(y==='K'){if(P[0]===0)L.length=Math.min(L.length,col);else if(P[0]===1){for(var e=0;e<=col&&e<L.length;e++)L[e]={c:' ',k:'',p:''}}else if(P[0]===2)L.length=0}
    else if(y==='J'&&(P[0]===2||P[0]===3||!P[0]&&homed))clear();
  }
  function str(osc,keep){ /* OSC (ended by BEL or ST), DCS, SOS, PM, APC (by ST): nothing shows. keep: an OSC or DCS, whose text xterm keeps, and so
                            takes Linux's console palette sequences, ESC ] R and ESC ] P nrrggbb, as ended by the character after them, which shows, with
                            a bell for the error (xterm-398 charproc.c brokenLinuxOSC, on by default where xterm is built for Linux; illegal_parse) */
    var n=0,f='';
    while(++i<s.length){
      var yc=s.charCodeAt(i);
      if(keep&&(f==='R'||f==='P'&&n>7)){bell();i--;return}
      if(yc===7&&osc||yc===0x18)return;if(yc===0x1a){put(sub);return}
      if(yc===0x1b){if(s.charAt(i+1)!=='\\')i--;else i++;return}
      if(keep){if(!n)f=s.charAt(i);n++}
    }
    if(keep&&(f==='R'||f==='P'&&n>7))bell(); /* what comes next (the prompt) ends it */
  }
  function esc(){
    while(++i<s.length){
      x=s.charAt(i);c=s.charCodeAt(i);
      if(c===0x18||c===0x1a){if(c===0x1a)put(sub);return}
      if(c===0x1b)continue;
      if(c<0x20){ctl(c);continue}
      if(x==='['){csi();return}
      if(/[\]PX^_]/.test(x)){str(x===']',x===']'||x==='P');return}
      var it='';while(c>=0x20&&c<=0x2f&&i<s.length){it+=x;x=s.charAt(++i);c=s.charCodeAt(i)}
      if(i>=s.length)return;
      if(it==='('||it===')')G[it==='('?0:1]=x;
      else if(it)return;
      else if(x==='c'){clear();col=0;G=['B','B'];gl=0;b=u=rv=bl=0}
      else if(x==='7')sc=col;else if(x==='8')col=sc;
      else if(x==='D')down();else if(x==='E'){down();col=0}
      return;
    }
  }
  for(i=0;i<s.length;i++){
    x=s.charAt(i);c=s.charCodeAt(i);
    if(c>=1&&c<=5&&!data){ /* the glass's own marks, kept with the character after them */
      if(c===5)pre+=x+s.charAt(++i);
      else if(c===3){var e=s.indexOf('\u0004',i);e=e<0?s.length-1:e;pre+=s.slice(i,e+1);i=e}
      else pre+=x;
      continue;
    }
    if(c===0x1b)esc();else if(c<0x20||c===0x7f)ctl(c);else put(x);
  }
  var k=0,o0=clr?'':old;
  while(k<o0.length&&k<rows[0].length&&rows[0][k].c===o0.charAt(k)&&!rows[0][k].p&&!rows[0][k].k)k++; /* what the open line keeps as it is */
  var S=rows.map(function(R,n){
    var o='',cur='';
    for(var j=n?0:k;j<R.length;j++){o+=R[j].p;if(R[j].k!==cur){o+='\u0005'+(R[j].k||'z');cur=R[j].k}o+=R[j].c}
    return o+(cur?'\u0005z':'')+(n===rows.length-1?pre:'');
  });
  VTS={b:b,u:u,rv:rv,bl:bl,G:G,gl:gl};
  return {s:S.join('\n'),k:k,col:col,end:L.length,clear:clr};
}
function lineFrame(d,o){ /* a line's margins and its link (typeLine, SET-UP's pages): indent, a left margin for the whole line; hang, more for
                              its wrapped rows only; href, the link its text goes in, which this gives back (else the line itself) */
  if(o.indent||o.hang){d.style.paddingLeft=((o.indent||0)+(o.hang||0))+'ch';if(o.hang)d.style.textIndent=(-o.hang)+'ch'}
  if(!o.href)return d;
  var a=document.createElement('a');a.href=o.href;
  if(!/^mailto:/i.test(o.href)){a.target='_blank';a.rel='noopener'}
  d.appendChild(a);return a;
}
function shownText(d){var s='';d.childNodes.forEach(function(n){if(n!==cursor)s+=n.textContent});return s} /* the text a line on the glass shows, the cursor left out */
function typeLine(text,cls,cb,opt){
  opt=opt||{};
  return queue(function(){return new Promise(function(res0){
    var gen=SS.GEN,burst=1,side=SS.ASIDE,job=SS.ASIDE&&SS.ASIDE.job,res=res0,own=SS.inner&&SS.inner.proc,ks=SS.inner&&SS.inner.ks; /* side: whose line this is, even when its turn comes later; own: the foreground pipeline's */
    text=typeof text==='function'?text():text;if(SS.ARGV0&&typeof text==='string')text=PH.argv0(text,SS.ARGV0); /* a function = text worked out when its turn comes (ping) */
    if(cls==='err')SS.STATUS=1;
    var to=opt.glass?null:cls!=='err'?SS.SINK:SS.ERRSINK!==GLASS?SS.ERRSINK:null; /* a pipe or a file; errors still go to the glass, unless 2>file or 2>&1. glass: the terminal, whatever is SINK now */
    if(to){
      if(to.pipe&&to.pipe.gone){if(!to.broke)SH.pipeBroke(to);if(cb)cb();res();return} /* its reader has gone: this write gets SIGPIPE */
      var dat=!!opt.raw||!!(opt.rawOf&&opt.rawOf())||isData(text),l=' '.repeat(opt.indent||0)+(opt.pre||'')+(dat?String(text):plain(text));if(dat)to.raw=true; /* raw: the stream has bytes in it, which a file made from it keeps */
      if(to.open&&to.length)to[to.length-1]+=l;else to.push(l); /* after a line left open (echo -n): this goes on in it */
      to.open=!!opt.open;to.w=(to.w||0)+1; /* w: the writes made to it */
      if(cb)cb();res();return;
    }
    if(glassBusy(job)){GL.wait.push({job:job,go:go});return}go(); /* one line at a time on the glass between a background job and the rest */
    function gone(){return job?job.dead:own&&own.job?own.job.dead:gen!==SS.GEN||ksDead(ks)} /* killed, or ^C */
    function go(){try{go1()}catch(e){res();throw e}} /* whatever goes wrong, the glass is let go: the lines waiting for it still come */
    function go1(){
    var freed=false;GL.n++;if(job)GL.bg++;
    res=function(){if(freed)return;freed=true;GL.n--;if(job)GL.bg--;glassNext();res0()};
    if(gone()){res();return}
    text=UP(text);
    var above=side&&SS.bufNode?bufBox(SS.bufNode).parentNode:null,more=!above&&SS.OPEN&&SS.OPEN===out.lastElementChild?SS.OPEN:null; /* an aside's line goes in above the one being typed in; more: the line left open, which this goes on in */
    var vt=null,keep=null; /* a Unix machine's glass: the control characters in it as the terminal takes them (vtLine) */
    if(!TELE.on&&!PROFILE.noUnix&&!opt.href&&(VTCTL.test(text=String(text))||/[\u0001-\u0005]/.test(text)&&isData(text)||more&&more.vtCol!==undefined||vtOn())){
      var was=more?shownText(more):'';
      var base=was.lastIndexOf('\n')+1;vt=vtLine(text,was.slice(base),more?more.vtCol:undefined,!!opt.raw||isData(text));
      if(vt.clear){clearGlass();more=null}
      else if(more&&base+vt.k<was.length)keep=was.slice(0,base+vt.k); /* the open line is written over from there */
      text=vt.s+(!opt.open&&/\n$/.test(vt.s)?' ':''); /* a last row left empty still shows */
    }
    if(keep!==null){Array.from(more.childNodes).forEach(function(n){if(n!==cursor)n.remove()});more.appendChild(document.createTextNode(keep))}
    var d=more||document.createElement('div');if(vt&&opt.open&&vt.col!==vt.end)d.vtCol=vt.col;else delete d.vtCol;SS.OPEN=null;if(more&&JOIN===more)JOIN=null;d.opening=!!opt.open; /* opening: what is going out now leaves the line open */
    if(!more)d.className='line'+(cls?' '+cls:'')+(opt.row?' row':'');
    var host=lineFrame(d,opt);
    var pre=opt.pre?UP(opt.pre):'',t=document.createTextNode(pre);host.appendChild(t);
    if(more)d.appendChild(cursor);else     if(above&&!above.cut)out.insertBefore(d,above);else if(above)out.appendChild(d);else{d.appendChild(cursor);out.appendChild(d)} /* below a read that goes on in a line cut short: the carriage stayed there */
    trim(out,240);
    var at=host===d&&!above?cursor:null; /* new text goes before the cursor; a link has no cursor inside it, nor a line typed above */
    var sp=opt.speed||1,i=0,crlf=false,col=TELE.on?(more?d.textContent.length-(cursor.parentNode===d?cursor.textContent.length:0):(opt.indent||0)+pre.length):0; /* col: where the teletype's carriage is */
    function here(){return at&&at.parentNode===host?at:null} /* a prompt that came up meanwhile has the cursor now */
    var busy=false,again=false; /* a step that goes straight on to the next (a mark, a ^Z's rest) loops here: a line of thousands of them never runs out of stack */
    function step(){if(busy){again=true;return}busy=true;try{do{again=false;step1()}while(again)}catch(e){res();throw e}finally{busy=false}}
    function step1(){
      if(gone()){res();return}
      if(HOLD){held=step;return}
      if(i>=text.length){
        if(TELE.on&&!opt.open&&!crlf){crlf=true;ttReturn();setTimeout(step,TT_NL);return} /* the newline goes out as CR LF, and cr1 waits for the carriage */
        scrollBottom();
        announce(pre+plain(text.replace(/\u0003[^\u0004]*(\u0004|$)/g,' ')));
        if(opt.open&&!above&&d===out.lastElementChild)SS.OPEN=JOIN=d; /* echo -n: what comes next, and the prompt, go on in this line */
        if(cb)cb();res();return;
      }
      var ch=text.charAt(i++);
      if(ch==='\u0003'){ /* a squeezable gap (mail rows, self-test dots): shrinks to fit narrow glass */
        var j=text.indexOf('\u0004',i);if(j<0)j=text.length;
        var g=document.createElement('span');g.className='gap';
        g.dataset.n=j-i;g.dataset.f=text.charAt(i)||' ';g.dataset.w=text.replace(/[\u0001-\u0004]/g,'').length;
        host.insertBefore(g,here());squeeze(g);
        t=document.createTextNode('');host.insertBefore(t,here());
        i=j+1;step();return;
      }
      if(ch==='\u0005'){ /* \u0005 and a hex digit: what follows is in that colour (.k0 to .kf, which a machine's CSS gives), or kMark's U+E001-U+E00F, in those attributes together; with anything else, plain again */
        var k=kCls(text.charAt(i++));t=document.createTextNode('');
        if(k){var ks=document.createElement('span');ks.className=k;ks.appendChild(t);host.insertBefore(ks,here())}
        else host.insertBefore(t,here());
        step();return;
      }
      if(ch==='\u0001'||ch==='\u0002'){ /* ~~struck~~ text: start or end an <s> run */
        t=document.createTextNode('');
        if(ch==='\u0001'){var s=document.createElement('s');s.appendChild(t);host.insertBefore(s,here())}
        else host.insertBefore(t,here());
        step();return;
      }
      if(TELE.on&&ch==='\u0007'){ttBell();setTimeout(step,TT_CH);return} /* BEL rings the teletype's bell */
      if(TELE.on&&ch==='\t'){text=text.slice(0,i)+' '.repeat(ttTab(col)-1)+text.slice(i);ch=' '} /* XTABS: the spaces, each a character's time */
      if(TELE.on&&ch!=='\n'){var nd=ttPut(t.data,ch,col);if(nd!==t.data)t.data=nd;col++} /* the right margin: the driver still counts */
      else{if(t.length>=256&&!TELE.on&&t.parentNode===host){t=document.createTextNode('');host.insertBefore(t,here())}t.data+=ch;if(TELE.on)col=0} /* a long line in pieces: each character then costs the same, not more as the line grows */
      if(BAUD&&burst>1){burst--;step();return} /* a real line speed: no need to scroll for what nobody will see */
      if(i<2048||!(i&7))scrollBottom(); /* past 2048 characters, every 8th: each look at the height lays the whole line out again */
      if(TELE.on)ttStrike(ch);else if(ch!==' ')click(.194);
      if(own&&own.job){step();return} /* ^Z came in the middle of it: what was already sent comes out */
      if(TELE.on){setTimeout(step,TT_CH);return} /* ten characters a second, whatever stty says the line runs at */
      if(BAUD){ /* ten bits a character, drawn a few at a time */
        burst=Math.max(1,Math.round(BAUD/500));
        setTimeout(step,burst*10000/BAUD);
        return;
      }
      setTimeout(step,(ch===' '?.35:1)*(14+Math.random()*38)*sp/PROFILE.speed);
    }
    var w=(opt.hold||0)+(TELE.on?Math.max(0,TELE.free-Date.now()):0); /* the teletype first finishes echoing what was typed */
    if(w)setTimeout(step,w);else step();
    }
  })});
}
var GL={n:0,bg:0,wait:[]}; /* lines typing on the glass now, how many of them a background job's, and those waiting their turn */
function glassBusy(job){return job?GL.n:GL.bg} /* a job's line waits for any line, the rest only for a job's */
function glassNext(){while(GL.wait.length&&!glassBusy(GL.wait[0].job))GL.wait.shift().go()}
function say(lines){ /* lines.open: the last one has no newline after it (a file or a pipe that ended without one), so it is left open */
  var T=lines.map(function(l){return lineOf(l)[0]}),raw=lines.raw?true:undefined; /* bytes in any of its lines: all of them go to a pipe or a file as they are (looked for only when one goes there) */
  function rawOf(){if(raw===undefined)raw=T.some(function(t){return isData(t)});return raw}
  lines.forEach(function(l,i){var x=lineOf(l),o=Object.assign({},x[2],lines.open&&i===lines.length-1?{open:true}:null,{rawOf:rawOf});typeLine(x[0],x[1],null,o)});
}
function charBox(host){ /* the size of ten characters in this element */
  var p=document.createElement('span');p.textContent='0000000000';
  p.style.cssText='position:absolute;visibility:hidden;white-space:pre';
  host.appendChild(p);var r=p.getBoundingClientRect();p.remove();
  return r;
}
function cols(){ /* how many characters fit on one line of the glass right now */
  var cw=charBox(out).width/10;
  var cs=getComputedStyle(out),w=out.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
  return cw>0?Math.floor(w/cw+.01):999;
}
function inColumns(names){ /* as many columns as fit on the glass, reading down, two spaces apart */
  var w=names.reduce(function(m,x){return Math.max(m,x.length)},0)+2,c=Math.max(1,Math.floor(cols()/w)),rows=Math.ceil(names.length/c),R=[];
  for(var r=0;r<rows;r++){
    var l='';
    for(var k=r;k<names.length;k+=rows)l+=k+rows<names.length?names[k].padEnd(w):names[k];
    R.push(l);
  }
  return R;
}
function squeeze(g,c){ /* shrink a gap (never below 2 characters) until its row fits */
  var over=Math.max(0,+g.dataset.w-(c||cols())),n=Math.max(2,+g.dataset.n-over);
  if(g.textContent.length!==n)g.textContent=(g.dataset.f||' ').repeat(n);
}
function refit(){ /* rows already printed re-fit on rotate/resize; not while a full-screen program hides them */
  var gs=out.querySelectorAll('.gap');if(!gs.length||out.style.display==='none')return;
  var c=cols();for(var i=0;i<gs.length;i++)squeeze(gs[i],c);
}
window.addEventListener('resize',refit);
function bufBox(n){return n.parentNode&&n.parentNode.bufBox?n.parentNode:n} /* the typed text's node, or the span that gives it the terminal's attributes (showPrompt) */
var OVR=''; /* what the line the prompt went over still shows after the prompt, until typing covers it (showPrompt, renderBuf) */
function cutText(el,n){ /* el's text from its n-th character on goes (the cursor stays) */
  Array.from(el.childNodes).forEach(function(c){
    if(c===cursor)return;var l=c.textContent.length;
    if(n<=0)c.remove();else if(l>n){if(c.nodeType===3)c.data=c.data.slice(0,n);else cutText(c,n)}
    n-=l;
  });
}
var JOIN=null;SS.MODE='shell';SS.OPEN=null; /* shell | login | password (password input is not echoed). JOIN: the line the next prompt goes on in (interrupt); OPEN: a line of output left open (echo -n), which the next output goes on in */
var AHEAD=[]; /* keys typed between one key read and the next of a program that reads every key */
function ahead(){var f=function(k){AHEAD.push(k)};f.all=true;f.ahead=true;return f}
function showPrompt(p,mode,rev){ /* rev: the prompt in reverse video (a program that puts standout around it) */
  if(SS.KEYS&&SS.KEYS.ahead)SS.KEYS=null;
  if(AHEAD.length){ /* the program has ended (a key read has taken its own already): what was typed ahead goes to the next line read, up to a RETURN, which ends it */
    var A=AHEAD.splice(0),e=A.indexOf('Enter'),t=A.slice(0,e<0?A.length:e).filter(function(k){return k.length===1}).join('');
    if(t||e>=0)setTimeout(function(){setBuf(buf+t);if(e>=0)submit()},0);
  }
  SS.MODE=mode||'shell';SS.OPEN=null; /* what comes after the prompt and what is typed starts a line of its own */
  if(p)announce(UP(p)); /* login: and Password: ask for something; the shell prompt is just noise */
  var d=JOIN&&JOIN===out.lastElementChild?JOIN:document.createElement('div');d.className='line';d.cut=d===JOIN&&!!d.attnCut;JOIN=null; /* after the text cut short, when nothing came between; cut: by an attention (ATTN OFF), not an echo -n */
  OVR='';if(d.vtCol!==undefined){ /* the open line's cursor was moved back (a CR, a BS): the prompt and what is typed go over its text from there, as on the terminal */
    var was=shownText(d);
    var at=was.lastIndexOf('\n')+1+d.vtCol;OVR=was.slice(at);cutText(d,at);delete d.vtCol;
  }
  if(SS.MODE!=='read')HIDE=false;
  SS.bufNode=document.createTextNode(shownBuf());bufTail=document.createTextNode(''); /* bufTail: what is typed after the caret, beyond the cursor */
  var pt=document.createTextNode(UP(p==null?(SS.DASH&&SH.BSH.length?(ST.user==='root'?'# ':'$ '):SS.RP?PROFILE.rootPrompt:SH.shTop()?'$ ':SS.promptFn?SS.promptFn():PROFILE.prompt):p));
  var vk=!TELE.on&&!PROFILE.noUnix?vtK():'';OVR=OVR.slice(pt.data.length); /* vk: the attributes a program left the terminal in, which the prompt is written in */
  if(rev&&pt.data){var rs=document.createElement('span');rs.className='rev';rs.appendChild(pt);d.appendChild(rs)}else if(vk&&pt.data){var ks=document.createElement('span');ks.className=kCls(vk);ks.appendChild(pt);d.appendChild(ks)}else d.appendChild(pt);
  if(vk)[SS.bufNode,bufTail].forEach(function(n){var w=document.createElement('span');w.className=kCls(vk);w.bufBox=true;w.appendChild(n)}); /* and what is typed is echoed in them (xterm's WriteText: every character in the current flags) */
  d.appendChild(bufBox(SS.bufNode));d.appendChild(cursor);d.appendChild(bufBox(bufTail));
  if(TELE.on){ttStrikes(pt.data);SS.bufNode.data=shownBuf()} /* typeahead, echoed from where the prompt leaves the carriage */
  else renderBuf(); /* typeahead with the caret moved back: the cursor where it is */
  out.appendChild(d);trim(out,240);term.classList.add('idle');scrollBottom();
  if(LATE.length&&SS.MODE==='shell')late(d);
}
var LATE=[]; /* what a process that outlived its command writes once the shell's prompt is out (afterPrompt) */
function afterPrompt(lines){ /* lines (lines.open: no newline after the last) from a process the command left behind, as a forked child that
                                outlives its parent: the shell has already put out its next prompt when they come, so they go on in the prompt's
                                line, after it, and the reading goes on at the start of a bare line below, no prompt before it
                                (the shell does not know the terminal has been written on). Given while the shell already waits at its
                                prompt (a process running on after its command), they go there at once */
  LATE.push(lines);
  if(SS.MODE==='shell'&&SS.bufNode&&SS.bufNode.parentNode&&term.classList.contains('idle'))late(bufBox(SS.bufNode).parentNode);
}
function late(d){
  var L=[].concat.apply([],LATE),open=!!LATE[LATE.length-1].open;LATE=[];
  if(!L.length)return;
  L.forEach(function(l,i){
    var t=UP(lineOf(l)[0]);
    if(!i){d.insertBefore(document.createTextNode(t),bufBox(SS.bufNode));return} /* straight after the prompt; anything typed ahead goes on below */
    var n=document.createElement('div');n.className='line';n.appendChild(document.createTextNode(t));out.appendChild(n);d=n;
  });
  if(!open){var n=document.createElement('div');n.className='line';out.appendChild(n);d=n}
  d.appendChild(bufBox(SS.bufNode));d.appendChild(cursor);d.appendChild(bufBox(bufTail));
  renderBuf();trim(out,240);scrollBottom();
}
SS.promptFn=null; /* a machine whose prompt changes as you go */
function prompt(p,mode){queue(function(){SH.psubGone();return ttFree(function(){SH.shellPrompt(p,mode)})},true)}
function ttFree(fn){ /* fn once the teletype's carriage is back from a RETURN */
  var w=TELE.on?TELE.free-Date.now():0;
  if(w>0)return new Promise(function(r){setTimeout(r,w)}).then(fn);
  fn();
}
function oops(who,x,n,old){ /* a file that would not open: the old wording, or Berkeley's where the machine asks for it */
  typeLine(!PROFILE.perror?old:(who?who+': ':'')+x+': '+(!n?'No such file or directory':n.prot?'Permission denied':n.type==='d'?'Is a directory':'Not a directory'),'err');
}
function oopsW(who,x,old){ /* the same for a file that could not be made: no such folder, or not allowed there. old: the V7 wording, which 4.3BSD's sh keeps for a redirection */
  var up=String(x).replace(/\/+[^\/]*$/,'')||'/';
  if(immutable(norm(x),who!=='mkdir')){notPermitted(who,x);return}
  if(PROFILE.dos&&!PROFILE.dcl&&!who){typeLine('File creation error','err');return} /* COMMAND.COM's redirection: no room, or a read-only file there */
  typeLine(!PROFILE.perror||!who&&old&&!SS.CSH&&!PROFILE.bash?old:(who?who+': ':PROFILE.bash?SH.bashAt():'')+x+': '+(x===''&&PH.debian||x.indexOf('/')>=0&&!find(up)?'No such file or directory':'Permission denied'),'err');
}
function tryHelp(me,msg,st,now){ /* a GNU program's usage error: what is wrong, where to look, and the status (queued, unless now; none if st is undefined) */
  typeLine(me+': '+msg,'err');typeLine("Try '"+me+" --help' for more information.",'err');
  if(st!==undefined){if(now)SS.STATUS=st;else queue(function(){SS.STATUS=st})}
  return null;
}
function readKey(p,trap,quiet,o){ /* one keypress, no return needed. Call it from inside a queued step.
                            ^C stops the command, unless trap: then the program gets it as C-c. quiet: a read
                            the terminal does not echo (MS-DOS's INT 21h, CP/M's BDOS and BIOS: the program echoes what it will itself),
                            which goes on in the line the program left open, and leaves it open for what the program writes next.
                            o.all: every key comes, by the names a full screen gets ('Escape', 'Backspace', 'Tab', 'C-u', 'Home', 'F1', 'M-x' ...);
                            else only a character, Enter or C-c */
  SH.ttyWant('key'); /* a key from /dev/null: none ever comes */
  SH.pipeWait();
  var all=!!(o&&o.all);
  return new Promise(function(res){
    var h=hold(),got=function(k){
      if(!all&&k.length!==1&&k!=='Enter'&&k!=='C-c')return;
      SS.KEYS=all?ahead():null;letGo(h); /* a program that reads every key: what is typed before its next read waits for it, as the tty's input queue kept it */
      if(k==='C-c'&&!trap){leavePrompt();interrupt();res(k);return}
      if(k.length===1&&!quiet)atCursor(TELE.on?ttPrint(k):k);
      var ln=quiet&&cursor.parentNode;
      leavePrompt();
      if(ln&&ln===out.lastElementChild)SS.OPEN=ln;
      res(k);
    };
    got.all=all;
    h.show=function(){if(quiet&&!p&&SS.OPEN&&SS.OPEN===out.lastElementChild)JOIN=SS.OPEN;var A=AHEAD.splice(0);showPrompt(p==null?'':p,'read');SS.KEYS=got;if(all&&A.length){AHEAD=A.slice(1);got(A[0])}};
    h.hide=h.kill=function(){if(SS.KEYS===got){SS.KEYS=null;leavePrompt()}};
    h.show();
  });
}
/* What has the terminal now, a read or a full screen: ^Z puts it aside with its job (hide) and fg gives it back (show); a kill ends it */
SS.TTYH=null;
function hold(){var h={owner:owner()||SS.FGJOB||SS.FGP};SS.TTYH=h;return h} /* whose it is: the step's job or foreground pipeline, else (in a promise after a step, as input's reads are) the foreground job's */
function letGo(h){if(SS.TTYH===h)SS.TTYH=null} /* done with the terminal */
function owns(job,h){return !!h&&!!h.owner&&jobOf(h.owner)===job}
var HIDE=false,TRAP=false,INT='\u0003',RO={};SS.READ=null; /* a program is waiting for a line from the keyboard; RO: that read's options */
function readLine(p,trap,hidden,o){ /* one line from the keyboard, or null at ^D or ^C. Call it from inside a queued step.
                              trap: the program deals with ^C itself, and gets INT. o: {esc: the echo of ESCAPE, which then ends
                              the line, given with \u001b at its end (a program that takes ESCAPE as a break character);
                              tab: what Tab puts in the line (a tab, unless given); watch(line): told of each change to the line as it is typed;
                              rev: the prompt in reverse video, as a program that writes standout (smso, rmso) around it} */
  if(SH.ttyWant('input')||SH.pipeWait())return Promise.resolve(null); /* a background job's /dev/null; a writer waiting here lets its reader read */
  return new Promise(function(res){
    var h=hold(),got=function(v){letGo(h);res(v)};
    h.show=function(){SS.READ=got;TRAP=!!trap;HIDE=!!hidden;RO=o||{};showPrompt(p==null?'':p,'read',RO.rev)};
    h.hide=h.kill=function(){if(SS.READ===got){SS.READ=null;leavePrompt()}};
    h.show();
  });
}
function endRead(v){if(SS.READ&&SS.bufNode&&SS.MODE==='read'){var ln=bufBox(SS.bufNode).parentNode;finishRead(v);if(ln&&ln===out.lastElementChild)SS.OPEN=JOIN=ln}} /* the line ended by the program, not by a key (an alarm): what has been typed stays on the glass,
                                                                    and as no RETURN was typed the terminal echoed no newline, so what comes next goes on in that line (the tty driver echoes only what is typed: unverified (source)) */
function ask(p,then,trap,hidden,o){ /* readLine, then carry on with what was typed */
  var l;
  queue(function(){return readLine(p,trap,hidden,o).then(function(x){l=x})});
  queue(function(){return then(l)});
}
/* The glass as a screen: a program draws whole lines, and every key comes to it. Used by vi. */
SS.KEYS=null;
function fullscreen(keys,onResize,redraw){ /* redraw: draws it again as it is (the view dragged aside); onResize if not given */
  SH.ttyWant('output');
  var el=document.createElement('div');el.id='full';
  out.style.display='none';term.classList.remove('idle');term.appendChild(el);
  var edge=['l','r'].map(function(x){ /* faint marks at a side where the view cuts content off */
    var d=document.createElement('div');d.className='edge '+x;d.hidden=true;d.setAttribute('aria-hidden','true');
    d.textContent=x==='l'?'\u2039':'\u203a';term.parentNode.appendChild(d);return d;
  });
  /* content wider than the glass: a sideways drag pans the view, and the next key or a resize goes back to following the cursor */
  var U=-1,cw=8,view={at:0,max:0},next=null,drag=null,glide=0;
  var mine=function(k){if(U>=0){follow();again()}keys(k)},h=hold(),shut=false,ctx=SS.inner;SS.KEYS=mine; /* ctx: the step the program runs in, where what it starts (S.capture, S.shell) runs */
  mine.all=!!keys.all; /* keys.all: it takes Home, End, Delete, Insert, the function keys and Alt (M-x) too */
  h.hide=function(){h.off=true;if(SS.KEYS===mine)SS.KEYS=null;el.remove();edge.forEach(function(d){d.hidden=true});out.style.display='';term.scrollTop=term.scrollHeight;T.forEach(halt)}; /* off the glass, kept as it is: a stopped process, whose timers wait */
  h.show=function(){if(shut)return;h.off=false;T.forEach(arm);term.appendChild(el);out.style.display='none';term.classList.remove('idle');SS.KEYS=mine;size();again()};
  h.kill=function(){S.close()};h.out=true;
  redraw=redraw||onResize;
  var said='',T=[],S={
    hold:h, /* its hold on the terminal: off while ^Z has put it aside (the shell's job keeps it as its tty) */
    rows:24,cols:80,
    pan:function(want,max,cx){ /* the first column shown of content wider than the glass: want (where the program follows the cursor)
      unless the visitor has dragged the view aside. max: the furthest it goes; cx: the cursor's column in the content, -1 if not in it */
      max=Math.max(0,max);
      var at=U<0?want:Math.min(max,Math.round(U));
      next={at:at,max:max,off:U>=0&&cx>=0&&(cx<at||cx>=at+S.cols)};
      return at;
    },
    draw:function(lines,r,c){
      var i;
      view=next||{at:0,max:0};next=null;
      if(view.off)r=-1; /* the cursor is out of the dragged view */
      edge[0].hidden=!(view.at>0);edge[1].hidden=!(view.at<view.max);
      el.style.touchAction=view.max>0?'pan-y pinch-zoom':''; /* a sideways drag is the engine's only when there is a view to pan */
      for(i=0;i<lines.length;i++){
        var was=el.children[i];
        if(was&&i!==r&&sameRow(was,lines[i]))continue;
        var d=document.createElement('div');d.className='line';
        if(lines[i].indexOf('\u0005')>=0){styledRow(d,lines[i],i===r?c:-1);if(was)el.replaceChild(d,was);else el.appendChild(d);continue} /* runs in a machine's colours or styles (.k0 to .kf), as typeLine has them */
        if(i===r){
          var t=lines[i].padEnd(c),cu=document.createElement('span');cu.className='fcur';
          d.appendChild(document.createTextNode(t.slice(0,c)));
          cu.textContent=t.charAt(c)||' ';
          d.appendChild(cu);
          d.appendChild(document.createTextNode(t.slice(c+1)));
        }
        else d.textContent=lines[i];
        if(was)el.replaceChild(d,was);else el.appendChild(d);
      }
      while(el.children.length>lines.length)el.lastChild.remove();
    },
    grid:function(){ /* a blank screen, to write characters into */
      var C=[];
      for(var i=0;i<S.rows;i++)C.push(new Array(S.cols).fill(' '));
      return C;
    },
    drawGrid:function(C,r,c){S.draw(C.map(function(row){return row.join('').trimEnd()}),r,c)},
    say:function(m){if(m!==said){said=m;announce(m)}},
    fit:function(cols,rows,o){ /* smaller type for the whole cols x rows where it stays readable (o.min, 9px); o.clamp shrinks to o.min regardless */
      o=o||{};var min=o.min||9;
      el.style.fontSize='';measure();
      var b=parseFloat(getComputedStyle(el).fontSize),f=Math.min(b*S.cols/cols,b*S.rows/rows)*.995;
      if(f<b&&(o.clamp||f>=min)){el.style.fontSize=Math.max(f,min)+'px';measure()}
    },
    after:function(ms,fn){ /* a program's own timers: a throw in one ends the program as any throw does, and close stops them all. ^Z holds them */
      var t={ms:ms,fn:function(){T.splice(T.indexOf(t),1);guard(fn)}};T.push(t);if(!h.off)arm(t);else t.left=ms;return t;
    },
    every:function(ms,fn){var t={every:1,ms:ms,fn:function(){guard(fn)}};T.push(t);if(!h.off)arm(t);return t},
    cancel:function(t){
      var i=T.indexOf(t);if(i<0)return;
      T.splice(i,1);halt(t);
    },
    onThrow:null,
    capture:function(cmd,input,then){ /* cmd run as a child while the screen stays up, reading input (lines, or null for none): then(the lines it printed). nano's ^T, vi's !! */
      var was=SS.inner;SS.inner=ctx;
      try{SH.capture(cmd,function(L){guard(function(){then(L)})},input)}finally{SS.inner=was}
    },
    shell:function(cmd,then,o){ /* the screen put aside for cmd, which has the terminal: o.before (lines), its output, o.after, then o.prompt (vi's
                                   "Press ENTER or type command to continue") waits for a key, and the screen comes back: then(key) */
      o=o||{};var was=SS.inner,k=null;SS.inner=ctx;
      try{
        queue(function(){h.hide();letGo(h)});
        if(o.before)queue(function(){say(o.before)});
        queue(function(){SH.execLine(cmd)});
        if(o.after)queue(function(){say(o.after)});
        if(o.prompt)queue(function(){return readKey(o.prompt,true,false,{all:true}).then(function(x){k=x})});
        queue(function(){if(shut)return;SS.TTYH=h;h.show();if(then)guard(function(){then(k)})},true);
      }finally{SS.inner=was}
    },
    close:function(){
      if(shut)return;shut=true;letGo(h);
      while(T.length)S.cancel(T[0]);
      if(SS.KEYS===mine)SS.KEYS=null;follow();window.removeEventListener('resize',size);
      if(window.visualViewport)visualViewport.removeEventListener('resize',size);
      el.remove();edge.forEach(function(d){d.remove()});if(!h.off)out.style.display='';refit();
      term.scrollTop=term.scrollHeight;
    }
  };
  function guard(fn){try{fn()}catch(e){if(S.onThrow)S.onThrow(e);else throw e}}
  function arm(t){if(t.id!=null)return;if(t.every)t.id=setInterval(t.fn,t.ms);else{var ms=t.left!=null?t.left:t.ms;t.due=performance.now()+ms;t.id=setTimeout(t.fn,ms)}}
  function halt(t){if(t.id==null)return;if(t.every)clearInterval(t.id);else{clearTimeout(t.id);t.left=Math.max(0,t.due-performance.now())}t.id=null}
  function styledRow(d,t,c){ /* \u0005 and a hex digit (or kMark's U+E001-U+E00F) starts a run in that class (those classes), \u0005 and anything else ends it; c: the cursor's column, or -1 */
    var runs=[],k='',col=0;
    t.replace(/\u0005([\s\S]?)|[^\u0005]+/g,function(m,x){if(m.charAt(0)==='\u0005')k=kCls(x);else runs.push({k:k,t:m});return ''});
    if(c>=0){var vis=runs.reduce(function(n,u){return n+u.t.length},0);if(vis<=c)runs.push({k:'',t:' '.repeat(c-vis+1)})}
    runs.forEach(function(u){
      function put(txt,cur){if(!txt)return;var n;if(cur||u.k){n=document.createElement('span');n.className=cur?'fcur':u.k;n.textContent=txt}else n=document.createTextNode(txt);d.appendChild(n)}
      if(c>=col&&c<col+u.t.length){var j=c-col;put(u.t.slice(0,j));put(u.t.charAt(j),true);put(u.t.slice(j+1))}else put(u.t);
      col+=u.t.length;
    });
  }
  function sameRow(d,t){ /* against the row itself: a program may have marked it up since */
    var k=d.firstChild;
    return k?d.childNodes.length===1&&k.nodeType===3&&k.data===t:!t;
  }
  function measure(){
    var r=charBox(el),cs=getComputedStyle(el);
    var lh=parseFloat(cs.lineHeight)||r.height||16;
    cw=r.width/10;
    var w=el.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
    var h=term.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom);
    S.cols=Math.max(20,cw>0?Math.floor(w/cw+.01):80);
    S.rows=Math.max(5,Math.floor(h/lh+.01));
  }
  function size(){if(h.off)return;follow();measure();if(onResize&&SS.KEYS)onResize()} /* put aside (^Z): it measures again when it comes back (show) */
  function again(){if(SS.KEYS&&redraw)redraw()}
  function follow(){U=-1;drag=null;cancelAnimationFrame(glide)}
  function to(u){ /* the view dragged to column u */
    U=Math.max(0,Math.min(view.max,u));
    if(Math.round(U)!==view.at)again();
    return U>0&&U<view.max;
  }
  el.addEventListener('touchstart',function(e){
    cancelAnimationFrame(glide);drag=null;
    if(view.max<=0||e.touches.length!==1)return;
    var t=e.touches[0];drag={x:t.clientX,y:t.clientY,on:false,px:t.clientX,t:e.timeStamp,v:0};
  },{passive:true});
  el.addEventListener('touchmove',function(e){
    if(!drag)return;
    var t=e.touches[0],dx=t.clientX-drag.x,dy=t.clientY-drag.y;
    if(!drag.on){ /* sideways, or it is the glass's own vertical scroll */
      if(Math.abs(dy)>=Math.abs(dx)){if(Math.abs(dy)>8)drag=null;return}
      if(Math.abs(dx)<8)return;
      drag.on=true;drag.x=t.clientX;drag.from=view.at;
    }
    if(e.cancelable)e.preventDefault();
    to(drag.from-(t.clientX-drag.x)/cw);
    var dt=e.timeStamp-drag.t;
    if(dt>0)drag.v=.7*(drag.px-t.clientX)/cw/dt+.3*drag.v; /* columns a millisecond */
    drag.px=t.clientX;drag.t=e.timeStamp;
  },{passive:false});
  function drop(e){
    var d=drag;drag=null;
    if(!d||!d.on)return;
    if(e.cancelable)e.preventDefault(); /* a drag is not a tap: no keyboard */
    if(e.timeStamp-d.t>80||calm.matches||document.documentElement.classList.contains('lite'))return; /* held still, or no motion wanted */
    var v=d.v,last=performance.now();
    glide=requestAnimationFrame(function step(now){ /* a little momentum */
      var dt=Math.max(0,Math.min(50,now-last));last=now;
      if(to(U+v*dt)&&Math.abs(v*=Math.pow(.99,dt))>.003)glide=requestAnimationFrame(step);
    });
  }
  el.addEventListener('touchend',drop);el.addEventListener('touchcancel',drop);
  measure();
  window.addEventListener('resize',size);
  if(window.visualViewport)visualViewport.addEventListener('resize',size); /* a phone keyboard opening or changing height */
  return S;
}
var PROGS=[]; /* the full-screen programs running, each with the command (ksOpen) it belongs to */
function program(make,o){ /* a full-screen program: make(S,done) returns its {feed,draw}, and resize if that differs from draw.
   o.all: it gets every key (see fullscreen); o.tty: its name, and it refuses a pipe; o.fit: [cols,rows] it is fitted to before make and at each resize (o.min, o.clamp as S.fit) */
  o=o||{};
  if(o.tty&&SS.SINK){typeLine(o.tty+': needs a terminal','err');return}
  var who=SS.CURRENT,crashed=false,ks=SS.inner&&SS.inner.ks||null;
  queue(function(){
    return new Promise(function(fin){
      var V,S,me={ks:ks,end:function(){if(S.onKill)try{S.onKill()}catch(e){console.error(e)}S.close();res()}}; /* S.onKill: what the program has to put right when a signal ends it */
      function res(){var i=PROGS.indexOf(me);if(i>=0)PROGS.splice(i,1);fin()}
      Object.defineProperty(me,'S',{get:function(){return S}}); /* its screen: deadline asks whether ^Z has put it aside */
      PROGS.push(me); /* while it runs: a deadline (timeout(1)) that started it can end it */
      function crash(e){if(crashed)return;console.error(e);crashed=true;S.close();res()} /* never leave a dead screen up */
      function fit(){if(o.fit)S.fit(o.fit[0],o.fit[1],o)}
      var kf=function(k){try{V.feed(k)}catch(e){crash(e)}};kf.all=!!o.all; /* o.all: Home, End, Delete, Insert, F1 to F12 and Alt keys too */
      S=fullscreen(kf,function(){try{fit();if(V.resize)V.resize();else V.draw()}catch(e){crash(e)}},function(){try{V.draw()}catch(e){crash(e)}});
      S.onThrow=crash;
      fit();
      try{V=make(S,res)}catch(e){crash(e)}
    });
  });
  queue(function(){if(crashed)typeLine(who+': core dumped','err')});
}
function gnuOops(x,n){ /* GNU's wording: head and tail open, then read; sort says which it could not do; the rest name the file */
  var c=SS.CURRENT,why=!n?'No such file or directory':n.prot?'Permission denied':'Is a directory',dir=!!n&&!n.prot;
  typeLine(/^(head|tail)$/.test(c)?c+(dir?": error reading '"+x+"': ":": cannot open '"+x+"' for reading: ")+why:c==='sort'?'sort: '+(dir?'read failed: ':'cannot read: ')+x+': '+why:c+': '+x+': '+why,'err');
}
function unread(n){return n&&n.type==='f'&&!n.prot&&!may(n,'r')?{prot:true,type:'f',name:n.name,parent:n.parent}:n} /* a file whose mode does not let who is logged in read it: as a locked one, to those that open it to read */
function input(names,done){ /* the lines a command works on: named files, else its pipe or <, else the keyboard */
  if(names.length){
    var L=[];
    names.forEach(function(x){
      var n=unread(find(x));
      if(!n||n.type==='d'||n.prot)PROFILE.bash?gnuOops(x,n):oops('',x,n,SS.CURRENT+": can't open "+x);
      else{var T=textOf(n),J=L.open&&T.length?L.slice(0,-1).concat([L[L.length-1]+T[0]],T.slice(1)):L.concat(T);J.open=T.length?T.open:L.open;J.raw=L.raw||T.raw;L=J} /* cat a b: b goes on in a's last line when a has no newline at its end */
    });
    done(L);
    return;
  }
  if(SS.STDIN){var R=SS.STDIN.splice(0);R.open=!!SS.STDIN.open&&R.length>0;if(SS.STDIN.raw)R.raw=true;SS.STDIN.open=false;done(R);return} /* it reads the rest: a read after it, or the next round of a read loop, finds nothing */
  var got=[];
  queue(function(){
    return (function more(){return readLine().then(function(l){if(l===null)return;got.push(l);return more()})})();
  });
  queue(function(){done(got)});
}
function zeroDev(n){return !!n&&n.type==='c'&&!!n.dev&&pathOf(n)==='/dev/zero'} /* /dev/zero: as many NUL bytes as are read, without end */
function zeroFlow(limit){ /* limit NUL bytes read from /dev/zero and written out (Infinity: read to its end, which never comes). On the terminal
   or into a device such as /dev/null they show as nothing, so what is left is the wait, until ^C. Into a pipe in pieces, with the page's turn
   between them, as yes writes: past 64K of them for ever the reader has what it needs and the writer is ended (SIGPIPE). Into a file, until
   the disk is full: the write that does not fit fails (ENOSPC), and the program says so and ends with status 1. A limit past 4M stops there (dd's own) */
  if(!(limit>0))return;
  var f=SS.SINK&&SS.SINK.file!==undefined?find(SS.SINK.file,true):null,dev=!!f&&!!f.dev&&!f.disk;
  if(!SS.SINK||dev){if(limit===Infinity)(function more(){queue(function(){return sleep(6e4)});queue(more)})();return}
  var room=SS.SINK.file!==undefined&&!f||f&&!f.dev?Math.max(0,DISK-(f?bsize(textOf(f)):0)-bsize(SS.SINK)):Infinity; /* what the disk has left for it */
  var sent=0,all=Math.min(limit===Infinity&&room===Infinity?65536:limit,4194304,room);
  (function more(){
    var k=Math.min(4096,all-sent);
    if(k>0)typeLine('\0'.repeat(k),null,null,{open:true,raw:true});sent+=k;
    queue(function(){if(sent%65536===0)return sleep(0)});
    queue(function(){if(sent<all){more();return}if(limit>room){sayFull(undefined,SS.SINK.file);SS.STATUS=1;return}if(limit===Infinity){SS.STATUS=141;SS.SIGLIVE=true}});
  })();
}

/* ---------- shell state ---------- */
var OWNER=PROFILE.owner;
var HOME0=PROFILE.home||PROFILE.homes+'/'+PROFILE.user;
var ST={owner:OWNER,user:PROFILE.user,home:HOME0,cwd:HOME0,site:SITE,hostname:PROFILE.host,domain:PROFILE.domain,login:now()};
var DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],MONS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function p2(x){return String(x).padStart(2,'0')}
function now(){ /* the time of day, moved to the machine's year (February 29 becomes the 28th in a non-leap year) */
  var n=new Date(),y=PROFILE.year,d=n.getDate();
  if(n.getMonth()===1&&d===29&&new Date(y,1,29).getMonth()!==1)d=28;
  return new Date(y,n.getMonth(),d,n.getHours(),n.getMinutes(),n.getSeconds());
}
function tz(){
  try{var q=new Intl.DateTimeFormat('en-US',{timeZoneName:'short'}).formatToParts(new Date());
    for(var i=0;i<q.length;i++)if(q[i].type==='timeZoneName')return q[i].value}catch(e){}
  return '';
}
function monDay(d){return MONS[d.getMonth()]+' '+String(d.getDate()).padStart(2,' ')}
function short(d){return monDay(d)+' '+p2(d.getHours())+':'+p2(d.getMinutes())}
function ctime(d){return DAYS[d.getDay()]+' '+short(d)+':'+p2(d.getSeconds())}
function dateLine(d,z){return ctime(d)+(z?' '+z:'')+' '+d.getFullYear()} /* what date(1) prints: ctime, the zone, the year */
function zoneNum(d){var o=-d.getTimezoneOffset();return (o<0?'-':'+')+p2(Math.floor(Math.abs(o)/60))+p2(Math.abs(o)%60)} /* the zone as +hhmm */
function mailSent(){return new Date((ST.login||now()).getTime()-36e5*3)} /* when the owner's letter was sent: three hours before this login, as SET-UP's page has it */
var FD=(function(){var d=new Date(ST.login.getTime()-864e5);d.setHours(21,41,0,0);return d})(); /* home files: last night */
var SD=(function(){ /* system files: the machine's install date (installed: 1979-01-01 00:01) */
  var m=PROFILE.installed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/);
  return m?new Date(+m[1],m[2]-1,+m[3],+(m[4]||0),+(m[5]||0)):new Date(PROFILE.year,0,1);
})();
function lsdate(d){ /* as ls does it: older than six months shows the year instead of the time */
  return ST.login-d>15552e6?monDay(d)+'  '+d.getFullYear():short(d);
}

/* ---------- file system: the machine builds the system folders; site files live in home ---------- */
function mk(type,name,o){
  var n={type:type,name:name,owner:OWNER,date:FD,prot:false,bin:false,body:null,size:0,mode:null,dev:null,
    kids:type==='d'?Object.create(null):null,parent:null};
  n=Object.assign(n,o);n.seq=++NSEQ;return n; /* seq: when it was made, for the order a directory holds its names in (diskNames) */
}
var NSEQ=0,BOOTSEQ=Infinity; /* each name made or removed counts one; BOOTSEQ: the count once the machine's own files are made */
var ROOT=mk('d','',{owner:'root',date:SD});ROOT.parent=ROOT;
function parts(p){return p.split('/').filter(Boolean)}
SS.HASLATER=false; /* some file's text comes with a program that loads only when first run (the shell's laterText) */
function walkTree(top,at,fn){ /* fn(node, path, name, folder) for each name in folder top (at: its path) and on down, each before what is in it, in the
                                  order the names come; fn gives the path to go into a folder with, or null. A stack of its own: folders thousands deep do
                                  not exhaust the browser's */
  var S=[];
  function kids(d,p){var K=Object.keys(d.kids);for(var i=K.length-1;i>=0;i--)S.push([d.kids[K[i]],p+'/'+K[i],K[i],d])}
  kids(top,at);
  while(S.length){var e=S.pop(),q=fn(e[0],e[1],e[2],e[3]);if(q!=null)kids(e[0],q)}
}
function put(abs,type,o){ /* create a node, making any missing parent folders */
  var s=parts(PROFILE.fold(abs)),n=ROOT,i,k;
  if(o&&o.later)SS.HASLATER=true;
  if(!s.length)return ROOT;
  for(i=0;i<s.length-1;i++){
    k=n.kids[s[i]];
    if(!k||k.type!=='d'){k=n.kids[s[i]]=mk('d',s[i],{owner:n.owner,date:n.date});k.parent=n}
    n=k;
  }
  var last=s[s.length-1],ex=n.kids[last];
  if(ex&&ex.type==='d'&&type==='d')return Object.assign(ex,o);
  ex=n.kids[last]=mk(type,last,o);ex.parent=n;return ex;
}
function home(p){return p.charAt(0)==='/'?p:p.slice(0,2)==='~/'?ST.home+p.slice(1):ST.home+'/'+p}
function norm(p){ /* absolute path; handles ~, . and .. */
  p=PROFILE.fold(p);
  if(PROFILE.dos){ /* a drive letter: the machine's PH.drive(name) says where that drive's name is in the tree (A:'s diskette); else C: is the tree */
    var dq=/^[a-z]:/i.test(p)&&PH.drive?PH.drive(p):null;
    p=(typeof dq==='string'?PROFILE.fold(dq):p.replace(/^[a-z]:/i,'')).replace(/\\/g,'/');
  }
  if(PROFILE.noUnix&&(p==='~'||p.slice(0,2)==='~/'))p=ST.home+p.slice(1); /* the Unix shells work ~ out themselves, where they had it */
  return dots(p.charAt(0)==='/'?[]:parts(ST.cwd),p);
}
function dots(s,p){parts(p).forEach(function(x){if(x==='..')s.pop();else if(x!=='.')s.push(x)});return '/'+s.join('/')} /* p's names onto s, with . and .. worked out */
function pathOf(n){var s=[];while(n!==ROOT){s.unshift(n.name);n=n.parent}return '/'+s.join('/')} /* a node in the tree; ownPath for one that may have been taken out of it */
function find(p,exact,locks,nofollow,hops){ /* node or null; nobody gets through a locked folder, nor one whose mode keeps them from searching it.
                           exact (for building the tree): locks ignored, unless locks. A name is only that name: cat photo01 does not
                           find photo01.pic (the machines with default extensions, DOS, CP/M, VMS, TOPS-20, add them themselves). A symbolic link on the way is
                           followed (namei), from the folder it is in; the last name's too, unless nofollow (lstat). Too many: ELOOP */
  if(p===''&&PH.debian)return null; /* Linux: an empty name is no file at all (ENOENT); elsewhere it stays the directory one is in */
  var s=parts(norm(p)),n=ROOT;
  for(var i=0;i<s.length;i++){
    if(n.type!=='d'||((n.prot||!may(n,'x'))&&(!exact||locks)))return null;
    var k=has(n.kids,s[i])?n.kids[s[i]]:null;
    if(!k)return null;
    if(k.type==='s'&&(i<s.length-1||!nofollow)){
      if((hops||0)>=(PROFILE.bash?40:8))return null; /* Linux's MAXSYMLINKS 40, 4.3BSD's 8 */
      var to=(k.sym.charAt(0)==='/'?k.sym:'/'+s.slice(0,i).join('/')+'/'+k.sym)+(i<s.length-1?'/'+s.slice(i+1).join('/'):'');
      return find(to,exact,locks,nofollow,(hops||0)+1);
    }
    n=k;
  }
  return n;
}
function modeLets(m,n,bit){ /* does mode m give who is logged in r, w or x: the owner's bits for the owner, everyone else's for the rest (an S or T is no x) */
  var c=m.charAt((n.owner===ST.user?1:7)+'rwx'.indexOf(bit));
  return c!=='-'&&c!=='S'&&c!=='T';
}
function may(n,bit){ /* does the mode let who is logged in r, w or x it (Unix); root may */
  return !OWNED||!n.mode||isRoot()||modeLets(n.mode,n,bit);
}
function shut(p){ /* is the way to p barred, as namei finds it before it looks for the name: a locked folder, or one who is logged in may not search */
  var s=parts(norm(p)),n=ROOT;
  for(var i=0;i<s.length;i++){
    if(n.type!=='d')return false;
    if(n.prot||!may(n,'x'))return true;
    if(i===s.length-1||!has(n.kids,s[i]))return false;
    n=n.kids[s[i]];
    if(n.type==='s'&&!(n=find('/'+s.slice(0,i+1).join('/'),true)))return false;
  }
  return false;
}
function whyNot(p,plain){ /* why stat(p) failed: a locked folder on the way, a file used as a folder, or nothing there. plain: the first or the last only, as the commands that look no further word it */
  if(shut(p))return 'Permission denied';
  if(plain)return 'No such file or directory';
  var s=norm(p).split('/').filter(Boolean);
  for(var i=1;i<s.length;i++){var n=find('/'+s.slice(0,i).join('/'));if(!n)break;if(n.type!=='d')return 'Not a directory'}
  return /\/$/.test(p)&&find(p)?'Not a directory':'No such file or directory';
}
function named(p){return find(p,true,true)} /* what a program opens by its full name: not through a locked folder either */
function textOf(n){ /* open: no newline at its end. raw: the file's bytes as a program wrote them, which are its lines exactly */
  if(typeof n.raw==='string'){var R=splitLines(n.raw);R.raw=true;return R}
  var B=body(n)||[],X=B.map(function(l){return lineOf(l)[0]}),raw=B.raw||X.some(function(x){return isData(x)}); /* with no line of data, strip() is plain() for each */
  var T=X.map(function(x){return raw?String(x):plain(x)});T.open=!!B.open&&T.length>0;if(raw)T.raw=true;return T;
}
function joinLines(L){return L.length?L.join('\n')+(L.open?'':'\n'):''} /* lines as one stream of bytes: each with its newline, but for an open last one */
function splitLines(s){var R=s.split('\n');if(R[R.length-1]==='')R.pop();else R.open=true;return R} /* joinLines undone: a stream's lines, open when it does not end with a newline */
function shQuote(w){return /^[\w\/.,:=+%@-]+$/.test(w)?w:"'"+w.replace(/'/g,"'\\''")+"'"} /* a word as sh reads it back: in ' ' unless it needs none */
function detab(l){var o='';for(var i=0;i<l.length;i++){var c=l.charAt(i);o+=c==='\t'?' '.repeat(ttTab(o.length)):c}return o} /* a line's tabs as XTABS sends them: spaces to each eighth column */
function fileBytes(n){return typeof n.raw==='string'?n.raw:joinLines(textOf(n))} /* a file's contents as read(2) gives them; raw: what ed wrote with a key, its bytes as they are */
function progOf(n){return n.prog||n.name} /* the program a file holds: its own name, or the one it was copied from */
function isScript(n){return n.type==='f'&&/x/.test(n.mode||'')&&n.body}
function dirOf(abs){return abs.slice(0,abs.lastIndexOf('/'))||'/'}
function nameOf(p){return p.replace(/\/+$/,'').split('/').pop()} /* the last name in a path, a / after it or not */
function unlink(abs){unkid(find(dirOf(abs),true),abs.split('/').pop())} /* the name abs (a symbolic link's own) goes from its folder */
function unkid(d,k){if(!d||!d.kids||!has(d.kids,k))return;delete d.kids[k];(d.gone||(d.gone=[])).push({k:k,s:++NSEQ})} /* the name k goes from folder d, noted for diskNames */
/* 4.3BSD's directories as its disk keeps them (ufs_namei.c direnter, dirremove): entries in 512-byte blocks, each 8 bytes and its name
   with its NUL rounded up to 4. A new name goes after the first entry with that much room to spare (or in a block's empty first entry),
   else in a new block; a name removed gives its room to the entry before it in its block, or leaves the block's first entry empty.
   ls -f lists them in that order. What the tape put there goes in the order the machine gives (PH.diskOrder: path to names), what
   has been made since in turn, as it was made and removed */
function dsize(k){return 8+((k.length+4)&~3)}
function diskAdd(E,k){
  var need=dsize(k);
  for(var i=0;i<E.length;i++){
    var e=E[i],used=e.k===null?0:dsize(e.k);
    if(e.len-used<need)continue;
    if(e.k===null)e.k=k;else{E.splice(i+1,0,{k:k,len:e.len-used});e.len=used}
    return;
  }
  E.push({k:k,len:512});
}
function diskDel(E,k){
  for(var i=0,off=0;i<E.length;off+=E[i].len,i++){
    if(E[i].k!==k)continue;
    if(off%512===0)E[i].k=null;else{E[i-1].len+=E[i].len;E.splice(i,1)}
    return;
  }
}
function diskNames(n){ /* the names in folder n, . and .. first, in the order its directory has them */
  var D=n.disk;
  if(!D){
    var tape=((PH.diskOrder||{})[pathOf(n)]||'').split(' '),TI=new Map(),at=function(k){return TI.has(k)?TI.get(k):tape.length};
    tape.forEach(function(k,i){if(!TI.has(k))TI.set(k,i)});
    D=n.disk={e:[],seen:BOOTSEQ};
    ['.','..'].concat(Object.keys(n.kids).filter(function(k){return n.kids[k].seq<=BOOTSEQ}).sort(function(x,y){return at(x)-at(y)||n.kids[x].seq-n.kids[y].seq})).forEach(function(k){diskAdd(D.e,k)});
  }
  var ev=(n.gone||[]).filter(function(g){return g.s>D.seen});
  Object.keys(n.kids).forEach(function(k){if(n.kids[k].seq>D.seen)ev.push({k:k,s:n.kids[k].seq,add:true})});
  var have=new Set(D.e.map(function(e){return e.k})); /* the names the directory holds now */
  ev.sort(function(x,y){return x.s-y.s}).forEach(function(e){if(e.add){if(!have.has(e.k)){diskAdd(D.e,e.k);have.add(e.k)}}else if(!has(n.kids,e.k)){diskDel(D.e,e.k);have.delete(e.k)}});
  D.seen=NSEQ;n.gone=[];
  D.e.filter(function(e){return e.k!==null&&e.k!=='.'&&e.k!=='..'&&!has(n.kids,e.k)}).forEach(function(e){diskDel(D.e,e.k);have.delete(e.k)}); /* gone some other way */
  Object.keys(n.kids).sort().forEach(function(k){if(!have.has(k)){diskAdd(D.e,k);have.add(k)}}); /* a second name (ln) for something older */
  return D.e.filter(function(e){return e.k!==null}).map(function(e){return e.k});
}
function symlink(at,to,mode){put(at,'s',{sym:to,owner:ST.user,date:now(),mode:mode,size:to.length})} /* a symbolic link at at to to, its mode as the system makes them */
function sys(p,type,o){return put(p,type,Object.assign({owner:'root',date:SD},o))} /* a file of the system's own */
function hash(s,mod){var h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))%mod;return h}
function programs(of){ /* a program file for each command that has a path: of(dir,hash) gives its owner and size */
  Object.keys(PATHS).sort().forEach(function(b){
    var dir=PATHS[b];
    sys(dir+'/'+b,'f',of(dir,hash(b,7919)));
  });
}
function chunk(a,n){var o=[];for(var i=0;i<a.length;i+=n)o.push(a.slice(i,i+n));return o} /* into rows of n */
var GLOBRE=new Map(); /* the patterns made so far, by pattern, flags and grammar (brk reads csh's or not); a RegExp without g keeps no state */
function globRe(p,flags){ /* a file name pattern, or case's: * ? and [...] as the shell has them; a backslash is itself */
  var key=(SS.CSH?'c':'s')+(flags||'')+'\u0000'+p,re=GLOBRE.get(key);
  if(re)return re;
  if(GLOBRE.size>=500)GLOBRE.clear();
  re=globRe0(p,flags);GLOBRE.set(key,re);return re;
}
function globRe0(p,flags){
  var o='',b;
  for(var i=0;i<p.length;i++){
    var c=p.charAt(i);
    if(c==='*')o+='.*';
    else if(c==='?')o+='.';
    else if(c==='['&&(b=brk(p,i,false))){o+=b.src;i=b.end}
    else o+=c.replace(/[.+^${}()|\\[\]\/]/g,'\\$&');
  }
  return safeRe('^'+o+'$',flags); /* safeRe: *a*a*a*a*b against a long word cannot freeze the page */
}
var POSIXCL={alpha:'a-zA-Z',digit:'0-9',alnum:'a-zA-Z0-9',upper:'A-Z',lower:'a-z',space:' \\t\\n\\r\\f\\v',blank:' \\t',punct:'!-\\/:-@\\[-`{-~',xdigit:'0-9A-Fa-f',word:'\\w',cntrl:'\\x00-\\x1f\\x7f',print:' -~',graph:'!-~'};
function brk(p,i,bs){ /* the [...] at p[i] as a RegExp: {src, end: where its ] is}, or null when nothing closes it and the [ is itself. bash: a ! or ^
  first takes what is not in it, a ] first (after that) is one of the set, and [:class:]; bs: \x is x. System V's sh: the ! too. V7's sh and 4.3BSD's
  csh (gmatch, Gmatch): no negation, and a ] first ends it. A range that ends before it starts, as z-a, holds nothing */
  var bash=!!PROFILE.bash,j=i+1,neg=false,o='',m;
  function esc(x){return x.replace(/[\\\]\[^-]/g,'\\$&')}
  if(p.charAt(j)==='!'&&(bash||!SS.CSH&&PROFILE.sysv)||bash&&p.charAt(j)==='^'){neg=true;j++}
  for(var first=true;j<p.length;j++,first=false){
    var c=p.charAt(j);
    if(c===']'&&!(first&&bash))return {src:neg?'[^'+o+']':o?'['+o+']':'(?!)',end:j};
    if(bash&&c==='['&&(m=/^\[:(\w+):\]/.exec(p.slice(j)))){o+=has(POSIXCL,m[1])?POSIXCL[m[1]]:'';j+=m[0].length-1;continue} /* has: [:constructor:] is no class */
    if(bs&&c==='\\'&&j+1<p.length)c=p.charAt(++j);
    if(p.charAt(j+1)==='-'&&j+2<p.length&&p.charAt(j+2)!==']'){
      var hi=p.charAt(j+2);j+=2;
      if(bs&&hi==='\\'&&j+1<p.length)hi=p.charAt(++j);
      if(c<=hi)o+=esc(c)+'-'+esc(hi);
      continue;
    }
    o+=esc(c);
  }
  return null;
}
function isRoot(){return !!SS.RP&&PROFILE.fold(ST.user)===PROFILE.fold(PROFILE.rootName)} /* the super-user now, not someone su'd to from root */
var ATTRS=PROFILE.dos&&!PROFILE.dcl; /* DOS and CP/M: no owners, only a read-only attribute, which anyone may clear */
var OWNED=!PROFILE.noUnix&&!PROFILE.dos; /* the Unix machines: a folder takes what its owner and its mode allow */
var IMM=OWNED&&!!PROFILE.immutable; /* Debian: ro is the immutable attribute (chattr +i), which stops root too */
function mayAlter(n){ /* may who is logged in change, replace or remove this file? root may, but not an immutable one; on DOS and CP/M,
  a file without the read-only attribute; elsewhere, their own, or one anyone may write. The site's files and the system's are someone else's */
  if(!n||n.dev)return true;
  if(IMM&&n.ro)return false;
  if(isRoot())return true;
  if(ATTRS)return !n.ro;
  return n.owner===ST.user||modeOf(n).charAt(8)==='w';
}
function mayWrite(n){ /* may who is logged in open this file to write to it? On Unix, the w bit its mode has for them (the owner's for the owner,
  everyone else's for the rest): an owner's mode 444 stops them too, until they chmod it. Root may, but not an immutable one. Elsewhere, mayAlter */
  if(!OWNED||!n||n.dev)return mayAlter(n);
  if(IMM&&n.ro)return false;
  return isRoot()||modeLets(modeOf(n),n,'w');
}
function unwritable(n){return n.type==='f'&&!n.prot&&!n.dev&&!mayWrite(n)} /* a plain file there that who is logged in may not open to write */
function access(n,bit){ /* access(2), as test -r, -w and -x ask it: what the readers (may), the writers (mayWrite) and exec allow who is logged in.
  Root reads and writes anything but an immutable file, and may run a file with an x bit anywhere in its mode, and search any folder */
  if(!n||n.prot)return false;
  if(bit==='w')return mayWrite(n);
  if(isRoot()||!OWNED)return bit==='r'||n.type==='d'||/x/.test(modeOf(n));
  return modeLets(modeOf(n),n,bit);
}
function isImmutable(n){return IMM&&!!n.ro} /* does this file carry Linux's immutable attribute */
function immutable(abs,write){ /* is it Linux's immutable attribute that stops a change to abs: on the file, or on the folder it is in.
  write: only writing to it, which a folder's attribute stops only for a file not there yet (it guards the folder's names, not their files) */
  if(!IMM)return false;
  var dir=find(dirOf(abs),true),key=abs.slice(abs.lastIndexOf('/')+1);
  var ex=abs!==norm(abs)?find(abs,true):dir&&dir.type==='d'&&has(dir.kids,key)?dir.kids[key]:null; /* the entry in its folder, unless abs has . or .. in it */
  if(write&&ex&&ex!==ROOT)return !!ex.ro;
  return !!(ex&&ex!==ROOT&&ex.ro||dir&&dir.ro);
}
function notPermitted(who,x,to){ /* EPERM, in the words of GNU's tools and bash: what the immutable attribute gets */
  var q="'"+x+"'",t="'"+to+"'",W={mv:'cannot move '+q+' to '+t,cp:'cannot create regular file '+q,touch:'cannot touch '+q,chmod:'changing permissions of '+q,
    rmdir:'failed to remove '+q,mkdir:'cannot create directory '+q,rm:'cannot remove '+q,ln:'failed to create hard link '+q+' => '+t};
  typeLine((who||'bash')+': '+(has(W,who)?W[who]:x)+': Operation not permitted','err');
}
function canWrite(abs){ /* your home folder, or a folder anyone may write in; nothing else, and nothing locked or someone else's */
  var up=dirOf(abs),dir=find(up),ex=find(abs,true,false,true);
  if(ex&&ex!==ROOT&&!mayAlter(ex)&&ex.parent===dir&&ex.name===abs.slice(abs.lastIndexOf('/')+1))return false; /* only its own name: a link the visitor made to it is theirs to remove or rename; writing through it is writeFile's to refuse */
  return mayPut(up,dir);
}
function mayChmod(n,p){return OWNED?isRoot()||n.owner===ST.user&&named(norm(p))===n:canWrite(pathOf(n))} /* chmod(2) on Unix: the file's owner, or root (EPERM else; its folder does not count, but a locked one on the way, p, keeps it from being reached); elsewhere, what canWrite allows */
function mayPut(up,dir){ /* the folder part of canWrite (dir: the folder up names): what writeFile asks, once it has seen to the file itself */
  if(!dir||dir.type!=='d'||dir.prot||IMM&&dir.ro)return false;
  var at=pathOf(dir);
  if(find(up,true)!==dir)return false; /* find's cat photo01 finds photo01.pic is not for making files; a folder reached by a link (Debian's /bin) is */
  if(isRoot()||/^drwxrwxrw[xt]$/.test(dir.mode||'')||ST.home==='/'||at===ST.home)return true;
  return OWNED?dir.owner===ST.user&&modeOf(dir).charAt(2)==='w'&&may(dir,'x'):at.indexOf(ST.home+'/')===0; /* Unix: a folder of yours you may write in, so not the site owner's (dr-xr-xr-x); elsewhere, anything in the home */
}
function old0raw(ex,append){return ex&&append&&typeof ex.raw==='string'} /* appending to a file of bytes keeps it one */
var DISK=4194304; /* the most a file may hold, in bytes: cat f >> f in a loop fills the disk, not the browser */
function writeFile(p,lines,append,hop){ /* false if it cannot be written */
  if(p===''&&PH.debian)return false; /* Linux: an empty name is no file at all (ENOENT) */
  var abs=norm(p),ex=find(abs,true),l=!ex&&find(abs,true,false,true);
  if(l&&l.type==='s')return (hop||0)<8&&writeFile(l.sym.charAt(0)==='/'?l.sym:dirOf(abs)+'/'+l.sym,lines,append,(hop||0)+1); /* a link to nothing: open(2) makes what it names */
  if(ex&&ex.dev&&ex.disk&&PROFILE.destroy&&PH.wreck.disk){ /* a disk, on a machine that can be wrecked: what its mode lets write onto it goes onto it (nothing, for > alone) */
    if(!may(ex,'w'))return false;
    if(lines.length)PH.wreck.disk(ex,abs,lines);
    return true;
  }
  if(ex&&ex.dev)return !ex.prot; /* /dev/null and friends swallow it */
  if(ex&&(ex.type==='d'||ex.prot||ex.parent.prot||!mayWrite(ex))||(ex&&OWNED?named(abs)!==ex:!mayPut(dirOf(abs),find(dirOf(abs)))))return false; /* on Unix a file that is there (and reached through no locked folder) takes what the file allows; its folder counts only for making one */
  var raw=!!lines.raw||!!old0raw(ex,append)||lines.some(function(l){return isData(lineOf(l)[0])}); /* bytes: the file holds them as they are (n.raw) */
  var old=ex&&append?textOf(ex):[],L=old.open&&lines.length?old.slice(0,-1).concat([old[old.length-1]+strip(lineOf(lines[0])[0],raw)],lines.slice(1)):old.concat(lines); /* after a last line with no newline, what comes goes on in it */
  L.open=lines.length?!!lines.open:old.open;
  if(bsize(L)>DISK){ /* what fits goes in, and the rest is lost, the way a full disk did it */
    for(var i=0,n=0;n+lineOf(L[i])[0].length+1<=DISK;i++)n+=lineOf(L[i])[0].length+1;
    L=L.slice(0,i);L.open=false;
    sayFull(undefined,abs);
  }
  if(!ex)ex=put(abs,'f',{body:L,owner:ST.user,date:now(),mode:newMode('f')});
  else{ex.body=L;ex.size=0;ex.date=now();delete ex.raw} /* raw: the bytes an encrypting ed wrote (unix/ed.js), no longer them */
  if(raw){var RL=L.map(function(l){return lineOf(l)[0]});RL.open=L.open;ex.raw=joinLines(RL);ex.body=RL} /* data: its bytes, read back as they were written */
  WROTE.set(ex,{by:SS.CURRENT,at:++WROTE.n,path:abs}); /* who wrote it last: the disk-full message names them */
  if(B43&&lines.length&&!isRoot()&&ex.mode&&/[sS]/.test(ex.mode.charAt(3)+ex.mode.charAt(6)))ex.mode=modeText(modeBits(ex.mode)&~3072); /* 4.3BSD's rwip(): a write by anyone but root takes off the set-user-ID and set-group-ID bits (sys_inode.c) */
  return true;
}
function newMode(type){ /* what creat(2) and mkdir make on V7: 0666 or 0777 less the umask (undefined elsewhere: modeOf's own) */
  if(!V7M&&!B43&&!IRX&&!PROFILE.bash)return undefined; /* 4.3BSD's and IRIX's: the umask its csh and sh set, 022 at login; Debian's, the umask bash has (the machine sets it) */
  return modeText((type==='d'?511:438)&~V7.umask,type==='d'?'d':'-');
}
var WROTE=new WeakMap();WROTE.n=0;
function diskFull(by,path){ /* the lines a write that did not fit gets. by: the program whose write it was (else the command now); path: the file */
  if(by===undefined)by=SS.CURRENT;
  if(PROFILE.diskFull)return PROFILE.diskFull; /* the machine's or site's "disk full:" (each DCL and DOS-style machine sets its own) */
  var nm=path?(path.indexOf(ST.cwd+'/')===0&&ST.cwd!=='/'?path.slice(ST.cwd.length+1):path):''; /* the name as typed, near enough: from here, or from / */
  var own=PH.diskFull&&PH.diskFull(by,nm,path); /* the machine's own words for it (PH.diskFull(program, name, path): the lines, or nothing for these below) */
  if(typeof own==='string')return own;
  return PROFILE.perror||PROFILE.csh?(by?by+': ':'')+'write error: No space left on device':'no space on dev 6/0'; /* V7's kernel (prdev): root on hp0, block major 6 in conf/c.c */
}
function efsDir(N){ /* IRIX's EFS directory (sys/fs/efs_dir.h, as Linux's fs/efs/efs.h reads it): 512-byte blocks, each a 2-byte magic 0xBEEF,
                       firstused and the count of slots, a byte each, then a byte for each slot (its entry's offset over 2); the entries
                       packed down from the block's end, each a 4-byte inode (big-endian), a length byte and the name, to an even length.
                       The blocks, each [names] */
  var B=[[]],used=4;
  N.forEach(function(nm){
    var sz=1+(5+nm.length+1&~1);
    if(used+sz>512){B.push([]);used=4}
    B[B.length-1].push(nm);used+=sz;
  });
  return B;
}
function sayFull(by,path){diskFull(by,path).split('\n').forEach(function(l){typeLine(l,'err')})}
function bsize(L,raw){ /* a file's size: a byte a character, or the machine's own reckoning of its bytes when it has one (Debian's: UTF-8).
                          V7, 4.3BSD and IRIX: a character past ASCII is the bytes of its UTF-8, as the terminal sent them and wc -c counts
                          them; raw: what a program wrote as bytes, a character each */
  var B=PH.debian&&PH.debian.bytesOf,u=!raw&&(V7M||B43||IRX),wide=false,strs=true,n=0;
  for(var i=0;i<L.length;i++){
    var l=L[i],t=lineOf(l)[0];
    if(typeof l!=='string')strs=false;
    n+=t.length+1;
    if(/[^\x00-\x7f]/.test(t)){if(typeof l==='string')wide=true;if(u)n+=utf8Len(t)-t.length}
  }
  if(B&&wide&&strs)return B(L).length;
  return n-(L.open&&L.length?1:0);
}
function utf8Len(s){var n=0;for(var i=0;i<s.length;i++){var c=s.charCodeAt(i);if(c<128)n++;else if(c<2048)n+=2;else if(c>=0xd800&&c<0xdc00&&i+1<s.length&&/[\udc00-\udfff]/.test(s.charAt(i+1))){n+=4;i++}else n+=3}return n} /* a lone half of a pair: U+FFFD's three */
function body(n){return typeof n.body==='function'?n.body():n.body}
function fsize(n){
  if(n.type==='d'){
    if(IRX)return 512*efsDir(['.','..'].concat(Object.keys(n.kids))).length; /* EFS: whole 512-byte directory blocks */
    if(!B43)return 16*(Object.keys(n.kids).length+2); /* V7's: a 16-byte slot for each name, . and .. too */
    var b=['.','..'].concat(Object.keys(n.kids)).reduce(function(t,k){return t+8+((k.length+4)&~3)},0); /* 4.3BSD's file system (dir.h DIRSIZ): 8 bytes and the name, to a multiple of 4, in whole 512-byte blocks (DIRBLKSIZ) */
    return 512*Math.ceil(b/512);
  }
  if(n.dev)return 0;
  return n.size||(n.body?bsize(body(n),!!n.raw):0);
}
function modeOf(n){
  if(n.mode)return n.mode;
  if(n.type==='d')return n.prot?'drwx------':'drwxr-xr-x';
  return n.prot?'-rw-------':n.bin?'-rwxr-xr-x':'-rw-r--r--';
}
function octMode(n){return modeBits(modeOf(n)).toString(8)} /* a file's mode as an octal number, as %o prints st_mode's permission bits: 444, 4755 */
function modeBits(m){ /* a mode string's permission bits, set-id and sticky ones too: -rwsr-xr-x is 04755 */
  var v=0;
  for(var i=1;i<10;i++)if(!/[-ST]/.test(m.charAt(i)))v|=1<<(9-i);
  if(/[sS]/.test(m.charAt(3)))v|=2048;if(/[sS]/.test(m.charAt(6)))v|=1024;if(/[tT]/.test(m.charAt(9)))v|=512;
  return v;
}
function modeText(m,t){ /* permission bits as ls shows them, after the type letter t ('-' when none): 04755 is -rwsr-xr-x */
  var r='rwxrwxrwx',o=[t||'-'];
  for(var i=0;i<9;i++)o.push(m&(256>>i)?r.charAt(i):'-');
  if(m&2048)o[3]=o[3]==='x'?'s':'S';if(m&1024)o[6]=o[6]==='x'?'s':'S';if(m&512)o[9]=o[9]==='x'?'t':'T';
  return o.join('');
}
function links(n){return n.type!=='d'?1:2+Object.keys(n.kids).filter(function(k){return n.kids[k].type==='d'}).length}
function colonRows(p){var f=find(p,true);return f&&f.type==='f'?textOf(f).map(function(l){return l.split(':')}):[]} /* a file of colon-separated fields, /etc/passwd or /etc/group, line by line */
function passwd(u,n){return colonRows('/etc/passwd').filter(function(x){return x[0]===u&&x.length>(n||5)})[0]||null} /* u's /etc/passwd entry, the first with more than n (5) fields */
function pwnam(u){return colonRows('/etc/passwd').filter(function(r){return r[0]===u})[0]||null} /* getpwnam(3): the first /etc/passwd line for u, as its fields */
function grnam(g){return colonRows('/etc/group').filter(function(r){return r[0]===g})[0]||null} /* getgrnam(3): the first /etc/group line for g */
function uidOf(n){var r=pwnam(n.owner);return r?+r[2]:/^\d+$/.test(n.owner)?+n.owner:0} /* a file's owner as a number: its /etc/passwd uid, the number itself, else 0 */
function svRow(name,n,o){ /* IRIX's ls -l (SVR3.1's ls.c pentry()): the mode, %4d links, %-9.9s the owner and %-9.9s the group (-o the owner only, -g the group
                              only, -n their numbers), %7ld the size (a device's %3d,%3d), the date, the name. The group is the owner's in /etc/passwd */
  o=o||{own:true,grp:true};
  var k=n.owner+'\0'+n.gid,id=o.ids&&o.ids.get(k); /* ids: one ls's lookups, made once for each owner and group */
  if(!id){
    var pw=pwnam(n.owner),gid=n.gid!==undefined?String(n.gid):pw?pw[3]:'0',gr=colonRows('/etc/group').filter(function(r){return r[2]===gid})[0];
    id={uid:pw?pw[2]:'0',gid:gid,gn:gr?gr[0]:gid};if(o.ids)o.ids.set(k,id);
  }
  var own=o.num?id.uid:n.owner,grp=o.num?id.gid:id.gn;
  var sz=n.dev?String(n.dev[0]).padStart(3)+','+String(n.dev[1]).padStart(3):String(fsize(n)).padStart(7);
  return [modeOf(n)+String(links(n)).padStart(4)+' '+(o.own?String(own).slice(0,9).padEnd(9):'')+(o.grp?String(grp).slice(0,9).padEnd(9):'')+sz+' '+lsdate(n.date)+' '+name+(n.type==='s'?' -> '+n.sym:''),n.prot?'dim':''];
}
function longRow(name,n,grp){ /* grp: 4.3BSD's ls -g, the group after the owner (%-9.9s) */
  if(IRX)return svRow(name,n,grp&&typeof grp==='object'?grp:null);
  var O=PROFILE.lsOwner,Z=PROFILE.lsSize; /* widths differ by system: 6 and 7 on V7, 9 and 8 on 4.3BSD (ls.c's %-9.9s and %8ld; its devices %3d,%4d) */
  var sz=n.dev?(String(n.dev[0]).padStart(3)+','+String(n.dev[1]).padStart(B43?4:3)).padStart(Z):String(fsize(n)).padStart(Z);
  return [modeOf(n)+(PROFILE.lsTight?'':' ')+String(links(n)).padStart(2)+' '+n.owner.slice(0,O).padEnd(O)+(grp!==undefined?String(grp).slice(0,9).padEnd(9):'')+sz+' '+lsdate(n.date)+' '+name+(n.type==='s'?' -> '+n.sym:''),n.prot?'dim':''];
}
function row(l,v){var d=Math.max(2,20-l.length);return l+' \u0003'+'.'.repeat(d)+'\u0004 '+v} /* dot leader squeezes on narrow glass */

/* ---------- commands: the machine's (Phosphor.command), text commands from the content ---------- */
var CMDS=Object.create(null),PATHS=Object.create(null),NOH=Object.create(null),HELP=[],STUB=Object.create(null); /* STUB: the names whose definition is a Phosphor.later stub (a machine may wrap the entry, or the definition's run) */
var MAN=Object.create(null);
function page(names,what,syn,desc,bugs,sec){
  var F=function(L){return (L||[]).map(function(l){return Array.isArray(l)?[PROFILE.fill(l[0])].concat(l.slice(1)):PROFILE.fill(l)})};
  var p={names:names.join(', '),what:what,syn:syn,desc:F(desc),bugs:F(bugs),sec:sec}; /* sec: the manual section, when the page names one (1 if not) */
  names.forEach(function(n){MAN[n]=p});
  return p;
}
function install(n,fn,noh,stub){ /* later definitions of the same name win */
  CMDS[n]=fn;NOH[n]=noh;delete PATHS[n];
  if(stub)STUB[n]=true;else delete STUB[n];
  HELP=HELP.filter(function(h){return h[0]!==n});
}
/* The machine's own definitions go in first, then the site's (and any other file's), so a command of the site's wins
   over the machine's; in load order within each. */
var MINE=CAT&&CAT.dir?fileOf(CAT.dir,''):null;
function machineDef(d){return !!MINE&&(d.from||'').indexOf(MINE)===0}
PH.defs.filter(machineDef).concat(PH.defs.filter(function(d){return !machineDef(d)})).forEach(function(d){
  if(typeof d.enabled==='function'&&!d.enabled(PROFILE))return; /* e.g. about, only when there is an about section */
  var names=(d.names||[]).filter(function(n){return PROFILE.off.indexOf(n)<0});
  if(!names.length||typeof d.run!=='function')return;
  names.forEach(function(n){install(n,d.run,typeof d.noHelpFlag==='function'?!!d.noHelpFlag(PROFILE):!!d.noHelpFlag,STUBS.has(d))}); /* noHelpFlag(profile): where -h is the program's own option */
  if(d.path)PATHS[names[0]]=d.path; /* where its program file shows up in the file tree */
  if(d.help&&!d.hidden)HELP.push([names[0],d.help]);
  var man=typeof d.man==='function'?d.man(PROFILE):d.man; /* a page may differ by machine: given the profile */
  if(man)page(names,man.what||'',man.syn||names[0],man.desc,man.bugs,man.sec);
});
/* A machine's text commands (== command: NAME == in its own files, such as sudo). They never take the name of a core
   command, and "commands: -name" removes them. The site's own == command: == sections are not typed at all: they are
   SET-UP's pages (f6), and the word is the machine's, as if they were not there. */
var RESERVED=[];
PH.defs.forEach(function(d){if(d.core&&d.names&&d.names[0])RESERVED.push(d.names[0])});
PROFILE.commands.forEach(function(c){
  if(c.site)return;
  var n=c.names.filter(function(x){
    return PROFILE.off.indexOf(x)<0&&RESERVED.indexOf(x)<0;
  });
  if(!n.length)return;
  var fn=function(){say(c.body)};
  n.forEach(function(x){install(x,fn,false);delete MAN[x]}); /* replaces any built-in of that name, its manual page and program file too */
  if(c.help){
    HELP.push([n[0],c.help]);
    page(n,c.help.toLowerCase(),n[0],[c.help.toLowerCase()+'.']); /* a page made from the help text */
  }
});
Object.keys(PROFILE.man).forEach(function(k){ /* == man: NAME == sections */
  if(has(MAN,k))MAN[k].desc=PROFILE.man[k];
  else page([k],'',k,PROFILE.man[k]);
});
function manPage(n){ /* body text is indented 5 with a real margin, so wrapped lines stay indented */
  var p=MAN[n],I=5;
  function at(t,hang){return [t,'',{indent:I,hang:hang||0}]}
  var L=[n.toUpperCase()+'('+(p.sec||1)+')','','NAME',at(p.names+(p.what?' - '+p.what:''),p.what?p.names.length+3:0),
    '','SYNOPSIS',at(p.syn,p.syn.indexOf(' ')+1)];
  function block(title,lines){
    if(!lines.length)return;
    L.push('',title);
    lines.forEach(function(l){
      var x=lineOf(l),t=x[0];if(!t){L.push('');return}
      var lead=t.match(/^ */)[0].length;t=t.slice(lead);
      var opt=t.match(/^(\S+ {2,})\S/)||t.match(/^(\S+(?: \S+){1,7} {3,})\S/); /* "-l   long listing ..." wraps under its text, and so does "-A, --almost-all   like -a" */
      if(opt&&opt[1].indexOf(' ')<opt[1].search(/ {2}/)&&opt[1].length>40)opt=null; /* not under a long run of words */
      L.push([t,x[1]||'',Object.assign({indent:I+lead,hang:opt?opt[1].length:0},x[2])]);
    });
  }
  block('DESCRIPTION',p.desc);block('BUGS',p.bugs);
  return L;
}

/* ---------- build the file tree ---------- */
/* ---------- programs that load when first run (Phosphor.later). Script tags, so this works from disk too. ---------- */
var LOADED={},RANH=0,RAND=0; /* hooks and programs already taken up: loads can overlap */
function loadOne(f){ /* a promise of the programs the file defines, or false */
  var src=fileOf(CAT&&CAT.dir,f);
  if(LOADED[src])return LOADED[src];
  return LOADED[src]=new Promise(function(res){
    var h=PH.hooks.length,d=PH.defs.length,el=document.createElement('script');
    function failed(){delete LOADED[src];el.remove();res(false)}
    el.src=src;el.async=false; /* not async: the files of one program run in the order they were asked for */
    el.onerror=failed;
    el.onload=function(){ /* straight after the file has run, before the next one does */
      if(!PH.seen[src]){failed();return} /* a stray ` or ${ in it, so it never got as far as saying so */
      try{
        var hs=PH.hooks.slice(Math.max(h,RANH)),ds=PH.defs.slice(Math.max(d,RAND));
        RANH=PH.hooks.length;RAND=PH.defs.length;
        var pre=BASE&&hs.length&&new Map();if(pre)tree().forEach(function(n,p){pre.set(p,sig(n))});
        hs.forEach(function(fn){fn(PH)});
        if(pre)tree().forEach(function(n,p){var a=pre.get(p);if(!a||!same(a,n)){BASE.set(p,sig(n));LAST=null}}); /* what a program brings with it is the system's, as if there at boot */
      }catch(e){failed();return}
      res(ds);
    };
    document.body.appendChild(el);
  });
}
function load(files){ /* all at once, run in order; true when every one arrived, and only then are its programs taken up.
   ^C stops the wait, not the loading: it arrives for next time */
  return new Promise(function(r){
    var W=wakeList();
    function done(ok){var i=W.indexOf(wake);if(i>=0)W.splice(i,1);r(ok)}
    function wake(){done(false)}
    W.push(wake);
    Promise.all([].concat(files).map(loadOne)).then(function(got){
      if(got.some(function(ds){return !ds})){done(false);return}
      got.forEach(function(ds){ds.forEach(function(x){ /* only what was listed, and is still: its manual page and program file are there already, and a site's command of the name stays */
        (x.names||[]).forEach(function(n){if(STUB[n]&&has(CMDS,n))CMDS[n]=x.run});
      })});
      done(true);
    });
  });
}
PH.runLater=function(files,def,a,raw,w){
  var name=def.names[0],ok;
  queue(function(){return load(files).then(function(x){ok=x})});
  queue(function(){
    var f=CMDS[name];
    if(!ok||f===def.run){typeLine(def.failed||name+': cannot execute','err');var fs=def.failedStatus||1;queue(function(){SS.STATUS=fs});return} /* failedStatus: what the machine's own failure gives (a script's exec: 127) */
    SS.CURRENT=name;
    try{f(a,raw,w)}catch(e){console.error(e);typeLine(name+': core dumped','err')}
  });
};
/* ---------- what is kept in this browser, by whom ----------
   Everything the terminal keeps is under phosphor-9/ in localStorage. The settings (SETKEYS) are the terminal's, for every
   machine. A key that starts with a machine's id (v7/files, apple2/disk) is that machine's; any other key a machine reads
   or writes (a game's save, rogue/scores) is noted in a list of that machine's own (id/keys), so the power button's reset
   can clear exactly one machine's things, or every machine's. */
var SETKEYS=['fill','effects','teletype','sound'],MID=PH.machine||'terminal',IKEY=MID+'/keys',IDX=null,RESETTING=false;
var KSUF=(function(){var d=location.pathname.replace(/[^\/]*$/,'');return d==='/'?'':':'+d})(); /* after a machine's files key: sites sharing one host keep apart by their folder */
function keyOwner(k){var f=String(k).split('/')[0];return has(PH.catalog,f)||f==='terminal'?f:null}
function keyList(id){ /* the keys noted as machine id's */
  var s=null;try{s=JSON.parse(localStorage.getItem(PFX+id+'/keys'))}catch(e){}
  return Array.isArray(s)?s.filter(function(x){return typeof x==='string'}):[];
}
function noteKey(k){
  k=String(k);
  if(RESETTING||SETKEYS.indexOf(k)>=0||keyOwner(k))return; /* RESETTING: a read after the reset writes no list back */
  if(!IDX)IDX=new Set(keyList(MID));
  if(IDX.has(k))return;
  IDX.add(k);
  try{localStorage.setItem(PFX+IKEY,JSON.stringify(Array.from(IDX)))}catch(e){}
}
function storedKeys(){ /* every key the terminal has in this browser, without the PFX */
  var L=[];
  try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf(PFX)===0)L.push(k.slice(PFX.length))}}catch(e){}
  return L;
}
function resetKeys(all,settings){ /* what a reset clears: this machine's things or every machine's, and the settings if asked */
  var mine=new Set(keyList(MID));
  return storedKeys().filter(function(k){
    if(SETKEYS.indexOf(k)>=0)return settings;
    var m=k.match(/^[^\/]+\/(?:files|damage)(:.*)?$/);
    if(m&&(m[1]||'')!==KSUF)return false; /* another site's files on the same host, in another folder */
    if(all)return true;
    var o=keyOwner(k);
    return o?o===MID:mine.has(k);
  });
}
function resetStore(all,settings){
  resetKeys(all,settings).forEach(function(k){try{localStorage.removeItem(PFX+k)}catch(e){}});
  RESETTING=true;KEEP=false; /* and nothing is saved again on the way out */
}
var GONE=Symbol('HOME unset'),ENV=Object.assign(Object.create(null),{PATH:':/bin:/usr/bin',TERM:'p9',[GONE]:false}),CSHV=Object.create(null),CSHW=Object.create(null); /* CSHV: csh's own variables, from set */
Object.assign(PH,{ /* what commands and machine hooks may use */
  profile:PROFILE,st:ST,cmds:CMDS,man:MAN,paths:PATHS,help:function(){return HELP.slice()},coarse:coarse,tapHint:TAPHINT,own:function(){return false},
  hist:function(){return SS.hist.slice()},setHist:function(L){SS.hist=L.slice(-HMAX);SS.hi=SS.hist.length}, /* a shell's history -c, -d or -s */
  setPrompt:function(f){SS.promptFn=f},readKey:readKey,oops:oops,oopsW:oopsW,tryHelp:tryHelp,shvars:CSHV,shwords:CSHW,
  /* what a game keeps between visits, in this browser only; false or null when the browser refuses. Each key a machine
     reads or writes is noted as that machine's (noteKey), so the power button's reset can clear it */
  saved:function(k){var v;try{v=JSON.parse(localStorage.getItem(PFX+k))}catch(e){return null}if(v!==null)noteKey(k);return v},
  save:function(k,v){
    if(RESETTING)return false; /* the reset has cleared the storage: nothing goes back before the reboot */
    try{
      if(v===null)localStorage.removeItem(PFX+k);
      else{localStorage.setItem(PFX+k,JSON.stringify(v));noteKey(k)}
      return true;
    }catch(e){return false}
  },
  inUse:function(p){return [ST.cwd].concat(SS.RP?(SS.RP.su?[SS.RP.cwd,SS.RP.home]:[SS.RP.home]):[]).some(function(x){return x===p||x.indexOf(p+'/')===0})},
  rootHeld:function(){return !!SS.RP},suNow:function(){return !!(SS.RP&&SS.RP.su)}, /* suNow: the shell is the one an su started */ /* root is held, by su or a root login, whoever the shell says it is now */
  relock:function(on){if(SS.RP)SS.RP.prot.forEach(function(n){n.prot=!!on})}, /* a shell root starts as someone else: root's locks back on, and off again */
  powerOff:function(lines){ /* the end: the picture collapses to a dot, and any key starts it again */
    say(lines||[]);
    queue(function(){
      return new Promise(function(){
        crtOff();
        SS.KEYS=function(){location.reload()};
      });
    });
  },
  effects:function(m){ /* auto, full or lite, remembered in this browser; none: what is in use, and why */
    if(m===undefined)return {mode:FX.mode,lite:document.documentElement.classList.contains('lite'),why:FX.why||''};
    FX.mode=m;PH.save('effects',m===PROFILE.effects?null:m);
    fxApply();fxDetect();
    return m;
  },
  fillGlass:function(on){ /* the glass fills the window; remembered in this browser */
    if(on===undefined)return document.documentElement.classList.contains('fill');
    document.documentElement.classList.toggle('fill',on);
    PH.save('fill',on?true:null);
    window.dispatchEvent(new Event('resize')); /* the glass changed size: everything re-fits */
    return on;
  },
  /* the terminal's own pages, as SET-UP shows them */
  helpLines:function(){
    var H=HELP.slice(),man=has(CMDS,'man');
    H.sort(function(a,b){return a[0].toLowerCase()<b[0].toLowerCase()?-1:1}); /* alphabetical */
    function rows(L){return suKeyRows(L,true)}
    var P6=suPages(); /* and the site's own pages, which are not typed */
    return ['commands:'].concat(rows(H),
      man?['',['man name for details, or name '+(PROFILE.bash?'--help':'-h')+'.','dim']]:[],
      P6.length?['',"the site's own pages (f6"+(P6.length>1?', more for the next':'')+'):']:[],
      rows(P6.map(function(c){return [c.names[0],c.help]})));
  },
  mailLines:function(){ /* the letter is the whole == mail == section; the engine only adds the From line */
    if(!PROFILE.mail.length)return ['No mail.'];
    return ['From '+ST.owner+' '+dateLine(mailSent()),''].concat(PROFILE.mail);
  },
  sourceLines:function(){
    var url=PROFILE.source||PH.upstream;
    return ['this terminal is free software (gnu agpl v3 or later).','the source is at:',[url,'',{href:url}]]
      .concat(PROFILE.live?[]:[['you will need a modem from the future.','dim']]); /* not on a machine of today (Debian), which has the network it needs */
  },
  /* What SET-UP's CONNECT offers: the machines "machines:" lists (none when it is unset), oldest first, each {id, name, year, current}. A machine or
     site file may set Phosphor.connectOffer = function(list){ ... return list } to change it: add, drop or reorder entries,
     give one a note (shown after its year) or its own go() (what choosing it does, even for the one on now; the usual one reloads this page with
     ?machine=id), or add lines that are not machines, {text, href}, shown dim (a link when href is set). */
  connectList:function(){
    var L=PH.offered.map(function(id){var m=PH.catalog[id]||{};return {id:id,name:m.name||'',year:m.year||'',current:id===PH.machine}});
    if(typeof PH.connectOffer==='function'){
      try{var r=PH.connectOffer(L.slice());if(Array.isArray(r))L=r}
      catch(e){console.error(e)}
    }
    return L.filter(function(x){return x&&typeof x==='object'});
  },
  connectTo:function(id){var q=new URLSearchParams(location.search);q.set('machine',id);location.search=q.toString()}, /* a cold start on that machine */
  reboot:function(){location.reload()}, /* the power button's quick press: a reload, which keeps what is saved */
  setupButton:function(on){ /* false hides the SET-UP button (the bezel's and the soft-key row's), true shows it again */
    document.documentElement.classList.toggle('nosetup',on===false);
    if(on===false&&SU)suClose(true);
  },
  resetMenu:function(on){NOHOLD=on===false}, /* false: holding the power button opens no reset menu (a quick press still restarts); true: it does again */
  columns:function(){return cols()},inColumns:inColumns,fullscreen:fullscreen,program:program,ask:ask,sys:sys,hash:hash,ino:function(nm){return hash(nm,9973)+2},programs:programs,chunk:chunk,joinLast:function(){queue(function(){var l=out.lastElementChild;if(l)SS.OPEN=l})}, /* in turn: what is typed next goes on in the glass's last line (after a prompt that ^D, which the tty does not echo, answered) */
  dirOf:dirOf,nameOf:nameOf,unlink:unlink,unkid:unkid,diskNames:diskNames,renamed:function(n){n.seq=++NSEQ},
  symlink:symlink,colonRows:colonRows,passwd:passwd,pwnam:pwnam,grnam:grnam,uidOf:uidOf,
  envRows:function(){return Object.keys(PH.env).sort().map(function(k){return k+'='+PH.env[k]})},
  piped:function(){return !!SS.SINK},errTty:function(){return !SS.ERRSINK||SS.ERRSINK===GLASS}, /* whether the command's error output goes to the terminal (not 2>file, nor 2>&1 into a pipe or file) */
  pipeGone:function(){return !!(SS.SINK&&SS.SINK.broke)},
  bre:bre,safeRe:safeRe,INT:INT,
  fold:PROFILE.fold,stdin:function(){return SS.STDIN},input:input,zeroDev:zeroDev,zeroFlow:zeroFlow,readLine:readLine,endRead:endRead,text:textOf,bytes:fileBytes,joined:joinLines,lines:splitLines,detab:detab,shQuote:shQuote,canWrite:canWrite,mayAlter:mayAlter,mayChmod:mayChmod,mayPut:function(dir){return mayPut(pathOf(dir),dir)},isImmutable:isImmutable,immutable:immutable,notPermitted:notPermitted,writeFile:writeFile,
  lastStatus:function(){return SS.PREV},globRe:globRe,inScript:function(){return SS.SCRIPTS>0},
  baud:function(b){if(b!==undefined)BAUD=b;return BAUD},teletype:function(){return TELE.on?TELE:null}, /* the Teletype Model 33's line: lcase, speed */
  teletypeMode:function(on){ /* the teletype command: null where it is not offered; on or off, remembered in this browser */
    if(!TELE.ok)return null;
    if(on!==undefined){TELE.on=!!on;ttGetty();TELE.free=0;PH.save('teletype',on?true:null)}
    return TELE.on;
  },
  env:ENV,v7:V7M||B43?V7:null,newMode:newMode,umask:function(m){if(m!==undefined)V7.umask=m;return V7.umask},isRoot:isRoot,statusNow:function(){return SS.STATUS},links:links,
  deadline:deadline,inEval:function(d){SS.DEVAL=Math.max(0,SS.DEVAL+d)},
  aliases:PROFILE.aliases.slice(),setAlias:setAlias,unquote:unquote,has:has,lineOf:lineOf,kMark:kMark,
  say:say,typeLine:typeLine,pause:pause,queue:queue,aside:aside,asideNow:function(){return !!SS.ASIDE},typed:function(){return kb?kb.value:''},sleep:sleep,click:click,load:load,
  sound:function(on){if(on===undefined)return SND.clicks;if(on&&!actx())return false;SND.clicks=!!on;PH.save('sound',SND.clicks===PROFILE.sound?null:SND.clicks);return true}, /* remembered in this browser */
  find:find,named:named,may:may,mayWrite:mayWrite,unwritable:unwritable,access:access,octMode:octMode,modeBits:modeBits,modeText:modeText,unread:unread,shut:shut,why:whyNot,modeOf:modeOf,norm:norm,put:put,pathOf:pathOf,body:body,fsize:fsize,efsDir:efsDir,afterPrompt:afterPrompt,longRow:longRow,
  root:ROOT,fileDate:FD,systemDate:SD,
  ctime:ctime,dateLine:dateLine,short:short,now:now,p2:p2,days:DAYS,months:MONS,zoneNum:zoneNum,mailSent:mailSent,tz:tz,row:row,manPage:manPage,fill:PROFILE.fill,
  clear:function(){queue(clearGlass)},
  atPrompt:function(){return !!SS.bufNode&&SS.MODE==='shell'&&!SS.READ&&!SS.KEYS&&term.classList.contains('idle')} /* the shell is waiting at its prompt, with nothing running */
});
/* ---------- a machine wrecked (destroy: yes) ----------
   Where the machine opts in, root may do what really wrecked it: rm -r /, a write onto the disk, a new file system over the
   root. The machine says what happens (its hooks below); what the engine keeps is a word of its own in this browser, next
   to the visitor's files (state, mark), which the machine reads at the next start. Until it is put right the machine does
   not come up: boot(), when it says so, takes the start over and the engine shows no login. Clearing the browser's data for
   the site, or SET-UP's reset, brings it back as it came: the site's files there, the visitor's gone.
   Hooks a machine sets in its setup, all optional:
     boot()         at each start, after the terminal's self-test: true when the machine has taken the start over
     fails()        true when boot() will take the next start over, asked before it (a start program then has none); no side effects
     disk(n, abs, lines)   root wrote something onto a file whose node has disk: set (a disk, or a part of one)
     lost(word, there)   a program is run (there: its file is still there): true once the machine has said what its shell says instead
     ctrl(k)        a control key typed at the terminal (k: 'p' for ^P), at any time but while a full screen or a key read has the keys:
                    true when the machine has used it, and nothing else then sees it
     mounts         the folders other file systems are mounted on: rm -r takes what is in them, but not the folder
     virtual        those of them whose file system is the kernel's own (/proc): rm -r takes nothing there
   and what it may call: state(), mark(o), wipe(keep), waitKey(ms), bootLines(pick), resume(pick). */
var WKEY=null,WRECKED=false; /* where the word is kept: the files' key with damage in place of files. WRECKED: the machine has the start, and nothing it does changes the files, so none are kept (the browser's data cleared meanwhile stays cleared) */
PH.wreck={on:!!PROFILE.destroy,boot:null,fails:null,disk:null,lost:null,ctrl:null,mounts:[],virtual:[],
  state:function(){ /* what the machine has kept of its damage, or null */
    if(!WKEY)return null; /* set only where destroy: is */
    var s=PH.saved(WKEY);return s&&typeof s==='object'&&!Array.isArray(s)?s:null;
  },
  mark:function(o){ /* add to it */
    if(!WKEY)return null;
    var s=Object.assign(PH.wreck.state()||{},o);PH.save(WKEY,s);return s;
  },
  wipe:function(keep){ /* the disk as the running system now finds it: nothing on it but what keep names at the top (a file system of another kind there, /proc) */
    Object.keys(ROOT.kids).forEach(function(k){if(!keep||keep.indexOf(k)<0)delete ROOT.kids[k]});
  },
  waitKey:function(ms){ /* a key within ms milliseconds (its name: 'Escape', 'a', 'C-p'), or null when none came. Call it from inside a queued step */
    return new Promise(function(res){
      var h=hold(),done=false,t=setTimeout(function(){end(null)},ms);
      function end(k){if(done)return;done=true;clearTimeout(t);if(SS.KEYS===got)SS.KEYS=null;letGo(h);res(k)}
      function got(k){end(k)}
      SS.KEYS=got;
    });
  },
  bootLines:function(pick){bootLines(pick)}, /* the boot section's lines: pick(text) false leaves one out, null stops there */
  resume:function(pick){WRECKED=false;bootLines(pick);afterBoot()}, /* the machine has come up after all: the rest of its boot lines (pick), the login and the shell */};
if(PH.saved('fill'))document.documentElement.classList.add('fill');
TELE.on=TELE.ok&&PH.saved('teletype')===true;
var fxSaved=PH.saved('effects');FX.mode=/^(auto|full|lite)$/.test(fxSaved)?fxSaved:PROFILE.effects;fxApply();
var sndSaved=PH.saved('sound');if(typeof sndSaved==='boolean')SND.clicks=sndSaved;
/* ---------- the shell ----------
   Everything typed at the prompt goes to the shell, which the machine brings: Phosphor.shell(factory) in one of its
   files. The examples each have shell.js, a copy of the shell they share (Unix's sh, csh, bash and dash, and the DOS
   and DCL lines); the starter's is a small one of its own. The engine calls factory(K) once, just before the machine's
   setup hooks run, and the object it returns is the shell. A machine with no factory, or one that returns nothing, has
   no shell: the glass says "no system installed." after the boot lines, and SET-UP still works.

   K is what a shell may use of the terminal: the state both sides read and change (K.SS, whose fields are listed where it
   is made), the settings (K.PROFILE), the session (K.ST), the environment (K.ENV), the file tree (K.ROOT, K.find, K.put
   and the rest), the commands (K.CMDS, K.PATHS, K.MAN), the queue of steps (K.queue, K.pause, K.sleep), output (K.typeLine,
   K.atCursor), the prompt (K.prompt, K.showPrompt, K.leavePrompt), reads (K.readLine, K.ask) and Phosphor itself (K.PH).
   The shell returns what the terminal calls of it; the one thing a shell needs is run(line), what a line typed at its
   prompt does. Whatever else it leaves out the terminal does without (SHDEF: no jobs, no pipes, no traps, the prompt as
   it is). Both objects follow what the examples' shell needs: they are internal, and may change from one version to the
   next. */
var SHDEF={ /* what the terminal takes for what a shell leaves out */
  run:function(){prompt()},execLine:function(){},nextPrompt:function(pre){if(pre)queue(pre);prompt()},
  shellPrompt:function(p,mode){showPrompt(p,mode)},loginPrompt:function(){prompt(PROFILE.loginPrompt,'login')},
  login:function(){welcome();prompt()},setRoot:function(){},runScript:function(){},capture:function(cmd,then){then([])},
  psubGone:function(){},shTop:function(){return null},bashMe:function(){return ''},bashAt:function(){return ''},
  bashy:function(){return false},V7SH:function(){return false},aliasing:function(){return false},control:function(){return false},
  pipeWait:function(){return false},pipeBroke:function(){return true},ttyWant:function(){return false},
  stopWait:function(){return Promise.resolve()},ttyStop:function(){return Promise.resolve(false)},
  procGet:function(){return null},procPut:function(){},ttyGone:function(){},intTrap:function(){},trapRun:function(){},signal:function(){},tstp:function(){},
  BSH:[],TRAPSTK:[]};
/* K: what the shell uses of the terminal (see above). Internal, may change. */
var K={SS:SS,PH:PH,ST:ST,ENV:ENV,GONE:GONE,ROOT:ROOT,PROFILE:PROFILE,CSHV:CSHV,TH:TH,TELE:TELE,CMDS:CMDS,V7:V7,PATHS:PATHS,
  NOH:NOH,MAN:MAN,CSHW:CSHW,POSIXCL:POSIXCL,GLASS:GLASS,TTY:TTY,out:out,OWNER:OWNER,LOGIN_NAME:LOGIN_NAME,has:has,
  queue:queue,welcome:welcome,prompt:prompt,pause:pause,banner:banner,typeLine:typeLine,now:now,find:find,may:may,
  progOf:progOf,isScript:isScript,shQuote:shQuote,modeOf:modeOf,fsize:fsize,isRoot:isRoot,textOf:textOf,globRe:globRe,
  brk:brk,safeRe:safeRe,access:access,load:load,unread:unread,writeFile:writeFile,dirOf:dirOf,norm:norm,oopsW:oopsW,
  aside:aside,zEcho:zEcho,atCursor:atCursor,owns:owns,letGo:letGo,wakeList:wakeList,leavePrompt:leavePrompt,
  deepSay:deepSay,sleep:sleep,safeFresh:safeFresh,ksOpen:ksOpen,ask:ask,ttFree:ttFree,keepFiles:keepFiles,
  sayFull:sayFull,showPrompt:showPrompt,put:put,readLine:readLine,passwd:passwd,colonRows:colonRows};
var KEEP=PH.keepsFiles=PROFILE.persist!==false&&!(CAT&&CAT.saves==='own'); /* the visitor's files are kept in this browser (persist:, unless the machine keeps its own): engine/export.js's FILES key */
var SH=null; /* the shell: what the terminal calls of it */
try{SH=PH.shellFactory?PH.shellFactory(K):null}catch(e){console.error(e);PROFILE.problems.push('the shell did not start: '+e.message)}
var NOSYS=!SH||typeof SH!=='object'; /* no shell: nothing to log in to */
SH=Object.assign({},SHDEF,NOSYS?{}:SH);
PH.hooks.forEach(function(fn){
  try{fn(PH)}catch(e){PROFILE.problems.push('machine setup failed: '+e.message)}
});
SS.ENV0=Object.assign(Object.create(null),ENV); /* the environment a login starts with */
put(ST.home,'d',{owner:OWNER});
function siteAt(p){return dots([],home(p))} /* a site's == file: == or == dir: == name, its . and .. worked out (from the home) */
PROFILE.dirs.forEach(function(d){put(siteAt(d),'d')});
PROFILE.files.forEach(function(f){put(siteAt(f.name),'f',{body:f.body})});
PROFILE.protected.forEach(function(p){
  var dir=/\/$/.test(p),abs=siteAt(p.replace(/\/+$/,'')),ex=find(abs,true); /* exact: an item inside a locked folder is still found */
  if(ex&&ex!==ROOT)ex.prot=true;
  else put(abs,dir?'d':'f',{prot:true,size:dir?0:/\.pic$/.test(abs)?16384:2048});
});
/* Whose the home's files are, on the Unix machines: the guest's home folder is the guest's, and so are the shell startup
   files in it (the machine's guest files:) and whatever the site's guest files: names (a folder, and everything in it). Every other file and folder the
   site gives stays the site owner's, read-only in its mode (-r--r--r--, dr-xr-xr-x; a locked one -r--------), so the guest
   cannot change it, nor add to or take from its folders; on Debian it carries the immutable attribute as well. A locked
   file stays the owner's even in a guest folder. The site's files outside the home are read-only too. */
if(OWNED&&OWNER!==ST.user)(function(){
  var G=PROFILE.guestFiles.map(function(p){return norm(home(p.replace(/\/+$/,'')))}),H=find(ST.home,true),seen=new Set();
  function ro(n,imm){
    n.mode=n.type==='d'?(n.prot?'dr-x------':'dr-xr-xr-x'):n.prot?'-r--------':'-r--r--r--';
    if(imm&&IMM)n.ro=true;
  }
  walkTree(H,ST.home,function(n,p,k){
    if(seen.has(n))return null;
    seen.add(n);
    if(n.owner===OWNER&&!n.mode&&!n.dev){
      if(!n.prot&&G.some(function(g){return p===g||p.indexOf(g+'/')===0})){
        n.owner=ST.user;
        if(k==='core'&&n.type==='f'&&PROFILE.coreMode)n.mode=PROFILE.coreMode; /* a core dump, as the kernel wrote it */
      }
      else ro(n,true);
    }
    return n.type==='d'?p:null;
  });
  H.owner=ST.user;
  var own=PROFILE.home?null:find(PROFILE.homes+'/'+OWNER,true); /* the owner's own home, where the machine has one: it, and what the site puts in it, are the owner's alone, to read and to write */
  if(own&&own!==H&&own.type==='d'){
    if(own.owner===OWNER&&!own.mode)own.mode='drwx------';
    walkTree(own,'',function(n,p){
      if(seen.has(n))return null;
      seen.add(n);
      if(n.owner===OWNER&&!n.mode&&!n.dev&&n.type!=='s')n.mode=n.type==='d'?'drwx------':n.bin?'-rwx------':'-rw-------';
      return n.type==='d'?p:null;
    });
  }
  PROFILE.files.map(function(f){return f.name}).concat(PROFILE.dirs,PROFILE.protected).forEach(function(p){
    var abs=norm(p.replace(/\/+$/,''));
    if(abs===ST.home||abs.indexOf(ST.home+'/')===0)return;
    var n=find(abs,true);
    if(n&&n!==ROOT&&n.owner===OWNER&&!n.mode&&!n.dev)ro(n,false);
  });
})();

/* ---------- the visitor's files, kept in this browser (persist:, unless the machine keeps its own) ----------
   What differs from the tree as it booted: what the guest made, changed or removed in their home, and what root changed
   anywhere. A reload is a reboot: /tmp starts empty, as each system's boot left it (V7's and 4.3BSD's /etc/rc, IRIX's
   RMTMPFILES, Debian 13's tmpfs). Each change remembers what the file was at boot; when the site's own version of it
   has changed since, the change is dropped, so the author's update shows. A second name for a file is kept as a link to
   it, and a file moved keeps what its old place gave it (a story file still plays, a device is still one, and a file
   whose text is made as it is read still makes it). Each machine keeps at most what budget() allows, so the others and
   the games still have room: what does not fit is left out, largest first, and the disk is said to be full once for it. */
if(ATTRS)walkTree(ROOT,'',function(n,p,k,d){if(n.type==='d')return n!==d?p:null;if(!n.dev)n.ro=true;return null}); /* every file on the disk is read-only (ATTRIB +R) */
var FKEY=MID+'/files'+KSUF,
  ROOM=5242880,SPARE=1048576,MOST=2097152,LEAST=393216, /* in characters, keys and values: ROOM, what a site has in localStorage (Chromium's
    5 MiB of characters, measured; where a browser gives less, the save that fails shows it); SPARE, what is always left of it for the settings, the games and the other
    machines; MOST, what one machine's files may take (a file of a megabyte and more fits); LEAST, what they may take whatever the rest
    takes, as much as ever before */
  BASE=null,LAST=null,OUT=new Set(),ORIG=new Map(),FIELDS=['type','owner','mode','bin','size','ro','hidden','user','del','group','store','prog'];
WKEY=PROFILE.destroy?FKEY.replace('/files','/damage'):null;
SS.PROGS=PROFILE.destroy?new Set(Object.keys(PATHS).filter(function(c){var n=find(PATHS[c]+'/'+c,true);return !!n&&n.type==='f'})):null; /* the programs with a file of their own at the start */
function scratch(p){return p==='/tmp'||p.indexOf('/tmp/')===0}
function homeAt(){ /* where a login under another name has taken the boot home (login renames it), or null */
  var a=BASE&&!PROFILE.home&&BASE.get(HOME0);if(!a)return null;
  var p=ownPath(a.n);
  return p!==null&&p!==HOME0&&(p===(SS.RP?SS.RP.home:ST.home)||!!SS.VHN&&p===PROFILE.homes+'/'+SS.VHN)&&!find(HOME0,true)?p:null;
}
function ownPath(n){for(var s=[],x=n,i=0;x&&x!==ROOT&&i<256;i++){s.unshift(x.name);x=x.parent}return x===ROOT?'/'+s.join('/'):null} /* where a node is by its parents now, or null (not in the tree, or deeper than 256) */
function asBoot(p,H){return H&&(p===H||p.indexOf(H+'/')===0)?HOME0+p.slice(H.length):p} /* kept under the boot home's own name: every reload logs in as the boot user */
function tree(){ /* path -> node, each folder once (a link to one is listed, not walked again) */
  var M=new Map(),seen=new Set([ROOT]),H=homeAt();
  walkTree(ROOT,'',function(n,p0){
    var p=asBoot(p0,H);
    if(scratch(p)||n===ROOT)return null;
    M.set(p,n);
    if(n.type==='d'&&!seen.has(n)){seen.add(n);return p}
    return null;
  });
  return M;
}
function firsts(M){ /* node -> the path it is kept under: its own place, unless that is gone; any other is a link to it */
  var F=new Map(),H=homeAt();
  M.forEach(function(n,p){if(!F.has(n))F.set(n,p)});
  F.forEach(function(p,n){
    var own=ownPath(n);
    if(own!==null&&(own=asBoot(own,H))!==p&&M.get(own)===n)F.set(n,own);
  });
  return F;
}
function val(x){return x===undefined?null:x}
var ASU=null; /* while the boot home is kept under its own name: the login name whose files in it are kept as the boot user's, and the home */
function asuSet(H){ASU=H?{user:SS.VHN&&H===PROFILE.homes+'/'+SS.VHN?SS.VHN:SS.RP?SS.RP.user:ST.user,home:find(H,true)}:null} /* H: homeAt() */
function inside(n,h){for(var i=0;n&&n!==ROOT&&i<256;i++){if(n===h)return true;n=n.parent}return false}
function field(n,k){return (k==='owner'||k==='group')&&ASU!==null&&n[k]===ASU.user&&inside(n,ASU.home)?PROFILE.user:n[k]} /* only in the home: elsewhere on the disk a name is its own (bin's /bin/ls) */
function sig(n){return {n:n,b:n.body,d:+n.date||0,f:FIELDS.map(function(k){return val(field(n,k))})}}
function same(a,n){return a.n===n&&a.b===n.body&&a.d===(+n.date||0)&&FIELDS.every(function(k,i){return a.f[i]===val(field(n,k))})}
function was(a){ /* what the file was at boot, as a number; prog, the last field, is left out when unset, so a file hashes as it did before there was one */
  if(a.h===undefined)a.h=hash(JSON.stringify([a.f[a.f.length-1]===null?a.f.slice(0,-1):a.f,typeof a.b==='function'?'':a.b]),2147483647);
  return a.h;
}
function ser(n,p,at){ /* at: where it is kept; anywhere else it is a link */
  if(at!==p)return {t:'l',to:at};
  var o={t:n.type,d:+n.date||0},q=ORIG.get(n),src=q!==undefined&&BASE.get(q);
  FIELDS.slice(1).forEach(function(k){var v=field(n,k);if(v!=null&&v!==false)o[k]=v});
  if(q!==undefined&&q!==p)o.o=q; /* moved: from where */
  if(n.type==='s')o.sym=n.sym; /* a symbolic link: what it names */
  if(n.type==='f'&&n.body!=null){
    if(typeof n.body==='function'&&src&&src.b===n.body)o.g=1; /* made as it is read: made again after a reload */
    else if(o.o!==undefined&&src&&src.b===n.body&&typeof n.raw!=='string')o.s=was(src); /* moved, its text as it came: kept by where it came from and what that was */
    else{
      var R=typeof n.raw==='string',B=R?splitLines(n.raw):body(n)||[]; /* r: bytes a program wrote, which are read back as they are */
      if(B.every(function(l){return typeof l==='string'&&l.indexOf('\n')<0}))o.x=packLines(B);else o.b=B.slice();
      if(B.open)o.open=true;if(R)o.r=1;
    }
  }
  return o;
}
function packLines(L){ /* a file's lines as one string, each with its newline: the characters JSON spells out in six (the control
                          characters, newline among them) moved up to U+2400, the block that pictures them, so that a byte takes one
                          character of the browser's room; U+2421 goes before any character of that block, itself included, that is
                          in the text */
  return L.map(function(l){return l+'\n'}).join('').replace(/[\u2400-\u241f\u2421]/g,'\u2421$&').replace(/[\x00-\x1f]/g,function(c){return String.fromCharCode(0x2400+c.charCodeAt(0))});
}
function unpackLines(s){ /* packLines undone: the lines, or null when it is not what packLines makes */
  var t=s.replace(/\u2421([\s\S])|[\u2400-\u241f]/g,function(m,e){return e!==undefined?e:String.fromCharCode(m.charCodeAt(0)-0x2400)});
  if(t!==''&&t.charAt(t.length-1)!=='\n')return null;
  var L=t.split('\n');L.pop();return L;
}
function budget(){ /* what this machine's files may take: MOST, or less, so that SPARE is left after what everything else this site keeps takes */
  var n=(PFX+FKEY).length;
  try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k!==PFX+FKEY)n+=k.length+(localStorage.getItem(k)||'').length}}catch(e){}
  return Math.max(LEAST,Math.min(MOST,ROOM-SPARE-n));
}
function keepFiles(){ /* false when something more than before could not be kept: the disk is full */
  if(!KEEP||!BASE||WRECKED)return true;
  if(STALE){staleSay();return true} /* another tab's are newer: these are not put over them */
  asuSet(homeAt());
  var now=tree(),keep={},gone={},any=false;
  if(LAST&&LAST.size===now.size&&Array.from(now).every(function(e){var a=LAST.get(e[0]);return a&&same(a,e[1])}))return true; /* nothing changed since */
  var at=firsts(now);
  now.forEach(function(n,p){var a=BASE.get(p);if(!a||!same(a,n)){keep[p]=ser(n,p,at.get(n));if(a)keep[p].h=was(a);any=true}});
  BASE.forEach(function(a,p){if(!now.has(p)){gone[p]=was(a);any=true}});
  var big=Object.keys(keep).filter(function(p){return keep[p].b||keep[p].x||keep[p].sym}).map(function(p){var w=WROTE.get(now.get(p));return [p,JSON.stringify(keep[p]).length,w?w.at:0]})
    .sort(function(x,y){return y[1]-x[1]||y[2]-x[2]}),out=[],size=JSON.stringify({v:1,keep:keep,gone:gone}).length,full=false;
  function drop(limit){while(big.length&&size>limit){var x=big.shift();delete keep[x[0]];out.push(x[0]);size-=x[1]+x[0].length+4}}
  if(size>LEAST)drop(budget()); /* the largest files first (of two the same size, the one written last), until the rest fits */
  for(;;){
    var v=any?{v:1,keep:keep,gone:gone}:null;
    if(PH.save(FKEY,v))break;
    if(!big.length){ /* the browser is full: nothing but the removals could be kept, and no older save is left to bring back what has gone since */
      var kept=PH.save(FKEY,any?{v:1,keep:{},gone:gone}:null);
      if(!kept)PH.save(FKEY,null);
      full=true;out=out.concat(Object.keys(keep),kept?[]:Object.keys(gone));break;
    }
    drop(size/2);full=true;
  }
  if(full)LAST=null; /* the browser's own room: tried again at each prompt, in case it has some now */
  else{LAST=new Map();now.forEach(function(n,p){LAST.set(p,sig(n))})}
  out=out.map(function(p){return now.get(p)||p}); /* by the file, wherever it moves */
  var more=out.filter(function(x){return !OUT.has(x)});
  OUT=new Set(out);
  SS.FULLBY=more.reduce(function(w,x){var y=typeof x==='object'&&WROTE.get(x);return y&&(!w||y.at>w.at)?y:w},null); /* the last write of those left out now: the one that did not fit */
  return !more.length;
}
SS.FULLBY=null;
PH.ownFiles=function(){ /* the visitor's own files and folders, the ones keepFiles keeps (made or changed here, /tmp apart), each [path, node,
                           made here], under the names they have now; null when this machine's files are not kept (engine/export.js) */
  if(!KEEP||!BASE)return null;
  var H=homeAt(),R=[];asuSet(H);
  tree().forEach(function(n,p){var a=BASE.get(p);if(!a||!same(a,n))R.push([H&&(p===HOME0||p.indexOf(HOME0+'/')===0)?H+p.slice(HOME0.length):p,n,!a])});
  return R;
};
var UNSET={bin:false,size:0,mode:null}; /* what a field left out of a kept file is set to; any other is removed */
var OK={ /* what each kept field may be; a file with anything else is not put back */
  owner:word,group:word,mode:function(v){return typeof v==='string'&&/^[-dcbl][-r][-w][-xsS][-r][-w][-xsS][-r][-w][-xtT]$/.test(v)},
  bin:yes,ro:yes,hidden:yes,del:yes,size:function(v){return Number.isInteger(v)&&v>=0&&v<1e10},
  user:function(v){return Number.isInteger(v)&&v>=0&&v<16},store:function(v){return typeof v==='string'&&/^[\w-]+(\/[\w-]+)*$/.test(v)},
  prog:word /* a copied program: the one it runs as */
};
function word(v){return typeof v==='string'&&/^[^\s\x00-\x1f\x7f]{1,32}$/.test(v)}
function yes(v){return v===true}
function okLine(l){ /* a line as the engine makes them: text, or text and a class, and a web link */
  if(typeof l==='string')return true;
  if(!Array.isArray(l)||l.length<1||l.length>3||typeof l[0]!=='string'||(l.length>1&&(typeof l[1]!=='string'||!/^[\w -]*$/.test(l[1]))))return false;
  if(l.length<3)return true;
  var o=l[2];
  return !!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).join()==='href'&&typeof o.href==='string'&&/^(https?:\/\/|mailto:)\S+$/i.test(o.href);
}
function okEntry(e){ /* a file's text kept packed (x) is unpacked into b here, as older saves have it */
  if(!e||typeof e!=='object'||Array.isArray(e))return false;
  if(e.x!==undefined){if(typeof e.x!=='string'||e.b!==undefined||!(e.b=unpackLines(e.x)))return false;delete e.x}
  if(e.r!==undefined&&(e.r!==1||e.t!=='f'||e.b===undefined))return false;
  if(e.h!==undefined&&!Number.isInteger(e.h))return false;
  if(e.t==='l')return typeof e.to==='string';
  if(e.t==='s'&&(typeof e.sym!=='string'||!e.sym||e.sym.length>4095||e.o!==undefined))return false;
  if(!/^[fdcs]$/.test(e.t)||typeof e.d!=='number'||!isFinite(e.d)||Math.abs(e.d)>864e13)return false;
  if(e.o!==undefined&&typeof e.o!=='string')return false;
  if(e.s!==undefined&&(!Number.isInteger(e.s)||e.o===undefined||e.b!==undefined||e.g!==undefined||e.open!==undefined))return false;
  if(!FIELDS.slice(1).every(function(k){return !has(e,k)||OK[k](e[k])}))return false;
  if(e.t!=='f')return e.b===undefined&&e.g===undefined&&e.s===undefined;
  if(e.b!==undefined&&(!Array.isArray(e.b)||e.g!==undefined||!e.b.every(okLine)))return false;
  return (e.g===undefined||e.g===1)&&(e.open===undefined||e.open===true);
}
var CLASH=[]; /* the visitor's folders left out because the site has a file of that name now */
function clashSay(p){ /* one of them, as the machine's own mkdir says it could not make it again: a file has the name */
  var x=p.indexOf(ST.home+'/')===0?p.slice(ST.home.length+1):p,f=has(CMDS,'mkdir')?CMDS.mkdir:has(CMDS,'md')?CMDS.md:null;
  if(PH.dirClash){PH.dirClash(p);return} /* a machine that says it otherwise (VMS) */
  if(PROFILE.dos)x=x.replace(/\//g,'\\');
  if(f){SS.CURRENT='mkdir';f([x],'mkdir '+x,['mkdir',x],'mkdir '+x);SS.CURRENT='';return}
  if(!PROFILE.dos)typeLine(PROFILE.perror?'mkdir: '+x+': File exists':'mkdir: cannot make directory '+x,'err'); /* mkdir switched off: its words all the same */
}
var NOT_COPIED=new Set(['name','parent','kids','date','body'].concat(FIELDS)); /* the rest of a moved file comes from where it was */
function restoreFiles(){
  var s=PH.saved(FKEY);
  if(!s||typeof s!=='object'||s.v!==1)return;
  function good(p){return typeof p==='string'&&p.length>1&&p==='/'+parts(p).join('/')&&!scratch(p)&&!parts(p).some(function(x){return x==='.'||x==='..'})}
  function obj(x){return x&&typeof x==='object'&&!Array.isArray(x)?x:{}}
  var gone=obj(s.gone),keep=obj(s.keep),dropped=new Set(),links=[];
  function under(p){for(var q=dirOf(p);q!=='/';q=dirOf(q))if(dropped.has(q))return true;return false}
  function folder(p){var d=find(dirOf(p),true);return d&&d.type==='d'&&!under(p)?d:null} /* what it goes in: a folder that is there, and not one left out */
  Object.keys(gone).sort().reverse().forEach(function(p){
    var a=BASE.get(p),d=good(p)&&p!==HOME0&&a&&was(a)===gone[p]&&find(dirOf(p),true); /* the boot home stays: the reload logs in to it */
    if(d&&d.type==='d')unkid(d,p.split('/').pop());
  });
  Object.keys(keep).sort().forEach(function(p){
    var e=keep[p],a=BASE.get(p),ok=good(p)&&okEntry(e),chg=ok&&(e.h!==undefined?!a||was(a)!==e.h:!!a),f=ok&&folder(p),
        x=ok&&e.t==='d'&&f?find(p,true):null; /* chg: the site has changed its file, or made one here, since. x: a folder of theirs, and what is there now */
    if(x&&x!==ROOT&&x.type==='d'&&chg)return; /* a folder the site has made or changed since: the site's stays, and what was kept in it goes back in */
    if(!ok||chg||!f){ /* the site's file changed, or the site has made one here since, or what it was in is not a folder now */
      if(x&&x!==ROOT&&x.type!=='d')CLASH.push(p); /* a folder of theirs where the site has put a file: said at boot */
      dropped.add(p);return;
    }
    if(e.t==='l'){links.push(p);return}
    var src=e.o!==undefined?(good(e.o)?BASE.get(e.o):null):a;
    if(src&&src.n.type!==e.t)src=null;
    if((e.o!==undefined||e.t==='c'||e.g)&&!src||e.t==='c'&&!src.n.dev||e.g&&typeof src.b!=='function'||e.s!==undefined&&(!Array.isArray(src.b)||was(src)!==e.s)){dropped.add(p);return} /* moved unchanged from a file the site has changed since: the move is dropped, and the new version is in its own place */
    var n=find(p,true);
    if(!n||n===ROOT||n.type!==e.t)n=put(p,e.t,{}); /* its folder is there: only this name is made or replaced */
    if(src&&src.n!==n)Object.keys(src.n).forEach(function(k){if(!NOT_COPIED.has(k))n[k]=src.n[k]});
    if(e.o!==undefined)ORIG.set(n,e.o);
    n.date=new Date(e.d);
    FIELDS.slice(1).forEach(function(k){if(has(e,k))n[k]=e[k];else if(has(UNSET,k))n[k]=UNSET[k];else delete n[k]});
    if(typeof n.owner!=='string')n.owner=OWNER;
    if(e.t==='s')n.sym=e.sym;
    if(e.t==='f'){n.body=e.g||e.s!==undefined?src.b:e.b?e.b.slice():null;if(n.body&&e.open)n.body.open=true} /* the very text it came with: still kept by origin */
    if(e.b){if(e.r)n.raw=joinLines(n.body);else delete n.raw} /* bytes, as they were written */
  });
  links.forEach(function(p){ /* a second name, once what it names is back */
    var to=keep[p].to,t=good(to)?find(to,true):null,d=folder(p),a=BASE.get(p); /* what it names, even where the site's own version now stands */
    if(t&&t!==ROOT&&d&&to!==p&&(t.type!=='d'||a&&a.n.type==='d'&&ORIG.get(a.n)!==p&&(p+'/').indexOf(to+'/')!==0))d.kids[p.split('/').pop()]=t; /* a second name for a folder only where the system had one (Debian's /bin) */
  });
}
BOOTSEQ=NSEQ;
if(KEEP){
  BASE=new Map();var T0=tree();T0.forEach(function(n,p){BASE.set(p,sig(n))});
  firsts(T0).forEach(function(p,n){ORIG.set(n,p)});
  restoreFiles();
  window.addEventListener('pagehide',function(){keepFiles()});
  window.addEventListener('storage',function(e){if(e.storageArea===localStorage&&(e.key===null||e.key===PFX+FKEY))STALE=STALE||1}); /* only another tab or window's writes come here */
}
/* The same machine open in two tabs: each would keep its own files over the other's, the last one written winning. Once another
   has changed them (or a reset there has cleared them), this one keeps no more, and says so once, at its next prompt */
var STALE=0; /* 1: changed elsewhere; 2: and said */
function staleSay(){
  if(STALE!==1||SS.OPEN)return;STALE=2; /* not into a line left open (echo -n): the prompt joins that; the notice waits for the next prompt */
  var d=document.createElement('div');d.className='line dim';
  d.textContent=UP("(this machine's files have been changed in another tab or window. reload to see them: what changes here is no longer kept.)");
  out.appendChild(d);trim(out,240);announce(d.textContent);scrollBottom();
}

/* ---------- input ---------- */
function shownBuf(){return SS.MODE==='password'||SS.MODE==='wait'||HIDE?'':TELE.on?ttEcho(buf,ttCol(SS.bufNode)):UP(buf)} /* the line being typed, as the screen shows it */
function ttCol(n){ /* the teletype's column where node n starts: what is printed before it on its line */
  var s='';for(n=n&&n.previousSibling;n;n=n.previousSibling)s=n.textContent+s;
  return s.length-s.lastIndexOf('\n')-1;
}
function renderBuf(){ /* the cursor sits where the caret is: arrows back along the line move it, and typing goes in there */
  if(!SS.bufNode)return;
  var t=shownBuf(),at=t.length;
  if(!TELE.on&&t.length===buf.length&&kb.value===buf)at=Math.min(kb.selectionDirection==='backward'?kb.selectionStart:kb.selectionEnd,t.length);
  var a=t.slice(0,at),b=t.slice(at)+OVR.slice(t.length);cursor.classList.toggle('mid',!!b);
  if(a===SS.bufNode.data&&b===bufTail.data){scrollBottom();return} /* as it is already (the keyup after the input that drew it): nothing to redraw, but a key still brings the glass back to the prompt */
  SS.bufNode.data=a;bufTail.data=b;scrollBottom();
}
function zEcho(){ /* ^Z at a read the shell does: the tty echoes it where the typing is and throws away what was typed (n_tty's isig flushes the line); the read goes on */
  if(!SS.bufNode||!SS.bufNode.parentNode){atCursor('^Z');return}
  dropTyped('^Z');
}
function dropTyped(s){ /* what was typed stays on the glass as it shows, s after it, and the line being typed starts again empty */
  if(SS.bufNode&&SS.bufNode.parentNode)SS.bufNode.parentNode.insertBefore(document.createTextNode(shownBuf()+s),SS.bufNode);
  setBuf('');
}
function setBuf(v){
  buf=v.replace(/[\r\n]/g,'').slice(0,!PROFILE.bash?255:SS.MODE==='shell'&&!SS.DASH?Infinity:4095); /* a line the tty holds: 255 characters on the old systems; Linux's
    N_TTY keeps 4095, and bash's prompt (readline, not the tty's line) takes any length */
  if(kb.value!==buf)kb.value=buf;
  if(TELE.on&&kb.selectionStart!==buf.length)kb.setSelectionRange(buf.length,buf.length); /* paper has no going back along the line: the caret stays at its end */
  renderBuf();
  if(SS.READ&&SS.bufNode&&SS.MODE==='read'&&RO.watch)RO.watch(buf); /* a program that times the keys as they come (the modem's +++) */
}
function leavePrompt(){if(SS.bufNode){SS.bufNode.data+=bufTail.data;bufTail.data='';cursor.classList.remove('mid')}SS.bufNode=null;OVR='';setBuf('');term.classList.remove('idle')}
function finishRead(v){var r=SS.READ;SS.READ=null;leavePrompt();r(v)}
function resumeHeld(){if(held){var h=held;held=null;h()}}
function submit(){
  try{enter()}
  catch(e){if(!tooDeep(e))throw e;deepSay();SH.nextPrompt()}
}
function enter(){
  if(TELE.on){if(TELE.echo){ttReturn();TELE.free=Date.now()+TT_NL}}else click(1,700); /* the echo of RETURN: CR LF, and the carriage's time (none with -echo) */
  if(!SS.bufNode)return; /* no prompt up yet: output is still typing */
  var line=TELE.on&&!TELE.echo&&(SS.MODE==='shell'||SS.MODE==='read')?SS.bufNode.parentNode:null; /* -echo: no CR LF either, so what comes next goes on after the prompt */
  var cmd=ttLine(buf),typed=buf;leavePrompt(); /* the teletype's line as V7's canon() hands it over */
  if(line&&line===out.lastElementChild)SS.OPEN=JOIN=line;
  if(TELE.on&&SS.MODE==='login')ttGetty(); /* getty's modes again: a name in capitals (all an ASR-33 has) sets LCASE */
  if(SS.MODE==='read'){var r=SS.READ;SS.READ=null;r(cmd);return}
  if(SS.MODE==='wait'){prompt(PROFILE.loginPrompt,'login');return} /* an idle line, which a RETURN wakes: the login prompt now, and what was typed before it is gone */
  if(SS.MODE==='login'){SH.login(cmd);return}
  if(SS.MODE==='password'&&SS.PENDROOT&&(PROFILE.caseless?cmd.toLowerCase()===SS.PENDROOT.word.toLowerCase():cmd===SS.PENDROOT.word)){ /* case counts where the machine's does */
    var who=SS.PENDROOT.name;
    SS.PENDROOT=null;SH.setRoot(false);ST.user=who;ST.login=now();welcome();prompt();
    return;
  }
  if(SS.MODE==='password'){SS.PENDROOT=null;pause(1400);typeLine(PROFILE.loginFailed);if(PH.onLoginFail)PH.onLoginFail(SS.TRIED);SH.loginPrompt();return} /* PH.onLoginFail(name): told the account a wrong password was typed for */
  if(B43&&SS.CSH&&cmd.charAt(0)==='^'){ /* 4.3BSD csh (sh.hist.c, sh.lex.c): ^old^new^ at the start of a line is !:s^old^new^, the last event with old's first
                                       place changed to new; what follows the closing ^ is added. old not there: Modifier failed */
    var hm=/^\^([^^]*)(?:\^([^^]*)(?:\^(.*))?)?$/.exec(cmd),last0=SS.hist[SS.hist.length-1];
    if(!hm||last0===undefined||!hm[1]||last0.indexOf(hm[1])<0){typeLine(hm&&!hm[1]?'No prev lhs.':'Modifier failed.','err');prompt();return}
    cmd=last0.replace(hm[1],function(){return hm[2]||''})+(hm[3]||'');
    typeLine(cmd);
  }
  if((SS.CSH||SH.bashy())&&/!/.test(cmd)){ /* !! the last command, !n that one, !word the last that began so */
    var bad=null,had=cmd,qa=0,qn=0; /* qn: the ' before qa, counted once along the line (the !s come in order) */
    cmd=cmd.replace(B43&&SS.CSH?/!(!|\$|-\d+|\d+|[^:\s\\}(=~][^:\s\\}]*)/g:/!(!|\$|-\d+|\d+|[a-zA-Z]\w*)/g,function(m,x,at,s){ /* 4.3BSD's gethent: !word runs
      to a colon, blank, backslash or }, quotes and all; ! before a blank ( = or ~ is itself; the first event not found is the error */
      if(PROFILE.bash){for(;qa<at;qa++)if(s.charCodeAt(qa)===39)qn++;if(qn%2||s.slice(at-2,at)==='${')return m} /* bash leaves '...' alone, and ${!x[@]} */
      if(s.charAt(at-1)==='\\')return m; /* \! is no history: csh's alias x 'cmd \!$' */
      var last=SS.hist[SS.hist.length-1];
      var v=x==='!'?last:x==='$'?(last===undefined?undefined:last.trim().split(/\s+/).pop()):/^-/.test(x)?SS.hist[SS.hist.length+(+x)]:/^\d/.test(x)?SS.hist[+x-1]:SS.hist.slice().reverse().filter(function(h){return h.indexOf(x)===0})[0];
      if(v===undefined){if(B43&&bad)return '';bad=PROFILE.bash?SH.bashMe()+m+': event not found':x+': Event not found.';return ''}
      return v;
    });
    if(bad){typeLine(bad,'err');prompt();return}
    if(cmd!==had)typeLine(cmd);
  }
  if(cmd.trim()){SS.hist.push(cmd);if(SS.hist.length>HMAX)SS.hist.shift();if(TELE.on){TH.l.push(typed);if(TH.l.length>HMAX)TH.l.shift()}} /* the teletype's arrows give back the line as it was typed on it */
  SS.hi=SS.hist.length;TH.i=TH.l.length;
  SS.SHLINE++;SH.run(cmd);
}
/* TOPS-20's EXEC: the machine's PH.recognize(key,line) answers Escape, Tab and ? at the prompt with the new line,
   or with {echo,list,line}: what stays on this line, the lines printed under it, and the line asked again */
function recognize(k){
  if(!PH.recognize||!SS.bufNode||SS.MODE!=='shell')return false;
  var r=PH.recognize(k,buf);
  if(r==null)return false;
  if(typeof r==='string'){setBuf(r);return true}
  setBuf(r.echo);relist(r.list,r.line);
  return true;
}
/* bash: tab completes a command name first, a file name after; a second tab lists the choices */
var TABBED=null;
function complete(){
  if(!SS.bufNode||SS.MODE!=='shell')return;
  var j=wordAt(/[\s;|&<>]/),pre=buf.slice(0,j),w=buf.slice(j),q=/^['"]/.test(w)?w.charAt(0):'';
  pre+=q;w=w.slice(q.length);
  var dir='',base=w,L=[],k=w.lastIndexOf('/'),d;
  function esc(n){return q?n:n.replace(/([\s'"\\$`;|&<>()])/g,'\\$1')} /* a name bash would have to quote */
  if(!q&&(!pre.trim()||/[;|&]\s*$/.test(pre))&&k<0){ /* a command: what has a program file, what help lists, and the aliases */
    var C={};
    Object.keys(PATHS).concat(HELP.map(function(h){return h[0]})).forEach(function(n){if(has(CMDS,n))C[n]=1});
    if(SH.aliasing())PH.aliases.forEach(function(a){C[a.from[0]]=1});
    L=Object.keys(C).filter(function(n){return n.indexOf(w)===0}).sort().map(function(n){return [n,' ']});
  }else{
    if(k>=0){dir=w.slice(0,k+1);base=w.slice(k+1)}
    d=find(dir.replace(/^(~|\$HOME)(?=\/|$)/,ST.home)||'.'); /* ~/ and $HOME/ look in the home folder; what was typed stays */
    if(d&&d.type==='d'&&!d.prot)L=Object.keys(d.kids).filter(function(n){return n.indexOf(PROFILE.fold(base))===0&&(n.charAt(0)!=='.'||base.charAt(0)==='.')}).sort()
      .map(function(n){return [n,d.kids[n].type==='d'?'/':q?q+' ':' ']});
  }
  if(!L.length)return;
  if(L.length===1){TABBED=null;setBuf(pre+dir+esc(L[0][0])+L[0][1]);return}
  var c=common(L.map(function(x){return x[0]}));
  if(c.length>base.length){TABBED=null;setBuf(pre+dir+esc(c));return}
  if(TABBED!==buf){TABBED=buf;return} /* the first tab only rings the bell */
  relist(inColumns(L.map(function(x){return x[0]+(x[1]==='/'?'/':'')})),buf);
}
function wordAt(re){var j=buf.length;while(j>0&&!re.test(buf.charAt(j-1)))j--;return j} /* where the typed line's last word starts: after the last character re takes (looked for from the end: a pasted word of 100k costs its length) */
function common(L){var c=L[0];L.forEach(function(x){while(!x.startsWith(c))c=c.slice(0,-1)});return c} /* the names' longest common start */
function relist(lines,line){ /* print lines under the prompt, then ask again with line typed in */
  leavePrompt();
  say(lines);
  queue(function(){showPrompt();setBuf(line)},true);
}
function histNav(d){
  if(TELE.on){if(TH.l.length){TH.i=Math.max(0,Math.min(TH.l.length,TH.i+d));setBuf(TH.l[TH.i]||'')}return}
  if(!SS.hist.length)return;
  SS.hi=Math.max(0,Math.min(SS.hist.length,SS.hi+d));
  setBuf(SS.hist[SS.hi]||'');
}
/* a full-screen program gets a phone keyboard's typing a key at a time. The keyboard composes each word in the input:
   it stays there until the word is done (emptied sooner, the keyboard types it all again), and the program gets what changed */
var fed='',keyed=null; /* what the program has had of the word; a key whose keydown already gave it */
function feedKb(done){
  var v=kb.value,i=0,j;
  if(done&&v===keyed&&!fed)v=''; /* a keyboard that inserts a key it has sent as a keydown */
  keyed=null;
  while(i<fed.length&&fed.charAt(i)===v.charAt(i))i++;
  for(j=fed.length;SS.KEYS&&j>i;j--)SS.KEYS('Backspace'); /* letters taken back, or a suggestion taken */
  for(;SS.KEYS&&i<v.length;i++){var c=TELE.on?ttKey(v.charAt(i)):v.charAt(i);if(c)SS.KEYS(c)} /* the teletype's keys, as its keyboard has them */
  fed=v;
  if(done||!SS.KEYS){kb.value='';fed=''}
}
function kbInput(composing){
  if(SS.KEYS){feedKb(!composing);return}
  fed='';
  var v=kb.value,grew=v.length>buf.length;
  if(TELE.on){ /* the teletype: no small letters, no backspace (erase is #), and typing only ever goes on at the end of the line */
    if(composing)return; /* a phone's keyboard still making up a word: its text is left alone until it is done */
    var gone=buf.length-v.length;
    v=gone>0&&buf.slice(0,v.length)===v?buf+TELE.erase.repeat(gone):v.slice(0,buf.length)===buf?buf+ttKeys(v.slice(buf.length)):buf;grew=v!==buf;
  }
  if(grew)strike(v.slice(-1));
  setBuf(v);
}
kb.addEventListener('input',function(e){
  if(SU||START){kb.value=SS.KEYS?fed:buf;return} /* SET-UP is up, or a start program has the glass: nothing reaches the machine */
  safeFresh();kbInput(e.isComposing);
});
document.addEventListener('keydown',safeFresh,true); /* and so has each key (vi's, ed's lines) */
function strike(k){if(TELE.on)ttStrike(k);else click(k==='Backspace'?.556:.667)} /* the sound of a key typed at the prompt */
kb.addEventListener('compositionend',function(){if(SS.KEYS)feedKb(true);else if(TELE.on)kbInput(false)});
['pointerup','keyup'].forEach(function(t){kb.addEventListener(t,function(){if(TELE.on&&!SS.KEYS&&kb.selectionStart!==kb.value.length)kb.setSelectionRange(kb.value.length,kb.value.length);else if(!SS.KEYS)renderBuf()})}); /* no caret back along the paper */
kb.addEventListener('keydown',function(){if(!SS.KEYS&&!TELE.on)setTimeout(renderBuf,0)}); /* the caret moved by an arrow, Home or End (held down, too) */
function navKey(e){ /* Enter, the history arrows and scrollback paging, typed in either place */
  var k=e.key,d=k==='ArrowUp'||k==='PageUp'?-1:1;
  if(PROFILE.dos&&!PROFILE.dcl&&(k==='ArrowUp'||k==='ArrowDown'))return false; /* no history here, and no doskey yet */
  if(PROFILE.dos&&!PROFILE.dcl&&k==='F3'&&SS.bufNode&&SS.hist.length){e.preventDefault();setBuf(SS.hist[SS.hist.length-1]);return true} /* the only history there is */
  if(k==='Enter')submit();
  else if(k==='Tab'){if(!e.shiftKey)tabKey()} /* Tab stays in the terminal; Escape then Tab leaves it (the keydown handler) */
  else if(k==='Escape'&&escKey()){}
  else if(k==='?'&&recognize(k)){}
  else if(k==='ArrowUp'||k==='ArrowDown')histNav(d);
  else if(k==='PageUp'||k==='PageDown')term.scrollTop+=d*.9*term.clientHeight;
  else return false;
  e.preventDefault();
  return true;
}
function tabKey(){ /* Tab at a prompt or a read: what the system's shell and terminal made of it */
  if(!SS.bufNode||SS.MODE==='wait')return;
  if(SH.bashy()&&SS.MODE==='shell'){complete();return} /* bash's readline completes */
  if(recognize('Tab'))return; /* TOPS-20's EXEC recognizes */
  var t=SS.MODE==='read'&&SS.READ&&RO.tab!=null?RO.tab:PH.tab!=null?PH.tab:'\t'; /* elsewhere the tty takes a tab into the line, and its echo goes on to the next tab stop; a program (RO.tab) or a machine (PH.tab) may take none */
  if(t)typeIn(t);
}
function typeIn(t){ /* t typed where the caret is */
  var s=buf.length,f=s;
  if(!TELE.on&&kb.value===buf&&kb.selectionStart!=null){s=kb.selectionStart;f=kb.selectionEnd}
  setBuf(buf.slice(0,s)+t+buf.slice(f));
  if(!TELE.on&&kb.value===buf){kb.setSelectionRange(s+t.length,s+t.length);renderBuf()}
  strike(' ');
}
function escKey(){ /* Escape at a prompt or a read; true if something took it */
  if(recognize('Escape'))return true;
  if(SS.MODE==='read'&&SS.READ&&SS.bufNode&&RO.esc!=null){ /* a program that takes ESCAPE as a break character: the line ends, with it, and its echo */
    var v=buf;SS.bufNode.data=shownBuf()+RO.esc;bufTail.data='';finishRead(v+'\u001b');return true;
  }
  if(B43&&SS.CSH&&SS.MODE==='shell'&&SS.bufNode&&has(CSHV,'filec')){filec(false);return true}
  return false;
}
/* 4.3BSD's csh with filec set (tenex.c; csh(1), File Name Completion): ESCAPE completes the line's last word as a file name, or as a
   user name after ~, as far as it is unique; ^D lists what it could be, each directory with a / and each program with a *, and the
   line stays as it was */
function filec(list){
  var j=wordAt(/[\s;|&<>()]/),pre=buf.slice(0,j),w=buf.slice(j),dir='',base=w,L=[],d=null,k=w.lastIndexOf('/');
  if(/^~[^\/]*$/.test(w)){dir='~';base=w.slice(1);colonRows('/etc/passwd').forEach(function(r){if(r[0]&&r[0].indexOf(base)===0&&L.indexOf(r[0])<0)L.push(r[0])})}
  else{
    if(k>=0){dir=w.slice(0,k+1);base=w.slice(k+1)}
    d=find(dir.replace(/^~(?=\/)/,ST.home)||'.');
    if(d&&d.type==='d'&&!d.prot)L=Object.keys(d.kids).filter(function(n){return n.indexOf(base)===0&&(n.charAt(0)!=='.'||base.charAt(0)==='.')});
  }
  L.sort();
  if(list){
    if(L.length)relist(inColumns(L.map(function(n){var x=d&&d.kids[n];return n+(!x?'':x.type==='d'?'/':x.type==='f'&&/x/.test(modeOf(x))?'*':'')})),buf);
    return;
  }
  if(!L.length)return;
  setBuf(pre+dir+common(L));
}
function ctlC(){return PH.echoCtl&&!PH.echoCtl()?'':'^C'} /* the tty's echo of ^C. PH.echoCtl: a machine whose tty may have echoctl off (Linux's -echoctl), which
                                                      echoes the ^C character itself, showing nothing (so the shell's newline after it leaves the line blank) */
function cursorLine(){var d=document.createElement('div');d.className='line';d.appendChild(cursor);out.appendChild(d);trim(out,240);return d} /* the cursor at the start of a new line */
function echoAtCursor(s,open){ /* s (a ^C) where a glass terminal's cursor is: after a whole line, at the start of the next; typing: output with no
                                  newline going out in that line now, which the echo goes after. open: what comes next goes on in that line */
  var ln=cursor.parentNode;if(!ln)return;
  var typing=GL.n>0&&ln===out.lastElementChild&&ln.opening;
  if(!(SS.OPEN&&SS.OPEN===ln)&&!typing)ln=cursorLine();
  atCursor(s);if(open&&ln===out.lastElementChild&&!typing)SS.OPEN=JOIN=ln;
}
function intEcho(open){echoAtCursor(ctlC(),open)} /* the tty's ^C for a running command (bash, dash). open: the shell goes on, in that line */
function intDrop(){dropTyped(ctlC())} /* dash reading its line: the tty echoes ^C and throws away what was typed, and the read goes on in the same line */
function atCursor(s,rev){ /* text just before the cursor, where it is; rev: in reverse video, as a terminal driver's own echo (VMS's " Exit ") */
  var at=cursor.parentNode;if(!at)return;
  var n=document.createTextNode(s);if(rev){var sp=document.createElement('span');sp.className='rev';sp.appendChild(n);n=sp}
  at.insertBefore(n,cursor);
}
function driverEcho(q){ /* a machine's echo of a control key {says, rev, nl, cr, blank}: nl, on a line of its own (after a CR LF); cr, over the
                           start of the line it is in (a CR first: what it covers goes, what is beyond it stays). The line then ends */
  var ln=cursor.parentNode;if(!ln)return;
  if(SS.bufNode){SS.bufNode.data+=bufTail.data;bufTail.data=''}
  if(q.nl)cursorLine();
  else if(q.cr){
    var t=ln.textContent,k=q.says.length;
    while(ln.firstChild)ln.removeChild(ln.firstChild);ln.appendChild(cursor);
    if(t.length>k)ln.appendChild(document.createTextNode(t.slice(k)));
  }
  atCursor(q.says,q.rev);
  if(q.blank)cursorLine(); /* blank: an empty line after it */
}
function interrupt(){ /* ^C: stop whatever is typing and go back to the prompt */
  if(SS.bufNode&&!SS.READ&&SS.MODE==='wait'){leavePrompt();prompt(PROFILE.loginPrompt,'login');return} /* an idle line: ^C wakes it as RETURN does */
  var it=SH.intTrap(),busy=!(SS.bufNode&&!SS.READ),bsh=PROFILE.bash&&!SS.CSH; /* busy: a command is running */
  if(SH.V7SH()&&it===''&&busy){HOLD=false;resumeHeld();return} /* V7's sh after trap '' 2: SIG_IGN, which its children keep across exec. Nothing shows: the tty echoes no DEL, and no one prints a newline (V7 under simh) */
  if(bsh&&it===''&&busy&&!(SS.READ&&TRAP)){if(SS.READ)atCursor('^C');else intEcho(true);HOLD=false;resumeHeld();return} /* bash and dash: the same, and the tty's ^C stays in the line the command's output goes on in */
  if(bsh&&it===''&&!busy&&SS.MODE==='shell'){if(SS.DASH)intDrop();return} /* at the prompt: bash's readline gets no SIGINT and the line stays; dash's tty throws away what was typed, and the read goes on */
  if(bsh&&it&&!busy&&SS.MODE==='shell'&&SS.DASH){intDrop();SS.DPEND=it;return} /* dash catches it in its read, which goes on: the trap runs once a line has come */
  var sk=null,skThen=null; /* a trap that lets the shell go on: the command the ^C ends alone, and what the shell does then */
  if(busy&&!(SS.READ&&TRAP)){
    var top=SH.TRAPSTK.length?SH.TRAPSTK[0][2]:it,inner0=KS[KS.length-1]||null;
    if(SH.V7SH()&&it)sk=inner0; /* V7: the newlines, then the trap, then the next command */
    else if(bsh&&it&&(SS.SCRIPTS||SS.DASH)){sk=inner0;skThen=function(){var ln=cursor.parentNode;if(ln&&ln===out.lastElementChild)SS.OPEN=JOIN=ln;SH.trapRun(it)}} /* dash, and a script's bash: the trap, in the line of the ^C, then the next command */
    else if(bsh&&(it||top&&SS.SCRIPTS))sk=KS[0]||null; /* bash at the terminal: its loops end, but the commands after the one it was running go on; the trap does not run */
  }
  var q=PH.onInterrupt&&!(SS.bufNode&&!SS.READ&&SS.MODE!=='shell')?PH.onInterrupt(!!(SS.READ&&TRAP)):null; /* a machine's own QUIT (Multics): what it shows instead of ^C; true when a program takes the ^C itself */
  var take=false,sh=SH.V7SH()&&!(SS.bufNode&&!SS.READ)&&!(SS.READ&&TRAP); /* V7's sh with a command running, which gets the interrupt as its children do */
  if(sh){
    if(V7.trap[2]==null)SS.SHINT=true;else if(sk)skThen=function(){var j=SS.OPEN&&SS.OPEN===out.lastElementChild?0:1,m=SS.SHNL;SS.SHNL=0;for(;j<m;j++)typeLine('');SH.trapRun(it)};
    if(!(q&&typeof q==='object'&&q.take))SS.SHNL=SS.INWAIT?0:Math.max(0,(SS.FGN[0]?1:0)+(SS.FGN.length>1&&SS.FGN[SS.FGN.length-1]?1:0)-(q&&q.caught||0)); /* q.caught: how many of them catch it and exit of their own accord */
    if(q==null&&!SS.READ)q={fresh:true}; /* the echo at the start of the line after the command's */
  }
  SS.INWAIT=false;
  if(bsh&&busy&&!SS.READ&&q==null){intEcho(!!skThen);q=''} /* bash and dash: the ^C on a line of its own, unless the shell goes on in it */
  if(q&&typeof q==='object'){
    if(q.same&&(SS.bufNode||GL.n)&&cursor.parentNode){JOIN=cursor.parentNode;JOIN.attnCut=true} /* {says, same}: what it shows, and no new line: the next read goes on in this one, at a read or in a line cut short as it typed (VM/370's TERMINAL ATTN OFF) */
    take=!!q.take; /* {take}: a running program catches the interrupt while it computes, no read up: its handler runs and it goes on */
    if(q.nl||q.cr||q.rev){ /* the machine's terminal driver echoes it its own way ({says, rev, nl, cr, blank}: driverEcho) */
      driverEcho(q);
      q='';
    }else
    if(q.fresh&&!SS.bufNode&&cursor.parentNode){ /* {fresh}: a running program's ^C, echoed where a glass terminal's cursor is; what comes next (its handler's output, or the prompt) goes on in that line */
      echoAtCursor(q.says==null?'^C':q.says,true);
      q='';
    }else q=q.says;
  }
  if(q!==''&&(q!=null||ctlC()))atCursor(q==null?'^C':q);
  if(take){HOLD=false;resumeHeld();return}
  HOLD=false; /* and, as the tty did, undo a ^S: nothing waits for a ^Q that will not come */
  if(TELE.on&&buf)dropTyped(''); /* V7's flushtty: what was typed ahead is thrown away; what the paper shows of it stays */
  if(SS.READ&&TRAP){finishRead(INT);return}
  if(SS.bufNode&&!SS.READ){ /* at a prompt: give up on this line */
    if(SS.MODE!=='shell')return;
    leavePrompt();
    if(SH.V7SH()&&V7.trap[2]){SH.run(V7.trap[2]);return} /* V7's sh: a trap set on 2 runs its command; '' (ignored), only the line goes */
    if(bsh&&it){var pl=cursor.parentNode,t0=pl&&pl.textContent;SS.OPEN=JOIN=pl;SS.STATUS=130;SS.SIGLIVE=true;queue(function(){SH.trapRun(it,false);queue(function(){if(pl&&(pl.textContent!==t0||out.lastElementChild!==pl))typeLine('');SS.STATUS=130;SS.SIGLIVE=true})});SH.nextPrompt();return} /* bash: the trap at once, in the line of the ^C; readline then starts a new line of its own */
    if(SH.V7SH()&&V7.trap[2]==null)SS.SHINT=true;
    prompt();
    return;
  }
  if(SS.FGJOB)SH.signal(SS.FGJOB,2,true); /* a job brought back with fg is the foreground's */
  if(sk){sk.dead=true;sk.then=skThen}else{SS.GEN++;SS.SINK=null;SS.STDIN=null} /* sk: the shell goes on, with what it has redirected */
  SS.STATUS=130;SS.SIGLIVE=true;
  wakeAll();
  resumeHeld();
  if(SS.READ)finishRead(null);
}
function eof(k){ /* ^D: end of input, or logout at an empty prompt */
  var q=k&&PH.onEof&&(SS.READ||SS.bufNode&&SS.MODE==='shell')?PH.onEof(k,!!SS.READ):null; /* a machine whose terminal driver echoes the end of a read its own way (VMS's ^Z: " Exit " in reverse video) */
  if(q){
    driverEcho(typeof q==='string'?{says:q}:q);
    if(SS.READ){finishRead(ttLine(buf)||null);return}
    leavePrompt();prompt();return; /* at the command prompt: it asks again */
  }
  if(SS.READ){finishRead(ttLine(buf)||null);return}
  if(SS.bufNode&&SS.MODE==='shell'&&buf&&B43&&SS.CSH&&has(CSHV,'filec')){filec(true);return} /* filec: ^D after a word lists what it could be */
  if(SS.bufNode&&SS.MODE==='shell'&&!buf&&!PROFILE.dos){leavePrompt();SH.run('exit')}
}
function ctrlKey(e){
  var k=(e.key||'').toLowerCase();
  if(PH.wreck.ctrl&&PH.wreck.ctrl(k)){e.preventDefault();return true} /* a wrecked machine's console: ^P, the VAX's halt */
  if(k==='c'){if(String(window.getSelection&&getSelection()))return false;interrupt()}
  else if(k==='d')eof('d');
  else if(k==='z'&&PROFILE.dos)eof('z');
  else if(k==='z'&&SH.control())SH.tstp();
  else if(k==='s')HOLD=true;
  else if(k==='q'){HOLD=false;resumeHeld()}
  else if(k==='u')setBuf('');
  else return false;
  e.preventDefault();
  return true;
}
function teleKey(e){ /* the teletype's own keys: ^G rings its bell; RUB OUT (Delete) is V7's interrupt; after a ^S any key starts the output again */
  var k=(e.key||'').toLowerCase();
  if(e.metaKey||e.altKey)return false;
  if(e.ctrlKey&&k==='g'){e.preventDefault();setBuf(buf+'\u0007');ttBell();return true} /* BEL goes into the line, and its echo rings */
  if(!e.ctrlKey&&e.target===kb&&/^(arrowleft|arrowright|home|end)$/.test(k)){e.preventDefault();return true} /* the carriage only goes on along the line */
  if(!e.ctrlKey&&k==='delete'&&!SS.KEYS){e.preventDefault();interrupt();return true}
  if(HOLD&&!(e.ctrlKey&&(k==='s'||k==='q'))&&(k.length===1||k==='enter')){HOLD=false;resumeHeld()}
  return false;
}
var NAMED=/^(Escape|Enter|Backspace|Tab|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|PageUp|PageDown)$/;
var ESCED=false; /* the last key was Escape: a Tab now takes the browser's focus out of the terminal, so a keyboard is never trapped in it */
function inTerm(t){ /* the terminal has the keyboard: its input, or nothing in particular (a link or a button in the page keeps its Tab) */
  return t===kb||t===document.body||t===document.documentElement||!!(t&&t.closest&&t.closest('#screen')&&!t.closest('a,button,input,select,textarea'));
}
var MODKEY=/^(Shift|Control|Alt|AltGraph|Meta|CapsLock)$/; /* a key that is only a modifier */
function keyName(e){return e.ctrlKey&&e.key.length===1?'C-'+e.key.toLowerCase():e.key} /* a key as programs are given it: 'a', 'Enter', 'C-c' for ^C */
document.addEventListener('keydown',function(e){
  if(START){startKey(e);return} /* a start program has the glass: the keys are its, wherever the focus is */
  if(e.target&&e.target.closest&&e.target.closest('.controls,#softkeys'))return; /* the monitor's own buttons keep their keys */
  keyed=null;
  if(e.key==='Tab'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&(ESCED||!inTerm(e.target))){ESCED=false;return} /* Escape then Tab (or Shift-Tab): the browser moves focus on, or back */
  if(!MODKEY.test(e.key))ESCED=e.key==='Escape'&&!e.ctrlKey&&!e.altKey&&!e.metaKey;
  if(SS.KEYS){ /* a full-screen program has every key */
    if(e.metaKey||e.altKey&&!SS.KEYS.all||e.isComposing)return;
    if(e.ctrlKey&&(e.key||'').toLowerCase()==='z'&&SH.tstp()){e.preventDefault();return} /* but ^Z, where there is job control: the tty's SIGTSTP */
    var name=keyName(e);
    if(SS.KEYS.all){ /* one that wants them: the keys a PC keyboard sends as escape sequences, and Alt as Meta (ESC before the key, M-x) */
      if(/^(Home|End|Delete|Insert|F([1-9]|1[0-2]))$/.test(name)){e.preventDefault();SS.KEYS(e.altKey?'M-'+name:name);return}
      if(e.altKey){
        var ak=/^Key([A-Z])$/.test(e.code||'')?e.code.slice(3).toLowerCase():/^Digit(\d)$/.test(e.code||'')?e.code.slice(5):e.key.length===1?e.key:NAMED.test(e.key)?e.key:null; /* the key's own letter, whatever Alt makes of it on a Mac */
        if(ak===null)return;
        if(e.shiftKey&&ak.length===1)ak=ak.toUpperCase();
        e.preventDefault();SS.KEYS((e.ctrlKey&&ak.length===1?'M-C-':'M-')+ak);return;
      }
    }
    if(TELE.on&&name==='Delete'&&!e.ctrlKey)name='C-c'; /* RUB OUT: V7's interrupt character */
    if(TELE.on&&name.length===1&&!(name=ttKey(name))){e.preventDefault();return} /* a key the teletype does not have */
    if(name.length===1||NAMED.test(name)||/^C-/.test(name)){e.preventDefault();if(name.length===1)keyed=name;SS.KEYS(name)}
    return;
  }
  if(TELE.on&&teleKey(e))return;
  if(e.ctrlKey&&!e.metaKey&&!e.altKey&&ctrlKey(e))return;
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.target===kb){if(!e.isComposing)navKey(e);return}
  if(e.key==='Enter'&&e.target.closest&&e.target.closest('a'))return; /* Enter on a focused link opens it */
  var k=e.key;
  if(navKey(e)){if(k==='PageUp'||k==='PageDown')return} /* paging keeps focus where it is, on a link say */
  else if(k==='Backspace'||k&&k.length===1){
    e.preventDefault();
    if(TELE.on)k=k==='Backspace'?TELE.erase:ttKey(k); /* no backspace key: V7's erase character */
    if(k){setBuf(k==='Backspace'?buf.slice(0,-1):buf+k);strike(k)}
  }
  else return;
  if(!coarse)kb.focus({preventScroll:true});
});

/* a phone has no escape or control keys, and vi and DOS need them: a small row of them on the glass. Where the bezel's
   controls are out of sight (a phone, a narrow window) the row also has SET-UP and the power button (.sys) */
var soft=document.createElement('div');soft.id='softkeys';soft.setAttribute('aria-label','Keys a phone does not have');
if(coarse)[['esc','Escape'],['^C','c'],['^D','d'],['^Z','z'],['tab','Tab']].forEach(function(b){
  var t=document.createElement('button');t.type='button';t.textContent=b[0];
  if(b[1]==='Escape')t.className='esc';
  t.addEventListener('click',function(e){
    e.stopPropagation();
    if(SU){if(b[1]==='Escape')suEscape();return} /* SET-UP is up: only esc means anything */
    var named=b[1].length>1;
    var sk=named?b[1]:'C-'+b[1];
    if(START){if(START.onkey)START.onkey(sk,null);return} /* a start program has the glass */
    if(SS.KEYS){if(!(b[1]==='z'&&SH.tstp()))SS.KEYS(sk)}
    else if(!named)ctrlKey({key:b[1],preventDefault:function(){}});
    else if(b[1]==='Tab')tabKey();
    else escKey();
    kb.focus({preventScroll:true});
  });
  soft.appendChild(t);
});
$('#screen').appendChild(soft);

/* ---------- the monitor's controls: SET-UP, the power lamp and the power button ----------
   On the bezel beside the badge; on a phone, where the bezel is too narrow for them, in the soft-key row instead
   (engine/phosphor.css shows one or the other). They come first in the page's order, so Escape then Tab reaches them. */
var PWRSVG='<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">'+
  '<path d="M12 3v8"/><path d="M7.1 6.2a7.5 7.5 0 1 0 9.8 0"/></svg>'; /* the power symbol, drawn: not every font has it */
function ctlButton(text,cls,label){
  var b=document.createElement('button');b.type='button';b.className=cls;b.setAttribute('aria-label',label);
  if(text)b.textContent=text;else b.innerHTML=PWRSVG;
  return b;
}
var SUKEYS=[],PWR=[],LED=null; /* the SET-UP buttons and power buttons, bezel and soft-key row */
(function(){
  var bz=$('#bezel'),ctl=document.createElement('div');ctl.className='controls';
  var SL='SET-UP: the terminal\'s settings and pages',PL='Power: press to restart this machine, hold for the reset menu'; /* the buttons' names, bezel and soft-key row alike */
  var sb=ctlButton('SET-UP','setupkey',SL),pb=ctlButton('','power',PL);
  LED=document.createElement('span');LED.className='led';LED.setAttribute('aria-hidden','true');
  ctl.appendChild(sb);ctl.appendChild(LED);ctl.appendChild(pb);
  if(bz)bz.insertBefore(ctl,bz.firstChild);
  var ss=ctlButton('SET-UP','sys setupkey',SL),ps=ctlButton('','sys power',PL);
  soft.appendChild(ss);soft.appendChild(ps);
  SUKEYS=[sb,ss];PWR=[pb,ps];
  SUKEYS.forEach(function(b){
    b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-expanded','false');
    b.addEventListener('click',function(e){e.stopPropagation();if(SU)suClose();else suOpen()});
  });
  PWR.forEach(powerButton);
  if(kb&&$('#stage'))document.body.insertBefore(kb,$('#stage')); /* the input first, then the controls: Escape and Tab go from one to the other */
})();

/* ---------- the power button: a quick press restarts the machine, a hold (HOLDMS) opens the reset menu ---------- */
var HOLDMS=1500,PRESSED=0,NOHOLD=false; /* PRESSED: when a press was last handled by pointer or key, so the click that follows it is not taken again */
function powerButton(b){
  var t=null,on=false;
  function down(){
    if(on)return;on=true;
    var menu=!NOHOLD; /* as it is when the press starts */
    if(menu){b.classList.add('hold');if(LED)LED.classList.add('hold')} /* the ring and the amber lamp only where a hold opens the menu */
    t=setTimeout(function(){t=null;end();if(menu)suReset()},HOLDMS);
  }
  function end(){on=false;b.classList.remove('hold');if(LED)LED.classList.remove('hold')}
  function up(go){
    if(!on)return;
    PRESSED=Date.now();
    var quick=t!==null;clearTimeout(t);t=null;end();
    if(quick&&go)powerCycle();
  }
  b.addEventListener('pointerdown',function(e){if(e.button)return;e.stopPropagation();try{b.setPointerCapture(e.pointerId)}catch(x){}down()});
  b.addEventListener('pointerup',function(e){e.stopPropagation();up(true)});
  b.addEventListener('pointercancel',function(){up(false)});
  b.addEventListener('lostpointercapture',function(){up(false)});
  b.addEventListener('contextmenu',function(e){e.preventDefault()}); /* a long touch is the hold, not the browser's menu */
  b.addEventListener('keydown',function(e){
    if(e.key!=='Enter'&&e.key!==' ')return;
    e.preventDefault();e.stopPropagation();
    if(!e.repeat)down();
  });
  b.addEventListener('keyup',function(e){if(e.key!=='Enter'&&e.key!==' ')return;e.preventDefault();e.stopPropagation();up(true)});
  b.addEventListener('blur',function(){up(false)});
  b.addEventListener('click',function(e){ /* a click no pointer or key made (a screen reader's): a quick press */
    e.stopPropagation();
    if(Date.now()-PRESSED<600||e.detail)return;
    powerCycle();
  });
}
function crtOff(){term.classList.remove('idle');$('#crt').classList.add('off')} /* the picture collapses to a dot (engine/phosphor.css #crt.off) */
function powerCycle(){ /* the picture collapses, the lamp goes out, and the machine starts again as a reload would */
  if(SU)suClose(true);
  crtOff();
  if(LED)LED.classList.add('out');
  announce('Power off. Restarting.');
  setTimeout(function(){PH.reboot()},calm.matches?100:750);
}

/* ---------- SET-UP: the terminal's own screen, drawn on the glass over the machine's ----------
   The settings (Fill, Sound, Effects, and Teletype where the site offers it on this machine) and eight labelled keys
   along the bottom: f1 HELP, f2 CONNECT, f3 ABOUT, f4 MAIL, f5 SOURCE, f6 the site's own == command: == pages, f7 the
   machine's own keys (Phosphor.setupKey: the owner's hands at the machine, such as a drive's diskettes or a reset button),
   f8 DEFAULTS. f6 and f7 show the first of theirs; with several, the key then reads MORE and steps through them. While it
   is up the machine gets no keys at all, and it goes on exactly where it was once SET-UP closes. The same screen, without
   the keys, is the power button's reset menu. */
var SU=null; /* while it is up: {el, body, hint, keys, mode: 'main' | 'page' | 'connect' | 'choose' | 'reset', grp: the f-key
  (5 or 6, counted from 0) whose page or list is showing, gi: which of its items, ...} */
var ROMV=(function(){ /* the ROM version the self-test shows, if the machine's has one */
  var L=(PROFILE.raw.banner||[]).concat((PROFILE.sec.banner||[]).map(function(l){return lineOf(l)[0]}));
  for(var i=0;i<L.length;i++){var m=String(L[i]).match(/\bROM\s+(V\s*[\d.]+)/i);if(m)return m[1].toUpperCase()}
  return 'V1.07';
})();
function suSettings(){ /* the rows: label, hotkey, values, what is in use, what it is */
  var R=[
    {k:'fill',name:'Fill',key:'f',vals:['on','off'],now:function(){return PH.fillGlass()?'on':'off'},set:function(v){PH.fillGlass(v==='on')},what:'bigger screen'},
    {k:'sound',name:'Sound',key:'s',vals:['on','off'],now:function(){return SND.clicks?'on':'off'},
      set:function(v){if(!PH.sound(v==='on'))suSay('no sound hardware detected.')},what:'keyclicks'},
    {k:'effects',name:'Effects',key:'e',vals:['auto','full','lite'],now:function(){return FX.mode},set:function(v){PH.effects(v)},
      what:function(){var x=PH.effects();return 'tube effects'+(x.mode==='auto'?' (now '+(x.lite?'lite':'full')+')':'')}}
  ];
  if(TELE.ok)R.push({k:'teletype',name:'Teletype',key:'t',vals:['on','off'],now:function(){return TELE.on?'on':'off'},
    set:function(v){PH.teletypeMode(v==='on')},what:'Model 33 on this machine'});
  return R;
}
function suPages(){ /* the site's own == command: == sections, every one, by its first name: f6 */
  return PROFILE.commands.filter(function(c){return c.site});
}
function suLabels(){ /* the eight keys: [label, what it does, available, lit, one of a group (f6, f7), what it is] */
  var P6=suPages(),K7=PH.setupKeys;
  var L=[
    ['HELP',function(){suPage('HELP',PH.helpLines().concat(suKeyHelp()))},true],
    ['CONNECT',suConnect,true],
    ['ABOUT',function(){suPage('ABOUT',PROFILE.about)},PROFILE.about.length>0],
    ['MAIL',function(){suPage('MAIL',PH.mailLines())},true],
    ['SOURCE',function(){suPage('SOURCE',PH.sourceLines())},true]
  ];
  L.forEach(function(x){x[3]=SU.on===x[0]});
  L.push(suGroup(5,P6.map(function(c){return {label:c.names[0].toUpperCase(),help:c.help,run:function(){suPage(c.names[0].toUpperCase(),c.body)}}})));
  L.push(suGroup(6,K7.map(function(k){return {label:k.label,help:suHelpOf(k),run:function(){suMachineKey(k)}}})));
  L.push(['DEFAULTS',suDefaults,true,false]);
  return L;
}
function suGroup(n,items){ /* f6 or f7: the first item; while one of them is showing and there are several, MORE, for the next */
  if(!items.length)return ['',null,false,false];
  var on=SU.grp===n&&SU.mode!=='main',i=on?(SU.gi+1)%items.length:0,more=on&&items.length>1;
  return [more?'MORE':items[0].label,function(){SU.grp=n;SU.gi=i;items[i].run()},true,on,true,more?'the next: '+items[i].label.toLowerCase():items[0].help];
}
function suHelpOf(k){return typeof k.help==='function'?String(k.help()||''):String(k.help||'')}
function suKeyHelp(){ /* the machine's own keys, at the foot of the HELP page */
  var K=PH.setupKeys;
  if(!K.length)return [];
  return ['',"set-up's keys for this machine (f7"+(K.length>1?', more for the next':'')+'):'].concat(suKeyRows(K.map(function(k){return [k.label.toLowerCase(),suHelpOf(k)]})));
}
function suKeyRows(L,trim){ /* [name, what it is] rows of HELP's lists, each wrapping under its description; trim: no blanks left at the end */
  return L.map(function(h){var t='  '+h[0].padEnd(13)+' '+h[1];return [trim?t.replace(/ +$/,''):t,'',{hang:16}]});
}
function suStart(mode,on,title){ /* SET-UP's body emptied for a page of its own: mode, what is on, title after SET-UP (null: none) */
  SU.mode=mode;SU.on=on;SU.confirm=false;
  SU.head.querySelector('.su-title').textContent=title===null?'SET-UP':'SET-UP  '+title;
  var B=SU.body;B.textContent='';B.scrollTop=0;
  return B;
}
function suPickButton(text,indent,onPick,cls){ /* an item of a list that can be chosen, its lines wrapping under its text (indent) */
  var b=suEl('button','line su-pick'+(cls||''));b.type='button';
  b.textContent=text;b.style.paddingLeft=indent+'ch';b.style.textIndent='-'+indent+'ch';
  b.addEventListener('click',onPick);
  return b;
}
var SUAPI={ /* what a machine's key is given: its pages, lists and words in SET-UP, and the way out of it */
  page:function(title,lines){if(SU)suPage(String(title).toUpperCase(),Array.isArray(lines)?lines:[])},
  choose:function(title,items,done){if(SU)suChoose(String(title).toUpperCase(),Array.isArray(items)?items:[],done)},
  say:function(msg){suSay(String(msg))},
  close:function(){suClose(true)}
};
function suMachineKey(k){
  try{k.run(SUAPI)}catch(e){console.error(e);suSay('that key did nothing.')}
}
function suEl(tag,cls,text){var d=document.createElement(tag);if(cls)d.className=cls;if(text!=null)d.textContent=text;return d}
function suLine(l,c){ /* one line of a page, as the glass shows it: links, struck text, gaps and colours, without the typing */
  var x=lineOf(l),t=PROFILE.up(String(x[0])),o=x[2]||{},d=suEl('div','line'+(x[1]?' '+x[1]:'')+(o.row?' row':'')),host=lineFrame(d,o),at=host;
  for(var i=0;i<t.length;i++){
    var ch=t.charAt(i);
    if(ch==='\u0001'){var s=suEl('s');host.appendChild(s);at=s;continue}
    if(ch==='\u0002'){at=host;continue}
    if(ch==='\u0003'){
      var j=t.indexOf('\u0004',i+1);if(j<0)j=t.length;
      var g=suEl('span','gap');g.dataset.n=j-i-1;g.dataset.f=t.charAt(i+1)||' ';g.dataset.w=t.replace(/[\u0001-\u0005]/g,'').length;
      host.appendChild(g);squeeze(g,c);at=host;i=j;continue;
    }
    if(ch==='\u0005'){var k=kCls(t.charAt(++i));if(k){var ks=suEl('span',k);host.appendChild(ks);at=ks}else at=host;continue}
    if(at.lastChild&&at.lastChild.nodeType===3)at.lastChild.data+=ch;else at.appendChild(document.createTextNode(ch));
  }
  return d;
}
function suCols(){ /* characters across SET-UP's body */
  var b=SU.body,cw=charBox(b).width/10;
  return cw>0?Math.floor(b.clientWidth/cw+.01):999;
}
function suSay(t){ /* a word on the hint line, until the next key; and to a screen reader */
  if(!SU)return;
  SU.hint.textContent='  '+t;SU.said=true;
  announce(t);
}
function suHint(){
  if(!SU)return;
  SU.said=false;
  SU.hint.textContent='  '+({main:'Up/Down move   Left/Right change   Escape leaves',page:'Up/Down scroll   Escape goes back',
    connect:'Up/Down choose   Enter connects   Escape goes back',choose:'Up/Down choose   Enter picks   Escape goes back',
    reset:'Up/Down choose   Enter confirms   Escape cancels'})[SU.mode];
}
function suOpen(){
  if(SU)return;
  var el=suEl('div');el.id='setup';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','SET-UP');el.tabIndex=-1;
  var head=suEl('div','line rev su-head'),conn=suEl('div','line su-conn'),body=suEl('div','su-body'),hint=suEl('div','line dim su-hint'),keys=suEl('div','su-keys');
  var left=suEl('span','',' PHOSPHOR-9'); /* a narrow glass leaves out VIDEO TERMINAL and the ROM (engine/phosphor.css) */
  left.appendChild(suEl('span','su-long',' VIDEO TERMINAL'));left.appendChild(document.createTextNode('  '));left.appendChild(suEl('span','su-title','SET-UP'));
  head.appendChild(left);head.appendChild(suEl('span','su-rom','ROM '+ROMV+' '));
  var nm=CAT&&CAT.name||ST.hostname,mach=suEl('span','su-mach');
  mach.appendChild(suEl('b','',nm));mach.appendChild(document.createTextNode('\u00a0\u00a0('+PROFILE.year+')')); /* the name and its year wrap as one, before the name */
  conn.appendChild(document.createTextNode(' Connected to: '));conn.appendChild(mach);
  [head,conn,body,hint,keys].forEach(function(x){el.appendChild(x)});
  el.addEventListener('click',function(e){e.stopPropagation()}); /* clicks on SET-UP stay in it (the glass would hand the keyboard back to the machine) */
  var crt=$('#crt');
  SU={el:el,body:body,hint:hint,keys:keys,head:head,mode:'main',sel:0,grp:null,gi:0,off:crt.classList.contains('off')};
  crt.classList.remove('off'); /* a machine that has shut down: the picture comes back for SET-UP, and goes again after */
  crt.appendChild(el);
  term.setAttribute('aria-hidden','true');
  document.documentElement.classList.add('setup');
  SUKEYS.forEach(function(b){b.setAttribute('aria-expanded','true')});
  suMain();
  el.focus({preventScroll:true});
  suFocus();
  var S=suSettings();
  announce('SET-UP. '+S.map(function(r){return r.name+' '+r.now()}).join(', ')+'. Up and down move, left and right change, F1 to F8 the keys along the bottom, Escape leaves.');
}
function suClose(quiet){
  if(!SU)return;
  if(SU.off)$('#crt').classList.add('off');
  SU.el.remove();SU=null;
  term.removeAttribute('aria-hidden');
  document.documentElement.classList.remove('setup');
  SUKEYS.forEach(function(b){b.setAttribute('aria-expanded','false')});
  if(!quiet)announce('SET-UP closed.');
  if(!coarse)kb.focus({preventScroll:true});
}
function suKeys(){ /* the labelled keys along the bottom */
  var K=SU.keys;K.textContent='';
  if(SU.mode==='reset'){K.hidden=true;return}
  K.hidden=false;
  SU.labels=suLabels();
  SU.labels.forEach(function(L,i){
    var b=suEl('button','su-key'+(L[3]&&L[0]?' on':''));b.type='button';
    b.appendChild(suEl('span','su-fn','f'+(i+1)));b.appendChild(suEl('span','su-lab',L[0]||'\u00a0'));
    b.setAttribute('aria-label','F'+(i+1)+(L[0]?' '+L[0].toLowerCase()+(L[5]?': '+L[5]:''):' (none)'));
    if(L[5])b.title=L[5];
    if(!L[2])b.disabled=true;
    b.addEventListener('click',function(){suPress(i)});
    K.appendChild(b);
  });
}
function suPress(i){
  var L=SU&&SU.labels&&SU.labels[i];
  if(!L||!L[2]||!L[1])return;
  if(!L[4])SU.grp=null;
  if(SU.mode==='choose')SU.done=null; /* a list left by another key: its machine is not told */
  L[1]();
}
function suMain(){ /* the settings */
  SU.grp=null;SU.done=null;
  var B=suStart('main',null,null);
  B.appendChild(suEl('div','line',''));
  SU.rows=suSettings();
  SU.sel=Math.min(SU.sel,SU.rows.length-1);
  SU.rows.forEach(function(r,i){
    var b=suEl('button','line su-item');b.type='button';
    b.addEventListener('click',function(e){
      SU.sel=i;
      var v=e.target.closest&&e.target.closest('[data-v]');
      if(v)suSet(r,v.dataset.v);else suChange(r,1);
    });
    B.appendChild(b);
  });
  suRows();suKeys();suHint();
}
function suRows(){ /* each row as it stands: the value in use in brackets, the selected row in reverse */
  var B=SU.body.querySelectorAll('.su-item');
  SU.rows.forEach(function(r,i){
    var b=B[i],now=r.now(),what=typeof r.what==='function'?r.what():r.what;b.textContent='';
    var lab=suEl('span','su-name'+(i===SU.sel?' rev':''));
    lab.appendChild(document.createTextNode(' '));lab.appendChild(suEl('u','',r.name.charAt(0)));lab.appendChild(document.createTextNode(r.name.slice(1).padEnd(11)));
    r.vals.forEach(function(v){
      var c=v.length<3?' '+v+' ':v; /* [ ON ] [OFF] [AUTO]: the one in use in capitals, in brackets */
      var o=suEl('span','su-val','');o.dataset.v=v;o.textContent=v===now?'['+c.toUpperCase()+']':' '+c+' ';
      lab.appendChild(o);lab.appendChild(document.createTextNode(' '));
    });
    b.appendChild(lab);
    b.appendChild(suEl('span','su-what','  '+what));
    b.setAttribute('aria-label',r.name+': '+now+'. '+what);
    b.classList.toggle('sel',i===SU.sel);
  });
}
function suFocus(){ /* the keyboard's focus follows the selected row, so a screen reader reads it */
  if(!SU)return;
  var B=SU.body.querySelectorAll('.su-item,.su-pick'),b=B[SU.sel];
  if(b)b.focus({preventScroll:false});else SU.el.focus({preventScroll:true});
}
function suChange(r,d){var i=r.vals.indexOf(r.now());suSet(r,r.vals[(i+d+r.vals.length)%r.vals.length])}
function suSet(r,v){
  if(SU.confirm)suHint();
  SU.confirm=false;
  if(v!==r.now())r.set(v);
  if(!SU)return;
  suRows();suFocus();
  if(!SU.said)announce(r.name+' '+r.now());
}
function suDefaults(){ /* f8: the settings back to the site's own, after a one-line question */
  if(SU.mode!=='main')suMain();
  SU.confirm=true;
  var h=SU.hint;h.textContent='  Settings back to their defaults? ';
  [['Y','yes'],['N','no']].forEach(function(x){
    var b=suEl('button','su-yn','['+x[0]+']');b.type='button';b.setAttribute('aria-label',x[1]);
    b.addEventListener('click',function(){suYes(x[0]==='Y')});
    h.appendChild(b);h.appendChild(document.createTextNode(' '));
  });
  announce('Settings back to their defaults? Y or N.');
}
function suYes(y){
  if(!SU||!SU.confirm)return;
  SU.confirm=false;
  if(!y){suHint();suFocus();return}
  PH.fillGlass(false);PH.effects(PROFILE.effects);
  if(SND.clicks!==PROFILE.sound)PH.sound(PROFILE.sound);
  if(TELE.ok&&TELE.on)PH.teletypeMode(false);
  SETKEYS.forEach(function(k){PH.save(k,null)});
  if(!SU)return;
  suRows();suFocus();suSay('Settings back to their defaults.');
}
function suPage(title,lines){ /* a page of text in the body: HELP, ABOUT, MAIL, SOURCE and the site's own */
  var B=suStart('page',title,title),c=suCols();
  (lines.length?lines:['(nothing here.)']).forEach(function(l){B.appendChild(suLine(l,c))});
  suKeys();suHint();
  SU.el.focus({preventScroll:true});
  announce(title+'. '+lines.map(function(l){return plain(lineOf(l)[0])}).filter(function(x){return x.trim()}).join(' / '));
}
function suConnect(){ /* f2: the machines on the line; the one chosen boots from cold */
  var B=suStart('connect','CONNECT','CONNECT');
  var L=PH.connectList(),picks=[],any=L.some(function(x){return x.id});
  B.appendChild(suEl('div','line',any?'machines on the line:':'no machines to connect to.'));
  L.forEach(function(x){
    if(!x.id){B.appendChild(suLine([String(x.text||''),'dim',x.href?{href:x.href}:{}],suCols()));return}
    var n=picks.length,b=suPickButton((x.current?'* ':'  ')+String(x.id).padEnd(8)+' '+(x.name||'')+(x.year?' ('+x.year+')':'')+(x.note?'  '+x.note:''),11,function(){SU.sel=n;suPicks();suGo(x)});
    b.setAttribute('aria-label',(x.name||x.id)+(x.year?', '+x.year:'')+(x.note?', '+x.note:'')+(x.current?', connected now':''));
    picks.push(x);B.appendChild(b);
  });
  SU.picks=picks;
  SU.sel=Math.max(0,picks.findIndex(function(x){return x.current}));
  suPicks();suKeys();suHint();suFocus();
  announce(any?'Connect. '+picks.map(function(x){return (x.current?'connected now: ':'')+(x.name||x.id)}).join(', ')+'. Up and down choose, Enter connects.':'Connect. No machines to connect to.');
}
function suPicks(){var B=SU.body.querySelectorAll('.su-pick');for(var i=0;i<B.length;i++)B[i].classList.toggle('sel',i===SU.sel)}
function suChoose(title,items,done){ /* a machine's pick list: items {text, value, current, disabled}; one with no value is a line
  of text. done(value) when one is chosen, done(null) on Escape (after SET-UP is back at its settings) */
  var B=suStart('choose',title,title),picks=[],c=suCols();SU.done=typeof done==='function'?done:null;
  items.forEach(function(x){
    if(!x||typeof x!=='object')return;
    if(x.value===undefined){B.appendChild(suLine([String(x.text||''),x.dim?'dim':''],c));return}
    var n=picks.length,b=suPickButton(PROFILE.up((x.current?'* ':'  ')+String(x.text||'')),2,function(){SU.sel=n;suPicks();suPicked()},x.disabled?' dim':'');
    b.setAttribute('aria-label',String(x.text||'')+(x.current?', in use now':'')+(x.disabled?', not available':''));
    if(x.disabled)b.setAttribute('aria-disabled','true');
    picks.push(x);B.appendChild(b);
  });
  SU.picks=picks;
  var first=picks.findIndex(function(x){return !x.disabled});
  SU.sel=Math.max(0,first);
  suPicks();suKeys();suHint();suFocus();
  announce(title+'. '+items.filter(function(x){return x&&typeof x==='object'}).map(function(x){return String(x.text||'')+(x.current?' (in use now)':'')+(x.value!==undefined&&x.disabled?' (not available)':'')}).join(', ')+'. Up and down choose, Enter picks.');
}
function suPicked(){ /* Enter or a click on the selected item of a machine's list */
  var x=SU.picks[SU.sel],f=SU.done;
  if(!x)return;
  if(x.disabled){suSay('not available.');return}
  SU.done=null;
  if(f)try{f(x.value)}catch(e){console.error(e)}
}
function suStep(d){ /* the next item of a list that can be chosen, d: -1 or 1 */
  var n=SU.picks.length,i=SU.sel;
  for(var k=0;k<n;k++){i=(i+d+n)%n;if(SU.mode!=='choose'||!SU.picks[i].disabled)break}
  SU.sel=i;
}
function suChooseBack(){ /* Escape from a machine's list: the settings, and the machine is told none was chosen */
  var f=SU.done;SU.done=null;
  suMain();suFocus();
  if(f)try{f(null)}catch(e){console.error(e)}
}
function suGo(x){
  if(x.current&&typeof x.go!=='function'){suSay('already on '+x.id+'.');return} /* the one on now, unless the site gave it a go() of its own */
  suSay('connecting to '+x.id+'...');
  setTimeout(function(){
    if(typeof x.go==='function')x.go();else PH.connectTo(x.id);
  },600);
}
function suReset(){ /* the power button held: what to put back as it came */
  if(!SU)suOpen();
  var B=suStart('reset',null,null);
  SU.head.querySelector('.su-title').textContent='RESET';
  SU.el.setAttribute('aria-label','Reset');
  var box=suEl('div','su-box');
  ['Reset to factory condition?','',
   'This puts the machine back as it came: your files, its disks and any damage are erased. '+(TELE.ok?'Fill, sound, effects and the teletype are':'Fill, sound and effects are')+' kept, unless you choose otherwise.',''
  ].forEach(function(t){box.appendChild(suEl('div','line',t))});
  var O=[['This machine',false,false],['This machine and the settings',false,true],['All machines',true,false],['All machines and the settings',true,true],['Cancel']];
  SU.picks=O;
  O.forEach(function(o,i){
    var b=suEl('button','line su-pick','[ '+o[0]+' ]');b.type='button';
    b.addEventListener('click',function(){SU.sel=i;suPicks();suResetGo(o)});
    box.appendChild(b);
  });
  B.appendChild(box);
  SU.sel=O.length-1; /* Cancel, until another is chosen */
  suPicks();suKeys();suHint();suFocus();
  announce('Reset to factory condition? This machine; this machine and the settings; all machines; all machines and the settings; or Cancel. Up and down choose, Enter confirms, Escape cancels.');
}
function suResetGo(o){
  if(o.length<2){suClose();return}
  resetStore(o[1],o[2]);
  suSay('Reset. Restarting.');
  powerCycle();
}
function suEscape(){
  if(!SU)return;
  if(SU.confirm){suYes(false);return}
  if(SU.mode==='choose'){suChooseBack();return}
  if(SU.mode==='page'||SU.mode==='connect'){suMain();suFocus();return}
  suClose();
}
/* SET-UP's keys, ahead of everything else in the page: the machine and its programs see none of them */
window.addEventListener('keydown',function(e){
  if(!SU)return;
  var t=e.target,k=e.key;
  if(t&&t.closest&&!t.closest('#setup')&&t.closest('button'))return; /* the bezel's own buttons keep their keys */
  e.stopPropagation();
  if(e.ctrlKey||e.metaKey||e.altKey)return; /* the browser's own shortcuts */
  if(k==='Tab')return; /* moves the browser's focus through SET-UP's buttons and links, and on out of it */
  var onBtn=t&&t.closest&&t.closest('#setup button,#setup a');
  if(SU.said)suHint();
  var m=/^F([1-8])$/.exec(k);
  if(m){e.preventDefault();if(SU.mode!=='reset')suPress(+m[1]-1);return}
  if(/^F(9|1[0-2])$/.test(k))return;
  e.preventDefault();
  if(k==='Escape'){suEscape();return}
  if(SU.confirm){if(/^[yY]$/.test(k)||k==='Enter')suYes(true);else if(/^[nN]$/.test(k))suYes(false);return}
  if((k==='Enter'||k===' ')&&onBtn&&!(onBtn.classList.contains('su-item')||onBtn.classList.contains('su-pick'))){onBtn.click();return} /* a key or a link with the focus */
  if(SU.mode==='main'){
    var r=SU.rows[SU.sel];
    if(k==='ArrowUp'||k==='ArrowDown'){SU.sel=(SU.sel+(k==='ArrowUp'?-1:1)+SU.rows.length)%SU.rows.length;suRows();suFocus()}
    else if(k==='ArrowLeft'||k==='ArrowRight')suChange(r,k==='ArrowLeft'?-1:1);
    else if(k==='Enter'||k===' ')suChange(r,1);
    else if(k.length===1){
      var i=SU.rows.findIndex(function(x){return x.key===k.toLowerCase()});
      if(i>=0){SU.sel=i;suChange(SU.rows[i],1)}
    }
    return;
  }
  if(SU.mode==='connect'||SU.mode==='reset'||SU.mode==='choose'){
    if(!SU.picks.length){if(k==='Backspace')suEscape();return}
    if(k==='ArrowUp'||k==='ArrowDown'||k==='ArrowLeft'||k==='ArrowRight'){suStep(k==='ArrowUp'||k==='ArrowLeft'?-1:1);suPicks();suFocus()}
    else if(k==='Enter'||k===' '){if(SU.mode==='connect')suGo(SU.picks[SU.sel]);else if(SU.mode==='choose')suPicked();else suResetGo(SU.picks[SU.sel])}
    else if(k==='Backspace'&&SU.mode!=='reset')suEscape();
    return;
  }
  var B=SU.body,h=B.clientHeight,lh=parseFloat(getComputedStyle(B).fontSize)*1.28||16; /* a page */
  if(k==='ArrowUp'||k==='ArrowDown')B.scrollTop+=(k==='ArrowUp'?-1:1)*lh;
  else if(k==='PageUp'||k==='PageDown'||k===' ')B.scrollTop+=(k==='PageUp'?-1:1)*.9*h;
  else if(k==='Home')B.scrollTop=0;
  else if(k==='End')B.scrollTop=B.scrollHeight;
  else if(k==='Backspace'){suMain();suFocus()}
},true);

/* tap-to-type: focus on click (not pointerdown), refocus once if the OS bounces it */
var lastTap=0,bounced=false;
$('#stage').addEventListener('click',function(e){
  if(e.target.closest('a,button')||SU||START)return; /* a link, the monitor's buttons, SET-UP: they keep the keyboard; a start program wants none */
  lastTap=Date.now();bounced=false;
  kb.focus({preventScroll:true});
});
kb.addEventListener('blur',function(){
  if(!bounced&&!SU&&Date.now()-lastTap<700){bounced=true;setTimeout(function(){kb.focus({preventScroll:true})},0)}
});
kb.addEventListener('focus',function(){ /* the keyboard slides in over about a third of a second, and the browser may scroll on the way */
  [60,250,500].forEach(function(t){setTimeout(fitViewport,t)});
});

/* ---------- cable ---------- */
var NS='http://www.w3.org/2000/svg';
function path(d,stroke,w){
  var p=document.createElementNS(NS,'path');
  p.setAttribute('d',d);p.setAttribute('fill','none');p.setAttribute('stroke',stroke);
  p.setAttribute('stroke-width',w);p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');
  return p;
}
/* cord settings come from site/config.js */
var CORD=PROFILE.cord,rx=CORD.width/2,sw=CORD.thickness,edge=sw+1.4,gap=CORD.gap,tilt=.35;
var pitch=edge+gap;                        /* drop per turn = cord + rim + gap. gap 0 = turns touching */
var narrow=matchMedia('(max-width:640px)'); /* a phone: the cable sits under the monitor in a fixed height */
var turns,coilLen;
function coilFor(){ /* "cord desktop" turns on a wide screen, "cord turns" on a phone */
  turns=Math.max(1,Math.round(!narrow.matches&&CORD.desktop?CORD.desktop:CORD.turns));
  coilLen=2*tilt*rx+(turns+.5)*pitch;
}
coilFor();
var lastW,lastH,lastNub; /* what the cable was last drawn for */
function drawCable(){
  var t=turns;coilFor();if(turns!==t)lastW=null; /* crossing the phone width changes the coil */
  var nub=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nub'))||11; /* strain-relief bottom */
  /* cable height = nub + straight + coil + straight, so the two straights are always equal */
  var want=Math.round(nub+2*CORD.straight+coilLen); /* phone cable height; desktop fills the gap below the monitor */
  document.documentElement.style.setProperty('--cable',want+'px');
  var r=svg.getBoundingClientRect(),W=r.width,H=r.height;
  if(!W||!H){W=960;H=want} /* never bail: hidden/pre-layout still gets a cable */
  if(W===lastW&&H===lastH&&nub===lastNub)return; /* the drawing depends only on these */
  lastW=W;lastH=H;lastNub=nub;
  svg.setAttribute('viewBox','0 0 '+W+' '+H);
  var cx=W/2,TAU=Math.PI*2;
  var lead=Math.max(0,(H-nub-coilLen)/2);
  var y0=nub+lead+tilt*rx,steps=40,N=turns*steps+steps/2;
  function f(v){return v.toFixed(2)}
  var pts=[],ay=0;
  for(var i=0;i<=N;i++){
    var t=Math.PI+i/steps*TAU;
    if(i)ay+=pitch/steps;
    pts.push([cx+rx*Math.sin(t),y0+ay+tilt*rx*Math.cos(t),Math.cos(t)>=0]);
  }
  var segs=[],cur=null;
  pts.forEach(function(q){
    if(!cur||cur.front!==q[2]){var prev=cur&&cur.p[cur.p.length-1];cur={front:q[2],p:prev?[prev]:[]};segs.push(cur)}
    cur.p.push(q);
  });
  function d(a){return 'M'+a.map(function(p){return f(p[0])+' '+f(p[1])}).join('L')}
  var e=pts[pts.length-1];
  var cord='M'+f(cx)+' -8L'+f(cx)+' '+f(pts[0][1]);
  /* coil hangs centered in whatever height the cable has, so the straight runs above and below
     stay equal; on desktop that height is the gap from the bezel to the bottom of the window */
  var drop=H+12-e[1];
  var tail='M'+f(e[0])+' '+f(e[1])+'C'+f(e[0])+' '+f(e[1]+drop*.45)+' '+f(cx+6)+' '+f(e[1]+drop*.7)+' '+f(cx+5)+' '+f(H+12);

  var E='#232723',C='#141715';
  function pair(dd,rim,rimW,core){sway.appendChild(path(dd,rim,rimW));sway.appendChild(path(dd,core,sw))} /* rim, then the core over it */
  sway.textContent='';
  segs.forEach(function(sg){if(!sg.front)pair(d(sg.p),'#1a1d1b',sw+1,'#0e100f')});
  pair(cord,E,edge,C);
  segs.forEach(function(sg){if(sg.front)pair(d(sg.p),'#2b302c',edge,C)});
  pair(tail,E,edge,C);
  /* idle sway at the coil bottom (cord sway setting), pivoting at the strain relief */
  svg.style.setProperty('--sa',(Math.atan(CORD.sway/Math.max(e[1],40))*180/Math.PI).toFixed(3)+'deg');
}
var raf=0;
function redraw(){cancelAnimationFrame(raf);raf=requestAnimationFrame(drawCable)}

/* visible height -> --app-h. On phones the soft keyboard shrinks the visual viewport but not
   100dvh, so without this the bottom of the monitor would sit behind the keyboard. */
var vv=window.visualViewport,lastVH=-1;
function fitViewport(){
  var h=Math.round(vv?vv.height*(vv.scale||1):window.innerHeight); /* *scale: pinch-zoom must not shrink the rig */
  if(vv&&vv.offsetTop)window.scrollTo(0,0);
  if(h===lastVH){shortGlass();return}
  lastVH=h;
  var atEnd=term.scrollHeight-term.scrollTop-term.clientHeight<40; /* at the prompt, not reading back */
  if(h>0)document.documentElement.style.setProperty('--app-h',h+'px');
  shortGlass();
  if(atEnd)term.scrollTop=term.scrollHeight; /* keep the prompt in view as the glass resizes; leave a reader where they are */
  redraw();
}
function shortGlass(){ /* a phone whose keyboard leaves too little height for the glass and its cable: html.short puts the cable away */
  var r=document.documentElement,b=$('#bezel');
  r.classList.remove('short');
  if(b&&narrow.matches&&b.getBoundingClientRect().top<0)r.classList.add('short');
}
fitViewport();
if(vv){vv.addEventListener('resize',fitViewport);vv.addEventListener('scroll',function(){if(vv.offsetTop)fitViewport()})}
window.addEventListener('resize',fitViewport);
window.addEventListener('orientationchange',function(){setTimeout(fitViewport,250)});
drawCable();
window.addEventListener('load',redraw);
if(window.ResizeObserver)new ResizeObserver(redraw).observe(svg);

/* ---------- boot ---------- */
function problems(){ /* content mistakes, shown on the glass so they get fixed */
  var bad=notLoaded(),L=bad.map(function(f){return 'did not load: '+f}).concat(PROFILE.problems);
  if(!PH.texts.length)L.push('no content loaded: check the script tags in index.html');
  if(!L.length)return;
  L.forEach(function(m){console.warn('phosphor: '+m);typeLine('! '+m,'warn',null,{speed:.3})});
  if(bad.length)typeLine('(is the file there? a stray ` or ${ inside one also stops it loading.)','warn',null,{speed:.3});
  typeLine('');
}
function boot(){
  setTimeout(function(){$('#crt').classList.add('lit')},1300);
  requestAnimationFrame(function(){setTimeout(fxDetect)}); /* after the first frame, during the warm-up */
  if(!coarse)kb.focus({preventScroll:true});
  if(startProgram())return;
  usualStart();
}
function usualStart(){
  pause(900); /* tube warm-up */
  problems();
  banner();
  if(wrecked())return;
  bootLines();
  afterBoot();
}
function wrecked(){ /* wrecked: the machine says how its start fails, and what is typed is the machine's */
  if(PROFILE.destroy&&PH.wreck.boot&&PH.wreck.boot()){WRECKED=true;return true}
  return false;
}
/* A start program (Phosphor.poweron(fn) in a machine's or the site's files) has the glass at power-on, before any boot line,
   at every start (a reload, the power button). fn(S) is called once; returning false
   leaves the start to the usual boot. A machine whose start will fail (PH.wreck.fails) gets no start program. Until it lets go, no key reaches the machine: S.onkey(name, event), if it sets one, has
   every key typed anywhere on the page ('a', 'Enter', 'Backspace', 'Delete', 'C-c' for ^C ...; not SET-UP's own keys, a bare
   modifier, an Alt or Meta chord, a key still being composed, nor Enter or Space on the monitor's own buttons)
   and the soft-key row's (event null). Returning true from onkey takes the key from the browser too (Tab and Enter on a
   link are the browser's unless it does). It lets go with one of:
     S.boot()   the usual start: the warm-up, the self-test, the boot lines and the login
     S.login()  the guest logged in at once: the glass cleared, no boot lines, no login and none of the login's lines (the
                welcome, the mail notice, the tap hint), the prompt at the top left. Content mistakes and a wrecked machine's
                failing start still show. */
var START=null;
function startProgram(){ /* false: none, or the machine says its start fails (wreck.fails), or it left the start to the boot */
  if(!PH.startProgram)return false;
  if(PROFILE.destroy&&PH.wreck.fails)try{if(PH.wreck.fails())return false}catch(e){console.error(e);return false}
  var S={onkey:null,boot:function(){if(letGo())usualStart()},login:function(){
    if(!letGo())return;
    out.textContent='';term.scrollTop=0;
    problems();
    if(!wrecked())afterBoot(true);
  }};
  function letGo(){if(START!==S)return false;START=null;return true}
  var su=!document.documentElement.classList.contains('nosetup'),menu=!NOHOLD; /* as they were: put back if it fails */
  START=S;
  function back(){PH.setupButton(su);PH.resetMenu(menu)} /* what it took away */
  try{if(PH.startProgram(S)===false&&letGo()){back();return false}}
  catch(e){console.error(e);if(letGo()){back();PROFILE.problems.push('the start program failed: '+e.message);return false}}
  return true;
}
function startKey(e){
  var k=e.key||'';
  if(!k||e.metaKey||e.altKey||e.isComposing||MODKEY.test(k)||(k==='Enter'||k===' ')&&e.target&&e.target.closest&&e.target.closest('.controls,#softkeys'))return; /* Enter and Space on the monitor's own buttons are theirs */
  k=keyName(e);
  if(START.onkey&&START.onkey(k,e)===true)e.preventDefault();
}
function afterBoot(quiet){ /* the visitor's folders put aside, the login, and the shell. quiet: logged in at once, with none of the login's lines */
  if(NOSYS){typeLine('no system installed.');return} /* no shell: SET-UP is all there is */
  CLASH.forEach(clashSay);queue(function(){SS.STATUS=0}); /* the visitor's folders the site's new files have taken the place of */
  if(!PROFILE.noLogin&&!quiet){
    if(PH.loginOnReturn){typeLine('');pause(300)} /* the RETURN that wakes the line; its CR LF comes before the prompt */
    typeLine(ST.user,'',null,{pre:PROFILE.loginPrompt,hold:700,speed:2.2}); /* first visit: auto-login as guest */
    pause(450);
  }
  welcome(quiet);
  prompt();
}
function bootLines(pick){ /* the machine coming up: "text @ms" waits after the line. pick(text): false leaves the line out, null stops before it */
  var R=PROFILE.raw.boot||[];
  for(var i=0;i<R.length;i++){
    var raw=R[i],m=raw.match(/^(.*?)\s*@(\d+)$/),t=m?m[1]:raw,k=pick?pick(t.replace(/^~\s?/,'')):true;
    if(k===null)return;
    if(!k)continue;
    t=t.replace(/\{date\}/g,function(){return dateLine(now(),tz())}); /* {date}: what date(1) prints now, as /etc/rc's date does */
    typeLine(t.replace(/^~\s?/,''),/^~/.test(t)?'dim':'',null,{speed:.12});
    if(m)pause(+m[2]);
  }
}
function banner(){ /* terminal self-test from the machine's == banner == section; replayed after exit */
  if(TELE.on)return; /* a teletype has no self-test to type */
  var R=PROFILE.raw.banner||[],B=PROFILE.sec.banner||[];
  R.forEach(function(raw,i){ /* LABEL | VALUE | pause-ms  prints a dotted self-test row */
    var f=raw.split('|').map(function(x){return x.trim()}),ms=0,line;
    if(f.length>=2){line=[row(UP(f[0]),UP(f[1])),''];ms=parseInt(f[2],10)||0}
    else line=lineOf(B[i]);
    typeLine(line[0],line[1],null,{speed:.5});
    if(ms)pause(ms);
  });
  if(R.length)typeLine('');
}
function welcome(quiet){ /* quiet: the login's state, none of its lines */
  if(V7M){V7.umask=2;V7.fresh()} /* a new login shell: login.c's umask(02), and none of the last one's */
  if(B43){V7.umask=18;V7.fresh();CSHV.history='40'} /* 4.3BSD: init's umask (022), and the guest's .cshrc's set history=40 */
  if(IRX)V7.umask=18; /* IRIX: init's umask, 022 */
  if(!quiet){
    say(PROFILE.welcome);
    if((PH.mailWaiting?PH.mailWaiting():PROFILE.mail.length)&&!SS.RP&&PROFILE.mailNotice)typeLine(PROFILE.mailNotice); /* where the machine has a mailbox, while letters are in it; the letter is the guest's, not root's; a machine that says it itself (Multics) empties the notice */
  }
  if(IRX&&SS.CSH)delete ENV.TERM; /* IRIX's login sets no TERM on a serial line: .login's tset asks, from /etc/ttytype */
  if(IRX&&SS.CSH)['.cshrc','.login'].forEach(function(f){ /* IRIX's csh, started by login as -csh: it sources ~/.cshrc, then (a login shell) ~/.login */
    var n=find((ST.home==='/'?'':ST.home)+'/'+f);
    if(n&&n.type==='f'&&!n.prot&&may(n,'r'))queue(function(){SH.runScript(textOf(n),null,{name:f})});
  });
  if(coarse&&!quiet)typeLine(TAPHINT,'dim');
}
boot();
}
})();
