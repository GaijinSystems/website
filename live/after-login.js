/* gaijin.systems: the letter, opened each time the page starts. Once the first prompt after the login is up, "mail" is typed at
   it a key at a time, as the login name is, and entered. If the visitor types anything first, or meanwhile, it is left to them,
   and what was typed of "mail" is taken back. Loaded by the V7 machine (live/live.js), after wreck.js: while a wrecked
   system's start has the terminal (the boot program's ": " and the rest), it waits: the first prompt is the shell's only
   if the system comes up (a kernel booted by hand at ": "); a wrecked one stays down until SET-UP's reset. After the presentation (present.js), which has shown the projects already, it types nothing. */
Phosphor.setup(function(P){
  var C='mail',term=document.getElementById('term'),out=document.getElementById('out'),kb=document.getElementById('kb'),i=0,line=null,mine=false,theirs=false,held=false;
  var W=P.wreck,start=W.boot,resume=W.resume;
  W.boot=function(){held=!!(start&&start());return held};
  W.resume=function(pick){held=false;var r=resume(pick);setTimeout(ready,100);return r}; /* a kernel booted by hand at ": ": the first prompt may come after all */
  function send(e){mine=true;kb.dispatchEvent(e);mine=false}
  function typed(v){kb.value=v;send(new Event('input',{bubbles:true}))} /* v in the line, as if typed */
  function enter(){send(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))}
  function idle(){return term.classList.contains('idle')}
  function tail(){var t='',n=out.lastChild;while(n&&t.length<4){t=n.textContent+t;n=n.previousSibling}return t.slice(-4)} /* the output's last four characters, read from its last lines alone */
  function touched(e){ /* the visitor's own keys, wherever the page has them: not a bare Shift, Ctrl or Alt, nor a shortcut */
    if(mine||theirs)return;
    if(e.type==='keydown'&&(/^(Shift|Control|Alt|Meta|CapsLock|AltGraph)$/.test(e.key)||e.ctrlKey||e.metaKey))return;
    theirs=true;off(); /* theirs from now on: no need to watch */
    if(i>0&&kb.value.toLowerCase()===C.slice(0,i))typed(''); /* not "ma" left in their line */
  }
  function watch(on){var m=on?'addEventListener':'removeEventListener';document[m]('keydown',touched,true);['input','paste'].forEach(function(t){kb[m](t,touched,true)})}
  function off(){watch(false)} /* nothing to type: no need to watch */
  watch(true);
  function up(){return !theirs&&idle()&&out.lastElementChild===line} /* still that first prompt, untouched */
  function key(){
    if(!up()||kb.value.toLowerCase()!==C.slice(0,i)){off();return}
    if(i<C.length){typed(C.slice(0,++i));setTimeout(key,110);return}
    setTimeout(function(){if(up()&&kb.value.toLowerCase()===C){enter();i=0;setTimeout(leave,300)}},300);
  }
  /* then Return at mail's "?" after the letter, as its reader would: V7's mail goes on to the next letter, and after the last
     it ends, the letter kept, so the visitor is at the shell's prompt with the letter above it. Not if they have typed meanwhile,
     nor when there was no mail (no "?") */
  function leave(){
    if(theirs)return;
    var on=idle(),t=tail();
    if(on&&/\$\s*$/.test(t)){off();return} /* no letter: mail said so and the shell is back */
    if(!on||!/\?\s*$/.test(t)){setTimeout(leave,100);return} /* still printing it, at the teletype's speed */
    setTimeout(function(){if(!theirs&&!kb.value&&idle())enter();off()},600);
  }
  function ready(){if(P.presented){off();return}if(held||theirs)return;if(!idle()){setTimeout(ready,100);return}watch(true);line=out.lastElementChild;setTimeout(key,700)} /* held: a wrecked start has the terminal: no polling, but keys typed at its ": " still count as theirs; W.resume calls ready() again */
  ready();
});
