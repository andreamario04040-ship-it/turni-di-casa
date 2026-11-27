/* Interfaccia e stato. Il motore sta in engine.js, i dati in db-firebase.js. */
/* ---------- stato ---------- */
var S={cfg:null,weeks:{},log:[],view:todayKey(),tab:'turni',me:null,db:null,canWrite:null,loaded:false,stale:false,draft:null};
try{ S.me=localStorage.getItem('turni.me')||null; }catch(e){}
var queue=Promise.resolve();
function save(path,data){
  if(!S.db) return;
  queue=queue.then(function(){ return S.db.doc(path).set(data); }).catch(function(err){
    if(err&&err.code==='invalid_argument'){ S.canWrite=false; render(); toast('Non hai i permessi per modificare'); }
    else toast('Salvataggio non riuscito, riprova');
  });
  return queue;
}
function weekDoc(key){
  var w=S.weeks[key]?JSON.parse(JSON.stringify(S.weeks[key])):{};
  w.presence=w.presence||{}; w.done=w.done||{};
  w.pins=w.pins||w.overrides||{}; delete w.overrides;
  return w;
}
/* le presenze della settimana, già risolte: quelle salvate, o i giorni abituali */
function presenceOf(key){
  var w=S.weeks[key]||{}, out={};
  (S.cfg.members||[]).forEach(function(m){
    var ov=w.presence&&w.presence[m.id];
    out[m.id]=Array.isArray(ov)?ov.slice():(m.days||[0,1,2,3,4]).slice();
  });
  return out;
}
function saveWeek(key,obj){ S.weeks[key]=obj; render(); save('weeks/'+key,obj); }
/* registro condiviso: tutti vedono gli stessi ultimi cambiamenti */
function logAdd(what){
  var items=(S.log||[]).slice();
  items.unshift({at:new Date().toISOString(),by:S.me||null,what:String(what).slice(0,140)});
  items=items.slice(0,20);
  S.log=items; save('log/recent',{items:items});
}
function ago(iso){
  var t=Date.parse(iso); if(isNaN(t)) return '';
  var s=Math.max(0,Math.round((Date.now()-t)/1000));
  if(s<60) return 'ora';
  if(s<3600) return Math.round(s/60)+' min';
  if(s<86400) return Math.round(s/3600)+' h';
  var d=new Date(t);
  return d.getDate()+' '+MONTHS[d.getMonth()]+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
}

function fallbackCopy(txt){
  try{
    var ta=document.createElement('textarea'); ta.value=txt;
    ta.style.position='fixed'; ta.style.left='-9999px';
    document.body.appendChild(ta); ta.select();
    var ok=document.execCommand('copy'); ta.remove();
    if(ok){ toast('Promemoria copiato'); return; }
  }catch(e){}
  sheet('Promemoria','<p class="small muted" style="margin:0 0 .4rem">Tieni premuto per selezionare e copiare.</p>'+
    '<textarea readonly style="width:100%;min-height:9rem;font:inherit;font-size:.85rem;padding:.5rem;border:1px solid var(--line);border-radius:9px;background:var(--surface-2);color:var(--fg)">'+esc(txt)+'</textarea>',function(){});
}
var toastT=null;
function toast(msg){
  var old=document.querySelector('.toast'); if(old) old.remove();
  var el=document.createElement('div'); el.className='toast'; el.textContent=msg; document.body.appendChild(el);
  clearTimeout(toastT); toastT=setTimeout(function(){ el.remove(); },2600);
}
/* ---------- avvisi ---------- */
function notifySupported(){ try{ return typeof window.Notification!=='undefined'; }catch(e){ return false; } }
function notifyOn(){ try{ return localStorage.getItem('turni.notify')==='1'&&notifySupported()&&Notification.permission==='granted'; }catch(e){ return false; } }
function notify(title,body){
  if(!notifyOn()) return;
  try{ new Notification(title,{body:body,tag:'turni-casa',renotify:false}); }catch(e){}
}
function askNotify(cb){
  if(!notifySupported()){ cb(false,'non-supportato'); return; }
  var done=false;
  function once(ok,res){ if(done) return; done=true; cb(ok,res); }
  try{
    var p=Notification.requestPermission(function(res){ once(res==='granted',res); });
    if(p&&p.then) p.then(function(res){ once(res==='granted',res); },function(){ once(false,'errore'); });
  }catch(e){ once(false,'errore'); }
}
function pulse(){
  var d=document.querySelector('.dot'); if(!d) return;
  d.classList.add('sync'); d.title='Dati condivisi · aggiornato '+new Date().toLocaleTimeString().slice(0,5);
  setTimeout(function(){ d.classList.remove('sync'); },700);
}
var nudged=false;
function dailyNudge(pl){
  if(nudged||!notifyOn()||S.view!==todayKey()||!S.me) return;
  nudged=true;
  var d=todayDow();
  var mine=pl.rows.filter(function(r){ return r.who===S.me&&!r.done&&(r.day===d||r.scope==='free'); });
  if(!mine.length) return;
  var k='turni.nudge.'+new Date().toDateString();
  try{ if(localStorage.getItem(k)) return; localStorage.setItem(k,'1'); }catch(e){}
  notify('Oggi tocca a te', mine.map(function(r){return r.task.name;}).join(' · '));
}
function mcolor(m){ return 'var('+(PALETTE[(m&&m.ci)||0]||'--m0')+')'; }
function initials(n){ n=(n||'').trim(); if(!n) return '?'; var p=n.split(/\s+/); return (p[0][0]+(p[1]?p[1][0]:'')).toUpperCase(); }
function member(id){ return (S.cfg&&S.cfg.members||[]).filter(function(m){return m.id===id;})[0]||null; }

/* ---------- render ---------- */
function render(){
  var app=document.getElementById('app');
  document.getElementById('wknav').hidden=!S.cfg;
  document.getElementById('tabs').hidden=!S.cfg;
  document.getElementById('meBtn').hidden=!S.cfg;
  if(S.cfg) document.getElementById('houseName').textContent=S.cfg.name||'Turni di Casa';
  if(!S.loaded){ return; }
  if(!S.cfg){ app.innerHTML=renderSetup(); wireSetup(); return; }
  document.getElementById('wkLabel').textContent = S.view===todayKey()?'Questa settimana':(S.view===shift(todayKey(),1)?'Prossima settimana':(S.view===shift(todayKey(),-1)?'Settimana scorsa':'Settimana '+S.view.split('-W')[1]));
  document.getElementById('wkRange').textContent = fmtRange(S.view);
  [].forEach.call(document.querySelectorAll('.tab'),function(t){ t.setAttribute('aria-selected', t.dataset.tab===S.tab?'true':'false'); });
  var carry=ledgerUpTo(S.cfg,S.weeks,S.view);
  var pl=planWeek(S.cfg,S.view,S.weeks[S.view],carry);
  var html='';
  if(S.stale) html+='<div class="card"><div class="body" style="padding-top:.8rem"><p class="small muted">Connessione lenta: i dati mostrati potrebbero non essere aggiornati.</p></div></div>';
  if(S.canWrite===false) html+='<div class="card"><div class="body" style="padding-top:.8rem"><p class="small muted">Hai accesso in sola lettura: puoi vedere i turni ma non modificarli. Chiedi a chi ha creato la pagina di invitarti via email come «Editor» dal menu Share.</p></div></div>';
  if(S.tab==='turni') html+=viewTurni(pl,carry);
  if(S.tab==='presenze') html+=viewPresenze(pl);
  if(S.tab==='equita') html+=viewEquita(pl,carry);
  if(S.tab==='storico') html+=viewStorico();
  if(S.tab==='setup') html+=viewSetup();
  html+='<footer>I turni si ricalcolano da soli: cambi le presenze e la settimana si riassegna. <b>Il saldo si porta avanti</b>, così chi fa di più una settimana fa di meno in quelle dopo.</footer>';
  app.innerHTML=html;
  wire(pl);
  dailyNudge(pl);
}

