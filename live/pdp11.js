/* PHOSPHOR-9 terminal: machine "v7-1979", the PDP-11/70 under the programs that run on it: the processor (with the EIS and the
   FP11 floating point unit), the memory a process sees through the memory management unit, and the parts of the Version 7 kernel a
   program asks for by its system calls (usr/sys/sys/trap.c, sys1.c-sys4.c, sig.c, ureg.c). The programs themselves are V7's own
   binaries, as they are on its tape (v7bin.js), and what V7's cc, as and ld make of a visitor's C.
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE.

   The kernel works on a host (the file system and the terminal), which aout.js gives it:
     host.namei(abs)               the node at an absolute path, or an errno
     host.stat(node)               {mode, ino, nlink, uid, gid, size, mtime, rdev, dev}
     host.content(node)            its bytes (a Uint8Array)
     host.kids(node)               a folder's names, [[name, node] ...]
     host.creat(abs, mode)         a new empty file (or the one there, emptied), or an errno
     host.store(node, bytes)       the file now holds these bytes
     host.unlink(abs), host.link(from, to), host.chmod(node, mode), host.chown(node, uid, gid), host.mknod(abs, mode),
     host.access(node, bits)       0 or an errno, bits as access(2)'s: 4 r, 2 w, 1 x
     host.tty(node)                the node is the terminal (or /dev/null: 'null')
     host.now()                    seconds since 1970 */
