/* origin: phosphor:engine/commands/files.js @ v1.0.0 */
/* PHOSPHOR-9 terminal: file commands (ls, cat, cd, pwd).
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE.

   Each Phosphor.command({...}) adds one command:
     names   first name is the real one, the rest are synonyms
     help    one line for the help list (leave out to hide the command)
     path    where its program file appears in the file tree (/bin/ls)
     man     the manual page: what, syn (synopsis), desc and bugs (lists of lines), or function(profile) giving them
     run     function(args, rawLine): args are lowercased words after the name
     enabled optional function(profile): return false to leave the command out
     hidden  true to keep it out of help (xyzzy)
   Everything the engine offers is on window.Phosphor (P below), e.g. P.say, P.find. */
(function(P){
'use strict';

P.command({names:['ls'],core:true,help:'list files',path:'/bin',
  man:function(pr){ /* V7's ls has no -R; 4.3BSD's and System V's (IRIX) have */
    var v7=!pr.perror&&!pr.csh;
    return {what:'list contents of directory',syn:v7?'ls [ -ladsi ] [ name ... ]':pr.sysv&&pr.csh?'ls [ -RaAdCxlogniFs ] [ name ... ]':'ls [ -laAdsiFR ] [ name ... ]',desc:[
    'for each folder named, lists its contents; for each file, repeats its name. with no name, lists the working directory, in alphabetical order. the files named come first, then the folders, each in alphabetical order.',
    '',
    pr.sysv&&pr.csh?'-l   long listing: mode, links, owner, group, size in bytes and the time of last change.':'-l   long listing: mode, links, owner, size in bytes and the time of last change.',
    '-d   for a folder, list the folder itself and not what is in it.',
    v7?'-a   also list . and .., the folder itself and the one above it, which are otherwise left out.':'-a   also list names beginning with a dot, which are otherwise hidden. this includes . and .., the folder itself and the one above it.',
    v7?null:'-A   as -a, but without . and ..'+(pr.perror?'; always on for the super-user.':'.'),
    pr.perror?'-s   give the size of each file in kilobytes, before its name, and the total for each folder.':'-s   give the size of each file in 512-byte blocks, before its name, and the total for each folder.',
    '-i   for each file, print the i-number in the first column of the report.'].concat(v7?[]:[
    '-F   mark folders with a trailing / and executable files with a trailing *.',
    '-R   recursively list the folders found, each after a blank line and its name, then the folders in it, before the next.'].concat(pr.sysv&&pr.csh?[
    '-C   list in columns, reading down; -x in columns, reading across. without them, one name a line.',
    '-o   and -g: the long listing without the group, or without the owner. -n gives their numbers instead of their names.']:[])).filter(function(x){return x!==null})}},
  run:function(a){
    /* the ls of V7, 4.3BSD or IRIX (System V's). V7's skips a letter it does not know, -F and -R among them, and takes only its first word
       as options: any after it are names (ls -l -a: "-a not found") */
    var bsd=P.profile.perror,v7=!bsd&&!P.profile.csh,sys5=!bsd&&!v7,first=v7&&a.length&&a[0].charAt(0)==='-'?a[0]:'';
    var fl=v7?first:a.filter(function(x){return x.charAt(0)==='-'}).join(''),long=/l/.test(fl)||P.profile.irix&&/[nog]/.test(fl),all=/a/.test(fl),self=/d/.test(fl),typed=!v7&&/F/.test(fl),blocks=/s/.test(fl),inodes=/i/.test(fl),
        rec=!v7&&/R/.test(fl),want=v7?a.slice(first?1:0):a.filter(function(x){return x.charAt(0)!=='-'}),L=[],dirs=[];
    /* V7's own: -r reverses the order, -t sorts newest first (-u and -c by the same time here), -g shows the group for the owner */
    var rev=v7&&/r/.test(fl),byTime=v7&&/t/.test(fl),grp=v7&&/g/.test(fl),force=(v7||P.profile.bsd43||P.profile.irix)&&/f/.test(fl);
    /* -f (V7's, 4.3BSD's and IRIX's ls.c fflg): -a, and no -l, -s, -t or -r; every name given, a file too, is read as a folder (V7's
       and 4.3BSD's find no entries in a file, IRIX's opendir will not open one), its names listed in the order its directory has them
       on the disk (diskNames: a new name takes the first slot an old one left). V7's and IRIX's ignore -d with it ("ltype=='d' &&
       dflg==0 || fflg"); 4.3BSD's -d still lists the names themselves */
    if(force){all=true;long=false;blocks=false;byTime=false;rev=false}
    /* the names beginning with a dot: V7's readdir leaves out only . and .. without -a, so it lists the others always; 4.3BSD's
       and IRIX's leave out every one without -a or -A (-A: all but . and ..), and 4.3BSD's sets -A for the super-user
       ("Aflg = getuid() == 0") */
    var almost=v7||/A/.test(fl)||P.profile.bsd43&&P.isRoot();
    function order(x,y,kx,ky){var r=byTime&&x.date-y.date?(y.date>x.date?1:-1):kx<ky?-1:kx>ky?1:0;return rev?-r:r}
    var GN=new Map(),IDS=new Map(); /* -g: each owner's group name, looked up once; IDS: IRIX's owners and groups, the same */
    function row(name,n){ /* -l's row; with -g, the group /etc/group gives the owner's group number in /etc/passwd ("%-6d" when it has none) */
      if(P.profile.bsd43&&/g/.test(fl)){ /* 4.3BSD's -g: the group too, after the owner (its number when /etc/group has none) */
        if(!GN.has(n.owner)){var pb=P.pwnam(n.owner),gb=pb?pb[3]:'0',hb=P.colonRows('/etc/group').filter(function(r){return r[2]===gb})[0];GN.set(n.owner,hb?hb[0]:gb)}
        return P.longRow(name,n,GN.get(n.owner));
      }
      if(P.profile.irix){var go=/g/.test(fl),oo=/o/.test(fl);return P.longRow(name,n,{own:oo||!go,grp:go||!oo,num:/n/.test(fl),ids:IDS})} /* SVR3.1's ls.c: -o and -g leave out the other, -n gives numbers */
      if(!grp)return P.longRow(name,n);
      if(!GN.has(n.owner)){var pw=P.pwnam(n.owner),gid=pw?pw[3]:'0',g=P.colonRows('/etc/group').filter(function(r){return r[2]===gid})[0];GN.set(n.owner,g?g[0]:gid)}
      return P.longRow(name,Object.assign({},n,{owner:GN.get(n.owner)}));
    }
    if(!want.length)want=['.'];
    function plain(name,n){ /* -i the inode, -s the size: 4.3BSD's in kilobytes, V7's (nblock()) and System V's (st_blocks) in 512-byte blocks; -F a mark for what it is */
      return (inodes?String(P.ino(name)).padStart(5)+' ':'')+(blocks?String(Math.ceil(P.fsize(n)/(bsd?1024:512))).padStart(4)+' ':'')+name+
        (!typed?'':n.type==='s'?'@':n.type==='d'?'/':n.bin||/^-..x/.test(n.mode||'')?'*':'');
    }
    function shut(n){return n.prot||!P.may(n,'r')} /* a folder it cannot read */
    function across(names,raw,tot){ /* on a terminal: Berkeley's ls in columns, reading down; System V's (raw: the names alone, tot: the total line) as below */
      if(sys5)return sysv(names,raw,tot);
      names=!P.profile.perror||P.piped()||!names.length?names:P.inColumns(names);
      return tot?[tot].concat(names):names;
    }
    function sysv(names,raw,tot){ /* SVR4's ls.c: -C when isatty(1). colwidth is 2 (3 with -F, +6 with -i, +5 with -s) more than the longest name; the
                                     columns $COLUMNS or the terminal's width allow (80 if under 20 or over 160); pem() fills them down, the total
                                     taking the first place; column() pads each to the next multiple of colwidth, or ends the line once two more would not fit */
      var E=tot?[tot].concat(names):names;
      if(P.piped()||!E.length)return E;
      if(P.profile.irix&&!/[Cx]/.test(fl))return E; /* IRIX's ls is SVR3's: one name a line, terminal or not, unless -C (or -x) asks for columns */
      var e=P.env.COLUMNS,nc=e!=null?parseInt(e,10)||0:P.columns();
      if(nc<20||nc>160)nc=80;
      var cw=2+(typed?1:0)+(inodes?6:0)+(blocks?5:0)+raw.reduce(function(m,x){return Math.max(m,x.length)},0),ncols=cw>nc?1:Math.floor(nc/cw);
      if(ncols===1)return E;
      var nrows=Math.floor((E.length-1)/ncols)+1,R=[],l='';
      for(var r=0;r<nrows;r++){
        for(var c=0;c<ncols;c++){
          var k=P.profile.irix&&/x/.test(fl)?r*ncols+c:nrows*c+r;if(k>=E.length)continue; /* -x: across the rows instead */
          if(l){if((Math.floor(l.length/cw)+2)*cw>nc){R.push(l);l=''}else do l+=' ';while(l.length%cw)}
          l+=E[k];
        }
        if(l){R.push(l);l=''}
      }
      return R;
    }
    function sub(dir,k){ /* the name of a folder inside dir: 4.3BSD's cat() leaves off a dir of ".", System V's makename() keeps it ("./src") */
      return bsd&&(dir==='.'||dir==='')?k:dir+(/\/$/.test(dir)?'':'/')+k;
    }
    /* the names given are looked at first, each one not found said there and then; then they are sorted (compar(), fcmp()): files
       before folders, each by name, and with -d all of them by name together */
    var F=[];
    want.forEach(function(w){
      var n=P.find(w),l=P.find(w,true,true,true),isLink=l&&l.type==='s'&&!/\/$/.test(w)&&(long||!n||n.type!=='d'); /* a symbolic link: lstat's, unless it names a folder and there is no -l */
      if(!isLink&&!n){L.push(v7?w+' not found':[w+' not found','err']);return} /* V7's ls.c gstat(): printf, to the standard output, and it still exits 0; 4.3BSD's and System V's to the error output */
      F.push({w:w,n:isLink?l:n,link:isLink,dir:!isLink&&!self&&n.type==='d'});
    });
    if(force&&!(bsd&&self))F.forEach(function(f){f.dir=true});
    F.sort(function(x,y){return x.dir!==y.dir?(x.dir?1:-1):v7?order(x.n,y.n,x.w,y.w):x.w<y.w?-1:x.w>y.w?1:0});
    var files=[];
    F.forEach(function(f){
      var w=f.w,n=f.n,shown;
      if(f.link||n.type==='d'&&!f.dir)files.push(long?row(w,n):plain(w,n));
      else if(!f.dir){var abs=P.norm(w),key=abs.split('/').pop(),up=P.find(P.dirOf(abs),true);shown=w.replace(/[^\/]*(\/\.?)*$/,up&&up.kids&&up.kids[key]===n?key:n.name);files.push(long?row(shown,n):plain(shown,n))}
      else dirs.push([v7?w:w.replace(/^~(?=\/|$)/,P.st.home),n]);
    });
    L=L.concat(long?files:across(files,want)); /* 4.3BSD's formatf: in columns on a terminal, as a folder's are; System V's widths are all the names given */
    /* -R: after a folder, the folders in it, each in full before the next (4.3BSD's subdirs list, System V's dfirst chain), never . or ..;
       the folders named are titled only when there are more than one. The shell gave ls ~ as the home folder's name. A folder already
       on the way down (a loop) is not gone into again; a name longer than the system's limit stops it: 4.3BSD's cat() says
       "filename too long" and ls exits, System V's opendir fails as it would for a folder it cannot read */
    var todo=dirs.map(function(d){return {name:d[0],n:d[1],title:want.length>1}}).reverse();
    function gap(){ /* the blank line before a folder: V7's title always has one; 4.3BSD's and System V's only after something listed (not after what went to the error output) */
      if(v7||L.some(function(l){return !Array.isArray(l)||l[1]!=='err'}))L.push('');
    }
    while(todo.length){
      var d=todo.pop(),n=d.n,name=d.name;
      if(shut(n)||force&&sys5&&n.type!=='d'){ /* 4.3BSD's getdir says so in place of the title; V7's readdir after it; System V's rddir
                      after it, as it cannot open it: "can not access directory" */
        if(bsd){if(d.up)L.push('');else gap();L.push([name+' unreadable','err']);continue}
        if(d.title){gap();L.push(name+':')}
        if(v7){L.push(name+' unreadable');continue} /* V7's readdir(): printf too */
        L.push(['can not access directory '+name,'err']);continue;
      }
      var ents;
      if(force)ents=n.type!=='d'?[]:P.diskNames(n).map(function(k){return [k,k==='.'?n:k==='..'?n.parent:n.kids[k]]});
      else{
        ents=Object.keys(n.kids).filter(function(k){return all||almost||k.charAt(0)!=='.'});
        if(!force&&!v7)ents.sort(); /* V7's: sorted below, . and .. with the rest */
        ents=ents.map(function(k){return [k,n.kids[k]]});
        if(all)ents=[['.',n],['..',n.parent]].concat(ents);
      }
      if(v7&&!force)ents.sort(function(x,y){return order(x[1],y[1],x[0],y[0])}); /* compar(): . and .. sorted in with the rest */
      if(bsd&&ents.some(function(e){return name.length+e[0].length+2>1024})){L.push(['ls: filename too long','err']);P.status(1);break}
      if(d.title){gap();L.push(name+':')}
      var tot=null;
      if(long||blocks){ /* with -s too; in V7's and System V's 512-byte blocks, 4.3BSD's in kilobytes (kbytes(dbtob()) of the blocks all together) */
        var t=0;ents.forEach(function(e){t+=Math.ceil(P.fsize(e[1])/(bsd?1024:512))});tot='total '+t;
      }
      if(long){L.push(tot);ents.forEach(function(e){L.push(row(e[0],e[1]))})}
      else L=L.concat(across(ents.map(function(e){return plain(e[0],e[1])}),ents.map(function(e){return e[0]}),tot));
      if(!rec)continue;
      for(var i=ents.length-1;i>=0;i--){
        var k=ents[i][0],kid=ents[i][1],up=d,loop=false;
        if(kid.type!=='d'||k==='.'||k==='..')continue;
        for(;up&&!loop;up=up.up)loop=up.n===kid;
        if(loop)continue;
        var p=sub(name,k);
        todo.push({name:p,n:sys5&&p.length>1024?{prot:true}:kid,title:true,up:d});
      }
    }
    P.say(L);
  }});

P.command({names:['cat'],core:true,help:'print a file',path:'/bin',
  man:{what:'catenate and print',syn:'cat file ...',desc:[
    'prints each file in turn. with no file, it reads the standard input.',
    '',
    'locked files cannot be opened, and neither can folders.'],bugs:[
    'cat of a program prints exactly what you deserve.']},
  run:function(a){
    var show=function(L){P.say(L)},o='';
    if(P.profile.bsd43){ /* 4.3BSD's cat.c: -n numbers the lines, -b only those not blank, -s squeezes blank lines to one, -v shows control
                            characters as ^X and ^? and the eighth bit as M-, -e (with -v) a $ at each line's end, -t (with -v) tabs as ^I; -u is accepted */
      while(a.length&&/^-./.test(a[0])&&'unbsvet'.indexOf(a[0].charAt(1))>=0){o+=a[0].charAt(1);a=a.slice(1)} /* cat.c: argv[1][1] alone counts (-et is -e); a letter it does not know ends the options, and that word is a file */
      if(o){
        var b=/b/.test(o),num=b||/n/.test(o),sq=/s/.test(o),e=/e/.test(o),t=/t/.test(o),v=e||t||/v/.test(o),k=0,blank=false;
        var raw=false,vis=function(l){if(!v)return l;var r='';l=raw?l:bytes(l);for(var i=0;i<l.length;i++){var c=l.charCodeAt(i)&255;if(c===9&&!t){r+='\t';continue}if(c>=128){r+='M-';c-=128}r+=c<32?'^'+String.fromCharCode(c+64):c===127?'^?':String.fromCharCode(c)}return r};
        var bytes=function(l){ /* a character past ASCII is the bytes of its UTF-8, as the terminal sent them and wc -c counts them; a file a program wrote as bytes (raw) is a byte a character */
          if(!/[^\x00-\x7f]/.test(l))return l;try{return unescape(encodeURIComponent(l))}catch(e){return unescape(encodeURIComponent(l.replace(/[\ud800-\udfff]/g,'\ufffd')))}};
        show=function(L){var R=[];L.forEach(function(l,i){
          if(sq&&l===''){if(blank)return;blank=true}else blank=false;
          var x=vis(l)+(e&&!(L.open&&i===L.length-1)?'$':'');
          if(num&&!(b&&l===''))x=String(++k).padStart(6)+'\t'+x;
          R.push(x)});R.open=L.open;P.say(R)};
      }
    }
    if(!a.length){P.input([],show);return} /* its pipe, or the keyboard until ^D */
    a.forEach(function(x){
      var n=P.unread(P.find(x));
      if(!n||n.prot||n.type==='d')P.oops('',x,n,P.profile.irix?'cat: cannot open '+x:"cat: can't open "+x); /* SVR3.1's cat.c: cannot open */
      else if(n.bin)P.typeLine('^G^A^@^@^D^P^@^@^@^@^@^@^A^@'+n.name+'^@^H^@^@','dim');
      else if(P.zeroDev(n))P.zeroFlow(Infinity); /* NULs until ^C */
      else if(n.body){if(o){raw=!!n.raw;show(P.text(n));raw=false}else P.say(P.body(n))}
    });
  }});

P.command({names:['cd'],core:true,help:'change directory',
  man:{what:'change working directory',syn:'cd [ dir ]',desc:[
    'makes dir the working directory. with no argument, goes home. understands ~, . and .. in any path.',
    '',
    'a locked folder is a bad directory.']},
  run:function(a){
    var t=a[0]||P.st.home,n=P.find(t);
    if(!n||n.type!=='d'||n.prot||!P.may(n,'x')){
      if(P.profile.csh&&!P.profile.perror&&!P.bourne.sh())P.typeLine(t+': '+(!n?'No such file or directory':n.type!=='d'?'Not a directory':'Permission denied'),'err'); /* IRIX's csh: 4.3BSD's dfollow(), perror(dir) */
      else if(P.profile.bsd43&&P.bourne.sh())P.typeLine(P.prp()+t+': bad directory','err'); /* 4.3BSD's /bin/sh is V7's: failed(a, baddir) (real 4.3BSD: "s2: /nonexist: bad directory") */
      else P.oops('',t,n&&!P.may(n,'x')?{prot:true}:n,P.prp()+t+': bad directory');
      P.failed(null);return} /* sh's failed(baddir) and csh's error(): the rest of the line does not run */
    P.st.cwd=P.pathOf(n);
  }});

P.command({names:['pwd'],core:true,path:'/bin',
  man:{what:'print working directory',syn:'pwd',desc:[
    'prints the full name of the working directory.']},
  run:function(a,raw,w){
    if(P.profile.bash){ /* bash's own pwd: -L the working directory as cd left it (the default), -P with no symbolic links in it */
      var phys=false;
      if(!P.bashOpts('pwd',(w||[]).slice(1),'PL','pwd [-LP]',function(c){phys=c==='P'}))return;
      var n=phys&&P.find(P.st.cwd);
      if(n){P.typeLine(P.pathOf(n));return}
    }
    P.typeLine(P.st.cwd);
  }});

})(window.Phosphor);
