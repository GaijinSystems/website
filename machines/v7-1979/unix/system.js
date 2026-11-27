/* origin: phosphor:engine/commands/system.js @ v1.0.0 */
/* PHOSPHOR-9 terminal: system commands (dmesg, ps, uptime, hostname, ifconfig, ping, su, rm).
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE.
   What these print comes from the machine (examples/<name>/machine.js, or live/): its == dmesg ==
   and == ps == sections and its "offline:" line. */
(function(P){
'use strict';

P.command({names:['dmesg'],path:'/etc',
  man:{what:'print the boot messages',syn:'dmesg',desc:[
    'prints what the system said to itself while it was starting up.']},
  run:function(){
    if(P.profile.v7){ /* V7's dmesg.c: pdate() first ("\n%.12s\n" of ctime), then, as it has no
      copy of what it showed last (no -s), "..." and the kernel's message buffer */
      P.say(['',P.short(P.now()),'...'].concat(P.profile.sec.dmesg||[]));
      return;
    }
    P.say((P.profile.sec.dmesg||[]).map(function(l){ /* a record too long for the glass wraps indented */
      var x=P.lineOf(l);return [x[0],x[1],Object.assign({hang:4},x[2])];
    }));
  }});

/* == ps == rows: show pid tty time command. show is x (ps x), a (ps a) or - (always) */
var PSN=0;
P.newPid=function(){ /* each new process gets the next id after the machine's own: ps, and a command started with & */
  if(!PSN){var T=table();PSN=(T.length?T.reduce(function(m,r){return Math.max(m,parseInt(r.p[0],10)||0)},0):995)+5} /* a machine with no == ps == rows has its own ps: well past it */
  return PSN++;
};
function table(){
  return (P.profile.raw.ps||[]).map(function(l){return l.trim().split(/\s+/)})
    .filter(function(f){return f.length>=5&&/^[xa-]$/i.test(f[0])})
    .map(function(f){return {show:f[0].toLowerCase(),p:[f[1],f[2],f[3],f.slice(4).join(' ')]}});
}
P.command({names:['ps'],path:'/bin',
  man:function(pr){return {what:'process status',syn:pr.csh?'ps [ aux ]':'ps [ ax ]',desc:[
    'lists your processes: process id, terminal, cpu time used, and the command.',
    '',
    'a    also list processes on other terminals.'].concat(pr.csh?[
    'u    a user oriented output is produced. this includes the fields user, %cpu, %mem, sz and rss.']:[],[
    'x    also list processes with no terminal at all.']),bugs:[
    'it shows what other people are doing.']}},
  run:function(a){
    var fl=a.join('').replace(/-/g,''),T=table(),R=[],me=String(P.pidNow()||P.newPid()),tty=P.profile.tty.replace(/^tty/,''); /* the terminal as TT shows it, its name less tty: 4.3BSD's 02, V7's 0 */
    var B=P.profile.bsd43,up=null;
    T.forEach(function(r){
      if(!(r.show==='-'||fl.indexOf(r.show)>=0))return;
      if(B&&/^-/.test(r.p[3])){ /* 4.3BSD's ps.c: a login shell, whose parent is init, only with g or x; a command that starts with - has its name after it */
        if(r.show==='-')up=r.p[0];
        if(!/[gx]/.test(fl))return;
        R.push([r.p[0],r.p[1],r.p[2],r.p[3]+' ('+r.p[3].slice(1).split(' ')[0]+')',r.p[4],1]);return;
      }
      R.push(r.p);
    });
    if(B)P.bourne.shells().forEach(function(t){R.push([String(t.pid),tty,'0:00',t.bash?'-sh'+(t.args?' '+t.args:'')+' (csh)':'sh',false,up]);up=String(t.pid)}); /* the shells started at the terminal since: a csh shows as -sh (csh), its flags after the -sh */
    P.jobs().forEach(function(j){if(String(j.pid)!==me)R.push([String(j.pid),tty,'0:00',j.cmd,j.stopped])}); /* the jobs started with & */
    R.push([me,tty,'0:00',('ps '+a.join(' ')).trim()]);
    function tt(p,i){return p[1].slice(0,2).padEnd(2)+' '+(i===R.length-1?'R':p[4]?'T':p[1]==='?'?'I':'S').padEnd(4)} /* Berkeley's TT and STAT: this ps runs, the rest sleep (or are stopped), idle when they have no terminal */
    if(P.profile.csh&&/u/.test(fl)){ /* the long form, and everyone's name on it */
      P.say(['USER       PID %CPU %MEM   SZ  RSS TT STAT  TIME COMMAND'].concat(R.map(function(p,i){
        var mine=p[1]===tty,k=parseInt(p[0],10)||1;
        return (mine?P.st.user:'root').padEnd(8)+p[0].padStart(5)+'  0.0'+((k*7%19)/10).toFixed(1).padStart(5)+String(40+k*3%140).padStart(5)+String(20+k*5%110).padStart(5)+' '+tt(p,i)+p[2].padStart(6)+' '+p[3];
      })));
      return;
    }
    if(P.profile.bsd43&&/l/.test(fl)){ /* 4.3BSD's ps.c lpr(): %7x%4d%6u%6u%3d%4d%3d%5x%4d%5d, the WCHAN (6 wide; blank when running), %4.4s STAT, TT, TIME */
      var me43=P.isRoot()?0:9;
      P.say(['      F UID   PID  PPID CP PRI NI ADDR  SZ  RSS WCHAN  STAT TT  TIME COMMAND'].concat(R.map(function(p,i){
        var last=i===R.length-1,k=parseInt(p[0],10)||1,c=p[3],sys=p[1]==='?',uid=sys||p[1]==='co'?0:me43,
          pp=sys?(k<3?0:1):p[5]!==undefined?+p[5]:/^-csh/.test(c)?1:+(up||R[0][0]),
          t=/^(\d+):(\d+)$/.exec(p[2])||[0,0,0];
        return (last?'1008001':sys&&k<3?'80003':'8001').padStart(7)+String(uid).padStart(4)+String(k).padStart(6)+String(pp).padStart(6)+'  0'+
          String(last?25:p[4]?15:/csh/.test(c)?15:5).padStart(4)+'  0'+(0x1566+k*0x2f%0xfff).toString(16).padStart(5)+String(40+k*3%40).padStart(4)+String(30+k*5%40).padStart(5)+
          ' '+(last?'':/csh/.test(c)?'pause':sys?'select':'tty').padStart(6)+' '+(last?'R':p[4]?'T':sys?'I':'S').padEnd(4)+' '+p[1].slice(0,2).padEnd(2)+String(+t[1]).padStart(3)+':'+t[2]+' '+c;
      })));
      return;
    }
    if(P.profile.csh){ /* Berkeley's columns */
      P.say(['  PID TT STAT  TIME COMMAND'].concat(R.map(function(p,i){return p[0].padStart(5)+' '+tt(p,i)+p[2].padStart(5)+' '+p[3]})));
      return;
    }
    if(/l/.test(fl)&&P.profile.v7){ /* V7's ps.c, l: the long form, its columns as its printf()s make them */
      var me9=P.isRoot()?0:9,o8=function(n,w){return n.toString(8).padStart(w)};
      P.say([' F S UID   PID  PPID CPU PRI NICE  ADDR  SZ  WCHAN TTY TIME CMD'].concat(R.map(function(p,i){
        var c=p[3],k=parseInt(p[0],10)||0,last=i===R.length-1,f=c==='swapper'?3:1,st=last?'R':p[4]?'T':'S',
          uid=/^\/etc\//.test(c)||c==='swapper'?0:p[1]==='co'?8:me9,
          pp=c==='swapper'||c==='/etc/init'?0:p[1]==='?'||/^-sh$/.test(c)?1:p[1]==='co'?31:44,
          pri=last?60:c==='swapper'?0:/^\/etc\/(update|cron)$/.test(c)?40:/^-sh$/.test(c)&&p[1]!=='co'?30:/^\/etc\/init$/.test(c)?30:28,
          sz=c==='swapper'?0:c==='-sh'?9:/^\/etc\//.test(c)?3+k%4:5+k%7,addr=c==='swapper'?0:0o1600+k*0o167%0o7000,
          t=/^(\d+):(\d+)$/.exec(p[2])||[0,0,0];
        return o8(f,2)+' '+st+String(uid).padStart(4)+String(k).padStart(6)+String(pp).padStart(6)+String(last?4:0).padStart(4)+String(pri).padStart(4)+String(20).padStart(5)+
          o8(addr,6)+String(sz).padStart(4)+(last?'       ':o8(0o141000+k*0o72%0o7777,7))+' '+p[1].slice(0,2).padEnd(2)+' '+String(+t[1]).padStart(2)+':'+t[2]+' '+c.slice(0,30);
      })));
      return;
    }
    P.say(['   PID TTY TIME CMD'].concat(R.map(function(p){return p[0].padStart(6)+' '+p[1].slice(0,2).padEnd(2)+p[2].padStart(6)+' '+p[3]})));
  }});

/* 4.3BSD's w.c, whose uptime is w -u: prttime() prints minutes as %3d:%02d (or %2d alone, or blanks for none), and prtat() a time of day
   as that and am or pm when it is less than 18 hours ago, as the weekday and hour within a week, else the day, month and year */
P.bsdTime=function(t,tail){return (t>=60?String(Math.floor(t/60)).padStart(3)+':'+P.p2(t%60):t>0?'    '+String(t).padStart(2):'      ')+tail};
P.bsdAt=function(d,now){
  var hr=d.getHours(),pm=hr>11,h=hr%12||12,ago=now-d;
  if(ago<=18*36e5)return P.bsdTime(h*60+d.getMinutes(),pm?'pm':'am');
  if(ago<=7*864e5)return ' '+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]+String(h).padStart(2)+(pm?'pm':'am');
  return ' '+String(d.getDate()).padStart(2)+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()]+String(d.getFullYear()%100).padStart(2);
};
P.bsdUp=function(now,boot,L){ /* w's first line: the time, how long up (uptime += 30: to the nearest minute), the users and the load average */
  var u=Math.floor(((now-boot)/1000+30)/60),days=Math.floor(u/1440),hrs=Math.floor(u%1440/60),mins=u%60,o=P.bsdAt(now,now)+'  up';
  if(days>0)o+=' '+days+' day'+(days>1?'s':'')+',';
  if(hrs>0&&mins>0)o+=' '+String(hrs).padStart(2)+':'+P.p2(mins)+',';
  else{if(hrs>0)o+=' '+hrs+' hr'+(hrs>1?'s':'')+',';if(mins>0)o+=' '+mins+' min'+(mins>1?'s':'')+','}
  return o+'  2 users,  load average: '+L.join(', ');
};
P.command({names:['uptime'],path:'/bin',
  man:{what:'show how long the system has been up',syn:'uptime',desc:[
    'prints the time, how long the machine has been running, how many users are logged in, and the load average over the last 1, 5 and 15 minutes.']},
  run:function(){ /* up since the machine was installed (or three days, early in the year) */
    var now=P.now(),SD=P.systemDate,boot=P.bootAt||(now-SD>864e5?SD:new Date(now-(3*864e5+4*36e5+12*6e4))), /* bootAt: a machine that has just booted, as its boot showed */
        m=Math.floor((now-boot)/6e4),d=Math.floor(m/1440),hr=now.getHours();
    function la(){return (Math.random()*.06).toFixed(2)}
    if(P.profile.bsd43){P.typeLine(P.bsdUp(now,boot,[la(),la(),la()]));return}
    if(P.profile.irix){P.typeLine(P.bsdUp(now,boot,['0.08','0.03','0.01']));return} /* IRIX's /usr/bsd/uptime is 4.3BSD's w -u, with w's load in the same minute */
    var ws=P.profile.perror?'  ':' ';
    P.typeLine((P.profile.perror?' ':'')+(hr%12||12)+':'+P.p2(now.getMinutes())+(hr<12?'am':'pm')+ws+'up '+(d?d+' day'+(d>1?'s':'')+', ':'')+
      Math.floor(m%1440/60)+':'+P.p2(m%60)+','+ws+'2 users,'+ws+'load average: '+la()+', '+la()+', '+la());
  }});

