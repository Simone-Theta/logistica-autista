"use strict";
/* Codice condiviso da tutte le pagine. Espone solo l'oggetto SBX (niente altre variabili globali,
per non entrare in conflitto con gli script originali dei moduli). */
const SBX = (() => {
const sb = supabase.createClient(window.CONFIG.SUPABASE_URL, window.CONFIG.SUPABASE_ANON_KEY);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const oggi = () => new Date().toLocaleDateString("en-CA");
const fmtD = d => d ? d.split("-").reverse().join("/") : "";
const fmtData = d => d ? new Date(d + "T12:00:00").toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" }) : "";
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
async function requireLogin() {
const { data: { session } } = await sb.auth.getSession();
if (!session) {
const next = location.pathname.split("/").pop() + location.search;
location.href = "index.html?next=" + encodeURIComponent(next);
return null;
}
let r=null; try{const {data}=await sb.from("profiles").select("ruolo").eq("id",session.user.id).maybeSingle(); r=data&&data.ruolo;}catch(_){}
window.__ruolo=r;
if(r!=="magazziniere"&&!/autista\.html$/.test(location.pathname)){ location.replace("autista.html"); return null; }
return session;
}
const PAGINE = [["index.html", "Home", "home"], ["Cartellini_Mod0704.html", "Cartellino prodotto", "pf"],
["Identificazione_Materiale_Mod0702.html", "Materia prima", "mp"], ["storico.html", "Storico", "storico"],
["viaggi.html", "Viaggi", "viaggi"], ["rubrica.html", "Rubrica", "rubrica"], ["autista.html", "Autista", "autista"]];
function nav(attiva, email) {
const st = document.createElement("style");
st.textContent = `#gnav{position:fixed;top:0;left:0;right:0;height:42px;background:#1f4e79;color:#fff;display:flex;align-items:center;gap:4px;padding:0 10px;z-index:9999;font:14px system-ui,Segoe UI,Arial,sans-serif;overflow-x:auto;white-space:nowrap}
#gnav a{color:#dbe7f3;text-decoration:none;padding:6px 11px;border-radius:7px}#gnav a:hover{background:#2c6396}#gnav a.on{background:#fff;color:#1f4e79;font-weight:600}
#gnav .sp{flex:1}#gnav span{color:#a9c3dc;font-size:12px;margin:0 6px}#gnav button{background:transparent;border:1px solid #ffffff66;color:#fff;border-radius:7px;padding:4px 10px;cursor:pointer;font:inherit}
body{padding-top:42px!important}.app{height:calc(100vh - 42px)!important}
#gtoast{position:fixed;right:16px;bottom:16px;background:#1b2330;color:#fff;padding:10px 16px;border-radius:10px;z-index:10000;font:14px system-ui,Arial,sans-serif;opacity:0;transition:opacity .25s;pointer-events:none}
@media print{#gnav,#gtoast{display:none!important}body{padding-top:0!important}}`;
document.head.appendChild(st);
const n = document.createElement("div"); n.id = "gnav";
n.innerHTML = PAGINE.filter(p => window.__ruolo === "magazziniere" || p[2] === "autista").map(([h, t, k]) => `<a href="${h}" class="${k === attiva ? "on" : ""}">${t}</a>`).join("") +
`<div class="sp"></div><span>${esc(email || "")}</span><button id="gesci">Esci</button>`;
document.body.prepend(n);
n.querySelector("#gesci").onclick = async () => { await sb.auth.signOut(); location.href = "index.html"; };
}
let tt;
function toast(msg) {
let t = document.getElementById("gtoast");
if (!t) { t = document.createElement("div"); t.id = "gtoast"; document.body.appendChild(t); }
t.textContent = msg; t.style.opacity = 1; clearTimeout(tt); tt = setTimeout(() => t.style.opacity = 0, 2500);
}
// Legge tutte le righe di una query (PostgREST ne restituisce al massimo 1000 per volta)
async function fetchAll(make) {
let out = [], from = 0;
for (;;) {
const { data, error } = await make().range(from, from + 999);
if (error) throw error;
out = out.concat(data); if (data.length < 1000) return out; from += 1000;
}
}
async function loadAnagrafica(tipo) {
const rows = await fetchAll(() => sb.from("anagrafica").select("codice,descrizione,cliente,extra").eq("tipo", tipo).order("codice"));
return rows.map(r => [r.codice, r.descrizione, r.cliente, r.extra]);
}
// rows: [[codice, descrizione, cliente, extra], ...]  -> sostituisce l'anagrafica del tipo
async function syncAnagrafica(tipo, rows) {
const m = new Map(); rows.forEach(r => m.set(r[0], { tipo, codice: r[0], descrizione: r[1] || "", cliente: r[2] || "", extra: r[3] || "" }));
const list = [...m.values()];
let e = (await sb.from("anagrafica").delete().eq("tipo", tipo)).error; if (e) throw e;
for (let i = 0; i < list.length; i += 500) { e = (await sb.from("anagrafica").insert(list.slice(i, i + 500))).error; if (e) throw e; }
}
async function saveCartellino(id, f) {
f.updated_at = new Date().toISOString();
if (id) { const { error } = await sb.from("cartellini").update(f).eq("id", id); if (error) throw error; return id; }
const { data, error } = await sb.from("cartellini").insert(f).select("id").single();
if (error) throw error; return data.id;
}
// Link Google Maps: l'ultima tappa e' la destinazione, le altre sono tappe intermedie
function mapsUrl(tappe) {
const l = tappe.map(t => (t.indirizzo || t.cliente || "").trim()).filter(Boolean);
if (!l.length) return null;
const enc = encodeURIComponent;
let u = "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + enc(l[l.length - 1]);
if (l.length > 1) u += "&waypoints=" + l.slice(0, -1).map(enc).join("%7C");
return u;
}
return { sb, esc, oggi, fmtD, fmtData, requireLogin, nav, toast, fetchAll, loadAnagrafica, syncAnagrafica, saveCartellino, mapsUrl };
})();