function presenceGrid(pl){
  var h='<div class="dhdr">'+DAYS.map(function(d){return '<span>'+d[0]+'</span>';}).join('')+'</div><div class="pgrid">';
  S.cfg.members.forEach(function(m){
    h+='<div class="prow" style="--mc:'+mcolor(m)+'"><div class="who"><span class="av" style="--mc:'+mcolor(m)+'">'+esc(initials(m.name))+'</span><span>'+esc(m.name)+'</span></div><div class="days">';
    for(var d=0;d<7;d++){ var on=pl.pres[m.id].indexOf(d)>=0; h+='<button class="day" data-pres="'+esc(m.id)+'" data-d="'+d+'" aria-pressed="'+(on?'true':'false')+'" aria-label="'+DAYS_LONG[d]+' '+esc(m.name)+'">'+DAYS[d][0]+'</button>'; }
    h+='</div></div>';
  });
  return h+'</div>';
}
function viewTurni(pl,carry){
  var h='';
  var me=member(S.me);
  var wd=S.weeks[S.view]||{};
  var past=weekDiff(S.view,todayKey())>0;
  if(!wd.confirmed&&!past){
    h+='<div class="card"><div class="head"><div><div class="eyebrow">Da confermare</div><h2>Chi c\'è questa settimana?</h2></div></div><div class="body">'+
      '<p class="small muted" style="margin:0 0 .6rem">Partiamo dai giorni abituali di ognuno. Correggete quello che cambia — chi parte prima, chi resta il weekend — poi confermate: i turni si calcolano su questi giorni.</p>'+
      presenceGrid(pl)+
      '<div class="row" style="margin-top:.8rem"><button class="btn primary" id="confirmP">Confermа le presenze</button>'+
      '<span class="tiny muted">'+pl.totP+' giorni-persona · '+p1(pl.totalPts)+' pt da dividere</span></div>'+
      '</div></div>';
  } else if(wd.confirmed){
    var cm=member(wd.confirmed.by);
    h+='<div class="card"><div class="body" style="padding-top:.7rem;padding-bottom:.7rem"><div class="row" style="justify-content:space-between">'+
      '<span class="small muted">Presenze confermate'+(cm?' da '+esc(cm.name):'')+' · '+pl.totP+' giorni-persona</span>'+
      '<button class="btn" id="toPres">Modifica</button></div></div></div>';
  }
  h+=viewOggi(pl);
  var mine=pl.rows.filter(function(r){return r.who===S.me;});
  if(me){
    var pdone=mine.filter(function(r){return r.done;}).length;
    h+='<div class="card"><div class="head"><div><div class="eyebrow">I tuoi turni</div><h2>'+esc(me.name)+'</h2></div>'+
      '<span class="pill">'+pdone+'/'+mine.length+' fatti · '+p1(pl.actual[S.me]||0)+' pt</span></div>';
    if(!mine.length) h+='<div class="empty">Questa settimana non ti è stato assegnato nulla: controlla le tue presenze.</div>';
    else h+='<div>'+mine.map(function(r){return turnRow(r,true);}).join('')+'</div>';
    var bal=(carry[S.me]||0)+(pl.actual[S.me]||0)-(pl.target[S.me]||0);
    h+='<div class="body"><p class="tiny muted" style="margin:.4rem 0 0">Saldo a fine settimana: <b class="saldo '+(bal>=0?'p':'n')+'">'+sgn(bal)+' pt</b> '+(bal>=0?'— sei in credito, nelle prossime settimane ti toccherà meno.':'— sei in debito, nelle prossime settimane ti toccherà qualcosa in più.')+'</p></div>';
    h+='</div>';
  } else {
    h+='<div class="card"><div class="head"><div><div class="eyebrow">Benvenuto</div><h2>Chi sei?</h2></div></div><div class="body"><p class="small muted">Scegli il tuo nome: l\'app evidenzierà i tuoi turni ogni volta che apri la pagina.</p><div class="row" id="pickMe">'+
      S.cfg.members.map(function(m){return '<button class="btn" data-me="'+esc(m.id)+'" style="--mc:'+mcolor(m)+'"><span class="av" style="width:18px;height:18px;font-size:.62rem;display:inline-grid;vertical-align:-3px;margin-right:.3rem">'+esc(initials(m.name))+'</span>'+esc(m.name)+'</button>';}).join('')+
      '</div></div></div>';
  }
  h+='<div class="card"><div class="head"><div><div class="eyebrow">Tutta la casa</div><h2>Settimana per giorno</h2></div><span class="pill">'+p1(pl.totalPts)+' pt totali</span></div>';
  var byDay={}; pl.rows.forEach(function(r){ if(r.scope==='free') return; var k=r.day==null?'x':r.day; (byDay[k]=byDay[k]||[]).push(r); });
  var any=false;
  for(var d=0;d<7;d++){
    if(!byDay[d]) continue; any=true;
    var isToday=(S.view===todayKey()&&d===todayDow());
    h+='<div class="daygroup"><div class="dayhead"><h3>'+DAYS_LONG[d]+'</h3>'+(isToday?'<span class="today">OGGI</span>':'')+'</div>'+
       byDay[d].map(function(r){return turnRow(r,false);}).join('')+'</div>';
  }
  if(byDay.x) h+='<div class="daygroup"><div class="dayhead"><h3>Durante la settimana</h3></div>'+byDay.x.map(function(r){return turnRow(r,false);}).join('')+'</div>';
  if(!any&&!byDay.x) h+='<div class="empty">Nessuno è in casa questa settimana: niente turni.</div>';
  if(pl.skipped&&pl.skipped.length) h+='<div class="body" style="padding-top:.5rem"><p class="tiny muted" style="margin:0">Non tocca questa settimana: '+
    pl.skipped.map(function(s){return esc(s.task.name)+' (dal '+dayMonth(s.next)+')';}).join(' · ')+'.</p></div>';
  h+='</div>';
  h+=viewFree(pl);
  h+=viewLog();
  return h;
}
function turnRow(r,mineView){
  var m=member(r.who);
  return '<div class="turn'+(r.who===S.me?' mine':'')+(r.done?' done':'')+'" style="--mc:'+mcolor(m)+'">'+
    '<button class="chk" data-done="'+esc(r.id)+'" aria-pressed="'+(r.done?'true':'false')+'" title="Segna come fatto">✓</button>'+
    '<div class="nm"><b>'+esc(r.task.name)+'</b><span>'+p1(r.pts)+' pt'+(mineView&&r.day!=null?' · '+DAYS[r.day]:'')+(r.scope==='free'?' · quando serve':'')+(r.pinned&&!r.done?' · fissato':'')+'</span></div>'+
    (mineView?'':'<span class="av" style="--mc:'+mcolor(m)+'" title="'+esc(m?m.name:'')+'">'+esc(initials(m?m.name:''))+'</span>')+
    '<button class="swap" data-swap="'+esc(r.id)+'" title="Passa a qualcun altro">⇄</button>'+
  '</div>';
}

function viewPresenze(pl){
  var h='<div class="card"><div class="head"><div><div class="eyebrow">Presenze</div><h2>Chi c\'è questa settimana</h2></div><span class="pill">'+pl.totP+' giorni-persona</span></div><div class="body">'+
    '<p class="small muted" style="margin:0 0 .6rem">Tocca i giorni in cui dormi in casa. I turni si ricalcolano subito e la quota di ognuno è proporzionale ai giorni di presenza.</p>'+
    presenceGrid(pl);
  var wdp=S.weeks[S.view]||{};
  h+='<hr><div class="row">'+(wdp.confirmed?'':'<button class="btn primary" id="confirmP">Confermа le presenze</button>')+
     '<button class="btn" id="copyPrev">Copia dalla settimana scorsa</button><button class="btn" id="resetPres">Torna ai giorni abituali</button></div>'+
     '<p class="tiny muted" style="margin:.6rem 0 0">Quota settimanale per ciascuno: '+S.cfg.members.map(function(m){return esc(m.name)+' '+p1(pl.target[m.id]||0)+' pt';}).join(' · ')+'.</p>'+
     '</div></div>';
  return h;
}

function viewEquita(pl,carry){
  var ms=S.cfg.members;
  var maxv=1; ms.forEach(function(m){ maxv=Math.max(maxv,pl.actual[m.id]||0,pl.target[m.id]||0); });
  var h='<div class="card"><div class="head"><div><div class="eyebrow">Questa settimana</div><h2>Assegnato e quota dovuta</h2></div></div><div class="body"><div class="bal">';
  ms.forEach(function(m){
    var a=pl.actual[m.id]||0, t=pl.target[m.id]||0, bal=(carry[m.id]||0)+a-t;
    h+='<div class="balrow" style="--mc:'+mcolor(m)+'"><div class="top"><span class="av" style="--mc:'+mcolor(m)+'">'+esc(initials(m.name))+'</span><b>'+esc(m.name)+'</b>'+
      '<span class="num small muted">'+p1(a)+' / '+p1(t)+' pt</span><span class="saldo num '+(bal>=0?'p':'n')+'">'+sgn(bal)+'</span></div>'+
      '<div class="bar"><i style="width:'+Math.min(100,a/maxv*100)+'%"></i><u style="left:'+Math.min(100,t/maxv*100)+'%"></u></div>'+
      '<div class="tiny muted">'+pl.pd[m.id]+' giorni in casa'+(Math.abs(a-t)>0.6?' · '+(a>t?'questa settimana fa un po\' di più':'questa settimana fa un po\' di meno'):'')+'</div></div>';
  });
  h+='</div><p class="tiny muted" style="margin:.7rem 0 0">La barra è quanto gli è stato assegnato; la tacca verticale è la sua quota. Il numero a destra è il saldo cumulato: positivo = ha fatto più del dovuto finora.</p></div></div>';
  var done=pl.rows.filter(function(r){return r.done;}).length;
  h+='<div class="card"><div class="head"><div><div class="eyebrow">Numeri</div><h2>Come sta andando</h2></div></div><div class="body"><div class="kpis">'+
    '<div class="kpi"><b class="num">'+done+'/'+pl.rows.length+'</b><span>turni segnati come fatti</span></div>'+
    '<div class="kpi"><b class="num">'+p1(pl.totalPts)+'</b><span>punti di lavoro in settimana</span></div>'+
    '<div class="kpi"><b class="num">'+p1(pl.totP?pl.totalPts/pl.totP:0)+'</b><span>punti per giorno-persona</span></div>'+
    '<div class="kpi"><b class="num">'+p1(Math.max.apply(null,ms.map(function(m){return Math.abs(carry[m.id]||0);})))+'</b><span>scarto massimo accumulato</span></div>'+
    '</div></div></div>';
  h+='<div class="card"><div class="head"><div><div class="eyebrow">Il metodo</div><h2>Come si calcola l\'equità</h2></div></div><div class="body small muted">'+
    '<p style="margin:.2rem 0 .5rem"><b style="color:var(--fg)">1. Ogni compito vale dei punti.</b> Il bagno pesa più dei piatti, perché richiede più tempo. I punti sono modificabili nella scheda Casa: se per voi stendere è peggio del bagno, alzate il valore.</p>'+
    '<p style="margin:0 0 .5rem"><b style="color:var(--fg)">2. La quota è proporzionale ai giorni di presenza.</b> Chi dorme in casa 3 giorni su un totale di 18 giorni-persona deve il 3/18 del lavoro della settimana, non un quarto. Chi non c\'è non sporca e non usa, quindi non paga.</p>'+
    '<p style="margin:0 0 .5rem"><b style="color:var(--fg)">3. I turni del giorno vanno a chi è in casa quel giorno.</b> I piatti di martedì li lava solo chi c\'è martedì. I lavori settimanali vanno a chi è presente in settimana, in un giorno in cui c\'è.</p>'+
    '<p style="margin:0 0 .5rem"><b style="color:var(--fg)">4. Il resto si porta avanti.</b> Alla fine della settimana la differenza fra quello che uno ha fatto e la sua quota diventa un saldo. La settimana dopo, l\'app serve prima chi è in debito. Così le serate in cui uno è solo in casa e fa tutto non si perdono: tornano indietro come sconto.</p>'+
    '<p style="margin:0 0 .5rem"><b style="color:var(--fg)">5. Chi è esente non paga quel lavoro.</b> Se uno si cucina da sé e si lava le sue cose, nella scheda Casa lo si segna esente dai piatti: quei turni non gli arrivano e i punti dei piatti si dividono solo fra gli altri, quindi non guadagna né perde niente. Il resto dei lavori resta diviso normalmente.</p>'+
    '<p style="margin:0 0 .5rem"><b style="color:var(--fg)">6. I lavori rari si contano a cicli.</b> Un compito ogni 2 settimane o una volta al mese compare solo nella settimana in cui tocca, e lì vale tutti i suoi punti. Chi lo prende quella settimana va in credito e nelle successive riceve meno: alla lunga anche i lavori mensili sono divisi alla pari.</p>'+
    '<p style="margin:0 0 .5rem"><b style="color:var(--fg)">7. Chi manca recupera, ma solo dove ha senso.</b> Ogni compito ha una levetta «si recupera». Accesa (pulizie, lavatrice, stendere): se uno non c\'è per giorni o per una settimana intera, la sua quota resta a debito e la recupera quando torna — la casa va pulita comunque, e lui ci abita. Spenta (i piatti): quel lavoro esiste solo per chi mangia in casa, quindi chi manca non lo deve e non lo recupera.</p>'+
    '<p style="margin:0"><b style="color:var(--fg)">8. Ogni modifica ricalcola la settimana.</b> Se con «⇄» passi un turno a un altro, o se spunti un lavoro come fatto, quell\'assegnazione diventa fissa e <b style="color:var(--fg)">tutto il resto della settimana si ridistribuisce intorno</b>: chi ha preso il turno in più riceve meno altrove, chi l\'ha ceduto riceve qualcosa in cambio. Non serve rimettere le cose a posto a mano.</p>'+
    '</div></div>';
  return h;
}

