/* PHOSPHOR-9 terminal: SET-UP's FILES key (f7, before the machine's own keys). The visitor's own files on this machine, the
   ones the browser keeps for them (made or changed here; not /tmp, which the machine clears), downloaded from the browser
   itself: all of them as one tar file (POSIX ustar, which any tar reads), or one at a time under its own name. Nothing is
   sent anywhere: the file is made in the page and handed to the browser's own download.
   In the tar each file has its path from the machine's root, its mode, owner, size and modification time as the machine
   has them; a folder of the visitor's own is there too (so an empty one comes back), a symbolic link as one, and a second
   name for a file already in it as a hard link. A binary is its bytes exactly (a V7 a.out is the PDP-11 a.out cc made);
   text is the lines as the machine keeps them, each ending in a newline (LF), in UTF-8, on every machine (MS-DOS, CP/M,
   VMS and TOPS-20 too: the terminal keeps their text as lines, not as the CR LF or records of their disks). A binary
   whose bytes the machine does not keep (only its size: a copy of one of the system's own programs, 4.3BSD's a.out) is
   left out, and the list says so.
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE. */
(function(PH){
'use strict';

function latin(s){var b=new Uint8Array(s.length);for(var i=0;i<s.length;i++)b[i]=s.charCodeAt(i)&255;return b}
function utf8(s){return /[^\x00-\x7f]/.test(s)?new TextEncoder().encode(s):latin(s)}
function bytesOf(n){ /* a file's bytes, or null when the machine keeps only its size */
  if(typeof n.raw==='string')return latin(n.raw); /* what a program wrote, a byte a character */
  if(n.bin){
    if(typeof n.store==='string'&&n.store.indexOf('v7-aout/')===0&&n.body==null){ /* V7: what cc and ld made, kept as base64 (machines/v7-1979/aout.js) */
      if(PH.v7aout)return PH.v7aout.host.content(n);
      var s=PH.saved(n.store);return typeof s==='string'?latin(atob(s)):null; /* after a reload, before any program has run */
    }
    var B=Array.isArray(n.body)?n.body:null;
    if(!B)return null;
    if(B.length===1){var b=B[0];return latin(typeof b==='string'?b:String(b[0]))} /* a program kept with its bytes as its one line (CP/M, MS-DOS) */
  }
  return utf8(PH.bytes(n));
}
function table(path){ /* name -> [id, group id] from /etc/passwd or /etc/group, where the machine has one */
  var n=PH.find(path,true),T=Object.create(null),pw=path==='/etc/passwd';
  function id(x){return /^\d+$/.test(x)&&+x<=4294967295} /* glibc's: a row whose id (and a user's group id) is not one that fits in 32 bits is not there (real trixie: id says no such user) */
  if(n&&!n.bin)PH.colonRows(path).forEach(function(f){if(f.length>3&&id(f[2])&&(!pw||id(f[3])))T[f[0]]=[+f[2],+f[3]]}); /* not one a program was copied over */
  return T;
}

/* what there is to download: {items: [{path, n, type: 'f' | 'd' | 's' | 'h', bytes, link}], out: [paths left out]}, or null */
function collect(){
  var L=PH.ownFiles&&PH.ownFiles();
  if(!L)return null;
  var items=[],out=[],first=new Map();
  L.sort(function(a,b){return a[0]<b[0]?-1:a[0]>b[0]?1:0});
  L.forEach(function(e){
    var p=e[0],n=e[1];
    if(n.type==='d'){if(e[2])items.push({path:p,n:n,type:'d'});return} /* a folder of the system's that only changed comes with what is in it */
    if(n.type==='s'){items.push({path:p,n:n,type:'s',link:String(n.sym||'')});return}
    if(n.type!=='f'||n.dev)return; /* a device is the machine's, not a file to take away */
    if(first.has(n)){items.push({path:p,n:n,type:'h',link:first.get(n)});return}
    var b=null;try{b=bytesOf(n)}catch(x){console.error(x)}
    if(!b){out.push(p);return}
    first.set(n,p);items.push({path:p,n:n,type:'f',bytes:b});
  });
  return {items:items,out:out};
}

/* ---------- the tar file: POSIX.1-1988 ustar, 512-byte blocks ---------- */
function field(h,at,len,b){h.set(b.subarray(0,len),at)}
function octal(h,at,len,v){ /* octal digits and their NUL, left as it is (with no room for the NUL, the whole field, which tar reads too); a number
                                 too big for that in base 256 (the top bit of the first byte set, then the number big-endian), as GNU tar writes
                                 and reads one (a uid over 16777215) */
  v=isFinite(v)?Math.min(Math.max(0,Math.floor(v)),9007199254740991):0;var o=v.toString(8); /* a whole number that is exact here and fits the field, never text such as NaN */
  if(o.length<=len){field(h,at,len,latin(o.padStart(len-1,'0')));return}
  for(var i=at+len-1;i>at;i--){h[i]=v%256;v=Math.floor(v/256)}
  h[at]=128;
}
function split(p){ /* [name, prefix] as ustar holds a path: up to 100 bytes, the rest (up to 155) in front at a slash; null when it does not fit */
  var b=utf8(p);
  if(b.length<=100)return [b,new Uint8Array(0)];
  for(var i=Math.min(b.length-1,155);i>0;i--)if(b[i]===47&&b.length-i-1<=100&&b.length-i-1>0)return [b.subarray(i+1),b.subarray(0,i)];
  return null;
}
function header(x,ids,size){
  var n=x.n,dir=x.type==='d',nm=split(x.path.replace(/^\/+/,'')+(dir?'/':'')),lk=utf8(x.type==='h'?x.link.replace(/^\/+/,''):x.link||''); /* a hard link names a path in the archive, as the file's own is */
  if(!nm||lk.length>100)return null;
  var h=new Uint8Array(512),own=String(n.owner||''),grp=String(n.group||''),pw=ids.pw[own],gid=grp&&ids.gr[grp]?ids.gr[grp][0]:pw?pw[1]:0;
  if(!grp)for(var g in ids.gr)if(ids.gr[g][0]===gid){grp=g;break}
  field(h,0,100,nm[0]);
  octal(h,100,8,parseInt(PH.octMode(n),8)&4095);
  octal(h,108,8,pw?pw[0]:0);octal(h,116,8,gid);
  octal(h,124,12,size);octal(h,136,12,(+n.date||0)/1000);
  h[156]=dir?53:x.type==='s'?50:x.type==='h'?49:48; /* '5' folder, '2' symbolic link, '1' hard link, '0' file */
  field(h,157,100,lk);
  field(h,257,8,latin('ustar\u000000'));
  if(/^[\x21-\x7e]{1,31}$/.test(own))field(h,265,32,latin(own));
  if(/^[\x21-\x7e]{1,31}$/.test(grp))field(h,297,32,latin(grp));
  octal(h,329,8,0);octal(h,337,8,0);
  field(h,345,155,nm[1]);
  h.fill(32,148,156);
  var sum=0;for(var i=0;i<512;i++)sum+=h[i];
  octal(h,148,7,sum); /* six digits and a NUL, the space after them kept */
  return h;
}
function tar(items){ /* the archive's parts, and the paths that could not go in */
  var parts=[],out=[],len=0,ids={pw:table('/etc/passwd'),gr:table('/etc/group')},moved=new Map(); /* moved: a file whose first name could not go in -> the file (its next name goes in with its bytes), then that name */
  items.forEach(function(x){
    if(x.type==='h'&&moved.has(x.n)){var mv=moved.get(x.n);x=typeof mv==='string'?{path:x.path,n:x.n,type:'h',link:mv}:{path:x.path,n:x.n,type:'f',bytes:mv.bytes,was:true}}
    var b=x.type==='f'?x.bytes:null,h=header(x,ids,b?b.length:0);
    if(!h){out.push(x.path);if(x.type==='f')moved.set(x.n,x);return}
    if(x.was)moved.set(x.n,x.path);
    parts.push(h);len+=512;
    if(b&&b.length){parts.push(b);len+=b.length;if(b.length%512){parts.push(new Uint8Array(512-b.length%512));len+=512-b.length%512}}
  });
  len+=1024;parts.push(new Uint8Array(1024)); /* two blocks of zeros end it */
  if(len%10240)parts.push(new Uint8Array(10240-len%10240)); /* whole records of 20 blocks, as tar writes them */
  return {parts:parts,out:out};
}

/* ---------- the download ---------- */
function download(name,parts,type){
  var u=URL.createObjectURL(new Blob(parts,{type:type})),a=document.createElement('a');
  a.href=u;a.download=name;a.hidden=true;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(u)},60000);
}
function tarName(){
  var c=PH.catalog[PH.machine],d=new Date();
  return 'phosphor-'+(PH.machine||'terminal')+(c&&c.year?'-'+c.year:'')+'-files-'+d.getFullYear()+'-'+PH.p2(d.getMonth()+1)+'-'+PH.p2(d.getDate())+'.tar';
}
function baseName(p){return p.split('/').pop()||'file'}
function plural(n,w){return n+' '+w+(n===1?'':'s')}

