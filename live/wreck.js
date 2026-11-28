/* PHOSPHOR-9 terminal: machine "v7-1979", wrecked (destroy: yes in machine.js).
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE.

   What root can do to Version 7 here, and what follows, as the real one did (seen under simh, with V7's own sources):
   - rm -r / takes every file; V7's rm has no rmdir of its own and runs /bin/rmdir for each folder, so once /bin has gone it
     says "rm: can't find rmdir" for every folder after, and those stay, empty. Then each program is "not found".
   - a write onto the root disk (cat, cp or dd onto /dev/rp0 or /dev/rrp0) or /etc/mkfs over it: the running system's
     inodes are rubbish or gone, and every program it tries to run "cannot execute".
   - the next start (a reload). The disk's block 0 bootstrap loads /boot, which types Boot and reads a name at ": ".
     With block 0 overwritten the processor halts; with no /boot (a new file system, or rm -r /) block 0's program finds
     nothing and waits: either way nothing is typed. hp(0,0)unix with no /unix: "unix not found". With /unix but no
     /etc/init the kernel says its memory and then nothing; with no /bin/sh, /etc/rc does not run and login's exec of the
     shell fails: "No shell"; with no /bin/login getty only asks again; with no /etc/passwd every login is incorrect; with
     no /etc/getty there is no login. The messages are those of the V7 standalone sources (boot.c, SYS.c).
   - nobody comes to put it right: it stays so until SET-UP's reset (hold the power button) puts it back as it came. */