P.command({names:['hostname'],path:'/bin',
  man:{what:'print name of current host system',syn:'hostname [ nameofhost ]',desc:[
    'prints the name of this machine. only the super-user may change it, by giving the new nameofhost.']},
  run:function(a){
    if(a[0]){P.typeLine('hostname: permission denied','err');return} /* only root may rename the machine */
    P.typeLine(P.st.hostname);
  }});

P.command({names:['ifconfig'],path:'/etc',
  man:{what:'configure network interface',syn:'ifconfig [ interface ]',desc:[
    'prints the state of the network interfaces, or of the one named.']},
  run:function(a){
    var L=P.profile.sec.ifconfig||[],at=-1;
    if(!a[0]){P.say(L);return} /* the machine's == ifconfig == section; an interface starts at the margin */
    L.forEach(function(l,i){if(String(l).indexOf(a[0]+':')===0)at=i});
    if(at<0){P.typeLine('ifconfig: '+a[0]+': no such interface','err');return}
    P.say([L[at],L[at+1]||'']);
  }});

/* Debian's ping is iputils 20240905's (trixie): glibc's getopt, the destination its last operand, looked up in /etc/hosts (the resolver's
   servers never answer, and no route out is there, as for the machine's other tools), one echo a second (-i) until -c's count or -w's
   deadline, or until ^C, which it catches to print its statistics. The page's own server answers as on the other machines, with real
   round trips; the address shown for it is its name (the page cannot learn the address) */