Phosphor.setup(function(P){
'use strict';
var EPERM=1,ENOENT=2,ESRCH=3,EINTR=4,EIO=5,ENXIO=6,E2BIG=7,ENOEXEC=8,EBADF=9,ECHILD=10,EAGAIN=11,ENOMEM=12,EACCES=13,EFAULT=14,
    ENOTBLK=15,EBUSY=16,EEXIST=17,EXDEV=18,ENODEV=19,ENOTDIR=20,EISDIR=21,EINVAL=22,ENFILE=23,EMFILE=24,ENOTTY=25,ETXTBSY=26,
    EFBIG=27,ENOSPC=28,ESPIPE=29,EROFS=30,EMLINK=31,EPIPE=32;
var SIGHUP=1,SIGINT=2,SIGQUIT=3,SIGINS=4,SIGTRC=5,SIGIOT=6,SIGEMT=7,SIGFPT=8,SIGKIL=9,SIGBUS=10,SIGSEG=11,SIGSYS=12,SIGPIPE=13,
    SIGCLK=14,SIGTRM=15,NSIG=17;
var USIZE=16,SSIZE=20,SINCR=20,NOFILE=20,NCARGS=5120,MAXMEM=64*32,MAXUPRC=25,NPROC=150,PIPSIZ=4096;
function ctos(x){return (x+127)>>7} /* clicks (64 bytes) to 8K segments */
function btoc(x){return ((x>>>0)+63)>>>6}

/* a fault inside an instruction: the instruction is undone, and the kernel sees the trap */
function Fault(sig){this.sig=sig}

/* the floating point unit's zero (see the unit below) */
var FZ={s:0,e:0,m:0n};

/* ---------- a process: its memory (D space, and I space for a separate I and D program), registers and kernel state ---------- */
function Proc(){
  this.d=new Uint8Array(65536);this.i=this.d;
  this.dmap=new Uint8Array(1024);this.imap=this.dmap; /* per 64-byte click: 0 none, 1 read only, 2 read and write */
  this.r=[0,0,0,0,0,0,0,0];this.N=0;this.Z=0;this.V=0;this.C=0;this.T=0;
  this.ac=[FZ,FZ,FZ,FZ,FZ,FZ];this.fps=0;this.fec=0;this.fea=0;
  this.ts=0;this.ds=0;this.ss=0;this.sep=0;
  this.fd=[];this.sig=[];for(var s=0;s<NSIG;s++)this.sig[s]=0;
  this.pend=0;this.cursig=0;
  this.uid=0;this.gid=0;this.umask=0;this.cwd='/';this.pid=0;this.ppid=0;
  this.state='run';this.xstat=0;this.kids=0;this.utime=0;this.stime=0;this.cutime=0;this.cstime=0;
  this.name='';
}

function Kernel(host){
  var K=this,procs=[],nextPid=0,cur=null,files=new Map(); /* files: node -> the bytes of a file open for writing, until it is put back */
  K.procs=procs;K.host=host;
  K.out=null; /* out(fd, bytes): what a process writes on the terminal */

  /* ---------- the memory management unit: where a process's text, data and stack are (estabur) ---------- */
  function estab(p,nt,nd,ns,sep){
    if(sep){if(ctos(nt)>8||ctos(nd)+ctos(ns)>8)return false}
    else if(ctos(nt)+ctos(nd)+ctos(ns)>8)return false;
    if(nt+nd+ns+USIZE>MAXMEM)return false;
    var dm=new Uint8Array(1024),im=sep?new Uint8Array(1024):dm,k,base;
    for(k=0;k<nt;k++)im[k]=1;
    base=sep?0:ctos(nt)*128;
    for(k=0;k<nd;k++)dm[base+k]=2;
    for(k=1024-ns;k<1024;k++)dm[k]=2;
    p.dmap=dm;p.imap=im;p.ts=nt;p.ds=nd;p.ss=ns;p.sep=sep;
    return true;
  }
  function dbase(p){return p.sep?0:ctos(p.ts)*128}
  function grow(p,sp){ /* the stack grows down to sp, if it can */
    var si=(((-sp)&0xffff)>>6)-p.ss+SINCR;
    if(((-sp)&0xffff)===0)si=1024-p.ss+SINCR;
    if(si<=0)return false;
    var old=p.ss;
    if(!estab(p,p.ts,p.ds,p.ss+si,p.sep))return false;
    p.d.fill(0,(1024-p.ss)*64,(1024-old)*64);
    return true;
  }
  K.grow=grow;

  /* ---------- the processor ---------- */
  var p,R,D,I,DM,IM,N,Z,V,C,sv=[0,0,0,0,0,0,0,0],svN,svZ,svV,svC;
  function load(q){p=q;R=q.r;D=q.d;I=q.i;DM=q.dmap;IM=q.imap;N=q.N;Z=q.Z;V=q.V;C=q.C}
  function save(){p.N=N;p.Z=Z;p.V=V;p.C=C}
  function rw(a){if(a&1)throw new Fault(SIGBUS);if(!DM[a>>6])throw new Fault(SIGSEG);return D[a]|D[a+1]<<8}
  function ww(a,v){if(a&1)throw new Fault(SIGBUS);if(DM[a>>6]!==2)throw new Fault(SIGSEG);D[a]=v&255;D[a+1]=(v>>8)&255}
  function rb(a){if(!DM[a>>6])throw new Fault(SIGSEG);return D[a]}
  function wb(a,v){if(DM[a>>6]!==2)throw new Fault(SIGSEG);D[a]=v&255}
  function iw(a){if(a&1)throw new Fault(SIGBUS);if(!IM[a>>6])throw new Fault(SIGSEG);return I[a]|I[a+1]<<8}
  function fetch(){var pc=R[7];var v=iw(pc);R[7]=(pc+2)&0xffff;return v}
  /* an operand's address: a register is -1-r, an address in I space (the immediate operand) has 0x10000 added */
  function ea(m,r,inc){
    var a,x;
    switch(m){
    case 0:return -1-r;
    case 1:return r===7?R[7]|0x10000:R[r]; /* through the PC: the instruction stream, I space (c2's (pc),x(r)) */
    case 2:a=R[r];R[r]=(a+(r>=6?2:inc))&0xffff;return r===7?a|0x10000:a;
    case 3:a=R[r];R[r]=(a+2)&0xffff;return r===7?iw(a):rw(a);
    case 4:a=R[r]=(R[r]-(r>=6?2:inc))&0xffff;return r===7?a|0x10000:a;
    case 5:a=R[r]=(R[r]-2)&0xffff;return r===7?iw(a):rw(a);
    case 6:x=fetch();return (R[r]+x)&0xffff;
    default:x=fetch();return rw((R[r]+x)&0xffff);
    }
  }
  function getw(a){return a<0?R[-1-a]:a>0xffff?iw(a&0xffff):rw(a)}
  function putw(a,v){v&=0xffff;if(a<0)R[-1-a]=v;else if(a>0xffff)throw new Fault(SIGSEG);else ww(a,v)}
  function getb(a){return a<0?R[-1-a]&255:a>0xffff?(iw(a&0xfffe)>>((a&1)*8))&255:rb(a)}
  function putb(a,v){v&=255;if(a<0)R[-1-a]=(R[-1-a]&0xff00)|v;else if(a>0xffff)throw new Fault(SIGSEG);else wb(a,v)}
  function push(v){var s=R[6]=(R[6]-2)&0xffff;ww(s,v)}
  function pop(){var s=R[6];var v=rw(s);R[6]=(s+2)&0xffff;return v}
  function nzw(v){N=(v>>15)&1;Z=v===0?1:0}
  function nzb(v){N=(v>>7)&1;Z=v===0?1:0}
  function sx(v){return v&0x8000?v-0x10000:v}


  /* ---------- the floating point unit. A number is {s, e, m}: (-1)^s * m * 2^e, m a BigInt of the format's 24 (F) or 56 (D)
     bits, 0n for zero; each result is rounded to the format in use (FD) the way the FP11 rounds, by the first bit cut off,
     unless FT says to cut ---------- */
  var FD=0x80,FL=0x40,FT=0x20,ZERO=FZ;
  function blen(m){return m===0n?0:m.toString(2).length}
  function fnorm(s,e,m,bits){ /* m * 2^e, rounded to bits */
    if(m<0n){m=-m;s^=1}
    if(m===0n)return ZERO;
    var l=blen(m);
    if(l>bits){
      var sh=l-bits,g=(m>>BigInt(sh-1))&1n;
      m>>=BigInt(sh);e+=sh;
      if(g&&!(p.fps&FT)){m+=1n;if(blen(m)>bits){m>>=1n;e++}}
    }else if(l<bits){m<<=BigInt(bits-l);e-=bits-l}
    var x=e+bits+128;
    if(x<=0)return ZERO; /* underflow: 0 */
    if(x>255)p.fps|=2; /* overflow: FV */
    return {s:s,e:e,m:m};
  }
  function bits(){return p.fps&FD?56:24}
  function fval(w0,w1,w2,w3,dbl){
    var x=(w0>>7)&255;if(!x)return ZERO;
    var m=BigInt(((w0&127)|128)*65536+w1);
    if(dbl)m=(m<<32n)|BigInt(w2*65536+w3);
    return {s:(w0>>15)&1,e:x-128-(dbl?56:24),m:m};
  }
  function fwords(v,dbl){ /* v in F or D format: [w0, w1, w2, w3] */
    if(v.m===0n)return [0,0,0,0];
    var b=dbl?56:24,m=v.m,e=v.e;
    if(blen(m)!==b){var r=fnorm(v.s,e,m,b);m=r.m;e=r.e;if(m===0n)return [0,0,0,0]}
    var x=(e+b+128)&255,s=v.s?0x8000:0;
    if(dbl)return [s|(x<<7)|Number((m>>48n)&127n),Number((m>>32n)&0xffffn),Number((m>>16n)&0xffffn),Number(m&0xffffn)];
    return [s|(x<<7)|Number((m>>16n)&127n),Number(m&0xffffn),0,0];
  }
  function fget(a,dbl){ /* a number in F or D format from memory */
    var w0=rw(a),w1=rw((a+2)&0xffff),w2=0,w3=0;
    if(dbl){w2=rw((a+4)&0xffff);w3=rw((a+6)&0xffff)}
    return fval(w0,w1,w2,w3,dbl);
  }
  function fput(a,v,dbl){var w=fwords(v,dbl);ww(a,w[0]);ww((a+2)&0xffff,w[1]);if(dbl){ww((a+4)&0xffff,w[2]);ww((a+6)&0xffff,w[3])}}
  function fea(m,r,len){ /* a floating operand's address: mode 0 is an accumulator */
    var a,x;
    switch(m){
    case 0:return -1-r;
    case 1:return r===7?R[7]|0x10000:R[r];
    case 2:a=R[r];R[r]=(a+(r===7?2:len))&0xffff;return r===7?a|0x10000:a;
    case 3:a=R[r];R[r]=(a+2)&0xffff;return r===7?iw(a):rw(a);
    case 4:a=R[r]=(R[r]-(r===7?2:len))&0xffff;return r===7?a|0x10000:a;
    case 5:a=R[r]=(R[r]-2)&0xffff;return r===7?iw(a):rw(a);
    case 6:x=fetch();return (R[r]+x)&0xffff;
    default:x=fetch();return rw((R[r]+x)&0xffff);
    }
  }
  function fsrc(a,dbl){
    if(a<0){var r=-1-a;if(r>5)throw new Fault(SIGINS);return p.ac[r]}
    if(a>0xffff){var w=iw(a&0xffff);return fval(w,0,0,0,false)} /* immediate: one word, the rest 0 */
    return fget(a,dbl);
  }
  function fdst(a,v,dbl){
    if(a<0){var r=-1-a;if(r>5)throw new Fault(SIGINS);p.ac[r]=v;return}
    if(a>0xffff)throw new Fault(SIGSEG);
    fput(a,v,dbl);
  }
  function fsign(v){return v.m===0n?0:v.s?-1:1}
  function fcc(v){p.fps=(p.fps&~15)|(v.m!==0n&&v.s?8:0)|(v.m===0n?4:0)}
  function fadd(a,b,neg){ /* a + b, or a - b */
    var bs=neg?b.s^1:b.s;
    if(b.m===0n)return fnorm(a.s,a.e,a.m,bits());
    if(a.m===0n)return fnorm(bs,b.e,b.m,bits());
    var e=Math.min(a.e,b.e),d1=a.e-e,d2=b.e-e;
    if(d1>130)return fnorm(a.s,a.e,a.m,bits()); /* the other is too small to count */
    if(d2>130)return fnorm(bs,b.e,b.m,bits());
    var ma=a.m<<BigInt(d1),mb=b.m<<BigInt(d2),t=(a.s?-ma:ma)+(bs?-mb:mb);
    return fnorm(0,e,t,bits());
  }
  function fcmp(a,b){ /* the sign of a - b */
    var sa=fsign(a),sb=fsign(b);
    if(sa!==sb)return sa<sb?-1:1;
    if(!sa)return 0;
    var d=fadd(a,b,true);
    return fsign(d);
  }
  function fint(v){ /* the integer part, cut toward zero, as a BigInt */
    if(v.m===0n)return 0n;
    var i=v.e>=0?v.m<<BigInt(v.e):v.e<=-200?0n:v.m>>BigInt(-v.e);
    return v.s?-i:i;
  }
  function fexp(v){return v.m===0n?-128:v.e+blen(v.m)} /* the exponent the format holds, less its excess 128 */
  function fpe(code){p.fec=code;if(!(p.fps&0x4000)){p.fps|=0x8000;throw new Fault(SIGFPT)}}
  function fpu(op){
    var o=(op>>8)&15,ac=(op>>6)&3,m=(op>>3)&7,r=op&7,dbl=(p.fps&FD)?1:0,len=dbl?8:4,a,v,s;
    switch(o){
    case 0:
      switch((op>>6)&3){
      case 0:
        switch(op&63){
        case 0:N=(p.fps>>3)&1;Z=(p.fps>>2)&1;V=(p.fps>>1)&1;C=p.fps&1;return; /* cfcc */
        case 1:p.fps&=~FD;return; /* setf */
        case 2:p.fps&=~FL;return; /* seti */
        case 9:p.fps|=FD;return; /* setd */
        case 10:p.fps|=FL;return; /* setl */
        default:throw new Fault(SIGINS);
        }
      case 1:a=ea(m,r,2);p.fps=getw(a)&0xcfff;return; /* ldfps */
      case 2:a=ea(m,r,2);putw(a,p.fps);return; /* stfps */
      default:a=ea(m,r,2);putw(a,p.fec);if(a>=0)putw((a+2)&0xffff,p.fea);return; /* stst */
      }
    case 1:
      a=fea(m,r,len);
      switch(ac){
      case 0:fdst(a,ZERO,dbl);p.fps=(p.fps&~15)|4;return; /* clrf */
      case 1:v=fsrc(a,dbl);fcc(v);p.fps&=~3;return; /* tstf */
      case 2:v=fsrc(a,dbl);v={s:0,e:v.e,m:v.m};fdst(a,v,dbl);fcc(v);p.fps&=~3;return; /* absf */
      default:v=fsrc(a,dbl);v=v.m===0n?ZERO:{s:v.s^1,e:v.e,m:v.m};fdst(a,v,dbl);fcc(v);p.fps&=~3;return; /* negf */
      }
    case 2:a=fea(m,r,len);s=fsrc(a,dbl);v=p.ac[ac];v=fnorm(v.s^s.s,v.e+s.e,v.m*s.m,bits());p.ac[ac]=v;fcc(v);p.fps&=~3;return; /* mulf */
    case 3: /* modf: the product's integer part to AC|1 (an even AC), its fraction to AC */
      a=fea(m,r,len);s=fsrc(a,dbl);v=p.ac[ac];
      var ps=v.s^s.s,pm=v.m*s.m,pe=v.e+s.e,im=pe>=0?pm:pe<=-300?0n:(pm>>BigInt(-pe))<<BigInt(-pe),fm=pm-im;
      var fr=fnorm(ps,pe,fm,bits());
      if(!(ac&1))p.ac[ac|1]=fnorm(ps,pe,im,bits());
      p.ac[ac]=fr;fcc(fr);p.fps&=~3;return;
    case 4:a=fea(m,r,len);v=fadd(p.ac[ac],fsrc(a,dbl),false);p.ac[ac]=v;fcc(v);p.fps&=~3;return; /* addf */
    case 5:a=fea(m,r,len);v=fsrc(a,dbl);p.ac[ac]=v;fcc(v);p.fps&=~3;return; /* ldf */
    case 6:a=fea(m,r,len);v=fadd(p.ac[ac],fsrc(a,dbl),true);p.ac[ac]=v;fcc(v);p.fps&=~3;return; /* subf */
    case 7:a=fea(m,r,len);s=fcmp(fsrc(a,dbl),p.ac[ac]);p.fps=(p.fps&~15)|(s<0?8:0)|(s===0?4:0);return; /* cmpf */
    case 8:a=fea(m,r,len);fdst(a,p.ac[ac],dbl);return; /* stf */
    case 9: /* divf */
      a=fea(m,r,len);s=fsrc(a,dbl);
      if(s.m===0n){fpe(4);return}
      v=p.ac[ac];v=fnorm(v.s^s.s,v.e-s.e-64,(v.m<<64n)/s.m,bits());p.ac[ac]=v;fcc(v);p.fps&=~3;return;
    case 10: /* stexp */
      a=ea(m,r,2);s=fexp(p.ac[ac]);
      putw(a,s&0xffff);p.fps=(p.fps&~15)|(s<0?8:0)|(s===0?4:0);N=s<0?1:0;Z=s===0?1:0;V=0;C=0;return;
    case 11: /* stcfi: to an integer (FL: a long), cut toward zero */
      var lng=p.fps&FL,bi=fint(p.ac[ac]);
      a=ea(m,r,lng?4:2);
      var bad=lng?(bi>2147483647n||bi< -2147483648n):(bi>32767n||bi< -32768n);
      v=bad?0:Number(bi);
      if(lng){var u=v<0?v+4294967296:v;putw(a,Math.floor(u/65536));if(a>=0)putw((a+2)&0xffff,u&0xffff)}
      else putw(a,v&0xffff);
      p.fps=(p.fps&~15)|(v<0?8:0)|(v===0?4:0)|(bad?1:0);N=v<0?1:0;Z=v===0?1:0;V=0;C=bad?1:0;
      if(bad&&(p.fps&0x400))fpe(6);
      return;
    case 12: /* stcfd / stcdf: stored in the other format */
      a=fea(m,r,dbl?4:8);v=p.ac[ac];
      if(dbl)v=fnorm(v.s,v.e,v.m,24);
      if(a<0){var rr=-1-a;if(rr>5)throw new Fault(SIGINS);p.ac[rr]=v}
      else{if(a>0xffff)throw new Fault(SIGSEG);fput(a,v,!dbl)}
      fcc(v);p.fps&=~3;return;
    case 13: /* ldexp */
      a=ea(m,r,2);s=sx(getw(a));v=p.ac[ac];
      if(v.m!==0n){
        if(s+128>255)p.fps|=2;
        v=s+128<=0?ZERO:{s:v.s,e:s-blen(v.m),m:v.m};
      }
      p.ac[ac]=v;fcc(v);return;
    case 14: /* ldcif: from an integer (FL: a long) */
      var L=p.fps&FL,iv;
      a=ea(m,r,L?4:2);
      if(L){
        if(a<0)iv=sx(R[-1-a])*65536;
        else if(a>0xffff)iv=sx(iw(a&0xffff))*65536;
        else{var hi2=rw(a),lo2=rw((a+2)&0xffff);iv=sx(hi2)*65536+lo2}
      }else iv=sx(getw(a));
      v=fnorm(0,0,BigInt(iv),bits());p.ac[ac]=v;fcc(v);p.fps&=~3;return;
    default: /* ldcdf / ldcfd: from the other format */
      a=fea(m,r,dbl?4:8);
      if(a<0){var r3=-1-a;if(r3>5)throw new Fault(SIGINS);v=p.ac[r3]}
      else if(a>0xffff){v=fval(iw(a&0xffff),0,0,0,false)}
      else v=fget(a,!dbl);
      v=fnorm(v.s,v.e,v.m,bits());p.ac[ac]=v;fcc(v);p.fps&=~3;return;
    }
  }

  /* ---------- one instruction ---------- */
  function step(){
    var op=fetch(),hi=op>>12,m,r,a,s,d,v,x;
    switch(hi){
    case 0:
      if(op<0o400){
        if(op<0o100){
          switch(op){
          case 0:throw new Fault(SIGBUS); /* halt, in user mode */
          case 1:case 5:return; /* wait, reset: nothing in user mode */
          case 2:case 6:R[7]=pop();x=pop();N=(x>>3)&1;Z=(x>>2)&1;V=(x>>1)&1;C=x&1;p.T=(x>>4)&1;return; /* rti, rtt */
          case 3:throw new Fault(SIGTRC); /* bpt */
          case 4:throw new Fault(SIGIOT); /* iot */
          default:throw new Fault(SIGINS);
          }
        }
        if(op<0o200){m=(op>>3)&7;if(!m)throw new Fault(SIGINS);R[7]=ea(m,op&7,2)&0xffff;return} /* jmp */
        if(op<0o210){r=op&7;R[7]=R[r];R[r]=pop();return} /* rts */
        if(op<0o240)throw new Fault(SIGINS); /* spl: not in user mode */
        if(op<0o300){if(op&0o20){if(op&8)N=1;if(op&4)Z=1;if(op&2)V=1;if(op&1)C=1}else{if(op&8)N=0;if(op&4)Z=0;if(op&2)V=0;if(op&1)C=0}return}
        a=ea((op>>3)&7,op&7,2);v=getw(a);v=((v>>8)|(v<<8))&0xffff;putw(a,v);nzb(v&255);V=0;C=0;return; /* swab */
      }
      if(op<0o4000){ /* br, bne, beq, bge, blt, bgt, ble */
        var t;
        switch(op>>8){
        case 1:t=1;break;case 2:t=!Z;break;case 3:t=Z;break;case 4:t=!(N^V);break;case 5:t=N^V;break;
        case 6:t=!(Z||(N^V));break;default:t=Z||(N^V);
        }
        if(t){x=op&255;if(x&128)x-=256;R[7]=(R[7]+2*x)&0xffff}
        return;
      }
      if(op<0o5000){ /* jsr */
        m=(op>>3)&7;if(!m)throw new Fault(SIGINS);
        r=(op>>6)&7;a=ea(m,op&7,2)&0xffff;push(R[r]);R[r]=R[7];R[7]=a;return;
      }
      if(op<0o7000)return single(op,false);
      throw new Fault(SIGINS);
    case 1: /* mov */
      s=getw(ea((op>>9)&7,(op>>6)&7,2));a=ea((op>>3)&7,op&7,2);putw(a,s);nzw(s);V=0;return;
    case 2: /* cmp */
      s=getw(ea((op>>9)&7,(op>>6)&7,2));d=getw(ea((op>>3)&7,op&7,2));v=(s-d)&0xffff;
      nzw(v);V=((s^d)&(~(d^v))&0x8000)?1:0;C=s<d?1:0;return;
    case 3: /* bit */
      s=getw(ea((op>>9)&7,(op>>6)&7,2));d=getw(ea((op>>3)&7,op&7,2));nzw(s&d);V=0;return;
    case 4: /* bic */
      s=getw(ea((op>>9)&7,(op>>6)&7,2));a=ea((op>>3)&7,op&7,2);v=getw(a)&~s&0xffff;putw(a,v);nzw(v);V=0;return;
    case 5: /* bis */
      s=getw(ea((op>>9)&7,(op>>6)&7,2));a=ea((op>>3)&7,op&7,2);v=getw(a)|s;putw(a,v);nzw(v);V=0;return;
    case 6: /* add */
      s=getw(ea((op>>9)&7,(op>>6)&7,2));a=ea((op>>3)&7,op&7,2);d=getw(a);x=s+d;v=x&0xffff;putw(a,v);
      nzw(v);V=(~(s^d)&(s^v)&0x8000)?1:0;C=x>0xffff?1:0;return;
    case 7:return eis(op);
    case 8:
      if(op<0o104000){ /* bpl, bmi, bhi, blos, bvc, bvs, bcc, bcs */
        var b;
        switch((op>>8)&7){
        case 0:b=!N;break;case 1:b=N;break;case 2:b=!C&&!Z;break;case 3:b=C||Z;break;
        case 4:b=!V;break;case 5:b=V;break;case 6:b=!C;break;default:b=C;
        }
        if(b){x=op&255;if(x&128)x-=256;R[7]=(R[7]+2*x)&0xffff}
        return;
      }
      if(op<0o104400)throw new Fault(SIGEMT); /* emt */
      if(op<0o105000)return K.trap(p,op); /* trap: sys */
      if(op<0o106400)return single(op,true);
      if(op>=0o106500&&op<0o106700){ /* mfpd, mtpd: the same space, in user mode */
        a=ea((op>>3)&7,op&7,2);
        if(op<0o106600){x=a<0?R[-1-a]:getw(a);push(x);nzw(x);V=0}else{x=pop();putw(a,x);nzw(x);V=0}
        return;
      }
      throw new Fault(SIGINS);
    case 9: /* movb */
      s=getb(ea((op>>9)&7,(op>>6)&7,1));a=ea((op>>3)&7,op&7,1);
      if(a<0)R[-1-a]=s&128?s|0xff00:s;else putb(a,s);
      nzb(s);V=0;return;
    case 10: /* cmpb */
      s=getb(ea((op>>9)&7,(op>>6)&7,1));d=getb(ea((op>>3)&7,op&7,1));v=(s-d)&255;
      nzb(v);V=((s^d)&(~(d^v))&128)?1:0;C=s<d?1:0;return;
    case 11: /* bitb */
      s=getb(ea((op>>9)&7,(op>>6)&7,1));d=getb(ea((op>>3)&7,op&7,1));nzb(s&d);V=0;return;
    case 12: /* bicb */
      s=getb(ea((op>>9)&7,(op>>6)&7,1));a=ea((op>>3)&7,op&7,1);v=getb(a)&~s&255;putb(a,v);nzb(v);V=0;return;
    case 13: /* bisb */
      s=getb(ea((op>>9)&7,(op>>6)&7,1));a=ea((op>>3)&7,op&7,1);v=getb(a)|s;putb(a,v);nzb(v);V=0;return;
    case 14: /* sub */
      s=getw(ea((op>>9)&7,(op>>6)&7,2));a=ea((op>>3)&7,op&7,2);d=getw(a);v=(d-s)&0xffff;putw(a,v);
      nzw(v);V=((s^d)&~(s^v)&0x8000)?1:0;C=d<s?1:0;return;
    default:
      return fpu(op);
    }
  }
  function single(op,byte){
    var f=(op>>6)&0o77,m=(op>>3)&7,r=op&7,a,d,v,c;
    if(!byte){
      switch(f){
      case 0o50:a=ea(m,r,2);putw(a,0);N=0;Z=1;V=0;C=0;return; /* clr */
      case 0o51:a=ea(m,r,2);v=~getw(a)&0xffff;putw(a,v);nzw(v);V=0;C=1;return; /* com */
      case 0o52:a=ea(m,r,2);d=getw(a);v=(d+1)&0xffff;putw(a,v);nzw(v);V=d===0o77777?1:0;return; /* inc */
      case 0o53:a=ea(m,r,2);d=getw(a);v=(d-1)&0xffff;putw(a,v);nzw(v);V=d===0o100000?1:0;return; /* dec */
      case 0o54:a=ea(m,r,2);d=getw(a);v=(-d)&0xffff;putw(a,v);nzw(v);V=v===0o100000?1:0;C=v?1:0;return; /* neg */
      case 0o55:a=ea(m,r,2);d=getw(a);v=(d+C)&0xffff;putw(a,v);c=C;nzw(v);V=(d===0o77777&&c)?1:0;C=(d===0o177777&&c)?1:0;return; /* adc */
      case 0o56:a=ea(m,r,2);d=getw(a);v=(d-C)&0xffff;putw(a,v);c=C;nzw(v);V=(d===0o100000&&c)?1:0;C=(d===0&&c)?1:0;return; /* sbc */
      case 0o57:a=ea(m,r,2);d=getw(a);nzw(d);V=0;C=0;return; /* tst */
      case 0o60:a=ea(m,r,2);d=getw(a);v=(d>>1)|(C<<15);putw(a,v);C=d&1;nzw(v);V=N^C;return; /* ror */
      case 0o61:a=ea(m,r,2);d=getw(a);v=((d<<1)|C)&0xffff;putw(a,v);C=d>>15;nzw(v);V=N^C;return; /* rol */
      case 0o62:a=ea(m,r,2);d=getw(a);v=(d>>1)|(d&0x8000);putw(a,v);C=d&1;nzw(v);V=N^C;return; /* asr */
      case 0o63:a=ea(m,r,2);d=getw(a);v=(d<<1)&0xffff;putw(a,v);C=d>>15;nzw(v);V=N^C;return; /* asl */
      case 0o64: /* mark */
        R[6]=(R[7]+2*(op&0o77))&0xffff;R[7]=R[5];R[5]=pop();return;
      case 0o65:a=ea(m,r,2);v=a<0?R[-1-a]:a>0xffff?iw(a&0xffff):iw(a);push(v);nzw(v);V=0;return; /* mfpi */
      case 0o66:a=ea(m,r,2);v=pop();if(a<0)R[-1-a]=v;else throw new Fault(SIGSEG);nzw(v);V=0;return; /* mtpi */
      case 0o67:a=ea(m,r,2);v=N?0xffff:0;putw(a,v);Z=N?0:1;V=0;return; /* sxt */
      }
      throw new Fault(SIGINS);
    }
    switch(f){
    case 0o50:a=ea(m,r,1);putb(a,0);N=0;Z=1;V=0;C=0;return;
    case 0o51:a=ea(m,r,1);v=~getb(a)&255;putb(a,v);nzb(v);V=0;C=1;return;
    case 0o52:a=ea(m,r,1);d=getb(a);v=(d+1)&255;putb(a,v);nzb(v);V=d===0o177?1:0;return;
    case 0o53:a=ea(m,r,1);d=getb(a);v=(d-1)&255;putb(a,v);nzb(v);V=d===0o200?1:0;return;
    case 0o54:a=ea(m,r,1);d=getb(a);v=(-d)&255;putb(a,v);nzb(v);V=v===0o200?1:0;C=v?1:0;return;
    case 0o55:a=ea(m,r,1);d=getb(a);v=(d+C)&255;putb(a,v);c=C;nzb(v);V=(d===0o177&&c)?1:0;C=(d===0o377&&c)?1:0;return;
    case 0o56:a=ea(m,r,1);d=getb(a);v=(d-C)&255;putb(a,v);c=C;nzb(v);V=(d===0o200&&c)?1:0;C=(d===0&&c)?1:0;return;
    case 0o57:a=ea(m,r,1);d=getb(a);nzb(d);V=0;C=0;return;
    case 0o60:a=ea(m,r,1);d=getb(a);v=(d>>1)|(C<<7);putb(a,v);C=d&1;nzb(v);V=N^C;return;
    case 0o61:a=ea(m,r,1);d=getb(a);v=((d<<1)|C)&255;putb(a,v);C=d>>7;nzb(v);V=N^C;return;
    case 0o62:a=ea(m,r,1);d=getb(a);v=(d>>1)|(d&128);putb(a,v);C=d&1;nzb(v);V=N^C;return;
    case 0o63:a=ea(m,r,1);d=getb(a);v=(d<<1)&255;putb(a,v);C=d>>7;nzb(v);V=N^C;return;
    }
    throw new Fault(SIGINS);
  }
  function eis(op){
    var r=(op>>6)&7,m=(op>>3)&7,a,s,v,x,q,n,k;
    switch((op>>9)&7){
    case 0: /* mul */
      s=sx(getw(ea(m,op&7,2)));v=sx(R[r])*s;
      if(r&1)R[r]=v&0xffff;else{R[r]=(v>>16)&0xffff;R[r|1]=v&0xffff}
      N=v<0?1:0;Z=v===0?1:0;V=0;C=(v< -32768||v>32767)?1:0;return;
    case 1: /* div */
      s=sx(getw(ea(m,op&7,2)));x=(R[r]<<16|R[r|1])|0;
      if(s===0){V=1;C=1;return}
      q=x/s;q=q<0?Math.ceil(q):Math.floor(q);
      if(q>32767||q< -32768){V=1;C=0;return}
      R[r]=q&0xffff;R[r|1]=(x-q*s)&0xffff;N=q<0?1:0;Z=q===0?1:0;V=0;C=0;return;
    case 2: /* ash */
      n=getw(ea(m,op&7,2))&0o77;if(n&0o40)n-=64;v=sx(R[r]);
      if(n>0){x=v&0xffff;V=0;for(k=0;k<n;k++){C=(x>>15)&1;var y=(x<<1)&0xffff;if((x^y)&0x8000)V=1;x=y}v=x} /* V: the sign changed at any step */
      else if(n<0){x=v;for(k=0;k< -n;k++){C=x&1;x>>=1}v=x&0xffff;V=0}
      else{v&=0xffff;V=0;C=0}
      R[r]=v&0xffff;nzw(R[r]);return;
    case 3: /* ashc */
      n=getw(ea(m,op&7,2))&0o77;if(n&0o40)n-=64;
      x=(R[r]<<16|R[r|1])|0;var x0=x;
      if(n>0){V=0;for(k=0;k<n;k++){C=(x>>>31)&1;var y2=(x<<1)|0;if((x^y2)<0)V=1;x=y2}}
      else if(n<0){for(k=0;k< -n;k++){C=x&1;x>>=1}V=0}
      else{V=0;C=0}
      if(r&1)R[r]=x&0xffff;else{R[r]=(x>>>16)&0xffff;R[r|1]=x&0xffff}
      N=x<0?1:0;Z=x===0?1:0;return;
    case 4: /* xor */
      a=ea(m,op&7,2);v=(getw(a)^R[r])&0xffff;putw(a,v);nzw(v);V=0;return;
    case 7: /* sob */
      R[r]=(R[r]-1)&0xffff;if(R[r])R[7]=(R[7]-2*(op&0o77))&0xffff;return;
    }
    throw new Fault(SIGINS);
  }

  /* run the current process for up to n instructions, or until it stops: returns why ('n': its time is up) */
  K.exec=function(q,n){
    load(q);
    var r0,r1,r2,r3,r4,r5,r6,r7,ps,cnt=0;
    try{
      while(cnt<n&&q.state==='run'){
        if(q.pend){save();K.issig(q);load(q);if(q.state!=='run')break}
        r0=R[0];r1=R[1];r2=R[2];r3=R[3];r4=R[4];r5=R[5];r6=R[6];r7=R[7];ps=N<<3|Z<<2|V<<1|C;
        try{step();cnt++}
        catch(e){
          if(!(e instanceof Fault))throw e;
          R[0]=r0;R[1]=r1;R[2]=r2;R[3]=r3;R[4]=r4;R[5]=r5;R[6]=r6;R[7]=r7;N=(ps>>3)&1;Z=(ps>>2)&1;V=(ps>>1)&1;C=ps&1;
          if(e.sig===SIGSEG&&grow(q,R[6])){load(q);cnt++;continue} /* the stack grows, and the instruction runs again */
          if(e.sig===SIGTRC||e.sig===SIGIOT||e.sig===SIGEMT||e.sig===SIGINS){R[7]=(r7+2)&0xffff} /* these trap after the instruction */
          if(e.sig===SIGFPT){q.fea=r7}
          save();K.psignal(q,e.sig);load(q);
        }
      }
    }finally{save()}
    q.utime+=cnt;
    return cnt;
  };


  /* ---------- processes ---------- */
  K.newProc=function(parent){
    var q=new Proc();q.pid=++nextPid;
    if(parent){
      q.ppid=parent.pid;q.d=new Uint8Array(parent.d);q.i=parent.sep?new Uint8Array(parent.i):q.d;
      q.dmap=new Uint8Array(parent.dmap);q.imap=parent.sep?new Uint8Array(parent.imap):q.dmap;
      q.ts=parent.ts;q.ds=parent.ds;q.ss=parent.ss;q.sep=parent.sep;
      q.r=parent.r.slice();q.N=parent.N;q.Z=parent.Z;q.V=parent.V;q.C=parent.C;
      q.ac=parent.ac.slice();q.fps=parent.fps;
      q.fd=parent.fd.slice();q.fd.forEach(function(f){if(f)f.count++});
      q.sig=parent.sig.slice();q.uid=parent.uid;q.gid=parent.gid;q.umask=parent.umask;q.cwd=parent.cwd;q.name=parent.name;
      parent.kids++;
    }
    procs.push(q);return q;
  };

  /* signals (sig.c): psignal posts one, issig finds one to act on, psig acts on it */
  K.psignal=function(q,s){
    if(q.state==='zombie'||s<=0||s>=NSIG)return;
    if(q.sig[s]&1&&s!==SIGKIL)return; /* ignored */
    q.pend|=1<<s;
    if(q.state==='sleep'&&q.intr!==false){q.state='run';q.eintr=true;if(q.wake)q.wake(true)}
  };
  K.issig=function(q){
    while(q.pend){
      for(var s=1;s<NSIG;s++)if(q.pend&(1<<s))break;
      q.pend&=~(1<<s);
      if(q.sig[s]&1&&s!==SIGKIL)continue;
      psig(q,s);
      if(q.state!=='run')return;
    }
  };
  function psig(q,s){
    var h=q.sig[s];
    if(h&&s!==SIGKIL){
      if(s!==SIGINS&&s!==SIGTRC)q.sig[s]=0;
      /* sendsig: the PS and the PC on the stack, and on to the handler */
      load(q);
      var n=(R[6]-4)&0xffff;
      if(!DM[n>>6])grow(q,n);load(q);
      try{ww((n+2)&0xffff,N<<3|Z<<2|V<<1|C);ww(n,R[7]);R[6]=n;R[7]=h&0xfffe}
      catch(e){if(!(e instanceof Fault))throw e;save();K.exit(q,SIGSEG|(core(q)?0o200:0),true);return}
      save();return;
    }
    var w=s;
    if(s===SIGQUIT||s===SIGINS||s===SIGTRC||s===SIGIOT||s===SIGEMT||s===SIGFPT||s===SIGBUS||s===SIGSEG||s===SIGSYS){if(core(q))w|=0o200}
    K.exit(q,w,true);
  }
  function core(q){ /* core(): the user block, the data and the stack, in ./core if it may be written there */
    var abs=K.abs(q,'core'),r=host.namei(abs),node;
    if(typeof r==='number'){
      if(r!==ENOENT)return false;
      node=host.creat(abs,0o666&~q.umask);if(typeof node==='number')return false;
    }else{node=r;if(host.access(node,2)||host.stat(node).mode&0o040000)return false}
    var ds=q.ds*64,ss=q.ss*64,b=new Uint8Array(USIZE*64+ds+ss),base=dbase(q)*64;
    b.set(q.d.subarray(base,base+ds),USIZE*64);b.set(q.d.subarray(65536-ss),USIZE*64+ds);
    host.store(node,b);
    return true;
  }
  K.exit=function(q,w,sig){ /* the process ends: w is the status its parent's wait gets (the exit code << 8, or the signal) */
    q.fd.forEach(function(f,i){if(f)closef(f);q.fd[i]=null});
    q.state='zombie';q.xstat=sig?w:((w&255)<<8);
    procs.forEach(function(c){if(c.ppid===q.pid&&c!==q){c.ppid=1;if(c.state==='zombie')reap(c)}});
    var par=procs.filter(function(x){return x.pid===q.ppid})[0];
    if(!par){reap(q);if(K.onExit)K.onExit(q);return}
    if(par.state==='sleep'&&par.waiting==='child'){par.state='run';if(par.wake)par.wake()}
    if(K.onExit)K.onExit(q);
  };
  function reap(q){var i=procs.indexOf(q);if(i>=0)procs.splice(i,1)}
  K.reap=reap;

  /* ---------- files: the open file table, shared by the descriptors a fork or dup makes ---------- */
  function closef(f){
    if(--f.count>0)return;
    if(f.pipe){if(f.w){f.pipe.writers--;wakePipe(f.pipe)}else{f.pipe.readers--;wakePipe(f.pipe)}return}
    if(f.ino&&f.ino.dirty&&--f.ino.writers<=0)flush(f.ino);
    else if(f.ino&&f.w)f.ino.writers--;
  }
  function wakePipe(pp){procs.forEach(function(x){if(x.state==='sleep'&&x.waiting===pp){x.state='run';if(x.wake)x.wake()}})}
  function flush(ino){ /* a file written to goes back to the host when the last that writes it closes it */
    ino.dirty=false;host.store(ino.node,ino.data.slice(0,ino.len));
    if(!ino.writers)files.delete(ino.node);
  }
  K.sync=function(){files.forEach(function(ino){if(ino.dirty){ino.dirty=false;host.store(ino.node,ino.data.slice(0,ino.len))}})};
  function inode(node){ /* what is in a file now: what a process has written to it, or what the host has */
    var ino=files.get(node);
    if(ino)return ino;
    var c=host.content(node);
    ino={node:node,data:c,len:c.length,dirty:false,writers:0,own:false};
    return ino;
  }
  K.abs=function(q,path){
    if(path.charAt(0)!=='/')path=(q.cwd==='/'?'':q.cwd)+'/'+path;
    var s=[];path.split('/').forEach(function(x){if(x===''||x==='.')return;if(x==='..')s.pop();else s.push(x.slice(0,14))});
    return '/'+s.join('/');
  };
  function str(q,a){ /* a string in the process's memory */
    var s='';
    for(var i=0;i<1024;i++){var c=q.d[(a+i)&0xffff];if(!q.dmap[((a+i)&0xffff)>>6])return null;if(!c)return s;s+=String.fromCharCode(c)}
    return s;
  }
  function ufd(q,n){return n>=0&&n<NOFILE?q.fd[n]:null}
  function falloc(q,f){for(var i=0;i<NOFILE;i++)if(!q.fd[i]){q.fd[i]=f;f.count=1;return i}return -EMFILE}
  K.open=function(q,path,mode){ /* open(2): mode 0 read, 1 write, 2 both */
    if(path==null)return -EFAULT;
    var abs=K.abs(q,path),n=host.namei(abs);
    if(typeof n==='number')return -n;
    return openNode(q,n,mode,false);
  };
  function openNode(q,n,mode,trunc,fresh){ /* fresh: made by this creat, whatever its mode says */
    var st=host.stat(n),t=st.mode&0o170000;
    if(mode!==1){var e=host.access(n,4);if(e)return -e}
    if(mode!==0){if(t===0o040000)return -EISDIR;var e2=fresh?0:host.access(n,2);if(e2)return -e2}
    var f={r:mode!==1,w:mode!==0,off:0,count:1};
    var tt=host.tty(n);
    if(tt==='null')f.nul=true;
    else if(tt)f.tty=true;
    else if(t===0o040000)f.dir=n;
    else if(t===0o020000||t===0o060000)f.nul=true; /* another device: nothing in it */
    else{
      f.ino=inode(n);
      if(f.w){files.set(n,f.ino);f.ino.writers++}
      if(trunc){f.ino.data=new Uint8Array(0);f.ino.len=0;f.ino.dirty=true}
    }
    return falloc(q,f);
  }
  K.creat=function(q,path,mode){
    if(path==null)return -EFAULT;
    var abs=K.abs(q,path),n=host.namei(abs);
    if(typeof n==='number'){
      if(n!==ENOENT)return -n;
      n=host.creat(abs,mode&0o7777&~q.umask);
      if(typeof n==='number')return -n;
      return openNode(q,n,1,true,true);
    }
    if(host.stat(n).mode&0o040000)return -EISDIR;
    return openNode(q,n,1,true);
  };
  function dirBytes(n){ /* a folder as read(2) gives it: 16-byte entries, the i-number and the name */
    var k=host.kids(n),b=new Uint8Array(16*k.length);
    k.forEach(function(e,i){var ino=host.stat(e[1]).ino;b[i*16]=ino&255;b[i*16+1]=(ino>>8)&255;for(var j=0;j<14&&j<e[0].length;j++)b[i*16+2+j]=e[0].charCodeAt(j)&255});
    return b;
  }
  K.read=function(q,fd,buf,cnt,done){ /* done(n) now or later: n bytes read, or -errno */
    var f=ufd(q,fd);if(!f||!f.r)return done(-EBADF);
    if(f.nul)return done(0);
    if(f.tty)return K.ttyRead(q,buf,cnt,done);
    if(f.pipe)return pipeRead(q,f,buf,cnt,done);
    var data,len;
    if(f.dir){data=dirBytes(f.dir);len=data.length}else{data=f.ino.data;len=f.ino.len}
    var n=Math.max(0,Math.min(cnt,len-f.off));
    for(var i=0;i<n;i++){var a=(buf+i)&0xffff;if(q.dmap[a>>6]!==2)return done(-EFAULT);q.d[a]=data[f.off+i]}
    f.off+=n;done(n);
  };
  K.write=function(q,fd,buf,cnt,done){ /* the count written, or -errno; a pipe gives it to done(n) instead, now or later */
    var f=ufd(q,fd);if(!f||!f.w)return -EBADF;
    var b=new Uint8Array(cnt);
    for(var i=0;i<cnt;i++){var a=(buf+i)&0xffff;if(!q.dmap[a>>6])return -EFAULT;b[i]=q.d[a]}
    if(f.nul)return cnt;
    if(f.tty){var oe=K.out(q,b,f);return oe<0?oe:cnt} /* oe: the host's pipe has no reader now (-EPIPE) */
    if(f.pipe)return pipeWrite(q,f.pipe,b,0,done);
    var ino=f.ino,end=f.off+cnt;
    if(end>1048576)return -EFBIG;
    if(end>ino.data.length){var d2=new Uint8Array(Math.max(end,ino.data.length*2,512));d2.set(ino.data.subarray(0,ino.len));ino.data=d2}
    else if(!ino.own){ino.data=new Uint8Array(ino.data)}
    ino.own=true;
    ino.data.set(b,f.off);f.off=end;if(end>ino.len)ino.len=end;ino.dirty=true;files.set(ino.node,ino);
    return cnt;
  };
  function pipeRead(q,f,buf,cnt,done){
    var pb=f.pipe;
    if(!pb.len){
      if(!pb.writers)return done(0);
      q.state='sleep';q.waiting=pb;q.wake=function(intr){q.wake=null;q.waiting=null;if(intr)return done(-EINTR);pipeRead(q,f,buf,cnt,done)};return;
    }
    var n=Math.min(cnt,pb.len);
    for(var i=0;i<n;i++)q.d[(buf+i)&0xffff]=pb.buf[pb.pos+i];
    pb.pos+=n;pb.len-=n;
    if(!pb.len){pb.pos=0;wakePipe(pb)} /* the reader has caught up: the pipe is empty again, and a writer waiting goes on */
    done(n);
  }
  function pipeWrite(q,pb,b,off,done){ /* pipe.c writep: a pipe holding PIPSIZ bytes or more puts the writer to sleep until it is read empty */
    for(;;){
      if(off===b.length)return done(b.length);
      if(!pb.readers){K.psignal(q,SIGPIPE);return done(-EPIPE)}
      var size=pb.pos+pb.len;
      if(size>=PIPSIZ){q.state='sleep';q.waiting=pb;q.wake=function(intr){q.wake=null;q.waiting=null;if(intr)return done(-EINTR);pipeWrite(q,pb,b,off,done)};return}
      var n=Math.min(b.length-off,PIPSIZ);
      if(size+n>pb.buf.length){var nb=new Uint8Array(2*PIPSIZ);nb.set(pb.buf.subarray(pb.pos,size));pb.buf=nb;pb.pos=0;size=pb.len}
      pb.buf.set(b.subarray(off,off+n),size);pb.len+=n;off+=n;wakePipe(pb);
    }
  }
  K.pipe=function(q){
    var pb={buf:new Uint8Array(2*PIPSIZ),pos:0,len:0,readers:1,writers:1};
    var a=falloc(q,{pipe:pb,r:true,count:1});if(a<0)return [a];
    var b=falloc(q,{pipe:pb,w:true,count:1});if(b<0){q.fd[a]=null;return [b]}
    return [a,b];
  };
  K.lseek=function(q,fd,off,whence){
    var f=ufd(q,fd);if(!f)return -EBADF;
    if(f.pipe)return -ESPIPE;
    if(f.tty||f.nul)return 0;
    var len=f.dir?dirBytes(f.dir).length:f.ino.len;
    var n=whence===0?off:whence===1?f.off+off:whence===2?len+off:-1;
    if(n<0)return -EINVAL;
    f.off=n;return n;
  };
  K.close=function(q,fd){var f=ufd(q,fd);if(!f)return -EBADF;q.fd[fd]=null;closef(f);return 0};
  K.dup=function(q,fd,fd2){
    var f=ufd(q,fd);if(!f)return -EBADF;
    if(fd2!==undefined){if(fd2<0||fd2>=NOFILE)return -EBADF;if(q.fd[fd2])closef(q.fd[fd2]);q.fd[fd2]=f;f.count++;return fd2}
    for(var i=0;i<NOFILE;i++)if(!q.fd[i]){q.fd[i]=f;f.count++;return i}
    return -EMFILE;
  };
  K.stat=function(q,n,buf){ /* struct stat: dev, ino, mode, nlink, uid, gid, rdev, size, atime, mtime, ctime: 30 bytes */
    var s=host.stat(n),ino=files.get(n),size=ino?ino.len:s.size;
    var W=[s.dev||0,s.ino,s.mode,s.nlink,s.uid,s.gid,s.rdev||0,Math.floor(size/65536)&0xffff,size&0xffff];
    [s.mtime,s.mtime,s.mtime].forEach(function(t){W.push(Math.floor(t/65536)&0xffff,t&0xffff)});
    for(var i=0;i<W.length;i++){var a=(buf+2*i)&0xffff;if(q.dmap[a>>6]!==2)return -EFAULT;q.d[a]=W[i]&255;q.d[a+1]=(W[i]>>8)&255}
    if(s.uid>255||s.gid>255){q.d[(buf+8)&0xffff]=s.uid&255;q.d[(buf+9)&0xffff]=0}
    return 0;
  };
  K.fdNode=function(q,fd){var f=ufd(q,fd);return f?f.ino?f.ino.node:f.dir||null:null};
  K.fdOf=function(q,fd){return ufd(q,fd)};

  /* ---------- exec: a program's image from its a.out (getxfile), its arguments on the stack (exece) ---------- */
  K.execve=function(q,path,argv,envp){
    var abs=K.abs(q,path),n=host.namei(abs);
    if(typeof n==='number')return -n;
    var st=host.stat(n);
    if(host.access(n,1))return -EACCES;
    if((st.mode&0o170000)!==0o100000||!(st.mode&0o111))return -EACCES;
    var nc=0;argv.concat(envp).forEach(function(s){nc+=s.length+1});
    if(nc>=NCARGS)return -E2BIG;
    var b=host.content(n);
    if(b.length<16)return -ENOEXEC;
    var h=[];for(var i=0;i<8;i++)h[i]=b[2*i]|b[2*i+1]<<8;
    var mag=h[0],tsz=h[1],dsz=h[2],bsz=h[3],ent=h[5],sep=0;
    if(mag===0o407){dsz+=tsz;tsz=0;if(dsz>0xffff)return -ENOMEM}
    else if(mag===0o411)sep=1;
    else if(mag!==0o410)return -ENOEXEC;
    nc=(nc+1)&~1;
    var ts=btoc(tsz),ds=btoc(dsz+bsz),ss=SSIZE+btoc(nc);
    if(dsz+bsz>0xffff)return -ENOMEM;
    var save={d:q.d,i:q.i,dmap:q.dmap,imap:q.imap,ts:q.ts,ds:q.ds,ss:q.ss,sep:q.sep};
    if(!estab(q,ts,ds,ss,sep)){Object.assign(q,save);return -ENOMEM}
    q.d=new Uint8Array(65536);q.i=sep?new Uint8Array(65536):q.d;
    var off=16;
    var db=sep?0:ctos(ts)*128*64;
    if(mag===0o407)q.d.set(b.subarray(off,off+dsz),0); /* text and data together, as data */
    else{q.i.set(b.subarray(off,off+h[1]),0);q.d.set(b.subarray(off+h[1],off+h[1]+dsz),db)}
    /* the arguments: argc, argv[], 0, envp[], 0, then the strings, at the top of the stack */
    var ucp=(-nc-2)&0xffff,na=argv.length+envp.length,ap=(ucp-na*2-3*2)&0xffff,sp=ap;
    function sw(a,v){q.d[a&0xffff]=v&255;q.d[(a+1)&0xffff]=(v>>8)&255}
    sw(ap,argv.length);
    var list=argv.concat(envp),k=0;
    for(;;){
      ap+=2;
      if(k===argv.length){sw(ap,0);ap+=2}
      if(k>=list.length)break;
      sw(ap,ucp);
      var s=list[k++];for(var j=0;j<s.length;j++)q.d[(ucp++)&0xffff]=s.charCodeAt(j)&255;q.d[(ucp++)&0xffff]=0;
    }
    sw(ap,0);sw(ucp,0);
    q.r=[0,0,0,0,0,0,sp,ent&0xfffe];q.N=q.Z=q.V=q.C=0;q.T=0;
    for(var g=0;g<NSIG;g++)if(!(q.sig[g]&1))q.sig[g]=0;
    q.ac=[FZ,FZ,FZ,FZ,FZ,FZ];q.fps=0;
    q.name=abs.split('/').pop();
    return 0;
  };

  /* ---------- the system calls ---------- */
  var NARG=[[0,0],[1,1],[0,0],[3,1],[3,1],[2,0],[1,1],[0,0],[2,0],[2,0],[1,0],[2,0],[1,0],[0,0],[3,0],[2,0],[3,0],[1,0],[2,0],[4,1],
    [0,0],[3,0],[1,0],[1,1],[0,0],[2,2],[4,1],[1,1],[2,1],[0,0],[2,0],[2,1],[2,1],[2,0],[1,1],[1,0],[0,0],[2,1],[0,0],[0,0],[1,1],[2,2],
    [0,0],[1,0],[4,0],[0,0],[1,1],[0,0],[2,0],[0,0],[0,0],[1,0],[3,0],[1,0],[3,0],[0,0],[4,0],[0,0],[0,0],[3,0],[1,0],[1,0],[0,0],[0,0]];
  var REGS=[0,1];
  K.trap=function(q,op){
    save();
    var pc=q.r[7],n=op&0o77,args=[],fetchI=true,a=pc,code=n;
    function fw(x,isI){var aa=x&0xffff;var m=isI?q.imap:q.dmap,mem=isI?q.i:q.d;if(!m[aa>>6])throw new Fault(SIGSEG);return mem[aa]|mem[aa+1]<<8}
    try{
      if(n===0){ /* indir */
        var ia=fw(pc,true);q.r[7]=(pc+2)&0xffff;
        var ins=fw(ia,false);
        if((ins&~0o77)!==0o104400)code=0o77;else code=ins&0o77;
        a=(ia+2)&0xffff;fetchI=false;
      }else q.r[7]=(pc+2*(NARG[n][0]-NARG[n][1]))&0xffff;
      var sp=NARG[code]||[0,0];
      for(var i=0;i<sp[1];i++)args.push(q.r[REGS[i]]);
      for(;i<sp[0];i++){args.push(fw(a,fetchI));a=(a+2)&0xffff}
    }catch(e){if(!(e instanceof Fault))throw e;load(q);throw e}
    q.eintr=false;
    var r=K.sys(q,code,args);
    if(r===undefined){load(q);return} /* the process sleeps: K.sys finishes it when it wakes */
    K.ret(q,r);load(q);
  };
  K.ret=function(q,r){ /* a system call's result: [r0, r1] or -errno */
    if(typeof r==='number'&&r<0){q.C=1;q.r[0]=-r}
    else{q.C=0;if(Array.isArray(r)){q.r[0]=r[0]&0xffff;if(r.length>1)q.r[1]=r[1]&0xffff}else if(typeof r==='number')q.r[0]=r&0xffff}
  };
  function later(q,f){ /* a call that may sleep: f(done); done(result) finishes it when it is done */
    var sync=true,res;
    f(function(r){if(sync){res=r;return}if(q.eintr)r=-EINTR;q.state=q.state==='sleep'?'run':q.state;K.ret(q,r)});
    sync=false;
    return res;
  }
  K.sys=function(q,code,a){
    var n,f,s,abs;
    switch(code){
    case 1:K.exit(q,a[0]&255);return [0]; /* exit */
    case 2: /* fork */
      /* sys1.c fork's limits: not root, no more than MAXUPRC processes of the user's (the login shell that runs the program
         is one of them), and never the last slot of NPROC; it fails with EAGAIN, "No more processes" */
      var mine=1;procs.forEach(function(x){if(x.uid===q.uid)mine++});
      q.r[7]=(q.r[7]+2)&0xffff; /* the parent skips the instruction after the sys, whether it fails or not */
      if(procs.length>=NPROC-1&&(q.uid||procs.length>=NPROC)||q.uid&&mine>MAXUPRC)return -EAGAIN;
      var c=K.newProc(q);c.r[0]=q.pid;c.C=0;c.r[7]=(q.r[7]-2)&0xffff; /* the child goes on at that instruction */
      return [c.pid];
    case 3: /* read */
      var res=later(q,function(done){K.read(q,a[0],a[1],a[2],done)});
      return res;
    case 4:return later(q,function(done){n=K.write(q,a[0],a[1],a[2],done);if(n!==undefined)done(n)}); /* write */
    case 5:s=str(q,a[0]);return s===null?-EFAULT:K.open(q,s,a[1]); /* open */
    case 6:return K.close(q,a[0]);
    case 7: /* wait */
      return later(q,function(done){K.wait(q,done)});
    case 8:s=str(q,a[0]);return s===null?-EFAULT:K.creat(q,s,a[1]);
    case 9: /* link */
      var s1=str(q,a[0]),s2=str(q,a[1]);if(s1===null||s2===null)return -EFAULT;
      return linkR(q,s1,s2);
    case 10:s=str(q,a[0]);if(s===null)return -EFAULT;n=host.unlink(K.abs(q,s));return n?-n:0;
    case 11:case 59: /* exec, exece */
      var path=str(q,a[0]),av=vec(q,a[1]),ev=code===59?vec(q,a[2]):[];
      if(path===null||av===null||ev===null)return -EFAULT;
      n=K.execve(q,path,av,ev);
      if(n<0)return n;
      return null; /* the new image starts: nothing to return */
    case 12: /* chdir */
      s=str(q,a[0]);if(s===null)return -EFAULT;abs=K.abs(q,s);f=host.namei(abs);
      if(typeof f==='number')return -f;
      if(!(host.stat(f).mode&0o040000))return -ENOTDIR;
      if(host.access(f,1))return -EACCES;
      q.cwd=abs;return 0;
    case 13:n=host.now();return [Math.floor(n/65536),n&0xffff]; /* time */
    case 14:return -EPERM; /* mknod: the super-user's, and only for devices */
    case 15: /* chmod */
      s=str(q,a[0]);if(s===null)return -EFAULT;f=host.namei(K.abs(q,s));if(typeof f==='number')return -f;
      n=host.chmod(f,a[1]&0o7777);return n?-n:0;
    case 16: /* chown */
      s=str(q,a[0]);if(s===null)return -EFAULT;f=host.namei(K.abs(q,s));if(typeof f==='number')return -f;
      n=host.chown(f,a[1],a[2]);return n?-n:0;
    case 17: /* break */
      n=btoc(a[0]);
      if(!q.sep)n-=ctos(q.ts)*128;
      if(n<0)n=0;
      var old=q.ds;
      if(!estab(q,q.ts,n,q.ss,q.sep)){estab(q,q.ts,old,q.ss,q.sep);return -ENOMEM}
      if(n>old){var b0=(dbase(q)+old)*64;q.d.fill(0,b0,(dbase(q)+n)*64)}
      return null;
    case 18: /* stat */
      s=str(q,a[0]);if(s===null)return -EFAULT;f=host.namei(K.abs(q,s));if(typeof f==='number')return -f;
      return K.stat(q,f,a[1]);
    case 19: /* lseek: the offset a long, high word first; the new offset back in r0 and r1 */
      n=K.lseek(q,a[0],((a[1]<<16)|a[2])|0,a[3]);
      return n<0&&n>-64?n:[(n>>>16)&0xffff,n&0xffff];
    case 20:return [q.pid]; /* getpid */
    case 21:case 22:return -EPERM; /* mount, umount */
    case 23:if(q.uid&&a[0]!==q.uid)return -EPERM;q.uid=a[0];return 0; /* setuid */
    case 24:return [q.uid,q.uid]; /* getuid */
    case 25:return -EPERM; /* stime */
    case 26:return -EPERM; /* ptrace */
    case 27:n=q.alarm?Math.max(0,Math.ceil((q.alarm-host.clock())/1000)):0;q.alarm=a[0]?host.clock()+a[0]*1000:0;return [n]; /* alarm */
    case 28:f=ufd(q,a[0]);if(!f)return -EBADF; /* fstat */
      if(f.tty||f.nul){var tn=host.namei('/dev/tty');if(typeof tn==='number')tn=host.namei('/dev/null');return K.stat(q,tn,a[1])}
      if(f.pipe){var W=[0,0,0,0,0,0,0,0,f.pipe.len];for(var i=0;i<15;i++){var aa=(a[1]+2*i)&0xffff;q.d[aa]=(W[i]||0)&255;q.d[aa+1]=((W[i]||0)>>8)&255}return 0}
      return K.stat(q,f.ino?f.ino.node:f.dir,a[1]);
    case 29: /* pause */
      return later(q,function(done){q.state='sleep';q.waiting='pause';q.wake=function(){q.wake=null;done(-EINTR)}});
    case 30:return 0; /* utime */
    case 31:case 32: /* stty, gtty */
      f=ufd(q,a[0]);if(!f)return -EBADF;if(!f.tty)return -ENOTTY;
      return code===32?K.gtty(q,a[1]):K.stty(q,a[1]);
    case 33: /* access */
      s=str(q,a[0]);if(s===null)return -EFAULT;f=host.namei(K.abs(q,s));if(typeof f==='number')return -f;
      n=a[1]&7;if(n&4&&host.access(f,4))return -EACCES;if(n&2&&host.access(f,2))return -EACCES;if(n&1&&host.access(f,1))return -EACCES;return 0;
    case 34:return 0; /* nice */
    case 35: /* ftime: struct timeb, time (long), millitm, timezone, dstflag */
      var ms=host.clock?Date.now():0,t=host.now();
      [Math.floor(t/65536)&0xffff,t&0xffff,ms%1000,5*60,1].forEach(function(v,i){var aa=(a[0]+2*i)&0xffff;q.d[aa]=v&255;q.d[aa+1]=(v>>8)&255});return 0;
    case 36:K.sync();return 0;
    case 37: /* kill */
      var tgt=a[0]&0x8000?a[0]-0x10000:a[0],sg=a[1];
      if(sg<0||sg>=NSIG)return -EINVAL;
      var hit=procs.filter(function(x){return x.state!=='zombie'&&(tgt===0?true:x.pid===tgt)});
      if(!hit.length)return -ESRCH;
      hit.forEach(function(x){if(sg)K.psignal(x,sg)});return 0;
    case 41: /* dup, dup2 (fd|0o100) */
      if(a[0]&0o100)return K.dup(q,a[0]&0o77,a[1]);
      return K.dup(q,a[0]);
    case 42:var pp=K.pipe(q);return pp.length<2?pp[0]:pp; /* pipe */
    case 43: /* times */
      [q.utime/30000|0,q.stime,q.cutime/30000|0,q.cstime].forEach(function(v,i){var aa=(a[0]+2*i)&0xffff;q.d[aa]=v&255;q.d[aa+1]=(v>>8)&255});return 0;
    case 44:return 0; /* profil */
    case 46:if(q.uid&&a[0]!==q.gid)return -EPERM;q.gid=a[0];return 0;
    case 47:return [q.gid,q.gid];
    case 48: /* signal */
      n=a[0];if(n<=0||n>=NSIG||n===SIGKIL)return -EINVAL;
      var was=q.sig[n];q.sig[n]=a[1];q.pend&=~(1<<n);return [was];
    case 54: /* ioctl: TIOCGETP, TIOCSETP, TIOCSETN and the like */
      f=ufd(q,a[0]);if(!f)return -EBADF;
      var cmd=a[1];
      if(!f.tty)return -ENOTTY;
      if(cmd===((116<<8)|8))return K.gtty(q,a[2]);
      if(cmd===((116<<8)|9)||cmd===((116<<8)|10))return K.stty(q,a[2]);
      if(cmd===((102<<8)|1)||cmd===((102<<8)|2))return 0; /* FIOCLEX, FIONCLEX */
      if(cmd===((116<<8)|13)||cmd===((116<<8)|14)||cmd===((116<<8)|17)||cmd===((116<<8)|18))return 0;
      return -ENOTTY;
    case 60:n=q.umask;q.umask=a[0]&0o777;return [n];
    case 61:return -EPERM;
    default:return -EINVAL;
    }
  };
  function linkR(q,s1,s2){var e=host.link(K.abs(q,s1),K.abs(q,s2));return e?-e:0}
  function vec(q,a){ /* a null-ended vector of strings */
    var v=[];
    if(!a)return v;
    for(var i=0;i<512;i++){
      var aa=(a+2*i)&0xffff;if(!q.dmap[aa>>6])return null;
      var x=q.d[aa]|q.d[aa+1]<<8;if(!x)return v;
      var s=str(q,x);if(s===null)return null;v.push(s);
    }
    return v;
  }
  K.wait=function(q,done){
    var kids=procs.filter(function(x){return x.ppid===q.pid&&x!==q});
    if(!kids.length)return done(-ECHILD);
    var z=kids.filter(function(x){return x.state==='zombie'})[0];
    if(z){reap(z);q.kids--;q.cutime+=z.utime+z.cutime;return done([z.pid,z.xstat])}
    q.state='sleep';q.waiting='child';
    q.wake=function(intr){q.wake=null;q.waiting=null;if(intr){done(-EINTR);return}K.wait(q,done)};
  };
  K.reset=function(){procs.length=0;files.clear()};
  /* the terminal's modes (sgtty.h's sgttyb): its speeds, erase and kill characters, and flags; the host may watch them (K.onStty) */
  K.tty={ispeed:13,ospeed:13,erase:35,kill:64,flags:0o6030}; /* 9600 baud, # and @, XTABS CRMOD ECHO */
  K.gtty=function(q,a){
    var t=K.tty,b=[t.ispeed,t.ospeed,t.erase,t.kill,t.flags&255,(t.flags>>8)&255];
    for(var i=0;i<6;i++){var aa=(a+i)&0xffff;if(q.dmap[aa>>6]!==2)return -EFAULT;q.d[aa]=b[i]}
    return 0;
  };
  K.stty=function(q,a){
    var b=[];for(var i=0;i<6;i++){var aa=(a+i)&0xffff;if(!q.dmap[aa>>6])return -EFAULT;b.push(q.d[aa])}
    K.tty={ispeed:b[0],ospeed:b[1],erase:b[2],kill:b[3],flags:b[4]|b[5]<<8};
    if(K.onStty)K.onStty(K.tty);
    return 0;
  };
}
P.V7Kernel=Kernel;
P.V7Fault=Fault;
});
