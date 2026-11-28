/* origin: phosphor:engine/commands/vi.js @ v1.0.0 */
/* PHOSPHOR-9 terminal: vi, the visual editor, drawn on the glass through P.fullscreen.
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE.
   Motions: h j k l w b e W B E 0 ^ $ | f F t T ; , % { } H M L G n N / ? ' ` + - and counts.
   Changes: i I a A o O r R x X s S J ~ d c y < > D C Y p P u U . with named registers.
   Keys: ctrl-f b d u e y g l. Colon commands: w q wq x e r f set s d g, and a line number. */
(function(P){
'use strict';

function Vi(name,S,o){
  o=o||{};
  var B43=!!P.profile.bsd43,V={next:null}; /* 4.3BSD's: ex 3.7 under it (below); next: what to do once the screen is left (vi's Q, :q, :!) */
  var L=[''],r=0,c=0,top=0,mode='cmd',msg='',file=name||'',dirty=false,done,ro=false; /* ro: the file was not writable when it was read (ex's READONLY, vim's 'readonly') */
  var MAXCOUNT=100000,MAXTEXT=1000000; /* a count no one means: enough to do its work, not enough to hang the tab */
  var count=0,op=null,opCount=0,pending=null,reg='"',regs={},exLine='',exKind=':',marks={};
  var undo=null,snapped=false,uline=null,lastF=null,search=null,last=null,cur=[],changed=false,noRec=false,replaying=false;
  var nu=false,typed=[],insCount=1,insKeys=true,lastSub=null;
  var VIM=!!P.profile.bash,nocp=VIM&&!!o.nocp,warned=false,clean=''; /* vim: compatible as vi, as Debian's vim.tiny is; 'nocompatible' (o.nocp) by its names ex and view,
                                                            as trixie's is: short file messages (shortmess=filnxtToOS) and the ruler */

  function line(){return L[r]}
  function scroll(by,reset){
    var m=L.length-1,f=function(x){return by>0?Math.min(m,x+by):Math.max(0,x+by)};
    r=f(r);top=f(top);
    if(reset)c=first(r);
  }
  function clamp(){
    r=Math.max(0,Math.min(L.length-1,r));
    var max=mode==='cmd'?Math.max(0,L[r].length-1):L[r].length;
    c=Math.max(0,Math.min(max,c));
  }
  function bell(m){if(m)msg=m;P.click(1,420)}
  function snap(){
    none=false; /* 4.3BSD: text typed into an empty buffer */
    changed=true;dirty=true;
    if(!snapped){undo={L:L.slice(),r:r,c:c};snapped=true}
    if(!uline||uline.r!==r)uline={r:r,t:L[r]};
    if(VIM&&ro&&!warned){warned=true;msg='W10: Warning: Changing a readonly file'} /* vim's change_warning, once */
  }
  function info(){
    if(nocp)return '"'+(file||'[No Name]')+'"'+(dirty?' [Modified]':'')+' '+L.length+' line'+(L.length===1?'':'s')+' --'+Math.floor(100*(r+1)/L.length)+'%--'; /* with the ruler, no line n of m */
    return '"'+(file||'No file')+'"'+(dirty?' [Modified]':'')+' line '+(r+1)+' of '+L.length+' --'+Math.floor(100*(r+1)/L.length)+'%--';
  }
  function fileInfo(f,cut,wrote,fresh,T){ /* ex's iostats: what it read or wrote. cut: a last line with no newline, which it ends with one. vim (Linux) counts bytes.
                                             fresh: a file the write made. T: lines read in, not the buffer's */
    T=T||L;
    var n=T.reduce(function(a,t){return a+t.length+1},0)-(cut?1:0),u=P.profile.bash?' byte':' character';
    if(nocp)return '"'+f+'"'+(fresh?' [New]':'')+(ro&&!wrote&&T===L?' [readonly]':'')+(cut?' [noeol]':'')+' '+T.length+'L, '+n+'B'+(wrote?' written':'');
    return '"'+f+'"'+(ro&&!wrote?(P.profile.bash?' [readonly]':' [Read only]'):'')+(cut?' [Incomplete last line]':'')+' '+L.length+' line'+(L.length===1?'':'s')+', '+n+u+(n===1?'':'s')+(wrote&&P.profile.bash?' written':'');
  }
  function load(f){
    var n=P.unread(P.named(f));
    if(!n&&P.find(f,true))n={prot:true}; /* behind a locked folder: there, and not to be read */
    if(n&&n.type==='d'){msg='"'+f+'" Is a directory';return}
    if(n&&n.prot){msg='"'+f+'" Permission denied';return}
    if(!n){L=[''];r=c=top=0;dirty=false;file=f;ro=!!o.ro;clean='';msg='"'+f+'" '+(nocp?'[New]':'[New file]');return}
    ro=!!o.ro||!n.dev&&!P.mayWrite(n); /* one who is logged in may not write, its owner too (4.3BSD's ex_io.c, vim's check_readonly); o.ro: vim's -R, and view */
    L=P.text(n);var cut=L.open;L=L.length?L.slice():['']; /* the copy has no open end: every line it writes ends with a newline */
    r=c=top=0;dirty=false;file=f;msg=fileInfo(f,cut);clean=L.join('\n'); /* clean: the text as read or written, which an undo may come back to */
    undo=null;uline=null;marks={};
  }
  function write(f,bang){
    if(B43){try{msg=writeOut(f||file||err('No file|No current filename'),1,dol(),bang,false);return true}catch(x){if(x&&x.exm!==undefined){msg=x.exm;return false}throw x}}
    var to=f||file,same=to===file;
    if(!to){msg=VIM?'E32: No file name':'No current filename';return false}
    if(same&&ro&&!bang){msg=P.profile.bash?"E45: 'readonly' option is set (add ! to override)":'"'+to+'" File is read only';return false}
    var n=same&&ro&&P.profile.bash?P.named(to):null,m=n&&n.mode,lift=!!n&&n.owner===P.st.user&&!P.isImmutable(n); /* vim's :w! makes its owner's file writable for the write, then puts its mode back */
    if(lift)n.mode=P.modeOf(n).slice(0,2)+'w'+P.modeOf(n).slice(3);
    var fresh=nocp&&!P.named(to),ok=P.writeFile(to,L,false);
    if(lift){if(m)n.mode=m;else delete n.mode}
    if(!ok){msg='"'+to+'" Permission denied';return false}
    if(same&&bang&&P.profile.bash)ro=false; /* :w! resets 'readonly' */
    if(!file)file=to;
    if(to===file){dirty=false;clean=L.join('\n')}
    msg=fileInfo(to,false,true,fresh);
    return true;
  }
  function quit(){V.next={k:'quit'};if(S){S.close();done()}} /* vim's Ex mode has no screen to close */

  /* ---------- drawing: long lines wrap, tabs go to every eighth column ---------- */
  function expand(t){
    var o='';
    for(var i=0;i<t.length;i++){
      var ch=t.charAt(i);
      if(ch==='\t')o+=' '.repeat(8-o.length%8);else o+=ch;
    }
    return o;
  }
  function dispCol(t,col){return expand(t.slice(0,col)).length}
  function gut(i){return (B43?opt.number.v:nu)?String(i+1).padStart(6)+'  ':''}
  function heightOf(i){return Math.max(1,Math.ceil((gut(i).length+expand(L[i]).length)/S.cols))}
  function render(){
    var R=S.rows-1;
    clamp();
    if(r<top)top=r;
    var used=0,i;
    for(i=top;i<=r;i++)used+=heightOf(i);
    while(used>R&&top<r){used-=heightOf(top);top++}
    var out=[],cr=0,cc=0;
    for(i=top;i<L.length&&out.length<R;i++){
      var txt=gut(i)+expand(L[i]);
      if(i===r){
        var at=gut(i).length+dispCol(L[i],c);
        if(mode==='cmd'&&L[i].charAt(c)==='\t')at=gut(i).length+dispCol(L[i],c+1)-1;
        cr=out.length+Math.floor(at/S.cols);cc=at%S.cols;
      }
      var k=0;
      do{out.push(txt.slice(k,k+S.cols));k+=S.cols}while(k<txt.length);
    }
    out=out.slice(0,R);
    while(out.length<R)out.push('~');
    if(mode==='hit'){ /* ex's lines below the text, the screen scrolled up for them, until a key */
      var H=out.concat(hitL,['[Hit return to continue]']).slice(-S.rows);S.draw(H,S.rows-1,Math.min(S.cols-1,24));return;
    }
    var bottom=mode==='ex'?exKind+exLine:msg;
    if(nocp&&mode!=='ex'&&bottom.length<S.cols-18)bottom=bottom.padEnd(S.cols-18)+ruler(top,i-1);
    out.push(bottom.slice(0,S.cols));
    if(mode==='ex'){cr=R;cc=Math.min(S.cols-1,bottom.length)}
    S.draw(out,cr,cc);
    if(msg&&mode!=='ex')S.say(msg);
  }

  function ruler(a,b){ /* vim's ruler: line,column in bytes, and the screen column after a dash where that differs (0-1 on an empty line); then
                          where the lines a to b on the screen are in the file: All, Top, Bot or the percentage above them */
    var t=L[r],cb=unescape(encodeURIComponent(t.slice(0,c))).length+1,cv=mode==='cmd'&&t.charAt(c)==='\t'?dispCol(t,c+1):dispCol(t,c)+1;
    var below=L.length-1-b,pos=!a&&below<=0?'All':!a?'Top':below<=0?'Bot':Math.floor(a*100/(a+below))+'%';
    return ((r+1)+','+(!t.length?'0-1':cb===cv?cb:cb+'-'+cv)).padEnd(14)+pos;
  }

  /* ---------- motions: each gives where the cursor lands, and how an operator should treat it ---------- */
  function cls(ch,big){if(!ch||/\s/.test(ch))return 0;if(big)return 1;return /\w/.test(ch)?1:2}
  function wordFwd(n,big){
    var y=r,x=c;
    while(n-->0){
      var k=cls(L[y].charAt(x),big);
      if(k)while(x<L[y].length&&cls(L[y].charAt(x),big)===k)x++;
      for(;;){
        if(x>=L[y].length){if(y>=L.length-1){x=Math.max(0,L[y].length-(n>0?1:0));return {r:y,c:x}}y++;x=0;if(!L[y].length)break;continue}
        if(cls(L[y].charAt(x),big))break;
        x++;
      }
    }
    return {r:y,c:x};
  }
  function wordBack(n,big){
    var y=r,x=c;
    while(n-->0){
      x--;
      for(;;){
        if(x<0){if(y===0)return {r:0,c:0};y--;x=L[y].length-1;if(!L[y].length)break;continue}
        if(cls(L[y].charAt(x),big))break;
        x--;
      }
      if(x>=0){var k=cls(L[y].charAt(x),big);while(x>0&&cls(L[y].charAt(x-1),big)===k)x--}else x=0;
    }
    return {r:y,c:x};
  }
  function wordEnd(n,big){
    var y=r,x=c;
    while(n-->0){
      x++;
      for(;;){
        if(x>=L[y].length){if(y>=L.length-1)return {r:y,c:Math.max(0,L[y].length-1),inc:true};y++;x=0;continue}
        if(cls(L[y].charAt(x),big))break;
        x++;
      }
      var k=cls(L[y].charAt(x),big);
      while(x<L[y].length-1&&cls(L[y].charAt(x+1),big)===k)x++;
    }
    return {r:y,c:x,inc:true};
  }
  function first(y){var m=L[y].search(/\S/);return m<0?Math.max(0,L[y].length-1):m}
  function findCh(k,ch,n){
    var x=c,dir=k==='f'||k==='t'?1:-1,t=L[r];
    while(n-->0){
      x=dir>0?t.indexOf(ch,x+1):x>0?t.lastIndexOf(ch,x-1):-1;
      if(x<0)return null;
    }
    if(k==='t')x--;
    if(k==='T')x++;
    return {r:r,c:x,inc:dir>0};
  }
  function para(dir,n){
    var y=r;
    while(n-->0&&y>=0&&y<L.length){
      y+=dir;
      while(y>0&&y<L.length-1&&L[y].trim())y+=dir;
    }
    y=Math.max(0,Math.min(L.length-1,y));
    return {r:y,c:0};
  }
  function match(){
    var pairs={'(':')','[':']','{':'}',')':'(',']':'[','}':'{'},y=r,x=c,t=L[y];
    while(x<t.length&&!pairs[t.charAt(x)])x++;
    if(x>=t.length)return null;
    var o=t.charAt(x),m=pairs[o],dir='([{'.indexOf(o)>=0?1:-1,depth=0;
    for(;;){
      var ch=L[y].charAt(x);
      if(ch===o)depth++;
      else if(ch===m&&--depth===0)return {r:y,c:x,inc:true};
      x+=dir;
      if(x<0||x>=L[y].length){
        y+=dir;
        if(y<0||y>=L.length)return null;
        x=dir>0?0:L[y].length-1;
      }
    }
  }
  function find(re,dir,y,x){
    var n=L.length,g=P.safeRe(re.source,'g'+(re.ignoreCase?'i':'')); /* one, its lastIndex set for each line */
    for(var k=0;k<=n;k++){
      var at=((y+dir*k)%n+n)%n,t=L[at],hit=-1;
      if(dir>0){
        g.lastIndex=k===0?x+1:0;
        var m=g.exec(t);
        if(m)hit=m.index;
      }
      else{
        var m2,lim=k===0?x:t.length+1,b=-1;
        g.lastIndex=0;
        while((m2=g.exec(t))&&m2.index<lim){b=m2.index;if(!m2[0].length)g.lastIndex++}
        hit=b;
      }
      if(hit>=0)return {r:at,c:hit};
    }
    return null;
  }
  function again(flip){
    if(!search){bell('No previous regular expression');return null}
    var dir=flip?-search.dir:search.dir,t=find(search.re,dir,r,c);
    if(!t)bell('Pattern not found');
    return t;
  }
  function pageH(){return Math.max(1,S.rows-2)}
  function simple(k,n,given){
    switch(k){
      case 'h':case 'ArrowLeft':case 'Backspace':case 'C-h':return {r:r,c:Math.max(0,c-n)};
      case 'l':case ' ':case 'ArrowRight':return {r:r,c:Math.min(L[r].length-(op?0:1),c+n)};
      case 'j':case 'ArrowDown':case 'C-n':case 'C-j':return r+n<L.length?{r:r+n,c:c,lw:true}:null;
      case 'k':case 'ArrowUp':case 'C-p':return r-n>=0?{r:r-n,c:c,lw:true}:null;
      case '+':case 'Enter':case 'C-m':return r+n<L.length?{r:r+n,c:first(r+n),lw:true}:null;
      case '-':return r-n>=0?{r:r-n,c:first(r-n),lw:true}:null;
      case '0':return {r:r,c:0};
      case '^':return {r:r,c:first(r)};
      case '$':{var y=Math.min(L.length-1,r+n-1);return {r:y,c:Math.max(0,L[y].length-1),inc:true}}
      case '|':return {r:r,c:Math.min(Math.max(0,L[r].length-1),n-1)};
      case 'w':return wordFwd(n,false);
      case 'W':return wordFwd(n,true);
      case 'b':return wordBack(n,false);
      case 'B':return wordBack(n,true);
      case 'e':return wordEnd(n,false);
      case 'E':return wordEnd(n,true);
      case 'G':{var g=given?Math.min(n,L.length)-1:L.length-1;return {r:g,c:first(g),lw:true}}
      case 'H':{var h=Math.min(L.length-1,top+n-1);return {r:h,c:first(h),lw:true}}
      case 'M':{var m=Math.min(L.length-1,top+Math.floor((S.rows-1)/2));return {r:m,c:first(m),lw:true}}
      case 'L':{var o=Math.min(L.length-1,top+S.rows-2);return {r:o,c:first(o),lw:true}}
      case '{':return para(-1,n);
      case '}':return para(1,n);
      case '%':return match();
      case 'n':return again(false);
      case 'N':return again(true);
      case ';':
      case ',':{
        if(!lastF){bell();return null}
        var fk=k===';'?lastF.k:{f:'F',F:'f',t:'T',T:'t'}[lastF.k];
        return findCh(fk,lastF.ch,n);
      }
    }
    return undefined;
  }

  /* ---------- operators ---------- */
  function setReg(text,lw){
    regs['"']={t:text,lw:lw};
    if(reg!=='"')regs[reg]={t:text,lw:lw};
    reg='"';
  }
  function cut(a,b,del,lw){ /* a and b are {r,c}, b exclusive unless linewise */
    var text;
    if(lw){
      text=L.slice(a.r,b.r+1);
      if(del){
        L.splice(a.r,b.r-a.r+1);
        if(!L.length){L=[''];if(B43){none=true;msg='No lines in buffer'}}
        r=Math.min(a.r,L.length-1);c=first(r);
      }
      else{r=a.r}
      setReg(text,true);
      return;
    }
    if(a.r===b.r)text=[L[a.r].slice(a.c,b.c)];
    else text=[L[a.r].slice(a.c)].concat(L.slice(a.r+1,b.r),[L[b.r].slice(0,b.c)]);
    if(del){
      L.splice(a.r,b.r-a.r+1,L[a.r].slice(0,a.c)+L[b.r].slice(b.c));
    }
    r=a.r;c=a.c;
    setReg(text,false);
  }
  function apply(o,t){
    var n0=L.length,lines0=Math.abs(t.r-r)+1;
    apply1(o,t);
    if(B43&&t.lw&&lines0>ov('report')&&mode!=='ins')msg=lines0+' lines '+(o==='y'?'yanked':o==='d'?'deleted':o==='c'?'changed':o+'ed'); /* ex_vops.c: more than report lines */
    else if(B43&&t.lw&&o==='c'&&lines0>ov('report'))msg=lines0+' lines changed';
  }
  function apply1(o,t){
    var a={r:r,c:c},b={r:t.r,c:t.c},lw=!!t.lw;
    if(b.r<a.r||(b.r===a.r&&b.c<a.c)){var s=a;a=b;b=s}
    if(!lw&&t.inc)b={r:b.r,c:b.c+1};
    if(!lw&&t.word&&b.r>a.r&&b.c===0){b={r:b.r-1,c:L[b.r-1].length}} /* dw stops at the end of the line */
    if(o==='y'){var keep={r:r,c:c};cut(a,b,false,lw);if(lw)r=keep.r;c=lw?keep.c:a.c;return}
    if(o==='<'||o==='>'){
      if(!lw)b={r:b.r,c:0};
      snap();
      for(var y=a.r;y<=b.r;y++){
        if(!L[y])continue;
        L[y]=o==='>'?'\t'+L[y]:L[y].replace(/^(\t| {1,8})/,'');
      }
      r=a.r;c=first(r);
      return;
    }
    snap();
    if(o==='c'){
      if(lw){
        var txt=L.slice(a.r,b.r+1);
        L.splice(a.r,b.r-a.r+1,'');
        setReg(txt,true);
        r=a.r;c=0;
      }
      else cut(a,b,true,false);
      enterInsert(1);
      return;
    }
    cut(a,b,true,lw);
  }
  function enterInsert(n,kind){mode=kind||'ins';insCount=n||1;typed=[];insKeys=true;msg=''}

  /* ---------- typing text in ---------- */
  function insertKey(k){
    if(k==='Escape'||k==='C-['){
      mode='cmd';
      if(insCount>1&&insKeys&&typed.length*(insCount-1)>MAXTEXT)bell(); /* 99999i: the bell, and only what was typed */
      else if(insCount>1&&insKeys&&typed.length){
        var more=typed.join('').repeat(insCount-1),t=line();
        L[r]=t.slice(0,c)+more+t.slice(c);c+=more.length;
      }
      c=Math.max(0,c-1);
      return;
    }
    if(k==='Enter'||k==='C-m'||k==='C-j'){
      var t2=line();
      L.splice(r,1,t2.slice(0,c),t2.slice(c));
      r++;c=0;insKeys=false;
      return;
    }
    if(k==='Backspace'||k==='C-h'){
      if(c>0){L[r]=line().slice(0,c-1)+line().slice(c);c--;typed.pop()}
      else bell();
      return;
    }
    if(k==='C-u'){L[r]=line().slice(c);c=0;typed=[];return}
    if(k==='C-w'){
      var t3=line().slice(0,c),m=t3.search(/\S+\s*$/);
      if(m<0)m=0;
      L[r]=line().slice(0,m)+line().slice(c);c=m;typed=[];
      return;
    }
    var ch=k==='Tab'?'\t':k;
    if(ch.length!==1)return;
    var s=line();
    if(mode==='rep')L[r]=s.slice(0,c)+ch+s.slice(c+1);
    else L[r]=s.slice(0,c)+ch+s.slice(c);
    c++;typed.push(ch);
  }

  /* ---------- colon commands ---------- */
  function addr(s,st){
    var m;
    if(s.charAt(st.i)==='.'){st.i++;return offs(r+1)}
    if(s.charAt(st.i)==='$'){st.i++;return offs(L.length)}
    if((m=s.slice(st.i).match(/^\d+/))){st.i+=m[0].length;return offs(+m[0])}
    if(s.charAt(st.i)==="'"){var k=s.charAt(st.i+1);st.i+=2;return marks[k]?offs(marks[k].r+1):null}
    return VIM?offs(null):null;
    function offs(n){ /* vim's +n and -n after an address, or alone from the current line */
      if(!VIM)return n;
      while((m=s.slice(st.i).match(/^\s*([+-])(\d*)/))){st.i+=m[0].length;n=(n===null?r+1:n)+(m[1]==='+'?1:-1)*(m[2]===''?1:+m[2])}
      return n;
    }
  }
  function subst(a,b,rest){
    var d=rest.charAt(0),src,rep,fl='',p;
    if(!d||/\s/.test(d)){
      if(!lastSub){msg='No previous substitute';return}
      src=lastSub.src;rep=lastSub.rep;fl=rest.trim();
    }
    else{
      p=rest.split(d);
      src=p[1]||'';rep=p[2]||'';fl=p[3]||'';
      lastSub={src:src,rep:rep};
    }
    var re;
    try{re=P.safeRe(P.bre(src),/g/.test(fl)?'g':'')}catch(e){msg='Bad regular expression';return}
    var hit=-1;
    snap();
    for(var y=a;y<=b;y++){
      var ok=false,nt=L[y].replace(re,function(all){
        ok=true;
        var args=arguments;
        return rep.replace(/\\(.)|&/g,function(m,e){return m==='&'?all:/[1-9]/.test(e)?(+e>args.length-3||args[+e]===undefined?'':args[+e]):e});
      });
      if(ok){L[y]=nt;hit=y}
    }
    if(hit<0){msg=VIM?'E486: Pattern not found: '+src:'Substitute pattern match failed';return}
    r=hit;c=first(r);
  }
  function ex(s){
    var st={i:0},a=null,b=null;
    s=s.trim();
    if(s.charAt(0)==='%'){a=1;b=L.length;st.i=1}
    else{
      a=addr(s,st);b=a;
      if(s.charAt(st.i)===','){st.i++;b=addr(s,st);if(a===null)a=r+1;if(b===null)b=r+1}
    }
    var rest=s.slice(st.i).trim(),m=rest.match(/^([a-zA-Z]+|!|=|&)?(!?)\s*([\s\S]*)$/),cmd=m[1]||'',bang=m[2],arg=m[3];
    if(!cmd&&a!==null){r=Math.max(0,Math.min(L.length-1,b-1));c=first(r);return}
    var from=(a===null?r+1:a)-1,to=(b===null?r+1:b)-1;
    if(from<0||to>=L.length||from>to){if(cmd||a!==null){msg=VIM?'E16: Invalid range':'Not that many lines in buffer';return}}
    switch(cmd){
      case '':return;
      case 'w':case 'wr':case 'write':
        if(arg.charAt(0)==='q'&&!arg.trim().slice(1)){write('',bang);quit();return}
        write(arg.trim(),bang);return;
      case 'wq':case 'x':case 'xit':
        if(cmd==='x'&&!dirty){quit();return}
        if(write(arg.trim(),bang))quit();
        return;
      case 'q':case 'quit':
        if(dirty&&!bang){msg=VIM?'E37: No write since last change (add ! to override)':'No write since last change (:quit! overrides)';return}
        quit();return;
      case 'e':case 'edit':
        if(dirty&&!bang){msg=VIM?'E37: No write since last change (add ! to override)':'No write since last change (:edit! overrides)';return}
        load(arg.trim()||file);return;
      case 'r':case 'read':{
        var n=P.unread(P.named(arg.trim()||file));
        if(n&&n.type!=='d'&&n.prot){msg='"'+arg.trim()+'" Permission denied';return} /* ex's rop: open failed, and why */
        if(!n||n.type==='d'||n.prot){msg='"'+arg.trim()+'" No such file or directory';return}
        snap();
        var T=P.text(n);
        Array.prototype.splice.apply(L,[to+1,0].concat(T));
        r=to+1;c=0;
        msg=nocp?fileInfo(arg.trim(),T.open,false,false,T):'"'+arg.trim()+'" '+T.length+' lines';
        return;
      }
      case 'f':case 'file':
        if(arg.trim())file=arg.trim();
        msg=info();return;
      case 'set':case 'se':
        arg.split(/\s+/).forEach(function(o){
          if(/^(nu|number)$/.test(o))nu=true;
          else if(/^(nonu|nonumber)$/.test(o))nu=false;
        });
        return;
      case 's':case '&':
        subst(from,to,cmd==='&'?'':arg);return;
      case 'd':case 'de':case 'delete':
        snap();
        cut({r:from,c:0},{r:to,c:0},true,true);
        return;
      case 'g':case 'v':{
        var dl=arg.charAt(0),q=arg.split(dl),re2;
        try{re2=P.safeRe(P.bre(q[1]||''))}catch(e){msg='Bad regular expression';return}
        var what=q.slice(2).join(dl).trim()||'p',f=a===null?0:from,e=a===null?L.length-1:to;
        if(what==='d'){
          snap();
          var keep=[];
          L.forEach(function(t,i){if(i<f||i>e||re2.test(t)!==(cmd==='g'))keep.push(t)});
          L=keep.length?keep:[''];
          r=Math.min(r,L.length-1);
          return;
        }
        if(what.charAt(0)==='s'){
          for(var y=f;y<=e;y++)if(re2.test(L[y])===(cmd==='g'))subst(y,y,what.slice(1));
          return;
        }
        msg='Only d and s after :g here';
        return;
      }
      case '=':msg=String(b===null?L.length:b);return;
      case '!':{ /* :!command: the screen put aside while it runs on the terminal's lines, then a key brings it back (vim's prompt; System V vi's ex) */
        var sc=(bang?'!':'')+arg;
        if(!sc.trim()){msg=P.profile.bash?'E471: Argument required':"Incomplete shell escape command - use 'shell' to get a shell";return}
        var vim=!!P.profile.bash;
        S.shell(sc,function(){msg='';render()},{before:[':!'+sc],after:[vim?'':'!'],prompt:vim?'Press ENTER or type command to continue':'[Hit return to continue]'});
        return;
      }
      case 'vi':case 'visual':return;
      default:msg=VIM?'E492: Not an editor command: '+s:cmd+': Not an editor command';
    }
  }
  /* ---------- 4.3BSD's ex 3.7 (ucb/ex): the editor under vi, and itself as ex, edit and view. Its commands as ex_cmds.c decodes
     them, its addresses (ex_addr.c), regular expressions and substitute (ex_re.c), files (ex_io.c), options (ex_data.c, ex_set.c)
     and the rest (ex_cmdsub.c); its messages, verbose unless terse is set ("terse|verbose", and an @ for a space) ---------- */
  var OPTS=[['autoindent','ai',0],['autoprint','ap',1],['autowrite','aw',0],['beautify','bf',0],['directory','dir','/tmp'],['edcompatible','ed',0],
    ['errorbells','eb',0],['hardtabs','ht',8],['ignorecase','ic',0],['lisp','',0],['list','',0],['magic','',1],['mesg','',1],['modeline','',0],
    ['number','nu',0],['open','',1],['optimize','opt',0],['paragraphs','para','IPLPPPQPP LIpplpipbp'],['prompt','',1],['readonly','ro',0],
    ['redraw','',0],['remap','',1],['report','',5],['scroll','scr',12],['sections','sect','NHSHH HUnhsh'],['shell','sh','/bin/sh'],
    ['shiftwidth','sw',8],['showmatch','sm',0],['slowopen','slow',0],['sourceany','',0],['tabstop','ts',8],['taglength','tl',0],
    ['tags','tag','tags /usr/lib/tags'],['term','','dumb'],['terse','',0],['timeout','to',1],['ttytype','tty','dumb'],['warn','',1],
    ['window','wi',23],['wrapscan','ws',1],['wrapmargin','wm',0],['writeany','wa',0]],NUMOPT=/^(hardtabs|report|scroll|shiftwidth|tabstop|taglength|window|wrapmargin)$/;
  var opt={},none=false,chng=0,lchng=0,argl=[],argn=0,alt='',edited=false,nflag=false,listf=false,pflag=false,poff=0,inglobal=0,
      scanRe=null,subRe=null,lastRe=null,rhs=null,gsubf=false,cflag=false,maps=[],abbs=[],EXO=null,lineMode=false,hush=false,morarg=-1,
      Command='',endline=true,XS='',XI=0,need=null,zeof=false,pofixed=false;
  function initOpts(){
    OPTS.forEach(function(x){opt[x[0]]={v:x[2],d:x[2],ab:x[1],num:NUMOPT.test(x[0]),str:typeof x[2]==='string',set:false}});
    var t=P.env.TERM||'dumb',crt=!/^(dumb|unknown|network|dialup)$/.test(t),fast=(P.baud?P.baud():0)!==300; /* ex_tty.c: a terminal with cursor addressing; 9600 baud gives the window LINES-1 */
    opt.term.v=opt.ttytype.v=t;
    opt.shell.v=P.env.SHELL||'/bin/sh';
    opt.window.v=opt.window.d=crt&&S?S.rows-1:fast?23:16;opt.scroll.v=opt.scroll.d=Math.floor(opt.window.v/2);
    if(!crt){opt.optimize.v=1;opt.slowopen.v=1}else opt.redraw.v=1;
    if(o.ro)opt.readonly.v=1;
    if(o.edit){opt.open.v=0;opt.report.v=1;opt.magic.v=0} /* ex.c: edit is ex with noopen, report=1 and nomagic */
  }
  function ov(n){return opt[n].v}
  function dol(){return none?0:L.length}
  function dotN(){return none?0:r+1}
  function setDot(n){r=Math.max(0,Math.min(n,dol())-1);c=first(r)}
  function lineAt(n){return L[n-1]}
  function setLines(a){if(!a.length){L=[''];none=true;r=0;c=0}else{L=a;none=false}}
  function lines(){return none?[]:L.slice()}
  function change(){chng++;dirty=true}
  function exSnap(at){undo={L:lines(),r:r,c:c,at:at};snapped=true}
  /* the command's characters */
  function pk(){return XI<XS.length?XS.charAt(XI):'\n'}
  function gc(){var ch=pk();XI++;return ch}
  function ug(){XI--}
  function skipwh(){var w=false;while(pk()===' '||pk()==='\t'){XI++;w=true}return w}
  function endcmd(ch){if(ch==='\n'){endline=true;return true}if(ch==='|'||ch==='"'){endline=false;return true}return false}
  function skipend(){skipwh();var ch=pk();return endcmd(ch)&&ch!=='"'}
  function exclam(){if(pk()==='!'){XI++;return true}return false}
  function getnum(){var n=0;while(/\d/.test(pk()))n=n*10+ +gc();return n}
  function mesg(s){
    var t=ov('terse'),i=s.indexOf('|');
    if(i>=0&&!t)return s.slice(i+1);
    var x='';for(var k=0;k<s.length;k++){var ch=s.charAt(k);if(ch==='|'||ch==='@'&&t)break;x+=ch==='@'?' ':ch}return x;
  }
  function err(s,a){throw {exm:mesg(s).replace(/%[sdc]/,a===undefined?'':a)}}
  function eol(){if(!skipend())err('Extra chars|Extra characters at end of command');if(pk()!=='"')XI++}
  function notempty(){if(!dol())err('No lines@in the buffer')}
  function print(t){EXO.push(t)}
  function resetflav(){listf=nflag=pflag=false;poff=0}
  function newline(){
    resetflav();
    for(;;){
      var ch=gc();
      if(ch==='^'||ch==='-')poff--;else if(ch==='+')poff++;else if(ch==='l')listf=true;else if(ch==='#')nflag=true;else if(ch==='p')listf=false;
      else if(ch===' '||ch==='\t')continue;
      else if(ch==='"'){XI=XS.length+1;endline=true;return}
      else{if(!endcmd(ch))err('Extra chars|Extra characters at end of "%s" command',Command);return}
      pflag=true;
    }
  }
  function tailp(comm,i,notinvis){ /* ex_cmds2.c tailprim: the rest of the command's name, or "Not an editor command" */
    Command=comm;var t=comm.slice(0,i);comm=comm.slice(i);
    while(comm&&pk()===comm.charAt(0)){t+=gc();comm=comm.slice(1)}
    var ch=pk();
    if(notinvis||/[A-Za-z]/.test(ch)){
      if(t.charAt(0)==='d'&&/[lp]/.test(ch)||t.charAt(0)==='s'&&/[gcr]/.test(ch))return;
      while(t.length<19&&/[A-Za-z]/.test(pk()))t+=gc();
      err(notinvis?'What?|%s: No such command from open/visual':'What?|%s: Not an editor command',t);
    }
  }
  function tail(cmd){tailp(cmd,1,false)}
  function tail2(cmd){tailp(cmd,2,false)}
  /* regular expressions: ex's, as a RegExp. Magic: . [ * and ~ (the last replacement) are special unless \ ed; nomagic (edit): the other way round.
     \< and \> the edges of a word, \( \) a group */
  function reOf(src){
    var x='',mg=ov('magic'),i=0,prev='';
    function lit(s){return s.replace(/[.*+?^${}()|[\]\\\/]/g,'\\$&')}
    while(i<src.length){
      var ch=src.charAt(i++),q=false;
      if(ch==='\\'&&i<src.length){ch=src.charAt(i++);q=true}
      if(q&&ch==='<'){x+='\\b(?=\\w)';continue}
      if(q&&ch==='>'){x+='\\b(?!\\w)';continue}
      if(q&&(ch==='('||ch===')')){x+=ch;continue}
      if(q&&/[1-9]/.test(ch)){x+='\\'+ch;continue}
      var sp=q!==mg; /* special here */
      if(ch==='~'&&sp){x+=lit(rhs?rhs.map(function(t){return t.c||''}).join(''):'');continue}
      if(ch==='['&&sp){
        var j=i,cl='[';if(src.charAt(j)==='^'){cl+='^';j++}if(src.charAt(j)===']'){cl+='\\]';j++}
        while(j<src.length&&src.charAt(j)!==']'){var cc=src.charAt(j++);cl+=cc==='\\'?'\\\\':cc}
        if(j>=src.length)err('Missing ]');
        x+=cl+']';i=j+1;continue;
      }
      if(ch==='.'&&sp){x+='.';continue}
      if(ch==='*'&&sp&&x&&prev!=='('){x+='*';continue}
      if(ch==='^'&&!q&&i===1){x+='^';continue}
      if(ch==='$'&&!q&&i===src.length){x+='$';continue}
      x+=lit(ch);prev=ch;
    }
    try{return P.safeRe(x,ov('ignorecase')?'i':'')}catch(e){err('Re internal error')}
  }
  function compile(eof,oknl){ /* ex_re.c compile: the pattern up to eof; none, the last one */
    if(/[A-Za-z0-9]/.test(eof))err('Regular expressions cannot be delimited by letters or digits');
    var s='',ch;
    if(eof==='\\'){
      ch=gc();
      if(ch==='/'||ch==='?'){if(!scanRe)err('No previous scan re|No previous scanning regular expression');lastRe=scanRe;return ch}
      if(ch==='&'){if(!subRe)err('No previous substitute re|No previous substitute regular expression');lastRe=subRe;return ch}
      err('Badly formed re|Regular expression \\ must be followed by / or ?');
    }
    for(;;){
      ch=gc();
      if(ch===eof)break;
      if(ch==='\n'&&XI>XS.length){ug();if(!s){if(!lastRe)err('No previous re|No previous regular expression');return eof}if(!oknl)err('Missing closing delimiter@for regular expression');break}
      if(ch==='\\'){var n=gc();if(n==='\n'&&XI>XS.length){ug();err('No newlines in re\'s|Can\'t escape newlines into regular expressions')}s+=n===eof?n:'\\'+n;continue}
      s+=ch;
    }
    if(!s){if(!lastRe)err('No previous re|No previous regular expression');return eof}
    lastRe={src:s,re:reOf(s)};
    return eof;
  }
  function match(re,t){re.lastIndex=0;return re.test(t)}
  /* addresses: ex_addr.c address() */
  function address(){
    var addr=null,offset=0,lastsign=0,ch;
    for(;;){
      if(/\d/.test(pk())){
        if(addr===null)addr=0;
        addr+=offset;offset=getnum();
        addr+=lastsign>=0?offset:-offset;
        lastsign=0;offset=0;
      }
      ch=gc();
      if('?/$\'\\.'.indexOf(ch)>=0&&(addr!==null||offset))err('Badly formed address');
      offset+=lastsign;lastsign=0;
      if(ch===' '||ch==='\t')continue;
      if(ch==='+'){lastsign=1;if(addr===null)addr=dotN();continue}
      if(ch==='^'||ch==='-'){lastsign=-1;if(addr===null)addr=dotN();continue}
      if(ch==='\\'||ch==='?'||ch==='/'){
        var d=compile(ch,true);notempty();scanRe=lastRe;
        var a=dotN(),fwd=d==='/';
        for(;;){
          if(fwd){a++;if(a>dol()){if(!ov('wrapscan'))err('No match to BOTTOM|Address search hit BOTTOM without matching pattern');a=0}}
          else{a--;if(a<0){if(!ov('wrapscan'))err('No match to TOP|Address search hit TOP without matching pattern');a=dol()}}
          if(a>0&&match(lastRe.re,lineAt(a)))break;
          if(a===dotN())err('Fail|Pattern not found');
        }
        addr=a;continue;
      }
      if(ch==='$'){addr=dol();continue}
      if(ch==='.'){addr=dotN();continue}
      if(ch==="'"){
        var m=gc();
        if(m!=="'"&&!/[a-z]/.test(m))err("Marks are ' and a-z");
        var mk=m==="'"?marks["'"]:marks[m];
        if(!mk||mk.r>=dol())err('Undefined mark@referenced');
        addr=mk.r+1;continue;
      }
      ug();
      if(offset){if(addr===null)addr=dotN();addr+=offset}
      if(addr===null)return null;
      if(addr!==0)notempty();
      addr+=lastsign;
      if(addr<0)err('Negative address@- first buffer line is 1');
      if(addr>dol())err('Not that many lines@in buffer');
      return addr;
    }
  }
  var A1=null,A2=null;
  function setdot(){if(A2===null)A1=A2=dotN();if(A1>A2){notempty();err('Addr1 > addr2|First address exceeds second')}}
  function setall(){if(A2===null){A1=1;A2=dol();if(!dol()){setDot(0);return false}}setdot();return true}
  function setnoaddr(){if(A2!==null)err('No address allowed@on this command')}
  function nonzero(){if(A1===0){notempty();err('Nonzero address required@on this command')}}
  function setcount(){
    skipwh();
    if(!/\d/.test(pk())){setdot();return}
    A1=A2;setdot();
    var n=getnum();if(n<=0)err('Bad count|Nonzero count required');
    A2=Math.min(dol(),A2+n-1);nonzero();
  }
  function setCNL(){setcount();newline()}
  function cmdreg(){var w=skipwh();return w&&/[A-Za-z]/.test(pk())?gc():''}
  function notable(n){return !hush&&!inglobal&&n>ov('report')}
  function killcnt(n){
    if(!lineMode){if(n>=2)note=n+' lines';return} /* in visual, notecnt: shown from 2 on */
    if(!notable(n))return;
    var w=n+' lines';if(!ov('terse')){w+=' '+Command;if(Command.slice(-1)!=='e')w+='e';w+='d'}print(w);
  }
  function netchange(i){
    var s=i>0?'more ':'fewer ';i=Math.abs(i);
    if(!lineMode){if(i>=2)note=i+' '+s+'lines';return}
    if(notable(i))print(mesg('%d %slines@in file after %s').replace('%d',i).replace('%s',s).replace('%s',Command));
  }
  var note='';
  /* printing lines: number gives %6d and two spaces, list shows tabs and control characters as ^I and ^X and a $ at the end */
  function shown(n){
    var t=lineAt(n),nu=nflag||ov('number'),li=listf||ov('list');
    if(li)t=t.replace(/[\x00-\x1f\x7f]/g,function(ch){return '^'+(ch==='\x7f'?'?':String.fromCharCode(ch.charCodeAt(0)+64))})+'$';
    return (nu?String(n).padStart(6)+'  ':'')+t;
  }
  function plines(a,b){for(var n=a;n<=b;n++)print(shown(n));setDot(b)}
  /* reading and writing files: ex_io.c */
  function fileArg(cmd){ /* filename(): the name given (% and # the current and the other), or the current one */
    var sp=skipwh(),w=XS.slice(XI).replace(/[|"].*$/,'').trim();XI=XS.length+1;endline=true;
    if(!w&&sp)err('Missing filename'); /* getone(): a blank after the command, and then no name */
    if(!w){if(!file&&cmd!=='f')err('No file|No current filename');return file}
    if(/\s/.test(w))err('Ambiguous|Too many file names');
    w=w.replace(/%/g,function(){if(!file)err('No current filename@to substitute for %%');return file}).replace(/#/g,function(){if(!alt)err('No alternate filename@to substitute for #');return alt});
    return w;
  }
  function stats(L2,cut){var ch=L2.reduce(function(a,t){return a+t.length+1},0)-(cut?1:0);return ov('terse')?' '+L2.length+'/'+ch:' '+L2.length+' line'+(L2.length===1?'':'s')+', '+ch+' character'+(ch===1?'':'s')}
  function sysErr(f,n){return '"'+f+'" '+(n&&n.type==='d'?'Directory':n?'Permission denied':'No such file or directory')}
  function readIn(f,cmd,at){ /* rop(): the file's lines; e (and E) the whole buffer, r after line at */
    var n=P.unread(P.named(f));
    if(!n&&P.find(f,true))n={prot:true};
    if(!n&&cmd==='e'){setLines([]);edited=true;chng=lchng=0;dirty=false;undo=null;if(!hush)return '"'+f+'" [New file]';return null}
    if(!n||n.prot)err(sysErr(f,n));
    if(n.type==='d')err('"'+f+'" Directory');
    if(n.bin)err('"'+f+'" Executable');
    if(n.dev)err('"'+f+'"'+(/^\/dev\/(null)$/.test(P.pathOf(n))?'':' Character special file'));
    var T=P.text(n),cut=!!T.open,w='"'+f+'"';
    if(cmd!=='r'){var ro=!P.mayWrite(n);if(ro)opt.readonly.v=1;else if(!o.ro)opt.readonly.v=opt.readonly.d}
    if(ov('readonly')&&cmd!=='r')w+=' [Read only]';
    if(cut)w+=' [Incomplete last line]';
    w+=stats(T,cut);
    if(cmd==='r'){
      var a=lines();a.splice.apply(a,[at,0].concat(T));if(T.length){exSnap(at+1);setLines(a);change();setDot(at+T.length)}
    }
    else{setLines(T.slice());setDot(dol());edited=true;chng=lchng=0;dirty=false;undo=null}
    return hush?null:w;
  }
  function writeOut(f,a,b,bang,app){ /* wop() */
    if(!file&&!app){file=f;edited=false} /* filename(): with no current file, the one written becomes it */
    var n=P.named(f),there=!!n,whole=a===1&&b===dol(),same=f===file,o='"'+f+'"';
    if(!app&&!bang&&(!ov('writeany')||ov('readonly'))){
      if(same&&edited){if(ov('readonly'))err(o+' File is read only');if(!whole)err(o+' Use "w!" to write partial buffer')}
      else if(there&&!n.dev)err(mesg(' File exists| File exists - use "w! %s" to overwrite').replace('%s',f).replace(/^/,o));
    }
    var T=dol()?L.slice(a-1,b):[];
    if(n&&n.type==='d')err(o+' Is a directory');
    if(!P.writeFile(f,T,!!app)){if(!P.find(P.dirOf(P.norm(f)),true))err(o+' No such file or directory');err(o+' Permission denied')}
    if(!there&&!app)o+=' [New file]';
    o+=stats(T,false);
    if(same&&whole&&!app){dirty=false;chng=lchng=0;edited=true}
    return o;
  }
  function ckaw(){if(ov('autowrite')&&dirty&&file)print(writeOut(file,1,dol(),false,false))}
  function quickly(){if(exclam())return true;if(dirty&&dol())err('No write@since last change (:%s! overrides)',Command);return false}
  function nomore(){if(argn>=argl.length-1||morarg===argn)return;morarg=argn;var k=argl.length-1-argn;err('%d more file'.replace('%d',k)+(k===1?'':'s')+mesg('@to edit'))}
  function editFile(f,cmd){if(file&&f!==file){alt=file}file=f;var m=readIn(f,cmd);if(m)print(m)}
  /* set: ex_set.c */
  function propt(k){var p=opt[k];return p.num||p.str?k+'='+p.v:(p.v?'':'no')+k}
  function setCmd(){
    setnoaddr();
    if(skipend()){
      var L2=[];OPTS.forEach(function(x){var k=x[0],p=opt[k];if(k==='ttytype')return;if(k==='term'||(p.str?p.set:p.v!==p.d))L2.push(propt(k))});
      print(L2.join(' ')+(L2.length?' ':''));XI++;return;
    }
    do{
      var nm='';do{nm+=gc()}while(/[A-Za-z0-9]/.test(pk()));
      if(nm==='all'){
        pofixed=true;
        var inc=Math.floor((OPTS.length+2)/3);
        for(var i=0;i<inc;i++){var t=propt(OPTS[i][0]).padEnd(24)+propt(OPTS[i+inc][0]);if(OPTS[i+2*inc])t=t.padEnd(56)+propt(OPTS[i+2*inc][0]);print(t.replace(/\s+$/,''))}
        continue;
      }
      var no=false;if(/^no/.test(nm)){nm=nm.slice(2);no=true}
      var k=Object.keys(opt).filter(function(x){return x===nm||opt[x].ab===nm})[0];
      if(!k)err('%s: No such option@- \'set all\' gives all option values',nm);
      var p=opt[k],w=skipwh();
      if(pk()==='?'){XI++;print(propt(k));continue}
      if(!p.num&&!p.str){p.v=no?0:1;continue}
      if(no)err('Option %s is not a toggle',k);
      if(w||pk()===' '||endcmd(pk())&&(XI--,XI++,true)&&pk()!=='='){print(propt(k));continue}
      if(gc()!=='=')err('Missing =@in assignment to option %s',k);
      if(p.num){if(!/\d/.test(pk()))err('Digits required@after =');p.v=getnum()}
      else{var s='';while(!/[\s|"]/.test(pk())||pk()==='\n'&&false){if(pk()==='\n')break;s+=gc()}if((k==='term'||k==='ttytype'))err("Can't change type of terminal from within open/visual");p.v=s;p.set=true}
    }while(!skipend());
    eol();
  }
  /* substitute: ex_re.c compsub, comprhs, dosub */
  function compsub(ch){
    var uselast=false;
    if(!ov('edcompatible'))gsubf=cflag=false;
    if(ch==='s'){
      skipwh();var seof=gc();
      if(endcmd(seof)||/[gcr]/.test(seof)){ug();ch='&'}
      else{
        if(/[A-Za-z0-9]/.test(seof))err('Substitute needs re|Missing regular expression for substitute');
        compile(seof,true);uselast=true;
        var R=[],old=rhs||[];
        for(;;){
          var x=gc();
          if(x===seof)break;
          if(x==='\n'&&XI>XS.length){ug();break}
          if(x==='\\'){x=gc();if(x==='\n'&&XI>XS.length){ug();break}
            if(ov('magic')){if(x==='&')R.push({c:'&'});else if(/[1-9]/.test(x))R.push({g:+x});else if(/[lLuUeE]/.test(x))R.push({k:x});else R.push({c:x});continue}
            if(x==='~'){R=R.concat(old);continue}if(x==='&'){R.push({amp:true});continue}R.push({c:x});continue}
          if(ov('magic')&&x==='~'){R=R.concat(old);continue}
          if(ov('magic')&&x==='&'){R.push({amp:true});continue}
          R.push({c:x});
        }
        rhs=R;gsubf=cflag=false;
      }
    }
    if(ch!=='s'||!uselast){
      if(ch==='~')uselast=true;
      if(!lastRe)err('No previous re|No previous regular expression');
      if(!subRe||!rhs)err('No previous substitute re|No previous substitute to repeat');
    }
    for(;;){
      var f=gc();
      if(f==='g'){gsubf=!gsubf;continue}
      if(f==='c'){cflag=!cflag;continue}
      if(f==='r'){uselast=true;continue}
      ug();setcount();newline();
      if(uselast)subRe=lastRe;else lastRe=subRe;
      return gsubf;
    }
  }
  function subLine(t,re,g){ /* the line with its matches replaced, and how many */
    var n=0,o='',at=0,rx=P.safeRe(re.source,'g'+(re.ignoreCase?'i':'')),m,hops=0;
    rx.lastIndex=0;
    while((m=rx.exec(t))){
      n++;
      var cs=0,up=false,rep='';
      rhs.forEach(function(x){
        var piece=x.amp?m[0]:x.g?(m[x.g]||''):x.c!==undefined?x.c:null;
        if(x.k){cs=/[lu]/.test(x.k)?1:/[LU]/.test(x.k)?1e9:0;up=/[uU]/.test(x.k);return}
        for(var i=0;i<piece.length;i++){var ch=piece.charAt(i);if(cs){ch=up?ch.toUpperCase():ch.toLowerCase();cs--}rep+=ch}
      });
      o+=t.slice(at,m.index)+rep;at=m.index+m[0].length;
      if(!m[0].length){if(++hops>1024)err('substitution loop');if(at<t.length)o+=t.charAt(at);at++;rx.lastIndex=at}
      if(!g)break;
    }
    if(!n)return null;
    return {t:o+t.slice(Math.min(at,t.length)),n:n};
  }
  function substitute(ch){
    var g=compsub(ch),tot=0,ln=0,A=lines(),first0=null,last=0,re=subRe.re;
    for(var a=A1;a<=A2;a++){
      var x=subLine(A[a-1],re,g);if(!x)continue;
      var parts=x.t.split('\r');
      if(first0===null){exSnap(a);first0=a}
      A.splice.apply(A,[a-1,1].concat(parts));tot+=x.n;ln++;a+=parts.length-1;A2+=parts.length-1;last=a;
    }
    if(!tot){if(!inglobal&&!cflag)err('Fail|Substitute pattern match failed');return}
    setLines(A);change();setDot(last);
    if(notable(tot)||!lineMode&&tot>ov('report')){var w=mesg('%d subs|%d substitutions').replace('%d',tot);if(ln!==1&&ln!==tot)w+=' on '+ln+' lines';if(lineMode)print(w);else note=w}
  }
  /* global and v: ex_re.c global */
  function global(k){
    if(inglobal===2)err('Global within global@not allowed');
    setall();nonzero();
    if(skipend())err('Global needs re|Missing regular expression for global');
    var d=gc();compile(d,true);scanRe=lastRe;
    var cmd=XS.slice(XI).replace(/\\\n/g,'\n');XI=XS.length+1;endline=true;
    if(!cmd.trim())cmd='p';
    var before=dol(),mark=[];
    for(var a=1;a<=dol();a++)mark.push(a>=A1&&a<=A2&&match(lastRe.re,lineAt(a))===k?L[a-1]:null);
    var keep=[XS,XI],wasG=inglobal,snapD=null;
    exSnap(A1);snapD=undo;
    inglobal=2;
    try{
      for(;;){ /* each marked line in turn, from the top again after each, as lines may have gone or moved */
        var at=-1;
        for(var i=0;i<mark.length&&i<dol();i++)if(mark[i]!==null&&L[i]===mark[i]){at=i;break}
        if(at<0)break;
        mark[at]=null;setDot(at+1);
        var before2=dol();
        runCmds(cmd);
        if(dol()!==before2){var M=[];for(var j=0;j<dol();j++)M.push(null);mark.forEach(function(t,j){if(t!==null){var q=L.indexOf(t,Math.max(0,j-(before2-dol())));if(q>=0)M[q]=t}});mark=M}
      }
    }finally{inglobal=wasG;XS=keep[0];XI=keep[1];undo=snapD}
    Command=k?'global':'v';
    netchange(dol()-before);
  }
  /* the commands of a line: ex_cmds.c commands() */
  function runCmds(s){
    var ks=[XS,XI];XS=s;XI=0;
    try{do{one()}while(XI<XS.length)}finally{XS=ks[0];XI=ks[1]}
  }
  function one(){
    if(pflag||lchng!==chng&&ov('autoprint')&&!inglobal&&lineMode&&endline){
      pflag=false;lchng=chng;
      if(dol()){var pa=dotN()+poff;if(pa<1||pa>dol())err('Offset out-of-bounds|Offset after command too large');print(shown(pa));setDot(pa)}
    }
    lchng=chng;
    if(!dol())setDot(0);
    A1=A2=null;var given=0,semi=false,ch,ad;
    do{
      A1=A2;ad=address();ch=gc();
      if(ad===null){if(ch===',')ad=dotN();else if(A1!==null){A2=dotN();break}else break}
      A2=ad;given++;
      if(ch===';'){ch=',';setDot(ad);semi=true}
    }while(ch===',');
    if(ch==='%'){A1=1;A2=dol();given=2;ch=gc()}
    if(A1===null)A1=A2;
    if(ch===':')ch=gc();
    Command=ch;
    var vis=!lineMode,nx=pk();
    if(vis&&ch==='\n'){if(A2!==null)setDot(A2);XI=XS.length+1;return} /* from vi, an address alone goes there */
    if(vis&&/^[aci]$/.test(ch)&&!(ch==='c'&&/[odh]/.test(nx))&&!(ch==='a'&&/[br]/.test(nx)))tailp({a:'append',c:'change',i:'insert'}[ch],1,true);
    if(vis&&ch==='o')tailp('open',1,true);
    switch(ch){
      case 'a':
        if(nx==='b'){tail('abbreviate');setnoaddr();mapCmd(abbs,true);return}
        if(nx==='r'){tail('args');setnoaddr();eol();print(argl.map(function(f,i){return i===argn?'['+f+']':f}).join(' '));return}
        tail('append');setdot();var bang=exclam();newline();need={k:'a',at:A2,ai:bang};return;
      case 'c':
        if(nx==='o'){tail('copy');moveCmd(true);return}
        if(nx==='d'||nx==='h'&&XS.charAt(XI+1)==='d'){if(nx==='d')tail('cd');else{XI++;tail2('chdir')}cdCmd();return}
        tail('change');var bc=exclam();setCNL();nonzero();need={k:'c',a:A1,b:A2,ai:bc};return;
      case 'd':
        tail('delete');var rg=cmdreg();setCNL();nonzero();
        var D=lines(),gone=D.splice(A1-1,A2-A1+1);exSnap(A1);regs['"']={t:gone,lw:true};if(rg)regs[rg.toLowerCase()]={t:gone,lw:true};
        setLines(D);change();setDot(Math.min(A1,dol()));killcnt(A2-A1+1);return;
      case 'e':{
        tail(nx==='x'?'ex':'edit');
        var b=exclam(),f=fileArg('e');setnoaddr();
        if(!b&&dirty&&dol())err('No write@since last change (:%s! overrides)',Command);
        editFile(f,'e');return;
      }
      case 'f':{tail('file');setnoaddr();
        var nf=XS.slice(XI).trim();XI=XS.length+1;
        if(nf){alt=file;file=nf;edited=false}
        var w=file?'"'+file+'"':'No file ';
        if(file){if(ov('readonly'))w+=' [Read only]';if(!edited)w+=' [Not edited]';if(dirty)w+=' [Modified]'}
        var nn=dol()||1;print(w+' line '+dotN()+' of '+dol()+' --'+Math.floor(100*dotN()/nn)+'%--');return}
      case 'g':tail('global');global(!exclam());return;
      case 'i':tail('insert');setdot();nonzero();var bi=exclam();newline();need={k:'i',at:A2-1,ai:bi};return;
      case 'j':{tail('join');var jb=exclam();setcount();nonzero();newline();
        if(given<2&&A2!==dol())A2++;
        var J=lines(),t=J[A1-1];
        for(var y=A1+1;y<=A2;y++){var s2=J[y-1];if(!jb){s2=s2.replace(/^[ \t]+/,'');if(s2&&t&&!/[ \t]$/.test(t)&&s2.charAt(0)!==')'){t+=' ';if(/\.\s$/.test(t))t+=' '}}t+=s2}
        exSnap(A1);J.splice(A1-1,A2-A1+1,t);setLines(J);change();setDot(A1);return}
      case 'k':kCmd();return;
      case 'l':tail('list');setCNL();nonzero();listf=true;pflag=false;plines(A1,A2);return;
      case 'm':
        if(nx==='a'){XI++;if(pk()==='p'){tail2('map');setnoaddr();mapCmd(maps,false);return}tail2('mark');kCmd();return}
        tail('move');moveCmd(false);return;
      case 'n':
        if(nx==='u'){tail('number');setCNL();nonzero();nflag=true;pflag=false;plines(A1,A2);return}
        tail('next');setnoaddr();ckaw();var nb=exclam();if(!nb&&dirty&&dol())err('No write@since last change (:%s! overrides)',Command);
        var na=XS.slice(XI).trim();XI=XS.length+1;
        if(na){argl=na.split(/\s+/);argn=-1;if(argl.length>1)print(argl.length+mesg(' files@to edit'))}
        if(argn+1>=argl.length)err('No more files@to edit');
        argn++;morarg=-1;editFile(argl[argn],'e');return;
      case 'o':tail('open');setdot();nonzero();newline();need={k:'vi'};return;
      case 'p':case 'P':
        if(nx==='u'){tail('put');setdot();var pr=cmdreg();eol();putReg(pr);return}
        if(nx==='r'&&XS.charAt(XI+1)==='e'){XI++;tail2('preserve');eol();err('File preserved.')}
        tail('print');setCNL();nonzero();pflag=false;plines(A1,A2);return;
      case 'q':tail('quit');setnoaddr();var qb=exclam();eol();if(!qb){if(dirty&&dol())err('No write@since last change (:%s! overrides)',Command);nomore()}need={k:'q'};return;
      case 'r':
        if(nx==='e'){XI++;
          if(pk()==='w'){tail2('rewind');setnoaddr();if(!exclam()){ckaw();if(dirty&&dol())err('No write@since last chage (:rewind! overrides)')}eol();argn=0;morarg=-1;if(argl.length>1)print(argl.length+mesg(' files@to edit'));if(argl.length)editFile(argl[0],'e');return}
          if(pk()==='c'){tail2('recover');setnoaddr();exclam();fileArg('e');err(' No recovery routine')}
          tail2('read');
        }else tail('read');
        skipwh();
        if(pk()==='!'){XI++;setdot();need={k:'r!',at:A2,cmd:XS.slice(XI)};XI=XS.length+1;return}
        var rf=fileArg(file||dol()?'r':'e');if(A2===null)A2=dotN();
        if(!file&&!dol()){file=rf;editFile(rf,'e');return}
        var rm=readIn(rf,'r',A2);if(rm)print(rm);lchng=chng;return;
      case 's':
        if(nx==='e'){tail('set');setCmd();return}
        if(nx==='h'){tail('shell');setnoaddr();eol();need={k:'sh'};return}
        if(nx==='o'){tail('source');setnoaddr();var sf=fileArg('so');var sn=P.unread(P.named(sf));if(!sn||sn.prot||sn.type==='d')err(sysErr(sf,sn));P.text(sn).forEach(function(l){runCmds(l)});return}
        if(nx==='t'||nx==='u'&&XS.charAt(XI+1)==='s'){tail(nx==='t'?'stop':'suspend');err('Old tty driver|Not using new tty driver/shell')}
        /* falls through */
      case '&':case '~':
        Command='substitute';if(ch==='s')tail(Command);
        substitute(ch);return;
      case 't':
        if(nx==='a'){tail('tag');exclam();err('No tags file')}
        tail('t');moveCmd(true);return;
      case 'u':
        if(nx==='n'){XI++;if(pk()==='m'){tail2('unmap');setnoaddr();unmap(maps);return}if(pk()==='a'){tail2('unabbreviate');setnoaddr();unmap(abbs);return}tail2('undo')}
        else tail('undo');
        setnoaddr();exclam();newline();
        if(!undo)err('Nothing to undo');
        var was=undo,U={L:lines(),r:r,c:c,at:was.at!==undefined?was.at:was.r+1},nb2=dol();setLines(was.L.slice());undo=U;change();setDot(Math.max(1,Math.min(U.at,dol())));if(was.at===undefined)c=Math.min(was.c,Math.max(0,L[r].length-1));if(!lineMode)netchange(dol()-nb2);return;
      case 'v':
        if(nx==='e'){tail('version');setnoaddr();eol();print('Version 3.7, 6/7/85.');return}
        if(nx==='i'){tail('visual');if(!lineMode){var vf=fileArg('e');editFile(vf,'e');return}if(!ov('open'))err("Can't use open/visual unless open option is set");setdot();nonzero();newline();need={k:'vi'};return}
        tail('v');global(false);return;
      case 'w':{
        var wq=nx==='q';tail(wq?'wq':'write');
        var wb=exclam();skipwh();
        if(pk()==='!'){XI++;setall();need={k:'w!',a:A1,b:A2,cmd:XS.slice(XI)};XI=XS.length+1;if(wq)need.q=true;return}
        var app=false;if(pk()==='>'){XI++;if(gc()!=='>')err("Write forms are 'w' and 'w>>'");app=true;skipwh()}
        var wf=fileArg('w'),has=setall();
        print(writeOut(wf,has?A1:1,has?A2:0,wb,app));
        if(wq)need={k:'q'};return}
      case 'x':tail('xit');var xf=XS.slice(XI).trim();XI=XS.length+1;if(dirty){setall();print(writeOut(xf||file||err('No file|No current filename'),1,dol(),false,false))}need={k:'q'};return;
      case 'y':{tail('yank');var yr=cmdreg();setcount();eol();var Y=lines().slice(A1-1,A2);regs['"']={t:Y,lw:true};if(yr)regs[yr.toLowerCase()]={t:Y,lw:true};killcnt(A2-A1+1);return}
      case 'z':zCmd();return;
      case '|':case '\n':{
        if(ch==='\n'&&XI>XS.length)ug();
        if(A2===null){if(inglobal)A1=A2=dotN();else{if(dotN()===dol())err('At EOF|At end-of-file');A1=A2=dotN()+1}}
        setdot();nonzero();if(semi)A1=A2;plines(A1,A2);if(ch==='\n')XI=XS.length+1;return}
      case '"':XI=XS.length+1;return;
      case '#':setCNL();nonzero();nflag=true;pflag=false;plines(A1,A2);return;
      case '=':newline();setall();print(String(A2===null?dol():A2));return;
      case '!':{var sc=XS.slice(XI);XI=XS.length+1;if(A2!==null){setdot();need={k:'filter',a:A1,b:A2,cmd:sc}}else need={k:'!',cmd:sc};return}
      case '<':case '>':{
        var cnt=1;while(pk()===ch){XI++;cnt++}setCNL();
        var sw=ov('shiftwidth')*cnt,SL=lines();exSnap(A1);
        for(var z=A1;z<=A2;z++){var tx=SL[z-1],ws=(/^[ \t]*/.exec(tx)[0]),col=0;for(var q=0;q<ws.length;q++)col=ws.charAt(q)==='\t'?(col+8)&~7:col+1;
          if(ch==='>'&&!tx)continue;if(ch==='<'&&!col)continue;col=Math.max(0,ch==='>'?col+sw:col-sw);SL[z-1]='\t'.repeat(Math.floor(col/8))+' '.repeat(col%8)+tx.slice(ws.length)}
        setLines(SL);change();setDot(A2);return}
      case '*':case '@':{var mr=gc();if(mr==='\n')ug();if(/[@*\n]/.test(mr))mr='';mr=mr.toLowerCase();if(!/[a-z]/.test(mr))err('Bad register');newline();setdot();var e=regs[mr];if(!e)err('Nothing in register %c',mr);e.t.forEach(function(l){runCmds(l)});return}
    }
    if(/[A-Za-z]/.test(ch)){ug();tailp('',0,false)}
    err('What?|Unknown command character \'%c\'',ch);
  }
  function kCmd(){skipwh();var m=gc();if(endcmd(m))err('Mark what?|%s requires following letter',Command);newline();if(!/[a-z]/.test(m))err('Bad mark|Mark must specify a letter');setdot();nonzero();marks[m]={r:A2-1,c:0}}
  function moveCmd(copy){
    if(copy)setdot();else{if(A2===null)A1=A2=dotN();if(A1>A2){notempty();err('Addr1 > addr2|First address exceeds second')}}
    nonzero();
    var to=address();if(to===null)err('%s where?|%s requires a trailing address',Command);newline();
    var M=lines(),blk=M.slice(A1-1,A2),n=blk.length;
    if(!copy&&to>=A1&&to<A2)err('Move to a moved line');
    if(!copy&&to===A1-1&&!inglobal)err('That move would do nothing!');
    exSnap(Math.min(A1,to+1));
    if(copy){M.splice.apply(M,[to,0].concat(blk));setLines(M);setDot(to+n)}
    else{M.splice(A1-1,n);var at=to>=A2?to-n:to;M.splice.apply(M,[at,0].concat(blk));setLines(M);setDot(at+n)}
    change();killcnt(n);
  }
  function putReg(rg){
    var e=regs[rg?rg.toLowerCase():'"'];
    if(!e)err(rg?'Nothing in register %c':'Nothing to put',rg);
    var M=lines(),T=e.lw?e.t:[e.t.join('')];exSnap(A2+1);M.splice.apply(M,[A2,0].concat(T));setLines(M);change();setDot(A2+T.length);netchange(T.length);
  }
  function zCmd(){
    notempty();var bang=exclam(),op=gc(),cnt,w=0;
    if(op==='^'){w=1}
    if(/[-+^]/.test(op))while(pk()===op){XI++;w++}
    if(/[-+^=.]/.test(op))cnt=gc();else if(op==='\n'&&XI>XS.length&&zeof){cnt=op;op='E'}else{cnt=op;op=''}
    var n;
    if(/\d/.test(cnt)){n=+cnt;while(/\d/.test(pk()))n=n*10+ +gc();opt.window.v=n;if(op==='=')n+=2}
    else{n=op==='E'?ov('scroll'):bang?(S?S.rows:24)-1:2*ov('scroll');ug()}
    newline();
    A1=A2;if(A2===null&&dotN()<dol()&&(op===''||op==='E'))A1=A2=dotN()+1;setdot();
    var a=A2,b;
    if(op==='E'||op==='+'||op===''){if((op==='+'||op==='E')&&a===dol())err('At EOF|At end-of-file');a=Math.min(dol(),a);b=Math.min(dol(),a+n-1)}
    else if(op==='-'||op==='^'){b=a;a=Math.max(1,b-n+1)}
    else{var h=(n-1)>>1;a=Math.max(1,A2-h);b=Math.min(dol(),A2+h)}
    plines(a,b);
  }
  function cdCmd(){
    var d=XS.slice(XI).trim();XI=XS.length+1;
    if(!d)d=P.env.HOME||P.st.home;
    var n=P.find(d);if(!n||n.type!=='d')err('"'+d+'" '+(n?'Not a directory':'No such file or directory'));
    P.st.cwd=P.norm(d);
  }
  function mapCmd(T,ab){
    var rest=XS.slice(XI).trim();XI=XS.length+1;
    if(!rest){ /* the list: name, keys and what they do, a tab between, expanded to tabstop as ex does on the screen */
      pofixed=true;
      var ts=ov('tabstop')||8;
      (ab?[]:ARROWS).concat(T.map(function(m){return [m[0],m[0],m[1]]})).forEach(function(m){var t='';m.forEach(function(x,i){if(i)do t+=' ';while(t.length%ts);t+=x});print(t)});
      return;
    }
    var m=/^(\S+)\s*(.*)$/.exec(rest);
    if(!m[2])err('Missing rhs');
    var i=T.findIndex(function(x){return x[0]===m[1]});if(i>=0)T[i]=[m[1],m[2]];else T.push([m[1],m[2]]);
  }
  var ARROWS=[['up','^[OA','k'],['down','^[OB','j'],['left','^[OD','h'],['right','^[OC','l']]; /* ex_tty.c: the terminal's arrow keys, mapped */
  function unmap(T){var w=XS.slice(XI).trim();XI=XS.length+1;var i=T.findIndex(function(x){return x[0]===w});if(i<0)err('Not mapped|That macro wasn\'t mapped');T.splice(i,1)}
  /* one line typed at ex's : (or vi's), run: {out: what it printed, err: its message, need: what it waits on (input lines, a shell command, visual, quit)} */
  function exRun(s){
    EXO=[];need=null;note='';pofixed=false;var e=null;
    try{XS=s;XI=0;endline=true;do{one();if(need)break}while(XI<XS.length);
      if(!need&&lineMode&&(pflag||lchng!==chng&&ov('autoprint')&&!inglobal&&endline)){pflag=false;lchng=chng;if(dol()){var pa=dotN()+poff;if(pa>=1&&pa<=dol()){print(shown(pa));setDot(pa)}}}
    }
    catch(x){inglobal=0;if(x&&x.exm!==undefined)e=x.exm;else{console.error(x);e='Internal error'}} /* a slip of this editor's own costs the command, not the buffer */
    lchng=chng;
    return {out:EXO,err:e,need:need,note:note};
  }
  function appendLines(k,T){ /* the lines typed for a, i or c: after line at, or in place of a..b */
    var M=lines();
    if(k.k==='c'){exSnap(k.a);M.splice.apply(M,[k.a-1,k.b-k.a+1].concat(T));setLines(M);change();setDot(T.length?k.a+T.length-1:Math.min(k.a,dol()));Command='change';if(lineMode)killcnt(k.b-k.a+1);return}
    if(!T.length)return;
    exSnap(k.at+1);M.splice.apply(M,[k.at,0].concat(T));setLines(M);change();setDot(k.at+T.length);lchng=chng;
  }
  /* a : command in visual: its one line of output, or several with [Hit return to continue]; a shell command leaves the screen for it */
  var hitL=[];
  function exVis(s){
    lineMode=false;
    var R=exRun(s);
    if(R.err!==null){msg=R.err;bell();clamp();return}
    var n=R.need;
    if(n&&n.k==='q'){quit();return}
    if(n&&/^(!|r!|w!|filter|sh)$/.test(n.k)){V.next={k:'shell',n:n,s:s};S.close();done();return}
    if(R.out.length>1||R.out.length===1&&R.out[0].length>=S.cols||pofixed){mode='hit';hitL=[':'+s].concat(R.out);return} /* pofix(): a listing goes below the screen */
    msg=R.out.length?R.out[0]:R.note||':'+s; /* nothing said: the command stays on the bottom line */
    clamp();
  }
  function exKey(k){
    if(k==='Escape'||k==='C-['){mode='cmd';exLine='';return}
    if(k==='Backspace'||k==='C-h'){
      if(!exLine){mode='cmd';return}
      exLine=exLine.slice(0,-1);return;
    }
    if(k==='C-u'){exLine='';return}
    if(k==='Enter'||k==='C-m'||k==='C-j'){
      var s=exLine,kind=exKind;
      mode='cmd';exLine='';msg='';
      if(kind===':'){if(B43)exVis(s);else ex(s);return}
      var dir=kind==='/'?1:-1;
      if(s){
        try{search={re:P.safeRe(P.bre(s)),dir:dir}}catch(e){bell('Bad regular expression');return}
      }
      else if(search)search.dir=dir;
      var t=again(false);
      if(!t){op=null;count=0;return}
      if(op){var o=op;op=null;apply(o,t);count=0;return}
      r=t.r;c=t.c;
      count=0;
      return;
    }
    if(k.length===1)exLine+=k;
  }

  /* ---------- the command keys ---------- */
  function move(t){if(!t){bell();return}r=t.r;c=t.c}
  function motionDone(t,wordish){
    count=0;
    if(!t){bell();op=null;return}
    if(op){
      var o=op;op=null;
      if(wordish)t.word=true;
      apply(o,t);
      return;
    }
    move(t);
  }
  function put(after,n){
    var e=regs[reg]||regs['"'];
    reg='"';
    if(!e){bell('Nothing in register');return}
    if(e.t.reduce(function(a,l){return a+l.length+1},0)*n>MAXTEXT){bell('Too much to put');return}
    snap();
    while(n-->0&&L.length<MAXCOUNT){
      if(e.lw){
        var at=after?r+1:r;
        Array.prototype.splice.apply(L,[at,0].concat(e.t));
        r=at;c=first(r);
        after=true;
      }
      else if(e.t.length===1){
        var x=after&&L[r].length?c+1:c,s=L[r];
        L[r]=s.slice(0,x)+e.t[0]+s.slice(x);
        c=x+e.t[0].length-1;
        after=true;
      }
      else{
        var y=after&&L[r].length?c+1:c,s2=L[r],T=e.t.slice();
        T[0]=s2.slice(0,y)+T[0];
        var end=T.length-1,tail=T[end].length;
        T[end]=T[end]+s2.slice(y);
        Array.prototype.splice.apply(L,[r,1].concat(T));
        r+=end;c=tail;
      }
    }
  }
  function cmdKey(k){
    if(pending){var f=pending;pending=null;f(k);return}
    if((B43||VIM)&&k==='Q'&&!op&&!count){V.next={k:'ex'};S.close();done();return} /* ex's command mode, on the lines below (vim's Ex mode) */
    if(k==='Escape'||k==='C-['){if(!op&&!count)bell();op=null;count=0;return}
    if(/^[1-9]$/.test(k)||(k==='0'&&count)){count=Math.min(count*10+ +k,MAXCOUNT);return}
    var n=Math.min((count||1)*(op?opCount||1:1),MAXCOUNT),given=count>0||(op&&opCount>1);
    if(k==='"'){pending=function(x){reg=x};return}
    if(op&&k===op){ /* dd, cc, yy, << and >> */
      var last2=r+n-1;
      if(last2>=L.length){bell();op=null;count=0;return}
      var oo=op;op=null;count=0;
      apply(oo,{r:last2,c:0,lw:true});
      return;
    }
    if('fFtT'.indexOf(k)>=0){
      pending=function(ch){lastF={k:k,ch:ch};motionDone(findCh(k,ch,n))};
      return;
    }
    if(k==="'"||k==='`'){
      pending=function(ch){
        var m=marks[ch];
        if(!m||m.r>=L.length){bell('Mark not set');op=null;count=0;return}
        motionDone(k==="'"?{r:m.r,c:first(m.r),lw:true}:{r:m.r,c:m.c});
      };
      return;
    }
    if(k==='/'||k==='?'){mode='ex';exKind=k;exLine='';noRec=true;return}
    if(op==='c'&&(k==='w'||k==='W')&&cls(L[r].charAt(c),k==='W')){ /* cw changes to the end of the word */
      var ce=wordEnd(1,k==='W');
      if(cls(L[r].charAt(c+1),k==='W')!==cls(L[r].charAt(c),k==='W'))ce={r:r,c:c,inc:true};
      if(n>1)ce=wordEnd(n,k==='W');
      motionDone(ce);
      return;
    }
    var t=simple(k,n,given);
    if(t!==undefined){motionDone(t,k==='w'||k==='W');return}
    if(op){bell();op=null;count=0;return}
    count=0;
    switch(k){
      case 'i':snap();enterInsert(n);return;
      case 'I':snap();c=first(r);enterInsert(n);return;
      case 'a':snap();c=L[r].length?c+1:0;enterInsert(n);return;
      case 'A':snap();c=L[r].length;enterInsert(n);return;
      case 'o':snap();L.splice(r+1,0,'');r++;c=0;enterInsert(1);return;
      case 'O':snap();L.splice(r,0,'');c=0;enterInsert(1);return;
      case 'R':snap();enterInsert(1,'rep');return;
      case 'r':pending=function(ch){
        if(ch.length!==1||c+n>L[r].length){bell();return}
        snap();
        L[r]=L[r].slice(0,c)+ch.repeat(n)+L[r].slice(c+n);c+=n-1;
      };return;
      case 'x':
        if(!L[r].length){bell();return}
        snap();cut({r:r,c:c},{r:r,c:Math.min(L[r].length,c+n)},true,false);return;
      case 'X':
        if(!c){bell();return}
        snap();cut({r:r,c:Math.max(0,c-n)},{r:r,c:c},true,false);return;
      case 's':snap();if(L[r].length)cut({r:r,c:c},{r:r,c:Math.min(L[r].length,c+n)},true,false);enterInsert(1);return;
      case 'S':snap();setReg([L[r]],true);L[r]='';c=0;enterInsert(1);return;
      case 'D':snap();cut({r:r,c:c},{r:r,c:L[r].length},true,false);return;
      case 'C':snap();cut({r:r,c:c},{r:r,c:L[r].length},true,false);enterInsert(1);return;
      case 'Y':{var ky=c;cut({r:r,c:0},{r:Math.min(L.length-1,r+n-1),c:0},false,true);c=ky;return}
      case 'J':
        if(r+n>=L.length+(n>1?1:0)&&r+1>=L.length){bell();return}
        snap();
        for(var j=0;j<Math.max(1,n-1)&&r+1<L.length;j++){
          var sp=L[r].length;
          L[r]=L[r].replace(/\s+$/,'')+(L[r+1].trim()&&L[r].trim()?' ':'')+L[r+1].replace(/^\s+/,'');
          L.splice(r+1,1);
          c=Math.min(sp,L[r].length);
        }
        return;
      case '~':
        if(!L[r].length){bell();return}
        snap();
        var a=L[r].slice(c,c+n).replace(/./g,function(ch){return ch===ch.toLowerCase()?ch.toUpperCase():ch.toLowerCase()});
        L[r]=L[r].slice(0,c)+a+L[r].slice(c+a.length);c=Math.min(L[r].length-1,c+a.length);
        return;
      case 'p':case 'P':{var p0=L.length;put(k==='p',n);if(B43&&L.length-p0>=2)msg=(L.length-p0)+' more lines';return}
      case 'u':
        if(!undo){bell('Nothing to undo');return}
        if(B43){var u0=L.length,ur=exRun('u');if(ur.err!==null){bell(ur.err);return}var d=L.length-u0;if(Math.abs(d)>=2)msg=Math.abs(d)+(d>0?' more lines':' fewer lines');clamp();return} /* ex's undo, which a : command's undo is too */
        var was={L:L.slice(),r:r,c:c};
        L=undo.L;r=undo.r;c=undo.c;undo=was;dirty=true;
        return;
      case 'U':
        if(!uline||uline.r>=L.length){bell();return} /* its line has gone */
        var ut=L[uline.r];
        L[uline.r]=uline.t;uline.t=ut;r=uline.r;c=first(r);dirty=true;
        return;
      case '.':
        if(!last){bell();return}
        var keys=last.slice();
        replaying=true;
        keys.forEach(dispatch);
        replaying=false;
        changed=true;
        return;
      case 'm':pending=function(ch){marks[ch]={r:r,c:c}};return;
      case 'Z':pending=function(ch){
        if(ch!=='Z'){bell();return}
        if(!dirty||write())quit();
      };return;
      case ':':mode='ex';exKind=':';exLine='';noRec=true;return;
      case 'd':case 'c':case 'y':case '<':case '>':op=k;opCount=n;return;
      case 'C-f':case 'PageDown':scroll(pageH()*n,true);return;
      case 'C-b':case 'PageUp':scroll(-pageH()*n,true);return;
      case 'C-d':scroll(Math.floor(pageH()/2));return;
      case 'C-u':scroll(-Math.floor(pageH()/2));return;
      case 'C-e':if(top<L.length-1){top++;if(r<top)r=top}return;
      case 'C-y':if(top>0){top--}return;
      case 'C-g':if(B43){var fr=exRun('f');msg=fr.out[0]||'';return}msg=info();return;
      case 'C-l':return;
      case 'C-c':bell('Interrupt');return;
      default:bell();
    }
  }
  function dispatch(k){
    if(mode==='hit'){mode='cmd';if(k===':'){mode='ex';exKind=':';exLine=''}return}
    if(mode==='ins'||mode==='rep')insertKey(k);
    else if(mode==='ex')exKey(k);
    else cmdKey(k);
  }
  function feed(k){
    if(B43&&mode==='cmd'&&!pending&&!op&&!count&&!replaying){var mp=maps.filter(function(x){return x[0]===k})[0];if(mp){mp[1].split('').forEach(feed1);return}} /* :map's keys, one key long */
    feed1(k);
  }
  function feed1(k){
    if(k==='C-c'&&mode==='ex'){mode='cmd';exLine='';render();return}
    if(mode==='cmd'&&k!=='.'&&!pending&&!op&&!count)msg='';
    var dot=k==='.'&&mode==='cmd'&&!pending;
    if(!dot&&!replaying)cur.push(k);
    dispatch(k);
    if(mode==='cmd'&&!pending&&!op&&!count){
      if(changed&&!noRec&&!dot&&cur.length)last=cur;
      cur=[];changed=false;snapped=false;noRec=false;
    }
    clamp();
    render();
  }
  if(!B43){
    V.feed=feed;V.draw=render;V.start=function(d){done=d;if(file)load(file);render()};
    if(!VIM)return V;
    /* vim's Ex mode: the file read first, then a command a line at a time. The current line is the last; a command that changes the
       text prints the line it leaves current, a line address prints that line, and an empty line the next one */
    V.begin=function(){if(file)load(file);if(L.length)r=L.length-1;var m=msg;msg='';return m};
    V.attach=function(s2,d){S=s2;done=d;mode='cmd';msg='';clamp();render()};
    V.exLine=function(s){
      var out=[],t=s.replace(/^[\s:]+/,''),pl=function(y){return (nu?String(y+1).padStart(7)+' ':'')+L[y]},empty=L.length===1&&!L[0];
      msg='';snapped=false;V.next=null;
      if(!t){if(r>=L.length-1||empty)return {out:['E501: At end-of-file']};r++;c=first(r);return {out:[pl(r)]}}
      var st={i:0},a=null,b=null;
      if(t.charAt(0)==='%'){a=1;b=L.length;st.i=1}else{a=addr(t,st);b=a;if(t.charAt(st.i)===','){st.i++;b=addr(t,st);if(a===null)a=r+1;if(b===null)b=r+1}}
      var m=t.slice(st.i).trim().match(/^([a-zA-Z]+|#|=|&|!)?/),cm=m[1]||'',f=(a===null?r+1:a)-1,e=(b===null?r+1:b)-1,bad=f<0||e>=L.length||f>e;
      if(/^(p|pr|print|P|nu|number|#|)$/.test(cm)){
        if(bad)return {out:['E16: Invalid range']};
        if(cm&&empty)return {out:['E749: Empty buffer']};
        var num=/^(nu|number|#)$/.test(cm),was=nu;nu=nu||num;
        for(var y=f;y<=e;y++)out.push(pl(y));
        nu=was;r=e;c=first(r);return {out:out};
      }
      if(/^(a|append|i|insert|c|change)$/.test(cm)){if(bad&&!(cm.charAt(0)!=='c'&&e===-1))return {out:['E16: Invalid range']};return {out:[],need:{k:cm.charAt(0),a:f,b:e}}}
      if(/^(vi|visual)$/.test(cm))return {out:[],need:{k:'vi'}};
      if(/^(u|undo)$/.test(cm)){if(!undo)return {out:['Already at oldest change']};var was2={L:L.slice(),r:r,c:c};L=undo.L;r=undo.r;c=undo.c;undo=was2;dirty=L.join('\n')!==clean;return {out:[pl(r)]}}
      if(cm==='!'){var sc=t.slice(st.i).trim().slice(1);if(!sc.trim())return {out:['E471: Argument required']};return {out:[],need:{k:'!',cmd:sc}}}
      if(/^(g|global|v|vglobal)$/.test(cm)){
        var q=t.slice(st.i).trim().slice(cm.length),dl=q.charAt(0),w=q.split(dl),re;
        if(w.slice(2).join(dl).trim().replace(/^(p|pr|print)$/,'')===''){
          try{re=P.safeRe(P.bre(w[1]||''))}catch(x){return {out:['E486: Pattern not found: '+(w[1]||'')]}}
          L.forEach(function(x,y){if((a===null||y>=f&&y<=e)&&re.test(x)===(cm.charAt(0)==='g')){out.push(pl(y));r=y}});
          return {out:out.length?out:['E486: Pattern not found: '+(w[1]||'')]};
        }
      }
      var n0=L.length,t0=L.join('\n'),r0=r;
      ex(t);
      var said=msg&&!/^W10:/.test(msg)?[msg]:[];msg=''; /* the warning is written over by the line printed after the change */
      if(V.next&&V.next.k==='quit')return {out:said,need:{k:'q'}};
      if(/^(e|edit)$/.test(cm)&&file)r=L.length-1;
      if(said.length)return {out:said};
      if(L.length!==n0||L.join('\n')!==t0)return {out:[pl(Math.min(r,L.length-1))]};
      if(r!==r0)return {out:[pl(r)]};
      return {out:[]};
    };
    V.addLines=function(n,T){ /* what a, i or c read, up to the line with a lone dot */
      if(n.k==='c'&&!T.length){snap();L.splice(n.a,n.b-n.a+1);if(!L.length)L=[''];r=Math.min(n.a,L.length-1);return}
      if(!T.length)return;
      snap();
      var at=n.k==='a'?n.b+1:n.k==='i'?Math.max(0,n.b):n.a;
      if(n.k==='c')L.splice(n.a,n.b-n.a+1);
      if(L.length===1&&!L[0]&&n.k!=='c'){L=T.slice();r=L.length-1;return}
      Array.prototype.splice.apply(L,[at,0].concat(T));r=at+T.length-1;c=first(r);
    };
    return V;
  }
  /* 4.3BSD: the editor starts on its files (ex.c main), and runs on the screen (attach) or a line at a time (exLine) */
  initOpts();hush=!!o.hush;
  V.feed=feed;V.draw=render;V.exLine=function(l,eof){lineMode=!S||V.line;zeof=!!eof;return exRun(l)};V.appendLines=appendLines;
  V.attach=function(s2,d){S=s2;done=d;V.line=false;lineMode=false;mode='cmd';msg=V.msg||'';V.msg='';clamp();top=r;render()}; /* from ex: its line at the top */
  V.prompt=function(){return ov('prompt')&&!hush};
  V.opt=ov;V.dirty=function(){return dirty};V.lines=lines;V.dot=dotN;V.setDot=setDot;
  V.begin=function(){ /* the files named (the first read), then +command; what it printed */
    EXO=[];
    try{
      argl=(o.files||[]).slice();argn=0;setLines([]);
      if(argl.length>1&&!hush)print(argl.length+mesg(' files@to edit'));
      if(argl.length){file=argl[0];var m=o.recover?null:readIn(file,'e');if(m)print(m)}
      if(o.plus!==undefined)runCmds(o.plus||'$');
    }catch(x){if(x&&x.exm!==undefined)print(x.exm);else throw x}
    if(!o.line&&dol()&&o.plus===undefined)setDot(1); /* vi starts on the first line; ex on the last */
    return EXO;
  };
  return V;
}

P.command({names:['vi'],path:'/bin',noHelpFlag:function(p){return !!p.bash}, /* Debian's vim answers --help itself (vimArgs) */
  man:{what:'the visual editor',syn:'vi [ file ]',desc:[
    'edits a file on the full screen. you are in command mode: i or a to type text and escape to stop. h j k l move, or the arrow keys. x deletes, dd deletes a line, u undoes, and . repeats.',
    '',
    ':w writes. :q quits. :q! quits regardless. ZZ writes and quits.',
    '',
    'motions: h j k l w b e W B E 0 ^ $ | f F t T ; , % { } H M L G n N / ? \' ` + - and counts before them.',
    'changes: i I a A o O r R x X s S J ~ d c y < > D C Y p P u U ., and "a before a delete, yank or put to use the register named a.',
    'keys: ctrl-f ctrl-b ctrl-d ctrl-u ctrl-e ctrl-y ctrl-g ctrl-l.',
    'colon commands: :w :q :wq :x :e :r :f :set :s :d :g, and a line number to go to it.'],bugs:[
    'there is a way out. everyone finds it eventually.']},
  run:function(a){
    if(P.profile.bsd43){edit43(a,'vi');return}
    var o={},f=a,V;
    if(P.profile.bash){ /* vim's -R (read only), -e (Ex mode), -N and -C ('nocompatible' or not), and -- before the files */
      for(var i=0;i<a.length;i++){var x=a[i];if(x==='--')break;if(x==='-R')o.ro=true;else if(x==='-e')o.line=true;else if(x==='-N')o.nocp=true;else if(x==='-C')o.nocp=false} /* the files: vimArgs's */
      var va=vimArgs(a);
      if(va.err){['VIM - Vi IMproved 9.1 (2024 Jan 02, compiled Nov 04 2026 22:12:34)',va.err,'More info with: "vim -h"'].forEach(function(l){P.typeLine(l,'err')});P.status(1);return} /* mainerr() */
      if(va.no){P.typeLine(va.no,'err');P.queue(function(){P.status(2)});return} /* -g, -A, -H, -F: what this vim was built without, mch_exit(2) */
      if(va.usage){P.say(VIMUSE);P.queue(function(){P.status(0)});return} /* -h, -? or --help: usage(), on standard output */
      f=va.files;
      if(o.line){vimEx(Vi(f[0],null,o));return}
    }
    if(P.piped()){P.typeLine('ex: Visual needs addressable cursor or upline capability','err');return}
    P.program(function(S,res){
      V=Vi(f[0],S,o);
      V.start(res);
      return V;
    });
    if(P.profile.bash)P.queue(function(){if(V&&V.next&&V.next.k==='ex')vimEx(V,true)}); /* Q */
  }});

var VIMNO={g:'E25: GUI cannot be used: Not enabled at compile time',A:'E800: Arabic cannot be used: Not enabled at compile time',H:'E26: Hebrew cannot be used: Not enabled at compile time',
  F:'E27: Farsi support has been removed'}; /* vim.tiny's answers to -g, -A, -H and -F, on standard error, status 2 (real trixie) */
var VIMUSE=["VIM - Vi IMproved 9.1 (2024 Jan 02, compiled Nov 04 2026 22:12:34)", "", "Usage: vim [arguments] [file ..]       edit specified file(s)", "   or: vim [arguments] -               read text from stdin", "   or: vim [arguments] -t tag          edit file where tag is defined", "", "Arguments:", "   --\t\t\tOnly file names after this", "   -v\t\t\tVi mode (like \"vi\")", "   -e\t\t\tEx mode (like \"ex\")", "   -E\t\t\tImproved Ex mode", "   -s\t\t\tSilent (batch) mode (only for \"ex\")", "   -y\t\t\tEasy mode (like \"evim\", modeless)", "   -R\t\t\tReadonly mode (like \"view\")", "   -Z\t\t\tRestricted mode (like \"rvim\")", "   -m\t\t\tModifications (writing files) not allowed", "   -M\t\t\tModifications in text not allowed", "   -b\t\t\tBinary mode", "   -l\t\t\tLisp mode", "   -C\t\t\tCompatible with Vi: 'compatible'", "   -N\t\t\tNot fully Vi compatible: 'nocompatible'", "   -V[N][fname]\t\tBe verbose [level N] [log messages to fname]", "   -n\t\t\tNo swap file, use memory only", "   -r\t\t\tList swap files and exit", "   -r (with file name)\tRecover crashed session", "   -L\t\t\tSame as -r", "   -T <terminal>\tSet terminal type to <terminal>", "   --not-a-term\t\tSkip warning for input/output not being a terminal", "   --ttyfail\t\tExit if input or output is not a terminal", "   -u <vimrc>\t\tUse <vimrc> instead of any .vimrc", "   --noplugin\t\tDon't load plugin scripts", "   -p[N]\t\tOpen N tab pages (default: one for each file)", "   -o[N]\t\tOpen N windows (default: one for each file)", "   -O[N]\t\tLike -o but split vertically", "   +\t\t\tStart at end of file", "   +<lnum>\t\tStart at line <lnum>", "   --cmd <command>\tExecute <command> before loading any vimrc file", "   -c <command>\t\tExecute <command> after loading the first file", "   -S <session>\t\tSource file <session> after loading the first file", "   -s <scriptin>\tRead Normal mode commands from file <scriptin>", "   -w <scriptout>\tAppend all typed commands to file <scriptout>", "   -W <scriptout>\tWrite all typed commands to file <scriptout>", "   --clean\t\t'nocompatible', Vim defaults, no plugins, no viminfo", "   -h  or  --help\tPrint Help (this message) and exit", "   --version\t\tPrint version information and exit"]; /* vim.tiny's usage(), as trixie's prints it for -h, -? and --help */
/* vim 9.1's command_line_scan() as trixie's vim.tiny reads the words: the options it does not know, and those whose argument is missing,
   stop it with mainerr() (the whole word quoted, in err); files: the words that are not options or their arguments */
function vimArgs(a){
  var F=[];
  function no(m){return {err:m,files:F}}
  for(var i=0;i<a.length;i++){var x=a[i];
    if(x==='--')return {err:null,files:F.concat(a.slice(i+1))};
    if(x.charAt(0)!=='-'||x==='-'){F.push(x);continue}
    if(x.charAt(1)==='-'){var n=x.slice(2);
      if(/^help$/i.test(n))return {err:null,usage:true,files:F};
      if(/^(version|literal|nofork|not-a-term|ttyfail|clean)$/i.test(n)||/^noplugin/i.test(n))continue;
      if(/^(cmd|startuptime|log)$/i.test(n)){if(++i>=a.length)return no('Argument missing after: "'+x+'"');continue}
      return no('Unknown option argument: "'+x+'"')}
    for(var j=1;j<x.length;j++){var c=x.charAt(j);
      if(/[cdistTuUwW]/.test(c)){if(j+1<x.length)break;if(++i>=a.length)return no('Argument missing after: "'+x+'"');break}
      if(/[oOp]/.test(c)){while(/\d/.test(x.charAt(j+1)))j++;continue} /* -o3: three windows */
      if(/[gAHF]/.test(c))return {err:null,no:VIMNO[c],files:F}; /* each stops it where it comes, as -h and an unknown letter do */
      if(c==='h'||c==='?')return {err:null,usage:true,files:F};
      if(!/[AbCeEfFghHlLmMnNqRrSvVxXyZ?]/.test(c))return no('Unknown option argument: "'+x+'"')}
  }
  return {err:null,files:F};
}

/* vim's Ex mode, at its : prompt: by the name ex (vim -e), or from the screen with Q. Its commands from a pipe are read without a prompt,
   and without the messages before the first */
function vimEx(V,back){
  var T=P.stdin()!==null?null:false;
  if(!back){var m=V.begin();if(T===false&&m)P.typeLine(m)}
  if(T===false)P.typeLine('Entering Ex mode.  Type "visual" to go to Normal mode.');
  function next(then,text){ /* text: the lines a, i and c read, with no prompt */
    if(T===null){P.input([],function(L){T=L.slice();next(then,text)});return}
    if(T){then(T.length?T.shift():null);return}
    P.ask(text?'':':',function(l){then(l)});
  }
  function step(){next(function(l){
    if(l===P.INT||l===null&&!T){step();return} /* ^C: the prompt again */
    if(l===null)return; /* the end of the pipe */
    var R=V.exLine(l),n=R.need;
    R.out.forEach(function(t){P.typeLine(t)});
    if(!n){step();return}
    if(n.k==='q')return;
    if(n.k==='vi'){
      if(T){step();return}
      P.program(function(S,res){V.attach(S,res);return V});
      P.queue(function(){if(V.next&&V.next.k==='ex')vimEx(V,true)});
      return;
    }
    if(n.k==='!'){P.typeLine(':!'+n.cmd);P.exec(n.cmd);P.queue(step);return}
    var I=[];(function more(){next(function(t){if(t===null||t===P.INT||t==='.'){V.addLines(n,I);step();return}I.push(t);more()},true)})(); /* a, i, c */
  })}
  step();
}

/* 4.3BSD's ex 3.7 is vi, ex, edit, view and e, one program by four names (ex.c main): its flags (- quiet, -R read only, -v visual,
   -t tag, -r recover), then +command, then the files. vi and view start on the screen, the rest at ex's : prompt, a line at a time;
   vi's Q goes to the one and ex's vi to the other. With its input not a terminal, ex reads its commands from it, and prompts for none */
function edit43(a,kind){
  var o={files:[],ro:kind==='view',edit:kind==='edit',line:kind==='ex'||kind==='edit'},i=0;
  for(;i<a.length&&a[i].charAt(0)==='-';i++){
    var w=a[i];
    if(w==='-')o.hush=true;else if(w==='-R')o.ro=true;else if(w==='-v')o.line=false;else if(w==='-r')o.recover=true;else if(w==='-t')o.tag=a[++i]||'';
  }
  if(i<a.length&&a[i].charAt(0)==='+')o.plus=a[i++].slice(1);
  o.files=a.slice(i);
  if(o.recover&&!o.files.length){P.typeLine('No files saved.');return}
  var V=Vi(o.files[0]||'',null,o),first=V.begin();
  if(o.tag!==undefined)first=[o.tag+': No such tag in tags file']; /* no tags file here: the empty buffer and the word */
  if(o.recover&&o.files.length)first=['"'+o.files[0]+'"']; /* nothing preserved: an empty buffer with the name */
  if(!o.line&&(P.piped()||P.stdin()!==null)){first.forEach(function(t){P.typeLine(t)});P.typeLine('Visual needs addressible cursor or upline capability');return}
  if(o.line){first.forEach(function(t){P.typeLine(t)});exLoop(V);return}
  V.msg=first.length?first[first.length-1]:'';
  visual(V);
}
function visual(V){
  P.program(function(S,res){V.attach(S,res);return V});
  P.queue(function(){
    var n=V.next;V.next=null;
    if(!n||n.k==='quit')return;
    if(n.k==='ex'){exLoop(V);return}
    if(n.k==='shell'){P.typeLine(':'+n.s);shell(V,n.n,function(){P.ask('[Hit return to continue]',function(){visual(V)})})}
  });
}
function shell(V,n,then){ /* !command, r !command, w !command, a filter through one, and sh: on the lines of the terminal */
  if(n.k==='sh'){var d=P.bourne.depth();P.bourne.start(true);if(!P.bourne.later(d,null,then))then();return}
  if(!n.cmd.trim()){P.typeLine("Incomplete shell escape command - use 'shell' to get a shell");then();return}
  if(n.k==='!'){P.exec(n.cmd);P.queue(function(){if(V.line)P.typeLine('!');then()});return}
  var input=n.k==='r!'?null:V.lines().slice(n.a-1,n.b);
  P.capture(n.cmd,input,function(out){
    if(n.k==='w!')out.forEach(function(t){P.typeLine(t)});
    else if(n.k==='r!')V.appendLines({k:'a',at:n.at},out);
    else V.appendLines({k:'c',a:n.a,b:n.b},out);
    P.typeLine('!');
    if(n.q){P.queue(function(){});return}
    then();
  });
}
function exLoop(V){
  var T=P.stdin()!==null?null:false; /* commands from a pipe or a file: read them all, prompt for none */
  function next(then){
    if(T===null){P.input([],function(L){T=L.slice();next(then)});return}
    if(T){then(T.length?T.shift():null);return}
    P.ask(V.prompt()?':':'',function(l){then(l)});
  }
  function step(){next(function(l){
    if(l===P.INT){P.typeLine('Interrupt');step();return}
    var eof=l===null;
    if(eof){if(T)return;l='z'} /* ^D at the prompt: the next lines (zop's EOF) */
    V.line=true;
    var R=V.exLine(l,eof);
    R.out.forEach(function(t){P.typeLine(t)});
    if(R.err!==null)P.typeLine(R.err);
    var n=R.need;
    if(!n){step();return}
    if(n.k==='q')return;
    if(n.k==='vi'){if(T){P.typeLine('Open and visual must be used interactively');step();return}visual(V);return}
    if(/^[aic]$/.test(n.k)){var I=[];(function more(){next(function(t){if(t===null||t===P.INT||t==='.'){V.appendLines(n,I);step();return}I.push(t);more()})})();return}
    shell(V,n,step);
  })}
  step();
}
[['ex','/usr/ucb','ex'],['e','/usr/ucb','ex'],['edit','/usr/ucb','edit'],['view','/usr/ucb','view']].forEach(function(x){
  P.command({names:[x[0]],path:x[1],noHelpFlag:true,enabled:function(p){return !!p.bsd43},run:function(a){edit43(a,x[2])}});
});

})(window.Phosphor);
