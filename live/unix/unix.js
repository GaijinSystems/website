/* origin: phosphor:machines/shared/unix.js @ v1.0.0 */
/* PHOSPHOR-9 terminal: what V7, 4.3BSD and IRIX share: diff's comparison (Hunt and McIlroy's, as V7's diff.c has it and 4.3BSD's
   and SVR3's keep it), V7's pr (which 4.3BSD kept), Berkeley's more (4.3BSD's, and IRIX's /usr/bsd/more) and the manual pages as
   their files keep them. Each machine's own files load this one with the programs that use it, and keep their own words and options.
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE. */
(function(P){
'use strict';
function err(t){P.typeLine(t,'err')}

/* ---------- diff: L0 against L1, the lines of the two files; opt -1 an ed script (-e), 1 the same forwards (-f), 0 the normal
   output; bflag (-b) blanks count as one. The output lines, none when the files are the same ---------- */
P.unixDiff=function(L0,L1,opt,bflag){
  function key(l){return bflag?l.replace(/[ \t]+$/,'').replace(/[ \t]+/g,' '):l}
  var ids=new Map(),F=[L0,L1].map(function(L){return [null].concat(L.map(function(l){var q=key(l);if(!ids.has(q))ids.set(q,ids.size+1);return ids.get(q)}))});
  var len=[L0.length,L1.length],pref=0,suff=0,i,j;
  while(pref<len[0]&&pref<len[1]&&F[0][pref+1]===F[1][pref+1])pref++;
  while(suff<len[0]-pref&&suff<len[1]-pref&&F[0][len[0]-suff]===F[1][len[1]-suff])suff++;
  var S=[0,1].map(function(j){var n=len[j]-pref-suff,s=[{serial:0,value:0}];for(var i=1;i<=n;i++)s.push({serial:i,value:F[j][pref+i]});return s}),sl=[S[0].length-1,S[1].length-1];
  function cmp(x,y){return x.value-y.value||x.serial-y.serial}
  var a0=S[0].slice(1).sort(cmp),b0=S[1].slice(1).sort(cmp),sa=[S[0][0]].concat(a0),sb=[S[1][0]].concat(b0);
  /* equiv() */
  var member=[],n=sl[0],m=sl[1];i=1;j=1;
  while(i<=n&&j<=m){if(sa[i].value<sb[j].value)sa[i++].value=0;else if(sa[i].value===sb[j].value)sa[i++].value=j;else j++}
  while(i<=n)sa[i++].value=0;
  sb[m+1]={value:0,serial:0};
  j=0;
  while(++j<=m){member[j]=-sb[j].serial;while(sb[j+1].value===sb[j].value){j++;member[j]=sb[j].serial}}
  member[j]=-1;
  var cls=[];for(i=1;i<=n;i++)cls[sa[i].serial]=sa[i].value; /* unsort() */
  /* stone() */
  var clist=[],klist=[];
  function newcand(x,y,pred){clist.push({x:x,y:y,pred:pred});return clist.length-1}
  function search(c,k,y){
    if(clist[c[k]].y<y)return k+1;
    var lo=0,hi=k+1,l;
    while((l=(lo+hi)>>1)>lo){var t=clist[c[l]].y;if(t>y)hi=l;else if(t<y)lo=l;else return l}
    return l+1;
  }
  var K=0;klist[0]=newcand(0,0,0);
  for(i=1;i<=n;i++){
    j=cls[i];if(!j)continue;
    var y=-member[j],oldl=0,oldc=klist[0];
    do{
      if(y<=clist[oldc].y)continue;
      var l=search(klist,K,y);
      if(l!==oldl+1)oldc=klist[l-1];
      if(l<=K){if(clist[klist[l]].y<=y)continue;var tc=klist[l];klist[l]=newcand(i,y,oldc);oldc=tc;oldl=l}
      else{klist[l]=newcand(i,y,oldc);K++;break}
    }while((y=member[++j])>0);
  }
  /* unravel() */
  var J=[];
  for(i=0;i<=len[0];i++)J[i]=i<=pref?i:i>len[0]-suff?i+len[1]-len[0]:0;
  for(var q=clist[klist[K]];q.y!==0;q=clist[q.pred])J[q.x+pref]=q.y+pref;
  /* output() and change() */
  var O=[];
  function range(x,y,sep){return String(x>y?y:x)+(x<y?sep+y:'')}
  function change(a1,b1,c1,d1){
    if(a1>b1&&c1>d1)return;
    var ch=a1>b1?'a':c1>d1?'d':'c';
    if(opt!==1)O.push(range(a1,b1,',')+ch+(opt!==-1?range(c1,d1,','):''));
    else O.push(ch+range(a1,b1,' '));
    if(opt===0){for(var x=a1;x<=b1;x++)O.push('< '+L0[x-1]);if(a1<=b1&&c1<=d1)O.push('---')}
    for(var z=c1;z<=d1;z++)O.push((opt===0?'> ':'')+L1[z-1]);
    if(opt!==0&&c1<=d1)O.push('.');
  }
  var mm=len[0],i0,i1,j0,j1;
  J[0]=0;J[mm+1]=len[1]+1;
  if(opt!==-1)for(i0=1;i0<=mm;i0=i1+1){
    while(i0<=mm&&J[i0]===J[i0-1]+1)i0++;
    j0=J[i0-1]+1;i1=i0-1;
    while(i1<mm&&J[i1+1]===0)i1++;
    j1=J[i1+1]-1;J[i1]=j1;
    change(i0,i1,j0,j1);
  }
  else for(i0=mm;i0>=1;i0=i1-1){
    while(i0>=1&&J[i0]===J[i0+1]-1&&J[i0]!==0)i0--;
    j0=J[i0+1]-1;i1=i0+1;
    while(i1>1&&J[i1-1]===0)i1--;
    j1=J[i1-1]+1;J[i1]=j1;
    change(i1,i0,j1,j0);
  }
  if(mm===0)change(1,0,1,len[1]);
  return O;
};

/* ---------- pr: pr.c. 66-line pages: two blank lines, the heading (the file's date, its name or -h's, the page), two more, 56 lines
   of text, five blank; -n columns side by side, -m the files side by side, -t no heading or trailer, -l and -w the length and width,
   -s a separator, +n from page n. A file it cannot open is passed over in silence when its output is the terminal ---------- */
P.unixPr=function(a,raw,words){
  var A=words.slice(1),ncol=1,header=null,ntflg=false,length=66,width=72,tabc='',mflg=false,fpage=0,files=[],O=[];
  for(var i=0;i<A.length;i++){
    var w=A[i];
    if(w.charAt(0)==='-'){
      var c=w.charAt(1);
      if(c==='h'){if(i+1<A.length)header=A[++i];continue}
      if(c==='t'){ntflg=true;continue}
      if(c==='l'){length=parseInt(w.slice(2),10)||0;continue}
      if(c==='w'){width=parseInt(w.slice(2),10)||0;continue}
      if(c==='s'){tabc=w.charAt(2)||'\t';continue}
      if(c==='m'){mflg=true;continue}
      ncol=parseInt(w.slice(1),10)||0;continue;
    }
    if(w.charAt(0)==='+'){fpage=parseInt(w.slice(1),10)||0;continue}
    files.push(w);
    if(mflg)break;
  }
  function untab(l){return tabc?l:P.detab(l)}
  function stamp(d){return P.short(d)+' '+d.getFullYear()} /* ctime's "Nov 19 12:00" and the year */
  function print(L,name,date){
    var margin=ntflg?0:10;
    if(length<=margin)length=66;
    if(width<=0)width=72;
    var cols=mflg?L.length:ncol;
    if(cols>72||cols>width){err('pr: No room for columns.');return false}
    var colw=Math.floor(width/Math.max(cols,1)),per=length-margin,page=1,h=header===null?name:header;
    var src=mflg?null:L.map(untab),at=0;
    while(mflg?L.some(function(f){return f.at<f.L.length}):at<src.length){
      var P2=[];
      if(!ntflg)P2.push('','',stamp(date)+'  '+h+' Page '+page,'','');
      for(var r=0;r<per;r++){
        var line='';
        if(mflg){
          L.forEach(function(f,ci){var t=f.at<f.L.length?untab(f.L[f.at]):'';f.at++;if(ci<L.length-1){t=tabc?t+tabc:t.slice(0,colw).padEnd(colw)}line+=t});
        }
        else if(cols<=1){if(at<src.length)line=src[at++];else{P2.push('');continue}}
        else for(var ci=0;ci<cols;ci++){
          var k=at+ci*per+r,t=k<src.length?src[k]:'';
          line+=ci<cols-1?(tabc?(k<src.length?t+tabc:''):t.slice(0,colw).padEnd(colw)):t;
        }
        P2.push(line.replace(/ +$/,''));
      }
      if(!mflg&&cols>1)at+=per*cols;
      if(!ntflg)while(P2.length<length)P2.push('');
      if(page>=fpage)O=O.concat(P2);
      page++;
      if(mflg&&!L.some(function(f){return f.at<f.L.length}))break;
    }
    return true;
  }
  if(mflg){
    var M=[];files=A.slice(A.indexOf(files[0])).filter(function(x){return x.charAt(0)!=='-'&&x.charAt(0)!=='+'});
    files.forEach(function(x){var n=P.unread(P.find(x));if(n&&!n.prot&&n.type!=='d')M.push({L:P.text(n),at:0})});
    print(M,'',P.now());P.say(O);return;
  }
  if(!files.length){P.input([],function(L){print(L,'',P.now());P.say(O)});return}
  for(var f=0;f<files.length;f++){
    var n=P.unread(P.find(files[f]));
    if(!n||n.prot||n.type==='d'){if(P.piped())err("pr: can't open "+files[f]);continue}
    if(print(P.text(n),files[f],n.date)===false)break;
  }
  P.say(O);
};

/* ---------- more: Berkeley's, 22 lines a screen after the first 23: each {L: its lines, pct, plain: a message, not paged, eof: ask at
   its end too} in turn; prompt(that one, the bytes shown, its bytes, at its end) is what it asks, keys(key) how many lines that key
   shows next; q ends them all; then done(quit), if given ---------- */
P.unixPager=function(J,prompt,keys,done){
  var quit=false;
  (function file(j){
    if(quit||j>=J.length){if(done)done(quit);return}
    var L=J[j].L;
    if(J[j].plain){P.say(L);file(j+1);return}
    var total=L.reduce(function(t,l){return t+l.length+1},0),at=0,pos=0;
    (function screen(n){
      var S=L.slice(at,at+n);at+=S.length;S.forEach(function(l){pos+=l.length+1});
      P.say(S);
      var end=at>=L.length;
      if(end&&!J[j].eof){file(j+1);return}
      var k;
      P.queue(function(){return P.readKey(prompt(J[j],pos,total,end),true).then(function(x){k=x})});
      P.queue(function(){
        if(k==='q'||k==='Q'||k==='C-c'){quit=true;if(done)done(quit);return}
        if(end){file(j+1);return}
        screen(keys(k));
      });
    })(23);
  })(0);
};

/* ---------- the manual pages as the machines keep them: in a page's text \u0002 and a character n stand for n newlines; foot(text,
   date), if given, puts in the machine's own page feet, with tmac.an's "Printed" date. The page's lines ---------- */
P.manText=function(s,foot){
  var d=P.now(),date='Printed '+(d.getMonth()+1)+'/'+d.getDate()+'/'+P.p2(d.getFullYear()%100); /* tmac.an: Printed \n(mo/\n(dy/\n(yr */
  var t=s.replace(/\u0002([\s\S])/g,function(m,n){return '\n'.repeat(n.charCodeAt(0))});
  var L=(foot?foot(t,date):t).split('\n');
  if(L[L.length-1]==='')L.pop();
  return L;
};
P.setup(function(){}); /* nothing to do at start: this notes the file as loaded */
})(window.Phosphor);