/* what a machine offers besides the visitor's files (VMS: what its line printer has printed), listed after them and
   downloaded one at a time: PH.offerDownload({name: 'LPA0.LIS', about: 'what the line printer printed', get: function(){...}}),
   get giving the bytes as a string (a byte a character), or null when there is nothing. The machine keeps them itself
   (PH.save), so that they are there after a reload */
var OFFERS=[];
PH.offerDownload=function(o){OFFERS.push(o)};
function offers(){
  return OFFERS.map(function(o,i){var s=null;try{s=o.get()}catch(x){console.error(x)}return s?{name:String(o.name),about:o.about,bytes:latin(String(s)),value:'+'+i}:null}).filter(Boolean);
}

function filesKey(su,said){
  var C=collect(),X=offers();
  if(!C){su.page('files',['this machine does not keep your files.']);return}
  var F=C.items.filter(function(x){return x.type==='f'||x.type==='h'});
  if(!C.items.length&&!X.length){
    su.page('files',['you have no files of your own on this machine.','','files you make or change here are kept in this browser, and can be downloaded from here.']
      .concat(C.out.length?['','left out (the machine keeps only their size):'].concat(C.out.map(function(p){return '  '+p})):[]));
    return;
  }
  var size=F.reduce(function(t,x){return t+(x.type==='f'?x.bytes.length:0)},0),items=!C.items.length?[{text:'you have no files of your own on this machine.'}]:[
    {text:'your files on this machine: '+plural(F.length,'file')+', '+plural(size,'byte')+'.'},
    {text:''},
    {text:'all of them: '+tarName(),value:'*'},
    {text:''},
    {text:'or one of them:'}
  ];
  F.forEach(function(x){
    var b=x.type==='f'?x.bytes:C.items.filter(function(y){return y.path===x.link})[0].bytes;
    items.push({text:x.path+'  '+plural(b.length,'byte'),value:x.path});
  });
  C.items.forEach(function(x){if(x.type==='s')items.push({text:x.path+' -> '+x.link+'  (in the tar file only)',value:x.path,disabled:true})});
  if(C.out.length){
    items.push({text:''},{text:'left out (the machine keeps only their size):',dim:true});
    C.out.forEach(function(p){items.push({text:'  '+p,dim:true})});
  }
  if(X.length){
    items.push({text:''},{text:'and from the machine:'});
    X.forEach(function(x){items.push({text:x.name+'  '+plural(x.bytes.length,'byte')+(x.about?'  ('+x.about+')':''),value:x.value})});
  }
  su.choose('files',items,function(v){
    if(v===null)return;
    var now=collect(),name,msg='';
    if(!now){su.say('this machine does not keep your files.');return}
    if(v.charAt(0)==='+'){
      var o=offers().filter(function(y){return y.value===v})[0];
      if(!o){filesKey(su,'that has gone.');return}
      name=o.name;
      download(name,[o.bytes],'application/octet-stream');
    }else if(v==='*'){
      var t=tar(now.items);
      name=tarName();
      if(t.out.length)msg=' '+plural(t.out.length,'name')+' too long for a tar file left out.';
      download(name,t.parts,'application/x-tar');
    }else{
      var at=function(p){return now.items.filter(function(y){return y.path===p})[0]},x=at(v);
      if(x&&x.type==='h')x=at(x.link);
      if(!x||!x.bytes){filesKey(su,'that file has gone.');return}
      name=baseName(v);
      download(name,[x.bytes],'application/octet-stream');
    }
    filesKey(su,'downloading '+name+'.'+msg);
  });
  if(said)su.say(said);
}

/* given now, before any machine's file has loaded, so that it is f7's first: a machine's key may close SET-UP (VMS's CONSOLE),
   and this one never does */
PH.setupKey({label:'FILES',help:'your own files on this machine, to download: all of them as one tar file, or one at a time',run:function(su){filesKey(su)}});
PH.setup(function(P){
  var c=P.catalog[P.machine];
  if(P.profile.persist===false||c&&c.saves==='own')P.setupKeys=P.setupKeys.filter(function(k){return k.label!=='FILES'}); /* the machine keeps its files its own way (its disk), or the site keeps none */
});
})(Phosphor);
