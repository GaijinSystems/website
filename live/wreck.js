/* PHOSPHOR-9 terminal: machine "v7-1979", wrecked and put right again (destroy: yes in machine.js).
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE.

   What root can do to Version 7 here, and what follows, as the real one did (seen under simh, with V7's own sources):
   - rm -r / takes every file; V7's rm has no rmdir of its own and runs /bin/rmdir for each folder, so once /bin has gone it
     says "rm: can't find rmdir" for every folder after, and those stay, empty. Then each program is "not found".
   - a write onto the root disk (cat, cp or dd onto /dev/rp0 or /dev/rrp0) or /etc/mkfs over it: the running system's
     inodes are rubbish or gone, and every program it tries to run "cannot execute".
   - the next start (a reload). The disk's block 0 bootstrap loads /boot, which types Boot and reads a name at ": ".
     With block 0 overwritten the processor halts; with no /boot (a new file system, or rm -r /) block 0's program finds
     nothing and waits. The operator then starts the distribution tape's bootstrap on tm0, which is the same boot
     program. hp(0,0)unix with no /unix: "unix not found". With /unix but no /etc/init the kernel says its memory and
     then nothing; with no /bin/sh, /etc/rc does not run and login's exec of the shell fails: "No shell"; with no
     /bin/login getty only asks again; with no /etc/passwd every login is incorrect; with no /etc/getty there is no login.
   - the way back is the one "Setting up Unix - Seventh Edition" gives: at the boot program's ": ", tm(0,3) brings in the
     tape's standalone mkfs (file sys size, file system: hp(0,0)), tm(0,4) its restor (tape: tm(0,5), the root dump;
     disk: hp(0,0)), then hp(0,0)unix. The root comes back as the tape has it: the site's files there, the visitor's
     gone. The messages are those of the V7 standalone sources (boot.c, SYS.c, mkfs.c, restor.c). */
