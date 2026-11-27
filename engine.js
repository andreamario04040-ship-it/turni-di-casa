/* Motore dei turni di casa.
   Lo stesso file gira nel browser e in Node (GitHub Action delle notifiche):
   non tocca il DOM e non ha dipendenze. */
/* ---------- costanti ---------- */
var DAYS=['Lun','Mar','Mer','Gio','Ven','Sab','Dom'];
var DAYS_LONG=['Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato','Domenica'];
var MONTHS=['gen','feb','mar','apr','mag','giu','lug','ago','set','ott','nov','dic'];
var PALETTE=['--m0','--m1','--m2','--m3','--m4','--m5'];
/* Punti tarati su ~10 minuti di lavoro ciascuno: piatti a mano per quattro, un bagno, pranzo e cena in casa. */
/* makeup:true = se uno non c'è, quella quota resta in debito e la recupera dopo.
   I piatti no: sono lavoro di consumo, esiste solo per chi mangia in casa. */
var DEFAULT_TASKS=[
  {id:'piatti-pranzo', name:'Piatti del pranzo',      pts:1.5, freq:'daily', on:true,  makeup:false},
  {id:'piatti-cena',   name:'Piatti della cena',      pts:2,   freq:'daily', on:true,  makeup:false},
  {id:'bagno',         name:'Pulizia del bagno',      pts:5,   freq:'week', times:1, on:true, makeup:true},
  {id:'cucina',        name:'Cucina a fondo',         pts:3,   freq:'week', times:1, on:true, makeup:true},
  {id:'pavimenti',     name:'Pavimenti e zone comuni',pts:2.5, freq:'week', times:1, on:true, makeup:true},
  {id:'stendere',      name:'Stendere e ritirare',    pts:1.5, freq:'free', times:3, on:true, makeup:true},
  {id:'lavatrice',     name:'Avviare la lavatrice',   pts:0.5, freq:'free', times:3, on:true, makeup:true},
  {id:'spazzatura',    name:'Portare giù i rifiuti',  pts:0.5, freq:'free', times:4, on:true, makeup:false},
  {id:'frigo',         name:'Frigo e dispensa',       pts:1.5, freq:'cycle', every:2, on:false, makeup:true},
  {id:'vetri',         name:'Vetri e finestre',       pts:3,   freq:'cycle', every:4, on:false, makeup:true}
];
var FREQ_OPTS=[['daily','ogni giorno'],['w1','1×/sett. · con giorno'],['w2','2×/sett. · con giorno'],['w3','3×/sett. · con giorno'],['w4','4×/sett. · con giorno'],['w5','5×/sett. · con giorno'],
  ['f1','quando serve ×1'],['f2','quando serve ×2'],['f3','quando serve ×3'],['f4','quando serve ×4'],['f5','quando serve ×5'],
  ['c2','ogni 2 sett.'],['c3','ogni 3 sett.'],['c4','1× al mese']];

/* ---------- settimane ISO ---------- */
function isoKey(d){
  var t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));
  var dow=(t.getUTCDay()+6)%7; t.setUTCDate(t.getUTCDate()-dow+3);
  var ft=new Date(Date.UTC(t.getUTCFullYear(),0,4));
  var fd=(ft.getUTCDay()+6)%7; ft.setUTCDate(ft.getUTCDate()-fd+3);
  var w=1+Math.round((t-ft)/604800000);
  return t.getUTCFullYear()+'-W'+String(w).padStart(2,'0');
}
function monday(key){
  var p=key.split('-W'), y=+p[0], w=+p[1];
  var j4=new Date(Date.UTC(y,0,4)); var dow=(j4.getUTCDay()+6)%7;
  var m=new Date(j4); m.setUTCDate(j4.getUTCDate()-dow+(w-1)*7); return m;
}
function shift(key,n){ var m=monday(key); m.setUTCDate(m.getUTCDate()+n*7); return isoKey(new Date(m.getUTCFullYear(),m.getUTCMonth(),m.getUTCDate())); }
function weekDiff(a,b){ return Math.round((monday(b)-monday(a))/604800000); }
function fmtRange(key){
  var m=monday(key); var s=new Date(m); var e=new Date(m); e.setUTCDate(e.getUTCDate()+6);
  return s.getUTCDate()+' '+MONTHS[s.getUTCMonth()]+' – '+e.getUTCDate()+' '+MONTHS[e.getUTCMonth()];
}
function dayMonth(key){ var m=monday(key); return m.getUTCDate()+' '+MONTHS[m.getUTCMonth()]; }
function todayKey(){ return isoKey(new Date()); }
function todayDow(){ return (new Date().getDay()+6)%7; }
function hash(s){ var h=2166136261; for(var i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619);} return (h>>>0)/4294967295; }
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
function p1(n){ var r=Math.round(n*10)/10; return (Math.abs(r%1)<0.05? r.toFixed(0): r.toFixed(1)); }
function sgn(n){ return (n>0?'+':'')+p1(n); }

