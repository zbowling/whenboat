// The MCP Apps view (`ui://whenboat/board.html`): the card a host that shows
// MCP Apps draws in the conversation beside a when_to_leave, arrive_by,
// plan_day_trip or ferry_timetable result. One self-contained page with no
// network of its own. It draws the engine's words from `structuredContent`
// with textContent only. Where the host lets a card call its own server
// (`serverTools`), the rider can switch direction, change their minutes, tap
// a boat, open the timetable and pick a day; each change calls the same
// read-only tools and tells the assistant what the card shows. The buttons
// at the bottom open whenboat.app (ui/open-link). Colors are the Calm v3
// tokens (src/styles/tokens.css); test/agent.test.ts keeps the copy in step.
// Rules: docs/platforms/agents.md, "The MCP server".

import { LANGUAGES, type Lang, tr } from "../../src/lib/engine/i18n";
import { uiIn } from "../../src/lib/client/i18n";
import { LIMITS } from "./core";
import { BUNDLED_NOTE } from "./render";

export const UI_URI = "ui://whenboat/board.html";
/** The card's first address, which a host may have kept with an old tool list. */
export const UI_URI_FIRST = "ui://whenboat/when-to-leave.html";
export const UI_MIME = "text/html;profile=mcp-app";
/** The MCP Apps revision the view speaks (ext-apps LATEST_PROTOCOL_VERSION). */
export const UI_PROTOCOL_VERSION = "2026-01-26";

/** A value as a script literal that can't close the script element. */
const json = (x: unknown) => JSON.stringify(x).replace(/</g, "\\u003c");

/** The mark (public/mark.svg), its hull and funnel. */
const MARK =
  "M26 42h39q2 0 3 2l7 12q-13 6-47 8 35 1 51-7 7-3 16-3L82 73q-2 4-7 4H26l3-7H13l4-11h6l5-12h-5z M34 48v8h8v-8z M47 48v8h8v-8z M60 48v8h8l-4-8z M42 32h11l5 8H47z";

/** The button that opens the board: the one phrase of the card's own. */
const OPEN: Record<Lang, string> = {
  en: "Open WhenBoat",
  es: "Abrir WhenBoat",
  "zh-Hant": "開啟 WhenBoat",
  "zh-Hans": "打开 WhenBoat",
  tl: "Buksan ang WhenBoat",
  vi: "Mở WhenBoat",
};

const labels = (lang: Lang) => ({
  open: OPEN[lang],
  live: uiIn(lang, "live.title"),
  apps: uiIn(lang, "site.apps"),
  next: uiIn(lang, "tabs.next"),
  timetable: uiIn(lang, "tt.title"),
  flip: uiIn(lang, "board.flip"),
  less: uiIn(lang, "settings.lessMinute"),
  more: uiIn(lang, "settings.moreMinute"),
  minutes: uiIn(lang, "settings.timeToTerminal"),
  min: uiIn(lang, "settings.min"),
  failed: uiIn(lang, "answer.unreachable"),
  last: tr(lang, "answer.lastBoat"),
  show: uiIn(lang, "row.show", { said: "{said}" }),
});
const LABELS = Object.fromEntries(LANGUAGES.map((l) => [l, labels(l)]));