function viewSetup(){
  var h='<div class="card"><div class="head"><div><div class="eyebrow">Casa</div><h2>Coinquilini</h2></div></div><div class="body">';
  S.cfg.members.forEach(function(m,i){
    h+='<div class="mrow" style="--mc:'+mcolor(m)+'"><div class="row"><span class="av lg" style="--mc:'+mcolor(m)+'">'+esc(initials(m.name))+'</span>'+
      '<input type="text" id="nm-'+esc(m.id)+'" data-name="'+esc(m.id)+'" value="'+esc(m.name)+'" style="flex:1;min-width:7rem" aria-label="Nome">'+
      '<button class="ib" data-color="'+esc(m.id)+'" title="Cambia colore" style="background:'+mcolor(m)+';border-color:'+mcolor(m)+'"> </button>'+
      (S.cfg.members.length>2?'<button class="ib" data-del="'+esc(m.id)+'" title="Rimuovi">✕</button>':'')+'</div>'+
      '<div class="row tiny muted" style="gap:.3rem">Giorni abituali:</div><div class="days">';
    for(var d=0;d<7;d++){ var on=(m.days||[]).indexOf(d)>=0; h+='<button class="day" data-defday="'+esc(m.id)+'" data-d="'+d+'" aria-pressed="'+(on?'true':'false')+'">'+DAYS[d][0]+'</button>'; }
    h+='</div></div>';
  });
  h+='<hr><div class="row"><button class="btn" id="addM">+ Aggiungi coinquilino</button></div>'+
     '<p class="tiny muted" style="margin:.6rem 0 0">I «giorni abituali» sono il punto di partenza di ogni nuova settimana. Le eccezioni si mettono nella scheda Presenze, settimana per settimana.</p></div></div>';
  h+='<div class="card"><div class="head"><div><div class="eyebrow">Compiti</div><h2>Cosa va fatto e quanto pesa</h2></div></div><div class="body">';
  var vk=S.view;
  S.cfg.tasks.forEach(function(t){
    var cur = t.freq==='daily'?'daily':(t.freq==='cycle'?'c'+cycleEvery(t):(t.freq==='free'?'f':'w')+Math.max(1,Math.min(5,+t.times||1)));
    h+='<div class="trow'+(t.on===false?' off':'')+'">'+
      '<div class="row" style="flex-wrap:nowrap"><input type="text" id="tn-'+esc(t.id)+'" data-tname="'+esc(t.id)+'" value="'+esc(t.name)+'" style="flex:1" aria-label="Nome compito">'+
      '<button class="sw" data-ton="'+esc(t.id)+'" aria-pressed="'+(t.on!==false?'true':'false')+'" aria-label="Attivo"></button></div>'+
      '<div class="row" style="gap:.3rem"><input class="w num" type="number" id="tp-'+esc(t.id)+'" data-tpts="'+esc(t.id)+'" value="'+(+t.pts)+'" step="0.5" min="0" max="20" aria-label="Punti">'+
      '<span class="tiny muted">pt</span>'+
      '<select id="tf-'+esc(t.id)+'" data-tfreq="'+esc(t.id)+'" aria-label="Frequenza">'+
        FREQ_OPTS.map(function(o){return '<option value="'+o[0]+'"'+(cur===o[0]?' selected':'')+'>'+o[1]+'</option>';}).join('')+
      '</select>'+
      '<button class="exch" data-mk="'+esc(t.id)+'" aria-pressed="'+(t.makeup?'true':'false')+'" title="Se uno non c\'è, recupera questa quota nelle settimane dopo">'+(t.makeup?'si recupera':'non si recupera')+'</button>'+
      (t.freq==='cycle'&&t.on!==false ? '<span class="pill">'+(taskDue(t,vk)?'tocca questa settimana':'prossima: '+dayMonth(nextDue(t,vk)))+'</span>' : '')+
      '</div>'+
      '<div class="row" style="gap:.25rem"><span class="lab">Esenti</span>'+
        S.cfg.members.map(function(m){ return '<button class="exch" data-ex="'+esc(t.id)+'" data-exm="'+esc(m.id)+'" aria-pressed="'+(isExempt(m,t.id)?'true':'false')+'">'+esc(m.name)+'</button>'; }).join('')+
      '</div></div>';
  });
  h+='<hr><div class="row"><button class="btn" id="addT">+ Aggiungi compito</button><button class="btn" id="resetT">Ripristina elenco base</button></div>'+
     '<p class="tiny muted" style="margin:.6rem 0 0">Chi è <b>esente</b> da un compito non lo riceve mai, e quel lavoro non entra nella sua quota: si divide solo fra gli altri. Serve per chi si cucina da sé e si lava le sue cose.</p>'+
     '<p class="tiny muted" style="margin:.4rem 0 0"><b>Si recupera</b>: se uno manca per giorni o per una settimana intera, la sua quota di quel compito resta in debito e la recupera quando torna. Tenetelo acceso sulle pulizie e sulla lavatrice; spento sui piatti, che esistono solo per chi mangia in casa.</p></div></div>';
  h+='<div class="card"><div class="head"><div><div class="eyebrow">Generale</div><h2>Impostazioni</h2></div></div><div class="body">'+
    '<div class="row"><label class="small" for="hn">Nome della casa</label><input type="text" id="hn" value="'+esc(S.cfg.name||'')+'" style="flex:1;min-width:8rem"></div>'+
    '<p class="tiny muted" style="margin:.7rem 0 .3rem">Il conteggio dei saldi parte dalla settimana '+esc(S.cfg.startWeek)+'.</p>'+
    '<div class="row"><button class="btn" id="resetLedger">Azzera i saldi da questa settimana</button></div>'+
    '<hr><div class="row"><button class="sw" id="notifySw" aria-pressed="'+(notifyOn()?'true':'false')+'" aria-label="Avvisi"></button><span class="small">Avvisi su questo telefono</span></div>'+
    '<p class="tiny muted" style="margin:.5rem 0 0">Avvisa quando un altro spunta un turno o cambia le presenze mentre tieni l\'app aperta, e all\'apertura ti ricorda cosa ti tocca oggi. Se il promemoria serale è attivo, arriva anche a telefono chiuso: su iPhone però solo se hai aggiunto l\'app alla schermata Home.</p>'+
    '<hr><div class="eyebrow" style="margin-bottom:.3rem">Per gli altri di casa</div>'+
    '<div class="row"><button class="btn primary" id="copyLink">Copia il link di casa</button>'+
    '<a class="btn" id="waLink" target="_blank" rel="noopener" href="#">Manda su WhatsApp</a></div>'+
    '<p class="tiny muted" style="margin:.5rem 0 .3rem">Il link contiene già il codice della casa: chi lo apre entra nei vostri turni, senza registrarsi e senza password.</p>'+
    '<p class="tiny muted" style="margin:0"><b>Aggiungere l\'app alla schermata Home:</b> su iPhone, da Safari, tasto Condividi → «Aggiungi a Home». Su Android, da Chrome, menu ⋮ → «Aggiungi a schermata Home». Si apre a tutto schermo come un\'app e funziona anche senza rete.</p>'+
    '</div></div>';
  return h;
}

