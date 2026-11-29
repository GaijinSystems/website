/* gaijin.systems: the presentation. At each start (a visit, a reload, the power button's restart; not with ?machine= in the
   address, nor on the teletype) the page starts on a still screen instead of the boot and the login. What it says is the
   file presentation in the guest's home (/usr/guest), root's, which root may change or take away (no file, or nothing in it: no
   presentation, the usual start); it is made at the first start from the == presentation == section of site/content.js
   (which says how it is written), all but the bottom line, which stays the section's. A wrecked machine (wreck.js) shows
   none either (the engine's doing, with wreck.js's fails()): its failing start comes straight away. Ctrl-C, Delete or Backspace (a Mac's delete key), or a phone's ^C key, leaves
   it: a channel change's static for 0.15 s (none with reduced motion, a lighter one with the lite tube effects), then
   the guest is logged in at the shell's prompt, at the top left of a clear glass. It is the engine's start program
   (Phosphor.poweron); SET-UP's button is away while it is up, and holding the power button opens no reset menu. The power
   button's restart (and the reset menu's) reloads the page, so it comes up again, without the static: the channel change
   is only for leaving it. */
(function(Phosphor){
var FILE=null,FOOT=[]; /* the guest's home's presentation, root's (set below, once the home is known); the section's bottom line */
function mark(raw){ /* a section line's marks: | centred, _ the bottom line, either or both; and the rest */
  var s=raw,o={mid:false,foot:false},m;
  while((m=s.match(/^\s*([|_])(?=\s|$)\s?(.*)$/))){if(m[1]==='|')o.mid=true;else o.foot=true;s=m[2]}
  o.s=s;return o;
}
/* the file, made with the system's own: the section's lines but the bottom line's, each centred (so the | goes), as
   root's ed or cat would find them. The visitor's changes to it are kept with their other files */
Phosphor.setup(function(P){
  var src=P.profile.raw.presentation;
  if(!src||!src.length)return;
  var M=src.map(mark),B=M.filter(function(o){return !o.foot}).map(function(o){return o.s});
  FOOT=M.filter(function(o){return o.foot});
  while(B.length&&!B[B.length-1].trim())B.pop();
  while(B.length&&!B[0].trim())B.shift();
  FILE=P.st.home+'/presentation';
  if(B.length)P.sys(FILE,'f',{body:B,mode:'-rw-r--r--'}); /* root's, in the guest's home: the guest reads it, root writes it */
});
Phosphor.poweron(function(S){
  var P=Phosphor,f=FILE&&P.find(FILE,true,false,true),home=P.find(P.st.home,true);
  var body=f&&f.type==='f'&&f.owner==='root'&&!f.prot&&f.parent===home?P.text(f).slice(0,200).map(function(l){return String(l).slice(0,512)}):[]; /* each line cut to what a glass could show, so a huge one is not parsed; root's own, there in the home (not a file the visitor
     had there before, nor a link to one elsewhere), nothing locked, and its first 200 lines at most */
  if(!body.some(function(l){return l.trim()})||new URLSearchParams(location.search).has('machine')||P.teletype())return false;
  var root=document.documentElement,out=document.getElementById('out'),term=document.getElementById('term'),L=items(),gone=false,ro=null,due=0,was='',LEAVE=/^(C-c|Delete|Backspace)$/;
  var ty={n:0,all:0,C:80,out:false}; /* the bottom line's typing: letters out, of all; the glass's columns; gone out */

  function items(){ /* each line: t (text with the glass's marks: \1 \2 struck, \3 \4 a squeezable gap), cls, href; mid centred, foot the bottom line.
                       The file's lines, all centred (a | there is let be), then the section's bottom line */
    var R=[];
    body.map(function(l){return {mid:true,foot:false,s:String(l).replace(/^\s*\|(?=\s|$)\s?/,'')}}) /* not mark(): a file's line may start with _ */
      .concat(FOOT).forEach(function(o){
      var s=o.s;
      if(/^\s*\{mail rows\}\s*$/.test(s)){ /* the letter's project rows, as == mail == has them */
        P.profile.mail.forEach(function(l){if(Array.isArray(l)&&l[2]&&l[2].row)R.push({t:l[0],cls:l[1]||'',href:l[2].href,row:true,mid:o.mid,foot:o.foot})});
        return;
      }
      if(!s.trim()){R.push({t:'',cls:'',mid:o.mid,foot:o.foot});return}
      var x=P.lineOf(P.profile.lines([s])[0]);
      R.push({t:x[0],cls:x[1]||'',href:x[2]&&x[2].href,mid:o.mid,foot:o.foot});
    });
    return R;
  }
  function plain(t){return String(t).replace(/[\u0001-\u0004]/g,'')}
  function wrap(t,C){ /* t's text (with its \1 \2 struck marks) as lines of C letters at most, broken at spaces (a word longer cut), the marks kept on each */
    var A=[],s=false,i,k;
    for(i=0;i<t.length;i++){var c=t.charAt(i);if(c==='\u0001')s=true;else if(c==='\u0002')s=false;else A.push([c,s])}
    var T=A.map(function(a){return a[0]}).join(''),R=[];
    i=0;
    while(i<T.length){
      if(T.length-i<=C){R.push([i,T.length]);break}
      var j=T.lastIndexOf(' ',i+C),end=j>i?j:i+C,next=end;
      while(end>i&&T.charAt(end-1)===' ')end--;
      R.push([i,end]);
      for(i=next;i<T.length&&T.charAt(i)===' ';)i++;
    }
    return R.map(function(r){var o='';s=false;for(k=r[0];k<r[1];k++){if(A[k][1]!==s){o+=s?'\u0002':'\u0001';s=A[k][1]}o+=A[k][0]}return s?o+'\u0002':o});
  }
  function line(it,C){ /* a line's div; a centred one wider than the glass: a div for each of its lines, each centred */
    var over=Math.max(0,plain(it.t).length-C); /* a row too wide for the glass: its gap shrinks, down to 2, as the letter's does */
    var t=it.t.replace(/\u0003([^\u0004]*)\u0004?/,function(m,g){return (g.charAt(0)||' ').repeat(Math.max(2,g.length-over))});
    if(!it.mid||plain(t).length<=C)return part(it,t,C);
    var F=document.createDocumentFragment();
    wrap(t,C).forEach(function(w){F.appendChild(part(it,w,C))});
    return F;
  }
  function part(it,t,C){
    var d=document.createElement('div');d.className='line'+(it.cls?' '+it.cls:'')+(it.row?' row':'');
    var pad=it.mid?Math.max(0,Math.floor((C-plain(t).length)/2)):0;
    if(pad)d.appendChild(document.createTextNode(' '.repeat(pad)));
    var host=d;
    if(it.href){
      host=document.createElement('a');host.href=it.href;
      if(!/^mailto:/i.test(it.href)){host.target='_blank';host.rel='noopener'}
      d.appendChild(host);
    }
    t.split(/(\u0001[^\u0002]*\u0002?)/).forEach(function(p){
      if(!p)return;
      if(p.charAt(0)==='\u0001'){var s=document.createElement('s');s.textContent=plain(p);host.appendChild(s)}
      else host.appendChild(document.createTextNode(p));
    });
    return d;
  }
  function lay(force){ /* drawn whole again for the glass's size now (not when it is the same, unless force): centred across, the block a little
                     above the middle. Sizes from the layout (offsetWidth, offsetHeight), not the screen (nor Phosphor.columns(), which
                     measures the screen): the tube's warm-up squeezes the picture as it starts */
    due=0;if(gone)return;
    var cs=getComputedStyle(out),lh=parseFloat(cs.fontSize)*1.28;
    var p=document.createElement('span');p.textContent='0'.repeat(100);p.style.cssText='position:absolute;visibility:hidden;white-space:pre';
    out.appendChild(p);var cw=p.offsetWidth/100;p.remove();
    var C=cw>0?Math.max(1,Math.floor((out.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight))/cw+.01)):80;
    var H=term.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom); /* the glass's height for lines */
    var now=[C,H,lh,cw].join();if(now===was&&!force)return;was=now;
    out.textContent='';
    var top=box('pr-top'),block=box('pr-block');box('pr-fill');var foot=box('pr-foot'); /* the fill box only takes up the space between */
    L.forEach(function(it){(it.foot?foot:block).appendChild(line(it,C))});
    ty.C=C;
    var b=block.offsetHeight,f=foot.offsetHeight;
    var n=Math.max(1,Math.round((H-b)/2*.75/lh)); /* empty lines above: a quarter fewer than would centre the block (owner: up 25%), and one at least */
    if((n+1)*lh+b+f>H+1)n=Math.max(1,Math.floor((H-b-f)/lh+.01)-1); /* and a line between the block and the bottom line, where there is room */
    for(var i=0;i<n;i++)top.appendChild(box('line',top));
    if(!f)foot.remove();else{ty.all=hide(foot,ty.n);if(ty.out)foot.style.opacity='0'}
  }
  /* the bottom line comes out a letter at a time, as the glass types (spaces quicker), 1.7 s after the screen is up:
     the letters not yet out are there but unseen, so the line keeps its place. Reduced motion: all at once */
  function hide(el,n){ /* shows the first n letters of el's text (the centring spaces before it not counted), hides the rest; gives the count of all */
    var w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),T=[],t,c=0,lead=true,ln=null;
    while((t=w.nextNode()))T.push(t);
    T.forEach(function(t){
      var s=t.nodeValue,cut=s.length,l=t.parentNode.closest('.line');
      if(l!==ln){ln=l;lead=true} /* each of a wrapped line's lines has its own centring spaces */
      for(var i=0;i<s.length;i++){if(lead&&s.charAt(i)===' ')continue;lead=false;if(c>=n&&cut===s.length)cut=i;c++}
      if(cut<s.length){var h=document.createElement('span');h.style.visibility='hidden';h.textContent=s.slice(cut);t.nodeValue=s.slice(0,cut);t.parentNode.insertBefore(h,t.nextSibling)}
    });
    return c;
  }
  function typeFoot(){
    if(gone)return;
    if(calm()){ty.n=Infinity;lay(true);setTimeout(fadeFoot,2000);return}
    (function step(){
      if(gone)return;
      if(ty.n>=ty.all){setTimeout(fadeFoot,2000);return}
      ty.n++;
      var f=out.querySelector('.pr-foot');
      if(f&&!due){f.textContent='';L.forEach(function(it){if(it.foot)f.appendChild(line(it,ty.C))});hide(f,ty.n)} /* only the bottom line drawn again (a redrawing on its way draws it all) */
      var ch=f?f.textContent.replace(/^ +/,'').charAt(ty.n):'';
      setTimeout(step,(ch===' '?.35:1)*(14+Math.random()*38)/(P.profile.speed||1));
    })();
  }
  /* 2 s after it is typed out, it goes out as a fluorescent tube comes on, backwards: steady, a dip and a flutter, then out and back on in
     whole flashes at uneven gaps, each shorter and weaker, a faint glow, and dark. Reduced motion: it just goes */
  function fadeFoot(){
    var f=out.querySelector('.pr-foot');if(gone||!f)return;
    ty.out=true;
    if(calm()||!f.animate){f.style.opacity='0';return}
    function j(x){return x*(.8+Math.random()*.4)} /* the gaps never twice the same */
    var K=[[0,1],[j(120),.82],[j(60),.95],[j(70),.78],[j(60),1],   /* steady, then the flutter */
           [6,0],[j(130),0],[6,1],[j(90),1],                       /* out, and back */
           [6,0],[j(220),0],[6,.75],[j(50),.75],                   /* out longer; a weaker flash */
           [6,0],[j(300),0],[6,.45],[j(30),.45],                   /* a last, brief one */
           [6,.06],[j(350),.06],[200,0]];                          /* the glow left at the ends, fading */
    var t=0,T=K.reduce(function(a,k){return a+k[0]},0);
    f.animate(K.map(function(k){t+=k[0];return {offset:t/T,opacity:k[1]}}),{duration:T,easing:'linear',fill:'forwards'});
  }
  function box(c,host){var d=document.createElement('div');d.className=c;(host||out).appendChild(d);return d}
  function soon(){if(!due&&!gone)due=setTimeout(lay,40)} /* a resize comes as many events: one drawing after them */

  function leave(e){
    if(gone)return;gone=true;
    if(e&&e.code){KEY=e.code;window.addEventListener('keydown',held,true);window.addEventListener('keyup',up,true);window.addEventListener('blur',drop)} /* the key that left, held down: its repeats are not the shell's */
    window.removeEventListener('resize',soon);if(ro)ro.disconnect();clearTimeout(due);
    function blank(){out.textContent=''}
    var started=false;
    function on(){
      if(started)return;started=true;
      root.classList.remove('presenting');
      P.setupButton(true);P.resetMenu(true);
      S.login();
    }
    try{change(blank,on)}catch(x){ /* the static failed: the glass cleared and the login all the same (an error of the login's own is its) */
      if(started)throw x;
      console.error(x);[].forEach.call(document.querySelectorAll('.chg'),function(c){c.remove()});blank();on();
    }
  }
  /* the channel changing, as a CRT's picture goes between two: bands of the glass's green (the retrace), the text's green at a tenth of its brightness, on a dark glass,
     evenly spaced, rising to the right at a 10% grade, a little wavy, running down the glass at half its height a second, and a few flecks of noise;
     the first moment dimmer. 0.15 s. Reduced motion: a cut. effects: lite: the same, drawn plainer
     (no glow or jitter). */
  function change(mid,end){
    var half=false,over=false,c=null;
    function midway(){if(!half){half=true;mid()}}
    var back=0;
    function finish(){if(over)return;over=true;clearTimeout(back);if(c)c.remove();midway();end()}
    if(calm()){finish();return}
    var lite=root.classList.contains('lite'),crt=document.getElementById('crt')||term.parentNode;
    c=document.createElement('canvas');c.className='chg';c.setAttribute('aria-hidden','true');crt.appendChild(c);
    var W=c.clientWidth||1,H=c.clientHeight||1,dpr=lite?1:Math.min(2,window.devicePixelRatio||1),g=c.getContext('2d');
    if(!g){c.remove();finish();return}
    c.width=Math.round(W*dpr);c.height=Math.round(H*dpr);g.scale(dpr,dpr);
    var rgb=(getComputedStyle(root).getPropertyValue('--phos-rgb').trim()||'61,255,126'),T=150,N=5,gap=H/N,tilt=.1,SPEED=.5,ph=Math.random()*6;
    var DIM='rgba('+rgb+',.06)',BAND='rgba('+rgb+',.1)',GLOW='rgba('+rgb+',.09)'; /* the bands: the text's green at 10% of its brightness (the first moment dimmer), and as much less of its glow */
    var F=[];for(var i=0;i<14;i++)F.push({x:Math.random()*W,y:Math.random()*H,l:4+Math.random()*18});
    function draw(k){ /* k: 0 to 1 through the change */
      var dark=!lite&&k<.25, /* lite: the same movement, drawn plainer (no glow, no jitter) */
        off=k*T/1000*SPEED*H; /* SPEED: screen heights a second the bands run down */
      g.clearRect(0,0,W,H);
      g.fillStyle='rgba(2,8,4,.94)';g.fillRect(0,0,W,H); /* the space between the bands: no colour */
      g.strokeStyle=dark?DIM:BAND;
      g.lineWidth=Math.max(4,gap*(dark?.12:.2));
      if(!lite){g.shadowColor=GLOW;g.shadowBlur=6}
      var sh=Math.floor(off/gap),y1=gap*.5+(off-sh*gap); /* the pattern repeats every spacing: drawn from the part over, each band keeping its own wave */
      for(var n=-N-1;n<=N+Math.ceil(W*tilt/gap)+1;n++){ /* from below the glass's bottom left, for the slant: rising to the right */
        var y0=n*gap+y1;
        g.beginPath();
        for(var x=0;x<W+12;x+=12){var y=y0-x*tilt+Math.sin(x/W*9+ph+n-sh)*1.2+(lite?0:(Math.random()-.5)*1.4);if(x)g.lineTo(x,y);else g.moveTo(x,y)}
        g.stroke();
      }
      g.shadowBlur=0;g.fillStyle='rgba(255,255,255,.55)';
      F.forEach(function(f){g.fillRect(f.x,(f.y+off*2)%H,f.l,1)}); /* the flecks */
    }
    back=setTimeout(finish,T+400); /* a tab out of sight draws no frames */
    var t0=null;
    requestAnimationFrame(function frame(t){
      if(over)return;
      var k=t0===null?0:(t-t0)/T;if(t0===null)t0=t;
      if(k>=.25)midway(); /* the old picture goes as the field lights */
      if(k>=1){finish();return}
      draw(k);
      requestAnimationFrame(frame);
    });
  }

  var KEY=null;
  function held(e){if(e.repeat&&e.code===KEY){e.preventDefault();e.stopImmediatePropagation()}}
  function up(e){if(e.code===KEY)drop()}
  function drop(){window.removeEventListener('keydown',held,true);window.removeEventListener('keyup',up,true);window.removeEventListener('blur',drop)} /* its keyup, or the window left: a keyup that never comes */
  S.onkey=function(k,e){
    if(gone)return k.length===1||k==='Enter'||LEAVE.test(k); /* the static, then the prompt: nothing typed meanwhile */
    if(k==='C-c'&&e&&String(window.getSelection&&getSelection()))return false; /* text chosen: ^C copies it */
    if(LEAVE.test(k)){leave(e);return true}
    return false;
  };
  root.classList.add('presenting');
  P.setupButton(false);P.resetMenu(false);
  try{lay()}catch(e){gone=true;out.textContent='';root.classList.remove('presenting');throw e} /* the engine then gives SET-UP back and boots as usual */
  P.presented=true; /* it is up: after-login.js leaves the first prompt alone */
  shown();
  setTimeout(typeFoot,1700);
  window.addEventListener('resize',soon);
  if(window.ResizeObserver){ro=new ResizeObserver(soon);ro.observe(term)}
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(soon); /* the glass's font, once it has come */
  function calm(){return matchMedia('(prefers-reduced-motion:reduce)').matches}
  function shown(){setTimeout(function(){ /* what a screen reader hears: the text once, and the way on */
    var log=document.getElementById('log');if(!log||gone)return;
    L.map(function(it){return plain(it.t).trim()}).filter(Boolean).slice(0,60).concat(['Press Control-C, Delete or Backspace, or the ^C key, to go on to the terminal.']).forEach(function(s){
      var d=document.createElement('div');d.textContent=s;log.appendChild(d);
    });
  },300)}
});
})(window.Phosphor);