var PINGUSE=["", "Usage", "  ping [options] <destination>", "", "Options:", "  <destination>      DNS name or IP address", "  -3                 RTT precision (do not round up the result time)", "  -a                 use audible ping", "  -A                 use adaptive ping", "  -B                 sticky source address", "  -c <count>         stop after <count> replies", "  -C                 call connect() syscall on socket creation", "  -D                 print timestamps", "  -d                 use SO_DEBUG socket option", "  -e <identifier>    define identifier for ping session, default is random for", "                     SOCK_RAW and kernel defined for SOCK_DGRAM", "                     Imply using SOCK_RAW (for IPv4 only for identifier 0)", "  -f                 flood ping", "  -h                 print help and exit", "  -H                 force reverse DNS name resolution (useful for numeric", "                     destinations or for -f), override -n", "  -I <interface>     either interface name or address", "  -i <interval>      seconds between sending each packet", "  -L                 suppress loopback of multicast packets", "  -l <preload>       send <preload> number of packages while waiting replies", "  -m <mark>          tag the packets going out", "  -M <pmtud opt>     define path MTU discovery, can be one of <do|dont|want|probe>", "  -n                 no reverse DNS name resolution, override -H", "  -O                 report outstanding replies", "  -p <pattern>       contents of padding byte", "  -q                 quiet output", "  -Q <tclass>        use quality of service <tclass> bits", "  -s <size>          use <size> as number of data bytes to be sent", "  -S <size>          use <size> as SO_SNDBUF socket option value", "  -t <ttl>           define time to live", "  -U                 print user-to-user latency", "  -v                 verbose output", "  -V                 print version and exit", "  -w <deadline>      reply wait <deadline> in seconds", "  -W <timeout>       time to wait for response", "", "IPv4 options:", "  -4                 use IPv4", "  -b                 allow pinging broadcast", "  -R                 record route", "  -T <timestamp>     define timestamp, can be one of <tsonly|tsandaddr|tsprespec>", "", "IPv6 options:", "  -6                 use IPv6", "  -F <flowlabel>     define flow label, default is random", "  -N <nodeinfo opt>  use IPv6 node info query, try <help> as argument", "", "For more details see ping(8)."];
function iputils(a){
  var c=0,iv=1,sz=56,quiet=false,num=false,fam=0,dl=0,stamp=false,ops=[],S='46?aAbBc:CdDe:fF:hHi:I:l:Lm:M:nN:Op:qQ:rRs:S:t:T:UvVw:W:3',i,j;
  function use(m){if(m)P.typeLine('ping: '+m,'err');PINGUSE.forEach(function(l){P.typeLine(l,'err')});P.queue(function(){P.status(2)})} /* usage(): on standard error, status 2 */
  function die(m,st){P.typeLine('ping: '+m,'err');P.queue(function(){P.status(st)})}
  function count(x,lo,hi,what){ /* strtol_or_err's way */
    if(!/^\s*[-+]?\d+$/.test(x)){die(what+": '"+x+"'",1);return null}
    var v=+x;if(v<lo||v>hi){die(what+": '"+x+"': out of range: "+lo+' <= value <= '+(hi===Infinity?'9223372036854775807':hi),1);return null}return v}
  for(i=0;i<a.length;i++){var x=a[i];
    if(x==='--'){ops=ops.concat(a.slice(i+1));break}
    if(x.charAt(0)!=='-'||x==='-'){ops.push(x);continue}
    for(j=1;j<x.length;j++){var ch=x.charAt(j),k=ch===':'?-1:S.indexOf(ch),v=null;
      if(k<0||ch==='?'){use("invalid option -- '"+ch+"'");return}
      if(S.charAt(k+1)===':'){v=j+1<x.length?x.slice(j+1):a[++i];if(v===undefined){use("option requires an argument -- '"+ch+"'");return}}
      if(ch==='c'){if((c=count(v,1,Infinity,'invalid argument'))===null)return}
      else if(ch==='s'){if((sz=count(v,0,65507,'invalid -s value'))===null)return}
      else if(ch==='w'){if((dl=count(v,0,2147483647,'invalid argument'))===null)return}
      else if(ch==='i'){var m=/^\s*[-+]?((\d+\.?\d*|\.\d+)([eE][-+]?\d+)?)?/.exec(v);iv=parseFloat(m[0])||0; /* strtod's way, with its exponent */
        if(m[0].length<v.length){P.typeLine('ping: option argument contains garbage: '+v.slice(m[0].length),'err');P.typeLine('ping: this will become fatal error in the future','err')}
        if(iv>2147483.647){die('bad timing interval: '+v,2);return}} /* over INT_MAX ms (real trixie: ping -i 2147484 says so, status 2, before it looks at the rest) */
      else if(ch==='q')quiet=true;else if(ch==='n')num=true;else if(ch==='4')fam=4;else if(ch==='6')fam=6;else if(ch==='D')stamp=true;
      else if(ch==='h'){use();return}
      else if(ch==='V'){P.typeLine('ping from iputils 20240905');P.typeLine('libcap: yes, IDN: yes, NLS: no, error.h: yes, getrandom(): yes, __fpending(): yes');return}
      if(v!==null)break;
    }
  }
  if(!ops.length){die('usage error: Destination address required',2);return}
  var h=ops[ops.length-1],hosts=(P.text(P.find('/etc/hosts'))||[]).map(function(l){return String(l).replace(/#.*/,'').trim().split(/\s+/)}).filter(function(r){return r.length>1}),
      SITE=P.st.site,site=!!SITE&&(h.toLowerCase()===SITE||h.toLowerCase()==='www.'+SITE||'www.'+h.toLowerCase()===SITE),addr=null,v6=false,numeric=false,D=P.debian||{};
  function aton(s){ /* inet_aton: 1 to 4 numbers, the last filling the rest */
    var p=s.split('.'),n=p.map(Number),max=[4294967295,16777215,65535,255][p.length-1];
    if(p.length>4||n.some(function(x,k){return k<p.length-1&&x>255})||n[p.length-1]>max)return null;
    var v=0;for(var k=0;k<p.length-1;k++)v=v*256+n[k];v=v*Math.pow(256,4-p.length+1)+n[p.length-1];
    return [v>>>24,v>>>16&255,v>>>8&255,v&255].join('.')}
  if(/^\d+(\.\d+){0,3}$/.test(h)&&(addr=aton(h))){numeric=true;if(addr==='0.0.0.0')addr='127.0.0.1'}
  else if(/:/.test(h)&&/^[0-9a-f:.]+$/i.test(h)){numeric=true;v6=true;addr=h.toLowerCase()}
  else if(site){addr=h}
  else{var hit=hosts.filter(function(r){return r.slice(1).some(function(n){return n.toLowerCase()===h.toLowerCase()})}).map(function(r){return r[0]});
    if(fam)hit=hit.filter(function(x){return /:/.test(x)===(fam===6)});
    hit.sort(function(x,y){return (/:/.test(y)?1:0)-(/:/.test(x)?1:0)}); /* a loopback name's ::1 first, as getaddrinfo orders them */
    if(!hit.length){die(h+': '+(h===''?'Name or service not known':'Temporary failure in name resolution'),2);return}
    addr=hit[0];v6=/:/.test(addr)}
  if(numeric&&fam&&(fam===6)!==v6){die(h+': Address family for hostname not supported',2);return}
  var loop=v6?addr==='::1'||addr===D.ip6:/^127\./.test(addr)||addr===D.ip4;
  if(!loop&&!site){die('connect: Network is unreachable',2);return}
  var from=num||numeric||site?addr:(function(){var r=hosts.filter(function(r){return r[0]===addr})[0];return (r?r[1]:addr)+' ('+addr+')'})();
  P.typeLine('PING '+h+' ('+addr+') '+(v6?sz+' data bytes':sz+'('+(sz+28)+') bytes of data.'));
  if(iv<0.002){die('cannot flood, minimal interval for user must be >= 2 ms, use -i 0.002 (or higher)',2);return}
  var tx=0,rx=0,T=[],t0=null,last=0,stop=false,live=true,wake=null,I0=P.onInterrupt;
  P.onInterrupt=function(t){ /* ^C: SIGINT, which ping catches: it stops sending and prints its statistics */
    if(live&&!t&&!stop&&!P.atPrompt()){stop=true;if(wake)wake();return {take:true,fresh:true}} /* the tty's ^C at the start of a line, which ping's newline ends */
    return I0?I0.apply(this,arguments):null};
  function fmt(us){us=Math.round(us);return us>=99950?String(Math.floor((us+500)/1000)):us>=9995?(Math.floor((us+50)/100)/10).toFixed(1):us>=1000?(Math.floor((us+5)/10)/100).toFixed(2):(us/1000).toFixed(3)} /* the reply's time: fewer decimals the longer it took */
  function ms3(us){return (Math.floor(us)/1000).toFixed(3)}
  function one(seq){
    P.queue(function(){
      if(stop)return;
      var t=performance.now();if(t0===null)t0=t;tx++;
      if(!site){T[seq]=Math.round(15+Math.random()*85);rx++;last=t;return} /* the loopback: 15 to 100 microseconds */
      var ac=new AbortController(),timer=setTimeout(function(){ac.abort()},2000);
      return fetch(location.origin+location.pathname+'?ping='+Date.now()+'-'+seq,{method:'HEAD',cache:'no-store',signal:ac.signal})
        .then(function(){T[seq]=(performance.now()-t)*1000;rx++;last=performance.now()},function(){})
        .then(function(){clearTimeout(timer)});
    });
    P.queue(function(){
      if(T[seq]==null||quiet)return;
      var d=new Date();
      P.typeLine((stamp?'['+(d.getTime()/1000).toFixed(6)+'] ':'')+(sz+8)+' bytes from '+from+': icmp_seq='+seq+' ttl=64'+(sz>=16?' time='+fmt(T[seq])+' ms':''));
    });
    P.queue(function(){
      if(stop||c&&tx>=c||P.statusNow()===141)return;
      var left=dl?dl*1000-(performance.now()-t0):Infinity;
      if(left<=0){stop=true;return}
      if(P.piped())return P.sleep(1).then(wait); /* into a pipe: its reader reads what is there now, and once it has gone the next reply's write gets SIGPIPE (real trixie: ping 127.0.0.1 | head -2, status 141) */
      return wait();
      function wait(){if(stop||P.statusNow()===141)return;return new Promise(function(r){var tm=setTimeout(r,Math.min(iv*1000,left));wake=function(){clearTimeout(tm);r()}}).then(function(){wake=null;if(dl&&performance.now()-t0>=dl*1000)stop=true});}
    });
    P.queue(function(){if(!stop&&!(c&&tx>=c)&&P.statusNow()!==141)one(seq+1)});
  }
  one(1);
  P.queue(function(){
    live=false;if(P.onInterrupt!==I0)P.onInterrupt=I0;
    if(P.statusNow()===141)return;
    var R=T.filter(function(x){return x!=null}),loss=tx?Number((100*(tx-rx)/tx).toPrecision(6)):0;
    P.typeLine('');
    P.typeLine('--- '+h+' ping statistics ---');
    P.typeLine(tx+' packets transmitted, '+rx+' received, '+loss+'% packet loss, time '+(rx&&t0!==null?Math.round(last-t0):0)+'ms');
    if(rx&&sz>=16){var mn=Math.min.apply(null,R),mx=Math.max.apply(null,R),av=R.reduce(function(s,x){return s+x},0)/R.length,
      md=Math.sqrt(Math.max(0,R.reduce(function(s,x){return s+x*x},0)/R.length-av*av));
      P.typeLine('rtt min/avg/max/mdev = '+ms3(mn)+'/'+ms3(av)+'/'+ms3(mx)+'/'+ms3(md)+' ms')}
    else P.typeLine('');
    P.status(!rx||dl&&c&&rx<c?1:0);
  });
  P.queue(function(){live=false;if(P.onInterrupt!==I0&&!stop)P.onInterrupt=I0},true); /* ended some other way (kill): the ^C goes back to what had it */
}
/* ping: localhost answers instantly (fake). The page's own server answers for real: each "packet"
   is a HEAD request for this page, so the times are genuine round trips. Nothing else is reachable.
   Switch it off with "commands: -ping" in site/config.js if you would rather it made no requests. */
P.command({names:['ping'],path:'/etc',
  man:{what:'send echo requests to a host',syn:'ping [ -c count ] host [ data size ] [ npackets ]',desc:[
    'sends npackets echo requests (default 4, at most 10), one a second, and reports how long each answer took. the data size is taken and changes nothing.',
    '',
    '-c count   stop after sending count echo requests: the same as npackets.',
    '',
    'localhost answers at once. one other host answers as well: the server this terminal came from. those times are real round trips across your own network.'],bugs:[
    'every other host is unknown. it is {year}.']},
  run:function(a){
    if(P.debian){iputils(a);return}
    a=a.map(function(x){return x.toLowerCase()}); /* host names never cared about case */
    var c=4,h=null,i,SITE=P.st.site,HOST=P.st.hostname,pos=0;
    for(i=0;i<a.length;i++){ /* ping host [data size] [npackets] */
      if(a[i]==='-c'&&a[i+1])c=parseInt(a[++i],10)||4;
      else if(a[i].charAt(0)!=='-'){if(!h)h=a[i];else if(++pos===2)c=parseInt(a[i],10)||c}
    }
    c=Math.max(1,Math.min(10,c));
    if(!h){P.typeLine('Usage:  ping [-drv] host [data size] [npackets]');return}
    var loop=['localhost','127.0.0.1',HOST].indexOf(h)>=0,
        real=!!SITE&&(h===SITE||h==='www.'+SITE||'www.'+h===SITE);
    if(!loop&&!real){P.typeLine('ping: unknown host '+h,'err');P.typeLine(P.profile.offline,'dim');return}
    var R=[],name=loop?'localhost':h;
    function ok(){return R.filter(function(x){return x!=null})}
    P.typeLine('PING '+name+': 56 data bytes');
    for(i=0;i<c;i++)(function(seq){
      if(seq)P.pause(1000);
      P.queue(function(){
        if(loop){R[seq]=.04+Math.random()*.05;return}
        var t=performance.now(),ac=new AbortController(),timer=setTimeout(function(){ac.abort()},2000);
        return fetch(location.origin+location.pathname+'?ping='+Date.now()+'-'+seq,{method:'HEAD',cache:'no-store',signal:ac.signal})
          .then(function(){R[seq]=performance.now()-t},function(){R[seq]=null})
          .then(function(){clearTimeout(timer)});
      });
      P.typeLine(function(){
        return R[seq]==null?'request timeout for icmp_seq '+seq
          :'64 bytes from '+name+': icmp_seq='+seq+'. time='+Math.round(R[seq])+'. ms';
      },'',null,{hang:4});
    })(i);
    P.typeLine('');
    P.typeLine('----'+name+' PING Statistics----');
    P.typeLine(function(){var n=ok().length;
      return c+' packets transmitted, '+n+' packets received, '+Math.round(100*(c-n)/c)+'% packet loss'},'',null,{hang:4});
    P.typeLine(function(){var o=ok();if(!o.length)return 'no answer.';
      return 'round-trip (ms)  min/avg/max = '+Math.round(Math.min.apply(null,o))+'/'+
        Math.round(o.reduce(function(s,x){return s+x},0)/o.length)+'/'+Math.round(Math.max.apply(null,o))},'',null,{hang:4});
  }});

function shellOf(who){ /* the login shell /etc/passwd gives who, which su starts: 'csh', 'sh' (an empty field is /bin/sh), or null */
  var r=P.passwd(who);
  return !r?null:/(^|\/)csh$/.test(r[6]||'')?'csh':!r[6]||/(^|\/)sh$/.test(r[6])?'sh':null;
}
P.command({names:['su'],path:'/bin',
  man:{what:'become super-user',syn:'su [ userid ]',desc:[
    'asks for the root password, then makes you the super-user, until you exit. userid, if given, must be root, your own name or the owner\'s; it makes no difference which.'],bugs:[
    'you do not know the root password. yet.']},
  run:function(a){
    var word=P.profile.rootPassword;
    if(P.profile.bsd43){ /* 4.3BSD's su.c: - and -f first; a name /etc/passwd lacks is "Unknown login"; to become a uid 0 you must be listed in
                            group 0 (wheel) in /etc/group, or it says so without asking for the password */
      var A=a.filter(function(x){return x!=='-'&&x!=='-f'}),who=A[0]&&A[0].charAt(0)!=='-'?A[0]:'root',pw=P.passwd(who);
      if(!pw){P.typeLine('Unknown login: '+who,'err');P.status(1);return}
      if(+pw[2]===0&&!P.isRoot()){
        var g0=P.colonRows('/etc/group').filter(function(r){return +r[2]===0})[0];
        if(g0&&(g0[3]||'').split(',').indexOf(P.st.user)<0){P.typeLine('You do not have permission to su '+who,'err');P.status(1);return}
      }
      if(+pw[2]!==0){ /* anyone else: their password, which is never known here (none: a shell as them, the same as this one) */
        if(P.isRoot()||!pw[1])return;
        P.ask('Password:',function(){P.pause(900);P.typeLine('Sorry','err');P.status(2)},false,true);
        return;
      }
      a=['root'];
    }
    if(P.profile.irix){ /* SVR3's su.c: su [-] [name]; a name /etc/passwd lacks is "su: Unknown id", status 1; no password asked when the entry has
                           none or root runs it; a wrong one is "su: Sorry", status 2 */
      var B=a[0]==='-'?a.slice(1):a,nm=B[0]||'root',e=P.passwd(nm);
      if(!e){P.typeLine('su: Unknown id: '+nm,'err');P.status(1);return}
      if(+e[2]!==0){ /* anyone else: their password, which is never known here (none: a shell as them, the same as this one) */
        if(P.isRoot()||!e[1])return;
        P.ask('Password:',function(){P.pause(900);P.typeLine('su: Sorry','err');P.status(2)},false,true);
        return;
      }
      if(P.isRoot())return;
      P.ask('Password:',function(line){
        if(word&&line!=null&&line!==P.INT&&line===word&&e[1]!=='*'){P.su(shellOf(nm));return} /* a * field (sysadm's) matches no password */
        P.pause(900);P.typeLine('su: Sorry','err');P.status(2);
      },false,true);
      return;
    }
    if(a[0]&&a[0]!=='root'&&a[0]!==P.st.owner&&a[0]!==P.st.user){P.typeLine('Unknown id: '+a[0]);return}
    if(P.st.user==='root')return;
    P.ask('Password:',function(line){
      if(word&&line!=null&&line!==P.INT&&P.fold(line)===P.fold(word)){P.su(shellOf(a[0]||'root'));return} /* case counts where the machine's does */
      P.pause(900);
      P.typeLine('Sorry','err');
    },false,true);
  }});

/* the ways to stop a machine: Berkeley had halt; before that, you synced and threw the switch */
P.command({names:['halt'],path:'/etc',enabled:function(p){return p.csh},
  man:{what:'stop the processor',syn:'halt [ -n ] [ -q ] [ -y ]',desc:['writes out what is in memory and stops the processor. only the super-user may do it.']},
  run:function(a){ /* 4.3BSD's halt.c: -n no sync (RB_NOSYNC), -q no killing first, -y even on a dialup, -l no log; anything else is its usage */
    for(var i=0;i<a.length;i++)if(!/^-[nqyl]$/.test(a[i])){P.typeLine('usage: halt [ -n ]','err');return}
    if(P.st.user!=='root'){P.typeLine("reboot: can't idle init",'err');return} /* its first kill(1, SIGTSTP) is refused */
    P.powerOff((a.indexOf('-n')<0?['syncing disks... done']:[]).concat(['halting'])); /* the kernel's boot() syncs unless RB_NOSYNC */
  }});
var syncs=0;
P.command({names:['sync'],path:'/bin',enabled:function(p){return !p.csh&&p.year<1980},
  man:{what:'update the super block',syn:'sync',desc:['writes out everything in memory. it is prudent to do this before stopping the processor. old hands do it three times.']},
  run:function(){
    if(P.st.user!=='root')return;
    if(++syncs===3)P.powerOff(['(the disks have stopped. reach for the switch.)']);
  }});

P.command({names:['rm'],path:'/bin',
  man:function(pr){ /* Debian's rm (examples/linux) takes -f and -R as well */
    var rest='you can only remove your own files, in your own home folder or in /tmp. unless the site says otherwise, what you remove stays removed at your next visit in this browser; /tmp starts empty.';
    return {what:'remove files',syn:'rm [ -rif ] file ...',desc:pr.bash?['removes each file named. '+rest,'',
      '-f, --force   ignore nonexistent files and arguments, never prompt',
      '-r, -R, --recursive   remove directories and their contents recursively']:[
    'removes each file named. -r also removes folders and everything in them. -i asks about each file first, and removes it only after a y. -f says nothing about files that are not there or cannot be removed. '+rest]};
  },
  run:function(a){
    /* V7's and 4.3BSD's rm.c: -f says nothing of what is not there or cannot go (unless -i too), -i asks of each "rm: remove x? " and
       goes on only after a y; 4.3BSD's takes -f whenever its standard input is no terminal. Options come first; - ends them */
    var o='',k=0,bsd=P.profile.perror&&!P.profile.bash,v7=P.profile.v7;
    for(;k<a.length&&a[k].charAt(0)==='-'&&a[k].length>1;k++)o+=a[k].slice(1);
    if(a[k]==='-')k++;
    if(bsd&&/[^fiRr]/.test(o)){P.typeLine('usage: rm [-rif] file ...','err');return}
    var f=a.slice(k),rec=/[rR]/.test(o),ask=/i/.test(o),quiet=/f/.test(o)||bsd&&!!P.stdin(),denied=false;
    if(P.profile.irix&&!a.length){P.typeLine('usage: rm [-fir] file ...','err');P.status(2);return} /* SVR3's rm.c: argc <= 1 */
    if(!f.length){if(P.profile.perror&&!quiet)P.typeLine('usage: rm [-rif] file ...','err');return}
    function lockedIn(n,path,seen,up){ /* the first locked thing at or under n, by name. A link's lock is its target's, not this name's */
      if(n.prot&&n.parent===up&&n.name===path.split('/').pop())return path;
      if(n.type!=='d'||!n.kids||seen.indexOf(n)>=0)return null;
      seen.push(n);
      var names=Object.keys(n.kids);
      for(var i=0;i<names.length;i++){var r=lockedIn(n.kids[names[i]],path+'/'+names[i],seen,n);if(r)return r}
      return null;
    }
    function one(x){
      var n=P.find(x,true,false,true),at=n&&P.pathOf(n);
      if(!n){if(!quiet)P.typeLine('rm: '+x+(P.profile.irix?' non-existent':' nonexistent'),'err');return} /* SVR3's rm.c: "rm: %s non-existent" */
      if(n.type==='d'&&!rec){if(!quiet)P.typeLine('rm: '+x+' directory','err');return}
      var abs=P.norm(x),up=P.find(P.dirOf(abs),true),locked=lockedIn(n,abs,[],up);
      if(P.wreck.on&&P.isRoot()&&n.type==='d'&&n.parent===up&&(n===P.root||n.name===abs.split('/').pop())){wreckTree(n,x,abs,up);return} /* root, where the machine can be wrecked: all of it, / too */
      if(n===P.root||locked||!P.canWrite(abs)||P.inUse(at)){
        if(quiet&&!ask)return;
        denied=denied||!P.canWrite(locked||abs);
        P.typeLine('rm: '+x+' not removed','err');
        return;
      }
      P.unkid(up,abs.split('/').pop()); /* by the name given: a link has its own */
    }
    function wreckTree(top,x,abs,up){
      /* rm -r as root, as each system's rm.c does it, folder by folder: what is in a folder first, then the folder itself.
         V7's rm has no rmdir of its own: it runs /bin/rmdir (or /usr/bin/rmdir), and once that has gone, says so for every folder after.
         The root folder and a folder another file system is mounted on stay (rmdir fails: EBUSY), emptied. 4.3BSD's rm, given /, then
         loses its place in it at each folder that stayed, and says so even with -f (rm.c: its path is cut back one character too far) */
      var M=P.wreck.mounts||[],V=P.wreck.virtual||[],bsd=P.profile.bsd43,gnu=P.profile.bash;
      function rmdirThere(){return ['/bin/rmdir','/usr/bin/rmdir'].some(function(p){var r=P.find(p,true);return !!r&&r.type==='f'})}
      function name(p){return p.replace(/^\/\//,'/')}
      function walk(d,path){ /* true when d has gone */
        if(V.indexOf(path)>=0)return busy(d,path); /* the kernel's own: nothing in it is on the disk */
        Object.keys(d.kids).forEach(function(k){
          var c=d.kids[k],p=(path==='/'?'':path)+'/'+k;
          if(c.type==='d'&&c!==d&&c.parent===d&&c.name===k){
            var went=walk(c,p);
            if(went)P.unkid(d,k);
            else if(bsd&&d===P.root&&top===P.root)P.typeLine('rm: internal synchronization error: /, '+k.slice(1)+', '+k,'err');
          }
          else P.unkid(d,k); /* a file, a device, a link, or a second name for a folder: only the name goes */
        });
        if(P.profile.v7){if(!rmdirThere()){P.typeLine("rm: can't find rmdir");return false}return d!==P.root&&M.indexOf(path)<0}
        if(d===P.root||M.indexOf(path)>=0)return busy(d,path);
        return true;
      }
      function busy(d,path){ /* rmdir fails: the root, or a folder something is mounted on */
        if(gnu)P.typeLine("rm: cannot remove '"+name(path)+"': "+(d===P.root?'Is a directory':'Device or resource busy'),'err');
        else if(!quiet)P.typeLine('rm: '+name(path)+' not removed','err');
        return false;
      }
      if(walk(top,abs===P.norm('/')?'/':abs))P.unkid(up,abs.split('/').pop());
    }
    if(!ask&&(v7||P.profile.bsd43)){ /* 4.3BSD's the same: "rm: override protection 644 for name? " (not for a symbolic link) */ /* V7's rm.c: with no -f and a terminal for its input, a file it may not write is asked about first, "rm: name 644 mode ",
                     and goes on to its unlink only after a y; when its input is not a terminal, it is -f */
      if(P.stdin())quiet=true;
      (function next(i){
        if(i>=f.length)return;
        var x=f[i],n=P.find(x,true,false,true);
        if(!quiet&&n&&n.type!=='d'&&!n.dev&&!(bsd&&n.type==='s')&&!P.mayWrite(n)){
          var o=(parseInt(P.octMode(n),8)&511).toString(8);
          P.ask(v7?'rm: '+x+' '+o+' mode ':'rm: override protection '+o+' for '+x+'? ',function(l){if(l!==P.INT&&l&&l.charAt(0)==='y')one(x);if(l!==P.INT)next(i+1)});
          return;
        }
        one(x);next(i+1);
      })(0);
      return;
    }
    var nice=!P.profile.bsd43;
    if(!ask){f.forEach(one);if(denied&&nice)P.typeLine('nice try.','dim');return}
    (function next(i){
      if(i>=f.length){if(denied&&nice)P.typeLine('nice try.','dim');return}
      var x=f[i],n=P.find(x,true,false,true);
      if(!n||n.type==='d'&&!rec){one(x);next(i+1);return}
      var S=P.stdin(),q=['rm: remove '+x+'? '];
      if(S){q.open=true;P.say(q);var l=S.length?S.shift():null;if(l&&/^y/.test(l))one(x);next(i+1);return} /* yes() reads its standard input */
      P.ask(q[0],function(l){if(l===P.INT)return;if(l&&/^y/.test(l))one(x);next(i+1)});
    })(0);
  }});

/* dd, where the machine can be wrecked (Debian and 4.3BSD have their own): V7's dd.c, which 4.3BSD's and System V's keep. Its counts go to the
   standard error; a record is ibs bytes (512 unless bs= or ibs= says), a short last one the +1. What it reads from a file is the file;
   from /dev/zero (where there is one) as many records as count= says, and from a disk as many as the disk holds */
P.command({names:['dd'],path:'/bin',enabled:function(p){return !!p.destroy&&!p.bash&&!p.bsd43},
  man:{what:'convert and copy a file',syn:'dd [option=value] ...',desc:[
    'copies the input file (if=, else the standard input) to the output file (of=, else the standard output) in records of ibs= bytes (bs= for both, 512 unless said), count= of them at most, and says how many full and partial records went in and out.']},
  run:function(a,raw,w){
    var o={ibs:512,obs:512},num=function(v){var m=/^(\d+)([kbw]?)$/.exec(v);return m?+m[1]*({k:1024,b:512,w:2}[m[2]]||1):NaN};
    for(var i=1;i<w.length;i++){
      var m=/^(if|of|ibs|obs|bs|cbs|skip|seek|count|files|conv)=(.*)$/.exec(w[i]);
      if(!m||(/bs$|^(skip|seek|count|files)$/.test(m[1])&&isNaN(num(m[2])))){P.typeLine('bad arg: '+w[i],'err');return}
      if(m[1]==='bs'){o.ibs=o.obs=num(m[2])}
      else o[m[1]]=/^(if|of|conv)$/.test(m[1])?m[2]:num(m[2]);
    }
    if(!o.ibs||!o.obs){P.typeLine('counts: cannot be zero','err');return}
    var L,bytes,src=o.if!==undefined?P.find(o.if):null;
    if(o.if!==undefined){
      if(!src||src.type==='d'||src.prot||!P.may(src,'r')){P.typeLine('cannot open: '+o.if,'err');return}
      if(src.dev){
        var zero=/(^|\/)zero$/.test(P.pathOf(src)),big=src.disk?(src.blocks||0)*512:0;
        bytes=zero?(o.count!==undefined?o.count*o.ibs:Infinity):big?(o.count!==undefined?Math.min(o.count*o.ibs,big):big):0;
        if(bytes===Infinity){bytes=o.of!==undefined&&(P.find(o.of,true)||{}).disk?(P.find(o.of,true).blocks||0)*512:0}
        L=bytes?['\u0000']:[];
      }
      else{L=P.text(src);bytes=P.fsize(src)}
    }
    else{L=P.stdin()||[];bytes=P.joined(L).length}
    if(o.skip)bytes=Math.max(0,bytes-o.skip*o.ibs);
    if(o.count!==undefined)bytes=Math.min(bytes,o.count*o.ibs);
    if(!bytes)L=[];
    if(o.of!==undefined){
      if(!P.writeFile(o.of,L.length?L:bytes?['\u0000']:[],false)){P.typeLine('cannot create: '+o.of,'err');return}
      var t=P.find(o.of,true);
      if(t&&!t.dev&&bytes&&(!src||src.bin||src.dev)){delete t.body;t.bin=true;t.size=bytes} /* a program, or zeros: bytes, not lines */
    }
    else if(L.length&&!(src&&(src.bin||src.dev)))P.say(L);
    var full=function(n){return Math.floor(bytes/n)},part=function(n){return bytes%n?1:0};
    P.typeLine(full(o.ibs)+'+'+part(o.ibs)+' records in','err');
    P.typeLine(full(o.obs)+'+'+part(o.obs)+' records out','err');
  }});

})(window.Phosphor);