/* ---------- oggi, promemoria, registro ---------- */
function viewOggi(pl){
  if(S.view!==todayKey()) return '';
  var d=todayDow(), now=new Date();
  var oggi=pl.rows.filter(function(r){return r.day===d;});
  var late=pl.rows.filter(function(r){return r.day!=null&&r.day<d&&!r.done;});
  if(!oggi.length&&!late.length) return '';
  var h='<div class="card oggi"><div class="head"><div><div class="eyebrow">'+DAYS_LONG[d]+' '+now.getDate()+' '+MONTHS[now.getMonth()]+'</div><h2>Oggi tocca così</h2></div>'+
    '<div class="row" style="gap:.4rem"><a class="btn primary" target="_blank" rel="noopener" href="https://wa.me/?text='+encodeURIComponent(reminderText(pl))+'">Manda al gruppo</a>'+
    '<button class="btn" id="copyRem">Copia</button></div></div><div class="body">';
  h+= oggi.length ? oggi.map(function(r){return turnRow(r,false);}).join('')
                  : '<p class="small muted" style="margin:.2rem 0">Niente in programma oggi.</p>';
  if(late.length) h+='<hr><div class="eyebrow" style="margin-bottom:.2rem">Rimasti indietro</div>'+late.map(function(r){return turnRow(r,false);}).join('');
  h+='</div></div>';
  return h;
}
function viewFree(pl){
  var free=pl.rows.filter(function(r){return r.scope==='free';}), ex=pl.extras||[];
  if(!free.length&&!ex.length) return '';
  var seen=[];
  free.forEach(function(r){ if(seen.indexOf(r.task.id)<0) seen.push(r.task.id); });
  ex.forEach(function(e){ if(seen.indexOf(e.task.id)<0) seen.push(e.task.id); });
  var h='<div class="card"><div class="head"><div><div class="eyebrow">Senza giorno fisso</div><h2>Quando serve</h2></div>'+
    '<span class="pill">'+free.filter(function(r){return r.done;}).length+'/'+free.length+' fatte'+(ex.length?' · '+ex.length+' in più':'')+'</span></div>';
  seen.forEach(function(tid){
    var rs=free.filter(function(r){return r.task.id===tid;});
    var exs=ex.filter(function(e){return e.task.id===tid;});
    var t=rs.length?rs[0].task:exs[0].task;
    h+='<div class="daygroup"><div class="dayhead"><h3>'+esc(t.name)+'</h3><span class="tiny muted">'+p1(t.pts)+' pt'+(rs.length?' · '+rs.length+'× a settimana':'')+'</span>'+
      '<button class="swap" data-extra="'+esc(tid)+'" style="margin-left:auto">+ un\'altra volta</button></div>';
    rs.forEach(function(r){ h+=turnRow(r,false); });
    exs.forEach(function(e){
      var m=member(e.by);
      h+='<div class="turn'+(e.by===S.me?' mine':'')+'" style="--mc:'+mcolor(m)+'">'+
        '<span class="chk" aria-hidden="true" style="background:var(--good);border-color:var(--good);color:#fff">✓</span>'+
        '<div class="nm"><b>Fatta in più</b><span>'+p1(e.pts)+' pt · '+esc(ago(e.at))+'</span></div>'+
        '<span class="av" style="--mc:'+mcolor(m)+'" title="'+esc(m?m.name:'')+'">'+esc(initials(m?m.name:''))+'</span>'+
        '<button class="swap" data-delextra="'+e.i+'" title="Rimuovi">✕</button></div>';
    });
    h+='</div>';
  });
  h+='<div class="body" style="padding-top:.6rem"><p class="tiny muted" style="margin:0">Queste non hanno un giorno: si fanno quando servono. Il piano dice quante volte a settimana e a chi tocca. Se una viene fatta in più, premi <b>+ un\'altra volta</b>: i punti vanno a chi l\'ha fatta, che subito riceve meno nel resto della settimana e manda gli altri a recuperare in quelle dopo.</p></div></div>';
  return h;
}
function reminderText(pl){
  var d=todayDow(), now=new Date();
  var L=['Turni di oggi — '+DAYS_LONG[d]+' '+now.getDate()+' '+MONTHS[now.getMonth()]];
  var oggi=pl.rows.filter(function(r){return r.day===d;});
  if(!oggi.length) L.push('Niente in programma.');
  oggi.forEach(function(r){ var m=member(r.who); L.push((r.done?'fatto · ':'• ')+r.task.name+' — '+(m?m.name:'?')); });
  var late=pl.rows.filter(function(r){return r.day!=null&&r.day<d&&!r.done;});
  if(late.length){ L.push(''); L.push('Rimasti indietro:'); late.forEach(function(r){ var m=member(r.who); L.push('• '+r.task.name+' ('+DAYS[r.day]+') — '+(m?m.name:'?')); }); }
  var fr=pl.rows.filter(function(r){return r.scope==='free'&&!r.done;});
  if(fr.length){ L.push(''); L.push('Quando serve, questa settimana:'); fr.forEach(function(r){ var m=member(r.who); L.push('• '+r.task.name+' — '+(m?m.name:'?')); }); }
  return L.join('\n');
}
function viewLog(){
  if(!S.log||!S.log.length) return '';
  return '<div class="card"><div class="head"><div><div class="eyebrow">Registro</div><h2>Ultimi cambiamenti</h2></div></div><div class="body">'+
    S.log.slice(0,6).map(function(e){
      var m=member(e.by);
      return '<div class="row small" style="justify-content:space-between;gap:.5rem;padding:.2rem 0"><span style="flex:1;min-width:0">'+(m?'<b>'+esc(m.name)+'</b> ':'')+esc(e.what)+'</span><span class="tiny muted">'+esc(ago(e.at))+'</span></div>';
    }).join('')+
    '<p class="tiny muted" style="margin:.5rem 0 0">Vedete tutti e quattro esattamente questa pagina: ogni modifica compare subito sugli altri telefoni.</p></div></div>';
}

