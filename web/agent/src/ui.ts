// The MCP Apps view (`ui://whenboat/when-to-leave.html`): the answer card a
// host that supports MCP Apps draws in the conversation beside the
// when_to_leave result. One self-contained page, no network: it reads the
// tool result the host passes in (ui/notifications/tool-result) and draws
// the engine's words from `structuredContent` with textContent only. The
// only action is opening the WhenBoat board for the route (ui/open-link).
// Colors are the Calm v3 tokens (src/styles/tokens.css): light, dark and
// increased contrast; test/agent.test.ts keeps the copy in step.

import { BUNDLED_NOTE } from "./render";

export const UI_URI = "ui://whenboat/when-to-leave.html";
export const UI_MIME = "text/html;profile=mcp-app";
/** The MCP Apps revision the view speaks (ext-apps LATEST_PROTOCOL_VERSION). */
export const UI_PROTOCOL_VERSION = "2026-01-26";

/** The card's words for a bundled answer: the CLI's own offline line. */
const OFFLINE = JSON.stringify(BUNDLED_NOTE).replace(/</g, "\\u003c");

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
body{margin:0;font-family:var(--font);color:var(--ink);background:transparent}
main{background:var(--panel);border-radius:16px;padding:16px 20px 14px;max-width:560px}
.route{font-size:.8125rem;color:var(--ink2);letter-spacing:.02em;margin:0 0 6px}
h1{font-size:2.25rem;line-height:1.1;margin:0;font-weight:700;letter-spacing:-.01em}
.detail{font-size:1.125rem;margin:6px 0 0}
.next{font-size:.9375rem;color:var(--ink2);margin:4px 0 0}
.note{font-size:.875rem;color:var(--ink2);margin:4px 0 0}
.notice{border-left:3px solid var(--blue);padding:6px 10px;margin:12px 0 0;font-size:.875rem;background:var(--bg);border-radius:0 8px 8px 0}
.notice .desc{margin:4px 0 0;color:var(--ink2)}
.notice b{display:block;font-size:.75rem;color:var(--ink2);font-weight:600;margin-bottom:2px}
table{width:100%;border-collapse:collapse;margin:12px 0 0;font-size:.9375rem}
td{padding:7px 0;border-top:1px solid var(--rule);vertical-align:baseline}
td.dep{font-weight:700;width:6.5em;font-variant-numeric:tabular-nums}
td.dep small{font-weight:400;color:var(--ink2)}
tr.off td{color:var(--ink2)}
tr.answer td{color:var(--blue)}
.foot{font-size:.75rem;color:var(--ink2);margin:10px 0 0}
button{margin:12px 0 0;font:inherit;font-size:.9375rem;color:var(--blue);background:none;border:1px solid var(--rule);border-radius:999px;padding:6px 14px;cursor:pointer}
button:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
`;

// Plain ES2017, no imports: hosts load this page from a string into a sandboxed frame.
const JS = `
(function(){
  var nextId=1, pending={}, link=null;
  function post(m){ window.parent.postMessage(m,"*"); }
  function request(method,params){ var id=nextId++; post({jsonrpc:"2.0",id:id,method:method,params:params});
    return new Promise(function(res,rej){ pending[id]={res:res,rej:rej}; }); }
  function notify(method,params){ post({jsonrpc:"2.0",method:method,params:params}); }
  function el(tag,cls,text){ var e=document.createElement(tag); if(cls) e.className=cls; if(text!=null) e.textContent=text; return e; }
  function theme(ctx){ if(ctx&&(ctx.theme==="light"||ctx.theme==="dark")) document.documentElement.setAttribute("data-theme",ctx.theme); }
  function size(){ var r=document.documentElement.getBoundingClientRect(); notify("ui/notifications/size-changed",{width:Math.ceil(r.width),height:Math.ceil(r.height)}); }
  function setLang(l){ if(typeof l==="string"&&/^[a-z]{2}(-[A-Za-z]+)?$/.test(l)) document.documentElement.lang=l; }
  function fail(result){
    var text=(result&&result.content||[]).filter(function(c){ return c&&c.type==="text"&&typeof c.text==="string"; })
      .map(function(c){ return c.text; }).join("\\n");
    if(!text) return;
    var m=document.getElementById("app"); m.textContent=""; m.appendChild(el("p","detail",text)); size();
  }
  function draw(r){
    if(!r||typeof r.headline!=="string") return false;
    setLang(r.lang);
    var m=document.getElementById("app"); m.textContent="";
    m.appendChild(el("p","route",r.route));
    var h=el("h1",null,r.headline); h.setAttribute("aria-hidden","true"); m.appendChild(h);
    m.appendChild(el("p","vh",r.spoken));
    var d=el("p","detail",r.detail); d.setAttribute("aria-hidden","true"); m.appendChild(d);
    if(r.next){ var n=el("p","next",r.next); n.setAttribute("aria-hidden","true"); m.appendChild(n); }
    (r.notes||[]).forEach(function(t){ var x=el("p","note",t); x.setAttribute("aria-hidden","true"); m.appendChild(x); });
    if(r.zoneNote){ var z=el("p","note",r.zoneNote); z.setAttribute("aria-hidden","true"); m.appendChild(z); }
    (r.notices||[]).forEach(function(n){ var b=el("div","notice"); b.setAttribute("role","note"); b.appendChild(el("b",null,n.label)); b.appendChild(document.createTextNode(n.header));
      if(n.description) b.appendChild(el("p","desc",n.description)); m.appendChild(b); });
    if(r.rows&&r.rows.length){ var t=el("table"); var tb=el("tbody");
      r.rows.forEach(function(row){ var tr=el("tr",row.isAnswer?"answer":(row.kind==="catchable"?"":"off"));
        var dep=el("td","dep",row.departs); if(row.day){ dep.appendChild(document.createTextNode(" ")); dep.appendChild(el("small",null,row.day)); }
        tr.appendChild(dep); tr.appendChild(el("td",null,[row.status,row.arrival,row.estimate].filter(Boolean).join(" \\u00b7 ")));
        tr.setAttribute("aria-label",row.spoken); tb.appendChild(tr); });
      t.appendChild(tb); m.appendChild(t); }
    if(r.source==="bundled") m.appendChild(el("p","foot",${OFFLINE}));
    if(r.footnote&&r.footnote.length) m.appendChild(el("p","foot",r.footnote.join(" \\u00b7 ")));
    link=typeof r.link==="string"&&r.link.indexOf("https://whenboat.app/")===0?r.link:null;
    if(link){ var b=el("button",null,"whenboat.app"); b.type="button";
      b.addEventListener("click",function(){ request("ui/open-link",{url:link}).catch(function(){ window.open(link,"_blank","noopener"); }); });
      m.appendChild(b); }
    size(); return true;
  }
  window.addEventListener("message",function(e){
    if(e.source!==window.parent) return;
    var m=e.data; if(!m||m.jsonrpc!=="2.0") return;
    if(m.id!=null&&pending[m.id]&&(("result" in m)||("error" in m))){ var p=pending[m.id]; delete pending[m.id]; if(m.error) p.rej(m.error); else p.res(m.result); return; }
    if(m.method==="ui/notifications/tool-input"){ setLang(m.params&&m.params.arguments&&m.params.arguments.lang); }
    else if(m.method==="ui/notifications/tool-result"){ if(!draw(m.params&&m.params.structuredContent)) fail(m.params); }
    else if(m.method==="ui/notifications/host-context-changed"){ theme(m.params); }
    else if(m.method==="ui/resource-teardown"&&m.id!=null){ post({jsonrpc:"2.0",id:m.id,result:{}}); }
  });
  request("ui/initialize",{protocolVersion:"${UI_PROTOCOL_VERSION}",appInfo:{name:"whenboat",version:"1"},appCapabilities:{}})
    .then(function(res){ theme(res&&res.hostContext); notify("ui/notifications/initialized",{}); size(); })
    .catch(function(){});
})();
`;

export const UI_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>WhenBoat</title><style>${CSS}</style></head>
<body><main id="app" aria-live="polite"></main><script>${JS}</script></body></html>`;
