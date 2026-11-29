/* origin: phosphor:engine/commands/text.js @ v1.0.0 */
/* PHOSPHOR-9 terminal: files and text tools (touch, mkdir, rmdir, cp, mv, chmod, grep, wc, sort,
   uniq, head, tail, tr, tee, cal, sleep, true, false, tty, stty, file, sh, printenv, set, du).
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE.
   They print with P.say and read with P.input, so the shell can pipe and redirect them. */
(function(P){
'use strict';

function cmd(name,what,syn,desc,run,noH){ /* desc: a line, a list of lines, or function(profile) giving [syn, lines] where the page differs by machine */
  var man=typeof desc==='function'?function(pr){var o=desc(pr);return {what:what,syn:o[0]||syn,desc:o[1]}}:{what:what,syn:syn,desc:[].concat(desc)};
  P.command({names:[name],path:'/bin',noHelpFlag:typeof noH==='function'?noH:!!noH,man:man,run:run}); /* noH(profile): where -h is the program's own */
}
function nameOf(p){return P.nameOf(p)}
function rawAs(L,R){if(L&&L.raw)R.raw=true;return R} /* lines made from lines of bytes (printf '\001\002' | head) are bytes too: they go on down a pipe as they are */
function operands(a){return a.filter(function(x){return x.charAt(0)!=='-'})}
function flags(a){return a.filter(function(x){return x.charAt(0)==='-'}).join('')}

cmd('touch','make a file, or update its time','touch file ...','makes each file that does not exist, and marks the rest as changed now.',function(a){
  a.forEach(function(x){
    var n=P.find(x,true),sysv=P.profile.sysv;
    if(n&&n.type==='f'&&!n.prot&&!n.dev&&(!P.mayWrite(n)||!sysv&&!P.access(n,'r')&&(P.profile.perror||P.fsize(n)>0))){ /* one there it may not open: 4.3BSD's touch asks
      access(2) for read and write; V7's opens it to read and write (an empty one it only creats). System V's sets its times with utime(2), which its owner may */
      if(sysv&&(n.owner===P.st.user||P.st.user===P.profile.rootName)){n.date=P.now();return}
      P.typeLine(sysv?'touch: cannot change times on '+x:P.profile.perror?'touch: '+x+': cannot touch':'Cannot touch '+x,'err');return;
    }
    if(!P.writeFile(x,[],true))P.oopsW('touch',x,'touch: cannot touch '+x);
  });
});
function sysvMkdir(a){ /* SVR3's mkdir.c: mkdir [-m mode] [-p] dirname ...; access(parent, 02) first, said with the name in quotes and
                          sys_errlist[]'s words, then mkdir(2): "Failed to make directory" (two blanks after mkdir:). -p makes the folders above too */
  var w=[],m=null,p=false,bad=false,k;
  for(k=0;k<a.length&&a[k].charAt(0)==='-'&&a[k]!=='-';k++){
    if(a[k]==='--'){k++;break}
    for(var j=1;j<a[k].length;j++){var c=a[k].charAt(j);
      if(c==='p')p=true;
      else if(c==='m'){m=a[k].slice(j+1)||a[++k];if(m===undefined)bad=true;break}
      else bad=true}
  }
  w=a.slice(k);
  if(!a.length||bad){P.typeLine('mkdir: usage: mkdir [-m mode] [-p] dirname ...','err');P.status(2);return}
  if(m!==null&&!/^[0-7]*$/.test(m)){P.typeLine('Invalid mode.','err');P.status(2);return}
  var mode=m!==null?parseInt(m||'0',8)&511:null,failed=false;
  function modeStr(){return mode===null?P.newMode('d'):P.modeText(mode,'d')}
  function make(abs){P.put(abs,'d',{owner:P.st.user,date:P.now(),mode:modeStr()})}
  w.forEach(function(d){
    d=d.replace(/(.)\/+$/,'$1');
    var abs=P.norm(d),up=P.dirOf(abs),u=P.find(up,true);
    function say(why){P.typeLine('mkdir: "'+d+'": '+why,'err');failed=true}
    if(p){ /* mkdirp(): each folder on the way that is not there yet */
      var s=abs.split('/').filter(Boolean),at='';
      for(var i=0;i<s.length;i++){
        at+='/'+s[i];var n=P.find(at,true);
        if(n){if(n.type!=='d'){say('Not a directory');return}continue}
        var pu=P.find(P.dirOf(at),true);if(!pu||!P.mayPut(pu)||!P.may(pu,'w')){say('Permission denied');return}
        make(at);
      }
      return;
    }
    if(!u){say(P.why(up));return}
    if(u.type!=='d'){say('Not a directory');return}
    if(!P.mayPut(u)||!P.may(u,'w')){say('Permission denied');return}
    if(P.find(abs,true,false,true)){P.typeLine('mkdir:  Failed to make directory "'+d+'"; File exists','err');failed=true;return}
    make(abs);
  });
  if(failed)P.status(2);
}
cmd('mkdir','make a folder','mkdir dir ...','makes each folder named.',function(a){
  var F=operands(a);
  if(P.profile.irix){sysvMkdir(a);return}
  if(!F.length){P.typeLine(P.profile.perror?'usage: mkdir directory ...':'mkdir: arg count','err');return}
  if(P.profile.v7){ /* V7's mkdir.c: access(parent/., 02) first ("cannot access"), then mknod ("cannot make directory"), 0777 less the umask */
    a.forEach(function(x){
      var sl=x.lastIndexOf('/'),pname=x.slice(0,sl+1)+'.',abs=P.norm(x),up=P.find(sl>=0?P.norm(x.slice(0,sl+1)||'/'):P.st.cwd,true);
      if(!up||up.type!=='d'||!P.mayPut(up)){P.typeLine('mkdir: cannot access '+pname,'err');return}
      if(P.find(abs,true,false,true)){P.typeLine('mkdir: cannot make directory '+x,'err');return}
      P.put(abs,'d',{owner:P.st.user,date:P.now(),mode:P.newMode('d')});
    });
    return;
  }
  F.forEach(function(x){
    var abs=P.norm(x),there=P.find(abs,true);
    if(there&&P.profile.perror){P.typeLine('mkdir: '+x+': File exists','err');return}
    if(there||!P.canWrite(abs)){P.oopsW('mkdir',x,'mkdir: cannot make directory '+x);return}
    P.put(abs,'d',{owner:P.st.user,date:P.now()});
  });
});
cmd('rmdir','remove an empty folder','rmdir dir ...','removes each folder named, if it is empty.',function(a){
  if(!a.length){P.typeLine(P.profile.perror?'usage: rmdir directory ...':'rmdir: arg count','err');return}
  if(P.profile.v7){ /* V7's rmdir.c, in its order: there, a folder, not the current one, readable, empty, not . or .., and the folder
                        it is in writable (access(name/.., 02): "no permission"), then the unlink */
    a.forEach(function(x){
      var n=P.find(x,true),at=n&&P.pathOf(n),np=x.slice(x.lastIndexOf('/')+1);
      if(!n){P.typeLine('rmdir: '+x+' non-existent','err');return}
      if(n.type!=='d'){P.typeLine('rmdir: '+x+' not a directory','err');return}
      if(P.st.cwd===at){P.typeLine('rmdir: cannot remove current directory','err');return}
      if(n.prot||!P.may(n,'r')){P.typeLine('rmdir: '+x+' unreadable','err');return}
      if(Object.keys(n.kids).length){P.typeLine('rmdir: '+x+' not empty','err');return}
      if(np==='.'||np==='..'){P.typeLine('rmdir: cannot remove . or ..','err');return}
      if(n===P.root||!P.mayPut(n.parent)){P.typeLine('rmdir: '+x+': no permission','err');return}
      if(P.inUse(at)){P.typeLine('rmdir: '+x+' not removed','err');return} /* where su left you */
      P.unkid(n.parent,n.name);
    });
    return;
  }
  a.forEach(function(x){
    var n=P.find(x,true),at=n&&P.pathOf(n);
    if(!n){P.oops('rmdir',x,n,'rmdir: '+x+' non-existent');return}
    var B=P.profile.bsd43; /* 4.3BSD's rmdir.c: whatever rmdir(2) says, perror()'d after the name */
    if(n.type!=='d'){P.typeLine(B?'rmdir: '+x+': Not a directory':'rmdir: '+x+' not a directory','err');return}
    if(P.st.cwd===at||P.st.cwd.indexOf(at+'/')===0){P.typeLine('rmdir: cannot remove current directory','err');return}
    if(P.inUse(at)){P.typeLine('rmdir: '+x+' not removed','err');return} /* where su left you */
    if(!n.prot&&P.immutable(at)){P.notPermitted('rmdir',x);return} /* before the kernel looks inside */
    if(B&&(n.prot||n===P.root||!P.canWrite(at))){P.typeLine('rmdir: '+x+': Permission denied','err');return} /* namei() asks for the folder it is in first */
    if(Object.keys(n.kids).length){P.typeLine(P.profile.perror?'rmdir: '+x+': Directory not empty':'rmdir: '+x+' not empty','err');return}
    if(n.prot||n===P.root||!P.canWrite(at)){P.typeLine(B?'rmdir: '+x+': Permission denied':'rmdir: '+x+' not removed','err');return}
    P.unkid(n.parent,n.name);
  });
});
function named(to,a){return to===P.norm(a[1])?a[1]:a[1].replace(/\/+$/,'')+'/'+nameOf(a[0])} /* the target as GNU names it: into a folder, folder/name */
function target(to,from){ /* copying or moving into a folder keeps the name */
  var d=P.find(to,true);
  return d&&d.type==='d'?P.norm(to)+'/'+nameOf(from):P.norm(to);
}
/* GNU's cp and mv (coreutils 9.7, as Debian's are): their own words for each way it fails. The name a failure is told by is the one
   given (into a folder: folder/name). Debian's cp and mv in front of these take the options and loop over the sources; a.rec is cp's -r,
   a.verb its -v for what a folder holds, a.keep its -p, a.force its -f */
function why(p){return P.why(p)}
function openWhy(x){var n=P.find(x);return n&&n.type==='d'?'Is a directory':!P.find(P.dirOf(P.norm(x)))?'No such file or directory':'Permission denied'} /* why sort -o or uniq could not open x to write */
function gnuSrc(who,x,nofollow){ /* the file named x, or null after saying why not: a name ending in / must be a folder */
  var n=P.find(x,true,false,nofollow);
  if(n&&/\/$/.test(x)&&n.type!=='d'&&!(n.type==='s'&&(P.find(x)||{}).type==='d'))n=null;
  if(!n){P.typeLine(who+": cannot stat '"+x+"': "+why(x),'err');return null}
  return n;
}
function sticky(abs,n){ /* the sticky bit's EPERM: someone else's file in a folder anyone may write in, such as /tmp */
  var d=P.find(P.dirOf(abs),true);
  return !!(n&&d&&/t$/.test(P.modeOf(d))&&!P.mayAlter(n));
}
function unseen(to,tn){ /* the target cannot even be looked for: a locked folder, or a file, on the way to it */
  var w=P.find(to,true,false,true)?null:why(to);
  return w==='Permission denied'||w==='Not a directory'&&!/\/$/.test(tn)?w:null;
}
function gnuCp(a){
  var src=a[0],n=gnuSrc('cp',src),o={verb:!!a.verb,keep:!!a.keep,force:!!a.force};
  if(!n)return;
  var to=target(a[1],src),tn=named(to,a),there=P.find(to,true);
  if(n.type==='d'&&!a.rec){P.typeLine("cp: -r not specified; omitting directory '"+src+"'",'err');return}
  var u=unseen(to,tn);
  if(u){P.typeLine("cp: cannot stat '"+tn+"': "+u,'err');return}
  if(n.type==='d'){copyDir(src,n,to,tn,o);return}
  if(!there&&/\/$/.test(tn)){P.typeLine("cp: cannot create regular file '"+tn+"': Not a directory",'err');return}
  if(there===n){P.typeLine("cp: '"+src+"' and '"+tn+"' are the same file",'err');return}
  if(a[1]===''){P.typeLine("cp: cannot create regular file '': No such file or directory",'err');return} /* Linux: an empty name is no file at all */
  if(there&&there.type==='d'){P.typeLine("cp: cannot overwrite directory '"+tn+"' with non-directory '"+src+"'",'err');return}
  copyFile(src,n,to,tn,o);
}
function bytesFor(n,to){ /* what a copy of n writes: its lines; a program, which has none here, onto a disk still writes its bytes */
  var L=P.text(n),t=P.find(to,true);
  return !L.length&&t&&t.disk&&P.fsize(n)?['\u0000']:L;
}
function copied(n,t,made){ /* what a copy t of n has besides the bytes cp wrote: a program is the program (its size, and it runs as the one it
  was copied from, under its new name); a file cp made has n's mode less the umask, as creat(2) or open(2) with n's mode makes it (V7's and
  4.3BSD's cp.c: creat(target, mode); GNU's cp without -p drops the set-user and set-group bits as well), and one already there keeps its own */
  if(!t||t.dev||t===n)return;
  if(typeof n.raw==='string'){t.raw=n.raw;t.size=n.raw.length}
  if(n.bin){t.bin=n.bin;t.prog=n.prog||n.name;t.size=P.fsize(n);if(n.store)t.store=n.store} /* store: where a program made on the machine keeps its bytes */
  else if(t.bin){delete t.bin;delete t.prog;delete t.store}
  if(made&&t.mode&&t.mode.length===10)t.mode=P.modeText(P.modeBits(P.modeOf(n))&~P.umask()&(P.profile.bash||P.profile.bsd43&&!P.isRoot()&&P.fsize(n)>0?511:4095)); /* 4.3BSD: cp's writes, by anyone but root, take the set-id bits off again (sys_inode.c rwip()); an empty file keeps them */
}
function copyFile(src,n,to,tn,o){ /* o: verb (cp -v) and keep (cp -p) */
  if(n.prot||!P.may(n,'r')){P.typeLine("cp: cannot open '"+src+"' for reading: Permission denied",'err');return false}
  if(P.immutable(to,true)){P.notPermitted('cp',tn);return false} /* Debian's immutable attribute */
  var ex=P.find(to,true,false,true);
  if(o.force&&ex&&P.unwritable(ex)&&P.canWrite(to)){P.unlink(to);ex=null} /* cp -f: one it cannot open is removed, and made again */
  var made=!P.find(to,true);
  if(!P.writeFile(to,bytesFor(n,to),false)){
    var up=P.find(P.dirOf(to));
    P.typeLine("cp: cannot create regular file '"+tn+"': "+(/\/$/.test(tn)?'Not a directory':!up?why(P.dirOf(to)):'Permission denied'),'err');return false;
  }
  var t=P.find(to);
  copied(n,t,made&&!o.keep);
  if(o.keep&&t&&!t.dev){t.date=n.date;if(n.mode)t.mode=n.mode;if(P.st.user==='root')t.owner=n.owner;else if((n.owner||'root')!==P.st.user)t.mode=P.modeText(P.modeBits(P.modeOf(n))&511)} /* -p: one it cannot give n's owner loses the set-id bits (copy.c) */
  return true;
}
function copyDir(src,n,to,tn,o){ /* cp -r: the folder, then what is in it, in the order the folder lists them; a link is copied as a link */
  var from=P.pathOf(n),there=P.find(to,true);
  if(there&&there.type!=='d'){P.typeLine("cp: cannot overwrite non-directory '"+tn+"' with directory '"+src+"'",'err');return}
  if(to===from||to.indexOf(from+'/')===0){P.typeLine("cp: cannot copy a directory, '"+src+"', into itself, '"+tn+"'",'err');return}
  if(!there){
    var up=P.find(P.dirOf(to));
    if(!up||up.type!=='d'||!P.mayPut(up)||P.immutable(to)){
      if(up&&P.immutable(to))P.notPermitted('mkdir',tn);
      else P.typeLine("cp: cannot create directory '"+tn+"': "+(up?'Permission denied':why(P.dirOf(to))),'err');
      return;
    }
    P.put(to,'d',{owner:P.st.user,date:P.now()});
  }
  if(o.verb)P.typeLine("'"+src+"' -> '"+tn+"'");
  if(n.prot||!P.may(n,'r')||!P.may(n,'x')){P.typeLine("cp: cannot access '"+src+"': Permission denied",'err');return}
  Object.keys(n.kids).forEach(function(k){
    var c=n.kids[k],s=src.replace(/\/+$/,'')+'/'+k,t=tn.replace(/\/+$/,'')+'/'+k,ta=to+'/'+k;
    if(c.type==='d')copyDir(s,c,ta,t,o);
    else if(c.type==='s'){var ex=P.find(ta,true,false,true);if(ex){P.typeLine("cp: cannot create symbolic link '"+t+"': File exists",'err');return}P.symlink(ta,c.sym,'lrwxrwxrwx');if(o.verb)P.typeLine("'"+s+"' -> '"+t+"'")}
    else if(copyFile(s,c,ta,t,o)&&o.verb)P.typeLine("'"+s+"' -> '"+t+"'");
  });
}
function gnuMv(a){
  var src=a[0],n=gnuSrc('mv',src,true);
  if(!n)return;
  var from=P.norm(src),to=target(a[1],src),tn=named(to,a),there=P.find(to,true,false,true),was=P.pathOf(n),say=function(e){P.typeLine("mv: cannot move '"+src+"' to '"+tn+"': "+e,'err')};
  if(/(^|\/)\.\.?\/*$/.test(src)){say('Device or resource busy');return}
  var u=unseen(to,tn),other=there&&there!==n; /* other: something else is there */
  if(u){P.typeLine("mv: cannot stat '"+tn+"': "+u,'err');return}
  if(!there&&/\/$/.test(tn)&&n.type!=='d'){say('Not a directory');return}
  if(there===n&&from===P.pathOf(there)){P.typeLine("mv: '"+src+"' and '"+tn+"' are the same file",'err');return}
  if(n.type==='d'&&(to+'/').indexOf(was+'/')===0){P.typeLine("mv: cannot move '"+src+"' to a subdirectory of itself, '"+tn+"'",'err');return}
  if(other&&there.type==='d'&&n.type!=='d'){P.typeLine("mv: cannot overwrite directory '"+tn+"' with non-directory '"+src+"'",'err');return}
  if(other&&there.type!=='d'&&n.type==='d'){P.typeLine("mv: cannot overwrite non-directory '"+tn+"' with directory '"+src+"'",'err');return}
  if(there&&there.dev){P.typeLine("mv: inter-device move failed: '"+src+"' to '"+tn+"'; unable to remove target: Permission denied",'err');return} /* /dev is a file system of its own */
  if(!n.prot&&(P.immutable(from)||P.immutable(to)&&there!==n)){P.notPermitted('mv',src,tn);return}
  var up=P.find(P.dirOf(to));
  if(!up||up.type!=='d'){say(why(P.dirOf(to)));return}
  if(sticky(from,n)||other&&sticky(to,there)){say('Operation not permitted');return}
  if(n.prot||n===P.root||!P.canWrite(from)||!P.canWrite(to)){say('Permission denied');return}
  if(other&&there.type==='d'&&Object.keys(there.kids).length){P.typeLine("mv: cannot overwrite '"+tn+"': Directory not empty",'err');return}
  var parent=up,name=to.split('/').pop();
  P.unlink(from); /* by the name given: a link has its own */
  parent.kids[name]=n;
  if(from===was){n.name=name;n.parent=parent;P.moved(was,to)}
}
cmd('cp','copy a file','cp file1 file2','copies file1 to file2, or into file2 if it is a folder.',function(a){
  if(P.profile.bash){gnuCp(a);return}
  if(a.length<2){if(P.profile.irix){P.say([['Usage: cp f1 f2','err'],['       cp f1 ... fn d1','err']]);P.status(2);return} /* SVR3.1's mv.c usage(), which cp shares */
    P.typeLine(P.profile.perror?'Usage: cp [-ip] f1 f2; or: cp [-irp] f1 ... fn d2':'Usage: cp: f1 f2; or cp f1 ... fn d2');return}
  var n=P.unread(P.find(a[0])); /* a file its mode does not let you read: as a locked one */
  if(!n||n.type==='d'||n.prot){P.oops('cp',a[0],n,'cp: cannot open '+a[0]);return}
  var to=target(a[1],a[0]);
  if(P.profile.v7&&P.find(to,true)===n){P.typeLine('cp: cannot copy file to itself.','err');return} /* V7's cp.c: the same device and i-number */
  if(P.profile.bsd43&&P.find(to,true)===n){P.typeLine('cp: '+a[0]+' and '+named(to,a)+' are identical (not copied).','err');P.status(1);return} /* 4.3BSD's cp.c: the same device and i-number */
  if(P.immutable(to,true)){P.notPermitted('cp',named(to,a));return} /* Debian's immutable attribute */
  var made=!P.find(to,true);
  if(!P.writeFile(to,bytesFor(n,to),false)){P.oopsW('cp',a[1],'cp: cannot create '+a[1]);return}
  copied(n,P.find(to),made);
});
cmd('mv','move or rename a file','mv file1 file2','renames file1 to file2, or moves it into file2 if that is a folder.',function(a){
  if(P.profile.bash){gnuMv(a);return}
  if(a.length<2){if(P.profile.irix){P.say([['Usage: mv [-f] f1 f2','err'],['       mv [-f] f1 ... fn d1','err'],['       mv [-f] d1 d2','err']]);P.status(2);return} /* SVR3.1's mv.c usage() */
    P.typeLine(P.profile.perror?"usage: mv [-if] f1 f2 or mv [-if] f1 ... fn d1 (`fn' is a file or directory)":'usage: mv f1 f2; or mv d1 d2; or mv f1 ... fn d1');return}
  var n=P.find(a[0],true,false,true),from=P.norm(a[0]),to=target(a[1],a[0]),there=P.find(to,true,false,true); /* a symbolic link moves as itself */
  if((P.profile.v7||P.profile.bsd43)&&n&&!n.prot&&(n.type!=='d'||P.profile.bsd43)&&there===n){P.typeLine('mv: '+a[0]+' and '+named(to,a)+' are identical','err');return} /* V7's mv.c: the same device and i-number */
  if(n&&!n.prot&&there&&there!==n&&P.unwritable(there)&&P.stdin()===null){ /* a file there it may not write, and the keyboard
    to ask: V7's mv: f: 444 mode, 4.3BSD's override protection 444 for f?, System V's (SVR4's mv.c) mv: f: 444 mode? Only a y goes on */
    var tn=named(to,a),o=P.octMode(there);
    P.ask(P.profile.perror?'override protection '+o+' for '+tn+'? ':'mv: '+tn+': '+o+' mode'+(P.profile.sysv?'? ':' '),function(l){if(l!==P.INT&&l&&l.charAt(0)==='y')mvOn(a,n,from,to,there)});
    return;
  }
  mvOn(a,n,from,to,there);
});
function mvOn(a,n,from,to,there){ /* V7's mv, once any question has been answered */
  if(n&&!n.prot&&(P.immutable(from)||P.immutable(to)&&there!==n)){P.notPermitted('mv',a[0],named(to,a));return}
  if(n&&!n.prot&&there&&there!==n&&there.type!=='d'&&(there.prot||!P.mayAlter(there))&&P.canWrite(from)){P.typeLine('mv: cannot unlink '+a[1],'err');return} /* a locked file, or someone else's, in the way */
  if(!n||n.prot||n===P.root||!P.canWrite(from)||!P.canWrite(to)){P.typeLine(P.profile.perror&&!n?'mv: '+a[0]+': Cannot access: No such file or directory':'mv: cannot access '+a[0],'err');return}
  if(there&&there!==n&&there.type==='d'){P.typeLine('mv: '+a[1]+' is a directory','err');return}
  if(there&&there!==n&&(there.prot||there.dev)){P.typeLine('mv: cannot unlink '+a[1],'err');return}
  var was=P.pathOf(n);
  if((to+'/').indexOf(was+'/')===0&&to!==was){P.typeLine('mv: directory rename only','err');return}
  var parent=P.find(P.dirOf(to)),name=to.split('/').pop();
  P.renamed(n); /* rename(2): the new name is entered before the old one goes */
  P.unlink(from); /* by the name given: a link has its own */
  parent.kids[name]=n;
  if(from===was){n.name=name;n.parent=parent;P.moved(was,to)} /* moving a link leaves the file where it is */
}
cmd('chmod','change who may do what to a file','chmod mode file ...',['mode is an octal number such as 755, or +x and -x. a file with x set runs as a shell script: ./file.','',
  'a symbolic mode has the form [who] op permission. who is a combination of u (user\'s permissions), g (group), o (others) and a (all, the same as ugo). with no who, it is a, but leaving alone what the umask (022) takes away. op is + to add the permission, - to take it away, or = to set exactly that. permission is any combination of r (read), w (write) and x (execute), X (execute, for a folder or a file someone may already execute), s (set the user or group id) and t (sticky): go-w, u=rwx, a+r. several, separated by commas, are done in turn: u+x,g-w.'],function(a){
  /* V7's, 4.3BSD's and System V's newmode(): an octal mode, or [ugoa][+-=][rwxXst] clauses after commas; 4.3BSD's -R and -f, and GNU's.
     What it says when it cannot: V7 and System V "can't access" (stat) and "can't change" (chmod); 4.3BSD's Perror ("Not owner" for EPERM);
     GNU's "cannot access" and "changing permissions of". A folder on the way that may not be searched is EACCES before the file is looked for */
  var gnu=P.profile.bash,bsd=P.profile.perror&&!gnu,W=a.slice(),rec=false,quiet=false,verb=0; /* verb: GNU's -c 1 (changes), -v 2 */
  if(gnu){ /* coreutils 9.7's chmod: getopt_long with "HLPRcfhv" and the mode's letters as options taking the rest of the word ("chmod -w f": the word is the mode) */
    var CHL=['changes:0c','dereference:0deref','recursive:0R','no-dereference:0h','no-preserve-root:0nopr','preserve-root:0pr','quiet:0f','reference:1ref','silent:0f','verbose:0v','help:0help','version:0version'],G=[],ref=null;
    for(var i=0;i<W.length;i++){
      var x=W[i];
      if(x==='--'){G=G.concat(W.slice(i+1));break}
      if(x.charAt(0)!=='-'||x==='-'||/^-[rwxXstugoa,+=0-7]/.test(x)){G.push(x);continue}
      if(x.charAt(1)==='-'){
        var m=longOpt(CHL,x);
        if(!m||m.err){P.tryHelp('chmod',m?m.err:"unrecognized option '"+x+"'",1);return}
        if(!m.arg&&m.v!==undefined){P.tryHelp('chmod',"option '--"+m.name+"' doesn't allow an argument",1);return}
        if(m.arg&&m.v===undefined){if(i+1>=W.length){P.tryHelp('chmod',"option '--"+m.name+"' requires an argument",1);return}m.v=W[++i]}
        if(m.val==='R')rec=true;else if(m.val==='f')quiet=true;else if(m.val==='ref')ref=m.v;else if(m.val==='c')verb=1;else if(m.val==='v')verb=2;
        continue;
      }
      for(var j=1;j<x.length;j++){
        var ch=x.charAt(j);
        if(/[rwxXstugoa,+=0-7]/.test(ch))break; /* the rest of the word is a mode, which the word as a whole is taken as; not used here */
        if(!/[HLPRcfhv]/.test(ch)){P.tryHelp('chmod',"invalid option -- '"+ch+"'",1);return}
        if(ch==='R')rec=true;else if(ch==='f')quiet=true;else if(ch==='c')verb=1;else if(ch==='v')verb=2;
      }
    }
    W=G;
    if(ref!==null){ /* --reference=RFILE: RFILE's mode, and every operand a file */
      var rn=P.find(ref);
      if(!rn){P.typeLine("chmod: failed to get attributes of '"+ref+"': "+P.why(ref),'err');P.queue(function(){P.status(1)});return}
      var rm=P.modeOf(rn),oc=0;for(var b=1;b<10;b++)if(rm.charAt(b)!=='-'&&rm.charAt(b)!=='S'&&rm.charAt(b)!=='T')oc|=1<<(9-b);
      W=[oc.toString(8)].concat(W);
      if(W.length<2){P.tryHelp('chmod',"missing operand after '"+W[0]+"'",1);return}
    }
  }
  else while(W.length>1&&/^-[Rf]+$/.test(W[0])){rec=rec||/R/.test(W[0]);quiet=quiet||/f/.test(W[0]);W.shift()}
  if(W.length<2){
    if(gnu)P.tryHelp('chmod',W.length?"missing operand after '"+W[0]+"'":'missing operand');
    else P.typeLine(bsd?'Usage: chmod [-Rf] [ugoa][+-=][rwxXstugo] file ...':P.profile.irix?'Usage: chmod [ugoa][+-=][rwxlstugo] file ...':'Usage: chmod [ugoa][+-=][rwxstugo] file ...'); /* SVR3's chmod.c has l, the mandatory lock */
    return;
  }
  var spec=W[0];
  if(newMode(spec,'-rw-r--r--')===null){
    if(gnu)P.tryHelp('chmod',"invalid mode: '"+spec+"'");
    else P.typeLine('chmod: invalid mode','err');
    return;
  }
  function say(t){if(!quiet)P.typeLine(t,'err');else P.status(1)}
  function noPerm(x){say(gnu?"chmod: changing permissions of '"+x+"': Operation not permitted":bsd?'chmod: '+x+': Not owner':"chmod: can't change "+x)}
  function tell(x,o,m,how){ /* describe_change: -v says what happened to each, -c only what changed */
    function oct(t){return ('000'+(P.modeBits(t)&4095).toString(8)).slice(-4)+' ('+t.slice(1)+')'}
    var q="'"+x.replace(/'/g,"'\\''")+"'";
    if(how===2&&verb===2)P.typeLine('failed to change mode of '+q+' from '+oct(o)+' to '+oct(m));
    else if(how===1||verb===2&&how===0)P.typeLine(how?'mode of '+q+' changed from '+oct(o)+' to '+oct(m):'mode of '+q+' retained as '+oct(m));
  }
  function one(x,n){
    var was=gnu&&verb?P.modeOf(n):null;
    if(P.isImmutable(n)){if(!quiet)P.notPermitted('chmod',x);if(was)tell(x,was,newMode(spec,was),2);return}
    if(!P.mayChmod(n,x)){noPerm(x);if(was)tell(x,was,newMode(spec,was),2);return}
    n.mode=newMode(spec,P.modeOf(n));
    if(was)tell(x,was,P.modeOf(n),P.modeBits(was)!==P.modeBits(P.modeOf(n))?1:0);
    if(rec&&n.type==='d'&&!n.prot)Object.keys(n.kids).sort().forEach(function(k){var c=n.kids[k];if(c.parent===n&&c.type!=='s')one(x.replace(/\/+$/,'')+'/'+k,c)});
  }
  W.slice(1).forEach(function(x){
    var n=P.shut(x)?null:P.find(x,true),why=n?'':P.why(x,true);
    if(!n){say(gnu?"chmod: cannot access '"+x+"': "+why:bsd?'chmod: '+x+': '+why:"chmod: can't access "+x);if(gnu&&verb===2)P.typeLine("'"+x.replace(/'/g,"'\\''")+"' could not be accessed");return}
    if(n.prot&&!P.mayChmod(n,x)){noPerm(x);if(gnu&&verb)tell(x,P.modeOf(n),newMode(spec,P.modeOf(n)),2);return}
    one(x,n);
  });
});
function newMode(spec,m){ /* the mode string m after spec, or null when spec is no mode */
  var t=m.charAt(0),b=m.slice(1).split('').map(function(c,i){return /[rwxst]/.test(c)&&!(i%3===2&&/[ST]/.test(c))}),sp=[/[sS]/.test(m.charAt(3)),/[sS]/.test(m.charAt(6)),/[tT]/.test(m.charAt(9))];
  if(/^[0-7]+$/.test(spec)){ /* an octal mode is the whole mode, set-id and sticky bits too: V7's, 4.3BSD's and System V's abs() is what chmod(2) gets.
                               GNU's keeps a folder's set-user-ID and set-group-ID bits unless it has five digits or more (chmod 00755) */
    var v=parseInt(spec,8);
    if(P.profile.bash&&v>4095)return null;
    b=b.map(function(x,i){return !!(v&(256>>i))});
    var given=[!!(v&2048),!!(v&1024),!!(v&512)];
    sp=P.profile.bash&&t==='d'&&spec.length<5?[sp[0]||given[0],sp[1]||given[1],given[2]]:given;
  }
  else{
    var C=spec.split(',');
    for(var j=0;j<C.length;j++){
      var c=/^([ugoa]*)((?:[-+=][rwxXst]*)+)$/.exec(C[j]);
      if(!c)return null;
      var who=(c[1]||'a').replace(/a/g,'ugo'),um=!c[1],ops=c[2].match(/[-+=][rwxXst]*/g);
      ops.forEach(function(o){
        var op=o.charAt(0),p=o.slice(1),anyx=b[2]||b[5]||b[8];
        'ugo'.split('').forEach(function(u,ui){
          if(who.indexOf(u)<0)return;
          ['r','w','x'].forEach(function(bit,bi){
            var at=ui*3+bi,on=p.indexOf(bit)>=0||bit==='x'&&p.indexOf('X')>=0&&(t==='d'||anyx);
            if(um&&P.umask()&(256>>at))return; /* with no who, what the umask takes away is left alone (chmod.c's ALL & ~umask, in V7, 4.3BSD and GNU's alike) */
            if(op==='+'&&on)b[at]=true;else if(op==='-'&&on)b[at]=false;else if(op==='=')b[at]=on;
          });
          var k=ui<2?(p.indexOf('s')>=0):(p.indexOf('t')>=0&&ui===2);
          if(ui<2||p.indexOf('t')>=0||op==='='){if(op==='+'&&k)sp[ui]=true;else if(op==='-'&&k)sp[ui]=false;else if(op==='='&&ui<2)sp[ui]=k}
        });
      });
    }
  }
  return t+b.map(function(on,i){
    var c=on?'rwx'.charAt(i%3):'-';
    if(i===2&&sp[0])c=on?'s':'S';else if(i===5&&sp[1])c=on?'s':'S';else if(i===8&&sp[2])c=on?'t':'T';
    return c;
  }).join('');
}

var POSIXCL={alpha:'A-Za-z',digit:'0-9',alnum:'0-9A-Za-z',upper:'A-Z',lower:'a-z',space:' \\t\\n\\r\\f\\v',blank:' \\t',punct:'!-\\/:-@\\[-`{-~',print:' -~',graph:'!-~',cntrl:'\\x00-\\x1f\\x7f',xdigit:'0-9A-Fa-f'};
var GREPLONG=['basic-regexp:0G','extended-regexp:0E','fixed-regexp:0F','fixed-strings:0F','perl-regexp:0P','after-context:1A','before-context:1B','binary-files:1binary-files','byte-offset:0b','context:1C',
  'color:2color','colour:2color','count:0c','devices:1D','directories:1d','exclude:1exclude','exclude-from:1exclude-from','exclude-dir:1exclude-dir','file:1f','files-with-matches:0l','files-without-match:0L',
  'group-separator:1group','help:0help','include:1include','ignore-case:0i','no-ignore-case:0no-ignore-case','initial-tab:0T','label:1label','line-buffered:0line-buffered','line-number:0n','line-regexp:0x',
  'max-count:1m','no-filename:0h','no-group-separator:0group','no-messages:0s','null:0Z','null-data:0z','only-matching:0o','quiet:0q','recursive:0r','dereference-recursive:0R','regexp:1e','invert-match:0v',
  'silent:0q','text:0a','binary:0U','unix-byte-offsets:0u','version:0V','with-filename:0H','word-regexp:0w']; /* grep 3.11's long_options, in its order: name, no/required/optional argument, what it stands for */
function grepLong(x){return longOpt(GREPLONG,x)}
var GREPHELP=["Usage: grep [OPTION]... PATTERNS [FILE]...", "Search for PATTERNS in each FILE.", "Example: grep -i 'hello world' menu.h main.c", "PATTERNS can contain multiple patterns separated by newlines.", "", "Pattern selection and interpretation:", "  -E, --extended-regexp     PATTERNS are extended regular expressions", "  -F, --fixed-strings       PATTERNS are strings", "  -G, --basic-regexp        PATTERNS are basic regular expressions", "  -P, --perl-regexp         PATTERNS are Perl regular expressions", "  -e, --regexp=PATTERNS     use PATTERNS for matching", "  -f, --file=FILE           take PATTERNS from FILE", "  -i, --ignore-case         ignore case distinctions in patterns and data", "      --no-ignore-case      do not ignore case distinctions (default)", "  -w, --word-regexp         match only whole words", "  -x, --line-regexp         match only whole lines", "  -z, --null-data           a data line ends in 0 byte, not newline", "", "Miscellaneous:", "  -s, --no-messages         suppress error messages", "  -v, --invert-match        select non-matching lines", "  -V, --version             display version information and exit", "      --help                display this help text and exit", "", "Output control:", "  -m, --max-count=NUM       stop after NUM selected lines", "  -b, --byte-offset         print the byte offset with output lines", "  -n, --line-number         print line number with output lines", "      --line-buffered       flush output on every line", "  -H, --with-filename       print file name with output lines", "  -h, --no-filename         suppress the file name prefix on output", "      --label=LABEL         use LABEL as the standard input file name prefix", "  -o, --only-matching       show only nonempty parts of lines that match", "  -q, --quiet, --silent     suppress all normal output", "      --binary-files=TYPE   assume that binary files are TYPE;", "                            TYPE is 'binary', 'text', or 'without-match'", "  -a, --text                equivalent to --binary-files=text", "  -I                        equivalent to --binary-files=without-match", "  -d, --directories=ACTION  how to handle directories;", "                            ACTION is 'read', 'recurse', or 'skip'", "  -D, --devices=ACTION      how to handle devices, FIFOs and sockets;", "                            ACTION is 'read' or 'skip'", "  -r, --recursive           like --directories=recurse", "  -R, --dereference-recursive  likewise, but follow all symlinks", "      --include=GLOB        search only files that match GLOB (a file pattern)", "      --exclude=GLOB        skip files that match GLOB", "      --exclude-from=FILE   skip files that match any file pattern from FILE", "      --exclude-dir=GLOB    skip directories that match GLOB", "  -L, --files-without-match  print only names of FILEs with no selected lines", "  -l, --files-with-matches  print only names of FILEs with selected lines", "  -c, --count               print only a count of selected lines per FILE", "  -T, --initial-tab         make tabs line up (if needed)", "  -Z, --null                print 0 byte after FILE name", "", "Context control:", "  -B, --before-context=NUM  print NUM lines of leading context", "  -A, --after-context=NUM   print NUM lines of trailing context", "  -C, --context=NUM         print NUM lines of output context", "  -NUM                      same as --context=NUM", "      --group-separator=SEP  print SEP on line between matches with context", "      --no-group-separator  do not print separator for matches with context", "      --color[=WHEN],", "      --colour[=WHEN]       use markers to highlight the matching strings;", "                            WHEN is 'always', 'never', or 'auto'", "  -U, --binary              do not strip CR characters at EOL (MSDOS/Windows)", "", "When FILE is '-', read standard input.  With no FILE, read '.' if", "recursive, '-' otherwise.  With fewer than two FILEs, assume -h.", "Exit status is 0 if any line is selected, 1 otherwise;", "if any error occurs and -q is not given, the exit status is 2.", "", "Report bugs to: bug-grep@gnu.org", "GNU grep home page: <https://www.gnu.org/software/grep/>", "General help using GNU software: <https://www.gnu.org/gethelp/>"]; /* grep 3.11's usage(EXIT_SUCCESS), as trixie's prints it */
function longOpt(LONG,x){ /* glibc's getopt_long on a --word: the option (the whole name, or a prefix of only one, or of several that are the same), or null with what is wrong in .err.
                            LONG: the program's long_options in its order, 'name:arg:key' (arg 0 none, 1 required, 2 optional; key its letter, or a word of its own) */
  var eq=x.indexOf('='),nm=x.slice(2,eq<0?undefined:eq),T=LONG.map(function(s){var k=s.indexOf(':');return {name:s.slice(0,k),arg:+s.charAt(k+1),val:s.slice(k+2)}});
  var hit=T.filter(function(o){return o.name===nm})[0],P0=T.filter(function(o){return o.name.indexOf(nm)===0});
  if(!hit&&P0.length){hit=P0[0];var amb=P0.filter(function(o){return o.arg!==hit.arg||o.val!==hit.val});
    if(amb.length)return {err:"option '"+x+"' is ambiguous; possibilities:"+[hit].concat(amb).map(function(o){return " '--"+o.name+"'"}).join('')}}
  return hit?{name:hit.name,arg:hit.arg,val:hit.val,v:eq<0?undefined:x.slice(eq+1)}:null;
}
function gnuOpts(me,w,S,LONG,st){ /* glibc's getopt_long as a GNU program (coreutils) reads its words: options anywhere before --, letters together in one word,
                                     a value joined to its letter or the next word, a --name or a prefix of only one, its value after = or (required) the next word.
                                     S: the program's letters, : after one that takes a value. {fl: the letters of the options that take none, v: {key: [values]},
                                     ops: the operands}, or null once it has said what is wrong, with the status st */
  var fl='',v={},ops=[],first=S.charAt(0)==='+'; /* +: the options end at the first operand (POSIXLY_CORRECT's way) */
  if(first)S=S.slice(1);
  function no(m){P.tryHelp(me,m,st);return null}
  function val(k,x){(v[k]=v[k]||[]).push(x)}
  for(var i=0;i<w.length;i++){
    var x=w[i];
    if(x==='--'){ops=ops.concat(w.slice(i+1));break}
    if(x.charAt(0)!=='-'||x==='-'){if(first){ops=ops.concat(w.slice(i));break}ops.push(x);continue}
    if(x.charAt(1)==='-'){
      var m=longOpt(LONG,x);
      if(!m)return no("unrecognized option '"+x+"'");
      if(m.err)return no(m.err);
      if(!m.arg&&m.v!==undefined)return no("option '--"+m.name+"' doesn't allow an argument");
      if(m.arg===1&&m.v===undefined){if(i+1>=w.length)return no("option '--"+m.name+"' requires an argument");m.v=w[++i]}
      if(m.v!==undefined)val(m.val,m.v);else if(m.val.length===1)fl+=m.val;else val(m.val,true);
      continue;
    }
    for(var j=1;j<x.length;j++){
      var c=x.charAt(j),k=c===':'?-1:S.indexOf(c);
      if(k<0)return no("invalid option -- '"+c+"'");
      if(S.charAt(k+1)!==':'){fl+=c;continue}
      var y=j+1<x.length?x.slice(j+1):w[++i];
      if(y===undefined)return no("option requires an argument -- '"+c+"'");
      val(c,y);break;
    }
  }
  return {fl:fl,v:v,ops:ops,files:ops.filter(function(x){return x!=='-'})}; /* files: - (standard input) left out, as operands() leaves it */
}
function grepOpts(w,quiet){ /* grep's words as it reads them: its option letters, its patterns (GNU's -e and -f; else the first word of rest) and its files. null: it has said what is wrong (quiet: said nothing) */
  var fl=flags(w),rest=w.filter(function(x){return x.charAt(0)!=='-'||x==='-'&&P.profile.bash}),pats=null,max=-1,ctx={A:-1,B:-1,C:-1},gsep='--'; /* GNU's - : its input. ctx: -A, -B and -C (or -NUM), -1 when not given; gsep: what goes between groups of lines */
  if(P.profile.bash){ /* GNU's getopt: options anywhere before --; -e PATTERNS and -f FILE, as often as you like, and then every other word is a file */
    fl='';rest=[];var help=false,col=null,label=null;
    var no=function(t){if(quiet)return;P.typeLine('grep: '+t,'err');P.typeLine('Usage: grep [OPTION]... PATTERNS [FILE]...','err');P.typeLine("Try 'grep --help' for more information.",'err');P.queue(function(){P.status(2)})};
    var bad=function(v){if(!quiet){P.typeLine('grep: '+v+': invalid context length argument','err');P.queue(function(){P.status(2)})}};
    var add=function(c,v){
      if(c==='e'){pats=(pats||[]).concat(v.split('\n'));return true}
      if(/[ABC]/.test(c)){ /* context_length_arg: a decimal number (strtoimax's spaces and sign before it) and no more, not below 0; one too big for intmax_t is as good as the largest */
        if(!/^[ \t\n\v\f\r]*[-+]?\d+$/.test(v)||/^[ \t\n\v\f\r]*-0*[1-9]/.test(v)){bad(v);return false}
        ctx[c]=parseInt(v,10);return true}
      if(c==='m'){if(!/^\s*[-+]?\d+$/.test(v)){if(!quiet){P.typeLine('grep: invalid max count','err');P.queue(function(){P.status(2)})}return false}max=+v;return true} /* -m NUM: GNU's, a negative one is no limit */
      var n=P.find(v);
      if(!n||n.type==='d'||n.prot||!P.may(n,'r')){if(!quiet){P.typeLine('grep: '+v+': '+(!n?P.why(v,true):n.type==='d'?'Is a directory':'Permission denied'),'err');P.queue(function(){P.status(2)})}return false}
      pats=(pats||[]).concat(P.text(n)); /* -f: a pattern a line; an empty file, none, which nothing matches */
      return true;
    };
    for(var i=0;i<w.length;i++){
      var x=w[i],m=/^--./.test(x)?grepLong(x):null;
      if(x==='--'){rest=rest.concat(w.slice(i+1));break}
      if(m&&m.err){no(m.err);return null}
      if(m&&/^([ABCefm]|group)$/.test(m.val)){ /* --group-separator=SEP, and --no-group-separator for none */
        if(!m.arg){if(m.v!==undefined){no("option '--"+m.name+"' doesn't allow an argument");return null}gsep=null;continue}
        var v=m.v!==undefined?m.v:w[++i];if(v===undefined){no("option '--"+m.name+"' requires an argument");return null}
        if(m.val==='group')gsep=v;else if(!add(m.val,v))return null;
        continue;
      }
      if(/^--./.test(x)&&!m){no("unrecognized option '"+x+"'");return null}
      if(m){ /* the rest of the long options: a letter's flag; a value taken (the next word when it is not after =), not used here */
        if(!m.arg&&m.v!==undefined){no("option '--"+m.name+"' doesn't allow an argument");return null}
        if(m.val==='help'||m.val==='color'&&m.v!==undefined&&!/^(always|yes|force|never|no|none|auto|tty|if-tty)$/i.test(m.v))help=true; /* --help, or a --color=WHEN it does not know: show_help, once all the options are read */
        if(m.val==='color')col=m.v===undefined?'auto':m.v; /* --color alone: auto */
        if(m.arg===1&&m.v===undefined&&++i>=w.length){no("option '--"+m.name+"' requires an argument");return null}
        if(m.val==='label')label=m.v!==undefined?m.v:w[i];
        if(!m.arg&&m.val.length===1)fl+=m.val;
        continue;
      }
      if(/^-[^-]/.test(x)){
        for(var j=1,dig='';j<x.length;j++){
          var c=x.charAt(j);
          if(/\d/.test(c)){ /* -NUM, the digits together in one word: -C NUM; leading zeros dropped, and too many said with ... after them */
            if(dig==='0')dig='';
            if(dig.length===21){bad(dig+'...');return null}
            dig+=c;ctx.C=parseInt(dig,10);continue}
          dig='';
          if(!/[abcdefhilmnoqrsuvwxyzABCDEFGHILPRTUVXZ]/.test(c)){no("invalid option -- '"+c+"'");return null} /* grep 3.11's short options */
          if(/[dDX]/.test(c)){if(j+1>=x.length&&++i>=w.length){no("option requires an argument -- '"+c+"'");return null}break} /* a value it takes, not used here */
          if(!/[efmABC]/.test(c)){fl+=c==='y'?'i':c;continue} /* -y: the old name of -i */
          var val=j+1<x.length?x.slice(j+1):w[++i];
          if(val===undefined){no("option requires an argument -- '"+c+"'");return null}
          if(!add(c,val))return null;
          break;
        }
        continue;
      }
      rest.push(x);
    }
    if(pats)rest.unshift(null); /* the files are all the words */
    if(help){if(!quiet){P.say(GREPHELP);P.queue(function(){P.status(0)})}return null} /* usage(EXIT_SUCCESS): the whole of --help, status 0 */
  }
  return {fl:fl,rest:rest,pats:pats,max:max,A:ctx.A<0?ctx.C:ctx.A,B:ctx.B<0?ctx.C:ctx.B,sep:gsep,color:col,label:label}; /* -A and -B before -C, whichever came first */
}
function sgrGlass(s){ /* SGR codes as the VT220 shows them on the glass: bold (1), underline (4) and reverse (7), as the machine's .k1, .k4 and .k2 (together, kMark);
                         no colours, so 31 or 35 alone show nothing; ESC [ K (erase to the end of the line) leaves nothing to see before the text */
  var o='',on='z',b=0,u=0,r=0;
  String(s).replace(/\u001b\[([0-9;]*)([A-Za-z])|[^\u001b]+|\u001b/g,function(x,p,f){
    if(f===undefined){var k=P.kMark(b,u,r,0)||'z';if(k!==on){o+='\u0005'+k;on=k}o+=x;return ''}
    if(f==='m')(p===''?['0']:p.split(';')).forEach(function(n){n=+n;if(!n)b=u=r=0;else if(n===1)b=1;else if(n===4)u=1;else if(n===7)r=1;else if(n===22)b=0;else if(n===24)u=0;else if(n===27)r=0});
    return '';
  });
  return on==='z'?o:o+'\u0005z';
}
function grepColors(w){ /* grep 3.11's --color=WHEN: always (yes, force), never (no, none), or auto (tty, if-tty, or no WHEN) when TERM is set and not dumb and
                          the output is the terminal. Its colours: the defaults, GREP_COLOR's (only digits and ;) for ms and mc, which warns that it
                          is deprecated when it is still in use once GREP_COLORS has been read (parse_grep_colors: name=value pairs apart by :, a value
                          only digits and ;, a name it does not know passed over, and the rest left at the first thing out of place). null: none */
  var on=!w||/^(never|no|none)$/i.test(w)?0:/^(always|yes|force)$/i.test(w)?1:2;
  if(on===2)on=P.env.TERM&&P.env.TERM!=='dumb'&&!P.piped()?1:0;
  if(!on)return null;
  var C={ms:'01;31',mc:'01;31',sl:'',cx:'',fn:'35',ln:'32',bn:'32',se:'36',rv:false,ne:false,glass:!P.piped()},old=P.env.GREP_COLOR,from={};
  if(old&&/^[;0-9]+$/.test(old)){C.ms=C.mc=old;from.ms=from.mc=true}
  var g=P.env.GREP_COLORS||'',name='',val=null;
  function cap(){
    if(/^(ms|mc|sl|cx|fn|ln|bn|se|mt)$/.test(name)&&val!==null){C[name==='mt'?'ms':name]=val;from[name==='mt'?'ms':name]=false}
    if(name==='mt'){C.mc=C.ms;from.mc=from.ms}else if(name==='rv')C.rv=true;else if(name==='ne')C.ne=true;
  }
  for(var i=0;g&&i<=g.length;i++){var c=g.charAt(i);
    if(i===g.length||c===':'){cap();name='';val=null;continue}
    if(c==='='){if(name===''||val!==null)break;val='';continue}
    if(val===null)name+=c;else if(/[;0-9]/.test(c))val+=c;else break;
  }
  if(from.ms||from.mc)P.typeLine("grep: warning: GREP_COLOR='"+old+"' is deprecated; use GREP_COLORS='mt="+old+"'",'err');
  return C;
}
function ereBre(p){ /* GNU's -E: an extended expression as the same thing in GNU's basic syntax, which greSrc reads: ( ) | + ? { } are the
                      operators and \( \) \| \+ \? \{ \} the characters themselves, the other way round from the basic ones; [ ] as it is */
  var o='';
  for(var i=0;i<p.length;i++){
    var c=p.charAt(i);
    if(c==='['){var j=i+1;if(p.charAt(j)==='^')j++;if(p.charAt(j)===']')j++;
      for(;j<p.length&&p.charAt(j)!==']';j++)if(p.charAt(j)==='['&&/^\[[:.=]/.test(p.slice(j))){var e=p.indexOf(p.charAt(j+1)+']',j+2);if(e>0)j=e+1}
      o+=p.slice(i,j+1);i=j;continue}
    if(c==='\\'){var n=p.charAt(++i);o+=/[()|+?{}]/.test(n)?n:'\\'+n;continue}
    if(c==='{'&&!/^\{\d*,?\d*\}/.test(p.slice(i))){o+='{';continue} /* not a count: GNU's takes it as the character */
    o+=/[()|+?{}]/.test(c)?'\\'+c:c;
  }
  return o;
}
function grepRe(o,lit){ /* the pattern those words give (pieces: its patterns' sources, one by one), or what is wrong with it thrown */
  var gnu=P.profile.bash,fl=o.fl,pats=o.pats,one=function(p){return gnu&&/F/.test(fl)?p.replace(/[\\^$.*+?()[\]{}|\/]/g,'\\$&'):greSrc(gnu&&/E/.test(fl)?ereBre(p):p,gnu,gnu||P.profile.sysv,lit)}; /* GNU's -F: the pattern as it is */
  var off=0; /* each -e's groups: \1 in the second pattern is its own first group, after the first pattern's */
  var pieces=pats?pats.map(function(p){var r=reShift(one(p),off);off+=r.n;return r.s}):[one(o.rest[0])];
  var re=P.safeRe(pats?(pieces.length?pieces.map(function(x){return '(?:'+x+')'}).join('|'):'(?!)'):pieces[0],/i/.test(fl)?'i':''); /* several: any of them */
  re.pieces=pieces;
  return re;
}
var BREF=/\(\?:\\[1-9]\d*\)/; /* a backreference, as greSrc and reShift write it */
function grepSet(o){ /* GNU's two matchers, where they differ. re: which lines (its DFA's reading); also: with a backreference, glibc's regex must agree; out: what -o prints is glibc's */
  var re=grepRe(o,false),lre=null;
  if(P.profile.bash&&!/F/.test(o.fl)){try{lre=grepRe(o,true)}catch(e){lre=null}if(lre&&lre.source===re.source)lre=null}
  return {re:re,also:lre&&BREF.test(re.source)?lre:null,out:lre||re};
}
function splitTop(s){ /* a RegExp source's alternatives, at its top level */
  var out=[],d=0,cur='';
  for(var i=0;i<s.length;i++){
    var c=s.charAt(i);
    if(c==='\\'){cur+=c+s.charAt(++i);continue}
    if(c==='['){var j=i+1;for(;j<s.length&&s.charAt(j)!==']';j++)if(s.charAt(j)==='\\')j++;cur+=s.slice(i,j+1);i=j;continue}
    if(c==='(')d++;else if(c===')')d--;
    else if(c==='|'&&!d){out.push(cur);cur='';continue}
    cur+=c;
  }
  out.push(cur);
  return out;
}
function grepAlts(re){ /* -o prints the longest of the alternatives that match where the match starts (POSIX's leftmost-longest), not the first of them: each alternative, to look for from there. With a
                          backreference the groups keep their numbers, so the others stay in place, failing at once; too many, and it is the first as before */
  var A=[];re.pieces.forEach(function(x){A=A.concat(splitTop(x))});
  if(A.length<2)return null;
  var f=re.flags.replace(/[gy]/g,'')+'g';
  if(!BREF.test(re.source))return A.length>200?null:A.map(function(a){return P.safeRe(a,f)});
  return A.length>16?null:A.map(function(a,k){return P.safeRe(A.map(function(b,i){return i===k?b:'(?!)'+b}).join('|'),f)});
}
function irixIll(w){ /* SVR3's grep.c, as IRIX 4.0.5's grep(1) lists: getopt(argc, argv, "blcnsvi"); each other letter before the pattern
                       is libc's "illegal option", and then grep gives its usage line and status 2. The letters it does not know */
  var o=[];
  if(P.profile.irix)for(var i=0;i<w.length&&w[i]!=='--'&&/^-./.test(w[i]);i++)for(var j=1;j<w[i].length;j++)if('blcnsvi'.indexOf(w[i].charAt(j))<0)o.push(w[i].charAt(j));
  return o;
}
P.grepPlan=function(w){ /* for the shell, which works out what a grep in a pipe lets through: its letters, files and which lines, as grep itself reads them; null where grep would only complain */
  var o=irixIll(w).length?null:grepOpts(w,true);
  if(!o||!o.rest.length)return null;
  try{var g=grepSet(o);return {re:g.re,test:function(l){return g.re.test(l)&&(!g.also||g.also.test(l))},fl:o.fl,files:o.rest.slice(1),ctx:o.A>=0||o.B>=0}}catch(e){return null}
};
function reShift(src,off){ /* a RegExp source's backreferences moved on by off groups, and how many groups it has */
  var o='',n=0,cl=false;
  for(var i=0;i<src.length;i++){
    var c=src.charAt(i);
    if(c==='\\'){var m=!cl&&/^[1-9]\d*/.exec(src.slice(i+1));if(m){o+='\\'+(+m[0]+off);i+=m[0].length}else{o+=src.substr(i,2);i++}continue}
    if(cl){if(c===']')cl=false}else if(c==='[')cl=true;else if(c==='('&&src.charAt(i+1)!=='?')n++;
    o+=c;
  }
  return {s:o,n:n};
}
function greSrc(p,gnu,iv,lit){ /* grep's pattern, a basic regular expression, as a RegExp's source; a bad one is thrown. V7's and 4.3BSD's: . * [ ] \( \) \1,
  ^ only first and $ only last (else themselves), * first is itself, and \c for any other c is c. System V's (iv) adds \{m,n\}; GNU's \| \+ \? \< \>
  \b \w \s and [:class:] too. + ? | ( ) { } are themselves: M-^? is the four characters cat -v shows */
  function esc(c){return c.replace(/[\\^$.*+?()[\]{}|\/-]/g,'\\$&')}
  var o='',depth=0,start=true,ng=0,open=[],done=0,atom=-1,reps=false,gs=[],hat=false,asr=null,pend=null,ini=[0],acc=[0]; /* done: the groups closed so far, a bit each for 1 to 9 (all a backreference can name). ini, acc: glibc's completed groups at the start of each open alternation, and those its earlier alternatives closed: an alternative starts from the first, and the others' come back when it ends */
  /* A: something that can be repeated; Q: a repeat, of all that the one before it repeated (a*\? is (a*)?, not JS's lazy a*?; a\?\+ is (a?)+);
     Z: what takes no characters, or begins or divides: nothing there to repeat */
  function A(t){atom=o.length;o+=t;reps=false}
  function Q(t){if(reps&&atom>=0)o=o.slice(0,atom)+'(?:'+o.slice(atom)+')';o+=t;reps=true}
  function R(t,min){ /* a repeat as GNU's takes it: of the \< \> \b \B just before it, which it leaves out if that may be no times and keeps if not; of the atom before it; or, with nothing there, itself */
    if(pend&&lit)return false; /* lit: as glibc's regex has it, which GNU's grep uses for -o and with a backreference: the repeat there is its own characters */
    if(pend){if(!min&&!pend.gone){o=o.slice(0,pend.at);pend.gone=true}asr=pend;return true}
    if(atom<0)return false;
    Q(t);return true;
  }
  function Z(t){o+=t;atom=-1;reps=false}
  for(var i=0;i<p.length;i++){
    var c=p.charAt(i),was=start,wasHat=hat,m;start=false;hat=false;pend=asr;asr=null;
    if(c==='^'&&was&&!wasHat){Z('^');start=true;hat=true;continue} /* a second ^ is itself */
    if(c==='$'&&(i===p.length-1||gnu&&/^\\[)|]/.test(p.substr(i+1,2)))){Z('$');continue}
    if(c==='*'){if(was||!(gnu?R('*',0):(Q('*'),true)))A('\\*');continue}
    if(c==='.'){A('.');continue}
    if(c==='['){
      var j=i+1,neg=false,b='',prev=null; /* prev: the item before, for GNU's range check: a character's code, or 'cl' for a [:class:] */
      if(p.charAt(j)==='^'){neg=true;j++}
      if(p.charAt(j)===']'){b+='\\]';j++;prev=93}
      for(;j<p.length&&p.charAt(j)!==']';j++){
        var ch=p.charAt(j);
        if(gnu&&ch==='['&&(m=/^\[:(\w+):\]/.exec(p.slice(j)))){if(!P.has(POSIXCL,m[1]))throw 'class';b+=POSIXCL[m[1]];j+=m[0].length-1;prev='cl';continue}
        if(gnu&&ch==='-'&&prev!==null&&j+1<p.length&&p.charAt(j+1)!==']'){ /* a range: glibc's regcomp says REG_ERANGE for a class at either end, or an end before its start */
          var nx=p.charAt(j+1);
          if(prev==='cl'||nx==='['&&/^\[:\w+:\]/.test(p.slice(j+1))||nx.charCodeAt(0)<prev)throw 'Invalid range end';
          b+='-'+(nx==='\\'||nx==='['||nx==='^'?'\\'+nx:nx);j++;prev=null;continue;
        }
        prev=ch.charCodeAt(0);
        b+=ch==='\\'||ch==='['||ch==='^'?'\\'+ch:ch;
      }
      if(j>=p.length)throw 'unmatched [';
      A('['+(neg?'^':'')+b+']');i=j;continue;
    }
    if(c!=='\\'){A(esc(c));continue}
    if(++i>=p.length)throw 'trailing backslash';
    var n=p.charAt(i);
    if(n==='('){gs.push(o.length);Z('(');depth++;start=true;open.push(++ng);ini.push(done);acc.push(0);continue}
    if(n===')'){if(!depth)throw 'unmatched )';o+=')';atom=gs.pop();reps=false;depth--;ini.pop();done|=acc.pop();var gn=open.pop();if(gn<10)done|=1<<gn;continue}
    if(n==='{'&&iv){
      if(!(m=(gnu?/^(\d*)(,?)(\d*)\\\}/:/^(\d+)(,?)(\d*)\\\}/).exec(p.slice(i+1)))||!m[1]&&!m[2])throw 'unmatched {';
      i+=m[0].length;
      if(!gnu)Q('{'+m[1]+m[2]+m[3]+'}');
      else if(was||!R('{'+(m[1]||'0')+m[2]+m[3]+'}',+m[1]))('{'+m[1]+m[2]+m[3]+'}').split('').forEach(function(x){A(esc(x))}); /* GNU's \{,2\} is 0 to 2; with nothing to repeat, the characters themselves */
      continue;
    }
    if(/[1-9]/.test(n)){if(gnu&&!(done>>+n&1))throw 'Invalid back reference';A('(?:\\'+n+')');continue} /* GNU's regcomp: only a group already closed (REG_ESUBREG); (?:) keeps a digit after it its own */
    if(gnu&&n==='|'){Z('|');start=true;acc[acc.length-1]|=done;done=ini[ini.length-1];continue}
    if(gnu&&(n==='+'||n==='?')){if(was||!R(n,n==='+'?1:0))A('\\'+n);continue} /* with nothing before it to repeat (at the start, after \( \| \< \> or \b), it is the character itself, as in GNU's */
    if(gnu&&/[<>bB]/.test(n)){ /* first in its expression, what follows has nothing to repeat; after something, a repeat next is its own */
      if(was){start=true;hat=true}else asr={at:o.length,gone:false}; /* and a ^ next is itself */
      Z(n==='<'?'\\b(?=\\w)':n==='>'?'\\b(?<=\\w)':'\\'+n);continue;
    }
    if(gnu&&/[wWsS]/.test(n)){A('\\'+n);continue}
    A(esc(n));
  }
  if(depth)throw 'unmatched (';
  return o;
}
cmd('grep','search for a pattern','grep [ -cinv ] pattern [ file ... ]',function(pr){ /* -s on all; -h at Berkeley and GNU; -q -o -F and - for GNU's */
  var gnu=pr.bash,bsd=pr.perror&&!gnu,sys5=pr.sysv;
  if(gnu)return [null,['prints the lines that match, with the file\'s name before each when there is more than one file. with no file, or when file is -, reads standard input.','',
    '-c   suppress normal output; instead print a count of matching lines for each input file.',
    '-e PATTERNS, --regexp=PATTERNS   use PATTERNS as the patterns. this option can be used multiple times; a line that matches any of them is selected. then every word that is not an option is a file.',
    '-f FILE, --file=FILE   obtain patterns from FILE, one per line. the empty file contains zero patterns, and therefore matches nothing.',
    '-F   interpret the patterns as fixed strings, not regular expressions.',
    '-h   suppress the prefixing of file names on output.',
    '-i   ignore case distinctions in patterns and input data.',
    '-n   prefix each line of output with the 1-based line number within its input file.',
    '-o   print only the matched (non-empty) parts of a matching line, with each such part on a separate output line.',
    '-q   quiet; do not write anything to standard output. exit immediately with zero status if any match is found, even if an error was detected.',
    '-s   suppress error messages about nonexistent or unreadable files.',
    '-v   invert the sense of matching, to select non-matching lines.']];
  return [bsd?'grep [ -cinvsh ] pattern [ file ... ]':'grep [ -cinvs ] pattern [ file ... ]',['prints the lines that match. -v the lines that do not, -c only how many, -n with line numbers, -i ignoring case.','',
    sys5?'-s   error messages about files that do not exist or cannot be read are suppressed.':'-s   silent mode: nothing is printed (except error messages), only the status.'].concat(bsd?[
    '-h   do not print filename headers with output lines.']:[])];
},function(a,raw,words){
  if(P.profile.v7||P.profile.bsd43){v7grep(words.slice(1),words[0]);return}
  var ill=irixIll(words.slice(1));
  if(ill.length){ill.forEach(function(c){P.typeLine(words[0]+': illegal option -- '+c,'err')});P.typeLine('Usage: grep -blcnsvi pattern file . . .','err');P.queue(function(){P.status(2)});return}
  var o=grepOpts(words.slice(1),false),re;
  if(!o)return;
  var fl=o.fl,rest=o.rest,pats=o.pats;
  var gnu=P.profile.bash,only=gnu&&/o/.test(fl); /* -o: just what matched */
  if(!rest.length){ /* no pattern: GNU's two lines and status 2 */
    if(gnu){P.typeLine('Usage: grep [OPTION]... PATTERNS [FILE]...','err');P.typeLine("Try 'grep --help' for more information.",'err');P.queue(function(){P.status(2)})}
    else if(P.profile.irix){P.typeLine('Usage: grep -blcnsvi pattern file . . .','err');P.status(2)} /* SVR3's grep.c */
    else P.typeLine('usage: '+P.man.grep.syn);
    return;
  }
  var C=gnu?grepColors(o.color):null,set; /* --color: the SGR sequences around each part of a line, or null */
  try{set=grepSet(o);re=set.re}catch(e){if(gnu&&(e==='Invalid range end'||e==='Invalid back reference')){P.typeLine('grep: '+e,'err');P.queue(function(){P.status(2)});return} /* GNU's, from regerror */P.typeLine('grep: bad pattern '+(pats?pats.join(' '):rest[0]),'err');return}
  /* the files in turn, each line with its file's name when there are more than one (and no -h). A file it cannot open: V7's grep
     says so and stops there (status 2); 4.3BSD's, System V's (IRIX) and GNU's go on, and end with status 2 all the same. -s: V7's
     and 4.3BSD's print nothing, for the status alone; System V's and GNU's leave out the messages about files. GNU's -q prints
     nothing and stops at the first match, which makes the status 0 whatever went wrong */
  var v7=!gnu&&!P.profile.csh,sys5=!gnu&&P.profile.sysv,S=/s/.test(fl);
  var quiet=gnu?/q/.test(fl):S&&!sys5,hush=S&&(gnu||sys5),F=rest.slice(1),many=F.length>1&&!((gnu||P.profile.perror)&&/h/.test(fl)),total=0,bad=false;
  if(gnu&&/[xw]/.test(fl)){ /* -x: the whole line; -w: with no word character either side */
    var wrap=function(r){return r&&P.safeRe(/x/.test(fl)?'^(?:'+r.source+')$':'(?<![A-Za-z0-9_])(?:'+r.source+')(?![A-Za-z0-9_])',r.flags)};
    var pcs=re.pieces;set={re:wrap(set.re),also:wrap(set.also),out:wrap(set.out)};re=set.re;re.pieces=pcs.map(function(x){return wrap({source:x,flags:''}).source});set.out.pieces=re.pieces;
  }
  var max=gnu?o.max:-1,names=gnu&&/[lL]/.test(fl)?(/l/.test(fl)?'l':'L'):''; /* -m NUM: no more than that a file; -l, -L: only the names of the files that have one, or none */
  if(names)many=false;
  if(gnu&&/H/.test(fl))many=true;
  if(gnu&&/[rR]/.test(fl)){ /* GNU's -r and -R: each folder named (the working directory when none is, its files then named without ./) searched
                               through in its directory's order; -r follows a symbolic link only when it is named, -R everywhere */
    var deref=/R/.test(fl),none=!F.length,EX=[],dirs=false;
    (none?['.']:F).forEach(function(x){
      var nd=x==='-'?null:P.find(P.fold(x));
      if(!nd||nd.type!=='d'){EX.push(x);return}
      dirs=true;
      (function walk(d,path){
        if(d.prot||!P.may(d,'r')){EX.push(path);return} /* the loop below says Permission denied */
        P.diskNames(d).forEach(function(k){
          if(k==='.'||k==='..')return;
          var c=d.kids[k];if(!c)return;
          var p=(none&&path==='.'?'':path.replace(/\/+$/,'')+'/')+k;
          if(c.type==='l'&&!deref)return;
          var t=c.type==='l'?P.find(p):c;
          if(!t)return;
          if(t.type==='d')walk(t,p);else if(!t.dev)EX.push(p);
        });
      })(nd,x);
    });
    F=EX;if(dirs&&!/h/.test(fl))many=true;
    if(!F.length){P.status(1);return} /* nothing to read in the folders: no match */
  }
  var all=only||C?P.safeRe(set.out.source,re.flags+'g'):null,alts=(only||C)&&gnu?grepAlts(set.out):null,also=set.also,v=/v/.test(fl),num=/n/.test(fl),cnt=/c/.test(fl); /* all: each line's exec runs to its null, which leaves lastIndex at 0 for the next */
  /* GNU's context (-A, -B, -C): the lines after and before each selected one, with - where : would be; -- (or --group-separator's)
     between groups that do not touch, in a file or from one file to the next, once there is any -A, -B or -C, even of 0. After
     -m's last line its lines after are printed all the same, matching or not. Not with -c, -l, -L or -q. -b: the byte offset of
     the line, or with -o of the part (grep.c 3.11: prtext, prpending, print_line_head) */
  var ctx=gnu&&!cnt&&!names&&!quiet&&(o.A>=0||o.B>=0),after=ctx?Math.max(o.A,0):0,before=ctx?Math.max(o.B,0):0,byt=gnu&&/b/.test(fl),used=false;
  function u8(s){var n=0;for(var i=0;i<s.length;i++){var c=s.charCodeAt(i);if(c<128)n++;else if(c<2048)n+=2;else if(c>=0xd800&&c<0xdc00&&/[\udc00-\udfff]/.test(s.charAt(i+1))){n+=4;i++}else n+=3}return n}
  function scan(L,name){
    var hits=[],n=0,pre=name!==undefined&&many?name:null,last=-1,pend=0,off=0,offs=[];
    if(byt)for(var k=0;k<L.length;k++){offs.push(off);off+=u8(L[k])+1}
    function head(i,sep,at){var s=sg(C&&C.se,sep);return (pre!==null?sg(C&&C.fn,pre)+s:'')+(num?sg(C&&C.ln,String(i+1))+s:'')+(byt?sg(C&&C.bn,String(offs[i]+(at?u8(L[i].slice(0,at)):0)))+s:'')}
    function ctxLine(i){if(!only)hits.push(head(i,'-')+paint(L[i],false));else if(v)parts(i,'-')} /* -o: a line about it prints its matching parts only where they are what -v leaves out */
    function paint(l,sel){ /* prline: with --color, the matching parts of a line that matches (a selected one, or with -v one about it) in ms or mc, and the rest
                              in sl or cx (rv: the other way round with -v) */
      if(!C)return l;
      var lc=sel!==(v&&C.rv)?C.sl:C.cx,mc=sel?C.ms:C.mc,o='',cur=0;
      if(sel!==v&&mc)spans(l).forEach(function(p){o+=sgOn(lc)+l.slice(cur,p[0])+sg(mc,l.substr(p[0],p[1]));cur=p[0]+p[1]}); /* print_line_middle */
      if(lc){var e=l.length-(/\r$/.test(l)?1:0);if(e>cur){o+=sg(lc,l.slice(cur,e));cur=e}} /* print_line_tail: up to a CR before the newline */
      return o+l.slice(cur);
    }
    function parts(i,sep){var l=L[i];spans(l).forEach(function(p){hits.push(head(i,sep,p[0])+sg(C&&(sep===':'?C.ms:C.mc),l.substr(p[0],p[1])))})} /* -o: each matching part of line i on its own line */
    function spans(l){ /* the parts of l that match, [start, length]: each the leftmost from where the last ended, and the longest there; an empty one is not one */
      var ovf=false,S=[];
      if(alts){ /* each alternative's next match from where the last one printed ended, looked for again only once that is passed: the leftmost start, and the longest there */
        for(var pos=0,nx=alts.map(function(){return -1}),ln=[];pos<=l.length&&!ovf;){
          var st=Infinity,len=0;
          for(var k=0;k<alts.length;k++){
            if(nx[k]<pos){alts[k].lastIndex=pos;var x=alts[k].exec(l);if(alts[k].overflow)ovf=true;nx[k]=x?x.index:Infinity;ln[k]=x?x[0].length:0;alts[k].lastIndex=0}
            if(nx[k]<st){st=nx[k];len=ln[k]}else if(nx[k]===st&&ln[k]>len)len=ln[k];
          }
          if(st===Infinity)break;
          if(!len){pos=st+1;continue} /* an empty one is not printed */
          S.push([st,len]);pos=st+len;
        }
      }
      else for(var m;(m=all.exec(l));){if(!m[0]){all.lastIndex++;continue}S.push([m.index,m[0].length])} /* an empty one is not printed. exec's null leaves lastIndex at 0 */
      if((all.overflow||ovf)&&gnu)dead=true;
      return S;
    }
    for(var i=0;i<L.length&&n!==max&&!dead;i++){
      var l=L[i];
      var hit=re.test(l)&&(!also||also.test(l));
      if((re.overflow||also&&also.overflow)&&gnu){dead=true;break}
      if(hit===v){if(pend&&last===i){ctxLine(i);last++;pend--}continue}
      n++;
      if(quiet&&gnu||names)break;
      var from=Math.max(last<0?0:last,i-before);
      if(ctx&&used&&from!==last&&o.sep!==null)hits.push(sg(C&&C.se,o.sep));
      for(;from<i;from++)ctxLine(from);
      last=i+1;pend=after;used=true;
      if(!only){hits.push(head(i,':')+paint(l,true));continue}
      if(v)continue; /* -v -o: the lines that do not match have no matching part to print */
      parts(i,':');
      if(dead)break;
    }
    for(;pend&&!dead&&last<L.length;last++,pend--)ctxLine(last); /* after -m's last */
    total+=n;
    if(names){if(!quiet&&!n===(names==='L'))P.typeLine(vt(sg(C&&C.fn,name===undefined?'(standard input)':name)))}
    else if(!quiet&&!(dead&&cnt)){if(cnt)P.typeLine(vt((pre!==null?sg(C&&C.fn,pre)+sg(C&&C.se,':'):'')+n));else P.say(C&&C.glass?hits.map(vt):hits)}
    if(dead){P.typeLine('grep: memory exhausted','err');stop=true} /* the matcher's budget spent (regexec's REG_ESPACE): GNU's xalloc_die, after what it has printed */
    return n;
  }
  function sgOn(c){return c?'\u001b['+c+'m'+(C.ne?'':'\u001b[K'):''} /* sgr_start, "\33[%sm\33[K" (ne: without the \33[K) */
  function sg(c,t){return c?sgOn(c)+t+(C.ne?'\u001b[m':'\u001b[m\u001b[K'):t} /* t in colour c, then sgr_end */
  function vt(s){return C&&C.glass?sgrGlass(s):s} /* to the terminal: as it shows the codes */
  var stop=false,dead=false,lab=o.label!==null&&o.label!==undefined?o.label:'(standard input)'; /* --label: standard input's name */
  if(!F.length){P.input([],function(L){var n=scan(L,lab);if(dead)P.queue(function(){P.status(2)});else P.status(n?0:1)});return}
  F.forEach(function(x){P.queue(function(){ /* in turn: GNU's - may wait for the keyboard */
    if(stop)return;
    if(gnu&&x==='-'){P.input([],function(L){if(scan(L,lab)&&quiet)stop=true});return}
    var fx=P.fold(x),nd=P.unread(P.find(fx));
    if(!nd||nd.type==='d'||nd.prot){if(!hush)P.input([fx],function(){});bad=true;if(v7)stop=true;return}
    if(scan(P.text(nd),x)&&quiet&&gnu)stop=true;
  })});
  P.queue(function(){P.status(dead||bad&&!(gnu&&quiet&&total)?2:total?0:1)}); /* after its messages, which would make it 1 */
},function(p){return p.v7||p.bsd43||p.bash}); /* V7's grep has a -h of its own, and 4.3BSD's /usr/ucb/grep says it does not know it; GNU's prints its own --help */
function v7grep(w,w0){ /* V7's grep.c: one flag a word (its second character), -y -h -s -v -b -l -c -n and -e; no pattern, status 2 and nothing said.
                     4.3BSD's /bin/grep is the same program, with -i for -y and -w for whole words, and a file it cannot open perror()'d and passed by (status 2);
                     /usr/ucb/grep, which a path finds first, says the same, but reads its flags as below. Which of the two runs is the file the
                     word names (real 4.3BSD under simh: grep -A2 5 n said grep: unknown flag twice and went on; /bin/grep, ./grep in /bin, or grep
                     with /bin first in path said it once, status 2; so did a copy of /bin/grep, which cp leaves the same size) */
  var i=0,fl={},re,bsd=P.profile.bsd43,ucb=bsd&&!P.isProg(P.ranFrom(w0||'grep'),'/bin/grep');
  function st(n){P.queue(function(){P.status(n)})}
  for(;i<w.length&&w[i].charAt(0)==='-';i++){
    if(ucb){ /* ucb/grep.c, which the path finds first: every letter of the word in turn; one it does not know (-h among them) is said and
                passed over (real 4.3BSD under simh: grep -h red d d said grep: unknown flag, then the lines with d: before each) */
      var cs=w[i].slice(1),ee=false;
      for(var j=0;j<cs.length;j++){var cj=cs.charAt(j);if(cj==='e'){ee=true;break}if('vbiylcwsn'.indexOf(cj)<0){P.typeLine('grep: unknown flag','err');continue}fl[cj==='i'?'y':cj]=true}
      if(ee){i++;break}
      continue;
    }
    var c=w[i].charAt(1);
    if(c==='e'){i++;break}
    if(!c||(bsd?'iwyhsvblcn':'yhsvblcn').indexOf(c)<0){P.typeLine('grep: unknown flag','err');st(2);return} /* errexit */
    fl[c==='i'?'y':c]=true;
  }
  if(i>=w.length){st(2);return}
  var pat=w[i],F=w.slice(i+1),nfile=F.length;
  if(fl.y&&!ucb){ /* each small letter outside [ ] becomes [Xx] (real 4.3BSD: /bin/grep -i B found ABC and not abc) */
    var y='';
    for(var k=0;k<pat.length;){
      var ch=pat.charAt(k);
      if(ch==='\\'){y+=ch;k++;if(k<pat.length)y+=pat.charAt(k++)}
      else if(ch==='['){while(k<pat.length&&pat.charAt(k)!==']')y+=pat.charAt(k++)}
      else if(/[a-z]/.test(ch)){y+='['+ch.toUpperCase()+ch+']';k++}
      else{y+=ch;k++}
    }
    pat=y;
  }
  try{re=grepSet({fl:'',rest:[pat],pats:null}).re}catch(e){P.typeLine('grep: RE error','err');st(2);return}
  if(fl.y&&ucb)re=P.safeRe(re.source,re.flags.replace('i','')+'i'); /* /usr/ucb/grep, first along the path: -i folds the case of the line and the pattern alike */
  if(fl.w)re=P.safeRe('(?<![A-Za-z0-9_])(?:'+re.source+')(?![A-Za-z0-9_])',re.flags); /* -w: CBRC before the pattern and CLET after it, a letter, digit or _ on neither side */
  var succ=false,dead=false;
  function scan(L,name){ /* execute(): each line; succeed() for each one that matches (or not, with -v) */
    var tln=0,off=0,O=[],end=L.open?L.length-1:L.length; /* a last line with no newline: getc() meets EOF before its \n, and execute() returns without trying it */
    for(var j=0;j<end;j++){
      var l=L[j];off+=l.length+1;
      if(re.test(l)===!!fl.v)continue;
      succ=true;
      if(fl.s)continue;
      if(fl.c){tln++;continue}
      if(fl.l){O.push(String(name));break}
      O.push((nfile>1&&!fl.h?name+':':'')+(fl.b?Math.floor((off-1)/512)+':':'')+(fl.n?(j+1)+':':'')+l);
    }
    if(fl.c)O.push((nfile>1?name+':':'')+tln);
    P.say(O);
  }
  if(!nfile){if(fl.l){st(1);return}P.input([],function(L){scan(L,null);P.status(succ?0:1)});return}
  F.forEach(function(x){P.queue(function(){
    if(dead)return;
    var n=P.unread(P.find(x));
    if(!n||n.prot){if(bsd){P.typeLine(x+': '+(n?'Permission denied':P.why(x)),'err');bad=true;if(fl.c)P.say([(nfile>1?x+':':'')+0]);return}P.typeLine("grep: can't open "+x,'err');dead=true;return} /* errexit: grep stops there;
      4.3BSD's perror(file), and on, reading nothing for it: -c counts 0 (real 4.3BSD, both greps: nosuch:0) */
    scan(n.type==='d'?[]:P.text(n),x);
  })});
  var bad=false;
  P.queue(function(){P.status(dead||bad?2:succ?0:1)});
}
cmd('wc','count lines, words and characters','wc [ -lwc ] [ name ... ]',function(pr){
  if(pr.bash)return [null,['prints how many lines, words and characters, for each file and, for more than one, in total. with no file, reads standard input.','',
    '-c   print the byte counts',
    '-l   print the newline counts',
    '-w   print the word counts']];
  return [null,['prints how many lines, words and characters, for each name and, for more than one, in total. with no name, reads the standard input.','',
    'the options l, w and c may be used in any combination to specify that a subset of lines, words and characters are to be reported. they are given together, after one -: wc -lw.']];
},function(a){
  function counts(L){ /* newlines, words and bytes: a last line with no newline is no line. -c counts bytes: a character past ASCII is
                          the bytes of its UTF-8, as the terminal sends it; the machine's own reckoning of a file's bytes when it has one */
    var words=0,chars=0,x=L.open?1:0,B=P.debian&&P.debian.bytesOf;
    L.forEach(function(l){var t=l.trim();if(t)words+=t.split(/\s+/).length;chars+=l.length+1});
    if(B)chars=B(L).length+x;else if(L.some(function(l){return /[^\x00-\x7f]/.test(l)}))chars+=L.reduce(function(n,l){return n+utf8(l).length-l.length},0);
    return {l:L.length-x,w:words,c:chars-x};
  }
  function utf8(s){try{return unescape(encodeURIComponent(s))}catch(e){return unescape(encodeURIComponent(s.replace(/[\ud800-\udfff]/g,'\ufffd')))}}
  if(!P.profile.bash){ /* wc.c of V7, 4.3BSD and System V: a row for each file it could open, in the order of the option's letters, and a
                          total after more than one name. The options: V7 and System V take only the first word, 4.3BSD each in turn,
                          the last winning. Columns: V7 "%7ld", "%7ld " and "%7ld" for l, w and c; 4.3BSD " %7ld"; System V (IRIX) "%7ld" */
    var bsd=P.profile.perror,v7=!bsd&&!P.profile.csh,wd='lwc',A=a.slice(),T={l:0,w:0,c:0};
    while(A.length&&A[0].charAt(0)==='-'){
      if(bsd&&!/^[lwc]/.test(A[0].slice(1))){P.typeLine('Usage: wc [-lwc] [files]','err');P.status(1);return}
      wd=A.shift().slice(1);if(!bsd)break;
    }
    var dirCounts=function(d){ /* V7's fopen and getc read a directory as they read any file (4.3BSD's read() and IRIX 4's EFS do too): the bytes of
                                   its raw entries, ., .. and the rest, counted as wc.c counts bytes. V7: 16 to an entry (a 2-byte inode, ls -i's,
                                   and a 14-byte name). 4.3BSD (sys/dir.h): struct direct, a 4-byte d_ino, 2-byte d_reclen and d_namlen (the VAX's
                                   byte order), the name and a NUL padded to 4 bytes (DIRSIZ), in DIRBLKSIZ (512) blocks that no entry crosses: the
                                   last entry of a block takes the rest of it, so the size is whole blocks. IRIX 4's EFS: P.efsDir's blocks */
      var c={l:0,w:0,c:0},tok=false,N=['.','..'].concat(Object.keys(d.kids)),R=[],used=0;
      function put(x){c.c++;if(x>32&&x<127){if(!tok)c.w++;tok=true;return}if(x===10)c.l++;else if(x!==32&&x!==9)return;tok=false}
      if(v7){N.forEach(function(nm){
        var ino=P.ino(nm),b=[ino&255,ino>>8&255];
        for(var i=0;i<14;i++)b.push(i<nm.length?nm.charCodeAt(i)&255:0);
        b.forEach(put);
      });return c}
      if(P.profile.irix){P.efsDir(N).forEach(function(blk){
        var b=new Array(512).fill(0),top=512,sl=[];
        blk.forEach(function(nm){ /* the first name at the block's end, each next one below it */
          var len=5+nm.length+1&~1,ino=P.ino(nm);top-=len;sl.push(top>>1);
          b[top]=ino>>>24;b[top+1]=ino>>16&255;b[top+2]=ino>>8&255;b[top+3]=ino&255;b[top+4]=nm.length;
          for(var i=0;i<nm.length;i++)b[top+5+i]=nm.charCodeAt(i)&255;
        });
        b[0]=0xbe;b[1]=0xef;b[2]=top>>1;b[3]=sl.length;sl.forEach(function(o,i){b[4+i]=o});
        b.forEach(put);
      });return c}
      N.forEach(function(nm){
        var nl=Math.min(nm.length,255),sz=8+((nl+1+3)&~3);
        if(used+sz>512){R[R.length-1].len+=512-used;used=0}
        R.push({nm:nm.slice(0,nl),len:sz});used+=sz;
      });
      R[R.length-1].len+=512-used;
      R.forEach(function(r){
        var ino=P.ino(r.nm),b=[ino&255,ino>>8&255,ino>>16&255,ino>>>24,r.len&255,r.len>>8,r.nm.length,0];
        for(var i=0;i<r.nm.length;i++)b.push(r.nm.charCodeAt(i)&255);
        b.forEach(put);c.c+=r.len-b.length; /* the NULs that pad it: bytes, and nothing else to wc */
      });
      return c;
    };
    var col=function(k,n){return bsd?' '+String(n).padStart(7):String(n).padStart(7)+(v7&&k==='w'?' ':'')};
    var put=function(c,name){var o='';for(var i=0;i<wd.length;i++){var k=wd.charAt(i);if(c[k]!==undefined)o+=col(k,c[k])}P.typeLine(o+(name!==undefined?' '+name:''))};
    if(!A.length){P.input([],function(L){put(counts(L))});return}
    A.forEach(function(x){P.queue(function(){
      var n=P.unread(P.find(x)),c;
      if(!n||n.prot){P.input([x],function(){});return} /* it says it cannot open it, and goes on with the next */
      c=n.type==='d'?dirCounts(n):counts(P.text(n));
      put(c,x);T.l+=c.l;T.w+=c.w;T.c+=c.c;
    })});
    if(A.length>1)P.queue(function(){put(T,'total')});
    return;
  }
  /* GNU wc: a row for each file, and a total for more than one. The width (compute_number_width) is 1 for one count of one file,
     else that of the regular files' total size, and at least 7 when one is not a regular file (a directory, a pipe, the terminal) */
  var fl=flags(a),F=operands(a);
  var g=gnuOpts('wc',a,'clLmw',['bytes:0c','chars:0m','lines:0l','words:0w','debug:0debug','files0-from:1files0','max-line-length:0L','total:1total','help:0help','version:0version'],1); /* coreutils 9.7's wc */
  if(!g)return;fl=g.fl;F=g.files;
  var tm=g.v.total?argmatch('wc','total',g.v.total[g.v.total.length-1],['auto','always','only','never']):0; /* --total=WHEN */
  if(tm<0)return;
  var any=/[lwmcL]/.test(fl),want=[!any||/l/.test(fl),!any||/w/.test(fl),/m/.test(fl),!any||/c/.test(fl),/L/.test(fl)]; /* lines, words, chars, bytes, max-line-length: in that order */
  function more(L,c){ /* -m: the characters (a byte that makes none, not counted); -L: the widest line, a tab to the next multiple of 8 */
    var B=P.debian&&P.debian.bytesOf,s=L.join('\n')+(L.length&&!L.open?'\n':''),w=0,pos=0;
    if(B){var u=B(L);s='';c.m=0;for(var i=0;i<u.length;i++)if((u[i]&0xc0)!==0x80)c.m++;try{s=new TextDecoder().decode(u)}catch(e){}}
    else c.m=Array.from(s).length;
    Array.from(s).forEach(function(ch){
      if(ch==='\n'||ch==='\r'||ch==='\f'){w=Math.max(w,pos);pos=0}else if(ch==='\t')pos+=8-pos%8;else if(/[^\x00-\x1f\x7f-\x9f]/.test(ch))pos++});
    c.L=Math.max(w,pos);return c}
  function picked(L){var c=counts(L);if(want[2]||want[4])more(L,c);return [c.l,c.w,c.m,c.c,c.L].filter(function(n,i){return want[i]})} /* the counts asked for, in that order */
  var one=want.filter(Boolean).length===1,S=P.stdin(),width=1,total=[0,0,0,0,0].slice(0,want.filter(Boolean).length),bad=false,mx=want.slice(0,4).filter(Boolean).length;
  if(!(one&&F.length<2)&&tm!==2){ /* --total=only: no padding */
    var size=0,min=1;
    if(!F.length){if(S&&S.from&&S.from.type!=='d')size=P.fsize(S.from);else min=7}
    F.forEach(function(x){var n=P.find(x);if(!n)return;if(n.type==='d'||n.dev)min=7;else size+=P.fsize(n)});
    width=Math.max(min,String(size).length);
  }
  function row(c,name){if(tm===2&&name!=='')return;P.typeLine(c.map(function(n,i){return (i?' ':'')+String(n).padStart(width)}).join('')+(name?' '+name:''))}
  function add(c){c.forEach(function(n,i){total[i]=want[4]&&i===mx?Math.max(total[i],n):total[i]+n})} /* -L's total is the widest */
  function sum(){if(tm===1||tm===2||!tm&&F.length>1)row(total,tm===2?'':'total')}
  if(!F.length){P.input([],function(L){var c=picked(L);add(c);row(c);sum()});return}
  F.forEach(function(x){P.queue(function(){
    var n=P.unread(P.find(x));
    if(!n||n.prot){P.typeLine('wc: '+x+': '+(!n?'No such file or directory':'Permission denied'),'err');bad=true;return}
    if(n.type==='d'){row(total.map(function(){return 0}),x);P.typeLine('wc: '+x+': Is a directory','err');bad=true;return} /* it counts what it read, nothing, then says why it stopped */
    var c=picked(P.text(n));add(c);row(c,x);
  })});
  P.queue(function(){sum();P.status(bad?1:0)});
});
var SORTLONG=['ignore-leading-blanks:0b','check:2check','compress-program:1compress','debug:0debug','dictionary-order:0d','ignore-case:0f','files0-from:1files0','general-numeric-sort:0g',
  'ignore-nonprinting:0i','key:1k','merge:0m','month-sort:0M','numeric-sort:0n','human-numeric-sort:0h','version-sort:0V','random-sort:0R','random-source:1random','sort:1sort','output:1o','reverse:0r',
  'stable:0s','batch-size:1batch','buffer-size:1S','field-separator:1t','temporary-directory:1T','unique:0u','zero-terminated:0z','parallel:1parallel','help:0help','version:0version']; /* coreutils 9.7's sort, in its order (sort --= on trixie) */
cmd('sort','sort lines','sort [ -nru ] [ file ... ]','sorts the lines. -r backwards, -n by number, -u dropping repeats.',function(a){
  var fl=flags(a),F=operands(a);
  if(P.profile.bash){var g=gnuOpts('sort',a,'bcCdfghik:mMno:rRsS:t:T:uVy:z',SORTLONG,2);if(g)gnuSort(g);return} /* GNU's: what it does not know is a usage error, status 2 */
  P.input(F,function(L){
    var S=L.slice().sort(/n/.test(fl)?function(x,y){return (parseFloat(x)||0)-(parseFloat(y)||0)}:function(x,y){return x<y?-1:x>y?1:0});
    if(/r/.test(fl))S.reverse();
    if(/u/.test(fl))S=S.filter(function(l,i){return !i||l!==S[i-1]});
    P.say(rawAs(L,S));
  });
});
function gnuSort(g){ /* coreutils 9.7's sort.c: keys (-k POS1[,POS2], fields split by -t's character or at each run of blanks), their ordering
                        options (b d f g h i M n r, a key's own or else the global ones), the whole line compared last as a last resort
                        (not with -s or -u), -u keeping the first of lines whose keys compare equal, -c/-C, and -o written once all is read */
  function bad(m){P.typeLine('sort: '+m,'err');P.queue(function(){P.status(2)});return null}
  function q(x){return '\u2018'+x+'\u2019'} /* quote() in the UTF-8 locale */
  function order(s,k,end){ /* set_ordering: the option letters at s; the rest of s */
    for(var i=0;i<s.length;i++){var c=s.charAt(i);
      if(c==='b'){if(end!==1)k.sb=true;if(end!==0)k.eb=true}else if(c==='d')k.ign='d';else if(c==='i'){if(!k.ign)k.ign='i'}
      else if(/[fghMnRrV]/.test(c))k[c]=true;else return s.slice(i)}
    return '';
  }
  function plain(k){return !(k.ign||k.f||k.sb||k.eb||k.g||k.h||k.M||k.n||k.R||k.V)} /* default_key_compare */
  var G={},T=null,keys=[],fl=g.fl,i;
  order(fl.replace(/[^bdfghiMnRrV]/g,''),G,2);
  if(!(g.v.t||[]).every(function(t){
    if(t==='')return bad('empty tab');
    if(t.length>1&&t!=='\\0')return bad('multi-character tab '+q(t));
    t=t==='\\0'?'\0':t;if(T!==null&&T!==t)return bad('incompatible tabs');T=t;return true;
  }))return;
  for(i=0;g.v.k&&i<g.v.k.length;i++){ /* -k: field and character counts from 1; ,F alone (or F.0) is the whole of field F */
    var sp=g.v.k[i],k={},m=/^(\d*)(.*)$/.exec(sp),r;
    if(m[1]==='')return bad('invalid number at field start: invalid count at start of '+q(sp));
    k.sw=+m[1]-1;if(k.sw<0)return bad('field number is zero: invalid field specification '+q(sp));
    r=m[2];k.sc=0;
    if(r.charAt(0)==='.'){m=/^\.(\d*)(.*)$/.exec(r);if(m[1]==='')return bad("invalid number after '.': invalid count at start of "+q(r.slice(1)));
      k.sc=+m[1]-1;if(k.sc<0)return bad('character offset is zero: invalid field specification '+q(sp));r=m[2]}
    r=order(r,k,0);k.ew=-1;k.ec=0;
    if(r.charAt(0)===','){m=/^,(\d*)(.*)$/.exec(r);if(m[1]==='')return bad("invalid number after ',': invalid count at start of "+q(r.slice(1)));
      k.ew=+m[1]-1;if(k.ew<0)return bad('field number is zero: invalid field specification '+q(sp));r=m[2];
      if(r.charAt(0)==='.'){m=/^\.(\d*)(.*)$/.exec(r);if(m[1]==='')return bad("invalid number after '.': invalid count at start of "+q(r.slice(1)));k.ec=+m[1];r=m[2]}
      r=order(r,k,1)}
    if(r)return bad('stray character in field spec: invalid field specification '+q(sp));
    keys.push(k);
  }
  var o=g.v.o||[];
  for(i=1;i<o.length;i++)if(o[i]!==o[0])return bad('multiple output files specified');
  keys.forEach(function(k){if(plain(k)&&!k.r)['ign','f','sb','eb','g','h','M','n','R','V','r'].forEach(function(x){if(G[x])k[x]=G[x]})}); /* a key with no options of its own takes the global ones */
  if(!keys.length&&!plain(G))keys.push({sw:0,sc:0,ew:-1,ec:0,ign:G.ign,f:G.f,sb:G.sb,eb:G.eb,g:G.g,h:G.h,M:G.M,n:G.n,R:G.R,V:G.V,r:G.r});
  for(i=0;i<keys.length;i++){var k=keys[i];
    if((k.n?1:0)+(k.g?1:0)+(k.h?1:0)+(k.M?1:0)+(k.V||k.R||k.ign?1:0)>1){ /* key_to_opts, with b and r taken off first */
      return bad("options '-"+[k.ign==='d'?'d':'',k.f?'f':'',k.g?'g':'',k.h?'h':'',k.ign==='i'?'i':'',k.M?'M':'',k.n?'n':'',k.R?'R':'',k.V?'V':''].join('')+"' are incompatible")}}
  var uniq=/u/.test(fl),stable=/s/.test(fl),rev=!!G.r,chk=/C/.test(fl)?'C':/c/.test(fl)||g.v.check?(g.v.check&&/^(quiet|silent)$/.test(g.v.check[0])?'C':'c'):'',F=g.ops;
  if(chk&&F.length>1)return bad('extra operand '+q(F[1])+' not allowed with -'+chk);
  function blank(c){return c===' '||c==='\t'}
  function beg(s,k){var p=0,n=s.length,w=k.sw; /* begfield */
    if(T!==null)while(p<n&&w--){while(p<n&&s.charAt(p)!==T)p++;if(p<n)p++}
    else while(p<n&&w--){while(p<n&&blank(s.charAt(p)))p++;while(p<n&&!blank(s.charAt(p)))p++}
    if(k.sb)while(p<n&&blank(s.charAt(p)))p++;
    return Math.min(n,p+k.sc)}
  function lim(s,k){var p=0,n=s.length,w=k.ew,e=k.ec; /* limfield */
    if(w<0)return n;
    if(e===0)w++;
    if(T!==null)while(p<n&&w--){while(p<n&&s.charAt(p)!==T)p++;if(p<n&&(w||e))p++}
    else while(p<n&&w--){while(p<n&&blank(s.charAt(p)))p++;while(p<n&&!blank(s.charAt(p)))p++}
    if(e){if(k.eb)while(p<n&&blank(s.charAt(p)))p++;p=Math.min(n,p+e)}
    return p}
  function num(a,b){ /* strnumcmp: [-]digits[.digits], no thousands separator in this locale; anything else is 0 */
    function parse(s){var m=/^[ \t]*(-?)(\d*)(?:\.(\d*))?/.exec(s),i=m[2].replace(/^0+/,''),f=(m[3]||'').replace(/0+$/,'');return {neg:!!m[1]&&!!(i||f),i:i,f:f}}
    var x=parse(a),y=parse(b);
    if(x.neg!==y.neg)return x.neg?-1:1;
    var d=x.i.length-y.i.length||(x.i<y.i?-1:x.i>y.i?1:0)||(x.f<y.f?-1:x.f>y.f?1:0);
    return x.neg?-d:d}
  function unit(s){var m=/^[ \t]*(-?)(\d*)(?:\.(\d*))?(.?)/.exec(s),o=m[4]?'KkMGTPEZYRQ'.indexOf(m[4]):-1; /* find_unit_order */
    o=o<0?0:o<2?1:o;return /[1-9]/.test(m[2]+(m[3]||''))?(m[1]?-o:o):0}
  function gnum(s){ /* strtold's number, or null */
    var m=/^[ \t\n\v\f\r]*([-+]?)(inf(?:inity)?|nan|0x(?:[0-9a-f]+\.?[0-9a-f]*|\.[0-9a-f]+)|(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/i.exec(s);
    if(!m)return null;var v=/^inf/i.test(m[2])?Infinity:/^nan/i.test(m[2])?NaN:/^0x/i.test(m[2])?parseInt(m[2],16):parseFloat(m[2]);
    return m[1]==='-'?-v:v}
  var MON=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  function mon(s){var t=s.replace(/^[ \t]+/,'').slice(0,3).toUpperCase();return MON.indexOf(t)+1}
  function txt(s,k){ /* the key's characters, those ignored left out, folded to upper case with f */
    if(k.ign==='d')s=s.replace(/[^A-Za-z0-9 \t]/g,'');else if(k.ign==='i')s=s.replace(/[^ -~]/g,'');
    return k.f?s.replace(/[a-z]+/g,function(x){return x.toUpperCase()}):s}
  var salt=Math.random()*0x7fffffff|0,RND=new Map();
  function rnd(s){ /* -R: the key's digest under this run's random salt (FNV-1a here, MD5 in sort.c): a new order each run */
    var h=RND.get(s);if(h!==undefined)return h;
    h=(2166136261^salt)>>>0;for(var i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;
    RND.set(s,h);return h}
  function vercmp(a,b){ /* -V: gnulib's filenvercmp: "" first, then ".", "..", the other names that start with a dot; the suffixes
                           (\.[A-Za-z~][A-Za-z0-9~]*)* compared only when the rest is equal; verrevcmp: runs of non-digits (letters
                           before the rest, ~ before everything, even the end) and numbers by value */
    function alpha(c){return c>=65&&c<=90||c>=97&&c<=122}
    function digit(c){return c>=48&&c<=57}
    function prefix(s){var n=s.length,p=0;for(var i=0;i<n;){i++;p=i;while(i+1<n&&s.charCodeAt(i)===46&&(alpha(s.charCodeAt(i+1))||s.charCodeAt(i+1)===126))for(i+=2;i<n&&(alpha(s.charCodeAt(i))||digit(s.charCodeAt(i))||s.charCodeAt(i)===126);i++);}return p}
    function order(s,i,n){if(i===n)return 0;var c=s.charCodeAt(i);return digit(c)?0:alpha(c)?c:c===126?-1:c+256}
    function rev(s,n1,t,n2){var i=0,j=0;
      while(i<n1||j<n2){var first=0;
        while(i<n1&&!digit(s.charCodeAt(i))||j<n2&&!digit(t.charCodeAt(j))){var x=order(s,i,n1),y=order(t,j,n2);if(x!==y)return x-y;i++;j++}
        while(i<n1&&s.charCodeAt(i)===48)i++;
        while(j<n2&&t.charCodeAt(j)===48)j++;
        while(i<n1&&j<n2&&digit(s.charCodeAt(i))&&digit(t.charCodeAt(j))){if(!first)first=s.charCodeAt(i)-t.charCodeAt(j);i++;j++}
        if(i<n1&&digit(s.charCodeAt(i)))return 1;
        if(j<n2&&digit(t.charCodeAt(j)))return -1;
        if(first)return first}
      return 0}
    if(!a.length)return b.length?-1:0;
    if(!b.length)return 1;
    if(a.charAt(0)==='.'){
      if(b.charAt(0)!=='.')return -1;
      if(a==='.')return b==='.'?0:-1;if(b==='.')return 1;
      if(a==='..')return b==='..'?0:-1;if(b==='..')return 1;
    }else if(b.charAt(0)==='.')return 1;
    var pa=prefix(a),pb=prefix(b),r=rev(a,pa,b,pb);
    return r||pa===a.length&&pb===b.length?r:rev(a,a.length,b,b.length)}
  var KC=new Map(); /* each line's keys as keycmp compares them: the field's text, through txt() where the comparison uses it; worked out once a line */
  function keysOf(s){var r=KC.get(s);if(r)return r;
    r=keys.map(function(k){var p=beg(s,k),x=s.slice(p,Math.max(p,lim(s,k)));return k.n||k.h||k.g||k.M?x:txt(x,k)});KC.set(s,r);return r}
  function keycmp(a,b){var A=keysOf(a),B=keysOf(b);
    for(var i=0;i<keys.length;i++){var k=keys[i],x=A[i],y=B[i],d;
      if(k.n)d=num(x,y);
      else if(k.h)d=unit(x)-unit(y)||num(x,y);
      else if(k.g){var u=gnum(x),v=gnum(y);d=u===null?(v===null?0:-1):v===null?1:u<v?-1:u>v?1:u===v?0:v===v?-1:u===u?1:0}
      else if(k.M)d=mon(x)-mon(y);
      else if(k.R)d=rnd(x)-rnd(y)||(x<y?-1:x>y?1:0); /* compare_random: a salted digest of each key, so equal keys come together */
      else if(k.V)d=vercmp(x,y);
      else d=x<y?-1:x>y?1:0;
      if(d)return k.r?-d:d}
    return 0}
  function cmp(a,b){
    if(keys.length){var d=keycmp(a,b);if(d||uniq||stable)return d}
    d=a<b?-1:a>b?1:0;return rev?-d:d}
  P.input(F,function(L){
    var S=L.map(String);
    if(chk){ /* check(): the first line out of order */
      for(var j=1;j<S.length;j++)if(cmp(S[j-1],S[j])>=(uniq?0:1)){
        if(chk==='c')P.typeLine('sort: '+(F[0]||'-')+':'+(j+1)+': disorder: '+S[j],'err');
        P.queue(function(){P.status(1)});return}
      return}
    S.sort(cmp);
    if(uniq)S=S.filter(function(l,j){return !j||cmp(S[j-1],l)!==0});
    S=rawAs(L,S);
    if(!o.length){P.say(S);return}
    if(!P.writeFile(o[0],S,false))bad('open failed: '+o[0]+': '+openWhy(o[0]))
  });
}
var UNIQLONG=['count:0c','repeated:0d','all-repeated:2D','group:2group','ignore-case:0i','unique:0u','skip-fields:1f','skip-chars:1s','check-chars:1w','zero-terminated:0z','help:0help','version:0version']; /* coreutils 9.7's uniq */
cmd('uniq','drop repeated lines','uniq [ -c ] [ file ]','prints one of each run of identical lines. -c counts them.',function(a){
  var c=/c/.test(flags(a)),F=operands(a);
  if(P.profile.bash){var g=gnuOpts('uniq',a,'0123456789cdDf:is:uw:z',UNIQLONG,1);if(g)gnuUniq(g);return}
  if(P.profile.bsd43&&operands(a).length){var n=P.unread(P.find(operands(a)[0]));if(!n||n.type==='d'||n.prot){P.typeLine('cannot open '+operands(a)[0],'err');P.status(1);return}} /* 4.3BSD's uniq.c (V7's): freopen fails, printe() */
  P.input(F,function(L){
    var R=[];
    L.forEach(function(l){var t=R[R.length-1];if(t&&t[1]===l)t[0]++;else R.push([1,l])});
    P.say(rawAs(L,R.map(function(r){return c?String(r[0]).padStart(P.profile.bash?7:4)+' '+r[1]:r[1]}))); /* GNU's "%7jd ", V7's "%4d " */
  });
});
function argmatch(me,opt,x,list){ /* gnulib's argmatch: the value's index in list (the whole word, or a prefix of only one), or -1 once it has said what is wrong */
  var hit=list.indexOf(x),p=list.filter(function(w){return w.indexOf(x)===0});
  if(hit<0&&p.length===1)hit=list.indexOf(p[0]);
  if(hit>=0)return hit;
  P.typeLine(me+': '+(p.length>1?'ambiguous':'invalid')+' argument ‘'+x+'’ for ‘--'+opt+'’','err');
  P.typeLine('Valid arguments are:','err');list.forEach(function(w){P.typeLine('  - ‘'+w+'’','err')});
  P.typeLine("Try '"+me+" --help' for more information.",'err');P.queue(function(){P.status(1)});return -1;
}
function gnuUniq(g){ /* coreutils 9.7's uniq.c: -f fields and -s characters skipped and -w characters compared, -i, -c, -d, -u, -D[METHOD],
                        --group[=METHOD]; the operands an input and an output file */
  var fl=g.fl,v=g.v,uniq=true,first=true,later=false,dm=0,grp=-1,used=false,skipF=0,skipC=0,check=Infinity,ic=false,count=false,i;
  function last(k){return v[k][v[k].length-1]}
  function size(k,what){var x=last(k);if(!/^[ \t\n\v\f\r]*[-+]?\d+$/.test(x)||/^\s*-0*[1-9]/.test(x)){P.typeLine('uniq: '+x+': '+what,'err');P.queue(function(){P.status(1)});return -1}return +x}
  var dg=fl.match(/\d+/g);if(dg)skipF=+dg[dg.length-1]; /* -N: the obsolete -f N */
  for(i=0;i<fl.length;i++){var ch=fl.charAt(i);
    if(ch==='c')count=true;else if(ch==='d'){uniq=false;used=true}else if(ch==='u'){first=false;used=true}else if(ch==='i')ic=true;
    else if(ch==='D'){uniq=false;later=true;used=true}}
  if(v.D){uniq=false;later=true;used=true;dm=argmatch('uniq','all-repeated',last('D'),['none','prepend','separate']);if(dm<0)return}
  if(v.group){grp=last('group')===true?2:argmatch('uniq','group',last('group'),['prepend','append','separate','both']);if(grp<0)return}
  if(v.f&&(skipF=size('f','invalid number of fields to skip'))<0)return;
  if(v.s&&(skipC=size('s','invalid number of bytes to skip'))<0)return;
  if(v.w&&(check=size('w','invalid number of bytes to compare'))<0)return;
  function usage(m){P.tryHelp('uniq',m,1)}
  if(g.ops.length>2){usage('extra operand ‘'+g.ops[2]+'’');return}
  if(grp>=0&&(used||count)){usage('--group is mutually exclusive with -c/-d/-D/-u');return}
  if(count&&later){usage('printing all duplicated lines and repeat counts is meaningless');return}
  function key(s){var j=0,n=s.length; /* find_field */
    for(var k=0;k<skipF&&j<n;k++){while(j<n&&(s.charAt(j)===' '||s.charAt(j)==='\t'))j++;while(j<n&&s.charAt(j)!==' '&&s.charAt(j)!=='\t')j++}
    s=s.slice(j+Math.min(skipC,n-j)).slice(0,check);return ic?s.replace(/[a-z]+/g,function(x){return x.toUpperCase()}):s}
  var inp=g.ops[0]&&g.ops[0]!=='-'?[g.ops[0]]:[],out=g.ops[1]&&g.ops[1]!=='-'?g.ops[1]:null;
  P.input(inp,function(L){
    var O=[],S=L.map(String),k,pk=null,j;
    function put(l,m,n){if(n===0?uniq:!m?first:later)O.push(count?String(n+1).padStart(7)+' '+l:l)} /* writeline: "%7jd " */
    if(uniq&&first&&!count){ /* every line that differs from the one before; with --group, each line and a blank line between groups */
      var done=false;
      S.forEach(function(l){k=key(l);var nw=pk===null||k!==pk;
        if(nw&&grp>=0&&(grp===0||grp===3||done&&(grp===1||grp===2)))O.push('');
        if(nw||grp>=0){O.push(l);pk=k;done=true}});
      if((grp===3||grp===1)&&done)O.push('');
    }
    else if(S.length){
      var prev=S[0],n=0,firstD=true;pk=key(prev);
      for(j=1;j<S.length;j++){k=key(S[j]);var m=k===pk;n+=m?1:0;
        if(dm>0){if(!m){if(n)firstD=false}else if(n===1&&(dm===1||dm===2&&!firstD))O.push('')}
        if(!m||later){put(prev,m,n);prev=S[j];pk=k;if(!m)n=0}}
      put(prev,false,n);
    }
    O=rawAs(L,O);
    if(!out){P.say(O);return}
    if(!P.writeFile(out,O,false)){P.typeLine('uniq: '+out+': '+openWhy(out),'err');P.queue(function(){P.status(1)})}
  });
}
function count(a,dflt){var m=flags(a).match(/\d+/);return m?+m[0]:dflt}
/* head's arguments: {n: lines, c: bytes or null, F: [{f, n}], err: lines to print, q, v}. A negative n or c: all but that many at the end */
P.headArgs=function(w){
  var o={n:10,c:null,F:[],err:null,q:false,v:false,z:false},i;
  if(!P.profile.bash){ /* 4.3BSD's head.c (IRIX's is in /usr/bsd): -count before a file sets it for the files after it; else "Badly formed number" */
    for(i=0;i<w.length;i++){
      if(w[i].charAt(0)!=='-'){o.F.push({f:w[i],n:o.n});continue}
      if(!/^\d*$/.test(w[i].slice(1))){o.err=['Badly formed number'];break}
      o.n=+w[i].slice(1)||0;
    }
    return o;
  }
  /* GNU head: -n N, -c N (N may be -N, or have a suffix such as k), --lines, --bytes, -q, -v, -z; -N, with or without letters after it (-2, -2c, -1k, -3v), only as the first argument */
  function num(s,what){ /* xdectoumax with "bkKmMGTPEZYRQ0": b is 512; k, K, m, M, G ... Q powers of 1024, or of 1000 with B (or D) after them; KiB as K */
    var m=/^(-?)[ \t\n\v\f\r]*\+?(\d+)(?:(b)|([kKmMGTPEZYRQ])(B|D|iB)?)?$/.exec(s);
    if(!m)throw ['head: invalid number of '+what+": '"+s+"'"];
    var k=m[3]?512:m[4]?Math.pow(/^[BD]$/.test(m[5]||'')?1000:1024,'kmgtpezyrq'.indexOf(m[4].toLowerCase())+1):1;
    return (m[1]?-1:1)*Math.min(Number.MAX_VALUE,m[2]*k); /* past the largest number: as much as there is */
  }
  function bad(t){throw [t,"Try 'head --help' for more information."]}
  var F=[];
  try{
    i=0;
    if(/^-\d/.test(w[0]||'')){ /* parse_obsolete_option: the digits, then letters */
      var d=/^-(\d+)(.*)$/.exec(w[0]),lines=true,mul='';
      for(var q=0;q<d[2].length;q++){
        var l=d[2].charAt(q);
        if(l==='c'){lines=false;mul=''}else if(/[bkm]/.test(l)){lines=false;mul=l}else if(l==='l')lines=true;
        else if(l==='q'){o.q=true;o.v=false}else if(l==='v'){o.v=true;o.q=false}else if(l==='z')o.z=true;else bad('head: invalid trailing option -- '+l);
      }
      if(lines)o.n=num(d[1]+mul,'lines');else o.c=num(d[1]+mul,'bytes');
      i=1;
    }
    for(;i<w.length;i++){
      var x=w[i],m;
      if(x==='--'){F=F.concat(w.slice(i+1));break}
      if(x==='-'||x.charAt(0)!=='-'){F.push(x);continue}
      if((m=/^--([^=]*)(=([\s\S]*))?$/.exec(x))){
        var L=['lines','bytes','quiet','silent','verbose','zero-terminated'].filter(function(n){return n.indexOf(m[1])===0});
        if(L.length!==1)bad((L.length?'head: option \''+x+'\' is ambiguous':'head: unrecognized option \''+x+'\''));
        if(/^(lines|bytes)$/.test(L[0])){
          var v=m[2]?m[3]:w[++i];
          if(v===undefined)bad("head: option '--"+L[0]+"' requires an argument");
          if(L[0]==='lines'){o.n=num(v,'lines');o.c=null}else o.c=num(v,'bytes');
        }
        else if(m[2])bad("head: option '--"+L[0]+"' doesn't allow an argument");
        else if(L[0]==='verbose')o.v=true;else if(L[0]==='zero-terminated')o.z=true;else o.q=true;
        continue;
      }
      for(var j=1;j<x.length;j++){
        var ch=x.charAt(j);
        if(ch==='n'||ch==='c'){
          var a=j+1<x.length?x.slice(j+1):w[++i];
          if(a===undefined)bad("head: option requires an argument -- '"+ch+"'");
          if(ch==='n'){o.n=num(a,'lines');o.c=null}else o.c=num(a,'bytes');
          break;
        }
        if(/\d/.test(ch))bad('head: invalid trailing option -- '+ch);
        if(ch==='q'){o.q=true;o.v=false}else if(ch==='v'){o.v=true;o.q=false}else if(ch==='z')o.z=true;else bad("head: invalid option -- '"+ch+"'");
      }
    }
  }catch(e){if(!Array.isArray(e))throw e;o.err=e;return o}
  o.F=F.map(function(f){return {f:f,n:o.n}});
  return o;
};
function headOf(L,n,c,z){ /* the first n lines, or c bytes; z: lines end at a NUL (-z). A line it cuts short, or that had no newline, is left open */
  var R;
  if(c===null&&!z){R=n<0?L.slice(0,Math.max(0,L.length+n)):L.slice(0,n);R.open=!!L.open&&n>=L.length;return R}
  var t=L.map(function(l){return l+'\n'}).join('');
  if(L.open)t=t.slice(0,-1);
  if(c!==null)t=c<0?t.slice(0,Math.max(0,t.length+c)):t.slice(0,c);
  else{var Z=t.match(/[^\0]*\0|[^\0]+$/g)||[];t=(n<0?Z.slice(0,Math.max(0,Z.length+n)):Z.slice(0,n)).join('')}
  R=t?t.replace(/\n$/,'').split('\n'):[];
  R.open=!!t&&!/\n$/.test(t);
  return R;
}
cmd('head','print the first lines','head [ -n ] [ file ... ]',function(pr){
  if(!pr.bash)return [null,['prints the first n lines, normally 10. a -n before a file holds for the files after it.']];
  return [null,['print the first 10 lines of each file to standard output. with more than one file, precede each with a header giving the file name. with no file, or when file is -, read standard input.','',
    '-c, --bytes=[-]NUM   print the first NUM bytes of each file; with the leading \'-\', print all but the last NUM bytes of each file',
    '-n, --lines=[-]NUM   print the first NUM lines instead of the first 10; with the leading \'-\', print all but the last NUM lines of each file',
    '-q, --quiet, --silent   never print headers giving file names',
    '-v, --verbose   always print headers giving file names',
    '-z, --zero-terminated   line delimiter is NUL, not newline',
    '-NUM   as the first argument, the same as -n NUM.',
    '',
    'NUM may have a multiplier suffix: b 512, kB 1000, K 1024, MB 1000*1000, M 1024*1024, GB 1000*1000*1000, G 1024*1024*1024, and so on for T, P, E, Z, Y, R, Q. binary prefixes can be used, too: KiB=K, MiB=M, and so on.']];
},function(a){
  var o=P.headArgs(a),many=o.F.length>1&&!o.q||o.v,first=true;
  if(o.err&&P.profile.bash){o.err.forEach(function(l){P.typeLine(l,'err')});P.status(1);return} /* GNU's: before it reads anything */
  if(!o.F.length&&!o.err){if(o.v)P.say(['==> standard input <==']);P.input([],function(L){P.say(rawAs(L,headOf(L,o.n,o.c,o.z)))})}
  o.F.forEach(function(x){P.queue(function(){ /* one after the other: standard input from the keyboard is read in its turn */
    var std=x.f==='-'&&P.profile.bash,n=!std&&P.unread(P.find(x.f));
    if(!std&&(!n||n.type==='d'||n.prot)){P.input([x.f],function(){});return} /* it says so */
    if(many)P.say((first?[]:['']).concat(['==> '+(std?'standard input':x.f)+' <==']));first=false; /* write_header: before it reads */
    if(!std&&P.zeroDev(n)){ /* /dev/zero: -c N is N NULs, as -z -n N is (each NUL ends a line); lines that end at a newline never do, nor does all but the last N */
      P.zeroFlow(o.c!==null?(o.c<0?Infinity:o.c):o.z&&x.n>=0||x.n===0?x.n:Infinity);return}
    P.input(std?[]:[x.f],function(L){P.say(rawAs(L,headOf(L,x.n,o.c,o.z)))});
  })});
  if(o.err){o.err.forEach(function(l){P.typeLine(l,'err')});P.status(1)}
});
cmd('tail','print the last lines','tail [ -n ] [ file ... ]',function(pr){
  return [null,pr.bash?['print the last 10 lines of the files, taken as one, to standard output. with no file, read standard input.','',
    '-NUM   print the last NUM lines instead of the last 10.']:['prints the last n lines, normally 10.']];
},function(a,raw,words){
  if(P.profile.bash){gnuTail(words.slice(1));return}
  var n=count(a,10);P.input(operands(a),function(L){var R=n?L.slice(-n):[];R.open=!!L.open&&R.length>0;P.say(rawAs(L,R))});
});
function gnuTail(w){ /* GNU tail: -n [+]NUM and -c [+]NUM (+NUM: from that line or byte on), -NUM first; each file in turn, with a ==> name <== header when there are more than one (-q none, -v always) */
  var n=10,from=false,bytes=false,F=[],q=false,v=false,i,m;
  function bad(x){P.typeLine("tail: invalid number of "+(bytes?'bytes':'lines')+": '"+x+"'",'err');P.queue(function(){P.status(1)})}
  function num(x,b){bytes=b;var r=/^([+-]?)(\d+)$/.exec(x);if(!r)return false;n=+r[2];from=r[1]==='+';return true}
  if(w[0]&&/^-\d+$/.test(w[0])){n=+w[0].slice(1);w=w.slice(1)}
  for(i=0;i<w.length;i++){
    var x=w[i];
    if(x==='--'){F=F.concat(w.slice(i+1));break}
    if(/^--./.test(x)){ /* coreutils 9.7's long options (tail --= on trixie) */
      m=longOpt(['bytes:1c','follow:2follow','lines:1n','max-unchanged-stats:1max','-disable-inotify:0x','pid:1pid','-presume-input-pipe:0x','quiet:0q','retry:0retry','silent:0q',
        'sleep-interval:1s','verbose:0v','zero-terminated:0z','help:0help','version:0version'],x);
      var use=function(t){P.tryHelp('tail',t,1);return true};
      if(!m&&use("unrecognized option '"+x+"'")||m&&m.err&&use(m.err)||m&&!m.arg&&m.v!==undefined&&use("option '--"+m.name+"' doesn't allow an argument"))return;
      var vv=m.v;if(m.arg===1&&vv===undefined){vv=w[++i];if(vv===undefined){use("option '--"+m.name+"' requires an argument");return}}
      if(m.val==='n'||m.val==='c'){if(!num(vv,m.val==='c')){bad(vv);return}}
      else if(m.val==='q')q=true;else if(m.val==='v')v=true;
      continue;
    }
    if(/^-[^-]/.test(x)){
      for(var j=1;j<x.length;j++){
        var c=x.charAt(j);
        if(c==='n'||c==='c'){var val=j+1<x.length?x.slice(j+1):w[++i];if(val===undefined){P.typeLine("tail: option requires an argument -- '"+c+"'",'err');P.typeLine("Try 'tail --help' for more information.",'err');P.queue(function(){P.status(1)});return}if(!num(val,c==='c')){bad(val);return}break}
        if(c==='q'){q=true;continue}
        if(c==='v'){v=true;continue}
        if(c==='f'||c==='F'||c==='z'||/\d/.test(c))continue;
        if(c==='s'){if(j+1>=x.length&&++i>=w.length){P.tryHelp('tail',"option requires an argument -- 's'",1);return}break} /* -s N: how long it sleeps between looks when following */
        P.tryHelp('tail',"invalid option -- '"+c+"'",1);return;
      }
      continue;
    }
    F.push(x);
  }
  function cut(L){
    if(!bytes){var R=from?L.slice(Math.max(0,n-1)):n?L.slice(-n):[];R.open=!!L.open&&R.length>0;return rawAs(L,R)}
    var s=P.joined(L),t=from?s.slice(Math.max(0,n-1)):n?s.slice(-n):'',T=t.split('\n');if(T[T.length-1]==='')T.pop();else T.open=true;return rawAs(L,T);
  }
  if(!F.length){P.input([],function(L){P.say(cut(L))});return}
  var head=(F.length>1||v)&&!q,first=true;
  F.forEach(function(x){P.queue(function(){
    if(x==='-'){P.input([],function(L){if(head)P.typeLine((first?'':'\n')+'==> standard input <==');first=false;P.say(cut(L))});return}
    var nd=P.unread(P.find(x));
    if(!nd||nd.type==='d'||nd.prot){P.typeLine(nd&&nd.type==='d'&&!nd.prot?"tail: error reading '"+x+"': Is a directory":"tail: cannot open '"+x+"' for reading: "+(!nd?P.why(x,true):'Permission denied'),'err');P.queue(function(){P.status(1)});return}
    if(head){if(!first)P.typeLine('');P.typeLine('==> '+x+' <==')}first=false;
    P.say(cut(P.text(nd)));
  })});
}
cmd('tr','change characters','tr [ -cds ] [ string1 [ string2 ] ]',function(pr){
  var D=['copies its input, changing each character of string1 into the matching one of string2. ranges like a-z work.'];
  if(pr.bash)return [null,D.concat(['','-c, -C, --complement   use the complement of string1','-d, --delete   delete characters in string1, do not translate','-s, --squeeze-repeats   replace each sequence of a repeated character that is listed in the last specified string with a single occurrence of that character',
    'the strings may hold \\n, \\t and \\\\, and the classes [:alpha:], [:digit:], [:lower:], [:upper:], [:alnum:], [:space:] and [:punct:].'])];
  return [null,D.concat(['','-c   complements the characters in string1: all the characters not in it.','-d   deletes the characters in string1 instead.','-s   squeezes each run of a character in string2 (or in string1, given alone) into one.'])];
},function(a,raw,words){
  /* V7's tr, 4.3BSD's and System V's: -c -d -s, which GNU's (Debian) has too, as --complement, --delete and --squeeze-repeats */
  var gnu=P.profile.bash,W=words.slice(1),o='';
  if(gnu){var g=gnuOpts('tr',W,'+AcCdst',['complement:0c','delete:0d','squeeze-repeats:0s','truncate-set1:0t','help:0help','version:0version'],1);if(!g)return;o=g.fl;W=g.ops} /* coreutils 9.7's tr: its options end at the first string */
  else while(W.length&&(/^-[cdsC]+$/.test(W[0])||/^--(complement|delete|squeeze-repeats)$/.test(W[0]))){var x=W.shift();o+=x.charAt(1)==='-'?{complement:'c',delete:'d','squeeze-repeats':'s'}[x.slice(2)]:x.slice(1)}
  if(!gnu&&W[0]==='--')W.shift();
  var c=/[cC]/.test(o),d=/d/.test(o),sq=/s/.test(o);
  if(gnu){
    var bad=!W.length?'tr: missing operand':d&&!sq&&W.length>1?"tr: extra operand '"+W[1]+"'":d===sq&&W.length<2?"tr: missing operand after '"+W[0]+"'":W.length>2?"tr: extra operand '"+W[2]+"'":'';
    if(bad){P.typeLine(bad,'err');if(/extra/.test(bad)&&d&&!sq)P.typeLine('Only one string may be given when deleting without squeezing repeats.','err');else if(/after/.test(bad))P.typeLine(d?'Two strings must be given when both deleting and squeezing repeats.':'Two strings must be given when translating.','err');P.typeLine("Try 'tr --help' for more information.",'err');return}
  }
  else if(W.length<(o?1:2)&&!P.profile.perror){P.typeLine('usage: '+P.man.tr.syn);return}
  var TRESC={a:'\u0007',b:'\b',f:'\f',n:'\n',r:'\r',t:'\t',v:'\v'};
  var CL={alpha:'A-Za-z',digit:'0-9',lower:'a-z',upper:'A-Z',alnum:'0-9A-Za-z',space:'\t\n\v\f\r ',blank:'\t ',punct:'!-/:-@[-`{-~',
    xdigit:'0-9A-Fa-f',cntrl:'\x00-\x1f\x7f',print:' -~',graph:'!-~'}; /* GNU tr's classes, each in the order of its characters' codes (C locale) */
  function span(s){
    if(!gnu){ /* V7's nextc(): \ and one to three octal digits is that byte (\000 ends the string), \ and another character is that
                 character, and only a - as it is makes a range (V7 tr.c; IRIX's tr.c the same) */
      var T=[],m,re=/\\([0-7]{1,3})|\\([\s\S])|(\\$)|([\s\S])/g,o='';
      while((m=re.exec(s))&&!m[3]){var ch=m[1]?String.fromCharCode(parseInt(m[1],8)&255):m[2]!==undefined?m[2]:m[4];if(ch==='\0')break;T.push({c:ch,raw:m[4]!==undefined})}
      for(var j=0;j<T.length;j++){
        if(j+2<T.length&&T[j+1].raw&&T[j+1].c==='-'){for(var q=T[j].c.charCodeAt(0);q<=T[j+2].c.charCodeAt(0);q++)o+=String.fromCharCode(q);j+=2}
        else o+=T[j].c;
      }
      return o;
    }
    if(gnu)s=s.replace(/\[:(\w+):\]/g,function(m,k){return P.has(CL,k)?CL[k]:m}).replace(/\\([0-7]{1,3}|.)/g,function(m,x){return /^[0-7]/.test(x)?String.fromCharCode(parseInt(x,8)&255):P.has(TRESC,x)?TRESC[x]:x}); /* GNU's \NNN in octal, \n \t and the rest */
    return s.replace(/(.)-(.)/g,function(m,x,y){var o='';for(var k=x.charCodeAt(0);k<=y.charCodeAt(0);k++)o+=String.fromCharCode(k);return o});
  }
  var from=span(W[0]||''),to=span(W[1]||''),tr=!d&&W.length>1,sqs=sq?(d||W.length<2?(d?to:from):to):'',sqc=sq&&!d&&W.length<2&&c;
  var at=new Map(),sqset=new Set(sqs.split('')); /* each character of string1 and where it first is; the ones -s squeezes */
  from.split('').forEach(function(ch,i){if(!at.has(ch))at.set(ch,i)});
  function in1(ch){return at.has(ch)!==c}
  P.input([],function(L){ /* the input as one stream: a newline is a character like the rest (tr -cd 0-9 takes it away) */
    var l=P.joined(L),out='',last=null;
    for(var i=0;i<l.length;i++){
      var ch=l.charAt(i);
      if(d&&in1(ch))continue;
      if(tr&&in1(ch))ch=c?to.charAt(to.length-1):to.charAt(Math.min(at.get(ch),to.length-1));
      if(sq&&ch===last&&(sqc?!at.has(ch):sqset.has(ch)))continue;
      out+=ch;last=ch;
    }
    var R=out?out.split('\n'):[];
    if(R.length&&R[R.length-1]==='')R.pop();else R.open=R.length>0;
    P.say(rawAs(L,R));
  });
});
cmd('tee','copy input to a file as well','tee [ -a ] file ...','prints what it reads and writes it to each file. -a adds to the end.',function(a){
  var app=/a/.test(flags(a)),F=operands(a);
  if(P.profile.bash){var g=gnuOpts('tee',a,'aip',['append:0a','ignore-interrupts:0i','output-error:2output-error','help:0help','version:0version'],1);if(!g)return;app=/a/.test(g.fl);F=g.files} /* coreutils 9.7's tee */
  P.input([],function(L){
    F.forEach(function(x){ /* GNU's names the error; System V's (SVR4's tee.c) says cannot access for EACCES; V7's and 4.3BSD's cannot open */
      if(P.writeFile(x,L,app))return;
      if(P.profile.bash)P.oopsW('tee',x,'tee: cannot open '+x);
      else P.typeLine((P.profile.sysv&&P.find(P.dirOf(P.norm(x)),true)?'tee: cannot access ':'tee: cannot open ')+x,'err');
    });
    P.say(L);
  });
});

var MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
cmd('cal','print a calendar','cal [ month ] year',function(pr){ /* System V's (IRIX) cal with no argument: this month */
  return pr.year<1990?[null,['prints a month, or a whole year, of the real calendar. cal 9 1752 is worth a look.']]:
    ['cal [ [ month ] year ]',['prints a month, or a whole year, of the real calendar. with no argument, prints the current month. cal 9 1752 is worth a look.']];
},function(a){
  if(P.profile.v7||P.profile.bsd43){v7cal(a);return} /* 4.3BSD's usr.bin/cal.c is V7's */
  /* day of the week of the first of a month, the way cal itself counts: Julian to September 1752, then Gregorian */
  function dow(y,m){
    var yy=m<3?y-1:y,mm=m<3?m+12:m,k=yy%100,j=Math.floor(yy/100),h;
    if(y<1752||(y===1752&&m<=9))h=(1+Math.floor(13*(mm+1)/5)+k+Math.floor(k/4)+5-j)%7;
    else h=(1+Math.floor(13*(mm+1)/5)+k+Math.floor(k/4)+Math.floor(j/4)+5*j)%7;
    return (h+6)%7;
  }
  function days(y,m){
    if(m===2)return (y<=1752?y%4===0:(y%4===0&&y%100!==0)||y%400===0)?29:28;
    return [31,0,31,30,31,30,31,31,30,31,30,31][m-1];
  }
  function month(y,m,head){
    var t=MONTHS[m-1]+(head?' '+y:''),L=[' '.repeat(Math.max(0,Math.floor((20-t.length)/2)))+t, ' S  M Tu  W Th  F  S'],d=[],n=days(y,m),i;
    for(i=0;i<dow(y,m);i++)d.push('  ');
    for(i=1;i<=n;i++){if(y===1752&&m===9&&i>2&&i<14)continue;d.push(String(i).padStart(2))}
    while(d.length)L.push(d.splice(0,7).join(' '));
    return L;
  }
  if(a.some(function(x){return !/^\d+$/.test(x)})){P.typeLine('Bad argument');return}
  var yr=+a[a.length-1],mo=a.length>1?+a[0]:0;
  if(!a.length){
    if(P.profile.year<1990){P.typeLine('usage: cal [month] year');return} /* a plain cal arrived with System V */
    var now=P.now();yr=now.getFullYear();mo=now.getMonth()+1;
  }
  if(!yr||yr<1||yr>9999||(mo&&(mo<1||mo>12))){P.typeLine('Bad argument');return}
  if(mo){P.say(month(yr,mo,true));return}
  var O=[String(yr).padStart(12)];
  for(var q=1;q<=12;q++){O.push('');O=O.concat(month(yr,q,false))}
  P.say(O);
});
function v7cal(a){ /* V7's cal.c: cal month year, or cal year, the year as three months across */
  var DW=' S  M Tu  W Th  F  S';
  function number(x){return /^\d*$/.test(x)?+x:0} /* a character that is not a digit makes it 0 */
  function jan1(y){var d=4+y+Math.floor((y+3)/4);if(y>1800){d-=Math.floor((y-1701)/100);d+=Math.floor((y-1601)/400)}if(y>1752)d+=3;return d%7}
  function cal(m,y,S,p,w){ /* the month into the string S (an array of characters) from p, w a row */
    var mon=[0,31,29,31,30,31,30,31,31,30,31,30,31],d=jan1(y),i,s;
    switch((jan1(y+1)+7-d)%7){case 1:mon[2]=28;break;case 2:break;default:mon[9]=19}
    for(i=1;i<m;i++)d+=mon[i];
    d%=7;s=p+3*d;
    for(i=1;i<=mon[m];i++){
      if(i===3&&mon[m]===19){i+=11;mon[m]+=11}
      if(i>9)S[s]=String(Math.floor(i/10));
      s++;S[s++]=String(i%10);s++;
      if(++d===7){d=0;s=p+w;p=s}
    }
  }
  function pstr(S,at,n){var t='';for(var i=0;i<n;i++)t+=S[at+i]||' ';return t.replace(/ +$/,'')} /* the row, its trailing blanks gone */
  if(!a.length){P.typeLine('usage: cal [month] year');return}
  var S,i,j,y,L=[];
  if(a.length===1){
    y=number(a[0]);
    if(y<1||y>9999){P.typeLine('Bad argument');return}
    L.push('','','','\t\t\t\t'+y,'');
    for(i=0;i<12;i+=3){
      S=[];
      L.push('\t '+MONTHS[i].slice(0,3)+'\t\t\t'+MONTHS[i+1].slice(0,3)+'\t\t       '+MONTHS[i+2].slice(0,3),DW+'   '+DW+'   '+DW);
      cal(i+1,y,S,0,72);cal(i+2,y,S,23,72);cal(i+3,y,S,46,72);
      for(j=0;j<6*72;j+=72)L.push(pstr(S,j,72));
    }
    L.push('','','');
    P.say(L.map(P.detab)); /* the tabs as the line's XTABS sends them: spaces to each eighth column */
    return;
  }
  var m=number(a[0]);
  if(m<1||m>12){P.typeLine('Bad argument');return}
  y=number(a[1]);
  if(y<1||y>9999){P.typeLine('Bad argument');return}
  S=[];cal(m,y,S,0,24);
  L.push('   '+MONTHS[m-1]+' '+y,DW);
  for(i=0;i<6*24;i+=24)L.push(pstr(S,i,24));
  P.say(L);
}
cmd('sleep','wait a while','sleep seconds',function(pr){
  return [null,pr.bash?['waits for the sum of the times given. each is a number, which may have a fraction, and a suffix: s for seconds (the default), m minutes, h hours, d days. ctrl-c stops it early.']:['waits. ctrl-c stops it early.']];
},function(a){
  if(P.profile.bash){ /* GNU's: NUMBER[SUFFIX]..., summed */
    var g=gnuOpts('sleep',a,'',['help:0help','version:0version'],1);if(!g)return;a=g.ops; /* no options of its own: -1 is one it does not know */
    if(!a.length){P.tryHelp('sleep','missing operand');return}
    var t=0,bad=null;
    a.forEach(function(x){var m=/^\+?(\d+\.?\d*|\.\d+)([smhd]?)$/.exec(x);if(!m){if(bad===null)bad=x;return}t+=+m[1]*{'':1,s:1,m:60,h:3600,d:86400}[m[2]]});
    if(bad!==null){P.tryHelp('sleep',"invalid time interval '"+bad+"'");return}
    P.queue(function(){return P.sleep(Math.min(600,t)*1000)});
    return;
  }
  if(!a.length){P.typeLine('arg count','err');return}
  if(!/^\d+$/.test(a[0])){P.typeLine('bad character','err');return}
  var s=Math.min(600,+a[0]);
  P.queue(function(){return P.sleep(s*1000)});
});
cmd('make','maintain program groups','make [ name ... ]','brings each name up to date, following the rules in the makefile. there is no makefile.',function(a,raw,words){
  var W=words.slice(1).filter(function(x){return x.charAt(0)!=='-'});
  if(!W.length){P.typeLine('Make: No arguments or description file.  Stop.','err');return}
  W.forEach(function(x){
    if(P.find(x,true))P.typeLine("`"+x+"' is up to date.");
    else P.typeLine("Make:  Don't know how to make "+x+".  Stop.",'err');
  });
});
cmd('true','succeed','true','does nothing, successfully.',function(){P.status(0)});
cmd('false','fail','false','does nothing, unsuccessfully.',function(){P.status(P.profile.irix?255:1)}); /* IRIX 4.0.5's /bin/false is System V's false.sh: exit 255 */
cmd('tty','print the name of this terminal','tty','prints the name of this terminal.',function(){P.typeLine('/dev/'+P.profile.tty)}); /* IRIX: the serial ports are ttyd1 to ttyd4 */
cmd('stty','set the speed of the line','stty [ speed ]',function(pr){
  var D=['with a speed in baud, such as 300, 1200 or 9600, runs the line at that speed: ten bits a character, and you can read along. stty 0 goes back to normal. with no speed, reports it.'];
  if(!pr.teletype)return [null,D];
  return ['stty [ option ... ]',D.concat(['', /* V7's stty(1), for the modes the Teletype Model 33's line acts on */
    'on the teletype (see teletype), it reports the current settings of the options, and takes these as well, one after another:',
    '0   hang up phone line immediately: you are logged out.',
    'raw   raw mode input (no erase, kill, interrupt, quit, eot; parity bit passed back).',
    '-raw   negate raw mode.',
    'cooked   same as -raw.',
    'cbreak   make each character available to read as received; no erase and kill.',
    '-cbreak   make characters available to read only when newline is received.',
    'echo   echo back every character typed.',
    '-echo   do not echo characters.',
    'lcase   map upper case to lower case.',
    '-lcase   do not map case.',
    'ek   reset erase and kill characters back to normal # and @.',
    'erase c   set erase character to c. c can be of the form ^X which is interpreted as a control X.',
    'kill c   set kill character to c. ^X works here also.',
    'the rest of version 7\'s options (even, odd, nl, tabs, cr0 to cr3, tty33 and the like) are taken and change nothing.'])];
},function(a){ /* Debian's is GNU's, in its own commands */
  var T=P.teletype&&P.teletype();
  if(T){ /* V7 on a Teletype Model 33: the modes getty set for it (ANYP ECHO CRMOD XTABS LCASE CR1), told as V7's stty told them;
            lcase, echo, raw, cbreak, erase, kill and ek change the line; speed 0 hangs it up, which logs out */
    if(!a.length){P.say(['speed '+T.speed+' baud',"erase = '"+caret(T.erase)+"'; kill = '"+caret(T.kill)+"'",'even odd '+(T.raw?'raw ':'')+'-nl '+(T.echo?'echo ':'')+(T.lcase?'lcase ':'')+'-tabs '+(T.cbreak?'cbreak ':'')+'cr1']);return}
    var V7=/^(0|50|75|110|134|134\.5|150|200|300|600|1200|1800|2400|4800|9600|exta|extb|even|-even|odd|-odd|raw|-raw|cooked|nl|-nl|echo|-echo|tabs|-tabs|cbreak|-cbreak|cr[0-3]|tab[0-2]|nl[0-3]|ff[01]|bs[01]|33|tty33|37|tty37|05|vt05|tn|tn300|ti|ti700|tek|ek|gspeed|hup)$/,hup=false;
    for(var i=0;i<a.length;i++){
      var m=a[i];
      if(/^(lcase|LCASE)$/.test(m))T.lcase=true;
      else if(/^-(lcase|LCASE)$/.test(m))T.lcase=false;
      else if(/^(erase|kill)$/.test(m)){var c=a[++i];if(c)T[m]=c.charAt(0)==='^'&&c.length>1?String.fromCharCode(c.charCodeAt(1)&31):c.charAt(0)} /* stty erase ^h: a control character */
      else if(!V7.test(m))P.typeLine('unknown mode: '+m,'err');
      else if(m==='ek'){T.erase='#';T.kill='@'}
      else if(m==='echo'||m==='-echo')T.echo=m==='echo';
      else if(m==='raw'||m==='-raw'||m==='cooked')T.raw=m==='raw';
      else if(m==='cbreak'||m==='-cbreak')T.cbreak=m==='cbreak';
      else if(m==='0')hup=true; /* no speed: the line drops, and with it the login */
      else if(/^[\d.]+$/.test(m))T.speed=Math.floor(+m); /* the line's speed; the teletype still prints ten characters a second */
    }
    if(hup)P.logout();
    return;
  }
  if(P.profile.v7){v7stty(a);return}
  if(P.profile.bsd43&&(a[0]==='all'||a[0]==='everything')){ /* 4.3BSD's stty.c prmodes(1) and prmodes(2), for the glass's modes: a crt, ^? erase */
    var sp=P.baud()||9600,TB=['erase  kill   werase rprnt  flush  lnext  susp   intr   quit   stop   eof','^?     ^U     ^W     ^R     ^O     ^V     ^Z/^Y  ^C     ^\\     ^S/^Q  ^D     '];
    if(a[0]==='all'){P.say([['new tty, speed '+sp+' baud, 0 rows, 0 columns; -tabs ff1 ','err'],['crt ','err']].concat(TB.map(function(l){return [l,'err']})));return}
    P.say([['new tty, speed '+sp+' baud, 0 rows, 0 columns','err'],['even odd -raw -nl echo -lcase -tandem -tabs -cbreak ff1 ','err'],['crt: (crtbs crterase crtkill ctlecho) -tostop ','err'],
      ['-tilde -flusho -mdmbuf -litout -pass8 -nohang ','err'],['-pendin -decctlq -noflsh ','err']].concat(TB.map(function(l){return [l,'err']})));
    return;
  }
  if(!a.length){
    if(P.profile.perror){P.typeLine('new tty, speed '+(P.baud()||9600)+' baud; -tabs ff1 crt');return}
    P.typeLine('speed '+(P.baud()||9600)+' baud');
    if(P.profile.year<1980)P.say(["erase = '#'; kill = '@'",'even -nl echo -tabs cr2']);
    return;
  }
  if(['0','50','75','110','134','150','200','300','600','1200','1800','2400','4800','9600'].indexOf(a[0])<0){P.typeLine('unknown mode: '+a[0],'err');return}
  P.baud(+a[0]);
});
/* V7's stty.c on the glass: the modes getty's table '2' gives the 9600-baud line at each login (ANYP XTABS ECHO CRMOD FF1), # and @;
   it takes all of stty's words and reports them, as it says them, on its error output. The modes are kept and told; the glass itself
   goes on as it is. A speed runs the glass at that speed, as stty does on the other machines; 0 puts it back */
var GETTY={erase:'#',kill:'@',flags:0o300|0o6000|0o10|0o20|0o40000},TTY2={at:null}; /* TTY2: the line's modes now, and the login they were set at */
function caret(c){return c<' '?'^'+String.fromCharCode(64+c.charCodeAt(0)):c} /* a control character as stty shows it: ^H */
var V7MODES={even:[0o200,0],'-even':[0,0o200],odd:[0o100,0],'-odd':[0,0o100],raw:[0o40,0],'-raw':[0,0o40],cooked:[0,0o40],'-nl':[0o20,0],nl:[0,0o20],
  echo:[0o10,0],'-echo':[0,0o10],LCASE:[0o4,0],lcase:[0o4,0],'-LCASE':[0,0o4],'-lcase':[0,0o4],'-tabs':[0o6000,0],tabs:[0,0o6000],cbreak:[0o2,0],'-cbreak':[0,0o2],
  cr0:[0,0o30000],cr1:[0o10000,0o30000],cr2:[0o20000,0o30000],cr3:[0o30000,0o30000],tab0:[0,0o6000],tab1:[0o2000,0o6000],tab2:[0o4000,0o6000],
  nl0:[0,0o1400],nl1:[0o400,0o1400],nl2:[0o1000,0o1400],nl3:[0o1400,0o1400],ff0:[0,0o40000],ff1:[0o40000,0o40000],bs0:[0,0o100000],bs1:[0o100000,0o100000],
  33:[0o10000,0o177400],tty33:[0o10000,0o177400],37:[0o40000+0o20000+0o2000+0o400,0o177400],tty37:[0o40000+0o20000+0o2000+0o400,0o177400],'05':[0o1000,0o177400],vt05:[0o1000,0o177400],
  tn:[0o10000,0o177400],tn300:[0o10000,0o177400],ti:[0o20000,0o177400],ti700:[0o20000,0o177400],tek:[0o40000,0o177400]};
function v7stty(a){
  var T=TTY2,SP=['0','50','75','110','134','134.5','150','200','300','600','1200','1800','2400','4800','9600','exta','extb'];
  if(T.at!==P.st.login){Object.assign(T,GETTY);T.at=P.st.login} /* getty's, at each login */
  if(!a.length){ /* prmodes() */
    var m=T.flags,o='';
    if(m&0o200)o+='even ';if(m&0o100)o+='odd ';if(m&0o40)o+='raw ';if(m&0o20)o+='-nl ';if(m&0o10)o+='echo ';if(m&0o4)o+='lcase ';
    if((m&0o6000)===0o6000)o+='-tabs ';if(m&0o2)o+='cbreak ';
    function delay(n,w){if(n)o+=w+n+' '}
    delay((m&0o1400)/0o400,'nl');if((m&0o6000)!==0o6000)delay((m&0o6000)/0o2000,'tab');delay((m&0o30000)/0o10000,'cr');delay((m&0o40000)/0o40000,'ff');delay((m&0o100000)/0o100000,'bs');
    P.say([['speed '+(P.baud()||9600)+' baud','err'],["erase = '"+caret(T.erase)+"'; kill = '"+caret(T.kill)+"'",'err'],[o,'err']]);
    return;
  }
  for(var i=0;i<a.length;i++){
    var w=a[i];
    if(w==='ek'){T.erase='#';T.kill='@'}
    else if(w==='erase'||w==='kill'){var c=a[++i]||'';T[w]=c.charAt(0)==='^'?String.fromCharCode(c.charCodeAt(1)&31):c.charAt(0)||'\u0000'}
    else if(SP.indexOf(w)>=0||w==='gspeed'||w==='hup'){if(/^\d/.test(w))P.baud(Math.floor(+w))}
    else if(P.has(V7MODES,w))T.flags=T.flags&~V7MODES[w][1]|V7MODES[w][0];
    else P.typeLine('unknown mode: '+w,'err');
  }
}
/* file: what each file seems to be; a machine with P.fileType(node) words the ones it knows itself (IRIX, from its /etc/magic) */
cmd('file','guess what a file is','file file ...','says what sort of thing each file seems to be.',function(a){
  a.forEach(function(x){
    var n=P.unread(P.find(x)),own=n&&!n.prot&&P.fileType?P.fileType(n):null,k=own?own:!n?'cannot stat':n.type==='d'?'directory':n.dev?(n.type==='b'?'block':'character')+' special ('+n.dev[0]+'/'+n.dev[1]+')':n.prot?'cannot open':n.bin?(P.profile.perror?'demand paged pure executable':'pure executable'):/\.c$/.test(n.name)?'c program text':'ascii text';
    P.typeLine(x+':\t'+k);
  });
});
cmd('sh','run a shell script','sh file',function(pr){
  return ['sh [ -c string ] [ file [ arg ... ] ]',['runs the commands in a file, one line at a time. each arg is passed to the script: $1, $2 and so on, with the file\'s name as $0.'].concat(
    pr.csh&&pr.perror?['with no file, at the terminal, starts a bourne shell, with its $ prompt, until exit or end of file (^D).']:[],[
    '',
    '-c string   runs the commands in string instead.'])];
},function(a,raw){var back=P.keep(),V=P.v7;P.bashVars.fresh();var ro=V&&V.ro,tr=V&&V.trap,xt=P.xtrace(),fl=P.shFlags();if(V)V.fresh();P.xtrace(false);P.shFlags({u:false,d:'',s:true});shRun(a,raw);P.trapExit(true);P.queue(function(){back();P.xtrace(xt);P.shFlags(fl);if(V){V.ro=ro;V.trap=tr}},true)}); /* a process of its own: what it does to its variables and directory goes with it; V7's sh starts with no readonly names or traps of its parent's */
var BASHLONG=['debug','debugger','dump-po-strings','dump-strings','help','init-file','login','noediting','noprofile','norc','posix','pretty-print','rcfile','restricted','verbose','version']; /* bash 5.2's long_args, as its usage lists them */
function shBadOpt(a,raw){ /* bash's and dash's own options, before the first operand: one they do not know is an error, status 2 (bash: its usage; dash: Illegal option) */
  var me=(raw||'sh').trim().split(/\s+/)[0].replace(/^(['"])(.*)\1$/,'$2'),d=dash(),bad=null;
  for(var i=0;i<a.length&&bad===null;i++){
    var x=a[i];
    if(!/^[-+]./.test(x)||x==='--'||x==='-')break;
    if(/^--/.test(x)){
      if(d){bad='--';break}
      if(BASHLONG.indexOf(x.slice(2))<0){bad=x;break}
      if(/^--(rcfile|init-file)$/.test(x))i++;
      continue;
    }
    for(var j=1;j<x.length;j++){
      var c=x.charAt(j);
      if((d?'aCefnuvxIimqVEbscl':'abefhkmnptuvxBCEHPTilrsDc').indexOf(c)>=0)continue;
      if(c==='o'||c==='O'&&!d){i++;continue} /* -o option, bash's -O shopt_option: the next word */
      bad=(d?'-':x.charAt(0))+c;break; /* dash says -Q for +Q too */
    }
  }
  if(bad===null)return false;
  if(d)P.typeLine(me+': 0: Illegal option '+bad,'err'); /* dash's options.c: "Illegal option -%c" */
  else{P.typeLine(me+': '+bad+': invalid option','err');['Usage:\t'+me+' [GNU long option] [option] ...','\t'+me+' [GNU long option] [option] script-file ...','GNU long options:'].concat(BASHLONG.map(function(o){return '\t--'+o}),['Shell options:','\t-ilrsD or -c command or -O shopt_option\t\t(invocation only)','\t-abefhkmnptuvxBCEHPT or -o option']).forEach(function(l){P.typeLine(l,'err')})} /* shell.c show_shell_usage */
  P.queue(function(){P.status(2)});
  return true;
}
function shRun(a,raw){
  if(P.profile.bash&&shBadOpt(a,raw))return;
  if(P.profile.bash&&!dash())while(a.length>1&&/^--./.test(a[0])&&BASHLONG.indexOf(a[0].slice(2))>=0&&!/^--(help|version)$/.test(a[0]))a=a.slice(/^--(rcfile|init-file)$/.test(a[0])?2:1); /* bash --norc -c ...: its long options, which change nothing here */
  if(!a.length&&P.stdin()){P.runScript(P.stdin().splice(0),undefined,undefined,'main');return} /* echo ls | sh: the commands come in on its standard input */
  if(!a.length){P.typeLine('usage: '+P.man.sh.syn);return}
  if(P.profile.bash&&a.length===1&&/^-[xvenu]*i[xvenu]*$/.test(a[0])&&P.stdin()){if(/x/.test(a[0]))P.xtrace(true);P.feedTyped(P.stdin().splice(0));return} /* sh -i <<E, bash -i < file: read as typed */
  var fl='';
  while(a.length>1&&(P.profile.bash?/^-[xvenuci]+$/:/^-[xvenuc]+$/).test(a[0])&&(P.profile.bash||!fl)){fl+=a[0].slice(1);a=a.slice(1)} /* sh -x file, sh -xc 'cmd': the flags as set takes
     them; -x traces the commands it runs. V7's and System V's options() read only the first word (sh -x -c cmd runs a file -c, as V7 under simh shows), dash and bash all of them,
     after -c too (sh -c -x 'cmd': the string is the first word that is not an option) */
  if(/x/.test(fl))P.xtrace(true);
  if(/u/.test(fl)&&P.profile.bash&&P.nounset)P.nounset(true); /* bash -u, dash -u: set -u in the shell it starts (real trixie: bash -u -c 'echo $zz') */
  if(/c/.test(fl))a=['-c'].concat(a);
  if(!P.profile.bash)P.shFlags({u:/u/.test(fl),d:'xnvtierku'.split('').filter(function(f){return fl.indexOf(f)>=0}).join(''),s:/c/.test(fl)&&a.length<3}); /* the Bourne shell's -u, its $- as options()
     first makes it, and its s flag: a -c string with no arguments after it (main.c: dolc<2), not a file */
  var c=/c/.test(fl)&&/^\s*\S+\s+(?:--[a-z][-a-z]*\s+)*(?:-[xvenu]*c[xvenu]*\s+|-[xvenu]+\s+)*?(?:-[xvenu]*c[xvenu]*|'-c')\s+([\s\S]*)$/.exec(raw||''); /* sh -c 'a command'; '-c' as env passes it on */
  if(c&&P.profile.bash&&a.length>1){var me=(raw||'sh').trim().split(/\s+/)[0].replace(/^(['"])(.*)\1$/,'$2');P.runScript(P.strLines(a[1]),[a.length>2?a[2]:me].concat(a.slice(3)),undefined,'environment');return} /* bash -c 'string' [name [arg ...]]: name is $0 (else the shell's own argv[0], as it was run: /bin/sh -c: /bin/sh), the rest $1 on */
  if(c&&a.length>2){var CA=a[1].split('\n');CA.open=true;P.runScript(CA,a.slice(2));return} /* sh -c 'string' name arg ...: name is $0, the name its errors start with (real V7 and 4.3BSD under simh, IRIX 4.0.5 under qemu-irix: "a: zz: parameter not set") */
  if(c){var CL=P.unquote(c[1]).split('\n');CL.open=true;P.runScript(CL);return} /* open: the string's last line has no newline after it */
  var n=P.unread(P.find(a[0]));
  function fail(m,st){P.typeLine(m,'err');P.queue(function(){P.status(st)})}
  if(P.profile.bash&&(!n||n.type==='d')&&!(n&&n.prot)){ /* none: dash's sh: 0: cannot open f: No such file, exit 2; bash's bash: f: No such file or directory, 127.
                                                     A folder: dash reads nothing from it, and exits 0; bash: f: f: Is a directory, 126 */
    if(dash()){if(!n)fail('sh: 0: cannot open '+a[0]+': No such file',2);else P.status(0)}
    else if(!n)fail('bash: '+a[0]+': No such file or directory',127);
    else fail(a[0]+': '+a[0]+': Is a directory',126);
    return;
  }
  if(n&&n.prot&&P.profile.bash){ /* dash: sh: 0: cannot open f: ..., and exit 2; bash: bash: f: ..., and 126 */
    if(dash())fail('sh: 0: cannot open '+a[0]+': Permission denied',2);
    else fail('bash: '+a[0]+': Permission denied',126);
    return;
  }
  if(P.profile.irix&&n&&n.type==='d'&&!n.prot){P.status(0);return} /* IRIX's sh reads nothing from a folder, and exits 0 */
  if(!n||n.type==='d'||n.prot){P.typeLine((P.profile.v7||P.profile.bsd43||P.profile.irix?a[0]+': ':'')+a[0]+': cannot open','err');if(P.profile.irix)P.status(1);return} /* V7's sh: failed() puts the script's name ($0, prp()) before the message; IRIX's sh does the same, and exits 1 */
  if(P.scriptFile&&P.scriptFile(n,a.slice()))return; /* sh script args: a script the machine runs itself */
  P.runScript(P.text(n),a.slice());
}
/* the shell's own: read, shift, break, continue and : */
function builtin(names,run){P.command({names:names,noHelpFlag:true,run:run})}
builtin([':'],function(){P.status(0)});
P.command({names:['getopts'],noHelpFlag:true,enabled:function(p){return p.bash},run:function(a,raw,words){P.getopts(words)}}); /* bash's and dash's getopts (the shell's); IRIX's System V sh has its own, V7's and 4.3BSD's sh none */
/* bash's and dash's eval: its arguments, joined with spaces, read and run by this shell as a line of its own; with none, or only
   empty ones, status 0 (eval.def, dash's evalcmd) */
P.command({names:['eval'],noHelpFlag:true,enabled:function(p){return p.bash},run:function(a,raw,words){
  var line=words.slice(1).join(' ');
  if(!/\S/.test(line)){P.status(0);return}
  if(!P.evalNest(1))return; /* evals within evals, too deep: the shell's stack runs out */
  var d=P.bourne.dash()&&P.inEval;if(d)P.inEval(1);
  try{
  var cpd=/(^|[;&|({]\s*|\n)(for|while|until|if|case)\s/.test(line)||/\$\(|\n/.test(line)||P.keywordAlone(line);
  if(!P.scriptAt()&&!P.bourne.dash()&&!P.inScript())P.evalTyped(P.strLines(line),!cpd); /* at bash's prompt: as the interactive shell reads it */
  else if(cpd){ /* a compound command, a $( ), lines, or a reserved word where a command starts (eval fi): read as the shell reads a script.
      Its lines: dash's from 1 ("dash: 2: eval:"); bash's on from the line the eval command ends on (bash -c 'eval "true<newline>nosuch"': line 3) */
    var at=P.scriptAt();
    P.runScript(P.strLines(line),undefined,{name:at?at.name:P.bourne.dash()?'sh':'bash',syn:(at?at.name:'bash')+': eval',base:at&&!P.bourne.dash()?at.ln-1:0});}
  else P.exec(line,true);
  }finally{ /* the counts come back down whatever happens: even when its job is killed meanwhile */
    if(d)P.queue(function(){P.inEval(-1)},2);
    P.queue(function(){P.evalNest(-1)},2);
  }
}});
/* V7's sh builtins (xec.c) that the other shells here have their own ways of doing or none of: umask, trap, times, exec, and newgrp,
   which sh hands to /bin/newgrp in its own place (SYSLOGIN): that one always ends by starting a new sh */
function v7b(names,run,csh){P.command({names:names,noHelpFlag:true,enabled:function(p){return p.v7||p.bsd43},run:function(a,raw,words){ /* 4.3BSD's /bin/sh is V7's: these are its
    builtins there; in csh, csh's own (csh), or no such command */
  if(P.profile.bsd43&&!P.bourne.sh()){if(csh)csh(a,raw,words);else P.typeLine(P.profile.notFound.replace('%s',words[0]),'err');return}
  run(a,raw,words);
}})}
v7b(['umask'],function(a){
  var V=P.v7;
  if(!a.length){P.typeLine('0'+[6,3,0].map(function(j){return (V.umask>>j)&7}).join(''));return}
  var i=0,m=/^[0-7]*/.exec(a[0])[0];
  for(var k=0;k<m.length;k++)i=(i<<3)+ +m.charAt(k);
  V.umask=i&511;
},function(a){ /* csh's doumask: %o of the mask; a new one of octal digits only, at most 0777, else Improper mask */
  var V=P.v7;
  if(!a.length){P.typeLine(V.umask.toString(8));return}
  if(a.length>1){P.failed('umask: Too many arguments.');return}
  if(!/^[0-7]+$/.test(a[0])||parseInt(a[0],8)>511){P.failed('umask: Improper mask.');return}
  V.umask=parseInt(a[0],8);
});
P.command({names:['umask'],noHelpFlag:true,enabled:function(p){return p.irix},run:function(a){ /* IRIX: a builtin of both its shells, System V sh's (SVR3's xec.c,
    as V7's: 0 and three octal digits) and csh's (doumask: %o) */
  if(!P.bourne.sh()){
    if(!a.length){P.typeLine(P.umask().toString(8));return}
    if(a.length>1){P.failed('umask: Too many arguments.');return}
    if(!/^[0-7]+$/.test(a[0])||parseInt(a[0],8)>511){P.failed('umask: Improper mask.');return}
    P.umask(parseInt(a[0],8));return;
  }
  var u=P.umask();
  if(!a.length){P.typeLine('0'+[6,3,0].map(function(j){return (u>>j)&7}).join(''));return}
  var i=0,m=/^[0-7]*/.exec(a[0])[0];
  for(var k=0;k<m.length;k++)i=(i<<3)+ +m.charAt(k);
  P.umask(i&511);
}});
v7b(['trap'],function(a,raw,words){
  var V=P.v7,w=words.slice(1);
  if(!w.length){V.trap.forEach(function(t,i){if(t!==undefined)P.typeLine(i+': '+t)});return} /* the traps set, by number */
  var clear=/^\d/.test(w[0]),cmd=clear?null:w.shift();
  for(var k=0;k<w.length;k++){
    var n=stoi(w[k]);if(n===null)return;
    if(n>=(P.profile.bsd43?32:17)||n<0){shErr(w[k]+': bad trap');return} /* MAXTRAP: 17 on V7, 32 on 4.3BSD */
    if(clear)delete V.trap[n];else V.trap[n]=cmd;
  }
});
v7b(['times'],function(){P.typeLine('0m0s 0m0s')}); /* the user and system time of the shell's children, which take none here */
/* exec: the command in the shell's place, so that when it is done so is the shell: a script or sh -c ends there with the program's status;
   at the terminal the login goes (a shell started from another, or by su, goes back to that one). V7's and System V's sh (xec.c SYSEXEC:
   execa() with forked set, so a failure ends the shell too), csh's execash (at least one word), dash's execcmd and bash's exec.def */
function execGone(st){ /* the shell the program replaced ends with the program's status */
  if(P.subExit([String(st)]))return; /* ( exec cmd ): that process */
  if(P.subshell())return;
  if(P.inScript()){P.status(st,false);P.loop('exit');return}
  if(P.bourne.leave(st))return; /* a shell started at the terminal: back to the one it was started from */
  if(P.unsu())return;
  P.logout();
}
function execRun(w,noAlias){var q=w.map(P.shQuote);if(noAlias&&/^\w/.test(q[0]))q[0]='\\'+q[0];P.exec(q.join(' '));P.queue(function(){execGone(P.statusNow())})}
function execBash(w){ /* dash: no options, a name with no / is looked for in PATH only (no builtin, no function), 127 or 126 and the shell ends;
                         bash: -a name, -c, -l; a failure ends a script or sh -c, not the shell at the terminal */
  var dash=P.bourne.dash(),at=P.bashAt();
  if(!dash){
    var i=0;
    for(;i<w.length&&/^-./.test(w[i]);i++){ /* internal_getopt(list, "cla:") */
      if(w[i]==='--'){i++;break}
      if(P.bashHelpOpt('exec',w[i]))return;
      for(var j=1;j<w[i].length;j++){
        var o=w[i].charAt(j);
        if(o==='c'||o==='l')continue;
        if(o==='a'){if(j===w[i].length-1)i++;break} /* -a name: the program's own name for itself, which none of these looks at */
        P.typeLine(at+'exec: -'+o+': invalid option','err');P.typeLine('exec: usage: exec [-cl] [-a name] [command [argument ...]] [redirection ...]','err');P.queue(function(){P.status(2)});return;
      }
    }
    w=w.slice(i);
  }
  if(!w.length){P.status(0);return} /* only redirections: none to keep here */
  var c=w[0],n=null,why=null;
  if(dash&&!c)why='Permission denied'; /* execve("") */
  else if(c.indexOf('/')>=0){
    n=P.find(c);
    if(!n)why=dash?'not found':'No such file or directory';
    else if(n.type==='d')why=dash?'Permission denied':'Is a directory';
    else if(n.type!=='f'||!P.may(n,'x')||!/x/.test(P.modeOf(n)))why='Permission denied';
    if(why&&!dash){P.typeLine(at+c+': '+why,'err');if(why!=='No such file or directory')P.typeLine(at+'exec: '+c+': cannot execute: '+why,'err')}
  }
  else{
    var hit=P.pathFind(c,function(x){return P.execOk(x)&&P.may(x,'x')},'',true);
    if(hit)n=hit.n;else why='not found';
  }
  if(why){
    if(dash||c.indexOf('/')<0)P.typeLine(at+'exec: '+c+': '+why,'err');
    var st=why==='Permission denied'||why==='Is a directory'?126:127;
    var on=!dash&&!P.inScript()&&!P.subshell(); /* bash at its prompt goes on */
    P.queue(function(){if(on)P.status(st);else execGone(st)});return
  }
  execRun(w,true); /* the program, not an alias of its name */
}
P.command({names:['exec'],noHelpFlag:true,enabled:function(p){return p.v7||p.bsd43||p.irix||p.bash},run:function(a,raw,words){
  var w=words.slice(1);
  if(P.profile.bash){execBash(w);return}
  if(!P.bourne.sh()){if(!w.length){P.failed('exec: Too few arguments.');return}execRun(w);return} /* csh */
  if(!w.length)return;
  execRun(w);
}});
v7b(['newgrp'],function(a,raw,words){
  if(P.profile.bsd43){P.typeLine(words[0]+': not found','err');P.status(1);return} /* 4.3BSD has no /bin/newgrp, and its sh no newgrp of its own (msg.c's commands: login) */ /* newgrp.c, then execl("/bin/sh", "sh", 0): a new shell, so $0 is sh and its readonly names and traps are gone */
  var w=words.slice(1),g=w.length===1&&P.colonRows('/etc/group').filter(function(r){return r[0]===w[0]})[0];
  var m=w.length!==1?'usage: newgrp groupname':!g?w[0]+': no such group':(g[3]||'').split(',').indexOf(P.st.user)<0&&g[0]!=='other'?'Sorry':'';
  if(m)P.typeLine(m);
  P.args(['sh'].concat(P.args().slice(1)));P.v7.fresh();
});
function cshNow(){return P.profile.csh&&!P.bourne.sh()}
function dash(){return !!P.bourne.dash()} /* Debian's /bin/sh running */
function oldSh(){return !P.profile.bash&&(P.profile.perror||!P.profile.csh)} /* V7's sh, and 4.3BSD's, which is V7's; IRIX's is System V's */
function shErr(x){P.failed(x)} /* the Bourne shell's failed(): the rest of the line does not run */
function stoi(x){var m=/^\d+/.exec(x);if(!m){shErr(x+': bad number');return null}return +m[0]} /* V7's stoi: its leading digits */
function bashN(name,a,fatal){ /* bash's get_numeric_arg: null after an error (fatal: the line ends, as break's does) */
  var x=a[0];
  function no(m){if(fatal)P.failed(P.bashAt()+name+': '+m);else{P.typeLine(P.bashAt()+name+': '+m,'err');P.status(1)}return null}
  if(a.length>1)return no('too many arguments');
  if(!/^\s*[-+]?\d+\s*$/.test(x))return no(x+': numeric argument required');
  return parseInt(x,10);
}
function loopN(what,a){ /* break [n], continue [n]: bash's, and the Bourne shell's; csh's take no n, and V7's continue ignores one (xec.c) */
  if(P.profile.bash&&!dash()&&!P.loops()){P.typeLine(P.bashAt()+what+": only meaningful in a `for', `while', or `until' loop",'err');P.queue(function(){P.status(0)});return} /* bash's check_loop_level, before it reads n: no loop here, as at the prompt or in a ( ) (loop_level = 0) */
  if(cshNow()&&P.profile.bsd43&&!P.loops()){P.failed(what+': Not in while/foreach.');return} /* 4.3BSD csh's dobreak/docontin: bferr with no loop */
  if(cshNow()||a[0]===undefined||(what==='continue'&&oldSh())){P.loop(what);return}
  if(!P.profile.bash&&!P.loops())return; /* the Bourne shell reads n only inside a loop (xec.c: execbrk=loopcnt, and stoi only then) */
  var n=P.profile.bash?bashN(what,a,true):stoi(a[0]);
  if(n===null)return;
  if(P.profile.bash&&n<1){P.typeLine(P.bashAt()+what+': '+a[0]+': loop count out of range','err');P.status(1);P.loop('break',1e9);return} /* bash: out of every loop */
  P.loop(what,Math.max(n,1)); /* sh: break 0 is break 1 */
}
builtin(['break'],function(a){loopN('break',a)});
builtin(['continue'],function(a){loopN('continue',a)});
builtin(['.'],function(a,raw,words){ /* . file: its commands, read and run by this shell. bash's (and its source): . file [arguments], looked for
                                          along PATH and then here; V7's: no arguments, along PATH, and failed() when it is not there */
  if(cshNow()){P.typeLine(P.profile.notFound.replace('%s',words[0]),'err');return}
  var bash=P.profile.bash,me=words[0],f=words[1];
  function no(m,st){P.typeLine(m,'err');P.status(st||1)}
  if(f===undefined){if(bash){no(P.bashAt()+me+': filename argument required');P.typeLine(me+': usage: '+me+' filename [arguments]','err');P.queue(function(){P.status(2)})}return}
  var n=null,x;
  if(f.indexOf('/')>=0)n=P.unread(P.find(f))||null;
  else{var hit=P.pathFind(f,function(x){return x.type!=='d'},'',true);if(hit)n=P.unread(hit.n);else if(bash&&(x=P.unread(P.find(f)))&&x.type!=='d')n=x}
  if(!n){if(bash)no(P.bashAt()+f+': No such file or directory');else shErr(f+': not found');return}
  if(n.type==='d'){if(bash)no(P.bashAt()+me+': '+f+': is a directory');else shErr(f+': not found');return}
  if(n.prot){if(dash())no(P.bashAt()+me+': cannot open '+f+': Permission denied',2);else if(bash)no(P.bashAt()+f+': Permission denied');else shErr(f+': not found');return} /* dash: sh: 1: .: cannot open f: Permission denied */
  P.runScript(P.text(n),bash&&words.length>2?words.slice(2):undefined,{name:f,src:true});
});
builtin(['shift'],function(a){
  if(cshNow()){ /* csh's doshift: shift [variable], argv when none */
    var k=a[0]||'argv';
    if(k==='argv'){var A=P.args();if(A.length<2){shErr('shift: No more words.');return}A.splice(1,1);P.status(0);return}
    if(!P.has(P.shvars,k)){shErr(k+': Undefined variable.');return}
    var w=P.shwords[k],L=(w&&w.s===P.shvars[k]?w.w:P.shvars[k].split(/\s+/).filter(Boolean)).slice();
    if(!L.length){shErr('shift: No more words.');return}
    L.shift();P.shvars[k]=L.join(' ');P.shwords[k]={s:P.shvars[k],w:L};P.status(0);return;
  }
  var A=P.args(),have=Math.max(A.length-1,0);
  if(P.profile.bash){ /* bash: shift [n]; more than $# fails and says nothing */
    if(dash()&&a.length&&!/^\s*\+?\d+\s*$/.test(a[0])){P.failed(P.bashAt()+'shift: Illegal number: '+a[0],2);if(!P.subExit(['2'])&&P.inScript())P.loop('exit');P.queue(function(){P.status(2)});return} /* dash's number(): an error that ends the line (real trixie dash 0.5.12, g7-eng/real/n2.out) */
    var n=a.length?bashN('shift',a,false):1;
    if(n===null)return;
    if(n<0){P.typeLine(P.bashAt()+'shift: '+a[0]+': shift count out of range','err');P.status(1);return}
    if(n>have){if(dash()){P.failed(P.bashAt()+"shift: can't shift that many",2);return}P.status(1);return} /* dash: an error that ends the line */
    A.splice(1,n);P.status(0);return;
  }
  var m=oldSh()||!a.length?1:stoi(a[0]); /* V7's shift takes no n; System V's takes one */
  if(m===null)return;
  if(m>have){shErr('cannot shift');return}
  A.splice(1,m);P.status(0);
});
function pathRead(N){if(P.profile.bash&&N.indexOf('PATH')>=0&&P.pathAssigned)P.pathAssigned()} /* bash's read PATH empties the hash table, as any assignment to PATH (real trixie bash 5.2.37) */
builtin(['read'],function(a,raw,words){
  var N=words.slice(1),S=P.stdin(),bash=P.profile.bash,o={},ID=/^[A-Za-z_]\w*$/;
  if(bash){ /* bash's options: -r keeps backslashes, -p its prompt (at the terminal), -s does not echo; the rest are taken and set aside */
    var USE='read: usage: read [-ers] [-a array] [-d delim] [-i text] [-n nchars] [-N nchars] [-p prompt] [-t timeout] [-u fd] [name ...]';
    while(N.length&&/^-./.test(N[0])){
      var x=N.shift();
      if(x==='--')break;
      if(P.bashHelpOpt('read',x))return;
      for(var j=1;j<x.length;j++){
        var ch=x.charAt(j);
        if('adinNptu'.indexOf(ch)>=0){
          var v=j+1<x.length?x.slice(j+1):N.shift();
          if(v===undefined){P.typeLine(P.bashPre()+'read: -'+ch+': option requires an argument','err');P.typeLine(USE,'err');P.queue(function(){P.status(2)});return}
          o[ch]=v;break;
        }
        if('ers'.indexOf(ch)<0){P.typeLine(P.bashPre()+'read: -'+ch+': invalid option','err');P.typeLine(USE,'err');P.queue(function(){P.status(2)});return}
        o[ch]=true;
      }
    }
  }
  if(dash()&&!N.length){P.typeLine(P.bashAt()+'read: arg count','err');P.status(2);return} /* dash's read needs a name */
  function notId(k){if(bash){P.typeLine(P.bashPre()+'read: `'+k+"': not a valid identifier",'err');P.status(1)}else P.failed(k+': is not an identifier')}
  if(N.length&&!ID.test(N[0])){notId(N[0]);return} /* the first name is looked at before it reads (V7's readvar, bash's read) */
  var esc=!(bash&&o.r),C=[],eof=false,more=false,cut=false; /* C: the line's characters, {c, q}: q when a backslash quoted it; more: a line that goes on */
  function next(then){ /* cut: the input ended in the middle of this line, with no newline: it is read, and read still says end of input (bash, V7's readvar) */
    if(S){var l=S.length?S.shift():null;if(l!==null&&!S.length&&S.open){S.open=false;cut=true}then(l)}else P.ask(o.p===undefined||more?null:o.p,then,false,!!o.s)} /* a pipe or <: its next line; else the keyboard (the prompt only once) */
  next(got);
  function got(line){
    if(line===null)eof=true;
    else{
      for(var k=0;k<line.length;k++){
        var ch=line.charAt(k);
        if(ch!=='\\'||!esc){C.push({c:ch});continue}
        if(k===line.length-1){more=true;next(got);return} /* a backslash at the end: the line goes on in the next one (nextc's \ newline) */
        C.push({c:line.charAt(++k),q:true});
      }
      if(cut)eof=true;
    }
    if(eof&&!C.length){N.forEach(function(k){if(ID.test(k))P.env[P.bashVars.ref(k)]=''});if(bash&&!N.length)P.env.REPLY='';pathRead(N);P.status(1);return} /* end of input: each name is set to nothing (V7's readvar, bash's read) */
    var all=C.map(function(x){return x.c}).join('');
    if(bash&&!N.length){P.env.REPLY=all;P.status(eof?1:0);return} /* no name: the line as it is, in REPLY */
    for(var i=0;i<N.length;i++)if(!ID.test(N[i])){notId(N[i]);return}
    var V=N.map(function(){return ''}),j=0,n=0;
    if(bash){ /* bash's read.def and get_word_from_string: a word ends at an IFS character, with the IFS white space around it, and runs
                 of that white space are one break; the last name takes the rest, less the IFS white space at its end, unless that rest
                 is one word and its break. Leading IFS white space goes; a character a backslash quoted is never a break */
      var ifs=typeof P.env.IFS==='string'?P.env.IFS:' \t\n',sep=function(x){return !!x&&!x.q&&ifs.indexOf(x.c)>=0},ws=function(x){return sep(x)&&/[ \t\n]/.test(x.c)};
      var word=function(){ /* the next word from j, and j past its break */
        while(ws(C[j]))j++;
        var w='';while(j<C.length&&!sep(C[j]))w+=C[j++].c;
        var white=ws(C[j]);if(j<C.length)j++;
        while(ws(C[j]))j++;
        if(white&&sep(C[j])&&!ws(C[j])){j++;while(ws(C[j]))j++} /* white space, then one other IFS character: one break */
        return w;
      };
      while(ws(C[j]))j++;
      for(;n<N.length-1;n++)V[n]=j<C.length?word():'';
      if(j<C.length){
        var at=j,w1=word();
        if(j<C.length){var e=C.length;while(e>at&&ws(C[e-1]))e--;for(V[n]='';at<e;at++)V[n]+=C[at].c}
        else V[n]=w1;
      }
    }
    else{ /* V7's readvar: while names are left, every IFS character ends a word, leading ones too; the last name takes the rest as it is */
      var ifs=typeof P.env.IFS==='string'?P.env.IFS:' \t\n';
      for(;j<C.length;j++){
        if(n<N.length-1&&!C[j].q&&ifs.indexOf(C[j].c)>=0)n++;
        else V[n]+=C[j].c;
      }
    }
    N.forEach(function(k,i){P.env[P.bashVars.ref(k)]=V[i]});pathRead(N); /* bash's nameref: the variable it names */
    P.status(eof?1:0);
  }
});
function testExpr(w,name){ /* name: the command's, for bash's error; a number bash cannot read is thrown as {bad} */
  function num(x){
    if(!P.profile.bash){var v=parseInt(x,10);return isNaN(v)?0:v} /* V7's test.c: atoi, so a word that is not a number is 0 */
    if(dash()&&(x===undefined||!/^\s*[-+]?\d+\s*$/.test(x)))throw {bad:P.bashAt()+name+': Illegal number: '+(x===undefined?'':x)};
    if(x===undefined||!/^\s*[-+]?\d+\s*$/.test(x))throw {bad:P.bashAt()+name+': '+(x===undefined?'':x)+': integer expression expected'};
    return parseInt(x,10);
  }
  function one(i){
    var t=w[i];
    if(t==='!'){var r=one(i+1);return {v:!r.v,i:r.i}}
    if(P.profile.bash&&!dash()&&t==='-v'&&w[i+1]!==undefined)return {v:P.vSet(w[i+1]),i:i+2}; /* bash's -v name: is it set (real trixie bash 5.2.37, g3-eng/real/c10.out) */
    if(P.profile.bash&&/^-[hL]$/.test(t)&&w[i+1]!==undefined){var l=P.find(w[i+1],true,false,true);return {v:!!l&&l.type==='s',i:i+2}} /* bash: a symbolic link (lstat); V7's and 4.3BSD's test had no -h */
    if(/^-[frwdszn]$/.test(t)||t==='-x'&&(P.profile.bash||P.profile.sysv)){ /* -x: not in V7's test, nor 4.3BSD's */
      var x=w[i+1],n=x===undefined?null:P.named(x);
      if(t==='-z')return {v:!x,i:i+2};
      if(t==='-n')return {v:!!x,i:i+2};
      if(t==='-d')return {v:!!n&&n.type==='d',i:i+2};
      if(t==='-f')return {v:!!n&&n.type!=='d',i:i+2};
      if(t==='-s')return {v:!!n&&P.fsize(n)>0,i:i+2};
      return {v:P.access(n,t.charAt(1)),i:i+2}; /* -r -w -x: access(2), what its mode lets who is logged in do */
    }
    var op=w[i+1],y=w[i+2];
    if(op==='=='&&P.profile.bash){if(dash())throw {bad:P.bashAt()+name+': '+t+': unexpected operator'};op='='} /* bash's ==; dash's test has none */
    if(op==='='||op==='!=')return {v:(t===y)===(op==='='),i:i+3};
    if(/^-(eq|ne|lt|le|gt|ge)$/.test(op||'')){
      var a=num(t),b=num(y);
      return {v:{'-eq':a===b,'-ne':a!==b,'-lt':a<b,'-le':a<=b,'-gt':a>b,'-ge':a>=b}[op],i:i+3};
    }
    return {v:!!t,i:i+1};
  }
  if(!w.length)return false;
  var r=one(0);
  while(r.i<w.length){
    var c=w[r.i],q=one(r.i+1);
    r={v:c==='-o'?r.v||q.v:r.v&&q.v,i:q.i};
  }
  return r.v;
}
cmd('test','check a condition','test expr',['succeeds or fails, and says nothing. -f file, -d folder, -r readable, -w writable, -s not empty, -z or -n a string, = and != strings, -eq -ne -lt -le -gt -ge numbers, ! not, -a and, -o or. a string on its own is true if it is not empty.','','[ expr ], with the ] as its own last word, is the same as test expr.'],function(a,raw,words){if(P.profile.v7){v7test(words.slice(1));return}runTest(words.slice(1),'test')},true);
function runTest(w,name){try{P.status(testExpr(w,name)?0:1)}catch(e){if(!e||!e.bad)throw e;P.typeLine(e.bad,'err');P.queue(function(){P.status(2)})}}
function v7test(av){ /* V7's test.c: exp(), e1() and so on as it has them; a missing word is "argument expected", exit 255 */
  var ap=0,ac=av.length;
  function bad(s){throw {v7test:'test: '+s}}
  function nxt(mt){if(ap>=ac){if(mt){ap++;return null}bad('argument expected')}return av[ap++]}
  function exp(){var p=e1();if(nxt(1)==='-o')return exp()|p;ap--;return p}
  function e1(){var p=e2();if(nxt(1)==='-a')return e1()&p;ap--;return p}
  function e2(){if(nxt(0)==='!')return e3()?0:1;ap--;return e3()}
  function e3(){
    var a=nxt(0),p2,i1,i2,n;
    if(a==='('){var p=exp();if(nxt(0)!==')')bad(') expected');return p}
    if(a==='-r'||a==='-w'){n=P.named(nxt(0));return n&&P.access(n,a.charAt(1))?1:0}
    if(a==='-d'||a==='-f'){n=P.named(nxt(0));return n&&(n.type==='d')===(a==='-d')?1:0}
    if(a==='-s'){n=P.named(nxt(0));return n&&P.fsize(n)>0?1:0}
    if(a==='-t'){if(ap>=ac)return P.piped()?0:1;return nxt(0)==='1'&&P.piped()?0:1} /* isatty */
    if(a==='-n')return nxt(0)!==''?1:0;
    if(a==='-z')return nxt(0)===''?1:0;
    p2=nxt(1);
    if(p2===null)return a!==''?1:0;
    if(p2==='=')return nxt(0)===a?1:0;
    if(p2==='!=')return nxt(0)!==a?1:0;
    if(a==='-l'){i1=p2.length;p2=nxt(0)}else i1=atoi(a);
    i2=atoi(nxt(0));
    var r={'-eq':i1===i2,'-ne':i1!==i2,'-gt':i1>i2,'-lt':i1<i2,'-ge':i1>=i2,'-le':i1<=i2}[p2];
    if(r===undefined)bad('unknown operator '+p2);
    return r?1:0;
  }
  function atoi(x){var m=/^\s*-?\d+/.exec(x||'');return m?parseInt(m[0],10):0}
  if(ac<1){P.status(1);return}
  try{P.status(exp()?0:1)}catch(e){if(!e||!e.v7test)throw e;P.typeLine(e.v7test,'err');P.queue(function(){P.status(255)})}
}
builtin(['['],function(a,raw,words){ /* V7 had no [: its machine switches it off */
  var w=words.slice(1);
  if(w[w.length-1]!==']'){P.typeLine('[: missing ]','err');return}
  runTest(w.slice(0,-1),'[');
});
cmd('expr','evaluate an expression','expr arg ...','prints the value. + - * / % and comparisons, spaces between everything.',function(a,raw,words){
  var w=words.slice(1),v=w[0];
  if(P.profile.perror&&!w.length){P.typeLine('syntax error','err');return}
  if(P.profile.bsd43&&{length:2,substr:4,index:3}[v]===w.length){ /* 4.3BSD's expr.y: length s, substr s from n (from 1; before 1 its loop runs off the end: nothing), index s chars (where
                                                                      the first of them is, from 1, else 0) */
    var r=v==='length'?String(w[1].length):v==='substr'?((parseInt(w[2],10)||0)<1?'':w[1].slice((parseInt(w[2],10)||0)-1).slice(0,Math.max(0,parseInt(w[3],10)||0)))
      :String((function(){for(var k=0;k<w[1].length;k++)if(w[2].indexOf(w[1].charAt(k))>=0)return k+1;return 0})());
    P.typeLine(r);P.status(r==='0'||r===''?1:0);return;
  }
  for(var i=1;i<w.length;i+=2){
    var o=w[i],x=w[i+1],n=parseInt(v,10),m=parseInt(x,10);
    if(x===undefined||(/^[-+*\/%]$/.test(o)&&(isNaN(n)||isNaN(m)))){P.typeLine('expr: syntax error','err');return}
    if(P.profile.bsd43&&/^[\/%]$/.test(o)&&!m){P.typeLine('Floating exception (core dumped)','err');P.status(136);return} /* the VAX traps an integer divide by 0 (SIGFPE), and csh says how expr died */
    var ops={'+':n+m,'-':n-m,'*':n*m,'/':m?Math.trunc(n/m):0,'%':m?n%m:0, /* the old machines just said 0 */
'=':v===x?1:0,'!=':v!==x?1:0,'<':n<m?1:0,'>':n>m?1:0,'<=':n<=m?1:0,'>=':n>=m?1:0};
    v=P.has(ops,o)?ops[o]:undefined;
    if(v===undefined){P.typeLine('expr: syntax error','err');return}
  }
  P.typeLine(String(v));
  P.status(String(v)==='0'||v===''?1:0);
});
function showEnv(){
  if(P.profile.bsd43){ /* 4.3BSD's login.c: HOME, SHELL, TERM, USER and PATH, in that order (no LOGNAME); printenv keeps the environment's order, what setenv added after */
    var E=P.env,F=['SHELL','TERM','USER','PATH'];
    P.say(['HOME='+P.st.home].concat(F.filter(function(k){return k==='USER'||P.has(E,k)}).map(function(k){return k+'='+(k==='USER'&&!P.has(E,k)?P.st.user:E[k])}),
      Object.keys(E).filter(function(k){return F.indexOf(k)<0&&k!=='HOME'}).map(function(k){return k+'='+E[k]})));
    return;
  }
  if(P.profile.irix){ /* SVR3's login.c: HOME, PATH, LOGNAME, SHELL, MAIL and TZ, in that order; then what was added after, in its order */
    var V=P.env,G=['PATH','SHELL','MAIL','TZ'];
    P.say(['HOME='+P.st.home].concat(P.has(V,'PATH')?['PATH='+V.PATH]:[],['LOGNAME='+P.st.user],G.slice(1).filter(function(k){return P.has(V,k)}).map(function(k){return k+'='+V[k]}),
      Object.keys(V).filter(function(k){return G.indexOf(k)<0&&k!=='HOME'&&k!=='LOGNAME'}).map(function(k){return k+'='+V[k]})));
    return;
  }
  P.say(['HOME='+P.st.home,'LOGNAME='+P.st.user].concat(P.envRows()));
}
cmd('printenv','print the environment','printenv [ name ]','prints the environment, or the one variable named.',function(a){
  if(!a[0]){showEnv();return}
  if(P.has(P.env,a[0]))P.typeLine(P.env[a[0]]);
});
function fnRows(){return P.fn?[].concat.apply([],P.fn.names().map(P.fn.text)):[]} /* the functions after the variables: bash's set, System V's printnam (name(){, its body, }) */
cmd('set','print the shell variables','set',function(pr){ /* the page of csh's set (csh.js) and bash's (examples/linux) too */
  if(pr.csh)return ['set [ name [ = word ] ] ...',['prints the variables the shell knows about.','',
    'set name   sets name to the null string.',
    'set name = word   sets name to the single word.',
    'set name = ( wordlist )   sets name to the list of words in wordlist; file names in it are expanded.',
    'several may be given on one line.'].concat(pr.perror?['','in a bourne shell (sh), set only prints its variables.']:[])];
  if(pr.bash)return ['set [-abefhkmnptuvxBCEHPT] [-o option-name] [--] [-] [arg ...]',['with no arguments, prints the variables the shell knows about.','',
    'the options, and -o with an option name, are taken and change nothing here.',
    '--   assign any remaining arguments to the positional parameters.',
    '-    the same, when arguments follow it.',
    'arg ...   the first word that is not an option, and those after it, become the positional parameters $1, $2 ... ($# and $@).']];
  return [null,['prints the variables the shell knows about.']];
},function(a){ /* the Bourne shell's: set [ -flags [ arg ... ] ] (V7's xec.c SYSSET and args.c options): the flags are taken and change nothing here; the args become $1 ... */
  if(!a.length&&P.profile.v7&&P.bourne.sh()){ /* V7's namscan(printnam): every name the shell has, in the order of its tree (strcmp's): HOME and PATH from
                                                    login, IFS, PS1 and PS2 from sh itself, and what has been set since; a value's own newlines and tabs as they print */
    var V=P.v7.vars(),O=[];
    Object.keys(V).sort().forEach(function(k){(k+'='+V[k]).split('\n').forEach(function(l){O.push(P.detab(l))})});
    P.say(O);return;
  }
  if(!a.length){var h=P.homeVar();P.say((h===null||P.has(P.env,'HOME')?[]:['HOME='+h]).concat(['IFS=','LOGNAME='+P.st.user,'PS1=$ ','PS2=> ']).concat(P.envRows()).concat(fnRows()));return} /* HOME: not when it is unset (Debian), nor twice when it is a variable */
  var r=a.slice(),sv=P.profile.irix&&P.bourne.sh();
  if(r[0].charAt(0)==='-'){
    var f=r.shift();
    if(!(f==='--'&&!oldSh())&&/[^xnvtsierku]/.test(f.slice(1))){if(P.bourne.v7sh())P.xtrace(false);shErr(f+': bad option(s)');return} /* -- ends the flags on System V's sh. V7's and 4.3BSD's options() clear -x and -v before they look at the letters, so a bad one leaves them off (real 4.3BSD: set -x, then set -z a: "+ set -z a ", "-z: bad option(s)", and the next command is not traced) */
    if(P.bourne.v7sh())P.xtrace(/x/.test(f)); /* V7's options(): any set -flags clears -x and -v first, then sets those given (set +x is $1) */
    else if(sv&&f==='-')P.xtrace(false);else if(sv&&/x/.test(f))P.xtrace(true); /* SVR3's args.c options(): set - turns -x and -v off, -x sets it, and the others stay */
    if((P.bourne.v7sh()||sv)&&/u/.test(f))P.shFlags({u:true}); /* -u: a parameter not set is an error from now on (only set +u, on System V's, takes it off) */
  }
  else if(sv&&r[0].charAt(0)==='+'){var g=r.shift();if(/x/.test(g))P.xtrace(false);if(/u/.test(g))P.shFlags({u:false})} /* set +x, set +u: off */
  if(r.length)P.args([P.args()[0]].concat(r));
  if(P.bourne.v7sh())P.shFlags({d:true}); /* V7's options() writes $- again at every set with arguments */
  P.status(0);
});
cmd('ln','make a link','ln target [ newname ]',function(pr){
  var v7=!pr.perror&&!pr.csh,D=['gives a file a second name. they are the same file.'];
  return v7?[null,D]:['ln [ -s ] target [ newname ]',D.concat(['','-s   makes a symbolic link instead: a name that holds the path of target, which is followed wherever the name is used. target need not exist, and a relative one is taken from the folder the link is in.'])];
},function(a){
  var v7=!P.profile.perror&&!P.profile.csh,bsd=P.profile.perror;
  if(!v7&&a[0]==='-s'&&a.length>1){ /* 4.3BSD's ln -s (symlink(2)), and System V's on IRIX: the new name holds the path as given */
    var tail=a[1].split('/').pop(),name=a[2]||tail,at=P.norm(name),d=P.find(at);
    if(d&&d.type==='d'){name=name.replace(/\/+$/,'')+'/'+tail;at=P.norm(name)} /* into a folder: its last name */
    var ex=P.find(at,true,false,true);
    if(a[1].length>1023){P.typeLine(bsd?name+': File name too long':'ln: cannot create '+name,'err');return} /* symlink(2): a path of MAXPATHLEN (1024) or more is ENAMETOOLONG */
    if(ex||!P.canWrite(at)){if(!bsd)P.typeLine('ln: cannot create '+name,'err');else if(ex)P.typeLine(name+': File exists','err');else P.oopsW('',name);return} /* 4.3BSD: perror(to) */
    P.symlink(at,a[1],'lrwxr-xr-x'); /* 0777 less the umask */
    return;
  }
  if(P.profile.v7){v7ln(a);return}
  if(P.profile.bsd43){bsdln(a);return}
  if(!a.length){P.say(P.profile.perror?['Usage: ln [ -s ] f1','or: ln [ -s ] f1 f2','ln [ -s ] f1 ... fn d2']:['Usage: ln target [ newname ]']);return}
  var n=P.named(a[0]),to=P.norm(a[1]||a[0].split('/').pop());
  if(!n&&!v7&&!bsd){P.typeLine('ln: cannot access '+a[0],'err');return} /* System V's cp/mv/ln (SysIII and SVR2 mv.c, and Solaris's): stat() of the source failed */
  if(!n||n.type==='d'||n.prot){P.typeLine('ln: can\'t link '+a[0],'err');return}
  var ex=P.find(to,true);
  if(!ex&&(P.isImmutable(n)||P.immutable(to))){P.notPermitted('ln',a[1]||a[0].split('/').pop(),a[0]);return} /* no hard link to an immutable file, nor in an immutable folder */
  if(ex||!P.canWrite(to)){P.typeLine('ln: cannot create '+(a[1]||a[0]),'err');return}
  var dir=P.find(P.dirOf(to),true);
  dir.kids[to.split('/').pop()]=n;
});
function bsdln(a){ /* 4.3BSD's ln.c, hard links: ln [ -f ] f1 [ f2 ], or f1 ... fn d2; linkit() names a folder target folder/tail, and
                     a link(2) that fails is perror(): of the new name when it is there (EEXIST), of f1 when f1 cannot be found, else of the new name */
  var A=a.slice(),force=false;
  if(A[0]==='-f'){force=true;A.shift()}
  function usage(){P.say([['Usage: ln [ -s ] f1','err'],['or: ln [ -s ] f1 f2','err'],['ln [ -s ] f1 ... fn d2','err']]);P.status(1)}
  if(!A.length){usage();return}
  if(A.length===1)A.push('.');
  var last=A[A.length-1],ld=P.find(last);
  if(A.length>2&&!(ld&&ld.type==='d')){usage();return}
  var r=0;
  A.slice(0,-1).forEach(function(from){
    var n=P.named(from),to=last;
    if(!force&&n&&n.type==='d'&&!n.prot){P.typeLine(from+' is a directory');r=1;return}
    if(ld&&ld.type==='d')to=last.replace(/\/+$/,'')+'/'+from.slice(from.lastIndexOf('/')+1);
    var at=P.norm(to),up=P.find(P.dirOf(at),true),why=null;
    if(P.find(at,true,false,true))why=[to,'File exists'];
    else if(!n)why=[from,P.why(from)];
    else if(!up||up.type!=='d')why=[to,up?'Not a directory':'No such file or directory'];
    else if(n.type==='d'&&!P.isRoot())why=[to,'Not owner'];
    else if(n.prot||!P.canWrite(at))why=[to,'Permission denied'];
    if(why){P.typeLine(why[0]+': '+why[1],'err');r=1;return}
    up.kids[at.split('/').pop()]=n;
  });
  P.status(r);
}
function v7ln(a){ /* V7's ln.c: ln [ -f ] target [ newname ]; into a folder it keeps the name; link(2) failing is perror("ln") */
  var A=a.slice(),force=A[0]==='-f';
  if(force)A.shift();
  if(A.length<1||A.length>2){P.typeLine('Usage: ln target [ newname ]');return}
  var np=A[0].slice(A[0].lastIndexOf('/')+1),n=P.named(A[0]);
  if(!n){P.typeLine('ln: '+A[0]+' does not exist');return}
  if(!force&&n.type==='d'){P.typeLine('ln: '+A[0]+' is a directory');return}
  var arg2=A.length>1?A[1]:np,d=P.find(arg2),name=d&&d.type==='d'?arg2+'/'+np:arg2,to=P.norm(name),up=P.find(P.dirOf(to),true);
  function no(why){P.typeLine('ln: '+why,'err')}
  if(!up||up.type!=='d'){no(up?'Not a directory':'No such file or directory');return}
  if(P.find(to,true,false,true)){no('File exists');return}
  if(n.type==='d'&&!P.isRoot()){no('Not owner');return} /* a folder: only the super-user may link one */
  if(!P.canWrite(to)){no('Permission denied');return}
  up.kids[to.split('/').pop()]=n;
}
cmd('du','how much disk a folder uses','du [ -s ] [ name ... ]','prints the size of each folder under name, in 512-byte blocks.',function(a){
  var S=/s/.test(flags(a)),F=operands(a),L=[];
  function walk(n,at,top){
    var t=Math.ceil(P.fsize(n)/512);
    if(n.type==='d'&&!n.prot)Object.keys(n.kids).sort().forEach(function(k){if(k!=='.'&&k!=='..')t+=walk(n.kids[k],at+'/'+k,false)});
    if((n.type==='d'&&!S)||top)L.push(t+'\t'+at);
    return t;
  }
  (F.length?F:['.']).forEach(function(x){
    var n=P.find(x);
    if(!n){P.typeLine(x+' not found','err');return}
    walk(n,x,true);
  });
  P.say(L);
});

})(window.Phosphor);
