"use strict";
/* Collega il Mod.0702 (Identificazione materiale / materie prime) al database. Solo storico, non entra nei viaggi. */
(async () => {
const session = await SBX.requireLogin(); if (!session) return;
SBX.nav("mp", session.user.email);
const sb = SBX.sb, par = new URLSearchParams(location.search);
let currentId = null, chain = Promise.resolve();
const stato = document.createElement("div");
stato.style.cssText = "font-size:12px;padding:6px 10px;border-radius:7px;background:#eef4ff;color:#1f4e79;margin:0 0 10px";
document.querySelector(".panel h1").after(stato);
const bSave = document.createElement("button");
bSave.id = "bSave"; bSave.textContent = "Salva nello storico";
document.querySelector(".btns").prepend(bSave);
const setStato = (t, ok) => { stato.textContent = t; stato.style.background = ok ? "#e6f6ea" : "#eef4ff"; stato.style.color = ok ? "#1d6b34" : "#1f4e79"; };
const MSG0 = "Nuova etichetta – si salva da sola quando scarichi il PDF o stampi.";
setStato(MSG0);
async function doSave(silenzioso) {
const x = readForm();
if (!(x.codint || "").trim() && !(x.materiale || "").trim()) { if (!silenzioso) SBX.toast("Compila almeno il codice interno o il materiale"); return null; }
const colli = ["n0", "n1", "n2"].reduce((s, k) => s + (parseFloat(String(x[k] || "").replace(",", ".")) || 0), 0);
const f = {
tipo: "MP", cliente: (x.cliente || "").trim(), codice: (x.codint || "").trim(), nome: (x.materiale || "").trim(),
ordine: "", commessa: (x.commessa || "").trim(), lotto: (x.lotto || "").trim(),
colli: Math.round(colli) || null, pezzi: null, dcons: null, data: x.d0 || null, dati: x
};
try {
const nuovo = !currentId;
currentId = await SBX.saveCartellino(currentId, f);
setStato(nuovo ? "✔ Salvata nello storico." : "✔ Etichetta salvata nello storico (aggiornata).", true);
if (!silenzioso) SBX.toast("Salvata nello storico");
return currentId;
} catch (e) { setStato("⚠ Non salvata: " + e.message); SBX.toast("Errore nel salvataggio: " + e.message); return null; }
}
const salva = s => (chain = chain.then(() => doSave(s)));
bSave.onclick = () => salva(false);
["bPdf", "bPrint"].forEach(id => el(id).addEventListener("click", () => salva(true), true));
const reset = () => { currentId = null; setStato(MSG0); };
el("bNew").addEventListener("click", reset, true);
const pickOrig = window.pick;
window.pick = function (code) { reset(); return pickOrig.apply(this, arguments); };
try {
const rows = await SBX.loadAnagrafica("MP");
if (rows.length) { ANAG = rows; ANAG_SRC = "database condiviso (" + rows.length + " materie prime)"; indexAnag(); renderResults(); }
else if (ANAG.length) { await SBX.syncAnagrafica("MP", ANAG); SBX.toast("Anagrafica iniziale caricata nel database"); }
} catch (e) { SBX.toast("Anagrafica dal database non disponibile: " + e.message); }
const fL = el("fLoad"), origLoad = fL.onchange;
fL.onchange = async e => {
const prima = ANAG;
await origLoad.call(fL, e);
if (ANAG !== prima) {
try { SBX.toast("Salvo l'anagrafica nel database…"); await SBX.syncAnagrafica("MP", ANAG); ANAG_SRC = "database condiviso (" + ANAG.length + " materie prime)"; indexAnag(); SBX.toast("Anagrafica aggiornata per tutti"); }
catch (err) { alert("Anagrafica letta ma non salvata nel database: " + err.message); }
}
};
const idModifica = par.get("id"), idCopia = par.get("copy");
if (idModifica || idCopia) {
const { data, error } = await sb.from("cartellini").select("*").eq("id", idModifica || idCopia).single();
if (error) { SBX.toast("Etichetta non trovata"); return; }
v = Object.assign({}, BLANK, data.dati);
if (idCopia) v.d0 = today();
refresh();
if (idModifica) { currentId = data.id; setStato("Modifica di un'etichetta già salvata – premi «Salva» per aggiornarla."); }
else setStato("Copia di un'etichetta: al salvataggio diventa una nuova riga dello storico.");
}
})();
