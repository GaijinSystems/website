/* gaijin.systems: the letter, opened each time the page starts. Once the first prompt after the login is up, "mail" is typed at
   it a key at a time, as the login name is, and entered. If the visitor types anything first, or meanwhile, it is left to them,
   and what was typed of "mail" is taken back. Loaded by the V7 machine (machines/machines.js), after wreck.js: while a wrecked
   system's start has the terminal (the boot program's ": " and the rest), it waits, and the first prompt is the shell's once
   the system comes up after all. */
Phosphor.setup(function(P){
  var C='mail',term=document.getElementById('term'),out=document.getElementById('out'),kb=document.getElementById('kb'),i=0,line=null,mine=false,theirs=false,held=false;
  var W=P.wreck,start=W.boot,resume=W.resume;
  W.boot=function(){held=!!(start&&start());return held};
  W.resume=function(pick){held=false;return resume(pick)};
  function send(e){mine=true;kb.dispatchEvent(e);mine=false}
  function touched(e){ /* the visitor's own keys, wherever the page has them: not a bare Shift, Ctrl or Alt, nor a shortcut */
    if(mine||theirs)return;
    if(e.type==='keydown'&&(/^(Shift|Control|Alt|Meta|CapsLock|AltGraph)$/.test(e.key)||e.ctrlKey||e.metaKey))return;
    theirs=true;
    if(i>0&&kb.value.toLowerCase()===C.slice(0,i)){kb.value='';send(new Event('input',{bubbles:true}))} /* not "ma" left in their line */
  }
  document.addEventListener('keydown',touched,true);
  ['input','paste'].forEach(function(t){kb.addEventListener(t,touched,true)});
  function up(){return !theirs&&term.classList.contains('idle')&&out.lastElementChild===line} /* still that first prompt, untouched */
  function key(){
    if(!up()||kb.value.toLowerCase()!==C.slice(0,i))return;
    if(i<C.length){kb.value=C.slice(0,++i);send(new Event('input',{bubbles:true}));setTimeout(key,110);return}
    setTimeout(function(){if(up()&&kb.value.toLowerCase()===C){send(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));i=0;setTimeout(leave,300)}},300);
  }
  /* then Return at mail's "?" after the letter, as its reader would: V7's mail goes on to the next letter, and after the last
     it ends, the letter kept, so the visitor is at the shell's prompt with the letter above it. Not if they have typed meanwhile,
     nor when there was no mail (no "?") */
  function leave(){
    if(theirs)return;
    var idle=term.classList.contains('idle'),tail=out.textContent.slice(-4);
    if(idle&&/\$\s*$/.test(tail))return; /* no letter: mail said so and the shell is back */
    if(!idle||!/\?\s*$/.test(tail)){setTimeout(leave,100);return} /* still printing it, at the teletype's speed */
    setTimeout(function(){if(!theirs&&!kb.value&&term.classList.contains('idle'))send(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))},600);
  }
  (function ready(){if(theirs)return;if(held||!term.classList.contains('idle')){setTimeout(ready,100);return}line=out.lastElementChild;setTimeout(key,700)})();
});
