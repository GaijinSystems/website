/* PHOSPHOR-9 terminal: machine "v7-1979", its system folders (/bin, /dev, /etc, /usr ...).
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE.
   Runs once at start, before the site's home files are added. */
Phosphor.setup(function(P){
  'use strict';
  var ST=P.st,OWNER=ST.owner,sys=P.sys;

  sys('/bin','d',{owner:'bin'});
  sys('/etc','d');
  P.programs(function(dir,h){return {owner:dir==='/bin'?'bin':'root',bin:true,size:2048+h}});
  /* /bin as V7's tape has it: every program, with its size and owner (the set-user-id ones root's), the ones that run here and the rest.
     set is the shell's own and has no file */
  P.unlink('/bin/set');
  ('1:185 ac:7604 adb:34652 ar:9844 arcv:3610 as:5604 at:8226 awk:46126 bas:6842 basename:1800 bc:13036 cal:3682 calendar:329 cat:3748 cb:5422 cc:6464 '+
   'checkeq:4374 chgrp:5096 chmod:3364 chown:5100 clri:3352 cmp:4324 col:4650 comm:4298 compress:15550 cp:3268 crypt:4948 cu:7140 date:5710 dc:22982 '+
   'dcheck:4256 dd:6992 deroff:8758 df:3376 diff:9220 diff3:270 du:4068 dump:8646 dumpdir:8152 echo:1800 ed:11074 egrep:9104 enroll:15418 eqn:28168 '+
   'expr:8692 f77:11340 factor:850 false:7 fgrep:5328 file:6342 find:10972 graph:13208 grep:6098 icheck:6908 iostat:8940 join:5870 kill:3478 ld:10750 '+
   'learn:18524 lex:28800 lint:575 ln:3938 login:9182 look:5042 lookbib:279 lorder:400 ls:8072 m4:13442 mail:13104 make:20300 man:728 mesg:3200 '+
   'mkdir:3710 mv:6462 ncheck:4820 neqn:25722 newgrp:7900 nice:4476 nm:6004 nohup:139 nroff:38158 od:5820 osh:5458 passwd:8454 pcc:1261 plot:269 '+
   'pr:7946 prep:7002 primes:848 prof:8966 ps:7732 pstat:7676 ptx:8042 pwd:3188 quot:9702 random:4146 ranlib:6028 ratfor:13342 refer:29372 restor:12232 '+
   'rev:3462 rm:4798 rmdir:3778 roff:8662 sa:9260 sed:12876 sh:17310 size:3726 sleep:3060 sort:9420 sp:2398 spell:546 spline:7048 split:3876 strip:3884 '+
   'struct:310 stty:4430 su:6638 sum:3820 sync:146 t300:7868 t300s:8060 t450:7924 tabs:2770 tail:1896 tar:17724 tbl:30446 tc:8398 tee:1346 tek:8346 '+
   'test:2876 time:5340 tk:5550 touch:3050 tp:9710 tr:2648 troff:41666 true:0 tsort:7772 tty:3010 uncompress:15550 uniq:4252 units:7102 uucp:20974 '+
   'uulog:12322 uux:20064 vplot:8646 vpr:8012 vtcat:6632 wc:3878 who:6348 write:5470 yacc:24268 yes:2522 zcat:15550').split(' ').forEach(function(e){
    var f=e.split(':'),n=f[0],su=/^(login|mail|mkdir|mv|newgrp|passwd|rmdir|su|uucp)$/.test(n);
    sys('/bin/'+n,'f',{owner:n==='uucp'?'uucp':su?'root':'bin',bin:true,size:+f[1],mode:su?'-rwsr-xr-x':null});
  });
  sys('/dev','d');
  sys('/dev/console','c',{mode:'crw--w--w-',dev:[0,0]});
  sys('/dev/tty0','c',{mode:'crw--w--w-',dev:[1,0]});
  sys('/dev/null','c',{mode:'crw-rw-rw-',dev:[8,2]});
  /* the disk, as df and /etc/rc name it: rp0 the root file system, rp3 /usr; r the raw ones. Only root may write them. disk: what a write
     onto it wrecks (wreck.js), blocks: its size */
  sys('/dev/rp0','b',{mode:'brw-------',dev:[6,0],disk:'root',blocks:21866});
  sys('/dev/rrp0','c',{mode:'crw-------',dev:[14,0],disk:'root',blocks:21866});
  sys('/dev/rp3','b',{mode:'brw-------',dev:[6,3]});
  sys('/dev/rrp3','c',{mode:'crw-------',dev:[14,3]});
  sys('/dev/mem','c',{mode:'cr--r-----',dev:[8,0],prot:true});
  sys('/dev/kmem','c',{mode:'cr--r-----',dev:[8,1],prot:true});
  sys('/etc/motd','f',{body:P.profile.welcome});
  /* the guest's mailbox, with the owner's letter in it as V7's mail(1) left it (people.js) */
  sys('/usr/spool/mail','d',{mode:'drwxrwxr-x'});
  P.mailbox({path:'/usr/spool/mail/'+ST.user,style:'v7',mode:'-rw-r--r--'});
  sys('/etc/passwd','f',{body:function(){
    var L=['root:VwL97VCAx1Qhs:0:1:the super-user:/:','daemon:x:1:1::/:','bin:x:3:3::/bin:'];
    if(OWNER!==ST.user)L.push(OWNER+':Zz8qT3mXcE0aU:8:2::/usr/'+OWNER+':');
    L.push(ST.user+'::9:2::/usr/'+ST.user+':');
    return L;
  }});
  /* the rest of V7's /etc: its programs, rc (what init runs going multi-user), ttys (the lines getty minds: the console, and tty0 at
     9600 baud, getty's table 2), group, and the files the system keeps (utmp, who is on; mtab, what is mounted). ptmp is passwd's lock */
  ('accton:1102 cron:6064 fsck:18296 getty:1458 init:2482 mkfs:8484 mknod:3642 mount:3976 umount:3794 update:634').split(' ').forEach(function(e){
    var f=e.split(':');sys('/etc/'+f[0],'f',{owner:'bin',bin:true,size:+f[1]});
  });
  sys('/etc/wall','f',{owner:'root',bin:true,size:4520});
  sys('/etc/rc','f',{owner:'bin',body:['PATH=/bin:/usr/bin','echo "Restricted rights: Use, duplication, or disclosure','is subject to restrictions stated in your contract with',
    'Western Electric Company, Inc." >/dev/console','rm /etc/mtab','cat /dev/null >/etc/utmp','/etc/mount /dev/rp3 /usr','rm -f /usr/spool/lpd/lock',
    ': /etc/accton /usr/adm/acct','rm -f /usr/tmp/*','rm -f /tmp/*','/etc/update','date >/dev/console','/etc/cron']});
  sys('/etc/ttys','f',{owner:'bin',body:['14console','12tty0']});
  sys('/etc/group','f',{body:['other::1:','sys::2:bin,sys','bin::3:sys,bin','uucp::4:']});
  sys('/etc/ddate','f',{owner:'bin',body:[]});
  sys('/etc/utmp','f',{owner:'bin',size:40,bin:true,mode:'-rw-r--r--'});
  sys('/etc/mtab','f',{size:32,bin:true,mode:'-rw-r--r--'});
  sys('/etc/ptmp','f',{body:[],mode:'-rw-------'});
  if(P.profile.rootPassword)sys('/etc/rc.old','f',{body:[': old rc, kept in case the new one fails','/etc/update',': reminder: root is '+P.profile.rootPassword+' until the auditors have gone','/etc/cron']}); /* the root password, wherever it is set */
  sys('/usr/src/v6/ken/slp.c','f',{body:[
    '/* the old system, kept for reference. from swtch() in the sixth edition. */',
    '	/*',
    '	 * If the new process paused because it was',
    '	 * swapped out, set the stack level to the last call',
    '	 * to savu(u_ssav).  This means that the return',
    '	 * which is executed immediately after the call to aretu',
    '	 * actually returns from the last routine which did',
    '	 * the savu.',
    '	 *',
    '	 * You are not expected to understand this.',
    '	 */']});
  P.env.PATH=':/bin:/usr/bin:/usr/games';
  var GAMES={arithmetic:5802,backgammon:14148,banner:2840,bcd:2582,bj:1562,checkers:26614,chess:19036,ching:145,cubic:2450,fortune:4536,hangman:7500,maze:9350,moo:624,ppt:2900,quiz:6306,reversi:9320,ttt:2192,words:69,words1:1202,wump:5184};
  sys('/usr/games','d',{owner:'bin'});
  Object.keys(GAMES).forEach(function(g){sys('/usr/games/'+g,'f',{owner:'bin',bin:true,size:GAMES[g]})});
  /* the games' own files, readable by all as on the tape. A text file's words come with the program that has them, which loads the
     first time a command names the file (later): fortune's fortunes, quiz's quiz.k, ching's hexagrams and macros */
  ['ching.d','quiz.k','lib'].forEach(function(d){sys('/usr/games/'+d,'d',{owner:'bin'})});
  sys('/usr/games/ttt.k','f',{owner:'bin',size:278,bin:true,mode:'-rw-r--r--'});
  function data(p,size,later,get){sys(p,'f',{owner:'bin',size:size,later:later,body:function(){var L=get();return L?L.slice():[]}})}
  data('/usr/games/lib/fortunes',6841,['games/cstdio.js','games/fortune.js'],function(){return P.fortunes});
  data('/usr/games/ching.d/hexagrams',58975,['../shared/ching.js'],function(){return P.ching&&P.ching.hexagrams});
  data('/usr/games/ching.d/macros',1357,['../shared/ching.js'],function(){return P.ching&&P.ching.macros});
  sys('/usr/games/ching.d/cno','f',{owner:'bin',bin:true,size:4204});
  sys('/usr/games/ching.d/phx','f',{owner:'bin',bin:true,size:5608});
  ('africa:917 america:548 areas:3898 arith:789 asia:733 babies:401 bard:6853 chinese:138 collectives:1403 ed:3630 elements:2130 europe:752 greek:249 '+
   'inca:301 index:1461 latin:2956 locomotive:163 midearth:274 morse:160 murders:930 poetry:5967 posneg:814 pres:2351 province:314 seq-easy:722 '+
   'seq-hard:872 sexes:405 sov:1652 spell:74 state:2098 trek:1060 ucc:6701').split(' ').forEach(function(e){
    var f=e.split(':'),k=f[0];
    data('/usr/games/quiz.k/'+k,+f[1],k==='index'?['../shared/quizk.js','../shared/quiz.js']:['../shared/quizk.js'],function(){
      var t=k==='index'?P.quizIndex:P.quizk&&P.quizk[k];return t&&(typeof t==='string'?t.replace(/\n$/,'').split('\n'):t)});
  });
  /* /lib and /usr/include as V7's disk has them: cc's passes, its start-up files and the libraries (the bytes of those cc uses are in
     v7bin.js, which the PDP-11 of pdp11.js runs), and the header files, whose text comes with include.js */
  sys('/lib','d',{owner:'bin'});
  ('c2:7:11632 cpp:7:14298 as2:7:5112 mcrt0.o:6:556 libln.a:6:2508 libm.a:6:20082 libt300.a:6:7602 libt300s.a:6:8090 libt4014.a:6:8464 '+
   'libt450.a:6:7642 f77pass1:7:82454 fcrt0.o:6:236 libc.a:6:72388 c1:7:35282 crt0.o:6:200 c0:7:23924 libplot.a:6:5052 fmcrt0.o:6:592').split(' ').forEach(function(e){
    var f=e.split(':');sys('/lib/'+f[0],'f',{owner:'bin',bin:true,size:+f[2],mode:f[1]==='7'?'-rwxr-xr-x':'-rw-r--r--'});
  });
  function header(p,owner,size){sys(p,'f',{owner:owner,size:size,later:['include.js'],body:function(){var t=P.v7include&&P.v7include[p];return t?t.replace(/\n$/,'').split('\n'):[]}})}
  sys('/usr/include','d',{owner:'sys'});
  ('core.h:139 ctype.h:721 execargs.h:32 dk.h:583 dumprestor.h:516 errno.h:635 grp.h:103 math.h:375 olddump.h:1389 pack.h:2203 pwd.h:184 '+
   'setjmp.h:24 sgtty.h:2351 signal.h:796 stdio.h:870 symbol.h:112 time.h:158 utmp.h:114 varargs.h:189 mp.h:455 sys.s:667 whoami.h:29 a.out.h:1116 '+
   'assert.h:313 ident.h:34 saio.h:863 tp_defs.h:138 ar.h:132').split(' ').forEach(function(e){var f=e.split(':');header('/usr/include/'+f[0],'bin',+f[1])});
  sys('/usr/include/sys','d',{owner:'sys'});
  ('conf.h:781 dir.h:95 fblk.h:63 filsys.h:977 ino.h:624 inode.h:2226 map.h:178 mount.h:268 mx.h:2074 param.h:4411 pk.h:2203 prim.h:139 '+
   'proc.h:2436 reg.h:289 stat.h:891 systm.h:2138 text.h:742 timeb.h:140 tty.h:4497 types.h:518 user.h:4101 acct.h:822 buf.h:2671 file.h:596 '+
   'mpx.h:794 seg.h:636 callo.h:395 pk.p:1865 times.h:226').split(' ').forEach(function(e){var f=e.split(':');header('/usr/include/sys/'+f[0],'sys',+f[1])});
  sys('/tmp','d',{mode:'drwxrwxrwx'});
  sys('/unix','f',{bin:true,size:51862});
  sys('/boot','f',{owner:'bin',bin:true,size:8986,mode:'-r-xr-xr-x'}); /* the standalone boot program, which block 0's bootstrap loads */
  sys('/usr','d');
  if(OWNER!==ST.user)sys('/usr/'+OWNER,'d',{owner:OWNER,date:P.fileDate,prot:true}); /* the owner's own folder: locked */
});