/* ---------- storico: statistiche, grafici, calendario ---------- */
function history(){
  var cfg=S.cfg, start=cfg.startWeek||todayKey(), last=shift(todayKey(),3);
  var n=weekDiff(start,last);
  if(n<0){ start=last; n=0; }
  if(n>160){ start=shift(last,-160); n=160; }
  var carry={}; cfg.members.forEach(function(m){ carry[m.id]=0; });
  var out=[], k=start;
  for(var i=0;i<=n;i++){
    var before={}; cfg.members.forEach(function(m){ before[m.id]=carry[m.id]||0; });
    var pl=planWeek(cfg,k,S.weeks[k],carry);
    var end={};
    cfg.members.forEach(function(m){
      carry[m.id]=(carry[m.id]||0)+((pl.actual[m.id]||0)-(pl.target[m.id]||0));
      end[m.id]=carry[m.id];
    });
    out.push({key:k,pl:pl,before:before,end:end,future:weekDiff(k,todayKey())<0,now:k===todayKey()});
    k=shift(k,1);
  }
  return out;
}
function legend(ms){
  return '<div class="legend">'+ms.map(function(m){ return '<span style="--mc:'+mcolor(m)+'"><i></i> '+esc(m.name)+'</span>'; }).join('')+'</div>';
}
function chartWeekly(hist,ms){
  var ws=hist.filter(function(w){return !w.future;}).slice(-8);
  if(ws.length<1) return '';
  var W=680,H=180,L=26,R=6,T=10,B=24, pw=W-L-R, ph=H-T-B;
  var max=1; ws.forEach(function(w){ ms.forEach(function(m){ max=Math.max(max,w.pl.actual[m.id]||0); }); });
  max=Math.max(5,Math.ceil(max/5)*5);
  var gw=pw/ws.length, bw=Math.max(3,Math.min(13,(gw-6)/ms.length-2));
  var s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Punti di lavoro per settimana e per persona">';
  [0,0.5,1].forEach(function(f){
    var y=T+ph-ph*f;
    s+='<line class="gl" x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'"/>'+
       '<text class="ax" x="'+(L-5)+'" y="'+(y+3)+'" text-anchor="end">'+p1(max*f)+'</text>';
  });
  ws.forEach(function(w,wi){
    var x0=L+wi*gw, tw=ms.length*(bw+2)-2, sx=x0+(gw-tw)/2;
    ms.forEach(function(m,mi){
      var v=w.pl.actual[m.id]||0, bh=Math.max(v>0?2:0,ph*v/max), x=sx+mi*(bw+2), y=T+ph-bh;
      if(bh>0) s+='<rect class="cbar" x="'+x.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+bw.toFixed(1)+'" height="'+bh.toFixed(1)+'" rx="2.5" fill="'+mcolor(m)+'" data-tt="'+esc(m.name+'\nsett. '+w.key.split('-W')[1]+' · '+p1(v)+' pt')+'"/>';
    });
    s+='<text class="ax" x="'+(x0+gw/2)+'" y="'+(H-8)+'" text-anchor="middle">'+(w.now?'ora':w.key.split('-W')[1])+'</text>';
  });
  s+='<line class="gl" x1="'+L+'" y1="'+(T+ph)+'" x2="'+(W-R)+'" y2="'+(T+ph)+'"/></svg>';
  var tbl='<details><summary>Tabella dei punti</summary><div class="scrollx"><table class="tbl"><thead><tr><th>Sett.</th>'+ms.map(function(m){return '<th>'+esc(m.name)+'</th>';}).join('')+'</tr></thead><tbody>'+
    ws.map(function(w){ return '<tr><td>'+esc(dayMonth(w.key))+'</td>'+ms.map(function(m){return '<td class="num">'+p1(w.pl.actual[m.id]||0)+'</td>';}).join('')+'</tr>'; }).join('')+
    '</tbody></table></div></details>';
  return '<div class="chart">'+s+'</div>'+tbl;
}
function chartSaldo(hist,ms){
  var ws=hist.filter(function(w){return !w.future;}).slice(-16);
  if(ws.length<2) return '';
  var W=680,H=170,L=30,R=26,T=12,B=22, pw=W-L-R, ph=H-T-B;
  var mx=1; ws.forEach(function(w){ ms.forEach(function(m){ mx=Math.max(mx,Math.abs(w.end[m.id]||0)); }); });
  mx=Math.max(2,Math.ceil(mx));
  var x=function(i){ return L+(ws.length===1?pw/2:pw*i/(ws.length-1)); };
  var y=function(v){ return T+ph/2-(ph/2)*(v/mx); };
  var s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Saldo cumulato di ogni persona, settimana per settimana">';
  s+='<text class="ax" x="'+(L-5)+'" y="'+(y(mx)+3)+'" text-anchor="end">+'+mx+'</text>'+
     '<text class="ax" x="'+(L-5)+'" y="'+(y(0)+3)+'" text-anchor="end">0</text>'+
     '<text class="ax" x="'+(L-5)+'" y="'+(y(-mx)+3)+'" text-anchor="end">−'+mx+'</text>'+
     '<line class="zl" x1="'+L+'" y1="'+y(0)+'" x2="'+(W-R)+'" y2="'+y(0)+'"/>';
  /* etichette a destra: separate di almeno 11px così non si sovrappongono */
  var lab=ms.map(function(m){ var v=ws[ws.length-1].end[m.id]||0; return {m:m,v:v,y:y(v)}; }).sort(function(a,b){return a.y-b.y;});
  for(var li=1;li<lab.length;li++){ if(lab[li].y-lab[li-1].y<11) lab[li].y=lab[li-1].y+11; }
  ms.forEach(function(m){
    var pts=ws.map(function(w,i){ return x(i).toFixed(1)+','+y(w.end[m.id]||0).toFixed(1); }).join(' ');
    s+='<polyline points="'+pts+'" fill="none" stroke="'+mcolor(m)+'" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
    var lv=ws[ws.length-1].end[m.id]||0;
    s+='<circle cx="'+x(ws.length-1).toFixed(1)+'" cy="'+y(lv).toFixed(1)+'" r="4" fill="'+mcolor(m)+'" stroke="var(--surface)" stroke-width="2"/>';
  });
  lab.forEach(function(l){
    s+='<text class="ax" x="'+(W-R+4)+'" y="'+(l.y+3.5).toFixed(1)+'" fill="'+mcolor(l.m)+'" style="font-weight:700">'+esc(initials(l.m.name))+'</text>';
  });
  ws.forEach(function(w,i){
    var bw=pw/ws.length;
    s+='<rect class="hit" x="'+(x(i)-bw/2).toFixed(1)+'" y="'+T+'" width="'+bw.toFixed(1)+'" height="'+ph+'" data-tt="'+esc('sett. '+w.key.split('-W')[1]+'\n'+ms.map(function(m){return m.name+': '+sgn(w.end[m.id]||0);}).join('\n'))+'"/>';
  });
  s+='<text class="ax" x="'+L+'" y="'+(H-6)+'">'+esc(dayMonth(ws[0].key))+'</text>'+
     '<text class="ax" x="'+(W-R)+'" y="'+(H-6)+'" text-anchor="end">'+esc(dayMonth(ws[ws.length-1].key))+'</text></svg>';
  return '<div class="chart">'+s+'</div>';
}
function calendario(hist,ms){
  var from=Math.max(0,hist.length-16);
  var rows=hist.slice(from);
  var h='<div class="dhdr" style="margin-left:6.1rem">'+DAYS.map(function(d){return '<span>'+d[0]+'</span>';}).join('')+'</div>';
  var lastMonth='';
  rows.forEach(function(w){
    var mo=monday(w.key), lbl=MONTHS[mo.getUTCMonth()]+' '+mo.getUTCFullYear();
    if(lbl!==lastMonth){ h+='<div class="eyebrow" style="margin:.5rem 0 .15rem">'+lbl+'</div>'; lastMonth=lbl; }
    h+='<div class="calrow"><div class="wk"><b>'+esc(dayMonth(w.key))+'</b>'+(w.now?'questa sett.':(w.future?'in arrivo':(w.pl.rows.filter(function(r){return r.done;}).length+'/'+w.pl.rows.length+' fatti')))+'</div><div class="cells">';
    for(var d=0;d<7;d++){
      var rs=w.pl.rows.filter(function(r){return r.day===d;});
      var who=[]; rs.forEach(function(r){ if(who.indexOf(r.who)<0) who.push(r.who); });
      var isNow=(w.now&&d===todayDow());
      var det=rs.map(function(r){ var m=member(r.who); return (m?m.name:'?')+': '+r.task.name; }).join('; ');
      h+='<button class="cell'+(isNow?' now':'')+(rs.length?'':' void')+'" data-cal="'+esc(w.key)+'" title="'+esc(DAYS_LONG[d]+' — '+(det||'nessuno in casa'))+'">'+
        who.map(function(id){ var m=member(id); return '<span style="--mc:'+mcolor(m)+'">'+esc(initials(m?m.name:'?').charAt(0))+'</span>'; }).join('')+'</button>';
    }
    h+='</div></div>';
  });
  return h;
}
function viewStorico(){
  var ms=S.cfg.members, hist=history(), past=hist.filter(function(w){return !w.future;});
  var tot={},tgt={},tick={},assg={},gd={},perTask={};
  ms.forEach(function(m){ tot[m.id]=0;tgt[m.id]=0;tick[m.id]=0;assg[m.id]=0;gd[m.id]=0; });
  past.forEach(function(w){
    ms.forEach(function(m){ tot[m.id]+=w.pl.actual[m.id]||0; tgt[m.id]+=w.pl.target[m.id]||0; gd[m.id]+=w.pl.pd[m.id]||0; });
    w.pl.rows.forEach(function(r){
      assg[r.who]=(assg[r.who]||0)+1; if(r.done) tick[r.who]=(tick[r.who]||0)+1;
      perTask[r.task.id]=perTask[r.task.id]||{name:r.task.name,by:{}};
      perTask[r.task.id].by[r.who]=(perTask[r.task.id].by[r.who]||0)+1;
    });
  });
  var allA=0,allT=0,allD=0;
  ms.forEach(function(m){ allA+=assg[m.id]||0; allD+=tick[m.id]||0; allT+=tot[m.id]||0; });
  var maxGap=0; ms.forEach(function(m){ maxGap=Math.max(maxGap,Math.abs((tot[m.id]||0)-(tgt[m.id]||0))); });
  var h='<div class="card"><div class="head"><div><div class="eyebrow">Dalla settimana del '+esc(dayMonth(past.length?past[0].key:todayKey()))+'</div><h2>Come è andata finora</h2></div></div><div class="body"><div class="kpis">'+
    '<div class="kpi"><b class="num">'+past.length+'</b><span>settimane conteggiate</span></div>'+
    '<div class="kpi"><b class="num">'+p1(allT)+'</b><span>punti di lavoro svolti</span></div>'+
    '<div class="kpi"><b class="num">'+(allA?Math.round(allD/allA*100):0)+'%</b><span>turni spuntati come fatti</span></div>'+
    '<div class="kpi"><b class="num">'+p1(maxGap)+'</b><span>scarto massimo fra fatto e dovuto</span></div>'+
    '</div><div class="scrollx" style="margin-top:.8rem"><table class="tbl"><thead><tr><th>Persona</th><th>Fatto</th><th>Dovuto</th><th>Saldo</th><th>Spuntati</th><th>Giorni</th></tr></thead><tbody>'+
    ms.map(function(m){
      var bal=(tot[m.id]||0)-(tgt[m.id]||0);
      return '<tr><td><span class="av" style="--mc:'+mcolor(m)+';width:18px;height:18px;font-size:.6rem;display:inline-grid;vertical-align:-3px;margin-right:.3rem">'+esc(initials(m.name))+'</span>'+esc(m.name)+'</td>'+
        '<td class="num">'+p1(tot[m.id]||0)+'</td><td class="num">'+p1(tgt[m.id]||0)+'</td>'+
        '<td class="num saldo '+(bal>=0?'p':'n')+'">'+sgn(bal)+'</td>'+
        '<td class="num">'+(tick[m.id]||0)+'/'+(assg[m.id]||0)+'</td><td class="num">'+(gd[m.id]||0)+'</td></tr>';
    }).join('')+'</tbody></table></div>'+
    '<p class="tiny muted" style="margin:.6rem 0 0">«Dovuto» tiene conto delle presenze e dei recuperi. Un saldo negativo è lavoro da recuperare: l\'app lo assegna per prima cosa nelle settimane in cui quella persona è in casa.</p>'+
    '</div></div>';
  var cw=chartWeekly(hist,ms);
  if(cw) h+='<div class="card"><div class="head"><div><div class="eyebrow">Carico</div><h2>Punti per settimana</h2></div></div><div class="body">'+legend(ms)+cw+'</div></div>';
  var cs=chartSaldo(hist,ms);
  if(cs) h+='<div class="card"><div class="head"><div><div class="eyebrow">Equità nel tempo</div><h2>Saldo cumulato</h2></div></div><div class="body">'+legend(ms)+cs+
    '<p class="tiny muted" style="margin:.5rem 0 0">Sopra lo zero = ha fatto più del dovuto. Le linee tornano verso lo zero da sole: è il recupero che funziona.</p></div></div>';
  var tids=Object.keys(perTask);
  if(tids.length) h+='<div class="card"><div class="head"><div><div class="eyebrow">Dettaglio</div><h2>Chi ha fatto cosa</h2></div></div><div class="body"><div class="scrollx"><table class="tbl"><thead><tr><th>Compito</th>'+
    ms.map(function(m){return '<th>'+esc(initials(m.name))+'</th>';}).join('')+'</tr></thead><tbody>'+
    tids.map(function(id){ return '<tr><td>'+esc(perTask[id].name)+'</td>'+ms.map(function(m){ var n=perTask[id].by[m.id]||0; return '<td class="num"'+(n?'':' style="color:var(--fg-faint)"')+'>'+n+'</td>'; }).join('')+'</tr>'; }).join('')+
    '</tbody></table></div><p class="tiny muted" style="margin:.5rem 0 0">Numero di volte che ciascuno ha preso quel compito. Le iniziali sono '+esc(ms.map(function(m){return initials(m.name)+' = '+m.name;}).join(' · '))+'.</p></div></div>';
  h+='<div class="card"><div class="head"><div><div class="eyebrow">Calendario</div><h2>Tutte le settimane</h2></div></div><div class="body">'+
    calendario(hist,ms)+
    '<p class="tiny muted" style="margin:.6rem 0 0">Ogni lettera è una persona che ha un turno quel giorno. Tocca una settimana per aprirla. I giorni tratteggiati sono quelli in cui non c\'è nessuno in casa.</p></div></div>';
  return h;
}

