/* PHOSPHOR-9 terminal: machine "v7-1979", the programs of V7's /bin that only load when first run (later.js lists them):
   passwd, write, mesg, find, diff, cmp, od, sum, pr, chown, chgrp, time and nice. Each does what its V7 source
   (usr/src/cmd) does, in its words, within what the file system here has.
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE. */
(function(P){
'use strict';
function cmd(name,run){P.command({names:[name],path:'/bin',noHelpFlag:true,run:run})}
function err(t){P.typeLine(t,'err')}
function st(n){P.queue(function(){P.status(n)})}
function rows(f){return P.colonRows(f)} /* /etc/passwd or /etc/group, a field list a line */
function pwnam(u){return rows('/etc/passwd').filter(function(r){return r[0]===u})[0]||null}
function pwuid(n){return rows('/etc/passwd').filter(function(r){return +r[2]===n})[0]||null}
function grnam(g){return rows('/etc/group').filter(function(r){return r[0]===g})[0]||null}
function uidOf(n){var r=pwnam(n.owner);return r?+r[2]:/^\d+$/.test(n.owner)?+n.owner:0} /* a file's owner as a number */
function gidOf(n){if(n.group!==undefined)return n.group;var r=pwnam(n.owner);return r?+r[3]:0} /* its group: chgrp's, else its owner's */
function myUid(){if(P.isRoot())return 0;var r=pwnam(P.st.user);return r?+r[2]:9}
function sub(line,then){ /* a command line run as a child process (fork and exec of sh): then(its exit status) once it is done */
  var back=P.keep();
  P.exec(line);
  P.queue(function(){var s=P.statusNow();back();then(s)},true);
}
function child(words,then){sub(words.map(P.shQuote).join(' '),then)} /* a command run as a child process (fork and execvp) */
function sinceLogin(){return P.st.user} /* getlogin(): who logged in on this terminal, whoever su has made them since */
function runnable(w){ /* would execvp(2) find it: a path to a program or script, or a name along PATH or among the shell's own */
  if(w.indexOf('/')>=0){var n=P.find(w);return !!n&&n.type==='f'&&(n.bin||/x/.test(P.modeOf(n)))}
  if(P.has(P.cmds,w))return true;
  return (P.env.PATH||'').split(':').some(function(d){var n=P.find((d||'.')+'/'+w);return n&&n.type==='f'});
}

/* ---------- passwd: passwd.c. Its prompts and its checks, all of them; the new password is never written: like V7's passwd finding
   its lock /etc/ptmp already there (another passwd running), it says "Temporary file busy -- try again" and changes nothing ---------- */
cmd('passwd',function(a){
  var uname=a[0];
  if(!uname){uname=sinceLogin();P.typeLine('Changing password for '+uname)} /* getlogin(): the name logged in on this terminal */
  var pw=pwnam(uname),u=myUid();
  if(!pw||u!==0&&u!==+pw[2]){P.typeLine('Permission denied.');st(1);return}
  var insist=0;
  function bex(){P.status(1)}
  function newpw(){
    P.ask('New password:',function(w){
      if(w===P.INT){bex();return}
      w=w||'';
      if(!w.length){P.typeLine('Password unchanged.');bex();return}
      var f=0,ok=false;
      for(var i=0;i<w.length;i++){var c=w.charAt(i);f|=c>='a'&&c<='z'?2:c>='A'&&c<='Z'?4:c>='0'&&c<='9'?1:8}
      if(f>=7&&w.length>=4)ok=true;
      if((f===2||f===4)&&w.length>=6)ok=true;
      if((f===3||f===5||f===6)&&w.length>=5)ok=true;
      if(!ok&&insist<2){P.typeLine(f===1?'Please use at least one non-numeric character.':'Please use a longer password.');insist++;newpw();return}
      P.ask('Retype new password:',function(r){
        if(r===P.INT){bex();return}
        if((r||'')!==w){P.typeLine('Mismatch - password unchanged.');bex();return}
        P.typeLine('Temporary file busy -- try again');bex();
      },true,true);
    },true,true);
  }
  if(pw[1]&&u!==0){ /* Old password: only the super-user is not asked; the guest has none */
    P.ask('Old password:',function(o){if(o===P.INT){bex();return}P.typeLine('Sorry.');bex()},true,true);
    return;
  }
  newpw();
});

/* ---------- mesg: mesg.c, on this terminal's /dev/tty0: write permission for others (0622) or none (0600); with no argument it says
   which, and its status is 1 for n ---------- */
function myTty(){return P.find('/dev/tty0',true)}
cmd('mesg',function(a){
  var t=myTty(),m=t&&t.mode||'crw--w--w-';
  if(!a.length){var y=m.charAt(8)==='w';err(y?'is y':'is n');P.status(y?0:1);return}
  var c=a[0].charAt(0);
  if(c==='y'){if(t)t.mode='crw--w--w-';P.status(0);return}
  if(c==='n'){if(t)t.mode='crw-------';P.status(1);return}
  err('mesg: usage: mesg [y] [n]');P.status(255);
});

/* ---------- write: write.c. Who is on (who's own list: the operator on the console, you on tty0); the tty it writes to must let
   others write (mesg). What you type goes there, a line at a time, until end of file (^D), then EOF; !command runs a command.
   To your own terminal it all comes back to you, as it would ---------- */
cmd('write',function(a){
  if(!a.length){P.typeLine('usage: write user [ttyname]');P.status(1);return}
  var him=a[0],tty=a[1],me=P.st.user,U=[{n:P.st.owner,l:'console'},{n:me,l:'tty0'}],cnt=0,his='';
  if(tty)his='/dev/'+tty;
  U.forEach(function(u){if(u.n===him.slice(0,8)){cnt++;if(!his)his='/dev/'+u.l}});
  if(!cnt&&!his){P.typeLine(him+' not logged in.');P.status(1);return}
  if(!tty&&cnt>1)P.typeLine(him+' logged more than once\nwriting to '+his.slice(5));
  var t=P.find(his,true);
  if(!t){P.typeLine(his+': No such tty');P.status(1);return}
  if(t.mode&&t.mode.charAt(8)!=='w'&&!P.isRoot()){P.typeLine('Permission denied');P.status(1);return}
  var self=his==='/dev/tty0';
  function there(l){if(self)P.typeLine(l)}
  there('Message from '+me+' tty0...');
  (function more(){
    P.ask('',function(l){
      if(l===null||l===P.INT){there('EOF');P.status(0);return} /* eof(): end of file, or the interrupt that sigs() sends there */
      if(l.charAt(0)==='!'){sub(l.slice(1),function(){P.typeLine('!');more()});return}
      there(l);more();
    },true);
  })();
});

/* ---------- find: find.c. path-list, then predicate-list: -name -perm -type -links -user -group -size -inum -atime -mtime -ctime
   -newer -print -exec -ok, ! -o -a and ( ). Nothing is printed without -print; each folder is gone into in the order it holds its
   names; one it may not enter is passed over without a word ---------- */
function gmatch(s,p){if(s.charAt(0)==='.'&&p.charAt(0)!=='.')return false;return amatch(s,0,p,0)}
function amatch(s,i,p,j){ /* find.c amatch(): * ? [...] (with ranges and !), the rest itself */
  for(;;){
    var c=p.charAt(j);
    if(j>=p.length)return i>=s.length;
    if(c==='['){
      if(i>=s.length)return false;
      var k=false,lc=-1,cc,sc=s.charCodeAt(i),q=j+1,not=false;
      for(;q<p.length;q++){
        cc=p.charAt(q);
        if(cc===']'){if(k!==not)return amatch(s,i+1,p,q+1);return false}
        if(cc==='-'&&lc>=0&&q+1<p.length&&p.charAt(q+1)!==']'){var hi=p.charCodeAt(++q);if(lc<=sc&&sc<=hi)k=true;lc=-1;continue}
        lc=p.charCodeAt(q);if(lc===sc)k=true;
      }
      return false;
    }
    if(c==='*'){for(var x=i;x<=s.length;x++)if(amatch(s,x,p,j+1))return true;return false}
    if(i>=s.length)return false;
    if(c!=='?'&&c!==s.charAt(i))return false;
    i++;j++;
  }
}
cmd('find',function(a,raw,words){
  var A=words.slice(1),Ai=0,rand=0,strikes=0,DAY=864e5,now=P.now();
  function out(t){P.typeLine(t)}
  if(A.length<2){out('Usage: find path-list predicate-list');P.status(1);return}
  var paths=0;
  for(;Ai<A.length-1;Ai++,paths++)if(A[Ai].charAt(0)==='-'||A[Ai]==='('||A[Ai]==='!')break;
  if(!paths){out('Usage: find path-list predicate-list');P.status(1);return}
  function fail(m){throw {find:m}}
  function nxt(){if(strikes===3)fail('find: incomplete statement');if(Ai>=A.length){strikes++;Ai=A.length+1;return ''}return A[Ai++]}
  function back(){if(Ai<=A.length)Ai--}
  function exp(){var p1=e1();if(nxt()==='-o'){rand--;var p2=exp();return {k:'or',l:p1,r:p2}}back();return p1}
  function e1(){var p1=e2(),x=nxt();if(x==='-a'||x==='('||x==='!'||x.charAt(0)==='-'&&x!=='-o'){if(x!=='-a')Ai--;rand--;return {k:'and',l:p1,r:e1()}}back();return p1}
  function e2(){if(rand)fail('find: operand follows operand');rand++;if(nxt()==='!')return {k:'not',l:e3()};back();return e3()}
  function e3(){
    var x=nxt(),b,s,i;
    if(x==='('){rand--;var p=exp();if(nxt()!==')')fail('find: bad option '+x);return p}
    if(x==='-print')return {k:'print'};
    b=nxt();s=b.charAt(0);if(s==='+')b=b.slice(1);
    var num=parseInt(b,10)||0;
    if(x==='-name')return {k:'name',p:b};
    if(/^-[mac]time$/.test(x))return {k:'time',n:num,s:s};
    if(x==='-user'||x==='-group'){
      var r=rows(x==='-user'?'/etc/passwd':'/etc/group').filter(function(q){return q[0]===b})[0];
      if(!r){if(/^\d+$/.test(b))return {k:x.slice(1),n:num,s:s};fail('find: cannot find '+x+' name')}
      return {k:x.slice(1),n:+r[2],s:s};
    }
    if(/^-(inum|size|links)$/.test(x))return {k:x.slice(1),n:num,s:s};
    if(x==='-perm'){for(i=0,b=b.replace(/-/g,''),num=0;i<b.length;i++)num=(num<<3)+(b.charCodeAt(i)-48);return {k:'perm',n:num,s:s}}
    if(x==='-type')return {k:'type',t:s};
    if(x==='-exec'||x==='-ok'){var at=Ai-1;while(nxt()!==';');return {k:x.slice(1),at:at}}
    if(x==='-newer'){var nn=P.find(b);if(!nn)fail('find: cannot access '+b);return {k:'newer',d:nn.date}}
    fail('find: bad option '+x);
  }
  var ex;
  try{ex=exp();if(Ai<A.length)fail('find: missing conjunction')}catch(e){if(!e||!e.find)throw e;out(e.find);P.status(1);return}
  function scomp(a,b,s){return s==='+'?a>b:s==='-'?a<-b:a===b}
  function mode(n){return parseInt(P.octMode(n),8)}
  function ev(t,f,k){ /* the expression for one file, then k(its value): -exec and -ok wait for their command */
    switch(t.k){
      case 'and':ev(t.l,f,function(v){if(!v)k(false);else ev(t.r,f,k)});return;
      case 'or':ev(t.l,f,function(v){if(v)k(true);else ev(t.r,f,k)});return;
      case 'not':ev(t.l,f,function(v){k(!v)});return;
      case 'print':out(f.path);k(true);return;
      case 'name':k(gmatch(f.name,t.p));return;
      case 'time':k(scomp(Math.floor((now-f.n.date)/DAY),t.n,t.s));return;
      case 'user':k(scomp(uidOf(f.n),t.n,t.s));return;
      case 'group':k(t.n===gidOf(f.n));return;
      case 'inum':k(scomp(P.ino(f.name),t.n,t.s));return;
      case 'size':k(scomp(Math.floor((P.fsize(f.n)+511)/512),t.n,t.s));return;
      case 'links':k(scomp(P.links(f.n),t.n,t.s));return;
      case 'perm':k((mode(f.n)&(t.s==='-'?t.n:4095)&4095)===t.n);return;
      case 'type':k(t.t==='d'?f.n.type==='d':t.t==='f'?f.n.type==='f'&&!f.n.dev:t.t==='c'?!!f.n.dev:false);return;
      case 'newer':k(f.n.date>t.d);return;
      case 'exec':case 'ok':
        var W=[];for(var i=t.at;i<A.length&&A[i]!==';';i++)W.push(A[i]==='{}'?f.path:A[i]); /* doex(): from the word after -exec or -ok */
        if(!W.length){k(false);return}
        function run(){child(W,function(s){k(!s)})}
        if(t.k==='exec'){run();return}
        P.ask('< '+A[t.at]+' ... '+f.path+' >?   ',function(l){if(l===null){P.status(2);stop=true;return}if(l!==P.INT&&l.charAt(0)==='y')run();else k(false)});
        return;
    }
    k(false);
  }
  var stop=false;
  function descend(path,name,n,depth,done){ /* stat, the expression, then the folder's names in its own order */
    if(!n){out('find: bad status-- '+path);done();return}
    ev(ex,{path:path,name:name,n:n},function(){
      if(stop||n.type!=='d'||n.prot||!P.may(n,'x')||depth>40){done();return}
      var K=Object.keys(n.kids),i=0;
      (function next(){
        if(stop||i>=K.length){done();return}
        var k=K[i++];
        P.queue(function(){descend(path.replace(/\/$/,'')+'/'+k,k,n.kids[k],depth+1,next)});
      })();
    });
  }
  var pi=0;
  (function nextPath(){
    if(stop||pi>=paths)return;
    var p=A[pi++],sl=p.lastIndexOf('/');
    if(sl>=0&&!P.find(p.slice(0,sl)||'/')){out('find: bad starting directory');P.status(2);return}
    descend(p,sl>=0?p.slice(sl+1):p,P.find(p),0,nextPath);
  })();
});

/* ---------- diff: diff.c, Hunt and McIlroy's way as V7 has it (prune, equiv, stone, unravel), so its changes are the ones V7's diff
   finds. -e an ed script, -f the same forwards, -b blanks count as one; a folder takes the other file's name. A last line with no
   newline is not read, as readhash() does not ---------- */
cmd('diff',function(a,raw,words){
  var A=words.slice(1),opt=0,bflag=false;
  function mesg(s){err('diff: '+s)}
  if(A.length>2&&A[0].charAt(0)==='-'){for(var k=1;k<A[0].length;k++){var c=A[0].charAt(k);if(c==='e')opt=-1;else if(c==='f')opt=1;else if(c==='b')bflag=true}A.shift()}
  if(A.length!==2){mesg('arg count');P.status(2);return}
  function fname(a1,a2){var n=P.find(a1);if(n&&n.type==='d')return a1+'/'+a2.slice(a2.lastIndexOf('/')+1);return a1}
  var f1=fname(A[0],A[1]),f2=fname(A[1],f1);
  function lines(f,then){
    if(f==='-'){P.input([],function(L){then(L.open?L.slice(0,-1):L)});return}
    var n=P.unread(P.find(f));
    if(!n||n.prot||n.type==='d'){mesg('cannot open '+f);P.status(2);return}
    var T=P.text(n);then(T.open?T.slice(0,-1):T);
  }
  lines(f1,function(L0){lines(f2,function(L1){diff(L0,L1)})});
  function key(l){return bflag?l.replace(/[ \t]+$/,'').replace(/[ \t]+/g,' '):l}
  function diff(L0,L1){
    var ids=new Map(),F=[L0,L1].map(function(L){return [null].concat(L.map(function(l){var q=key(l);if(!ids.has(q))ids.set(q,ids.size+1);return ids.get(q)}))});
    var len=[L0.length,L1.length],pref=0,suff=0,i,j;
    while(pref<len[0]&&pref<len[1]&&F[0][pref+1]===F[1][pref+1])pref++;
    while(suff<len[0]-pref&&suff<len[1]-pref&&F[0][len[0]-suff]===F[1][len[1]-suff])suff++;
    var S=[0,1].map(function(j){var n=len[j]-pref-suff,s=[{serial:0,value:0}];for(var i=1;i<=n;i++)s.push({serial:i,value:F[j][pref+i]});return s}),sl=[S[0].length-1,S[1].length-1];
    function cmp(x,y){return x.value-y.value||x.serial-y.serial}
    var a0=S[0].slice(1).sort(cmp),b0=S[1].slice(1).sort(cmp),sa=[S[0][0]].concat(a0),sb=[S[1][0]].concat(b0);
    /* equiv() */
    var member=[],n=sl[0],m=sl[1];i=1;j=1;
    while(i<=n&&j<=m){if(sa[i].value<sb[j].value)sa[i++].value=0;else if(sa[i].value===sb[j].value)sa[i++].value=j;else j++}
    while(i<=n)sa[i++].value=0;
    sb[m+1]={value:0,serial:0};
    j=0;
    while(++j<=m){member[j]=-sb[j].serial;while(sb[j+1].value===sb[j].value){j++;member[j]=sb[j].serial}}
    member[j]=-1;
    var cls=[];for(i=1;i<=n;i++)cls[sa[i].serial]=sa[i].value; /* unsort() */
    /* stone() */
    var clist=[],klist=[];
    function newcand(x,y,pred){clist.push({x:x,y:y,pred:pred});return clist.length-1}
    function search(c,k,y){
      if(clist[c[k]].y<y)return k+1;
      var lo=0,hi=k+1,l;
      while((l=(lo+hi)>>1)>lo){var t=clist[c[l]].y;if(t>y)hi=l;else if(t<y)lo=l;else return l}
      return l+1;
    }
    var K=0;klist[0]=newcand(0,0,0);
    for(i=1;i<=n;i++){
      j=cls[i];if(!j)continue;
      var y=-member[j],oldl=0,oldc=klist[0];
      do{
        if(y<=clist[oldc].y)continue;
        var l=search(klist,K,y);
        if(l!==oldl+1)oldc=klist[l-1];
        if(l<=K){if(clist[klist[l]].y<=y)continue;var tc=klist[l];klist[l]=newcand(i,y,oldc);oldc=tc;oldl=l}
        else{klist[l]=newcand(i,y,oldc);K++;break}
      }while((y=member[++j])>0);
    }
    /* unravel() */
    var J=[];
    for(i=0;i<=len[0];i++)J[i]=i<=pref?i:i>len[0]-suff?i+len[1]-len[0]:0;
    for(var q=clist[klist[K]];q.y!==0;q=clist[q.pred])J[q.x+pref]=q.y+pref;
    /* output() and change() */
    var O=[],any=false;
    function range(x,y,sep){return String(x>y?y:x)+(x<y?sep+y:'')}
    function change(a1,b1,c1,d1){
      if(a1>b1&&c1>d1)return;
      any=true;
      var ch=a1>b1?'a':c1>d1?'d':'c';
      if(opt!==1)O.push(range(a1,b1,',')+ch+(opt!==-1?range(c1,d1,','):''));
      else O.push(ch+range(a1,b1,' '));
      if(opt===0){for(var x=a1;x<=b1;x++)O.push('< '+L0[x-1]);if(a1<=b1&&c1<=d1)O.push('---')}
      for(var z=c1;z<=d1;z++)O.push((opt===0?'> ':'')+L1[z-1]);
      if(opt!==0&&c1<=d1)O.push('.');
    }
    var mm=len[0],i0,i1,j0,j1;
    J[0]=0;J[mm+1]=len[1]+1;
    if(opt!==-1)for(i0=1;i0<=mm;i0=i1+1){
      while(i0<=mm&&J[i0]===J[i0-1]+1)i0++;
      j0=J[i0-1]+1;i1=i0-1;
      while(i1<mm&&J[i1+1]===0)i1++;
      j1=J[i1+1]-1;J[i1]=j1;
      change(i0,i1,j0,j1);
    }
    else for(i0=mm;i0>=1;i0=i1-1){
      while(i0>=1&&J[i0]===J[i0+1]-1&&J[i0]!==0)i0--;
      j0=J[i0+1]-1;i1=i0+1;
      while(i1>1&&J[i1-1]===0)i1--;
      j1=J[i1-1]+1;J[i1]=j1;
      change(i1,i0,j1,j0);
    }
    if(mm===0)change(1,0,1,len[1]);
    P.say(O);
    P.status(any?1:0);
  }
});

/* ---------- cmp: cmp.c. The first difference, by character and line; -l every one, in octal; -s nothing, the status only ---------- */
cmd('cmp',function(a){
  var A=a.slice(),lflg=1;
  if(/^-s/.test(A[0]||'')){lflg--;A.shift()}
  if(/^-l/.test(A[0]||'')){lflg++;A.shift()}
  if(A.length<2){P.typeLine('cmp: arg count');P.status(2);return}
  function open(x){if(x==='-')return null;var n=P.unread(P.find(x));return n&&!n.prot?n:false}
  var n1=open(A[0]);
  function bad(x){if(lflg)P.typeLine('cmp: cannot open '+x);P.status(2)}
  if(n1===false){bad(A[0]);return}
  var n2=open(A[1]);
  if(!n2){bad(A[1]);return}
  function otoi(s){var v=0,b=s.charAt(0)==='0'?8:10;for(var i=0;i<s.length&&/\d/.test(s.charAt(i));i++)v=v*b+ +s.charAt(i);return v}
  function go(s1){
    var s2=P.bytes(n2),k1=A.length>2?otoi(A[2]):0,k2=A.length>3?otoi(A[3]):0;
    if(k1>s1.length){P.typeLine('cmp: EOF on '+A[0]);P.status(1);return}
    if(k2>s2.length){P.typeLine('cmp: EOF on '+A[1]);P.status(1);return}
    s1=s1.slice(k1);s2=s2.slice(k2);
    var chr=0,line=1,e=false,O=[];
    for(var i=0;;i++){
      chr++;
      var c1=i<s1.length?s1.charCodeAt(i)&255:-1,c2=i<s2.length?s2.charCodeAt(i)&255:-1;
      if(c1===c2){if(c1===10)line++;if(c1<0){P.say(O);P.status(e?1:0);return}continue}
      if(!lflg){P.status(1);return}
      if(c1<0||c2<0){P.say(O.concat(['cmp: EOF on '+(c1<0?A[0]:A[1])]));P.status(1);return}
      if(lflg===1){P.typeLine(A[0]+' '+A[1]+' differ: char '+chr+', line '+line);P.status(1);return}
      e=true;O.push(String(chr).padStart(6)+' '+c1.toString(8).padStart(3)+' '+c2.toString(8).padStart(3));
    }
  }
  if(n1===null)P.input([],function(L){go(P.joined(L))});else go(P.bytes(n1));
});

/* ---------- od: od.c, a word (two bytes, the low one first, as on the PDP-11) at a time, eight to a line: -o octal (the default),
   -d decimal, -x hexadecimal, -c characters, -b bytes in octal; an offset; a run of lines the same as the one before is one * ---------- */
cmd('od',function(a){
  var A=a.slice(),conv=0,max=0,base=8,addr=0;
  if(A.length&&A[0].charAt(0)==='-'){
    var p=A.shift();
    for(var i=0;i<p.length;i++){var f=0,c=p.charAt(i);if(c==='o'){conv|=1;f=6}else if(c==='d'){conv|=2;f=5}else if(c==='x'||c==='h'){conv|=8;f=4}else if(c==='c'){conv|=16;f=7}else if(c==='b'){conv|=32;f=7}if(f>max)max=f}
  }
  if(!conv){max=6;conv=1}
  function putn(n,b,c){var s='';for(var i=0;i<c;i++){var d=n%b;s=(d>9?String.fromCharCode(87+d):String(d))+s;n=Math.floor(n/b)}return s}
  function pre(n){return ' '.repeat(Math.max(0,max-n))}
  function cput(c){
    if(c>31&&c<127)return '  '+String.fromCharCode(c);
    return {0:' \\0',8:' \\b',12:' \\f',10:' \\n',13:' \\r',9:' \\t'}[c]||putn(c,8,3);
  }
  function putx(w,c){
    if(c===1)return pre(6)+putn(w,8,6);
    if(c===2)return pre(5)+putn(w,10,5);
    if(c===8)return pre(4)+putn(w,16,4);
    if(c===16)return pre(7)+cput(w&255)+' '+cput(w>>8);
    return pre(7)+putn(w&255,8,3)+' '+putn(w>>8,8,3);
  }
  function dump(s){
    var O=[],last=null,same=-1;
    for(var at=addr;at<s.length;at+=16){
      var n=Math.min(16,s.length-at),W=[];
      for(var k=0;k<n;k+=2)W.push((s.charCodeAt(at+k)&255)|(k+1<n?(s.charCodeAt(at+k+1)&255)<<8:0));
      var sig=W.join(',')+(W.length<8?',0'.repeat(8-W.length):'');
      if(same>=0&&sig===last){if(same===0){O.push('*');same=1}continue}
      var first=true;
      for(var cv=1;cv<64;cv<<=1){
        if(!(cv&conv))continue;
        O.push((first?putn(at,base,7)+' ':'\t')+W.map(function(w){return putx(w,cv)}).join(' '));
        first=false;
      }
      same=0;last=sig;
    }
    O.push(putn(Math.max(s.length,addr),base,7));
    P.say(O.map(P.detab));
  }
  function offset(s){
    if(s.charAt(0)==='+')s=s.slice(1);
    if(s.charAt(0)==='x'){s=s.slice(1);base=16}else if(s.slice(0,2)==='0x'){s=s.slice(2);base=16}else if(s.charAt(0)==='0')base=8;
    if(s.indexOf('.')>=0)base=10;
    var v=0,i=0;
    for(;i<s.length;i++){var d=s.charAt(i);if(/\d/.test(d))v=v*base+ +d;else if(/[a-f]/.test(d)&&base===16)v=v*base+d.charCodeAt(0)-87;else break}
    if(s.charAt(i)==='.')i++;
    if(/[bB]/.test(s.charAt(i)))v*=512;
    addr=v;
  }
  var file=A.length&&A[0].charAt(0)!=='+'?A.shift():null;
  if(file!==null){var n=P.unread(P.find(file));if(!n||n.prot){P.typeLine('cannot open '+file);P.status(1);return}}
  if(A.length)offset(A[0]);
  if(file!==null)dump(n.type==='d'?'':P.bytes(n));
  else P.input([],function(L){dump(P.joined(L))});
});

/* ---------- sum: sum.c, its 16-bit rotating checksum and the size in 512-byte blocks ---------- */
cmd('sum',function(a){
  var bad=0,O=[];
  function one(s,name){
    var sum=0;
    for(var i=0;i<s.length;i++){sum=sum&1?(sum>>1)+0x8000:sum>>1;sum=(sum+(s.charCodeAt(i)&255))&0xFFFF}
    O.push(String(sum).padStart(5,'0')+String(Math.ceil(s.length/512)).padStart(6)+(a.length>1?' '+name:''));
  }
  if(!a.length){P.input([],function(L){one(P.joined(L));P.say(O)});return}
  a.forEach(function(x){
    var n=P.unread(P.find(x));
    if(!n||n.prot){P.say(O);O=[];err("sum: Can't open "+x);bad+=10;return}
    one(n.type==='d'?'':P.bytes(n),x);
  });
  P.say(O);P.status(bad);
});

/* ---------- pr: pr.c. 66-line pages: two blank lines, the heading (the file's date, its name or -h's, the page), two more, 56 lines
   of text, five blank; -n columns side by side, -m the files side by side, -t no heading or trailer, -l and -w the length and width,
   -s a separator, +n from page n. A file it cannot open is passed over in silence when its output is the terminal ---------- */
cmd('pr',function(a,raw,words){
  var A=words.slice(1),ncol=1,header=null,ntflg=false,length=66,width=72,tabc='',mflg=false,fpage=0,files=[],O=[];
  for(var i=0;i<A.length;i++){
    var w=A[i];
    if(w.charAt(0)==='-'){
      var c=w.charAt(1);
      if(c==='h'){if(i+1<A.length)header=A[++i];continue}
      if(c==='t'){ntflg=true;continue}
      if(c==='l'){length=parseInt(w.slice(2),10)||0;continue}
      if(c==='w'){width=parseInt(w.slice(2),10)||0;continue}
      if(c==='s'){tabc=w.charAt(2)||'\t';continue}
      if(c==='m'){mflg=true;continue}
      ncol=parseInt(w.slice(1),10)||0;continue;
    }
    if(w.charAt(0)==='+'){fpage=parseInt(w.slice(1),10)||0;continue}
    files.push(w);
    if(mflg)break;
  }
  function untab(l){return tabc?l:P.detab(l)}
  function stamp(d){return P.short(d)+' '+d.getFullYear()} /* ctime's "Nov 19 12:00" and the year */
  function print(L,name,date){
    var margin=ntflg?0:10;
    if(length<=margin)length=66;
    if(width<=0)width=72;
    var cols=mflg?L.length:ncol;
    if(cols>72||cols>width){err('pr: No room for columns.');return false}
    var colw=Math.floor(width/Math.max(cols,1)),per=length-margin,page=1,h=header===null?name:header;
    var src=mflg?null:L.map(untab),at=0;
    while(mflg?L.some(function(f){return f.at<f.L.length}):at<src.length){
      var P2=[];
      if(!ntflg)P2.push('','',stamp(date)+'  '+h+' Page '+page,'','');
      for(var r=0;r<per;r++){
        var line='';
        if(mflg){
          L.forEach(function(f,ci){var t=f.at<f.L.length?untab(f.L[f.at]):'';f.at++;if(ci<L.length-1){t=tabc?t+tabc:t.slice(0,colw).padEnd(colw)}line+=t});
        }
        else if(cols<=1){if(at<src.length)line=src[at++];else{P2.push('');continue}}
        else for(var ci=0;ci<cols;ci++){
          var k=at+ci*per+r,t=k<src.length?src[k]:'';
          line+=ci<cols-1?(tabc?(k<src.length?t+tabc:''):t.slice(0,colw).padEnd(colw)):t;
        }
        P2.push(line.replace(/ +$/,''));
      }
      if(!mflg&&cols>1)at+=per*cols;
      if(!ntflg)while(P2.length<length)P2.push('');
      if(page>=fpage)O=O.concat(P2);
      page++;
      if(mflg&&!L.some(function(f){return f.at<f.L.length}))break;
    }
    return true;
  }
  if(mflg){
    var M=[];files=A.slice(A.indexOf(files[0])).filter(function(x){return x.charAt(0)!=='-'&&x.charAt(0)!=='+'});
    files.forEach(function(x){var n=P.unread(P.find(x));if(n&&!n.prot&&n.type!=='d')M.push({L:P.text(n),at:0})});
    print(M,'',P.now());P.say(O);return;
  }
  if(!files.length){P.input([],function(L){print(L,'',P.now());P.say(O)});return}
  for(var f=0;f<files.length;f++){
    var n=P.unread(P.find(files[f]));
    if(!n||n.prot||n.type==='d'){if(P.piped())err("pr: can't open "+files[f]);continue}
    if(print(P.text(n),files[f],n.date)===false)break;
  }
  P.say(O);
});

/* ---------- chown and chgrp: chown.c and chgrp.c. chown(2) is the super-user's alone ("Not owner" for anyone else, their own files
   too); a name not in /etc/passwd or /etc/group is refused before that ---------- */
function chowner(which){
  return function(a){
    if(a.length<2){P.typeLine('usage: '+which+(which==='chown'?' uid':' gid')+' file ...');P.status(4);return}
    var id,name=a[0],own=which==='chown';
    if(/^\d*$/.test(name))id=+name;
    else{var r=own?pwnam(name):grnam(name);if(!r){P.typeLine((own?'unknown user id: ':'unknown group: ')+name);P.status(4);return}id=+r[2]}
    var bad=0;
    a.slice(1).forEach(function(x){
      var n=P.named(x);
      if(!n){err(x+': No such file or directory');bad=1;return}
      if(!P.isRoot()){err(x+': Not owner');bad=1;return}
      if(which==='chown'){var u=pwuid(id);n.owner=u?u[0]:String(id)}else n.group=id;
    });
    P.status(bad);
  };
}
cmd('chown',chowner('chown'));
cmd('chgrp',chowner('chgrp'));

/* ---------- time: time.c. The command as a child, then on its error output a blank line and the real time, the user and the system
   time, in seconds and tenths (none of the last two here) ---------- */
function printt(s,a){ /* time.c printt(), a in sixtieths of a second */
  var q=[6,10,10,6,10,6,10,10,10],pad='000      ',sep=['','','.','',':','',':','',''],nsep=['','','.','',' ','',' ','',''],d=[],i,o=s,nz=0;
  for(i=0;i<9;i++){d[i]=a%q[i];a=Math.floor(a/q[i])}
  while(--i>0){o+=d[i]?String(d[i]):nz?'0':pad.charAt(i);nz|=d[i];o+=nz?sep[i]:nsep[i]}
  return o;
}
cmd('time',function(a,raw,words){
  var W=words.slice(1);
  if(!W.length)return;
  var t0=Date.now();
  function after(s){
    var r=Math.floor((Date.now()-t0)/1000)*60;
    P.say([['','err'],[printt('real',r),'err'],[printt('user',0),'err'],[printt('sys ',0),'err']]);
    P.status(s);
  }
  if(!runnable(W[0])){err(W[0]+': No such file or directory');after(1);return} /* execvp failed: the child says so and exits 1 */
  child(W,after);
});

/* ---------- nice: nice.c. nice [ -n ] command: the command at a lower priority (10 unless -n), which here runs as fast as ever ---------- */
cmd('nice',function(a,raw,words){
  var W=words.slice(1);
  if(W.length&&W[0].charAt(0)==='-')W.shift();
  if(!W.length){err('usage: nice [ -n ] command');P.status(1);return}
  if(!runnable(W[0])){err('No such file or directory: '+W[0]);P.status(1);return}
  child(W,function(s){P.status(s)});
});

})(window.Phosphor);
