/* gaijin.systems: connect. Version 7 Unix runs here; every machine, this one too, runs on the demo of PHOSPHOR-9, the template behind this
   site, at phosphor.gaijin.systems. connect lists them all (* marks this one), and a name opens the demo on that machine, in this tab. */
(function(P){
var DEMO='phosphor.gaijin.systems';
function byYear(){return Object.keys(P.catalog).sort(function(x,y){return (P.catalog[x].year||0)-(P.catalog[y].year||0)})} /* the machines, oldest first */
function demoUrl(id){return 'https://'+DEMO+'/?machine='+encodeURIComponent(id)} /* the demo site, on that machine */
P.command({names:['connect'],terminal:true,help:'plug into another machine',
  man:{what:'connect this terminal to another machine',syn:'connect [ name ]',desc:[
    'with no name, lists the machines on the line and marks the one you are on. with a name, plugs the terminal into that machine on the demo site, where it boots from cold.',
    'version 7 unix runs here. every machine, this one too, runs on the demo of phosphor-9, at '+DEMO+': connecting to one opens the demo on it, in this tab.']},
  run:function(a){
    var ids=byYear();
    a=a.map(function(x){return x.toLowerCase()});
    if(!a[0]){
      P.say(['machines on the line:'].concat(ids.map(function(id){
        var m=P.catalog[id];
        return [(id===P.machine?'* ':'  ')+id.padEnd(8)+' '+(m.name||'')+(m.year?' ('+m.year+'; demo site)':''),'',{hang:11}];
      }),[['','',{}],['demo site: '+DEMO,'dim',{href:'https://'+DEMO+'/'}]]));
      return;
    }
    if(ids.indexOf(a[0])<0){P.typeLine('connect: '+a[0]+': no such machine','err');return}
    P.typeLine('connecting to '+a[0]+' on '+DEMO+'...');
    P.pause(600);
    P.queue(function(){location.href=demoUrl(a[0])});
  }});
/* SET-UP's CONNECT offers the same: every machine, marked as on the demo site and opened there (this one too) */
P.connectOffer=function(){
  return byYear().map(function(id){
    var m=P.catalog[id];
    return {id:id,name:m.name||id,year:m.year,current:id===P.machine,note:'demo site',go:function(){location.href=demoUrl(id)}};
  }).concat([{text:'demo site: '+DEMO,href:'https://'+DEMO+'/'}]);
};
})(window.Phosphor);
