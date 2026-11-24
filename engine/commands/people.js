/* PHOSPHOR-9 terminal: people and time (who, whoami, date, mail).
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE. */
(function(P){
'use strict';

P.command({names:['who'],path:'/bin',
  man:{what:'who is on the system',syn:'who [ am i ]',desc:[
    'lists everyone logged in: name, terminal, and the time they arrived. who am i lists only you.']},
  run:function(a){
    if(P.profile.v7||P.profile.bsd43){ /* V7's who.c putline(): "%-8.8s %-8.8s" and the time straight after; who am i (any two words): only this terminal's.
                                           4.3BSD's is the same, on tty02, and puts the host's name and a ! before who am i's line */
      var row=function(n,l,d){return n.slice(0,8).padEnd(8)+' '+l.padEnd(8)+P.short(d)},tt=P.profile.v7?'tty0':'tty02';
      if(a.length===2){P.typeLine((P.profile.v7?'':P.st.hostname+'!')+row(P.st.user,tt,P.st.login));return}
      P.say([row(P.st.owner,'console',P.fileDate),row(P.st.user,tt,P.st.login)]);
      return;
    }
    var me=P.st.user.padEnd(9)+(P.profile.irix?'ttyd2    ':P.profile.csh?'tty02    ':'tty0     ')+P.short(P.st.login); /* IRIX: serial port 2 is ttyd2 */
    if(a[0]==='am'&&a[1]==='i'){P.typeLine((P.profile.perror?P.st.hostname+'!':'')+me);return}
    P.say([P.st.owner.slice(0,8).padEnd(9)+'console  '+P.short(P.consoleOn||P.fileDate),me]); /* consoleOn: when the owner logged in on the console, on a machine that has just booted */
  }});

P.command({names:['whoami'],
  man:{what:'print your login name',syn:'whoami',desc:[
    'prints the name you logged in as.']},
  run:function(){P.typeLine(P.st.user)}});

P.command({names:['date'],path:'/bin',
  man:{what:'print the date',syn:'date',desc:[
    'prints the date and time.'],bugs:[
    'the year is always {year}.']},
  run:function(a){
    var d=P.now(),z=P.tz();
    if(P.profile.v7&&a.length){ /* V7's date.c: date [ -u ] [ [yy[mm[dd]]]hhmm[.ss] ]: only the super-user may set the clock (stime); anyone else is
                                    told so, and the time asked for is printed all the same */
      var A=a.slice();
      if(/^-u/.test(A[0])){A.shift();z='GMT';d=new Date(d.getTime()+d.getTimezoneOffset()*6e4)}
      if(A.length){
        var t=A[0].split('').reverse().join(''),sp=0;
        function gp(df){if(sp>=t.length)return df;var c=t.charCodeAt(sp++)-48,e=sp<t.length?t.charCodeAt(sp++)-48:0;return c<0||c>9||e<0||e>9?-1:c+10*e}
        var secs=gp(-1),mins,hour,day,mon,yr;
        if(t.charAt(sp)!=='.'){mins=secs;secs=0}else{sp++;mins=gp(-1)}
        hour=gp(-1);day=gp(d.getDate());mon=gp(d.getMonth()+1);yr=gp(d.getFullYear()-1900);
        if(sp<t.length||mon<1||mon>12||day<1||day>31||mins<0||mins>59||secs<0||secs>59||(hour===24?(hour=0,day++,false):hour<0||hour>23)){P.typeLine('date: bad conversion');P.status(1);return}
        var nd=new Date(1900+yr,mon-1,day,hour,mins,secs);
        if(!P.isRoot()){P.typeLine('date: no permission');d=nd;P.status(1)} /* the clock stays as it is; root's is the machine's, and stays too */
      }
    }
    if(P.profile.bsd43){ /* 4.3BSD's date.c: date [-n] [-u] [yymmddhhmm[.ss]]; only the super-user may set the clock, anyone else is told so,
                            and the date is shown either way. root's setting is taken and the machine's clock goes on as it was */
      var A=a.slice(),u=false;
      while(A.length&&A[0].charAt(0)==='-'){
        if(/[^nu]/.test(A[0].slice(1))){P.typeLine('usage: date [-n] [-u] [yymmddhhmm[.ss]]','err');P.status(1);return}
        if(/u/.test(A[0]))u=true;
        A.shift();
      }
      if(A.length>1){P.typeLine('usage: date [-n] [-u] [yymmddhhmm[.ss]]','err');P.status(1);return}
      if(u){z='GMT';d=new Date(d.getTime()+d.getTimezoneOffset()*6e4)}
      if(A.length&&!P.isRoot()){P.typeLine('You are not superuser: date not set','err');P.status(1)}
    }
    P.typeLine(P.dateLine(d,z));
  }});

/* ---------- mail ----------
   The letter (the == mail == section) is delivered into the guest's mailbox when the machine starts, as that machine's own mailer
   wrote it there: a machine that kept mail in a file calls P.mailbox({path, style, mode, group}) from its setup. Styles:
     v7     V7's mail(1) (mail.c sendmail()): "From user ctime", the letter, a blank line
     svr3   System V's mail(1) (IRIX's /bin/mail, SVR3 mail.c): "From user Wed Nov  4 09:00 PST 1993", the letter, a blank line
     bsd    4.3BSD's sendmail 5.51, from Mail: the From line, Received, Date, From, Message-Id, To and Subject
     exim   Debian's exim4 (4.98), from bsd-mailx: as exim's appendfile writes it
   The mail command is then the machine's own reader of that file:
     V7's mail(1): each letter, newest first, then its ? prompt (mail.c printmail());
     System V's mail(1) on IRIX: the same, with h, u, a, dq and letter numbers (SVR3 mail.c);
     Berkeley Mail: 4.3BSD's /usr/ucb/Mail 5.2 and Debian's bsd-mailx 8.1.2: the headers, then the & prompt.
   On a machine with no mailbox the letter is only on SET-UP's MAIL page, unless the machine shows it itself. */
var MB=null; /* the guest's mailbox: {path, style} */
var DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],MONS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function p2(n){return String(n).padStart(2,'0')}
function sentAt(){return new Date((P.st.login||P.now()).getTime()-36e5*3)} /* three hours before this login, as SET-UP's page has it */
function zoneNum(d){var o=-d.getTimezoneOffset();return (o<0?'-':'+')+p2(Math.floor(Math.abs(o)/60))+p2(Math.abs(o)%60)}
function hms(d){return p2(d.getHours())+':'+p2(d.getMinutes())+':'+p2(d.getSeconds())}
function arpa(d){return DAYS[d.getDay()]+', '+d.getDate()+' '+MONS[d.getMonth()]+' '+p2(d.getFullYear()%100)+' '+hms(d)+' '+P.tz()} /* sendmail 5's $b: arpadate() */
function rfc(d){return DAYS[d.getDay()]+', '+p2(d.getDate())+' '+MONS[d.getMonth()]+' '+d.getFullYear()+' '+hms(d)+' '+zoneNum(d)} /* exim's tod_full */
function gecos(u){var r=P.passwd&&P.passwd(u);return r&&r[4]?r[4].split(',')[0]:''}
var SMSEQ=0; /* sendmail's queue ids, one for each letter */
function letterFor(style,t,to,from,body,subj){ /* the letter as the machine's mailer appended it to the mailbox */
  var Y=t.getFullYear(),host=P.st.hostname||'localhost',T=Math.floor(t.getTime()/1000);
  if(style==='svr3'){ /* IRIX 4.0.5: /bin/mail execs /usr/lib/sendmail (920330.SGI), whose local mailer ("mail -s -d user") writes the letter: From
                         with two spaces and ctime, Received with sendmail.cf's "for $u id $i; $b", Date, From, Message-Id (the time in GMT, the queue id,
                         the host), Apparently-To for a letter with no To:, then the letter (as machines/irix-1993/fs.js writes the owner's) */
    var o=-t.getTimezoneOffset(),zn=(o<0?'-':'+')+p2(Math.floor(Math.abs(o)/60))+p2(Math.abs(o)%60),b=DAYS[t.getDay()]+', '+t.getDate()+' '+MONS[t.getMonth()]+' '+p2(Y%100)+' '+hms(t)+' '+zn;
    var G=new Date(t.getTime()+t.getTimezoneOffset()*6e4),qid='AA'+String(200+(T+(++SMSEQ))%99800).padStart(5,'0'),h=P.st.domain?host+'.'+P.st.domain:host;
    return ['From '+from+'  '+P.ctime(t)+' '+Y,'Received: by '+h+' (920330.SGI/920502.SGI)','\tfor '+to+' id '+qid+'; '+b,'Date: '+b,'From: '+from,
      'Message-Id: <'+p2(Y%100)+p2(G.getMonth()+1)+p2(G.getDate())+p2(G.getHours())+p2(G.getMinutes())+'.'+qid+'@'+h+'>'].concat(subj?['To: '+to,'Subject: '+subj]:['Apparently-To: '+to],[''],body,['']);
  }
  if(style==='bsd'){
    var id='AA'+String(T%100000).padStart(5,'0'),g=gecos(from),U=new Date(t.getTime()+t.getTimezoneOffset()*6e4);
    return ['From '+from+' '+P.ctime(t)+' '+Y,'Received: by '+host+' (5.51/5.17)','\tid '+id+'; '+arpa(t),'Date: '+arpa(t),'From: '+from+(g?' ('+g+')':''),
      'Message-Id: <'+p2(Y%100)+p2(U.getMonth()+1)+p2(U.getDate())+p2(U.getHours())+p2(U.getMinutes())+'.'+id+'@'+host+'>','To: '+to].concat(subj?['Subject: '+subj]:[],[''],body,['']);
  }
  if(style==='exim'){
    var B62='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',b62=function(n,w){var o='';while(o.length<w){o=B62.charAt(n%62)+o;n=Math.floor(n/62)}return o},
      xid=b62(T,6)+'-'+b62(T*7919%62e9,11)+'-'+b62(T%14776336,4);
    return ['From '+from+'@'+host+' '+DAYS[t.getDay()]+' '+MONS[t.getMonth()]+' '+p2(t.getDate())+' '+hms(t)+' '+Y,'Return-path: <'+from+'@'+host+'>','Envelope-to: '+to+'@'+host,
      'Delivery-date: '+rfc(t),'Received: from '+from+' by '+host+' with local (Exim 4.98.2)','\t(envelope-from <'+from+'@'+host+'>)','\tid '+xid,'\tfor '+to+'@'+host+';','\t'+rfc(t),
      'To: '+to+'@'+host].concat(subj?['Subject: '+subj]:[],['MIME-Version: 1.0','Content-Type: text/plain; charset="UTF-8"','Content-Transfer-Encoding: 8bit','Message-Id: <E'+xid+'@'+host+'>',
      'From: '+from+'@'+host,'Date: '+rfc(t),''],body,['']);
  }
  return ['From '+from+' '+P.ctime(t)+' '+Y].concat(body,['']); /* V7 */
}
function escFrom(L){return L.map(function(l){var x=P.lineOf(l);return /^From /.test(x[0])?['>'+x[0],x[1]||'',x[2]]:l})} /* a line of the letter that would start a new one */
P.mailbox=function(o){ /* deliver the letter: from a machine's setup, once the file tree is there */
  MB={path:o.path,style:o.style||'v7'};
  var at=o.made||sentAt(); /* o.empty: the file is there with no letter in it too (o.made: since when) */
  var own={owner:P.st.user,group:o.group,gid:o.gid,mode:o.mode||'-rw-r--r--'}; /* group: its group's name (Debian), gid: its number (IRIX) */
  if(!P.profile.mail.length){if(o.empty)P.sys(o.path,'f',Object.assign({date:at,body:[]},own));return}
  P.sys(o.path,'f',Object.assign({date:sentAt(),
    body:letterFor(MB.style==='svr3'?'v7':MB.style,sentAt(),P.st.user,P.st.owner,escFrom(P.profile.mail),'Welcome')},own)); /* IRIX: its fs.js puts sendmail's headers on the owner's letter itself */
};
P.mailWaiting=function(){ /* is there mail for the login notice: the mailbox not empty, where there is one */
  if(!MB)return P.profile.mail.length>0;
  var n=P.find(MB.path,true);return !!n&&n.type==='f'&&P.text(n).length>0;
};
/* the letters in a mailbox: each {T: its lines as text, B: as the glass shows them (links kept), from, date, head: {name: value}} */
function letters(n,strict){
  var T=P.text(n),B=P.body(n)||[],L=[],cur=null;
  if(B.length!==T.length)B=T;
  T.forEach(function(t,i){
    if(/^From /.test(t)&&(!strict||/^From \S+\s+\S/.test(t))){cur={T:[],B:[]};L.push(cur)}
    if(cur){cur.T.push(t);cur.B.push(B[i])}
  });
  L.forEach(function(m){
    var h={},k=null,i;
    for(i=1;i<m.T.length&&m.T[i]!=='';i++){
      var x=m.T[i].match(/^([^\s:]+):\s*(.*)$/);
      if(x){k=x[1].toLowerCase();if(!P.has(h,k))h[k]=x[2]}else if(/^\s/.test(m.T[i])&&k){}else break;
    }
    m.head=h;m.hlen=i;
    var f=m.T[0].match(/^From (\S+)\s+(.*)$/);m.from=f?f[1]:'';m.date=f?f[2]:'';
    m.size=m.T.reduce(function(s,t){return s+t.length+1},0);
  });
  return L;
}
function rewrite(path,L){ /* the mailbox again, with only the letters in L */
  var B=[];L.forEach(function(m){B=B.concat(m.B)});
  var n=P.find(path,true);
  if(n&&n.type==='f'){n.body=B;n.size=0;n.date=P.now();delete n.raw}else P.writeFile(path,B,false);
}
function append(path,lines){return P.writeFile(path,lines,true)}
function user(u){return !!(P.passwd&&P.passwd(u))}
function spoolOf(u){return MB?MB.path.replace(/[^\/]*$/,u):'/usr/spool/mail/'+u}
function deliver(to,from,body,subj){ /* a letter sent here to a user of this machine, into their mailbox */
  var p=spoolOf(to),t=P.now(),L=letterFor(MB?MB.style:'v7',t,to,from,escFrom(body),subj),n=P.find(p,true);
  if(n&&n.type==='f'){var B=(P.body(n)||[]).slice();n.body=B.concat(L);n.size=0;n.date=t;delete n.raw}
  else P.sys(p,'f',{owner:to,mode:'-rw-r--r--',date:t,body:L});
}
function words(s){return s.trim().split(/\s+/).filter(Boolean)}

/* V7's mail and System V's (IRIX): the letters one by one, ? after each */
function binmail(a,raw,w,svr3){
  var path=spoolOf(P.st.user),forward=false,printOnly=false,i; /* whoever is logged in: root's after su */
  for(i=0;i<a.length&&a[i].charAt(0)==='-';i++){
    var f=a[i].charAt(1);
    if(f==='r')forward=true;
    else if(f==='p')printOnly=true;
    else if(f==='q'){}
    else if(f==='f'&&i+1<a.length){path=P.norm(a[++i])}
    else if(svr3&&/^[ehostw]$/.test(f)){}
    else{if(svr3){P.typeLine('mail: usage: mail [-ehopqrstw] [-F user(s)] [-f file] [persons]','err');P.status(2)}else P.typeLine('mail: unknown option '+f,'err');return}
  }
  if(i<a.length){send(a.slice(i),svr3);return}
  var n=P.find(path,true);
  if(!n||n.type!=='f'||!P.may(n,'r')){P.typeLine('No mail.');return}
  var L=letters(n,false),del={},changed=0,nlet=L.length,onlet=nlet;
  if(!nlet){if(svr3)P.typeLine('No mail.');return} /* V7 says nothing for an empty mailbox */
  i=0;var print=true,cur=0;
  function at(k){return forward?k:nlet-k-1}
  function done(){if(changed)rewrite(path,L.filter(function(m,k){return !del[k]}))}
  function help(){P.say(svr3?['#\t\tdisplay message number #','-\t\tprint previous','+\t\tnext (no delete)','! cmd\t\texecute cmd','a\t\tposition at and read newly arrived mail',
      'dq\t\tdelete current message and exit','d [#]\t\tdelete message # (default current message)','h a\t\tdisplay all headers','h d\t\tdisplay headers of letters scheduled for deletion',
      'h [#]\t\tdisplay headers around # (default current message)','m user  \tmail (and delete) current message to user','n\t\tnext (no delete)','p\t\tprint','q\t\tquit',
      'r [args]\treply to (and delete) current letter via mail [args]','s [file]\tsave (and delete) current message (default mbox)','u [#]\t\tundelete message # (default current message)',
      'w [file]\tsave (and delete) current message without header','x\t\texit without changing mail','y [file]\tsave (and delete) current message (default mbox)']:
    ['q\tquit','x\texit without changing mail','p\tprint','s[file]\tsave (default mbox)','w[file]\tsame without header','-\tprint previous','d\tdelete','+\tnext (no delete)','m user\tmail to user','! cmd\texecute cmd'])}
  function heads(cur,all){ /* SVR3 gethead(): the letters around the current one */
    P.typeLine(nlet+' letters found in '+path+', '+changed+' scheduled for deletion, '+(nlet-onlet)+' newly arrived');
    if(all===2&&!changed)return;
    var start=all?nlet-1:Math.min(cur+5,nlet-1),stop=all?-1:Math.max(cur-6,-1),R=[];
    for(var ln=start;ln!==stop;ln--){
      if(all===2&&!del[ln])continue;
      var m=L[ln],us=m.from.replace(/^.*!/,'');
      R.push((cur===ln?'>':' ')+' '+String(ln+1).padStart(3)+'  '+(del[ln]?'d':' ')+'  '+String(m.size).padEnd(5)+'  '+us.padEnd(10)+'  '+m.date);
    }
    P.say(R);
  }
  function save(j,r){ /* s, w, y: the letter appended to each file named (mbox), and it goes */
    var c=r.charAt(0),rest=r.slice(1);
    if(rest&&!/^[ \t]/.test(rest)){P.typeLine(svr3?'Invalid command':'illegal');return false}
    var F=words(rest);if(!F.length)F=[svr3?P.st.home+'/mbox':'mbox'];
    var ok=true;
    F.forEach(function(f){
      if(!ok&&svr3)return;
      var m=L[j],body=c==='w'?m.B.slice(1):m.B; /* w: without the From line (copylet's ZAP) */
      if(!append(f,body)){P.typeLine(svr3?'mail: Cannot append to '+f:'mail: cannot append to '+f,svr3?'err':'');ok=false}
    });
    if(ok){del[j]=true;changed++}
    return ok;
  }
  function loop(){
    if(i>=nlet){done();return}
    var j=at(i);cur=j;
    if(print)P.say(L[j].B);
    print=true;
    if(printOnly){i++;P.queue(loop);return}
    P.ask('? ',function(r){
      if(r===P.INT){P.typeLine('');print=false;P.queue(loop);return}
      if(r===null){done();return}
      var c=r.charAt(0),k;
      if(svr3&&(k=parseInt(r,10))){if(k>nlet){P.typeLine('No such message');print=false}else i=forward?k-1:nlet-k;P.queue(loop);return}
      switch(r===''?'\n':c){
        default:P.typeLine('usage','err'); /* falls through to the help, as mail.c does */
        case '?':print=false;help();break;
        case '+':case 'n':case '\n':i++;break;
        case 'p':break;
        case 'x':changed=0; /* falls through */
        case 'q':done();return;
        case '^':case '-':if(--i<0)i=0;break;
        case 'y':case 'w':case 's':
          if(svr3){print=false;if(save(j,r)){print=true;i++}}
          else if(!save(j,r))print=false;else i++;
          break;
        case 'm':
          var to=words(r.slice(1));
          if(!svr3&&!r.slice(1)){i++;break}
          if(!svr3&&!/^[ \t]/.test(r.slice(1))){P.typeLine('invalid command');print=false;break}
          if(svr3&&!to.length){P.typeLine('Invalid command');print=false;break}
          var sent=true;to.forEach(function(u){if(user(u))deliver(u,P.st.user,L[j].B.slice(1),null);else{P.typeLine((svr3?'mail: Can\'t send to ':'mail: can\'t send to ')+u,svr3?'err':'');sent=false}});
          if(sent){del[j]=true;changed++;i++}else print=false;
          break;
        case '!':
          print=false;var cmd=r.slice(1);
          P.exec(cmd);P.queue(function(){P.typeLine('!');P.queue(loop)});return;
        case 'd':
          if(svr3){
            print=false;var d=j;
            if(r.slice(0,2)!=='dq'&&r.slice(0,2)!=='dp'){var num=r.slice(1).trim();if(num){k=parseInt(num,10);if(!/^\d+$/.test(num)){P.typeLine('Illegal numeric');break}if(k>nlet){P.typeLine('No such message');break}d=k-1}else{print=true;i++}}
            else{print=true;i++}
            if(!del[d]){del[d]=true;changed++}
            if(r.charAt(1)==='p')print=true;
            if(r.charAt(1)==='q'){done();return}
            break;
          }
          if(!del[j]){del[j]=true;changed++}i++;
          if(r.charAt(1)==='q'){done();return}
          break;
        case 'h':
          if(!svr3){P.typeLine('usage','err');print=false;help();break}
          print=false;var hw=r.slice(1).trim();
          if(hw==='a')heads(j,1);else if(hw==='d')heads(j,2);
          else if(hw){k=parseInt(hw,10);if(!/^\d+$/.test(hw)){P.typeLine('Illegal numeric');break}if(k>nlet){P.typeLine('No such message');break}heads(k-1,0)}
          else heads(j,0);
          break;
        case 'u':
          if(!svr3){P.typeLine('usage','err');print=false;help();break}
          print=false;var uw=r.slice(1).trim(),u=j;
          if(uw){k=parseInt(uw,10);if(k>nlet){P.typeLine('No such message');break}u=k-1}
          if(del[u]){delete del[u];changed--}
          break;
        case 'a':
          if(!svr3){P.typeLine('usage','err');print=false;help();break}
          P.typeLine('No new mail');print=false;break;
        case 'r':
          if(!svr3){P.typeLine('usage','err');print=false;help();break}
          print=false;var rto=L[j].from;
          compose(svr3,[rto],function(){if(!del[j]){del[j]=true;changed++}P.queue(loop)});return;
      }
      P.queue(loop);
    },true);
  }
  loop();
}
function compose(svr3,to,then){ /* the letter typed in, to the end of input or a line with a dot, then sent */
  var body=[];
  (function more(){
    P.ask('',function(l){
      if(l===P.INT){P.typeLine('');if(then)then();return}
      if(l===null||l==='.'){
        to.forEach(function(u){if(user(u))deliver(u,P.st.user,body,null);else P.typeLine((svr3?'mail: Can\'t send to ':'mail: can\'t send to ')+u,svr3?'err':'')});
        if(then)then();return;
      }
      body.push(l);more();
    },true);
  })();
}
function send(to,svr3){compose(svr3,to,null)} /* mail user ...: a letter for each */

/* Berkeley Mail: 4.3BSD's Mail 5.2 (/usr/ucb/Mail, and mail there), IRIX 4.0.5's /usr/sbin/Mail (UCB Mail 5.2, SGI.911220) and
   Debian's bsd-mailx 8.1.2 */
var BM={
  bsd:{version:'5.2 6/21/85',ignore:['received','message-id','resent-message-id','status','mail-from','return-path','via'],help:'/usr/lib/Mail.help'}, /* 4.3BSD's /usr/lib/Mail.rc */
  irix:{version:'SGI.911220',ignore:['received','message-id','resent-message-id','status','mail-from','return-path','via','x-mailer'],help:'/usr/lib/Mail.help'}, /* IRIX's /usr/lib/Mail.rc */
  deb:{version:'8.1.2 01/15/2001',ignore:['received','message-id','resent-message-id','status','mail-from','return-path','via','delivered-to']} /* Debian's /etc/mail.rc */
};
var DEBHELP=["Mail Command\t\t\tDescription","-------------------------\t--------------------------------------------","t [message list]\t\ttype message(s).",
  "more [message list]\t\tread message(s), through the $PAGER","n\t\t\t\tgoto and type next message.","e [message list]\t\tedit message(s).","f [message list]\t\tgive head lines of messages.",
  "d [message list]\t\tdelete message(s).","s [message list] <file>\t\tappend message(s) to file.","u [message list]\t\tundelete message(s).","R [message list]\t\treply to message sender(s).",
  "r [message list]\t\treply to message sender(s) and all recipients.","p [message list]\t\tprint message list.","pre [message list]\t\tmake messages go back to /var/mail.",
  "m <recipient list>\t\tmail to specific recipient(s).","q\t\t\t\tquit, saving unresolved messages in mbox.","x\t\t\t\tquit, do not remove system mailbox.",
  "h\t\t\t\tprint out active message headers.","!\t\t\t\tshell escape.","| [msglist] command\t\tpipe message(s) to shell command.","pi [msglist] command\t\tpipe message(s) to shell command.",
  "cd [directory]\t\t\tchdir to directory or home if none given","fi <file>\t\t\tswitch to file (%=system inbox, %user=user's","\t\t\t\tsystem inbox).  + searches in your folder",
  "\t\t\t\tdirectory for the file.","set variable[=value]\t\tset Mail variable.","","A [message list] consists of integers, ranges of same, :status, /subject, or",
  "user names separated by spaces.  If omitted, Mail uses the current message.","The pipe command doesn't accept user names or subject message list, since",
  "that might conflict with the command string.","","A <recipient list> consists of recipient addresses or aliases separated by","spaces.  Aliases are defined in .mailrc in your home directory.",
  "","<file> is a full or relative pathname, +folder, % (system inbox), %user","(specified user's system inbox), # (previous file), & (mbox file), or an",
  "expression understood by ${SHELL:-/bin/sh} -c 'echo ...'."]; /* /usr/share/bsd-mailx/mail.help */
P.debMailHelp=DEBHELP; /* the file, for the machine's file system */
function bmail(a,raw,w,kind){
  var K=BM[kind],deb=kind==='deb',path=spoolOf(P.st.user),sys=true,i,subj,given=null;
  for(i=0;i<a.length&&a[i].charAt(0)==='-';i++){
    var f=a[i];
    if(f==='-f'){sys=false;given=i+1<a.length&&a[i+1].charAt(0)!=='-'?a[++i]:P.st.home+'/mbox';path=P.norm(given)}
    else if(f==='-s'&&i+1<a.length){subj=a[++i]}
    else if(/^-[NinvdEI]+$/.test(f)){}
    else{
      if(deb)P.say([["mail: invalid option -- '"+f.charAt(1)+"'",'err'],['usage: mail [-dEIinv] [-a header] [-b bcc-addr] [-c cc-addr] [-r from-addr] [-s subject] [--] to-addr ...','err'],
        ['       mail [-dEIiNnv] -f [name]','err'],['       mail [-dEIiNnv] [-u user]','err']]);
      else P.typeLine('Unknown flag: '+f,'err');
      P.status(1);return;
    }
  }
  if(i<a.length){bsend(a.slice(i),subj,deb);return}
  var n=P.find(path,true);
  var L=n&&n.type==='f'&&P.may(n,'r')?letters(n,true):[];
  if(!L.length){
    if(sys)P.typeLine('No mail for '+P.st.user,'err');
    else if(!n)P.typeLine(path+': No such file or directory','err');
    else P.typeLine(deb?'No mail for '+P.st.user:'"'+path+'": 0 messages','err');
    P.status(1);return;
  }
  L.forEach(function(m){var s=(m.head.status||'');m.read=/R/.test(s);m.isNew=!/O/.test(s)&&!m.read;m.del=false;m.saved=false;m.pre=false;m.touched=false});
  var dot=0,sawcom=false,shown=given||path; /* the folder as it was named */
  for(i=0;i<L.length;i++)if(L[i].isNew){dot=i;break}
  if(i===L.length)for(dot=0,i=0;i<L.length;i++)if(!L[i].read){dot=i;break}
  function info(){
    var nw=0,u=0,d=0,s=0;L.forEach(function(m){if(m.isNew)nw++;if(!m.read)u++;if(m.del)d++;if(m.saved)s++});
    return '"'+shown+'": '+(L.length===1?'1 message':L.length+' messages')+(nw?' '+nw+' new':'')+(u-nw>0?' '+u+' unread':'')+(d?' '+d+' deleted':'')+(s?' '+s+' saved':'');
  }
  function lines(m){return m.T.length}
  function subjOf(m){return P.has(m.head,'subject')?m.head.subject:P.has(m.head,'subj')?m.head.subj:null}
  function nameOf(m){var f=m.head.from||m.from;f=f.replace(/\s*\([^)]*\)\s*/g,' ').trim();var x=f.match(/<([^>]*)>/);return x?x[1]:f}
  function headLine(k){
    var m=L[k],cur=k===dot?'>':' ',dc=' ',s=subjOf(m),d=m.date.slice(0,16);
    if(m.saved)dc='*';if(m.pre)dc='P';if(m.isNew&&!m.read)dc='N';if(!m.isNew&&!m.read)dc='U';
    if(deb)return cur+dc+String(k+1).padStart(3)+' '+nameOf(m).slice(0,17).padEnd(17)+'  '+d.padEnd(16)+' '+String(lines(m)).padStart(4)+'/'+String(m.size).padEnd(5)+(s!==null?' '+s:'');
    var wc=(' '+lines(m)+'/'+m.size).padEnd(7);
    return cur+dc+String(k+1).padStart(3)+' '+nameOf(m).padEnd(8)+' '+d.padEnd(16)+' '+wc+(s!==null?' "'+s.slice(0,29)+'"':'');
  }
  function headers(){
    var R=[];L.forEach(function(m,k){if(!m.del)R.push(headLine(k))});
    if(R.length)P.say(R);else P.typeLine('No applicable messages');
  }
  function show(k){ /* type: the message, without the ignored header fields */
    var m=L[k],out=[deb?'Message '+(k+1)+':':'Message '+String(k+1).padStart(2)+':'],skip=false;
    m.B.forEach(function(b,i){
      if(i>0&&i<m.hlen){
        var t=m.T[i];
        if(/^\s/.test(t)){if(!skip)out.push(b);return}
        var hk=(t.match(/^([^\s:]+):/)||[])[1];skip=!!hk&&K.ignore.indexOf(hk.toLowerCase())>=0;
        if(!skip)out.push(b);return;
      }
      out.push(b);
    });
    P.say(out);m.read=true;m.isNew=false;m.touched=true;dot=k;
  }
  function list(arg){ /* a message list: numbers, ranges, *, $, ^, . (and none: the current one) */
    var W=words(arg),R=[];
    if(!W.length){if(L[dot]&&!L[dot].del)return [dot];P.typeLine('No applicable messages');return null}
    for(var q=0;q<W.length;q++){
      var x=W[q],r=x.match(/^(\d+)-(\d+)$/);
      if(x==='*'){L.forEach(function(m,k){if(!m.del)R.push(k)});continue}
      if(x==='.'){R.push(dot);continue}
      if(x==='$'){R.push(L.length-1);continue}
      if(x==='^'){R.push(0);continue}
      if(r){for(var k=+r[1];k<=+r[2];k++)R.push(k-1);continue}
      if(/^\d+$/.test(x)){var nn=+x;if(nn<1||nn>L.length){P.typeLine(nn+': Invalid message number');return null}R.push(nn-1);continue}
      P.typeLine('Unknown message list: "'+x+'"');return null; 
    }
    return R;
  }
  function quit(){
    var keep=[],mbox=[],held=0,saved=0;
    L.forEach(function(m){
      if(m.del)return;
      if(m.saved&&!m.pre)return;
      if(m.read&&!m.pre&&sys){mbox.push(m);return}
      keep.push(m);held++;
    });
    if(!sys){ /* a folder of one's own (edstop()): rewritten if anything changed, what was deleted gone; empty, 4.3BSD removes it */
      if(!L.some(function(m){return m.del||m.saved||m.touched}))return;
      var left=L.filter(function(m){return !m.del});
      if(!left.length&&!deb&&P.unlink){P.unlink(path);P.typeLine('"'+shown+'" removed');return}
      rewrite(path,left.map(function(m){return {B:withStatus(m,m.read?'R':'O')}}));
      P.typeLine('"'+shown+'" '+(deb&&!left.length?'truncated':'complete'));
      return;
    }
    if(mbox.length){
      var mb=P.st.home+'/mbox',B=[];
      mbox.forEach(function(m){B=B.concat(withStatus(m,'R'))});
      if(append(mb,B)){saved=mbox.length;P.typeLine('Saved '+(saved===1?'1 message':saved+' messages')+' in '+(deb?mb:'mbox'))}
      else{keep=keep.concat(mbox);held+=mbox.length}
    }
    if(!keep.length&&!deb){var gone=P.find(path,true);if(gone&&P.unlink)P.unlink(path);else rewrite(path,[])} /* 4.3BSD's quit(): an empty system mailbox is removed */
    else rewrite(path,keep.map(function(m){return {B:withStatus(m,m.read?'R':'O')}}));
    if(held)P.typeLine((held===1?'Held 1 message':'Held '+(deb?held:String(held).padStart(2))+' messages')+' in '+path);
  }
  function withStatus(m,st){ /* the letter with its Status: field, as Mail writes it back */
    var B=m.B.slice(),at=-1;
    for(var q=1;q<m.hlen;q++)if(/^status:/i.test(m.T[q])){at=q;break}
    if(at>=0)B[at]='Status: '+st;else B.splice(m.hlen,0,'Status: '+st);
    return B;
  }
  function next(){
    if(!sawcom){sawcom=true;if(L[dot]&&!L[dot].del){show(dot);return}}
    for(var k=dot+1;k<L.length;k++)if(!L[k].del){show(k);return}
    P.typeLine('At EOF');
  }
  P.say(['Mail version '+K.version+'.  Type ? for help.',info()]);
  headers();
  (function loop(){
    P.ask('& ',function(r){
      if(r===P.INT){P.typeLine('Interrupt');P.queue(loop);return}
      if(r===null){quit();return}
      r=r.replace(/^\s+/,'');
      if(r===''){next();P.queue(loop);return}
      var m=r.match(/^([a-zA-Z]+|[!=?|#-]|\d+)\s*(.*)$/),c=m?m[1]:r,arg=m?m[2]:'',k,R;
      if(/^\d+$/.test(c)){k=+c;sawcom=true;if(k<1||k>L.length){P.typeLine(k+': Invalid message number')}else if(L[k-1].del)P.typeLine('No applicable messages');else show(k-1);P.queue(loop);return}
      sawcom=true;
      var C={t:'type',type:'type',p:'type',print:'type',P:'type',T:'type',Type:'type',Print:'type',more:'type',page:'type',n:'next',next:'next','+':'next','-':'prev',
        d:'delete',delete:'delete',dp:'dp',dt:'dp',u:'undelete',undelete:'undelete',h:'headers',headers:'headers',f:'from',from:'from',q:'quit',quit:'quit',x:'exit',ex:'exit',exit:'exit',xit:'exit',
        s:'save',save:'save',w:'write',write:'write','=':'=','?':'help',help:'help','!':'shell',pre:'preserve',preserve:'preserve',ho:'preserve',hold:'preserve',r:'reply',R:'reply',reply:'reply',Reply:'reply',
        m:'mail',mail:'mail',top:'top',size:'size',si:'size',v:'version',version:'version'}[c];
      if(!C){P.typeLine('Unknown command: "'+c+'"');P.queue(loop);return}
      switch(C){
        case 'type':if((R=list(arg)))R.forEach(function(x){if(!L[x].del)show(x)});break;
        case 'next':next();break;
        case 'prev':for(k=dot-1;k>=0&&L[k].del;k--);if(k<0)P.typeLine(deb?'Referencing before 1':'Nonzero address required');else show(k);break;
        case 'delete':case 'dp':
          if((R=list(arg))){R.forEach(function(x){L[x].del=true;L[x].touched=true});
            for(k=R[R.length-1]+1;k<L.length&&L[k].del;k++);if(k<L.length)dot=k;
            if(C==='dp'){if(k<L.length)show(k);else P.typeLine('At EOF')}}
          break;
        case 'undelete':R=words(arg).length?list(arg.replace(/\S+/g,function(x){return x})):[dot];
          if(R)R.forEach(function(x){if(L[x]){L[x].del=false;dot=x}});break;
        case 'headers':headers();break;
        case 'from':if((R=list(arg)))P.say(R.map(headLine));break;
        case 'quit':quit();return;
        case 'exit':return;
        case 'save':case 'write':
          var W=words(arg),file=W.pop();
          if(!file){P.typeLine('No file specified.');break}
          if(/^\d+$/.test(file)&&!W.length){W=[file];file=P.st.home+'/mbox'}
          if((R=W.length?list(W.join(' ')):list(''))){
            var B=[],lc=0,cc=0,fp=file.replace(/^~(?=\/|$)/,P.st.home),ex=!!P.find(fp,true);
            R.forEach(function(x){var b=C==='write'?L[x].B.slice(L[x].hlen+1):withStatus(L[x],'R');B=B.concat(b);b.forEach(function(l){lc++;cc+=P.lineOf(l)[0].length+1})});
            var said='"'+file+'" '+(ex?'[Appended]':'[New file]');
            if(!append(fp,B)){P.typeLine(said);P.typeLine((deb?'mail: ':'')+file+': Permission denied','err');break}
            P.typeLine(deb?said:said+' '+lc+'/'+cc);
            R.forEach(function(x){L[x].saved=true;L[x].read=true;L[x].isNew=false});
          }
          break;
        case '=':P.typeLine(String(dot+1));break;
        case 'help':
          if(deb){P.exec((P.env.PAGER||'pager')+' /usr/share/bsd-mailx/mail.help </dev/null');P.queue(loop);return} /* bsd-mailx's help: $PAGER, or /usr/bin/pager, on its help file, its standard input not the terminal */
          var hf=P.find(K.help,true);if(hf)P.say(P.body(hf));else P.typeLine(K.help+': No such file or directory','err');break;
        case 'shell':P.exec(arg);P.queue(function(){P.typeLine('!');P.queue(loop)});return;
        case 'preserve':if((R=list(arg)))R.forEach(function(x){L[x].pre=true});break;
        case 'top':if((R=list(arg)))R.forEach(function(x){var mm=L[x];P.say([deb?'Message '+(x+1)+':':'Message '+String(x+1).padStart(2)+':'].concat(mm.B.slice(0,mm.hlen+6)));mm.read=true;mm.isNew=false});break;
        case 'size':if((R=list(arg)))P.say(R.map(function(x){return deb?(x+1)+': '+lines(L[x])+'/'+L[x].size:(x+1)+': '+L[x].size}));break;
        case 'version':P.typeLine('Version '+K.version);break;
        case 'reply':case 'mail':
          var to=C==='mail'?words(arg):(function(){var R2=list(arg);return R2?[nameOf(L[R2[0]]).replace(/@.*$/,'')]:null})();
          if(!to)break;
          if(!to.length){P.typeLine('No recipients specified');break}
          var sj=C==='reply'?'Re: '+(subjOf(L[dot])||''):null;
          bcompose(to,sj,deb,function(){P.queue(loop)},C==='reply');return;
      }
      P.queue(loop);
    },true);
  })();
}
function bcompose(to,subj,deb,then,echo){ /* Mail's collect(): the subject (asked for unless given), the text to the end of input (or a dot, where
                                              Debian's mail.rc sets dot), EOT, and Debian's Cc: (askcc); bsd-mailx 8.1.2 prints no EOT at ^D, going straight to Cc: */
  if(echo){P.typeLine('To: '+to.join(' '));P.typeLine('Subject: '+subj)}
  if(subj===null||subj===undefined)P.ask('Subject: ',function(s){if(s===P.INT||s===null){P.typeLine('');if(then)then();return}text(s)},true);
  else text(subj);
  function text(s){
    var B=[],warned=false;
    (function more(){
      P.ask('',function(l){
        if(l===P.INT){if(warned){P.typeLine('');if(then)then();return}warned=true;P.typeLine('(Interrupt -- one more to kill letter)');more();return}
        if(l===null||l==='.'){ /* both mail.rc files set dot */
          if(l===null&&!deb)P.typeLine('EOT');
          if(deb)P.ask('Cc: ',function(){fin()},true);else fin();
          return;
        }
        B.push(l);more();
      },true);
    })();
    function fin(){to.forEach(function(u){if(user(u))deliver(u,P.st.user,B,s||null)});if(then)then()}
  }
}
function bsend(to,subj,deb){bcompose(to,subj,deb,null,false)}
var MAILMAN={what:'send and receive mail',syn:'mail [ person ... ]',desc:[
  'with no person, reads your mail as this machine\'s mail program does. with persons, sends what you type next to each.']};
P.command({names:['mail'],core:true,path:'/bin',noHelpFlag:true,help:'read your mail',enabled:function(p){return !p.bash},man:MAILMAN,
  run:function(a,raw,w){
    if(P.profile.bsd43&&!P.isProg(P.ranFrom(w[0]||'mail'),'/bin/mail')){bmail(a,raw,w,'bsd');return} /* 4.3BSD: mail along the path is /usr/ucb/mail, Berkeley Mail;
      /bin/mail (by its path, ./mail in /bin, first in path, or a copy of it) the old one */
    binmail(a,raw,w,!!P.profile.irix);
  }});
P.command({names:['Mail'],core:true,path:'/usr/sbin',noHelpFlag:true,help:'read your mail',enabled:function(p){return !!p.irix},man:MAILMAN, /* IRIX: Berkeley Mail; mail is System V's */
  run:function(a,raw,w){bmail(a,raw,w,'irix')}});
P.command({names:['mail','Mail','mailx'],core:true,path:'/usr/bin',noHelpFlag:true,help:'read your mail',enabled:function(p){return !!p.bash},man:MAILMAN, /* Debian: all three are bsd-mailx */
  run:function(a,raw,w){bmail(a,raw,w,'deb')}});

})(window.Phosphor);
