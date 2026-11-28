/* PHOSPHOR-9 terminal: the machines that can be plugged in. This site's own, Version 7 Unix, is in live/ (live/live.js);
   the ones here are not on this site: they run on the demo of PHOSPHOR-9, and connect opens it on them (live/connect.js).
   Their entries are the demo's (examples/machines.js in PHOSPHOR-9), for their names and years.
   Copyright (C) 2026 Gaijin Systems. GNU AGPL v3 or later; see LICENSE.
   name and year: what connect (the command, and SET-UP's CONNECT) calls it, and the year on its clock, here and
   nowhere else ({year} in any text). Its "installed:" date must fall before that year starts,
   or on January 1, so the clock is never earlier than the machine; a machine of today takes the visitor's own
   year with new Date().getFullYear(). dir and files: what to
   load, in order (.js and .css); on this site none of them is loaded. The machine that runs is the site's own (live/live.js);
   connect and SET-UP's CONNECT list every machine here (live/connect.js); "machines:" in site/config.js only limits ?machine=.
   saves:'own': a machine that keeps the visitor's files its own way (its disk, or its own home directory); the engine's
   file saves ("persist:" in site/config.js) leave it alone.
   teletype:true: a machine that can drive a Teletype Model 33 ("teletype: yes" in site/config.js); the others ignore that setting.
   Listed oldest first; connect lists them by year whatever order a site gives. */
Phosphor.machines({
  vm370:{name:'ibm system/370, vm/370 release 6',year:1980,saves:'own',dir:'examples/vm370-1980',files:['shell.js','machine.js','disk.js','cp.js','edit.js','exec.js','sys.js','cms.js','wreck.js']},
  trs80:{name:'trs-80 model iii, trsdos 1.3',year:1981,saves:'own',dir:'examples/trs80-1981',files:['shell.js','trs80.css','machine.js','basic.js','disk.js','trs80.js']},
  multics:{name:'honeywell level 68, multics mr8.0',year:1981,saves:'own',dir:'examples/multics-1981',files:['shell.js','machine.js','commands.js','qedx.js','fs.js','info.js','wreck.js']},
  cpm:{name:'s-100 z80, cp/m 2.2',year:1982,dir:'examples/cpm-1982',files:['shell.js','machine.js','games/zork.js','fcb.js','fs.js','commands.js','wreck.js']},
  apple2:{name:'apple iie, dos 3.3',year:1984,saves:'own',dir:'examples/apple2-1984',files:['shell.js','machine.js','cpu.js','basic.js','disk.js','apple.js']},
  tops20:{name:'decsystem-2060, tops-20 v6.1',year:1986,dir:'examples/tops20-1986',files:['shell.js','later.js','machine.js','fs.js','commands.js','wreck.js']},
  c128:{name:'commodore 128, basic 7.0',year:1986,saves:'own',dir:'examples/c128-1986',files:['shell.js','c128.css','machine.js','font.js','editor.js','basic.js','disk.js','games.js','files.js','screen.js']},
  bsd:{name:'vax-11/780, 4.3bsd',year:1987,dir:'examples/bsd-1987',files:['shell.js','unix/files.js','unix/shell.js','unix/people.js','unix/system.js','unix/text.js','unix/ed.js','unix/vi.js','unix/csh.js','bsd.css','later.js','commands.js','machine.js','fs.js','wreck.js']},
  dos:{name:'ibm pc/at, ms-dos 3.30',year:1988,dir:'examples/dos-1988',files:['shell.js','machine.js','games/zork.js','fcb.js','fs.js','commands.js']},
  vms:{name:'vax-11/785, vax/vms v4.6',year:1988,dir:'examples/vms-1988',files:['shell.js','later.js','machine.js','fs.js','commands.js','banner.js','wreck.js']},
  bbs:{name:'dial-up bulletin board, 2400 bps',year:1990,saves:'own',dir:'examples/bbs-1990',files:['shell.js','machine.js','modem.js','bbs.js','dialer.js']},
  irix:{name:'silicon graphics crimson, irix 4.0.5',year:1993,dir:'examples/irix-1993',files:['shell.js','unix/files.js','unix/shell.js','unix/people.js','unix/system.js','unix/text.js','unix/ed.js','unix/vi.js','unix/csh.js','irix.css','machine.js','commands.js','fs.js','wreck.js']},
  linux:{name:'kvm virtual server, debian 13',year:new Date().getFullYear(),dir:'examples/linux',files:['shell.js','unix/files.js','unix/shell.js','unix/people.js','unix/system.js','unix/text.js','unix/ed.js','unix/vi.js','later.js','machine.js','commands.js','fs.js','wreck.js']}
});