/* ---------- setup iniziale ---------- */
function defaultDraft(){
  return {name:'Casa',members:[
    {id:'m1',name:'',ci:0,days:[0,1,2,3,4]},
    {id:'m2',name:'',ci:1,days:[0,1,2,3,4]},
    {id:'m3',name:'',ci:2,days:[0,1,2,3,4]},
    {id:'m4',name:'',ci:3,days:[0,1,2]}
  ]};
}
function renderSetup(){
  if(!S.draft) S.draft=defaultDraft();
  var d=S.draft;
  var cfg={name:d.name,members:d.members.map(function(m,i){return {id:m.id,name:m.name||('Persona '+(i+1)),ci:m.ci,days:m.days};}),tasks:DEFAULT_TASKS,startWeek:todayKey()};
  var pl=planWeek(cfg,todayKey(),null,{});
  var h='<div class="card setup"><div class="head"><div><div class="eyebrow">Primo avvio</div><h2>Chi abita qui, e quando</h2></div></div><div class="body">'+
    '<p class="lead">Scrivete i nomi e segnate i giorni in cui ognuno dorme in casa di solito. Chi c\'è solo due o tre giorni riceverà una quota di lavoro più piccola, in proporzione.</p>'+
    '<div class="dhdr" style="margin-top:.8rem">'+DAYS.map(function(x){return '<span>'+x[0]+'</span>';}).join('')+'</div><div class="pgrid">';
  d.members.forEach(function(m,i){
    h+='<div class="prow" style="--mc:var('+PALETTE[m.ci]+')"><div class="who" style="width:6.4rem"><span class="av" style="--mc:var('+PALETTE[m.ci]+')">'+esc(initials(m.name)||(i+1))+'</span>'+
      '<input type="text" id="sn-'+m.id+'" data-sname="'+m.id+'" value="'+esc(m.name)+'" placeholder="Nome '+(i+1)+'" style="width:100%;padding:.3rem .4rem;font-size:.84rem" aria-label="Nome '+(i+1)+'"></div><div class="days">';
    for(var dd=0;dd<7;dd++){ var on=m.days.indexOf(dd)>=0; h+='<button class="day" data-sday="'+m.id+'" data-d="'+dd+'" aria-pressed="'+(on?'true':'false')+'">'+DAYS[dd][0]+'</button>'; }
    h+='</div></div>';
  });
  h+='</div><div class="row" style="margin-top:.7rem"><button class="btn" id="sAdd">+ Un\'altra persona</button>'+(d.members.length>2?'<button class="btn" id="sDel">− Una in meno</button>':'')+'</div>';
  h+='<div class="prev"><div class="eyebrow" style="margin-bottom:.3rem">Anteprima di questa settimana</div>'+
    cfg.members.map(function(m){ return '<div class="prevline"><span class="av" style="width:18px;height:18px;font-size:.6rem;--mc:var('+PALETTE[m.ci]+')">'+esc(initials(m.name)||'?')+'</span><span class="nm">'+esc(m.name)+'</span><span class="num muted">'+p1(pl.actual[m.id]||0)+' pt su '+pl.pd[m.id]+' giorni</span></div>'; }).join('')+
    '<div class="tiny muted" style="margin-top:.35rem">'+p1(pl.totalPts)+' punti di lavoro, divisi in proporzione ai giorni in casa.</div></div>';
  h+='<div class="row" style="margin-top:.9rem"><button class="btn primary" id="sGo">Crea i turni</button><span class="tiny muted">Potrai cambiare nomi, compiti e punti in qualsiasi momento.</span></div>';
  h+='</div></div>';
  h+='<div class="card"><div class="head"><div><div class="eyebrow">Cosa farà</div><h2>Un turno giusto, non uguale</h2></div></div><div class="body small muted">'+
    '<p style="margin:.2rem 0 .5rem">Ogni compito vale dei punti in base alla fatica; ognuno deve una quota di punti proporzionale ai giorni che passa in casa; i turni del giorno vanno solo a chi è presente quel giorno.</p>'+
    '<p style="margin:0">Quello che avanza non si perde: la differenza tra fatto e dovuto diventa un saldo che si porta alla settimana dopo. Chi una settimana è l\'unico in casa e fa tutto, la settimana dopo fa meno.</p>'+
    '</div></div>';
  return h;
}
function wireSetup(){
  var d=S.draft;
  [].forEach.call(document.querySelectorAll('[data-sname]'),function(el){
    el.addEventListener('input',function(){ var m=d.members.filter(function(x){return x.id===el.dataset.sname;})[0]; if(m) m.name=el.value; });
    el.addEventListener('change',function(){ var f=document.activeElement&&document.activeElement.id; render(); var n=f&&document.getElementById(f); if(n)n.focus(); });
  });
  [].forEach.call(document.querySelectorAll('[data-sday]'),function(el){
    el.addEventListener('click',function(){
      var m=d.members.filter(function(x){return x.id===el.dataset.sday;})[0]; if(!m) return;
      var dd=+el.dataset.d, i=m.days.indexOf(dd);
      if(i>=0) m.days.splice(i,1); else m.days.push(dd);
      m.days.sort(); render();
    });
  });
  var add=document.getElementById('sAdd'); if(add) add.addEventListener('click',function(){
    if(d.members.length>=6) return toast('Massimo sei persone');
    d.members.push({id:'m'+(Date.now()%100000),name:'',ci:d.members.length%6,days:[0,1,2,3,4]}); render();
  });
  var del=document.getElementById('sDel'); if(del) del.addEventListener('click',function(){ if(d.members.length>2){ d.members.pop(); render(); } });
  var go=document.getElementById('sGo'); if(go) go.addEventListener('click',function(){
    [].forEach.call(document.querySelectorAll('[data-sname]'),function(el){ var m=d.members.filter(function(x){return x.id===el.dataset.sname;})[0]; if(m) m.name=el.value; });
    var named=d.members.filter(function(m){return (m.name||'').trim();});
    if(named.length<2) return toast('Scrivi almeno due nomi');
    var cfg={name:d.name||'Casa',startWeek:todayKey(),
      members:named.map(function(m,i){return {id:m.id,name:m.name.trim(),ci:m.ci,days:m.days.length?m.days:[0,1,2,3,4]};}),
      tasks:DEFAULT_TASKS.map(function(t){return Object.assign({},t);})};
    S.cfg=cfg; S.draft=null; render(); save('config/house',cfg);
    toast('Turni creati');
  });
}