const CSS = `
:root{color-scheme:light dark;--bg:#ffffff;--panel:#f3f8fe;--ink:#0b2545;--ink2:#5b6b82;--blue:#1b6cd8;--rule:#e4ecf6;
--font:"Helvetica Neue",Helvetica,Arial,sans-serif}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#08172a;--panel:#0d2038;--ink:#eaf2ff;--ink2:#93a6c0;--blue:#6eaeff;--rule:#17304d}}
:root[data-theme=dark]{color-scheme:dark;--bg:#08172a;--panel:#0d2038;--ink:#eaf2ff;--ink2:#93a6c0;--blue:#6eaeff;--rule:#17304d}
:root[data-theme=light]{color-scheme:light}
@media (prefers-contrast:more){:root{--bg:#ffffff;--panel:#eef5fe;--ink:#04152b;--ink2:#33445c;--blue:#0b4fa8;--rule:#9db3cc}}
@media (prefers-contrast:more) and (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#000000;--panel:#0a1a30;--ink:#ffffff;--ink2:#c9d6e8;--blue:#9cc8ff;--rule:#4c6a90}}
@media (prefers-contrast:more){:root[data-theme=dark]{--bg:#000000;--panel:#0a1a30;--ink:#ffffff;--ink2:#c9d6e8;--blue:#9cc8ff;--rule:#4c6a90}}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;font-family:var(--font);color:var(--ink);background:transparent;-webkit-text-size-adjust:100%}
main{background:var(--bg);max-width:600px;padding:14px 16px 16px;margin:0 auto}
main[aria-busy=true] .answer,main[aria-busy=true] .rows{opacity:.55}
button,select,a{font:inherit;color:inherit}
button{cursor:pointer;background:none;border:0;padding:0}
button:focus-visible,select:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
button:disabled{cursor:default;opacity:.4}
.top{display:flex;align-items:center;gap:8px;min-height:44px}
.mark{width:34px;height:17px;flex:none;color:var(--ink)}
.route{font-size:.9375rem;font-weight:700;margin:0;flex:1;min-width:0}
.icon{width:44px;height:44px;border-radius:50%;color:var(--blue);display:grid;place-items:center;flex:none}
.icon svg{width:22px;height:22px}
.tabs{display:flex;gap:20px;border-bottom:1px solid var(--rule);margin:2px 0 12px}
.tabs button{min-height:44px;font-size:.9375rem;color:var(--ink2);border-bottom:2px solid transparent;margin-bottom:-1px}
.tabs button[aria-selected=true]{color:var(--ink);font-weight:700;border-color:var(--blue)}
.answer{background:var(--panel);border-radius:16px;padding:16px 18px;transition:opacity .15s}
h1{font-size:2.25rem;line-height:1.1;margin:0;font-weight:700;letter-spacing:-.01em}
h1.fact{font-size:1.375rem;line-height:1.25;letter-spacing:0}
h2{font-size:.9375rem;margin:18px 0 0}
.by{font-size:.8125rem;color:var(--ink2);margin:0 0 6px}
.why{font-size:1rem;font-weight:700;margin:0 0 4px}
.detail{font-size:1.125rem;margin:6px 0 0}
@media (max-width:420px){h1{font-size:1.875rem}}
.next{font-size:.9375rem;color:var(--ink2);margin:4px 0 0}
.note{font-size:.875rem;color:var(--ink2);margin:4px 0 0}
.notice{border-left:3px solid var(--blue);padding:6px 10px;margin:12px 0 0;font-size:.875rem;background:var(--panel);border-radius:0 8px 8px 0}
.notice .desc{margin:4px 0 0;color:var(--ink2);white-space:pre-line}
.notice b{display:block;font-size:.75rem;color:var(--ink2);font-weight:600;margin-bottom:2px}
.notice summary{cursor:pointer}
.setup{display:flex;align-items:center;gap:4px;margin:8px 0 0;font-size:.875rem;color:var(--ink2)}
.setup span{flex:1}
.setup output{min-width:4em;text-align:center;color:var(--ink);font-weight:700;font-variant-numeric:tabular-nums}
.day{display:block;width:100%;min-height:44px;border:1px solid var(--ink2);border-radius:10px;background:var(--bg);color:var(--ink);padding:0 10px;font-size:1rem}
.rows{list-style:none;margin:8px 0 0;padding:0;transition:opacity .15s}
.rows.day-list{max-height:22rem;overflow:auto}
.rows li{border-top:1px solid var(--rule)}
.rows li:first-child{border-top:0}
.row{display:flex;width:100%;min-height:44px;align-items:center;gap:12px;text-align:start;font-size:.9375rem;padding:7px 0}
.dep{font-weight:700;width:6.25em;flex:none;font-variant-numeric:tabular-nums}
.dep small{font-weight:400;color:var(--ink2)}
.said{flex:1;min-width:0}
.off{color:var(--ink2)}
.on{color:var(--blue)}
.last{font-size:.875rem;color:var(--ink2);margin:8px 0 0}
.go{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 0}
.go button{min-height:44px;font-size:.9375rem;color:var(--blue);border:1px solid var(--rule);border-radius:999px;padding:0 16px}
.go button.main{background:var(--blue);border-color:var(--blue);color:var(--bg);font-weight:700}
.foot{font-size:.75rem;color:var(--ink2);margin:12px 0 0}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

// Plain ES2017, no imports: hosts load this page from a string into a sandboxed frame.
const JS = `
(function(){
  var LABELS=${json(LABELS)}, OFFLINE=${json(BUNDLED_NOTE)}, SITE="https://whenboat.app/";
  var REFRESH=60000, WATCH=1800000, SVG="http://www.w3.org/2000/svg";
  var app=document.getElementById("app"), nextId=1, pending={}, caps={};
  // ask: what is on screen. trip: the answer to go back to from the timetable.
  var ask=null, trip=null, shown=null, drawnAt=0, usedAt=0, turn=0, timer=null, wait=null;

  function post(m){ window.parent.postMessage(m,"*"); }
  function request(method,params){ var id=nextId++; post({jsonrpc:"2.0",id:id,method:method,params:params});
    return new Promise(function(res,rej){ pending[id]={res:res,rej:rej}; }); }
  function notify(method,params){ post({jsonrpc:"2.0",method:method,params:params}); }
  function el(tag,cls,text){ var e=document.createElement(tag); if(cls) e.className=cls; if(text!=null) e.textContent=text; return e; }
  function add(p,tag,cls,text){ var e=el(tag,cls,text); p.appendChild(e); return e; }
  function icon(d,box){ var s=document.createElementNS(SVG,"svg"), p=document.createElementNS(SVG,"path");
    s.setAttribute("viewBox",box||"0 0 24 24"); s.setAttribute("aria-hidden","true"); p.setAttribute("d",d);
    if(box){ p.setAttribute("fill","currentColor"); p.setAttribute("fill-rule","evenodd"); }
    else { p.setAttribute("fill","none"); p.setAttribute("stroke","currentColor"); p.setAttribute("stroke-width","2"); p.setAttribute("stroke-linecap","round"); p.setAttribute("stroke-linejoin","round"); }
    s.appendChild(p); return s; }
  function button(p,cls,text,label,act){ var b=add(p,"button",cls,text); b.type="button"; if(label) b.setAttribute("aria-label",label); b.addEventListener("click",act); return b; }
  function theme(ctx){ if(ctx&&(ctx.theme==="light"||ctx.theme==="dark")) document.documentElement.setAttribute("data-theme",ctx.theme); }
  function size(){ var r=document.documentElement.getBoundingClientRect(); notify("ui/notifications/size-changed",{width:Math.ceil(r.width),height:Math.ceil(r.height)}); }
  function setLang(l){ if(typeof l==="string"&&/^[a-z]{2}(-[A-Za-z]+)?$/.test(l)) document.documentElement.lang=l; }
  function words(){ return LABELS[(shown&&shown.lang)||"en"]||LABELS.en; }
  function textOf(result){ return (result&&result.content||[]).filter(function(c){ return c&&c.type==="text"&&typeof c.text==="string"; })
    .map(function(c){ return c.text; }).join("\\n"); }
  function live(){ return !!caps.serverTools&&!!ask; }
  function copy(o,more){ var r={}, k; for(k in o) r[k]=o[k]; for(k in more) if(more[k]===undefined) delete r[k]; else r[k]=more[k]; return r; }

  // ---- asking again ----
  function load(next,quiet){
    if(!live()) return;
    clearTimeout(wait);
    var mine=++turn;
    // A screen reader hears what the rider changed, not each minute's refresh.
    app.setAttribute("aria-live",quiet?"off":"polite");
    if(!quiet){ usedAt=Date.now(); app.setAttribute("aria-busy","true"); }
    request("tools/call",{name:next.name,arguments:next.args}).then(function(result){
      if(mine!==turn) return;
      if(!result||result.isError||!result.structuredContent) throw new Error("no answer");
      ask=next; if(next.name!=="ferry_timetable") trip=next;
      draw(result.structuredContent);
      // The assistant answers the rider's next message about what the card shows.
      if(!quiet) request("ui/update-model-context",{content:[{type:"text",text:"The rider changed the WhenBoat card. It shows:\\n"+textOf(result)}]}).catch(function(){});
    }).catch(function(){
      if(mine!==turn) return;
      app.removeAttribute("aria-busy");
      if(quiet){ settle(); return; }
      var was=drawnAt; draw(shown); drawnAt=was; tick(); var p=el("p","note",words().failed); p.setAttribute("role","alert"); app.insertBefore(p,app.children[1]||null); size();
    });
  }
  function change(more){ load({name:ask.name,args:copy(ask.args,more)}); }
  /** A countdown is right for a minute: ask again while someone is looking, else show the time instead. */
  function tick(){
    clearTimeout(timer);
    if(!shown||shown.kind!=="leave"||(ask&&ask.args.at)) return;
    var age=Date.now()-drawnAt;
    if(age>=REFRESH){
      if(live()&&!document.hidden&&Date.now()-usedAt<WATCH) load(ask,true);
      else settle();
    }
    timer=setTimeout(tick,age>=REFRESH?REFRESH:REFRESH-age);
  }
  function settle(){ var h=app.querySelector("h1[data-counts]"), d=app.querySelector(".detail");
    if(h&&d&&d.textContent){ h.textContent=d.textContent; h.className="fact"; h.removeAttribute("data-counts"); d.hidden=true;
      var s=app.querySelector(".heard"); if(s) s.textContent=d.textContent; size(); } }

  // ---- drawing ----
  function open(url){ if(url.indexOf(SITE)!==0) return;
    request("ui/open-link",{url:url}).catch(function(){ window.open(url,"_blank","noopener"); }); }
  function top(r){ var t=add(app,"div","top"), w=words(); var m=icon(${json(MARK)},"0 30 100 50"); m.setAttribute("class","mark"); t.appendChild(m);
    add(t,"p","route",r.route);
    if(live()) button(t,"icon","",w.flip,function(){
      load({name:ask.name==="ferry_timetable"?ask.name:"when_to_leave",args:copy(ask.args,{from:r.to.id,to:r.from.id,boat:undefined,there_by:undefined,back_after:undefined,minutes_after_ferry:undefined,minutes_back_to_terminal:undefined,minutes_to_terminal:undefined})});
    }).appendChild(icon("M7 4v15m0 0-3.5-3.5M7 19l3.5-3.5M17 20V5m0 0-3.5 3.5M17 5l3.5 3.5")); }
  function tabs(r){ if(!live()) return; var w=words(), t=add(app,"div","tabs"); t.setAttribute("role","tablist");
    [[w.next,r.kind!=="timetable"],[w.timetable,r.kind==="timetable"]].forEach(function(x,i){
      var b=button(t,"",x[0],null,function(){
        if(x[1]) return;
        if(i===1) load({name:"ferry_timetable",args:copy(ask.args,{there_by:undefined,minutes_after_ferry:undefined,boat:undefined})});
        else if(trip&&trip.args.from===ask.args.from&&trip.args.to===ask.args.to) load(trip);
        else load({name:"when_to_leave",args:copy(ask.args,{date:undefined})});
      });
      b.setAttribute("role","tab"); b.setAttribute("aria-selected",x[1]?"true":"false"); }); }
  function answer(r){ var a=add(app,"section","answer");
    function shownOnly(tag,cls,text){ var e=add(a,tag,cls,text); e.setAttribute("aria-hidden","true"); return e; }
    if(r.arrive){ add(a,"p","by",r.arrive.by); r.arrive.problem.forEach(function(t,i){ if(t!==r.headline) shownOnly("p",i?"next":"why",t); }); }
    var h=shownOnly("h1",null,r.headline); if(r.leaveBy) h.setAttribute("data-counts","");
    add(a,"p","vh heard",r.spoken);
    if(r.detail) shownOnly("p","detail",r.detail);
    if(r.arrive&&r.arrive.there) shownOnly("p","next",r.arrive.there);
    if(r.next) shownOnly("p","next",r.next);
    (r.notes||[]).concat(r.zoneNote?[r.zoneNote]:[]).forEach(function(t){ shownOnly("p","note",t); }); }
  function minutes(r){ if(!live()) return; var w=words(), n=r.plan.minutesToTerminal, s=add(app,"div","setup");
    add(s,"span",null,w.minutes);
    function step(d){ n=Math.min(${String(LIMITS.minutesToTerminal[1])},Math.max(0,n+d)); out.textContent=n+" "+w.min; turn++; clearTimeout(wait);
      wait=setTimeout(function(){ change({minutes_to_terminal:n}); },500); }
    button(s,"icon","",w.less,function(){ step(-1); }).appendChild(icon("M5 12h14"));
    var out=add(s,"output",null,n+" "+w.min);
    button(s,"icon","",w.more,function(){ step(1); }).appendChild(icon("M5 12h14M12 5v14")); }
  function notices(list){ (list||[]).forEach(function(n){ var b=add(app,"div","notice"); b.setAttribute("role","note"); add(b,"b",null,n.label);
    if(!n.description){ b.appendChild(document.createTextNode(n.header)); return; }
    var d=add(b,"details"); add(d,"summary",null,n.header); add(d,"p","desc",n.description); d.addEventListener("toggle",size); }); }
  function rows(list,cls,pick){ if(!list||!list.length) return; var u=add(app,"ul","rows"+(cls?" "+cls:"")), first=null;
    list.forEach(function(x){ var li=add(u,"li"), can=pick&&live()&&(x.kind==="catchable"||x.kind==="missed")&&!x.isAnswer;
      var b=can?button(li,"row",null,words().show.split("{said}").join(x.spoken),function(){ change({boat:x.id}); }):add(li,"div","row");
      if(x.isAnswer) b.classList.add("on"); else if(x.kind!=="catchable") b.classList.add("off"); else if(!first) first=li;
      var dep=add(b,"span","dep",x.departs); if(x.day){ dep.appendChild(document.createTextNode(" ")); add(dep,"small",null,x.day); }
      var s=add(b,"span","said",[x.status,x.there?x.there.time+" ("+x.there.diff+")":x.arrival,x.estimate,x.gate].filter(Boolean).join(" \\u00b7 "));
      if(!can){ dep.setAttribute("aria-hidden","true"); s.setAttribute("aria-hidden","true"); add(b,"span","vh",x.spoken); } });
    if(cls&&first) u.scrollTop=Math.max(0,first.offsetTop-u.offsetTop-44); }
  function lastBoat(x){ if(x) add(app,"p","last",[x.departs,words().last,x.arrival].filter(Boolean).join(" \\u00b7 ")); }
  function day(r){ if(!live()||!r.days.length){ add(app,"p","by",r.dateLabel); return; }
    var s=add(app,"select","day"); s.setAttribute("aria-label",words().timetable);
    if(!r.days.some(function(d){ return d.date===r.date; })) { var x=add(s,"option",null,r.dateLabel); x.value=r.date; }
    r.days.forEach(function(d){ var o=add(s,"option",null,d.label); o.value=d.date; }); s.value=r.date;
    s.addEventListener("change",function(){ change({date:s.value}); }); }
  function foot(r,link){ var w=words(), g=add(app,"div","go");
    if(link.indexOf(SITE)===0){
      button(g,"main",w.open,null,function(){ open(link); });
      button(g,"",w.live,null,function(){ open(link+"#live-boats"); });
      button(g,"",w.apps,null,function(){ open(SITE+"apps"); }); }
    if(r.source==="bundled") add(app,"p","foot",OFFLINE);
    if(r.footnote&&r.footnote.length) add(app,"p","foot",r.footnote.join(" \\u00b7 ")); }
  function draw(r){
    if(!r||(r.kind!=="leave"&&r.kind!=="timetable"&&r.kind!=="dayTrip")) return false;
    var at=document.activeElement, label=at&&app.contains(at)?at.getAttribute("aria-label")||at.textContent:null;
    shown=r; drawnAt=Date.now(); setLang(r.lang); app.textContent=""; app.removeAttribute("aria-busy");
    if(r.kind==="dayTrip"){
      top(r.out); answer(r.out); minutes(r.out); notices(r.out.notices);
      add(app,"h2",null,r.back.route);
      if(r.back.rows.length) rows(r.back.rows.map(function(x){ return copy(x,{isAnswer:false}); }));
      else { add(app,"p","detail",r.back.headline); if(r.back.detail) add(app,"p","next",r.back.detail); }
      lastBoat(r.lastBoatBack);
      notices(r.back.notices.filter(function(n){ return !r.out.notices.some(function(m){ return m.header===n.header; }); }));
      foot(r.out,r.out.link);
    } else {
      top(r); tabs(r);
      if(r.kind==="leave"){ answer(r); minutes(r); notices(r.notices); rows(r.rows,"",true); }
      else { day(r); if(r.dateNote) add(app,"p","detail",r.dateNote); notices(r.notices); rows(r.rows,"day-list"); lastBoat(r.lastBoat); }
      foot(r,r.link);
    }
    // A redraw keeps the keyboard where it was.
    if(label) [].some.call(app.querySelectorAll("button,select"),function(b){ if((b.getAttribute("aria-label")||b.textContent)===label){ b.focus({preventScroll:true}); return true; } });
    size(); tick(); return true;
  }

  // ---- the host ----
  window.addEventListener("message",function(e){
    if(e.source!==window.parent) return;
    var m=e.data; if(!m||m.jsonrpc!=="2.0") return;
    if(m.id!=null&&pending[m.id]&&(("result" in m)||("error" in m))){ var p=pending[m.id]; delete pending[m.id]; if(m.error) p.rej(m.error); else p.res(m.result); return; }
    if(m.method==="ui/notifications/tool-input"){ first=m.params&&m.params.arguments; setLang(first&&first.lang); }
    else if(m.method==="ui/notifications/tool-result"){
      var r=m.params&&m.params.structuredContent, tool=r&&{leave:r.arrive||(first&&first.there_by)?"arrive_by":"when_to_leave",timetable:"ferry_timetable",dayTrip:"plan_day_trip"}[r.kind];
      if(tool&&first){ ask={name:tool,args:first}; if(tool!=="ferry_timetable") trip=ask; }
      usedAt=Date.now();
      if(!draw(r)){ var t=textOf(m.params); if(t){ app.textContent=""; add(app,"p","detail",t); size(); } } }
    else if(m.method==="ui/notifications/host-context-changed"){ theme(m.params); }
    else if(m.method==="ui/resource-teardown"&&m.id!=null){ clearTimeout(timer); clearTimeout(wait); post({jsonrpc:"2.0",id:m.id,result:{}}); }
  });
  var first=null;
  document.addEventListener("visibilitychange",function(){ if(!document.hidden) tick(); });
  if(window.ResizeObserver) new ResizeObserver(size).observe(document.body);
  request("ui/initialize",{protocolVersion:"${UI_PROTOCOL_VERSION}",appInfo:{name:"whenboat",version:"2"},appCapabilities:{availableDisplayModes:["inline","fullscreen"]}})
    .then(function(res){ caps=res&&res.hostCapabilities||{}; theme(res&&res.hostContext); notify("ui/notifications/initialized",{}); if(shown) draw(shown); size(); })
    .catch(function(){});
})();
`;

export const UI_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>WhenBoat</title><style>${CSS}</style></head>
<body><main id="app" aria-live="polite"></main><script>${JS}</script></body></html>`;