(function(P){
'use strict';
var W=null,MEM='mem = 1032192'; /* as the boot lines in machine.js have it */
var hot=null; /* what happened to the disk since this start: 'scrambled' or 'blank' (the running system no longer finds its programs) */
function file(p){var n=P.find(p,true);return !!n&&n.type==='f'}

/* ---------- the running system ---------- */
P.setup(function(){
  W=P.wreck;
  W.mounts=['/usr']; /* /etc/rc: /etc/mount /dev/rp3 /usr */
  W.lost=lost;W.disk=disk;W.boot=start;
  W.fails=function(){return !!fails(vital())}; /* whether the next start fails, asked before it */
});
function lost(word){ /* the disk under it has changed: exec finds rubbish where the program was (sh's "cannot execute", seen under simh) */
  if(!hot)return false;
  P.typeLine(word+': cannot execute','err');
  return true;
}
function disk(){ /* root wrote onto the root disk: from block 0 on, the boot block, the super-block and the inodes */
  hot='scrambled';W.mark({disk:'scrambled'});
}
/* /etc/mkfs: mkfs.c (not STANDALONE). mkfs special size: the size a number of 512-byte blocks (a prototype file is not
   taken here). isize: size/25 blocks of inodes, 8 to the block; m/n the free list's interleave */
P.command({names:['mkfs'],path:'/etc',noHelpFlag:true,run:function(a,raw,w){
  if(w.length<3){P.typeLine('usage: mkfs filsys proto/size [ m n ]');P.status(1);return}
  var fsys=w[1],proto=w[2],n=P.find(fsys,true);
  if(n&&n.type==='d'||!n&&!P.mayPut(P.find(P.dirOf(P.norm(fsys)),true))||n&&!P.may(n,'w')){P.typeLine(fsys+': cannot create');P.status(1);return} /* creat(fsys, 0666) */
  if(!/^\d+$/.test(proto)){P.typeLine(proto+': cannot open');P.status(1);return}
  var size=+proto,k=Math.min(Math.max(Math.floor(size/25),1),Math.floor(65500/8));
  P.typeLine('isize = '+k*8);
  P.typeLine('m/n = 3 500');
  if(k+2>=size){P.typeLine(size+'/'+k+': bad ratio');P.status(1);return}
  if(n&&n.disk){hot='blank';W.mark({disk:'blank'});return}
  if(!n)n=P.put(P.norm(fsys),'f',{owner:P.st.user,date:P.now(),mode:P.newMode('f')});
  if(!n.dev){delete n.body;n.bin=true;n.size=size*512;n.date=P.now()} /* a file system in a file */
}});

/* ---------- the start ---------- */
function vital(){ /* what keeps it from coming up, in the order the start meets it */
  var s=W.state()||{};
  return {disk:s.disk||null,boot:file('/boot'),unix:file('/unix'),init:file('/etc/init'),sh:file('/bin/sh'),getty:file('/etc/getty'),
    login:file('/bin/login'),passwd:file('/etc/passwd')};
}
function fails(v){return v.disk||!(v.boot&&v.unix&&v.init&&v.sh&&v.getty&&v.login&&v.passwd)}
function start(){
  var v=vital();
  if(!fails(v))return false;
  if(!v.disk&&v.boot)P.queue(boot); /* a disk written over halts the processor, and with no /boot block 0 waits: nothing is typed */
  return true;
}
function boot(){ /* boot.c: "Boot", then ": " until a name opens */
  P.typeLine('Boot');
  ask();
}
function ask(){P.ask(': ',function(l){if(l===null||l===P.INT){ask();return}open(l.trim())},true)}
/* SYS.c's open(): device(unit,offset)name. The devices the boot program knows (conf.c); here the disk is drive 0 on the
   RP04 controller (hp, which the rp driver also reaches here) */
function spec(l){
  var m=/^([^(]*)\((.*)$/.exec(l);
  if(!m){P.typeLine('Bad device');return null}
  if(['rp','hp','rk','tm','ht'].indexOf(m[1])<0){P.typeLine('Unknown device');return null}
  var r=m[2],u=r.charCodeAt(0)-48;
  if(!(u>=0&&u<=7)){P.typeLine('Bad unit specifier');return null}
  if(r.charAt(1)!==','||r.indexOf(')')<0){P.typeLine('Missing offset specification');return null}
  var off=parseInt(r.slice(2),10)||0,name=r.slice(r.indexOf(')')+1);
  return {dev:m[1],disk:/^(rp|hp)$/.test(m[1]),unit:u,off:off,name:name};
}
function cantLoad(magic){P.typeLine("Can't load "+magic.toString(8)+' files');P.typeLine('Exit called')}
function open(l){
  var d=spec(l);
  if(!d){ask();return}
  if(!(d.disk&&d.unit===0))return; /* no such drive, or tm0 with no tape on it: it never answers, and nothing more comes */
  if(!d.name){cantLoad(0);return} /* the raw disk: block 0 is no a.out */
  var bad=d.off!==0; /* not the root file system's offset: none there that it can read (a damaged disk never gets this far) */
  var parts=d.name.split('/').filter(Boolean),n=P.root;
  for(var i=0;i<parts.length;i++){
    var k=n&&n.type==='d'&&!bad&&P.has(n.kids,parts[i])?n.kids[parts[i]]:null;
    if(!k){P.typeLine(parts[i]+' not found');ask();return}
    n=k;
  }
  if(n.type==='d'){cantLoad(0);return}
  if(!n.bin){var t=P.text(n).join('\n');cantLoad((t.charCodeAt(0)||0)|((t.charCodeAt(1)||0)<<8));return}
  if(!/unix$/.test(n.name))return; /* a program of the system's, not standalone: it traps */
  kernel();
}
function afterMem(){var past=false;return function(t){if(!past){past=t===MEM;return false}return true}} /* the boot lines after the kernel's memory line */
function kernel(){ /* the kernel is in: main(), then init, /etc/rc and getty, as far as their files allow */
  var v=vital();
  P.typeLine(MEM);
  if(!v.init)return; /* icode's exec of /etc/init fails, and process 1 goes on doing nothing */
  if(v.sh&&v.getty&&v.login&&v.passwd){W.resume(afterMem());return} /* everything is there after all (another kernel named at ": ") */
  if(v.sh)W.bootLines(afterMem()); /* init runs /etc/rc with sh: going multi-user */
  if(!v.getty)return;
  getty();
}
function getty(){ /* getty's login: on the console, and login.c */
  P.typeLine('');
  P.ask(P.profile.loginPrompt,function(name){
    if(name===null||name===P.INT||!name.trim()){getty();return}
    var v=vital();
    if(!v.login){getty();return} /* getty's exec of /bin/login fails: it starts again */
    var row=v.passwd?P.pwnam(name.trim()):null;
    function in_(){
      if(name.trim()===P.st.user&&P.profile.mail.length)P.typeLine(P.profile.mailNotice);
      P.typeLine('No shell'); /* login.c: execlp of the shell (/bin/sh when the entry names none) failed */
      getty();
    }
    if(row&&!row[1]){in_();return}
    P.ask('Password:',function(pw){
      var ok=row&&(name.trim()==='root'&&pw===P.profile.rootPassword);
      if(!ok){P.typeLine('Login incorrect');getty();return}
      in_();
    },true,true);
  },true);
}
})(window.Phosphor);