/* ---------- motore turni ---------- */
function weekAbs(key){ return weekDiff('2020-W01',key); }
function cycleEvery(t){ return Math.max(2,Math.min(8,+t.every||2)); }
function taskDue(t,key){
  if(t.freq!=='cycle') return true;
  var ev=cycleEvery(t), a=weekAbs(key);
  return ((a%ev)+ev)%ev===0;
}
function nextDue(t,key){
  var ev=cycleEvery(t), r=((weekAbs(key)%ev)+ev)%ev;
  return shift(key, r===0?ev:(ev-r));
}
function isExempt(m,tid){ return Array.isArray(m.exempt)&&m.exempt.indexOf(tid)>=0; }

function planWeek(cfg,key,wd,carry){
  var members=cfg.members;
  var live=(cfg.tasks||[]).filter(function(t){return t.on!==false;});
  var tasks=live.filter(function(t){return taskDue(t,key);});
  var skipped=live.filter(function(t){return !taskDue(t,key);}).map(function(t){return {task:t,next:nextDue(t,key)};});
  var byId={}; members.forEach(function(m){ byId[m.id]=m; });
  var pres={}, pd={}, totP=0;
  members.forEach(function(m){
    var ov=wd&&wd.presence&&wd.presence[m.id];
    var arr=Array.isArray(ov)?ov.slice():(m.days||[0,1,2,3,4]).slice();
    arr=arr.filter(function(d){return d>=0&&d<=6;}).sort(function(a,b){return a-b;});
    pres[m.id]=arr; pd[m.id]=arr.length; totP+=arr.length;
  });
  var activeDays=[]; for(var d=0;d<7;d++){ if(members.some(function(m){return pres[m.id].indexOf(d)>=0;})) activeDays.push(d); }
  var inst=[], target={}, got={};
  members.forEach(function(m){ got[m.id]=0; target[m.id]=0; });
  tasks.forEach(function(t){
    /* chi può essere chiamato a farlo: presente in settimana e non esente */
    var ids=members.filter(function(m){ return pd[m.id]>0 && !isExempt(m,t.id); }).map(function(m){return m.id;});
    if(!ids.length) return;
    var ti=[];
    if(t.freq==='daily'){
      activeDays.forEach(function(dd){
        var e=ids.filter(function(id){return pres[id].indexOf(dd)>=0;});
        if(e.length) ti.push({id:t.id+'.d'+dd,task:t,day:dd,pts:+t.pts||0,scope:'day',elig:e});
      });
    } else {
      var n=Math.max(1,Math.min(7,+t.times||1));
      var sc = t.freq==='free' ? 'free' : 'week';
      for(var k=0;k<n;k++) ti.push({id:t.id+'.w'+k,task:t,day:null,pts:+t.pts||0,scope:sc,k:k,elig:ids.slice()});
    }
    if(!ti.length) return;
    var W=0; ti.forEach(function(i){W+=i.pts;});
    /* Chi deve una quota di questo compito.
       Compiti di consumo (i piatti): solo chi è in casa, in proporzione ai giorni
       di questa settimana. Chi manca non li deve e non li recupera.
       Compiti da recuperare (pulizie, lavatrice, stendere): tutti, in proporzione
       ai giorni abituali — anche chi questa settimana non c'è. Quella quota non
       gli viene assegnata ora, quindi resta in debito e la recupera dopo. */
    var qids = t.makeup
      ? members.filter(function(m){ return !isExempt(m,t.id); }).map(function(m){return m.id;})
      : ids;
    var pw={}, sum=0;
    qids.forEach(function(id){
      var mm=byId[id];
      var c = t.makeup
        ? ((((mm&&mm.days)||[]).length)||1)
        : (t.freq==='daily'
            ? pres[id].filter(function(dd){ return ti.some(function(i){return i.day===dd;}); }).length
            : pd[id]);
      pw[id]=c; sum+=c;
    });
    if(sum) qids.forEach(function(id){ target[id]+= W*pw[id]/sum; });
    inst=inst.concat(ti);
  });
  var totalPts=0; inst.forEach(function(i){ totalPts+=i.pts; });
  /* Attività «quando serve» svolte in più rispetto al piano della settimana.
     I punti vanno a chi le ha fatte: va in credito subito (riceve meno nel
     resto della settimana) e gli altri recuperano nelle settimane dopo. */
  var byTask={}; live.forEach(function(t){ byTask[t.id]=t; });
  var extras=[], raw=(wd&&Array.isArray(wd.extras))?wd.extras:[];
  raw.forEach(function(e,ei){
    var t=e&&byTask[e.task], mm=e&&byId[e.by];
    if(!t||!mm) return;
    var p=+t.pts||0;
    got[mm.id]=(got[mm.id]||0)+p; totalPts+=p;
    extras.push({i:ei,task:t,by:mm.id,at:e.at,pts:p});
  });
  inst.sort(function(a,b){ return (a.elig.length-b.elig.length) || (b.pts-a.pts) || (hash(a.id)-hash(b.id)); });
  /* I turni fissati a mano — uno scambio, o un lavoro già segnato come fatto —
     sono vincoli: si assegnano per primi, e tutto il resto della settimana
     si ridistribuisce intorno a loro. */
  var pins=(wd&&(wd.pins||wd.overrides))||{}, done=(wd&&wd.done)||{};
  function fits(i,id){ return !!id && i.elig.indexOf(id)>=0; }
  function pinOf(i){
    if(fits(i,pins[i.id])) return pins[i.id];
    var d=done[i.id];
    if(d&&typeof d==='object'){
      if(fits(i,d['for'])) return d['for'];
      if(fits(i,d.by)) return d.by;
    }
    return null;
  }
  inst.forEach(function(i){
    i.who=null; i.pinned=false;
    if(!i.elig.length) return;
    var p=pinOf(i);
    if(p){ i.who=p; i.pinned=true; got[p]+=i.pts; }
  });
  inst.forEach(function(i){
    if(!i.elig.length||i.who) return;
    var best=null,bv=-1e9;
    i.elig.forEach(function(id){
      var v=(target[id]-got[id]-(carry[id]||0))+hash(key+'|'+i.id+'|'+id)*0.002;
      if(v>bv){bv=v;best=id;}
    });
    i.who=best; got[best]+=i.pts;
  });
  inst.forEach(function(i){
    if(i.scope!=='week'||!i.who) return;
    var ds=pres[i.who];
    i.day= ds.length? ds[Math.floor(hash(key+'|'+i.id+'|day')*ds.length)%ds.length] : null;
  });
  var actual={}; members.forEach(function(m){ actual[m.id]=got[m.id]||0; });
  var rows=[];
  inst.forEach(function(i){
    if(!i.who) return;
    rows.push({id:i.id,task:i.task,day:i.day,pts:i.pts,who:i.who,pinned:i.pinned,done:!!done[i.id],scope:i.scope});
  });
  rows.sort(function(a,b){ return (a.day===null?9:a.day)-(b.day===null?9:b.day) || b.pts-a.pts || a.task.name.localeCompare(b.task.name); });
  return {rows:rows,target:target,actual:actual,pres:pres,pd:pd,totP:totP,totalPts:totalPts,activeDays:activeDays,skipped:skipped,extras:extras};
}
function ledgerUpTo(cfg,weeks,key){
  var carry={}; cfg.members.forEach(function(m){carry[m.id]=0;});
  var start=cfg.startWeek||key;
  var n=weekDiff(start,key); if(n<0) n=0; if(n>160){ start=shift(key,-160); n=160; }
  var k=start;
  for(var i=0;i<n;i++){
    var pl=planWeek(cfg,k,weeks[k],carry);
    cfg.members.forEach(function(m){ carry[m.id]=(carry[m.id]||0)+((pl.actual[m.id]||0)-(pl.target[m.id]||0)); });
    k=shift(k,1);
  }
  return carry;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { DAYS, DAYS_LONG, MONTHS, PALETTE, DEFAULT_TASKS, FREQ_OPTS,
    isoKey, monday, shift, weekDiff, fmtRange, dayMonth, todayKey, todayDow,
    hash, esc, p1, sgn, weekAbs, cycleEvery, taskDue, nextDue, isExempt,
    planWeek, ledgerUpTo };
}