/* ---------- interazioni ---------- */
function wire(pl){
  [].forEach.call(document.querySelectorAll('[data-me]'),function(b){ b.addEventListener('click',function(){ setMe(b.dataset.me); }); });
  [].forEach.call(document.querySelectorAll('[data-done]'),function(b){ b.addEventListener('click',function(){
    if(S.canWrite===false) return toast('Sola lettura');
    var id=b.dataset.done, w=weekDoc(S.view);
    var row=pl.rows.filter(function(r){return r.id===id;})[0];
    /* un lavoro fatto resta a chi l'ha fatto, anche se la settimana si ricalcola */
    var had=!!w.done[id];
    if(had) delete w.done[id]; else w.done[id]={by:S.me||(row?row.who:'?'),'for':row?row.who:null,at:new Date().toISOString()};
    saveWeek(S.view,w);
    if(row) logAdd((had?'ha annullato: ':'ha fatto: ')+row.task.name+(row.day!=null?' ('+DAYS[row.day]+')':''));
  }); });
  [].forEach.call(document.querySelectorAll('[data-swap]'),function(b){ b.addEventListener('click',function(){ openSwap(b.dataset.swap,pl); }); });
  var cf=document.getElementById('confirmP'); if(cf) cf.addEventListener('click',function(){
    if(S.canWrite===false) return toast('Sola lettura');
    var w=weekDoc(S.view), pr=presenceOf(S.view);
    w.presence=pr; /* fissa i giorni di questa settimana */
    w.confirmed={by:S.me||null,at:new Date().toISOString()};
    saveWeek(S.view,w); toast('Presenze confermate');
    logAdd('ha confermato le presenze della settimana del '+dayMonth(S.view));
  });
  var tp=document.getElementById('toPres'); if(tp) tp.addEventListener('click',function(){ S.tab='presenze'; render(); });
  var cr=document.getElementById('copyRem'); if(cr) cr.addEventListener('click',function(){
    var txt=reminderText(pl);
    try{
      navigator.clipboard.writeText(txt).then(function(){ toast('Promemoria copiato'); },function(){ fallbackCopy(txt); });
    }catch(e){ fallbackCopy(txt); }
  });
  [].forEach.call(document.querySelectorAll('[data-extra]'),function(b){ b.addEventListener('click',function(){
    if(S.canWrite===false) return toast('Sola lettura');
    var tid=b.dataset.extra, t=(S.cfg.tasks||[]).filter(function(x){return x.id===tid;})[0];
    if(!t) return;
    var cands=S.cfg.members.filter(function(m){ return !isExempt(m,tid)&&(pl.pd[m.id]||0)>0; });
    if(!cands.length) cands=S.cfg.members.filter(function(m){ return !isExempt(m,tid); });
    var hh='<p class="small muted" style="margin:0 0 .4rem">'+esc(t.name)+' · '+p1(t.pts)+' pt in più. Chi l\'ha fatta?</p>'+
      cands.map(function(m){ return '<button class="opt" data-pick="'+esc(m.id)+'"><span class="av" style="--mc:'+mcolor(m)+'">'+esc(initials(m.name))+'</span><span style="flex:1">'+esc(m.name)+'</span>'+(m.id===S.me?'<span class="pill">tu</span>':'')+'</button>'; }).join('');
    sheet('Fatta un\'altra volta',hh,function(pick){
      var w=weekDoc(S.view);
      w.extras=Array.isArray(w.extras)?w.extras:[];
      if(w.extras.length>=40){ toast('Troppe attività in più in questa settimana'); return; }
      w.extras.push({task:tid,by:pick,at:new Date().toISOString()});
      saveWeek(S.view,w);
      var m=member(pick);
      toast('Segnata · i turni si sono ricalcolati');
      logAdd('ha fatto in più: '+t.name+(m?' ('+m.name+')':''));
    });
  }); });
  [].forEach.call(document.querySelectorAll('[data-delextra]'),function(b){ b.addEventListener('click',function(){
    if(S.canWrite===false) return toast('Sola lettura');
    var i=+b.dataset.delextra, w=weekDoc(S.view);
    if(Array.isArray(w.extras)&&i>=0&&i<w.extras.length){
      var e=w.extras[i]; w.extras.splice(i,1); saveWeek(S.view,w); toast('Rimossa');
      var t=(S.cfg.tasks||[]).filter(function(x){return x.id===(e&&e.task);})[0];
      logAdd('ha rimosso un\'attività in più'+(t?': '+t.name:''));
    }
  }); });
  [].forEach.call(document.querySelectorAll('[data-cal]'),function(b){ b.addEventListener('click',function(){
    S.view=b.dataset.cal; S.tab='turni'; render(); window.scrollTo(0,0);
  }); });
  [].forEach.call(document.querySelectorAll('.chart'),function(c){
    var tt=null;
    function hide(){ if(tt){ tt.remove(); tt=null; } }
    c.addEventListener('pointermove',function(e){
      var el=e.target&&e.target.closest?e.target.closest('[data-tt]'):null;
      if(!el){ hide(); return; }
      if(!tt){ tt=document.createElement('div'); tt.className='tt'; c.appendChild(tt); }
      tt.textContent=el.getAttribute('data-tt');
      var r=c.getBoundingClientRect();
      tt.style.left=Math.max(50,Math.min(r.width-50,e.clientX-r.left))+'px';
      tt.style.top=(e.clientY-r.top)+'px';
    });
    c.addEventListener('pointerleave',hide);
    c.addEventListener('pointercancel',hide);
  });
  [].forEach.call(document.querySelectorAll('[data-pres]'),function(b){ b.addEventListener('click',function(){
    if(S.canWrite===false) return toast('Sola lettura');
    var id=b.dataset.pres, dd=+b.dataset.d, w=weekDoc(S.view);
    w.presence=w.presence||{};
    var cur=Array.isArray(w.presence[id])?w.presence[id].slice():(member(id).days||[]).slice();
    var i=cur.indexOf(dd); if(i>=0) cur.splice(i,1); else cur.push(dd);
    w.presence[id]=cur.sort(function(a,b2){return a-b2;});
    saveWeek(S.view,w);
  }); });
  var cp=document.getElementById('copyPrev'); if(cp) cp.addEventListener('click',function(){
    var prev=S.weeks[shift(S.view,-1)];
    if(!prev||!prev.presence||!Object.keys(prev.presence).length) return toast('La settimana scorsa non ha presenze salvate');
    var w=weekDoc(S.view); w.presence=JSON.parse(JSON.stringify(prev.presence)); saveWeek(S.view,w); toast('Presenze copiate');
  });
  var rp=document.getElementById('resetPres'); if(rp) rp.addEventListener('click',function(){
    var w=weekDoc(S.view); w.presence={}; saveWeek(S.view,w); toast('Tornato ai giorni abituali');
  });
  // impostazioni
  [].forEach.call(document.querySelectorAll('[data-name]'),function(el){ el.addEventListener('change',function(){
    var cfg=cloneCfg(); var m=cfg.members.filter(function(x){return x.id===el.dataset.name;})[0];
    if(m){ m.name=el.value.trim()||m.name; saveCfg(cfg); }
  }); });
  [].forEach.call(document.querySelectorAll('[data-color]'),function(el){ el.addEventListener('click',function(){
    var cfg=cloneCfg(); var m=cfg.members.filter(function(x){return x.id===el.dataset.color;})[0];
    if(m){ m.ci=((m.ci||0)+1)%PALETTE.length; saveCfg(cfg); }
  }); });
  [].forEach.call(document.querySelectorAll('[data-del]'),function(el){ el.addEventListener('click',function(){
    var cfg=cloneCfg(); if(cfg.members.length<=2) return;
    cfg.members=cfg.members.filter(function(x){return x.id!==el.dataset.del;}); saveCfg(cfg);
  }); });
  [].forEach.call(document.querySelectorAll('[data-defday]'),function(el){ el.addEventListener('click',function(){
    var cfg=cloneCfg(); var m=cfg.members.filter(function(x){return x.id===el.dataset.defday;})[0]; if(!m) return;
    m.days=m.days||[]; var dd=+el.dataset.d, i=m.days.indexOf(dd);
    if(i>=0) m.days.splice(i,1); else m.days.push(dd);
    m.days.sort(function(a,b){return a-b;}); saveCfg(cfg);
  }); });
  var am=document.getElementById('addM'); if(am) am.addEventListener('click',function(){
    var cfg=cloneCfg(); if(cfg.members.length>=6) return toast('Massimo sei persone');
    cfg.members.push({id:'m'+(Date.now()%1000000),name:'Nuovo',ci:cfg.members.length%PALETTE.length,days:[0,1,2,3,4]}); saveCfg(cfg);
  });
  [].forEach.call(document.querySelectorAll('[data-tname]'),function(el){ el.addEventListener('change',function(){
    var cfg=cloneCfg(); var t=cfg.tasks.filter(function(x){return x.id===el.dataset.tname;})[0];
    if(t){ t.name=el.value.trim()||t.name; saveCfg(cfg); }
  }); });
  [].forEach.call(document.querySelectorAll('[data-tpts]'),function(el){ el.addEventListener('change',function(){
    var cfg=cloneCfg(); var t=cfg.tasks.filter(function(x){return x.id===el.dataset.tpts;})[0];
    if(t){ var v=parseFloat(el.value); t.pts=isNaN(v)?t.pts:Math.max(0,Math.min(20,v)); saveCfg(cfg); }
  }); });
  [].forEach.call(document.querySelectorAll('[data-tfreq]'),function(el){ el.addEventListener('change',function(){
    var cfg=cloneCfg(); var t=cfg.tasks.filter(function(x){return x.id===el.dataset.tfreq;})[0];
    if(!t) return;
    var v=el.value;
    if(v==='daily'){ t.freq='daily'; delete t.times; delete t.every; }
    else if(v.charAt(0)==='c'){ t.freq='cycle'; t.every=+v.slice(1); t.times=1; }
    else if(v.charAt(0)==='f'){ t.freq='free'; t.times=+v.slice(1); delete t.every; }
    else { t.freq='week'; t.times=+v.slice(1); delete t.every; }
    saveCfg(cfg);
  }); });
  [].forEach.call(document.querySelectorAll('[data-mk]'),function(el){ el.addEventListener('click',function(){
    var cfg=cloneCfg(); var t=cfg.tasks.filter(function(x){return x.id===el.dataset.mk;})[0];
    if(t){ t.makeup=!t.makeup; saveCfg(cfg); }
  }); });
  [].forEach.call(document.querySelectorAll('[data-ex]'),function(el){ el.addEventListener('click',function(){
    var cfg=cloneCfg(); var m=cfg.members.filter(function(x){return x.id===el.dataset.exm;})[0]; if(!m) return;
    var tid=el.dataset.ex; m.exempt=Array.isArray(m.exempt)?m.exempt:[];
    var i=m.exempt.indexOf(tid);
    if(i>=0) m.exempt.splice(i,1); else m.exempt.push(tid);
    saveCfg(cfg);
  }); });
  [].forEach.call(document.querySelectorAll('[data-ton]'),function(el){ el.addEventListener('click',function(){
    var cfg=cloneCfg(); var t=cfg.tasks.filter(function(x){return x.id===el.dataset.ton;})[0];
    if(t){ t.on=(t.on===false); saveCfg(cfg); }
  }); });
  var at=document.getElementById('addT'); if(at) at.addEventListener('click',function(){
    var cfg=cloneCfg(); cfg.tasks.push({id:'t'+(Date.now()%1000000),name:'Nuovo compito',pts:1,freq:'week',times:1,on:true}); saveCfg(cfg);
  });
  var rt=document.getElementById('resetT'); if(rt) rt.addEventListener('click',function(){
    var cfg=cloneCfg(); cfg.tasks=DEFAULT_TASKS.map(function(t){return Object.assign({},t);}); saveCfg(cfg); toast('Elenco ripristinato');
  });
  var hn=document.getElementById('hn'); if(hn) hn.addEventListener('change',function(){ var cfg=cloneCfg(); cfg.name=hn.value.trim()||'Casa'; saveCfg(cfg); });
  var rl=document.getElementById('resetLedger'); if(rl) rl.addEventListener('click',function(){ var cfg=cloneCfg(); cfg.startWeek=todayKey(); saveCfg(cfg); toast('Saldi azzerati'); });
  var link=(window.__turni&&window.__turni.link)?window.__turni.link():location.href;
  var wl=document.getElementById('waLink'); if(wl) wl.href='https://wa.me/?text='+encodeURIComponent('I turni di casa sono qui: '+link);
  var cl=document.getElementById('copyLink'); if(cl) cl.addEventListener('click',function(){
    try{ navigator.clipboard.writeText(link).then(function(){ toast('Link copiato'); },function(){ fallbackCopy(link); }); }
    catch(e){ fallbackCopy(link); }
  });
  var ns=document.getElementById('notifySw'); if(ns) ns.addEventListener('click',function(){
    if(notifyOn()){
      try{ localStorage.setItem('turni.notify','0'); }catch(e){}
      ns.setAttribute('aria-pressed','false'); toast('Avvisi spenti');
      return;
    }
    if(!notifySupported()){ toast('Questo browser non offre avvisi'); return; }
    askNotify(function(ok,res){
      if(ok){
        try{ localStorage.setItem('turni.notify','1'); }catch(e){}
        ns.setAttribute('aria-pressed','true');
        toast('Avvisi attivi su questo telefono');
        notify('Turni di Casa','Gli avvisi sono attivi.');
        /* registra il telefono anche per il promemoria serale, se le push sono configurate */
        if(window.__turni&&window.__turni.vapid&&navigator.serviceWorker){
          navigator.serviceWorker.ready
            .then(function(reg){ return window.__turni.registraPush(reg,S.me); })
            .then(function(ok2){ if(ok2) toast('Promemoria serale attivo su questo telefono'); })
            .catch(function(){ toast('Avvisi attivi, ma il promemoria serale non si è registrato'); });
        }
      } else {
        ns.setAttribute('aria-pressed','false');
        toast(res==='denied'?'Avvisi bloccati nelle impostazioni del browser':'Avvisi non disponibili qui');
      }
    });
  });
}
function cloneCfg(){ return JSON.parse(JSON.stringify(S.cfg)); }
function saveCfg(cfg){ S.cfg=cfg; var f=document.activeElement&&document.activeElement.id; render(); var n=f&&document.getElementById(f); if(n&&n.focus)n.focus(); save('config/house',cfg); }
function setMe(id){ S.me=id; try{localStorage.setItem('turni.me',id);}catch(e){} render(); }

