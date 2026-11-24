/* PHOSPHOR-9 terminal: what csh and Berkeley brought (history, finger, w), on machines with "csh: yes".
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE. */
(function(P){
'use strict';
function on(p){return p.csh}
function realCsh(p){return p.bsd43||p.irix} /* a csh of the system's own, 4.3BSD's or IRIX's, not only its grammar */
/* source: csh's dosource (4.3BSD sh.func.c, as IRIX's csh has it too): source [-h] name; this shell reads name's commands, so what it
   sets and aliases stays (a .cshrc, a .login). -h only puts them in the history, which here they are not */
P.command({names:['source'],noHelpFlag:true,enabled:on,run:function(a,raw,w){
  var W=w.slice(1),hist=false;
  if(W[0]==='-h'){hist=true;W.shift()}
  if(!W.length){P.failed('source: Too few arguments.');return}
  var f=W[0],p=f.replace(/^~(?=\/|$)/,P.st.home),n=P.named(P.norm(p));
  if(!n||n.type!=='f'||n.prot||!P.may(n,'r')){P.failed(f+': '+(n&&n.type==='d'?'Not a regular file':n?'Permission denied':'No such file or directory')+'.');return}
  if(hist)return;
  P.runScript(P.text(n),null,{name:f});
}});
P.command({names:['history'],noHelpFlag:true,enabled:on,run:function(a){
  var H=P.hist().map(function(l,i){return String(i+1).padStart(6)+'  '+l});
  if(P.profile.bsd43){ /* 4.3BSD's dohist: history [-rh] [n]: the last n events (n: $history, and none when that is unset or 0), -r newest first, -h without numbers */
    var r=false,h=false,k=0,n;
    function num(x){if(!/^-?\d+$/.test(x))throw 0;return +x}
    for(;k<a.length&&a[k].charAt(0)==='-';k++)for(var j=1;j<a[k].length;j++){
      var c=a[k].charAt(j);
      if(c==='h')h=true;else if(c==='r')r=true;
      else if(c!=='-'){P.typeLine('Unknown flag: -'+c);P.failed('Usage: history [-rh] [# number of events].');return}
    }
    try{if(num(P.shvars.history||'0')===0)return;n=num(k<a.length?a[k]:P.shvars.history)}catch(e){P.failed('Badly formed number.');return}
    var all=P.hist(),L=all.map(function(l,i){return (h?'':String(i+1).padStart(6)+'  ')+l}).slice(Math.max(0,all.length-Math.max(n,0)));
    if(n<=0)L=[];
    P.say(r?L.reverse():L);
    return;
  }
  P.say(H);
}});
P.command({names:['finger'],path:'/usr/ucb',enabled:on,
  man:{what:'user information lookup program',syn:'finger [ name ... ]',desc:['prints who is logged in, or what is known about the name given.']},
  run:function(a){
    var S=P.st;
    if(!a.length){
      P.say(['Login       Name              TTY Idle    When            Office'].concat([
        [S.owner,'the operator','co',P.consoleOn?idle():'1:02',P.short(P.consoleOn||P.fileDate)],[S.user,'visitor',P.profile.tty.replace(/^tty/,''),'',P.short(S.login)] /* the terminal's name less its tty: IRIX's serial port 2 is ttyd2 */
      ].map(function(r){return r[0].padEnd(12)+r[1].padEnd(18)+r[2].padEnd(4)+r[3].padEnd(8)+r[4]})));
      return;
    }
    if(P.profile.bsd43){bsdFinger(a);return}
    a.forEach(function(x){
      var known=x===S.owner||x===S.user||x==='root';
      if(!known){P.typeLine('finger: '+x+': no such user.');return}
      P.say(['Login name: '+x.padEnd(24)+'In real life: '+(x==='root'?'Charlie Root':x===S.user?'visitor':'the operator'),
        'Directory: '+(x==='root'?'/':P.profile.homes+'/'+x).padEnd(25)+'Shell: /bin/csh',x===S.user?'On since '+P.short(S.login)+' on '+P.profile.tty:x===S.owner&&P.consoleOn?'On since '+P.short(P.consoleOn)+' on console':'Last login '+P.short(P.fileDate),'No Plan.']);
    });
  }});
function idle(){var m=Math.max(0,Math.floor((P.now()-P.consoleOn)/6e4));return m>=60?Math.floor(m/60)+':'+P.p2(m%60):m?String(m):''} /* the owner at the console since consoleOn, not touching it */
function bsdFinger(a){ /* 4.3BSD's finger.c, the long form (personprint): each name a login name or a word of someone's real name (the gecos
                         field, & standing for the login name capitalised); logged in (utmp: the operator on the console, you on its tty, 4.3BSD's tty02) is On since,
                         with (messages off) when the terminal's group may not write to it; else lastlog's last login, or Never logged in. Then the
                         ~/.plan, or No Plan. Tabs as the terminal shows them */
  var S=P.st,PW=P.colonRows('/etc/passwd'),O=[];
  function real(r){var g=(r[4]||'').split(',')[0];return g.replace(/&/g,r[0].charAt(0).toUpperCase()+r[0].slice(1))}
  function on(name){return name===S.user?{tty:P.profile.tty,at:S.login,idle:0,dev:'/dev/'+P.profile.tty}:name===S.owner?{tty:'console',at:P.fileDate,idle:62,dev:'/dev/console'}:null}
  function idle(m){ /* ltimeprint */
    if(m<1)return '';
    var h=Math.floor(m/60),mm=m%60;
    return '\t'+(h>=10?h+' hours':h>0?h+' hour'+(h===1?'':'s')+' '+mm+' minute'+(mm===1?'':'s'):mm>=10?mm+' minutes':mm+' minute'+(mm===1?'':'s'))+' Idle Time';
  }
  var L=[];
  a.forEach(function(x){
    var hit=PW.filter(function(r){return r[0]===x});
    if(!hit.length)hit=PW.filter(function(r){return real(r).toLowerCase().split(/\s+/).indexOf(x.toLowerCase())>=0});
    if(!hit.length)L.push({name:x});else hit.forEach(function(r){L.push({name:r[0],pw:r})});
  });
  L.forEach(function(p,i){
    if(!p.pw){O.push('Login name: '+p.name.padEnd(10)+'\t\t\tIn real life: ???')}
    else{
      var r=p.pw,o=on(r[0]),t=o&&P.find(o.dev,true),w=!o||!t||(t.mode||'crw--w----').charAt(5)==='w';
      O.push('Login name: '+r[0].padEnd(10)+(o&&!w?'\t(messages off)\t':'\t\t\t')+(real(r)?'In real life: '+real(r):'')); /* an empty gecos field: no real name at all */
      O.push('Directory: '+(r[5]||'').padEnd(25)+(r[6]?'\tShell: '+r[6]:''));
      if(o)O.push('On since '+P.ctime(o.at).slice(4,19)+' on '+o.tty.padEnd(8)+idle(o.idle));
      else if(r[0]==='root')O.push('Last login '+P.ctime(P.fileDate).slice(0,16)+' on console');
      else O.push('Never logged in.');
      var plan=P.find((r[5]||'/').replace(/\/$/,'')+'/.plan');
      if(plan&&plan.type!=='d'&&P.unread(plan))O=O.concat(['Plan:'],P.text(plan));else O.push('No Plan.');
    }
    if(i<L.length-1)O.push('');
  });
  P.say(O.map(P.detab));
}
P.command({names:['w'],path:'/usr/ucb',enabled:on,
  man:{what:'who is on and what they are doing',syn:'w',desc:['prints the time, how long the machine has been up, who is on, and what they are doing.']},
  run:function(){
    var S=P.st;
    var up=Math.floor((P.now()-P.systemDate)/6e4);
    if(P.profile.bsd43){ /* 4.3BSD's w.c: uptime's line, then each user: %-8.8s, the line %-8.8s, prtat() of the login, and prttime()s */
      var now=P.now(),T=P.bsdTime;
      P.say([P.bsdUp(now,now-P.systemDate>864e5?P.systemDate:new Date(now-(3*864e5+4*36e5+12*6e4)),['0.08','0.03','0.01']),'User     tty       login@  idle   JCPU   PCPU  what',
        S.owner.slice(0,8).padEnd(8)+' '+'console '+P.bsdAt(P.fileDate,now)+T(62,' ')+T(12,' ')+T(3,' ')+' -csh',
        S.user.slice(0,8).padEnd(8)+' '+P.profile.tty.padEnd(8)+P.bsdAt(S.login,now)+T(0,' ')+T(1,' ')+T(1,' ')+' w']);
      return;
    }
    P.say([P.bootAt?P.bsdUp(P.now(),P.bootAt,['0.08','0.03','0.01']):'  '+P.short(P.now()).slice(7)+'  up '+Math.floor(up/1440)+' days, '+Math.floor(up%1440/60)+':'+P.p2(up%60)+',  2 users,  load average: 0.08, 0.03, 0.01',
      'User     tty       login@  idle   JCPU   PCPU  what',
      S.owner.padEnd(9)+'console  '+P.short(P.consoleOn||P.fileDate).slice(7)+(P.consoleOn?idle().padStart(7):'   1:02')+'     12      3  -csh',
      S.user.padEnd(9)+P.profile.tty.padEnd(9)+P.short(S.login).slice(7)+'             1      1  w']);
  }});
/* the shell's own variables, and the rest of what it does for itself */
function builtin(names,run){P.command({names:names,noHelpFlag:true,enabled:on,run:run})}
function value(x){ /* a word as written, in pieces: 'as is', "with $variables", or bare, where \ keeps the next character */
  return x.trim().replace(/'([^']*)'|"([^"]*)"|\\(.)|([^'"\\]+|.)/g,function(m,sq,dq,bs,bare){
    if(sq!==undefined)sq=sq.replace(/\\!/g,'!');if(dq!==undefined)dq=dq.replace(/\\!/g,'!'); /* a backslash before ! goes, in either quotes (sh.lex.c) */
    return sq!==undefined?P.unguard(sq):dq!==undefined?P.vars(dq):bs!==undefined?P.unguard(bs):P.vars(bare);
  });
}
function tl(w){ /* a bare word's ~ or ~user, which csh's glob works out wherever it globs: set, if's file tests */
  var m=/^~([\w.-]*)(?=\/|$)/.exec(w||''),h=m&&P.tilde(m[1]);
  return h?h+w.slice(m[0].length):w;
}
function listOf(k){var x=P.shwords[k];return x&&x.s===P.shvars[k]?x.w:null} /* the words set z = ( ) kept, while z is still that */
function store(k,L){P.shvars[k]=L.join(' ');P.shwords[k]={s:P.shvars[k],w:L}}
function restore(o,was){Object.keys(o).forEach(function(k){delete o[k]});Object.assign(o,was)}
function listVars(){ /* set, or @, on its own */
  var V=Object.assign(Object.create(null),{argv:'()',cwd:P.st.cwd,home:P.st.home,path:'('+(P.env.PATH||'').replace(/:/g,' ')+')',prompt:'% ',shell:'/bin/csh',status:'0',term:P.env.TERM,user:P.st.user});
  Object.keys(P.shvars).forEach(function(k){var x=listOf(k);V[k]=x&&x.length!==1?'('+x.join(' ')+')':P.shvars[k]}); /* a list of other than one word in ( ) */
  P.say(Object.keys(V).sort().map(function(k){return k+'\t'+V[k]}));
}
function bferr(m){if(P.profile.bsd43)P.failed(m);else P.typeLine(m,'err')} /* 4.3BSD csh's bferr()/error(): said, status 1, and the rest of the line is not run */
function said(e,as){ /* says an error csh reports: Undefined variable, or one of exp()'s with as (if) named in place of @. Anything else is thrown on */
  if(e&&e.undefinedVar)bferr(e.msg||e.undefinedVar+': Undefined variable.');
  else if(e&&e.csh)bferr((as?e.csh.replace(/^@/,as):e.csh)+'.');
  else throw e;
}
builtin(['set'],function(){
  P.status(P.lastStatus()); /* set s = $status: the one from before */
  var t=P.source().replace(/^\s*set\s*/,''),m;
  if(!t){listVars();return}
  try{
    while((m=/^([A-Za-z_]\w*)\s*(?:=\s*(\([^)]*\)|(?:"[^"]*"|'[^']*'|\\.|[^\s"'\\])*))?\s*/.exec(t))&&m[0]){
      delete P.shwords[m[1]];
      if(m[2]&&m[2].charAt(0)==='('){ /* ( 1 2 3 ): its words. A quoted word stays one; the rest split at blanks and match file names */
        var L=[];
        (m[2].slice(1,-1).match(/(?:"[^"]*"|'[^']*'|\\.|[^\s"'\\])+/g)||[]).forEach(function(x){
          if(/["'\\]/.test(x)){L.push(value(x));return}
          value(tl(x)).split(/\s+/).filter(Boolean).forEach(function(y){L=L.concat(P.glob(y))}); /* no match: the parser has said so */
        });
        store(m[1],L);
      }
      else P.shvars[m[1]]=value(tl(m[2]||''));
      t=t.slice(m[0].length);
    }
  }catch(e){said(e);return}
  if(realCsh(P.profile)&&P.has(P.shvars,'path'))P.env.PATH=(listOf('path')||P.shvars.path.split(/\s+/).filter(Boolean)).join(':'); /* csh's exportpath(): set path changes PATH (4.3BSD's sh.set.c too) */
  P.status(0);
  if(t)bferr('set: Syntax error.');
});
builtin(['unset'],function(a){if(!a.length){bferr('unset: Too few arguments.');return}a.forEach(function(k){delete P.shvars[k];delete P.shwords[k]})});
builtin(['setenv'],function(a){
  if(!a.length){if(realCsh(P.profile)&&P.cmds.printenv)P.cmds.printenv([]);else P.say(Object.keys(P.env).map(function(k){return k+'='+P.env[k]}));return} /* 4.3BSD and IRIX: the environment in its order, as printenv */
  P.env[a[0]]=a.slice(1).join(' ');
});
builtin(['unsetenv'],function(a){if(!a.length){bferr('unsetenv: Too few arguments.');return}delete P.env[a[0]]});
builtin(['unalias'],function(a){
  if(!a.length){bferr('unalias: Too few arguments.');return}
  var R=a.map(function(x){try{return P.globRe(x)}catch(e){return null}}); /* sh.func.c's unset1: each word a pattern (Gmatch), every alias it matches goes */
  P.aliases=P.aliases.filter(function(x){var k=x.from.join(' ');return !a.some(function(p,i){return p===k||R[i]&&R[i].test(k)})});
});
function closing(s,from){ /* the ) that matches, outside quotes */
  var depth=1,q=null;
  for(var i=from;i<s.length;i++){
    var c=s.charAt(i);
    if(q){if(c===q)q=null}
    else if(c==='\\')i++;
    else if(c==='"'||c==="'")q=c;
    else if(c==='(')depth++;
    else if(c===')'&&!--depth)return i;
  }
  return -1;
}
var QW='\uE0FF'; /* starts a word that was quoted, or holds a quote from a variable: csh's QUOTE bit, so that "==" or \) is no operator */
function unq(w){return w&&w.charAt(0)===QW?w.slice(1):w}
function lex(t){ /* the words of an expression, as csh's lexer makes them: < > & | ( ) are words of their own, and a quoted word stays
                   one word, "1 + 2" and all. raw: what each came from, for a { command } to run */
  var W=[],R=[];
  (t.match(/(?:"[^"]*"|'[^']*'|\\.|[^\s"'\\&|<>()])+|&&|\|\||<<|>>|[&|<>()]/g)||[]).forEach(function(x){
    if(/["']/.test(x.replace(/\\./g,''))){W.push(QW+value(x));R.push(x);return}
    var L=value(x).split(/\s+/).filter(Boolean); /* a $variable's value splits at blanks, and & | < > ( ) == in it are still operators */
    L.forEach(function(y){W.push(/\\/.test(x)||/["'`\\]/.test(y)?QW+y:y);R.push(L.length===1?x:y)});
  });
  return {W:W,R:R};
}
function cexp(W,k,brace,ig0){ /* 4.3BSD csh's exp() over words W from k: {n, k after it}. Operators of one level group from the right, as its
                       recursive descent has them: 10 - 3 - 2 is 9. Throws {csh:message} as its errors do.
                       brace(at,end): the status of the { command } in words at to end */
  function bad(m){throw {csh:'@: '+m}}
  function num(x){ /* egetn */
    if(x&&x.charAt(0)!=='-'&&!/^\d/.test(x))bad('Expression syntax');
    var m=/^(-?)(\d*)$/.exec(x);
    if(!m||m[1]&&!m[2])bad('Badly formed number');
    return (m[1]?-m[2]:+m[2])|0;
  }
  function op(x){return x===undefined||/^(\+|-|\*|\/|%|[()!~^"]|\|&|<<|>>|==|=~|!=|!~|<.*|>.*)$/.test(x)} /* isa(ANYOP): no word at all is one too */
  function level(lower,ops,fn){ /* p1 = lower(); an operator of this level, then this level again for the right side */
    var f=function(ig){
      var p1=lower(ig);
      if(ops.indexOf(W[k])<0)return p1;
      var o=W[k++];
      return fn(o,p1,f(ig),ig);
    };
    return f;
  }
  function ftest(t,f){ /* -e -d -f -z -o: is it there, a directory, a file, empty, yours. -r -w -x: may you */
    var n=P.find(P.glob(tl(f))[0]),at=n&&P.pathOf(n);
    if(!n)return false;
    if(t==='r')return !n.prot&&P.may(n,'r'); /* access(2): the mode's bits for who is logged in; root may read and write anything */
    if(t==='w')return (n.type==='d'?!n.prot&&P.canWrite(at+'/x'):n.dev?!n.prot:!n.prot&&!n.parent.prot&&P.mayAlter(n))&&P.may(n,'w'); /* a file: what writing to it allows (its own mode, not its folder's), as writeFile decides */
    if(t==='x')return !n.prot&&(P.st.user===P.profile.rootName?/x/.test(P.modeOf(n)):n.mode?P.may(n,'x'):n.type==='d'||!!n.bin); /* root: any x bit */
    return t==='d'?n.type==='d':t==='f'?n.type!=='d'&&!n.dev:t==='z'?n.type!=='d'&&P.fsize(n)===0:t==='o'?n.owner===P.st.user:true;
  }
  function e6(ig){
    var w=W[k];
    if(w===undefined)bad('Expression syntax');
    if(w==='!'||w==='~'){k++;var c=num(e6(ig));return String(w==='!'?+!c:~c)}
    if(w==='('){k++;var r=e0(ig);if(W[k]!==')')bad('Expression syntax');k++;return String(r)}
    if(w==='{'){ /* { command }: 1 when it succeeds */
      var at=++k;
      while(W[k++]!=='}')if(W[k-1]===undefined)bad('Missing }');
      if(ig)return '';
      return String(+(brace(at,k-1)===0));
    }
    if(op(w))return '';
    k++;
    if(w==='-t'&&P.profile.irix){ /* IRIX's csh: -t fd, is that descriptor a terminal (here: one not taken by a pipe or a file) */
      if(op(W[k]))bad('Missing file name');
      var fd=unq(W[k++]);
      return ig?'':String(+(fd==='0'?!P.stdin():fd==='1'||fd==='2'?!P.piped():false));
    }
    if(P.profile.irix&&/^-[cbpugks]$/.test(w)){ /* IRIX's csh: character or block special, a pipe, set-user-id, set-group-id, sticky, not empty */
      if(op(W[k]))bad('Missing file name');
      var g=unq(W[k++]),gn=ig?null:P.find(P.glob(g)[0]),gm=gn?P.modeOf(gn):'',gc=w.charAt(1);
      return ig?'':String(+(!!gn&&(gc==='c'?gm.charAt(0)==='c'||!!gn.dev:gc==='b'?gm.charAt(0)==='b':gc==='p'?gm.charAt(0)==='p':gc==='u'?/s/i.test(gm.charAt(3)):gc==='g'?/s/i.test(gm.charAt(6)):gc==='k'?/t/i.test(gm.charAt(9)):gn.type!=='d'&&P.fsize(gn)>0)));
    }
    if(/^-[erwxfdzo]/.test(w)){
      if(op(W[k]))bad('Missing file name');
      var f=unq(W[k++]);
      return ig?'':String(+ftest(w.charAt(1),f));
    }
    return unq(w);
  }
  var e5=level(e6,['*','/','%'],function(o,a,b,ig){
    if(ig)return '0';
    var y=num(b);
    if(o!=='*'&&!y)throw {csh:o==='/'?'Divide by 0':'Mod by 0'};
    var x=num(a);
    return String(o==='*'?Math.imul(x,y):o==='/'?(x/y)|0:x%y);
  });
  var e4=level(e5,['+','-'],function(o,a,b,ig){return ig?'0':String(o==='+'?(num(a)+num(b))|0:(num(a)-num(b))|0)});
  var e3a=level(e4,['<<','>>'],function(o,a,b){return String(o==='<<'?num(a)<<num(b):num(a)>>num(b))});
  function e3(ig){
    var p1=e3a(ig),w=W[k];
    if(w===undefined||!/^[<>]/.test(w))return p1;
    k++;var eq=W[k]==='=';if(eq)k++;
    var p2=e3(ig);
    if(ig)return '1'; /* only read, as 4.3BSD's exp3 does when it ignores */
    var a=num(p1),b=num(p2),c=w.charAt(0)==='<'?(eq?a<=b:a<b):(eq?a>=b:a>b);
    return String(+c);
  }
  function e2c(ig){
    var p1=e3(ig),o=W[k];
    if(['==','!=','=~','!~'].indexOf(o)<0)return num(p1);
    k++;var p2=e3(ig);
    if(o==='=='||o==='!=')return +((p1===p2)===(o==='=='));
    var re;try{re=P.globRe(p2)}catch(x){return 0}
    return +(re.test(p1)===(o==='=~'));
  }
  var e2b=level(e2c,['&'],function(o,a,b){return a&b}),e2a=level(e2b,['^'],function(o,a,b){return a^b}),e2=level(e2a,['|'],function(o,a,b){return a|b});
  function e1(ig){var p1=e2(ig);if(W[k]!=='&&')return p1;k++;var p2=e1(ig||!p1);return +(p1&&p2)}
  function e0(ig){var p1=e1(ig);if(W[k]!=='||')return p1;k++;var p2=e0(ig||!!p1);return +(p1||p2)}
  var n=e0(!!ig0);
  return {n:n,k:k};
}
var NEED={};
function inner(L,brace){return function(at,end){return brace(at,L.R.slice(at,end).join(' '))}} /* cexp's brace: the words as written */
function braces(work,done,reset){ /* work(brace) works something out; a { command } in it is run first, as its own process, and the
                                     whole worked out again with its status: each runs once, in order, and one skipped by && or || never */
  var ran={},any=false,last=0,st0=P.lastStatus(); /* $status as it was before: csh expands the variables once */
  (function again(){
    var need=null,r;
    try{r=work(function(at,cmd){if(P.has(ran,at))return ran[at];need={at:at,cmd:cmd};throw NEED})}
    catch(e){if(e!==NEED){done(e,null,any,last);return}}
    if(!need){done(null,r,any,last);return}
    any=true;
    P.forked(need.cmd,function(st){ran[need.at]=last=st;P.status(st0);if(reset)reset();again()});
  })();
}
function test(t,as,then){ /* then(true or false) for the expression in t, or nothing once an error has been said */
  braces(function(brace){
    var L=lex(t),r=cexp(L.W,0,inner(L,brace));
    if(r.k<L.W.length)throw {csh:'@: Expression syntax'};
    return r.n;
  },function(e,n,any,last){if(e)said(e,as);else then(!!n,any,last)});
}
P.cshWhile=function(t,then){test(t,'while',then)};
P.cshIf=function(t,then){test(t,'if',then)}; /* if ( expr ) then: which of its parts runs */ /* while ( expr ): the loop asks before each time round */
P.cshWhileRead=function(t){ /* typed at the prompt, dowhile reads the expression without working it out (exp0 with ignore) before it reads the
                               loop: false once an error there has been said, at the while line */
  if(P.profile.bsd43&&!t.trim()){bferr('while: Too few arguments.');return false} /* the builtin table's least: one word */
  try{var L=lex(t),r=cexp(L.W,0,null,true);if(r.k<L.W.length)throw {csh:'@: Expression syntax'};return true}
  catch(e){said(e,'while');return false}
};
builtin(['if'],function(){ /* the one-line form: if (expr) command */
  var s=P.source(),m=/^\s*if\s*\(/.exec(s),end=m?closing(s,m[0].length):-1,cmd=end<0?'':s.slice(end+1).trim();
  if(end<0||/^then\b/.test(cmd)){bferr('if: Expression syntax.');return}
  P.status(P.lastStatus()); /* if ($status != 0) asks about the command before */
  test(s.slice(m[0].length-1,end+1),'if',function(yes,any,last){
    if(yes&&cmd)P.exec(cmd); /* a command like any other: exit here logs you out. $status in it is still the one from before */
    else if(!any)P.status(0);else P.status(last); /* a { } that ran leaves its own status */
  });
});
builtin(['@'],function(){ /* @ name = expr, @ name[n] = expr, @ name op= expr, @ name++ (4.3BSD's dolet); @ alone lists the variables as set does */
  function syn(){throw {csh:'@: Syntax error'}}
  var t=P.source().replace(/^\s*@/,''),W;
  if(!/\S/.test(t)){listVars();return}
  P.status(P.lastStatus());
  var keepV=Object.assign({},P.shvars),keepW=Object.assign({},P.shwords);
  braces(function(each){
    var L=lex(t),brace=inner(L,each);
    W=L.W;
    function xset(p,v){if(p)W[--v]=p;var r=cexp(W,v,brace);return {s:String(r.n),v:r.k}} /* what is left of the word starts the expression */
    function operate(o,cur,p){
      var V=(cur?[cur]:[]).concat([o,p]),r=cexp(V,0);
      if(r.k<V.length)throw {csh:'@: Expression syntax'};
      return String(r.n);
    }
    function words(name,i){ /* getvx: the variable's words, when it has an [i] */
      if(!P.has(P.shvars,name))throw {undefinedVar:name};
      var x=listOf(name),w=x?x.slice():P.shvars[name].split(/\s+/).filter(Boolean);
      if(i<1||i>w.length)throw {csh:'@: Subscript out of range'};
      return w;
    }
    var v=0,p=unq(W[v++]);
    do{
      var name=/^\w*/.exec(p)[0],sub=null;
      if(!/^[A-Za-z_]/.test(name))syn();
      p=p.slice(name.length);
      if(p.charAt(0)==='['){ /* getinx */
        var ix=/^\[(\d*)(\]?)/.exec(p);
        if(!ix[2])throw {csh:'@: Subscript error'};
        sub=+ix[1];p=p.slice(ix[0].length);
      }
      if(!p&&v<W.length)p=unq(W[v++]);
      var o=p.charAt(0),x;
      if(!o)syn();
      p=p.slice(1);
      var cur=function(){return sub===null?P.shvars[name]||'':words(name,sub)[sub-1]};
      if(o==='=')x=xset(p,v);
      else{
        var c=p.charAt(0);p=p.slice(1);
        if(c==='+'||c==='-'){if(c!==o||p)syn();x={s:operate(o,cur(),'1'),v:v}}
        else if(o==='<'||o==='>'||c!=='=')syn(); /* <<= and >>= too: 4.3BSD falls into its syntax error */
        else{x=xset(p,v);x.s=operate(o,cur(),x.s)}
      }
      v=x.v;
      if(sub===null){P.shvars[name]=x.s;delete P.shwords[name]}
      else{var w=words(name,sub);w[sub-1]=x.s;store(name,w)} /* asx */
    }while((p=unq(W[v++]))!==undefined);
  },function(e,r,any,last){if(e)said(e);else if(!any)P.status(0);else P.status(last)},function(){restore(P.shvars,keepV);restore(P.shwords,keepW)});
});
builtin(['rehash','nice','sync'],function(){}); /* jobs, fg, bg, kill and wait: shell.js, with the engine's jobs */
/* 4.3BSD csh's other builtins (sh.init.c's table), in its words: the directory stack, time, hashstat, glob, eval, repeat, and the ones that
   want a script or a job rather than a terminal */
function b43(names,run){P.command({names:names,noHelpFlag:true,enabled:function(p){return p.bsd43},run:run})}
var DS=[]; /* the directory stack below the current directory */
function tilde(d){var h=P.st.home;return d===h?'~':h!=='/'&&d.indexOf(h+'/')===0?'~'+d.slice(h.length):d} /* dodirs: the home as ~ */
function dirs(){P.typeLine([P.st.cwd].concat(DS).map(function(d){return tilde(d)+' '}).join(''))} /* dodirs: each followed by a blank */
function chdir(d){ /* dfollow: the folder, or false once csh has said why not */
  var n=P.find(d);
  if(!n){P.failed(d+': '+P.why(d)+'.');return false}
  if(n.type!=='d'){P.failed(d+': Not a directory.');return false}
  if(n.prot||!P.may(n,'x')){P.failed(d+': Permission denied.');return false}
  P.st.cwd=P.pathOf(n);return true;
}
b43(['dirs'],function(a){if(a.length&&a[0]!=='-l'){P.failed('Usage: dirs [ -l ].');return}dirs()});
b43(['pushd'],function(a){
  if(!a.length){ /* the top two change places */
    if(!DS.length){P.failed('pushd: No other directory.');return}
    var was=P.st.cwd;if(!chdir(DS[0]))return;DS[0]=was;dirs();return;
  }
  var m=/^\+(\d+)$/.exec(a[0]);
  if(m){ /* +n: the stack turned round so that its nth is current */
    var n=+m[1],all=[P.st.cwd].concat(DS);
    if(n<1||n>=all.length){P.failed('pushd: Directory stack not that deep.');return}
    var R=all.slice(n).concat(all.slice(0,n));if(!chdir(R[0]))return;DS=R.slice(1);dirs();return;
  }
  var w=P.st.cwd;if(!chdir(a[0]))return;DS.unshift(w);dirs();
});
b43(['popd','rd'],function(a){
  if(!DS.length){P.failed('popd: Directory stack empty.');return}
  var m=/^\+(\d+)$/.exec(a[0]||'');
  if(m){var n=+m[1];if(n<1||n>DS.length){P.failed('popd: Directory stack not that deep.');return}DS.splice(n-1,1);dirs();return}
  if(a.length){P.failed('popd: Bad directory.');return}
  if(!chdir(DS[0]))return;DS.shift();dirs();
});
b43(['chdir'],function(a,raw,words){P.exec(['cd'].concat(words.slice(1).map(P.shQuote)).join(' '))});
function since(ms){var s=Math.floor(ms/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60);s%=60;return h?h+':'+P.p2(m)+':'+P.p2(s):m+':'+P.p2(s)} /* psecs */
function svTime(s){ /* SVR3's time.c printt(): hours:mm:ss.t, the leading places blank (but the 0.0 of a second) */
  var t=Math.floor(s*10),d=[t%10,Math.floor(t/10)%10,Math.floor(t/100)%6,Math.floor(t/600)%10,Math.floor(t/6000)%6,Math.floor(t/36000)%10,Math.floor(t/360000)%10,Math.floor(t/3600000)%10],
      pad='00      ',sep=['','.','',':','',':','',''],nsep=['','.','',' ','',' ','',''],o='',nz=false;
  for(var i=7;i>=0;i--){o+=d[i]?String(d[i]):nz?'0':pad.charAt(i);nz=nz||d[i]>0;o+=nz?sep[i]:nsep[i]}
  return o;
}
P.command({names:['time'],noHelpFlag:true,enabled:realCsh,run:function(a,raw,words){ /* dotime: with no command, the shell's own times since it started; with one, the command, then its own.
                                         From sh, /bin/time (bin/time.c): the command, then real, user and sys, %9d.%01d each; IRIX's (SVR3's time.c): a blank line, then each on its own */
  var w=words.slice(1);
  if(P.bourne.sh()){
    if(!w.length)return;
    var s0=Date.now();P.exec(w.map(P.shQuote).join(' '));
    P.queue(function(){var r=(Date.now()-s0)/1000;
      if(P.profile.irix){P.say([['','err'],['real'+svTime(r),'err'],['user'+svTime(0),'err'],['sys '+svTime(0),'err']]);return}
      P.typeLine(String(Math.floor(r)).padStart(9)+'.'+Math.floor(r*10%10)+' real '+'        0.0 user '+'        0.0 sys  ','err')});
    return;
  }
  if(!w.length){P.typeLine('0.0u 0.0s '+since(P.now()-P.st.login)+' 20% 35+48k 15+5io 56pf+0w');return}
  var t0=Date.now();
  P.exec(w.map(P.shQuote).join(' '));
  P.queue(function(){P.typeLine('0.0u 0.0s '+since(Date.now()-t0)+' 0% 0+0k 0+0io 8pf+0w')});
}});
b43(['hashstat'],function(){var n=Math.max(0,P.hist().length-1);P.typeLine(n+' hits, '+n+' misses, '+(n?50:0)+'%')}); /* about one of each for every command typed so far */
b43(['glob'],function(a,raw,words){P.typeLine(words.slice(1).join(' '),null,null,{open:true})}); /* echo's words, ended by no newline */
b43(['eval'],function(a,raw,words){P.exec(words.slice(1).join(' '))});
b43(['repeat'],function(a,raw,words){ /* repeat count command: the command count times */
  var w=words.slice(1);
  if(w.length<2){P.failed('repeat: Too few arguments.');return}
  if(!/^-?\d+$/.test(w[0])){P.failed('Badly formed number.');return}
  var n=+w[0],cmd=w.slice(1).map(P.shQuote).join(' '),t=Date.now(),k=0;
  (function next(i){ /* one after another, each once the last is done, as sh.func.c's dorepeat runs them; ^C stops the rest */
    if(i>=n)return;
    P.exec(cmd);
    P.queue(function(){if(++k%64&&Date.now()-t<40)return;t=Date.now();return P.sleep(0)}); /* now and then the page's own turn, so that ^C can reach it */
    P.queue(function(){next(i+1)});
  })(0);
});
b43(['nohup','onintr'],function(a,raw,words){P.failed(words[0]+": Can't from terminal.")}); /* only in a script, with no command: at the terminal they would do nothing */
function seek(type,goal,name){ /* search(): at the terminal, lines read after a "? " until the one looked for (the label, the case that matches the word,
                                    default, or the endsw that closes it); what comes after it is read as ever. The end of input: bferr */
  var level=0;
  (function next(){
    P.ask('? ',function(l){
      if(l===P.INT)return;
      if(l===null){if(type==='goto')P.failed(goal+': label not found.');else P.failed(name+': endsw not found.');return}
      var w=l.trim().split(/\s+/),w0=w[0]||'';
      if(type==='goto'){if(w0===goal+':'||w0==='label'&&w[1]===goal)return}
      else if(w0==='switch')level++;
      else if(w0==='endsw'){if(--level<0)return}
      else if(type==='switch'&&!level&&(w0==='default:'||w0==='default'))return;
      else if(type==='switch'&&!level&&w0==='case'&&w[1]!==undefined){try{if(P.globRe(w[1].replace(/:$/,'')).test(goal))return}catch(e){}}
      next();
    });
  })();
}
b43(['goto'],function(a,raw,words){if(words.length<2){P.failed('goto: Too few arguments.');return}if(words.length>2){P.failed('goto: Too many arguments.');return}seek('goto',words[1])});
b43(['while'],function(a,raw,words){if(words.length<2)P.failed('while: Too few arguments.');else P.failed('while: Expression syntax.')});
b43(['switch'],function(a,raw,words){ /* doswitch: switch ( word ), then the case for it */
  if(words.length<2){P.failed('switch: Too few arguments.');return}
  var m=/^\s*switch\s*\(\s*(\S*)\s*\)\s*$/.exec(P.source());
  if(!m){P.failed('switch: Syntax error.');return}
  seek('switch',m[1],'switch');
});
b43(['breaksw'],function(){seek('breaksw','','breaksw')}); /* doswbrk: on to the endsw */
b43(['case','default','endsw','endif'],function(){}); /* dozip */
b43(['stop'],function(a,raw,words){if(words.length<2){P.failed('stop: Too few arguments.');return}P.exec(words.map(P.shQuote).join(' ').replace(/^stop/,'kill -STOP'))});
b43(['suspend'],function(){P.failed("Can't suspend a login shell (yet).")}); /* dosuspend: error(), not bferr() */
b43(['notify'],function(a,raw,words){if(words.length<2&&!P.jobs().length)P.failed('notify: No current job.')});
b43(['unlimit','unhash','alloc'],function(a,raw,words){if(words[0]==='alloc')P.typeLine('Total in use: 2216, total free: 2904')}); /* alloc: showall() */
builtin(['end'],function(){bferr('end: Not in while/foreach.')}); /* doend, with no loop: one the loop read takes its own end */
builtin(['limit'],function(){
  P.say(['cputime         unlimited','filesize        unlimited','datasize        6144 kbytes','stacksize       512 kbytes','coredumpsize    unlimited','memoryuse       6819 kbytes']);
});
function perror(p){return p.csh&&p.perror} /* these came with Berkeley, not with every csh */
var MAN1=['case','cd','for','if','kill','man','wait','while']; /* 4.3BSD's /usr/man/man1 pages for commands with no program file here: cd.1, kill.1, wait.1 ... and man.1 (/usr/ucb/man) */
function place(x){
  var d=P.has(P.paths,x)&&P.paths[x];
  var r=d?null:P.pathFind(x,function(n){return n.type!=='d'&&n.bin},'',true);
  return d?d+'/'+x:r?r.path:undefined;
}
P.command({names:['which'],path:'/usr/ucb',noHelpFlag:true,enabled:function(p){return perror(p)||p.irix}, /* IRIX has it too, in /usr/bsd */
  man:{what:'locate a program file including aliases and paths (csh only)',syn:'which [ name ] ...',desc:['takes a list of names and looks for the files which would be executed had these names been given as commands. each argument is expanded if it is aliased, and searched for along the user\'s path.']},run:function(a){
  a.forEach(function(x){
    var al=P.aliases.filter(function(y){return y.from.join(' ')===x})[0],f=al?null:place(x);
    P.typeLine(al?x+':\t aliased to '+al.to:f||'no '+x+' in '+P.pathDirs('').map(function(o){return o||'.'}).join(' '));
  });
}});
P.command({names:['whereis'],path:'/usr/ucb',noHelpFlag:true,enabled:perror,
  man:{what:'locate source, binary, and or manual for program',syn:'whereis name ...',desc:['locates the binary and manual sections for each name given. the supplied names are first stripped of leading pathname components.']},run:function(a){
  a.forEach(function(x){ /* whereis.c: /usr/man's chapters held a page only for a program, and of the shells' own commands only for these; the terminal's words are not the machine's */
    var f=place(x),p=P.has(P.man,x)&&!P.own(x)&&(f||MAN1.indexOf(x)>=0)?P.man[x]:null,c=p?String(p.sec||1):'';
    P.typeLine(x+':'+(f?' '+f:'')+(p?' /usr/man/man'+c+'/'+x+'.'+c:''));
  });
}});
P.command({names:['apropos'],path:'/usr/ucb',noHelpFlag:true,enabled:perror,
  man:{what:'locate commands by keyword lookup',syn:'apropos keyword ...',desc:['shows which manual sections contain instances of any of the given keywords in their title. each word is considered separately.']},run:function(a){
  if(!a.length){P.typeLine('apropos what?');return}
  a.forEach(function(x){
    var hits=Object.keys(P.man).sort().filter(function(k){return k.indexOf(x)>=0||(P.man[k].what||'').indexOf(x)>=0});
    if(!hits.length){P.typeLine(x+': nothing appropriate');return}
    P.say(hits.map(function(k){return k+' (1)'.padEnd(10)+' - '+P.man[k].what}));
  });
}});
P.command({names:['last'],path:'/usr/ucb',noHelpFlag:true,enabled:perror,
  man:{what:'indicate last logins of users and teletypes',syn:'last',desc:['looks back in the wtmp file, which records all logins and logouts, and prints who logged in on which terminal and when, the newest first.']},run:function(a){
  var S=P.st;
  function when(d){return P.ctime(d).slice(0,16)}
  if(P.profile.bsd43){ /* 4.3BSD's last.c: only the users and terminals named (a name of two letters or less that is no user's is ttyNN), -n the newest n */
    var R=[[S.user,P.profile.tty,S.login],[S.owner.slice(0,8),'console',P.fileDate]],max=Infinity,W=[];
    a.forEach(function(x){if(/^-\d/.test(x))max=parseInt(x.slice(1),10);else W.push(x.length>2||P.passwd(x)?x:'tty'+x)});
    if(W.length)R=R.filter(function(r){return W.indexOf(r[0])>=0||W.indexOf(r[1])>=0});
    P.say(R.slice(0,max).map(function(r){return r[0].padEnd(10)+r[1].padEnd(26)+when(r[2])+'   still logged in'}).concat(['','wtmp begins '+when(P.systemDate)+' ']));
    return;
  }
  P.say([S.user.padEnd(10)+P.profile.tty.padEnd(26)+when(S.login)+'   still logged in',S.owner.slice(0,8).padEnd(10)+'console'.padEnd(26)+when(P.consoleOn||P.fileDate)+'   still logged in','','wtmp begins '+when(P.systemDate)]);
}});
})(window.Phosphor);
