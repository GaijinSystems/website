/* PHOSPHOR-9 terminal: people and time (about, mail, who, whoami, date, source).
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE. */
(function(P){
'use strict';

P.command({names:['about'],terminal:true,help:'the owner of this machine',
  enabled:function(p){return p.about.length>0}, /* no == about == section: no about command */
  man:{what:'who owns this machine',syn:'about',desc:[
    'prints what the owner of this machine wrote about it.']},
  run:function(){P.say(P.profile.about)}});

/* the letter is the whole == mail == section; the engine only adds the From line */
P.command({names:['mail'],core:true,terminal:true,help:'read your mail',
  man:{what:'read your mail',syn:'mail',desc:[
    'prints your mail. there is usually one letter.'],bugs:[
    'there is no modem, so you cannot answer it from here.']},
  run:function(){
    var M=P.profile.mail;
    if(!M.length){P.typeLine('No mail.');return}
    var sent=new Date(P.st.login.getTime()-36e5*3);
    P.typeLine('From '+P.st.owner+' '+P.ctime(sent)+' '+sent.getFullYear());
    P.typeLine('');
    P.say(M);
  }});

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

/* the GNU AGPL asks that people using a changed copy can get its source: set "source:" in
   site/config.js to wherever your copy's source lives. Unset, it points at the original. */
P.command({names:['source'],core:true,terminal:true,help:'where to get this terminal',
  man:{what:'where to get this terminal',syn:'source',desc:[
    'prints where to get the source code for this terminal. it is free software: you may study, change and share it under the gnu affero general public license, version 3 or later.']},
  run:function(){
    var url=P.profile.source||P.upstream;
    P.say([
      'this terminal is free software (gnu agpl v3 or later).',
      'the source is at:',
      [url,'',{href:url}]
    ].concat(P.profile.live?[]:[['you will need a modem from the future.','dim']])); /* not on a machine of today (Debian), which has the network it needs */
  }});

})(window.Phosphor);
