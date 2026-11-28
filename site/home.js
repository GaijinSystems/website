/* gaijin.systems: the home folder. Every == file: == and == dir: == below is a file or folder on the machine, in the visitor's home unless its path starts with /.

   Paths are relative to the visitor's home (/usr/guest on V7); folders are made as needed. A name starting
   with a dot is hidden: only ls -a shows it. A path starting with / goes
   anywhere (== file: /etc/fortune ==). Lock files with "protected:" in site/config.js.
   Do not type a backtick, or a dollar sign followed by {, between the two backticks. */
Phosphor.content(String.raw`

# Retired and discontinued projects, moved here from the letter. Read it with: cat attic
== file: attic ==
retired and discontinued projects:
~   nothing up here yet.

== file: /usr/gaijin/now ==
what i am doing now:
  ~ (placeholder - edit the now section)

== file: /usr/gaijin/notes/todo ==
[x] warm up the tube
[x] teach it ls
[ ] teach it vi
[ ] find out who keeps logging in as guest
[ ] empty the trash

== file: /usr/gaijin/notes/ideas ==
- a terminal that remembers you.
~   (no.)
- a printer that only prints in lowercase.
- more phosphor.

== file: /usr/gaijin/src/hello.c ==
main()
{
    printf("hello, world\n");
}

== file: /usr/gaijin/secrets ==
so you know the word.
there is not much of a secret. there never was. the machine is warm, and now it is yours.
~ the old hands synced three times before they threw the switch.
~ what root breaks stays broken in this browser. clearing its data for this site mends it.

== file: .profile ==
: .profile - read by sh at login
PATH=:/bin:/usr/bin
TERM=p9
export PATH TERM
stty erase '^h' kill '^u'
umask 022

== file: /usr/gaijin/.plan ==
plan for this week:
  1. keep the tube warm.
  2. answer the mail.
  3. empty the trash. it can wait.

== file: .trash/core ==
@@@@@@@@@@@@@@@@@@@@@@@@^2g@]^|I@½4Z)@wpFu/m6_EEþv7zn@|u.y(r?@þgTGuKF%o_T0<g
q[dom /usr/guest weg¿'N;,53@XP@Þ_8X!xCb@5l[^@.;(h)N@%Ð@jGMr8Y|@t<*Cr@P/!6%xf
@@@@@@@@@@@@@@@ew?v4cz]^Pg@_4_5ÃuUa@PÃ,7W.i)Af4yGh^A@p?@B@Al@B')1*h)|HqckfW%
@gwQo<gaj tube_warm c;u+PadP@1TjD6@[Tsj@qþeÞR^@@iþXg@GI4DeF[v'64pn+jLPÿR0c('
l½|:¿FrWF@HV5Z3[@1WCDQpI.*(lveO.::¿q=LV3(sLSÐE@O@x@1^@wqr!]FOxV94i<@xtCvgr@@
ÿ0@g@,01ÐVG6JzW<^*U)^tHZ @((¿0'zF20p=E3j5Q2k;JB@83N0q8rgVKÐ;%VjhD@+T(9<@Pt"!
Km5o@½xNnj@5[[?TQ@4n)XA7@k^C@Y@ *UnbN|@w fMw;zf"Rqp;!qeH0[½4dBLo;J¿HsjBþvW_b
eKw½@Rxp_s*bÐca%^azpyrzl@lUQe8ÃOEln]w_W&*Hj&_S@uOm?HbCUQ2?c7Z3zþfHyu|p*bV6Up
7TQ'a@4@TTy*l0½dZerk'D¿q?½&O=ÞU TEs.ccK]e tube_warm: phosphor too cold w,½Y@
9L"<W]@dC@j*=+LmÐ@@5@C^A,;D'=Mv(¿_pM:r0dNiWÿ@¿Eno¿r2.lwPwJl/0<=N:nPd?pÞ/FWC/
K*tPbWÞ5@@/uZ(u3[k;@Fg;1ÿ|4u@"GI@o½We@8HZ<nC@ÿZ4QtY2@?lmEOTLUfzGF¿G%þ'@Þ68Hs
0&)þciF /@JwrlaI^ÿ0N|½p N)jrpAG_@1fm?Xq@Ð@E%I*_uB*@@*iY@w /dev/tty0  Þ@w  g6
HWÞ@^?GÞLRE:Ã½<]Ghr'%@@_Bx[u+6'(rP@ym@.i&syÃ[@QS3<9@tOVv_bR5!i@cs^oÐþ1<%K79T
aGxþK@gxL/[^g½@hk@R*RS77)/@XUGm@)Ve@]bWqxDf@ijZoFyNs1Ã?@)82@4*6<.@]JI_=@^bIþ
t@xGþd½OZ0gN0klBkK5nRhYiJLKÿ.H6jWsUxx¿rrRsi95 tube_warm ia@uok94.l½K3(&bÃbN,
sQ2x@cþ¿5fccLÞ[@W(gD@3*F@IW|9Wk.p@|hln7qU u0M½Q@@@QNPU@Z=MI"!yEÃ!J%[!þCafl3@
[ax,^J3Jme2=WP0b<5@9y=9G)NC:M89aÃÐ&(&U|ÿv*@4_HBb+5+4@^1|)ylkUO@M½w@N7fAI!@<%
5Z[@dd7@;?[19nZ@?:mU=r"u;zkq@6S=Obo[kB<Þ3_Ã:Ã^RuP.^6*¿q@3EK=Rr+e2p:@cÐÐT!T=:
< O,ZÐTþ<ÃJ?Dq*Cut*þ^3@4F484X HOME=/usr/guest Hd;w@bRYP7e@y|qÐ½.c7&dÿÐEÃnuYZ
,%R&S( (HK5_6ÞR1H<9s8@7@Ã"h9@k@@3L2.d@|ÐP3?[SQmwI PATH=:/bin:/usr/bin d/@@ÿu
Qw;Zj?NB^9@"@u.gU_S pFHLjAm= TERM=p9 @/3=)mxq@2)ÿl'HgXo^ÐF"j&7|9ÞN,mT7@g!þ=+
oGCWrLi&49FLau@@6flx½@^¿@ÃtÃþ0@v^8¿L=9zzKzkx[:@un7p@/x,eX^E3W<_i tube_warm R
Ð]OþLta9vOi;aK':qÐG13n+b.1ktbfbYH@<!TxuBxÃ)L,zvgQ:1+^Xj:0T@k9ÞlHvBUjQþglf(d6

== file: .trash/letter.bak ==
dear operator,
i have been inside this terminal for some time now.
the keyboard is nice. the phosphor is warm.
please do not unplug me.
~ (never sent)

== file: .trash/.deeper/note ==
you found the bottom of the trash.
there is nothing else down here.
~ unless you know the magic word.
~ the last operator was careless. read what is kept in /etc.
~ go back up: cd ..

== file: .old/readme.v8 ==
this is a phosphor-8 video terminal.
it is plugged into the wall.
please do not lick it.

`);
