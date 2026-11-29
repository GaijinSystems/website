/* PHOSPHOR-9 terminal: machine "v7-1979", the programs that only load when first run: what each one
   needs, and the manual page that has to be there before it is. */
(function(P){
'use strict';
function game(files,name,man){P.later(files,{names:[name],path:'/usr/games',man:man,hidden:true,noHelpFlag:true})}
game('games/arithmetic.js','arithmetic',{what:'provide drill in number facts',syn:'arithmetic [ +-x/ ] [ range ]',desc:[
  'types out simple arithmetic problems, and waits for an answer to be typed in. if the answer is correct, it types back "Right!", and a new problem. if the answer is wrong, it replies "What?", and waits for another answer. every twenty problems, it publishes statistics on correctness and the time required to answer.',
  'to quit the program, type an interrupt (delete).',
  'the first optional argument determines the kind of problem to be generated; +, -, x, and / respectively cause addition, subtraction, multiplication, and division problems. default is +-. range is a decimal number; all addends, subtrahends, differences, multiplicands, divisors, and quotients will be less than or equal to the value of range. default range is 10.']});
game('games/bcd.js','bcd',{what:'convert to antique media',syn:'bcd [ string ]',desc:['reads the given input and reproduces it in the form of a punched card.']});
game('games/ppt.js','ppt',{what:'convert to antique media',syn:'ppt',desc:['reads the standard input and reproduces it in the form of a paper tape.']});
game(["games/cstdio.js", "games/fortune.js"],"fortune",{"what": "print a random, hopefully interesting, adage", "syn": "fortune", "desc": ["fortune prints out a random adage."]});
game(["games/cstdio.js", "games/dict.js", "games/hangman.js"],"hangman",{"what": "word game", "syn": "hangman [ dict ]", "desc": ["chooses a word at least seven letters long from a word list. the user is to guess letters one at a time.", "the optional argument names an alternate word list. the special name `-a' gets a particular very large word list.", "after each round, hangman reports the average number of guesses per round and the number of rounds.", "unix software is distributed without the -a word list."]});
game(["games/cstdio.js", "games/wump.js"],"wump",{"what": "the game of hunt-the-wumpus", "syn": "wump", "desc": ["plays the game of `Hunt the Wumpus.' A Wumpus is a creature that lives in a cave with several rooms connected by tunnels. You wander among the rooms, trying to shoot the Wumpus with an arrow, meanwhile avoiding being eaten by the Wumpus and falling into Bottomless Pits. There are also Super Bats which are likely to pick you up and drop you in some random room.", "The program asks various questions which you answer one per line; it will give a more detailed description if you want.", "This program is based on one described in People's Computer Company, 2, 2 (November 1973).", "It will never replace Space War."]});
game(["games/quizk.js","games/quiz.js"],"quiz",{"what": "test your knowledge", "syn": "quiz [ -i file ] [ -t ] [ category1 category2 ]", "desc": ["gives associative knowledge tests on various subjects. it asks items chosen from category1 and expects answers from category2. if no categories are specified, quiz gives instructions and lists the available categories.", "quiz tells a correct answer whenever you type a bare newline. at the end of input, upon interrupt, or when questions run out, quiz reports a score and terminates.", "the -t flag specifies `tutorial' mode, where missed questions are repeated later, and material is gradually introduced as you learn.", "the -i flag causes the named file to be substituted for the default index file."]});
game(["games/cstdio.js", "games/backgammon.js"],"backgammon",{"what": "the game", "syn": "backgammon", "desc": ["this program does what you expect. it will ask whether you need instructions."]});
game("games/ching.js","ching",{"what": "the book of changes and other cookies", "syn": "ching [ hexagram ]", "desc": ["the i ching or book of changes is an ancient chinese oracle that has been in use for centuries as a source of wisdom and advice.", "the oracle reads a question from the standard input (up to an eof) and hashes the individual characters in combination with the time of day, process id and any other magic numbers which happen to be lying around the system. the answer is formatted by nroff and appears on the standard output.", "the impatient modern may prefer to settle for chinese cookies; try fortune.", "see also: it furthers one to see the great man."]});
game(["games/cstdio.js", "games/bj.js"],"bj",{"what": "the game of black jack", "syn": "bj", "desc": ["bj is a serious attempt at simulating the dealer in the game of black jack (or twenty-one) as might be found in reno.", "the bet is $2 every hand. a player natural pays $3; a dealer natural loses $2; both is a push. if the dealer has an ace up, the player may make an insurance bet. a pair may be split; a total of ten or eleven may be doubled down. the dealer hits until seventeen or more.", "each question is answered by y followed by a new line for yes, or just new line for no.", "to exit, hit the interrupt key (del) and the action and standing will be printed."]});
game(["games/cstdio.js", "games/moo.js"],"moo",{"what": "guessing game", "syn": "moo", "desc": ["moo is a guessing game imported from england. the computer picks a number consisting of four distinct decimal digits. the player guesses four distinct digits being scored on each guess. a `cow' is a correct digit in an incorrect position. a `bull' is a correct digit in a correct position. the game continues until the player guesses the number (a score of four bulls)."]});
game(["games/cstdio.js", "games/ttt.js"],"ttt",{"what": "tic-tac-toe", "syn": "ttt", "desc": ["ttt is the x and o game popular in the first grade. this is a learning program that never makes the same mistake twice.", "although it learns, it learns slowly. it must lose nearly 80 games to completely know the game."]});
game(["games/dict.js", "games/words.js"],"words",{"what": "word game", "syn": "words string", "desc": ["prints all the uncapitalized words in the word list that can be made from letters in string."]});
game("games/banner.js","banner",{"what": "make long posters", "syn": "banner", "desc": ["reads the standard input and prints it sideways in huge built-up letters on the standard output."]});
game(["games/cstdio.js", "games/cubic.js"],"cubic",{"what": "tic-tac-toe", "syn": "cubic", "desc": ["cubic plays three-dimensional tic-tac-toe on a 4x4x4 board. moves are specified as a sequence of three coordinate numbers in the range 1-4."]});
game(["games/cstdio.js", "games/maze.js"],"maze",{"what": "generate a maze problem", "syn": "maze", "desc": ["asks a few questions and then prints a maze.", "some mazes (especially small ones) have no solutions."]});
game(["games/cstdio.js", "games/reversi.js"],"reversi",{"what": "a game of dramatic reversals", "syn": "reversi [ [ -r ] file ]", "desc": ["reversi (also known as `friends', `chinese friends' and `othello') is played on an 8x8 board using two-sided tokens. during the first four turns, players may only place tokens in the four central squares. subsequently a player must capture one or more of his opponent's tokens.", "your tokens are asterisks and the machine's are at-signs. you move by typing the row and column as two digits (1-8), optionally separated by blanks or tabs. you can also type c to continue, g n to play itself for n moves, n to stop printing the board, o to start it again, p to print the board, q to quit, s for the score.", "at the start of the game only: f to let the machine go first, h n for a handicap of corner squares, l n for the lookahead (four is the default), t n for a time limit on each move.", "given a file name it checkpoints the game, move by move; -r restarts from the file."]});
game(["games/cstdio.js", "games/checkers.js"],"checkers",{"what": "game", "syn": "checkers", "desc": ["black plays first; the program normally plays white. squares are numbered 1 to 32 from black's side. to specify a move, name the square moved from and the square moved to, with a blank between them. for multiple jumps name all the squares touched.", "commands: reverse, reverse roles; backup, undo the last move for each player; list, the record of the game; move, let the program select a move for you; print, a map of the position; help, the full list."]});
game('games/chess.js','chess',{what:'the game of chess',syn:'/usr/games/chess',desc:['a computer program that plays class d chess. moves may be given either in standard (descriptive) notation or in algebraic notation. the symbol `+\' is used to specify check; `o-o\' and `o-o-o\' specify castling. to play black, type `first\'; to print the board, type an empty line.','each move is echoed in the appropriate notation followed by the program\'s reply.','FILES','/usr/lib/book		opening `book\'','DIAGNOSTICS','the most cryptic diagnostic is `eh?\' which means that the input was syntactically incorrect.','WARNING','over-use of this program will cause it to go away.'],bugs:['pawns may be promoted only to queens.']});
/* man and the manual pages (man.js, the V7 manual as nroff printed it); the programs of /bin in commands.js */
P.later(['unix/unix.js','man.js'],{names:['man'],path:'/bin',help:'the manual',noHelpFlag:true,man:{what:'print sections of this manual',syn:'man [ option ... ] [ chapter ] title ...'}});
['passwd','write','mesg','find','diff','cmp','od','sum','pr','chown','chgrp','time','nice'].forEach(function(n){P.later(['unix/unix.js','commands.js'],{names:[n],path:'/bin',hidden:true,noHelpFlag:true})});
/* the C compiler and its tools, V7's own binaries (v7bin.js, with /usr/include in include.js) run by the PDP-11 of pdp11.js; aout.js
   starts them, and a.out runs what they make */
var CC=['pdp11.js','v7bin.js','include.js','aout.js'];
['cc','as','ld','size','nm','strip'].forEach(function(n){P.later(CC,{names:[n],path:'/bin',hidden:true,noHelpFlag:true})});
P.later(CC,{names:['a.out'],hidden:true,noHelpFlag:true});
/* a binary made here (an a.out, a .o) is a file whose store key names its bytes, kept in this browser (aout.js). Once the visitor's
   files are back, each is marked as a program for the shell, and its bytes put back for cat and od. cp copies one as V7's cp
   does, with the mode of the file it copies (less the umask) */
var AKEY='v7-aout/';
function isKey(k){return typeof k==='string'&&k.indexOf(AKEY)===0} /* a key this machine's binaries are kept under */
function ours(n){return n&&n.type==='f'&&isKey(n.store)&&n.body==null}
function bytesOf(s){var b=new Uint8Array(s.length);for(var i=0;i<s.length;i++)b[i]=s.charCodeAt(i)&255;return b}
function files(f){ /* f(n) for each file in the tree, however deep (a list, not recursion); each folder once */
  var seen=new Set(),todo=[P.root];
  while(todo.length){
    var d=todo.pop();if(seen.has(d))continue;seen.add(d);
    var K=Object.keys(d.kids),sub=[];
    K.forEach(function(k){var n=d.kids[k];if(n.type==='d'&&n.kids&&n!==d)sub.push(n);else if(n.type==='f')f(n)});
    for(var i=sub.length-1;i>=0;i--)todo.push(sub[i]);
  }
}
P.v7store={AKEY:AKEY,isKey:isKey,ours:ours,bytesOf:bytesOf,files:files}; /* for aout.js */
function mark(){files(function(n){if(ours(n)){n.prog='a.out';if(typeof n.raw!=='string'){var s=P.saved(n.store);if(typeof s==='string')n.raw=atob(s)}}})}
/* SET-UP's FILES key (engine/export.js) asks here for a file's bytes: a binary of ours is what aout.js keeps, or, after a reload and
   before any program has run (aout.js not loaded yet), what the browser keeps; undefined for any other file, which it reads itself */
P.exportBytes=function(n){
  if(!n.bin||!ours(n))return undefined;
  if(P.v7aout)return P.v7aout.host.content(n);
  var s=P.saved(n.store);return typeof s==='string'?bytesOf(atob(s)):null;
};
P.setup(function(){
  setTimeout(mark,0);
  var cp=P.cmds.cp;
  if(cp)P.cmds.cp=function(a){
    function target(){var t=P.find(a[1],true);return t&&t.type==='d'?P.find(a[1]+'/'+a[0].split('/').pop(),true):t} /* the file cp writes */
    var two=a&&a.length===2,src=two?P.find(a[0],true):null,t0=two?target():null;
    var b0=t0&&t0.body,r=cp.apply(this,arguments);
    if(ours(src)){
      var to=target();
      if(to&&to!==src&&to.type==='f'&&(!t0||to.body!==b0)){ /* written: a copy that could not be made leaves the file as it was */
        to.body=null;to.bin=true;to.store=src.store;to.size=src.size;to.raw=src.raw;to.prog='a.out';
        if(!t0)to.mode=P.modeText(P.modeBits(P.modeOf(src))&~P.umask()&0o777);
      }
    }
    return r;
  };
});
})(window.Phosphor);
