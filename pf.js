"use strict";
/* Collega il Mod.0704 (Cartellino prodotto lavorato) al database: anagrafica condivisa + salvataggio nello storico.
Viene caricato DOPO lo script originale della pagina, di cui usa le variabili globali. */
(async () => {
const session = await SBX.requireLogin(); if (!session) return;
SBX.nav("pf", session.user.email);
const sb = SBX.sb, par = new URLSearchParams(location.search);
let currentId = null, chain = Promise.resolve();
/* ---- barra di stato + pulsante Salva ---- */
const stato = document.createElement("div");
stato.id = "sbStato"; stato.style.cssText = "font-size:12px;padding:6px 10px;border-radius:7px;background:#eef4ff;color:#1f4e79;margin:0 0 10px";
document.querySelector(".panel .sub").after(stato);
const bSave = document.createElement("button");
bSave.id = "bSave"; bSave.textContent = "Salva nello storico";
document.querySelector(".btns").prepend(bSave);
const setStato = (t, ok) => { stato.textContent = t; stato.style.background = ok ? "#e6f6ea" : "#eef4ff"; stato.style.color = ok ? "#1d6b34" : "#1f4e79"; };
setStato("Nuovo cartellino – si salva da solo quando scarichi il PDF o stampi.");
/* ---- salvataggio ---- */
async function doSave(silenzioso) {
const v = readForm();
if (!(v.codice || "").trim() && !(v.nome || "").trim()) { if (!silenzioso) SBX.toast("Compila almeno il codice o il nome articolo"); return null; }
const [tc, tp] = totals(v);
const f = {
tipo: "PF", cliente: (v.cliente || "").trim(), codice: (v.codice || "").trim(), nome: (v.nome || "").trim(),
ordine: (v.ordine || "").trim(), commessa: (v.commessa || "").trim(), lotto: (v.lotto || "").trim(),
colli: Math.round(num(tc)) || null, pezzi: Math.round(num(tp) || num(v.qta)) || null,
dcons: v.dcons || null, data: v.data || null, dati: v
};
try {
const nuovo = !currentId;
currentId = await SBX.saveCartellino(currentId, f);
if (f.cliente) await sb.from("clienti").upsert({ nome: f.cliente.toUpperCase() }, { onConflict: "nome", ignoreDuplicates: true });
setStato(nuovo ? "✔ Salvato nello storico." : "✔ Cartellino salvato nello storico (aggiornato).", true);
if (!silenzioso) SBX.toast("Salvato nello storico");
return currentId;
} catch (e) { setStato("⚠ Non salvato: " + e.message); SBX.toast("Errore nel salvataggio: " + e.message); return null; }
}
const salva = s => (chain = chain.then(() => doSave(s)));
bSave.onclick = () => salva(false);
// PDF e stampa salvano in automatico (listener in cattura: parte prima dell'handler originale)
["bPdf", "bPrint"].forEach(id => el(id).addEventListener("click", () => salva(true), true));
/* ---- un nuovo cartellino = nuova riga nello storico ---- */
const reset = () => { currentId = null; setStato("Nuovo cartellino – si salva da solo quando scarichi il PDF o stampi."); };
el("bNew").addEventListener("click", reset, true);
const toggleOrig = window.toggle;
window.toggle = function (code) { reset(); return toggleOrig.apply(this, arguments); };
/* ---- anagrafica condivisa ---- */
try {
const rows = await SBX.loadAnagrafica("PF");
if (rows.length) { ANAG = rows; ANAG_SRC = "database condiviso (" + rows.length + " articoli)"; indexAnag(); renderResults(); }
else if (ANAG.length) { await SBX.syncAnagrafica("PF", ANAG); SBX.toast("Anagrafica iniziale caricata nel database"); }
} catch (e) { SBX.toast("Anagrafica dal database non disponibile: " + e.message); }
const fL = el("fLoad"), origLoad = fL.onchange;
fL.onchange = async e => {
const prima = ANAG;
await origLoad.call(fL, e);
if (ANAG !== prima) {
try { SBX.toast("Salvo l'anagrafica nel database…"); await SBX.syncAnagrafica("PF", ANAG); ANAG_SRC = "database condiviso (" + ANAG.length + " articoli)"; indexAnag(); SBX.toast("Anagrafica aggiornata per tutti"); }
catch (err) { alert("Anagrafica letta ma non salvata nel database: " + err.message); }
}
};
/* ---- apertura / duplicazione dallo storico ---- */
const idModifica = par.get("id"), idCopia = par.get("copy");
if (idModifica || idCopia) {
const { data, error } = await sb.from("cartellini").select("*").eq("id", idModifica || idCopia).single();
if (error) { SBX.toast("Cartellino non trovato"); return; }
const o = Object.assign({}, BLANK, data.dati);
if (idCopia) { o.data = today(); o.dcons = ""; }
items = [o]; sel = 0; refreshAll();
if (idModifica) {
currentId = data.id;
const st = data.stato === "da_consegnare" ? "" : " (" + data.stato.replace("_", " ") + ")";
setStato("Modifica di un cartellino già salvato" + st + " – premi «Salva» per aggiornarlo.");
} else setStato("Copia di un cartellino: al salvataggio diventa una nuova riga dello storico.");
}
})();
