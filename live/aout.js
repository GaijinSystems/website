/* PHOSPHOR-9 terminal: machine "v7-1979", the programs that run on the PDP-11 (pdp11.js): V7's own cc, as, ld, size, nm and strip
   (v7bin.js), and the a.out files they make, which run when their names are typed. Each runs as V7's sh would start it: its
   arguments and environment on its stack, the terminal or the shell's pipe and files as its descriptors 0, 1 and 2. What a
   process writes to a file goes back into the file system here when the file is closed: text as text, and anything with a NUL
   or a byte over 0177 in it as a binary, whose bytes are kept in this browser (P.save) under the store key the file holds.
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE. */
(function(P){
'use strict';
var AKEY='v7-aout/',MEM=Object.create(null),BUNDLE=null,LOADING=null,EXIT=null;
var SYSMSG=['','Hangup','','Quit','Illegal instruction','Trace/BPT trap','IOT trap','EMT trap','Floating exception','Killed','Bus error',
  'Memory fault','Bad system call','','Alarm call','Terminated','Signal 16']; /* sh's msg.c: what it says of a death by each signal */

function clock(){return typeof performance!=='undefined'&&performance.now?performance.now():Date.now()} /* the time a run is measured by, which the date does not move */
function bytesOf(s){var b=new Uint8Array(s.length);for(var i=0;i<s.length;i++)b[i]=s.charCodeAt(i)&255;return b}
function strOf(b){var s='';for(var i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return s}
function unpack(){ /* the binaries, from v7bin.js's gzip'd blob */
  if(BUNDLE)return Promise.resolve(BUNDLE);
  if(LOADING)return LOADING;
  var z=bytesOf(atob(P.v7bin.z));
  if(typeof DecompressionStream==='undefined')return Promise.reject(new Error('no DecompressionStream'));
  LOADING=new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().then(function(ab){BUNDLE=new Uint8Array(ab);return BUNDLE});
  return LOADING;
}
function bundled(path){var e=BUNDLE&&P.v7bin.files[path];return e?BUNDLE.subarray(e[0],e[0]+e[1]):null}

/* ---------- the file system, as the kernel sees it ---------- */
var PW=null;
function passwd(){if(!PW){PW={};(P.colonRows('/etc/passwd')||[]).forEach(function(r){PW[r[0]]={uid:+r[2]||0,gid:+r[3]||0}})}return PW}
function uidOf(name){var p=passwd()[name];return p?p.uid:name==='root'?0:name==='bin'?3:9}
function gidOf(name){var p=passwd()[name];return p?p.gid:name==='bin'?3:1}
function nameOf(uid){var pw=passwd();for(var k in pw)if(pw[k].uid===uid)return k;return String(uid)}
function root(){return !!(P.isRoot&&P.isRoot())}
function mine(n){return n&&typeof n.store==='string'&&n.store.indexOf(AKEY)===0&&n.body==null}
function stored(n){ /* the bytes of a binary made here */
  if(MEM[n.store])return MEM[n.store];
  var s=P.saved(n.store);
  var b=typeof s==='string'?bytesOf(atob(s)):typeof n.raw==='string'?bytesOf(n.raw):new Uint8Array(0);
  MEM[n.store]=b;return b;
}
function sysBytes(n,path){ /* a program of the system's own: its bytes, or its a.out header with what size and nm read */
  var b=bundled(path);if(b)return b;
  var size=P.fsize(n),h=P.v7bin.heads[path];
  var out=new Uint8Array(size);
  if(h){
    var hb=bytesOf(atob(h));out.set(hb.subarray(0,Math.min(16,size)));
    var syms=bundled(path+'#syms');
    if(syms){var w=function(i){return hb[2*i]|hb[2*i+1]<<8},at=16+w(1)+w(2)+(w(7)?0:w(1)+w(2));if(at+syms.length<=size)out.set(syms,at)}
  }
  return out;
}
var host={
  namei:function(abs){
    var n=P.find(abs,true,true);
    if(n)return n;
    var w=P.why(abs);
    return w==='Permission denied'?13:w==='Not a directory'?20:2;
  },
  stat:function(n){
    var t=n.type==='d'?0o40000:n.type==='c'?0o20000:n.type==='b'?0o60000:0o100000;
    var path=P.pathOf(n),own=n.owner||'root';
    var size=mine(n)?stored(n).length:n.type==='f'&&!n.bin&&n.body!=null?bytesFor(n).length:P.fsize(n);
    return {mode:t|parseInt(P.octMode(n),8),ino:P.ino(path),nlink:P.links(n),uid:uidOf(own),gid:n.gid!==undefined?+n.gid:gidOf(own),size:size,
      mtime:Math.floor((+n.date||0)/1000),rdev:n.dev?(n.dev[0]<<8|n.dev[1]):0,dev:0};
  },
  content:function(n){
    if(mine(n))return stored(n);
    if(typeof n.raw==='string')return bytesOf(n.raw);
    if(n.bin)return sysBytes(n,P.pathOf(n));
    return bytesFor(n);
  },
  kids:function(n){return P.diskNames(n).map(function(k){return [k,k==='.'?n:k==='..'?n.parent:n.kids[k]]})},
  creat:function(abs,mode){
    if(P.find(P.dirOf(abs),true)===null)return 2;
    if(!P.writeFile(abs,[],false))return 13;
    var n=P.find(abs,true);if(!n)return 13;
    n.mode=P.modeText(mode&0o7777,'-');n.owner=root()?'root':P.st.user;
    return n;
  },
  store:store,
  unlink:function(abs){
    var n=P.find(abs,true,true,true);if(!n)return 2;
    if(n.type==='d'&&!root())return 1;
    var d=P.find(P.dirOf(abs),true);
    if(n.prot||!d||!P.mayPut(d))return 13;
    P.unlink(abs);
    if(n.parent===d&&n.name===abs.split('/').pop())for(var k in d.kids)if(d.kids[k]===n){n.name=k;break} /* its other name in the folder (ld's link of l.out to a.out) is now its own */
    return 0;
  },
  link:function(from,to){
    var n=P.find(from,true,true);if(!n)return 2;
    if(n.type==='d'&&!root())return 1;
    if(P.find(to,true,false,true))return 17;
    var d=P.find(P.dirOf(to),true);if(!d||d.type!=='d')return 2;
    if(!P.mayPut(d))return 13;
    d.kids[to.split('/').pop()]=n;return 0;
  },
  chmod:function(n,m){
    if(!root()&&n.owner!==P.st.user)return 1;
    n.mode=P.modeText(m&0o7777,n.type==='d'?'d':n.type==='c'?'c':n.type==='b'?'b':'-');return 0;
  },
  chown:function(n,uid){if(!root())return 1;n.owner=nameOf(uid);return 0},
  access:function(n,bits){
    if(n.prot)return 13;
    if(bits&4&&!P.may(n,'r'))return 13;
    if(bits&2&&(!P.may(n,'w')||n.ro))return 13;
    if(bits&1){if(!P.may(n,'x'))return 13;if(root()&&n.type!=='d'&&!/x/.test(P.modeOf(n)))return 13}
    return 0;
  },
  tty:function(n){var p=P.pathOf(n);return p==='/dev/null'?'null':/^\/dev\/(tty|console|tty0)$/.test(p)},
  now:function(){return Math.floor(P.now().getTime()/1000)},
  clock:clock
};
function bytesFor(n){return bytesOf(P.bytes(n)||'')}
function keyFor(b){ /* where a binary's bytes are kept: by what they are */
  var h=0;for(var i=0;i<b.length;i++)h=(h*31+b[i])|0;
  return AKEY+(h>>>0).toString(36)+b.length.toString(36);
}
function isBinary(b){for(var i=0;i<b.length;i++){var c=b[i];if(c===0||c>127)return true}return false}
function store(n,b){ /* the file now holds b */
  var path=P.pathOf(n),there=P.find(path,true)===n,tmp=path==='/tmp'||path.indexOf('/tmp/')===0;
  n.date=P.now();
  if(isBinary(b)){
    var k=keyFor(b);
    MEM[k]=b;
    if(!tmp&&there)P.save(k,btoa(strOf(b)));
    n.body=null;n.bin=true;n.store=k;n.size=b.length;n.raw=strOf(b);n.prog='a.out';
    if(!tmp)tidy();
    return;
  }
  if(mine(n)||n.store&&n.store.indexOf(AKEY)===0){delete n.store;n.bin=false;delete n.prog}
  var s=strOf(b),L=s.split('\n');
  if(L[L.length-1]==='')L.pop();else L.open=true;
  if(!L.length)L.open=false;
  var mode=n.mode;
  if(!(there&&P.writeFile(path,L,false))){n.body=L;n.size=0;delete n.raw}
  n.mode=mode;
  if(!tmp)tidy();
}
function tidy(){ /* binaries no file holds any more are not kept */
  var used={},list=P.saved(AKEY+'list')||[];
  walk(function(n){if(n.store&&n.store.indexOf(AKEY)===0)used[n.store]=1});
  var keep=[];
  list.concat(Object.keys(used)).forEach(function(k){if(keep.indexOf(k)>=0)return;if(used[k])keep.push(k);else{P.save(k,null);delete MEM[k]}});
  P.save(AKEY+'list',keep);
}
function walk(f){
  var seen=new Set();
  (function w(d,depth){
    if(depth>40||seen.has(d))return;seen.add(d);
    Object.keys(d.kids).forEach(function(k){var n=d.kids[k];if(n.type==='d'&&n.kids&&n!==d)w(n,depth+1);else if(n.type==='f')f(n)});
  })(P.root,0);
}

/* ---------- a run: the kernel, its processes, and the terminal ---------- */
var RUN=null;
function start(path,argv,done){ /* run the program at path with argv, as sh would; done() when it has ended. A program whose output goes
                                   straight into another a.out (P.pipeNext) waits for it, and the two run in the one kernel joined by a
                                   pipe of its own, as sh's pipeline: the writer sleeps once PIPSIZ bytes wait, and gets SIGPIPE once the
                                   reader has gone */
  var held=P.pipeHeld?P.pipeHeld():null,G=held&&held.x,nx=P.pipeNext?P.pipeNext():null,nn=nx&&findProg(nx.words[0]);
  if(G&&G.r.over)G=null; /* it has run alone already */
  var K=G?G.K:new P.V7Kernel(host),S=P.stdin(),r=G?G.r:{K:K,intr:false,top:null,term:'',out:'',tin:[],wait:[]};
  r.piped=P.piped(); /* where the last program's output goes: the pipeline's */
  if(!G){
    K.out=function(q,b,f){
      var s=strOf(b).replace(/\0/g,'');
      if(f.kind==='out'&&r.piped){
        r.out+=s;var i=r.out.lastIndexOf('\n');if(i>=0){P.say(r.out.slice(0,i).split('\n'));r.out=r.out.slice(i+1)}
        if(P.pipeGone&&P.pipeGone()){K.psignal(q,13);return -32} /* the command it writes into has read all it wants and gone: SIGPIPE, EPIPE */
        return;
      }
      s=s.replace(/[\x80-\xff]/g,function(c){return String.fromCharCode(c.charCodeAt(0)&127)});
      r.term+=s;
      var j=r.term.lastIndexOf('\n');
      if(j>=0){var L=r.term.slice(0,j).split('\n');r.term=r.term.slice(j+1);if(f.kind==='err')L.forEach(function(l){P.typeLine(l,'err')});else P.say(L)}
    };
    K.ttyRead=function(q,buf,cnt,cb){
      if(r.tin.length){give(q,buf,cnt,cb);return}
      q.state='sleep';q.waiting='tty';
      var w={q:q,buf:buf,cnt:cnt,cb:cb};r.wait.push(w);
      q.wake=function(intr){q.wake=null;q.waiting=null;r.wait.splice(r.wait.indexOf(w),1);if(intr)cb(-4)};
    };
  }
  function give(q,buf,cnt,cb){ /* a line, or the part of one a short read leaves, from what was typed */
    var l=r.tin[0];if(l===null){r.tin.shift();cb(0);return}
    var n=Math.min(cnt,l.length);
    for(var i=0;i<n;i++)q.d[(buf+i)&0xffff]=l[i];
    if(n<l.length)r.tin[0]=l.subarray(n);else r.tin.shift();
    cb(n);
  }
  if(!G)r.give=give;
  var q=K.newProc(null);r.top=q;
  q.uid=root()?0:uidOf(P.st.user);q.gid=root()?0:gidOf(P.st.user);q.cwd=P.st.cwd;q.umask=P.umask();
  if(G){q.fd[0]={pipe:G.pb,r:true,count:1};G.pb.readers++}
  else q.fd[0]=S?{pipe:{buf:bytesOf(P.joined(S)),pos:0,len:bytesOf(P.joined(S)).length,readers:1,writers:0},r:true,count:1}:{tty:true,r:true,count:1};
  var pb=nn&&mine(nn)?{buf:new Uint8Array(8192),pos:0,len:0,readers:0,writers:1}:null; /* the pipe into the next a.out */
  q.fd[1]=pb?{pipe:pb,w:true,count:1}:{tty:true,w:true,kind:'out',count:1};
  q.fd[2]={tty:true,w:true,kind:'err',count:1};
  var env=Object.keys(P.env).filter(function(k){return P.env[k]!=null}).map(function(k){return k+'='+P.env[k]});
  var e=K.execve(q,path,argv,env);
  var tops=(G?G.tops:[]).concat(e<0?[]:[{q:q,h:null}]);
  if(e<0){
    K.exit(q,0,false);K.reap(q);
    if(G)go(tops,true); /* the one before it runs on alone, and its reader is not there */
    done(-e);return;
  }
  if(pb){
    var me=tops[tops.length-1],next={K:K,r:r,tops:tops,pb:pb};
    me.h=P.pipeHold(next);
    if(me.h){me.h.lost=function(){go(tops,true)};done(0);return} /* it runs once the next command has joined it */
    q.fd[1]={tty:true,w:true,kind:'out',count:1};
  }
  go(tops,false);
  function go(T,alone){ /* run the kernel until each of T, the pipeline's processes, has ended. alone: the shell's status is not theirs */
    var order=[];
    if(alone){T[T.length-1].q.fd[1].pipe.readers=0} /* no reader: its first write gets SIGPIPE */
    K.onExit=function(x){
      var t=T.filter(function(y){return y.q===x})[0];if(!t)return;
      order.push(t);
      if(t.h)t.h.end(code(x));
      if(order.length===T.length)finish();
    };
    function code(x){var w=x.xstat,sig=w&0o177;return sig?128+sig:(w>>8)&255}
    function finish(){
      if(r.over)return;r.over=true;
      K.procs.slice().forEach(function(x){if(x.state!=='zombie')K.exit(x,9,true)});
      K.sync();RUN=null;
      if(r.out){P.say(Object.assign([r.out],{open:true}));r.out=''}
      if(r.term){P.say(Object.assign([r.term],{open:true}));r.term=''}
      var rc=0;
      order.forEach(function(t){ /* sh's await(): each death by a signal is said (another than the last with its process id first), and a
                                    newline ends it; the status is the first that is not 0 */
        var w=t.q.xstat,sig=w&0o177;
        if(sig){
          if(SYSMSG[sig])P.typeLine((t!==T[T.length-1]?t.q.pid+' ':'')+SYSMSG[sig]+(w&0o200?' - core dumped':''),'err');
          else if(T.length>1)P.typeLine('','err');
        }
        if(!rc)rc=code(t.q);
      });
      if(!alone)P.queue(function(){P.status(rc)}); /* after what it says, which goes out as an error */
      sync();
      if(!alone)done(0);
    }
    RUN=r;
    function step(){
      if(r.over)return;
      if(r.intr){r.over=true;RUN=null;K.sync();return}
      var t0=clock(),ran=0;
      for(;;){
        var any=false;
        K.procs.slice().forEach(function(x){if(x.state==="run"&&!r.over){ran+=K.exec(x,20000);any=true}});
        if(r.over)return;
        if(!any){
          var al=K.procs.filter(function(x){return x.alarm&&x.state!=='zombie'}).sort(function(a,b){return a.alarm-b.alarm})[0];
          if(r.wait.length){ask();return}
          if(al){var dt=Math.max(0,al.alarm-clock());al.alarm=0;P.queue(function(){return P.sleep(dt)});P.queue(function(){K.psignal(al,14);return step()});return}
          if(K.procs.some(function(x){return x.state==='sleep'&&x.waiting==='pause'})){r.over=true;RUN=null;K.sync();P.status(0);return} /* paused for good */
          finish();return;
        }
        if(clock()-t0>40||ran>150000)break; /* about 10 ms of the browser's time, then the page has its turn */
      }
      if(!r.piped&&r.term){P.say(Object.assign([r.term],{open:true}));r.term=''}
      P.queue(function(){return P.sleep(4)});P.queue(step); /* the page has its turn first: a step queued from a step runs straight after it */
    }
    function ask(){ /* the terminal is read: what the program wrote of a line goes up as the prompt */
      var pr=r.term;r.term='';
      P.ask(pr,function(l){
        if(r.over)return;
        if(l===P.INT){K.procs.forEach(function(x){K.psignal(x,2)});P.queue(step);return}
        r.tin.push(l===null?null:bytesOf(String(l)+'\n'));
        var w=r.wait.shift();
        if(w){w.q.wake=null;w.q.waiting=null;r.give(w.q,w.buf,w.cnt,w.cb)}
        P.queue(step);
      },true,!(K.tty.flags&0o10));
    }
    P.queue(step);
  }
}
/* ^C while it computes: SIGINT to every process of the terminal. One that catches or ignores it goes on (cc's own clean-up); if none does, all die */
var I0=P.onInterrupt;
P.onInterrupt=function(t){
  if(RUN&&!t){
    var live=RUN.K.procs.filter(function(x){return x.state!=='zombie'});
    if(live.some(function(x){return x.sig[2]})){live.forEach(function(x){RUN.K.psignal(x,2)});return {take:true}}
    RUN.intr=true;RUN=null;
    return I0?I0(t):null;
  }
  return I0?I0(t):null;
};

/* ---------- the a.outs in the file system: each runs when its name is typed (later.js marks them for the shell) ---------- */
function sync(){walk(function(n){if(mine(n))n.prog='a.out'})}
function findProg(word){ /* the file a command's name finds, as V7's sh looks: a name with a / in it is that file, any other each folder of PATH in turn */
  if(word.indexOf('/')>=0){var n=P.find(word,true);return n&&n.type==='f'?n:null}
  var r=P.pathFind(word,function(n){return n.type==='f'},':/bin:/usr/bin');return r?r.n:null;
}
function run(word,args,n){
  if(!BUNDLE)P.queue(function(){return unpack().catch(function(e){console.error(e)})}); /* the first time: the binaries unpacked first */
  P.queue(function(){
    if(!BUNDLE){P.typeLine(word+': cannot execute','err');P.status(1);return}
    start(P.pathOf(n),[word].concat(args),function(err){
      if(err===8&&!n.bin){P.runScript(P.text(n),[word].concat(args));return} /* not an a.out: sh runs it as a shell script */
      if(err){P.typeLine(word+': '+({7:'arg list too long',12:'too big',26:'text busy',2:'not found'}[err]||'cannot execute'),'err');P.status(1)} /* sh's service.c execs() */
    });
  });
}
['cc','as','ld','size','nm','strip'].forEach(function(name){
  P.command({names:[name],path:'/bin',hidden:true,noHelpFlag:true,run:function(a,raw,w){
    var word=w&&w[0]||name,n=findProg(word)||P.find('/bin/'+name,true);
    if(!n){P.typeLine(word+': not found','err');P.status(1);return}
    run(word,a,n);
  }});
});
P.command({names:['a.out'],hidden:true,noHelpFlag:true,run:function(a,raw,w){
  var word=w&&w[0]||'a.out',n=findProg(word);
  if(!n){P.typeLine(word+': not found','err');P.status(1);return}
  run(word,a,n);
}});
P.v7aout={sync:sync,store:store,host:host};
sync();
})(window.Phosphor);