(function(P){
'use strict';
var W=null,MEM='mem = 1032192'; /* as the boot lines in machine.js have it */
var hot=null; /* what happened to the disk since this start: 'scrambled' or 'blank' (the running system no longer finds its programs) */
function file(p){var n=P.find(p,true);return !!n&&n.type==='f'}
function dim(t){P.typeLine(t,'dim')}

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
function disk(n){ /* root wrote onto the root disk: from block 0 on, the boot block, the super-block and the inodes */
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
  if(v.disk==='restored'){W.reinstall();return true} /* restored from the tape, and started again before it was booted: as new */
  if(!fails(v))return false;
  P.queue(function(){
    if(v.disk==='scrambled'){dim('(the disk does not boot: the processor halts. the operator mounts the distribution tape on tm0 and starts its bootstrap.)');tape();return}
    if(v.disk||!v.boot){dim('(the disk\'s bootstrap finds no /boot to load. the operator mounts the distribution tape on tm0 and starts its bootstrap.)');tape();return}
    boot();
  });
  return true;
}
function tape(){boot()} /* the tape's boot program is the disk's own */
function boot(){ /* boot.c: "Boot", then ": " until a name opens */
  P.typeLine('Boot');
  ask();
}
function ask(){P.ask(': ',function(l){if(l===null||l===P.INT){ask();return}open(l.trim())},true)}
/* SYS.c's open(): device(unit,offset)name. The devices the boot program knows (conf.c); here the disk is drive 0 on the
   RP04 controller (hp, which the rp driver also reaches here), and the distribution tape is on tm0 */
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
function there(d){return d.unit===0&&(d.disk||d.dev==='tm')} /* the drives the machine has */
function halt(){dim('(nothing more comes. a reload starts the machine again.)')}
function cantLoad(magic){P.typeLine("Can't load "+magic.toString(8)+' files');P.typeLine('Exit called');halt()}
function open(l){
  var d=spec(l);
  if(!d){ask();return}
  if(!there(d)){halt();return} /* no such drive: the controller never answers */
  if(d.dev==='tm'){tapeFile(d);return}
  var s=W.state()||{};
  if(!d.name){cantLoad(0);return} /* the raw disk: block 0 is no a.out */
  if(s.disk==='restored'&&d.off===0&&d.name.replace(/^\/+/,'')==='unix'){W.reinstall();return} /* the root as the tape has it */
  var bad=d.off!==0||s.disk==='scrambled'||s.disk==='blank'; /* no file system there that it can read (a garbled one, unverified, as none) */
  var parts=d.name.split('/').filter(Boolean),n=P.root;
  for(var i=0;i<parts.length;i++){
    var k=n&&n.type==='d'&&!bad&&P.has(n.kids,parts[i])?n.kids[parts[i]]:null;
    if(!k){P.typeLine(parts[i]+' not found');ask();return}
    n=k;
  }
  if(n.type==='d'){cantLoad(0);return}
  if(!n.bin){var t=P.text(n).join('\n');cantLoad((t.charCodeAt(0)||0)|((t.charCodeAt(1)||0)<<8));return}
  if(!/unix$/.test(n.name)){halt();return} /* a program of the system's, not standalone: it traps */
  kernel();
}
function kernel(){ /* the kernel is in: main(), then init, /etc/rc and getty, as far as their files allow */
  var v=vital();
  P.typeLine(MEM);
  if(!v.init){halt();return} /* icode's exec of /etc/init fails, and process 1 goes on doing nothing */
  if(v.sh&&v.getty&&v.login&&v.passwd&&!v.disk){ /* everything is there after all (the tape's boot program read the disk's /unix) */
    var past=false;
    W.resume(function(t){if(!past){past=t===MEM;return false}return true});
    return;
  }
  if(v.sh){var past2=false;W.bootLines(function(t){if(!past2){past2=t===MEM;return false}return true})} /* init runs /etc/rc with sh: going multi-user */
  if(!v.getty){halt();return}
  getty();
}
function getty(){ /* getty's login: on the console, and login.c */
  P.typeLine('');
  P.ask(P.profile.loginPrompt,function(name){
    if(name===null||name===P.INT||!name.trim()){getty();return}
    var v=vital();
    if(!v.login){getty();return} /* getty's exec of /bin/login fails: it starts again */
    var row=v.passwd?P.colonRows('/etc/passwd').filter(function(r){return r[0]===name.trim()})[0]:null;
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
/* the distribution tape: file 0 and 1 its bootstraps, 2 boot, 3 mkfs, 4 restor, 5 the root file system's dump, 6 /usr's
   (V7's standalone/tapedir and the setup paper) */
function tapeFile(d){
  if(d.off<=2){boot();return}
  if(d.off===3){mkfs();return}
  if(d.off===4){restor();return}
  if(d.off<=6){cantLoad(0);return}
  halt(); /* past the end of the tape: it runs off the reel */
}
function standalone(p,then,check){ /* gets() of a standalone program: asked again until check passes */
  P.ask(p,function(l){if(l===null||l===P.INT)l='';if(check&&!check(l.trim())){standalone(p,then,check);return}then(l.trim())},true);
}
function devOpen(l,write){ /* open() of a device for a standalone program: a name after it is a file, which it cannot write */
  var d=spec(l);
  if(!d)return null;
  if(d.name&&write){P.typeLine("Can't write files yet.. Sorry");return null}
  if(d.name){var p=d.name.split('/').filter(Boolean);if(p.length){P.typeLine(p[0]+' not found');return null}}
  return there(d)?d:null; /* no such drive: here it is asked again */
}
function exitCalled(){P.typeLine('Exit called');boot()}
function mkfs(){ /* mkfs.c, STANDALONE */
  standalone('file sys size: ',function(sz){
    standalone('file system: ',function(fs){
      if(!/^\d*$/.test(sz)||!sz){P.typeLine(sz+': cannot open');exitCalled();return}
      var size=+sz,k=Math.min(Math.max(Math.floor(size/25),1),Math.floor(65500/8)),d=spec(fs);
      P.typeLine('isize = '+k*8);
      P.typeLine('m/n = 3 500');
      if(k+2>=size){P.typeLine(size+'/'+k+': bad ratio');exitCalled();return}
      P.pause(Math.min(4000,size/2));
      if(d.disk&&d.off===0){W.mark({disk:'blank'});W.wipe()}
      exitCalled();
    },function(l){return !!devOpen(l,true)});
  });
}
function restor(){ /* restor.c, STANDALONE: restor r */
  standalone('Tape? ',function(t){
    standalone('Disk? ',function(dk){
      P.ask('Last chance before scribbling on disk. ',function(){
        var tp=spec(t),d=spec(dk);
        if(tp.dev!=='tm'||tp.off<5||tp.off>6){P.typeLine('Missing volume record');exitCalled();return}
        P.pause(5000); /* the tape moves */
        P.queue(function(){
          P.typeLine('end of tape');
          if(d.disk&&d.off===0)W.mark({disk:tp.off===5?'restored':'blank'}); /* /usr's dump on the root: no /unix there */
          boot();
        });
      },true);
    },function(l){return !!devOpen(l,true)});
  },function(l){return !!devOpen(l)});
}
})(window.Phosphor);