function sheet(title,html,onClick){
  var s=document.createElement('div'); s.className='sheet';
  s.innerHTML='<div class="inner"><h3>'+esc(title)+'</h3>'+html+'</div>';
  s.addEventListener('click',function(e){ if(e.target===s) s.remove(); });
  s.querySelector('.inner').addEventListener('click',function(e){
    var b=e.target.closest('button[data-pick]'); if(!b) return;
    s.remove(); onClick(b.dataset.pick);
  });
  document.body.appendChild(s);
  return s;
}
function openSwap(instId,pl){
  if(S.canWrite===false) return toast('Sola lettura');
  var row=pl.rows.filter(function(r){return r.id===instId;})[0]; if(!row) return;
  var elig=S.cfg.members.filter(function(m){
    if(isExempt(m,row.task.id)) return false;
    return row.day==null? pl.pd[m.id]>0 : pl.pres[m.id].indexOf(row.day)>=0;
  });
  var h=elig.map(function(m){
    return '<button class="opt" data-pick="'+esc(m.id)+'"><span class="av" style="--mc:'+mcolor(m)+'">'+esc(initials(m.name))+'</span><span style="flex:1">'+esc(m.name)+'</span>'+(m.id===row.who?'<span class="pill">adesso</span>':'')+'</button>';
  }).join('');
  if(row.pinned) h+='<button class="opt" data-pick="__reset"><span style="flex:1">Lascia decidere all\'app</span></button>';
  h='<p class="small muted" style="margin:0 0 .4rem">'+esc(row.task.name)+(row.day!=null?' · '+DAYS_LONG[row.day]:'')+' · '+p1(row.pts)+' pt. Chi lo fa?</p>'+h+
    '<p class="tiny muted" style="margin:.5rem 0 0">Chi lo prende si vede alleggerire il resto della settimana: gli altri turni si ridistribuiscono subito.</p>';
  sheet('Passa il turno',h,function(pick){
    var w=weekDoc(S.view);
    if(pick==='__reset') delete w.pins[instId]; else w.pins[instId]=pick;
    saveWeek(S.view,w);
    toast(pick==='__reset'?'Settimana ricalcolata':'Turno spostato, settimana ricalcolata');
    var pm=member(pick);
    logAdd(pick==='__reset' ? ('ha rimesso «'+row.task.name+'» al calcolo automatico')
                            : ('ha passato «'+row.task.name+'» a '+(pm?pm.name:'?')));
  });
}
document.getElementById('meBtn').addEventListener('click',function(){
  if(!S.cfg) return;
  var h=S.cfg.members.map(function(m){ return '<button class="opt" data-pick="'+esc(m.id)+'"><span class="av" style="--mc:'+mcolor(m)+'">'+esc(initials(m.name))+'</span><span style="flex:1">'+esc(m.name)+'</span>'+(m.id===S.me?'<span class="pill">tu</span>':'')+'</button>'; }).join('');
  sheet('Chi sei?','<p class="small muted" style="margin:0 0 .4rem">Resta salvato su questo telefono.</p>'+h,setMe);
});
document.getElementById('prevW').addEventListener('click',function(){ S.view=shift(S.view,-1); render(); });
document.getElementById('nextW').addEventListener('click',function(){ S.view=shift(S.view,1); render(); });
[].forEach.call(document.querySelectorAll('.tab'),function(t){ t.addEventListener('click',function(){ S.tab=t.dataset.tab; render(); }); });

/* ---------- avvio ---------- */
var loadTimer=setTimeout(function(){ if(!S.loaded){ S.stale=true; S.loaded=true; render(); } },10000);
(async function(){
  var api=null;
  try{ api=await (window.__claudeReady||Promise.resolve(window.claude||null)); }catch(e){}
  var db=null,user=null;
  if(api){
    try{ db=await api.use('db'); }catch(e){}
    try{ user=await api.use('user'); }catch(e){}
  }
  if(user){ try{ S.canWrite=await user.can('data.write'); }catch(e){} }
  if(!db){
    /* lo strato dati ha già spiegato in pagina cosa manca (configurazione o codice casa) */
    clearTimeout(loadTimer);
    return;
  }
  S.db=db;
  var gotCfg=false, gotWeeks=false;
  function ready(){ if(gotCfg&&gotWeeks&&!S.loaded){ clearTimeout(loadTimer); S.loaded=true; S.stale=false; render(); } }
  db.doc('config/house').onSnapshot(function(snap){
    if(snap.exists){
      var d=snap.data();
      if(d&&Array.isArray(d.members)&&d.members.length){
        var c=JSON.parse(JSON.stringify(d));
        if(!Array.isArray(c.tasks)||!c.tasks.length) c.tasks=DEFAULT_TASKS.map(function(t){return Object.assign({},t);});
        if(!c.startWeek) c.startWeek=todayKey();
        c.members.forEach(function(m){ if(!Array.isArray(m.days)) m.days=[0,1,2,3,4]; });
        S.cfg=c;
      }
    }
    gotCfg=true; ready(); if(S.loaded) render();
  },function(){ gotCfg=true; ready(); });
  db.collection('weeks').onSnapshot(function(snap){
    var w={}; snap.docs.forEach(function(d){ w[d.id]=d.data()||{}; });
    S.weeks=w; gotWeeks=true; ready(); if(S.loaded){ render(); pulse(); }
  },function(){ gotWeeks=true; ready(); });
  var seenAt=null;
  db.doc('log/recent').onSnapshot(function(snap){
    var d=snap.exists?snap.data():null;
    S.log=(d&&Array.isArray(d.items))?d.items.slice(0,20):[];
    var top=S.log[0], t=top&&top.at?Date.parse(top.at):NaN;
    if(!isNaN(t)){
      /* una modifica appena arrivata da un altro telefono: avviso subito */
      if(seenAt!==null&&t>seenAt&&top.by&&top.by!==S.me){
        var m=member(top.by), msg=(m?m.name+' ':'')+top.what;
        toast(msg);
        notify(S.cfg&&S.cfg.name?S.cfg.name:'Turni di Casa',msg);
      }
      if(seenAt===null||t>seenAt) seenAt=t;
    }
    if(S.loaded) render();
    pulse();
  },function(){});
})();
