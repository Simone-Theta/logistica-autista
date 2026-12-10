"use strict";
/* ---------- Funzioni pure (testabili) ---------- */

// Etichette tipiche di un DDT: servono a capire dove finisce un blocco di testo
const ETICHETTE_FINE = /^(destinatario|spett\.?(le|abile)?|destinazione|luogo di destinazione|luogo di consegna|mittente|vettore|causale|note|annotazioni|osservazioni|data|ora|pagamento|banca|descrizione|cod\.?|codice|aspetto|porto|trasporto|peso|n\.?\s*colli|colli|quantit|u\.?m\.?|documento|d\.?d\.?t|numero|pagina|rif\.?|ord\.?|cliente|p\.?\s*iva|partita|c\.?f\.?|agente|resa|firma|totale|sede)\b/i;
const RE_DEST = /^(destinatario( merce)?|spett\.?(le|abile)?)\s*:?\s*/i;
const RE_LUOGO = /^(luogo di destinazione|luogo di consegna|destinazione( se diversa dal destinatario)?( della merce)?)\s*:?\s*/i;
const RE_NOTE = /^(note|annotazioni|osservazioni)\s*:?\s*/i;

// items: [{str, x, y, w}] con y crescente verso l'alto (come nei PDF).
// Restituisce righe dall'alto in basso, ognuna divisa in "segmenti" (colonne separate da spazio ampio).
function costruisciRighe(items) {
  const v = items.filter(i => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const righe = [];
  for (const it of v) {
    let r = righe[righe.length - 1];
    if (!r || Math.abs(r.y - it.y) > 3) { r = { y: it.y, items: [] }; righe.push(r); }
    r.items.push(it);
  }
  return righe.map(r => {
    const segs = []; let fine = null;
    for (const it of r.items.sort((a, b) => a.x - b.x)) {
      const s = segs[segs.length - 1], t = it.str.trim();
      if (s && it.x - fine <= 12) s.t += (it.x - fine > 0.5 ? " " : "") + t;
      else segs.push({ t, x: it.x });
      fine = it.x + it.w;
    }
    return { y: r.y, segs };
  });
}

// Testo che sta sotto/accanto a un'etichetta, nella stessa colonna (x >= x dell'etichetta)
function blocco(righe, li, seg, re, maxRighe = 5, maxGap = 30) {
  const x0 = seg.x - 8, out = [];
  const resto = seg.t.replace(re, "").trim();
  if (resto) out.push(resto);
  let ultimaY = righe[li].y;
  for (let k = li + 1; k < righe.length && out.length < maxRighe; k++) {
    if (ultimaY - righe[k].y > maxGap) break;
    const s = righe[k].segs.filter(x => x.x >= x0);
    if (!s.length) continue;
    const t = s.map(x => x.t).join(" ");
    if (ETICHETTE_FINE.test(t)) break;
    out.push(t); ultimaY = righe[k].y;
  }
  return out;
}

// Valore scritto nella riga sotto a un'etichetta, nella colonna piu' vicina
function valoreSotto(righe, li, seg, filtro, raggio = 80) {
  for (let k = li + 1; k < righe.length && k <= li + 2; k++) {
    const c = righe[k].segs.filter(x => filtro(x.t) && Math.abs(x.x - seg.x) <= raggio)
      .sort((a, b) => Math.abs(a.x - seg.x) - Math.abs(b.x - seg.x));
    if (c.length) return c[0].t;
  }
  return "";
}

function trova(righe, re) {
  for (let i = 0; i < righe.length; i++) {
    const seg = righe[i].segs.find(s => re.test(s.t));
    if (seg) return { li: i, seg };
  }
  return null;
}

// Riceve le righe (da costruisciRighe), restituisce {ddt_numero, destinatario, indirizzo, note}
function parseDDT(righe) {
  let ddt_numero = "", destinatario = "", indirizzo = "", note = "", colli = "";

  const n = trova(righe, /^numero\s*:?$/i);
  if (n) ddt_numero = valoreSotto(righe, n.li, n.seg, t => /^[A-Z0-9][A-Z0-9\/\-.]*$/i.test(t), 60);
  if (!ddt_numero) {
    const m = righe.map(r => r.segs.map(s => s.t).join(" ")).join("\n")
      .match(/(?:documento di trasporto|d\.?\s?d\.?\s?t\.?)[^\n\d]{0,25}n[\u00b0o.\s]*:?\s*(\d[\w\/\-.]*)/i);
    if (m) ddt_numero = m[1];
  }

  const c = trova(righe, /^n\.?\s*colli\s*:?$/i);
  if (c) colli = valoreSotto(righe, c.li, c.seg, t => /^\d+$/.test(t), 80);

  const d = trova(righe, RE_DEST);
  if (d) {
    const b = blocco(righe, d.li, d.seg, RE_DEST);
    destinatario = b[0] || ""; indirizzo = b.slice(1).join(", ");
  }
  // Se il DDT indica una destinazione diversa dal destinatario, vince quella
  const l = trova(righe, RE_LUOGO);
  if (l) {
    let b = blocco(righe, l.li, l.seg, RE_LUOGO, 4);
    if (b.length > 1 && !/\d/.test(b[0])) b = b.slice(1); // prima riga = ragione sociale
    if (b.length) indirizzo = b.join(", ");
  }
  const nt = trova(righe, RE_NOTE);
  const noteDdt = nt ? blocco(righe, nt.li, nt.seg, RE_NOTE, 3).join(" ") : "";
  note = [colli ? "Colli: " + colli : "", noteDdt].filter(Boolean).join(" \u00b7 ");
  return { ddt_numero, destinatario, indirizzo, note };
}

// Link Google Maps con tutte le tappe: l'ultima e' la destinazione, le altre sono tappe intermedie
function mapsUrl(tappe) {
  const luoghi = tappe.map(t => (t.indirizzo || t.destinatario || "").trim()).filter(Boolean);
  if (!luoghi.length) return null;
  const enc = encodeURIComponent;
  const dest = luoghi[luoghi.length - 1];
  const via = luoghi.slice(0, -1);
  let url = "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + enc(dest);
  if (via.length) url += "&waypoints=" + via.map(enc).join("%7C");
  return url;
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const oggi = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in ora locale
const fmtData = d => new Date(d + "T12:00:00").toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });

if (typeof module !== "undefined") module.exports = { parseDDT, mapsUrl, costruisciRighe };

/* ---------- App (solo nel browser) ---------- */
if (typeof document !== "undefined") (function () {
  const $app = document.getElementById("app");
  const sb = supabase.createClient(window.CONFIG.SUPABASE_URL, window.CONFIG.SUPABASE_ANON_KEY);
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  let ruolo = null, vista = null, data = oggi(), giro = null, tappe = [], canale = null, msg = "";

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

  document.getElementById("btn-esci").onclick = async () => { await sb.auth.signOut(); location.reload(); };

  /* ----- Avvio e login ----- */
  async function avvio() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return vistaLogin();
    document.getElementById("utente").textContent = session.user.email;
    document.getElementById("btn-esci").classList.remove("hide");
    const { data: p, error } = await sb.from("profiles").select("ruolo").maybeSingle();
    if (error || !p) { $app.innerHTML = `<div class="card">Utente senza ruolo assegnato. Contatta l'amministratore.</div>`; return; }
    ruolo = p.ruolo;
    vista = ruolo;
    if (ruolo === "magazziniere") { // accesso unico: puo' passare dalla vista magazziniere a quella autista
      try { vista = localStorage.getItem("vista") === "autista" ? "autista" : "magazziniere"; } catch (e) {}
      const bv = document.getElementById("btn-vista");
      bv.classList.remove("hide");
      bv.onclick = async () => {
        vista = vista === "autista" ? "magazziniere" : "autista";
        try { localStorage.setItem("vista", vista); } catch (e) {}
        data = oggi(); await caricaGiro(); render();
      };
    }
    await caricaGiro();
    iscriviRealtime();
    render();
  }

  function vistaLogin() {
    $app.innerHTML = `<div class="card" style="max-width:380px;margin:40px auto">
      <h2 style="margin-top:0">Accedi</h2>
      <label>Email</label><input id="em" type="email" autocomplete="username">
      <label>Password</label><input id="pw" type="password" autocomplete="current-password">
      <p class="err" id="er"></p>
      <button class="pri" id="go" style="width:100%">Entra</button></div>`;
    const entra = async () => {
      const { error } = await sb.auth.signInWithPassword({ email: $("em").value.trim(), password: $("pw").value });
      if (error) $("er").textContent = "Email o password non corrette."; else avvio();
    };
    $("go").onclick = entra;
    $("pw").onkeydown = e => { if (e.key === "Enter") entra(); };
  }
  const $ = id => document.getElementById(id);

  /* ----- Dati ----- */
  async function caricaGiro() {
    if (vista === "magazziniere") {
      const r = await sb.from("giri").select("*").eq("data", data).maybeSingle();
      giro = r.data;
    } else {
      // L'autista vede il primo giro pubblicato da oggi in poi (o quello scelto)
      let q = sb.from("giri").select("*").eq("pubblicato", true).gte("data", data).order("data").limit(1);
      const r = await q;
      giro = r.data && r.data[0] || null;
      if (giro) data = giro.data;
    }
    if (giro) {
      const r = await sb.from("tappe").select("*").eq("giro_id", giro.id).order("ordine");
      tappe = r.data || [];
    } else tappe = [];
  }

  function iscriviRealtime() {
    if (canale) sb.removeChannel(canale);
    canale = sb.channel("giro")
      .on("postgres_changes", { event: "*", schema: "public", table: "tappe" }, ricarica)
      .on("postgres_changes", { event: "*", schema: "public", table: "giri" }, ricarica)
      .subscribe();
  }
  let timer;
  function ricarica() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const a = document.activeElement;
      if (a && /INPUT|TEXTAREA/.test(a.tagName) && $app.contains(a)) return; // non disturbare chi sta scrivendo
      await caricaGiro(); render();
    }, 250);
  }

  async function assicuraGiro() {
    if (giro) return giro;
    const { data: g, error } = await sb.from("giri").insert({ data }).select().single();
    if (error) { alert("Errore: " + error.message); throw error; }
    giro = g; return g;
  }

  function render() {
    document.getElementById("titolo").textContent = vista === "magazziniere" ? "Giro di consegne" : "Le mie consegne";
    document.getElementById("btn-vista").textContent = vista === "magazziniere" ? "Vista autista" : "Vista magazziniere";
    vista === "magazziniere" ? vistaMagazziniere() : vistaAutista();
  }

  /* ----- Vista magazziniere ----- */
  function vistaMagazziniere() {
    const fatte = tappe.filter(t => t.stato === "consegnato").length;
    $app.innerHTML = `
      <div class="card">
        <div class="row">
          <div><label style="margin:0">Giorno del giro</label><input type="date" id="dt" value="${data}" style="width:auto"></div>
          <div class="grow"></div>
          ${giro ? `<span class="badge ${giro.pubblicato ? "b-pub" : "b-bozza"}">${giro.pubblicato ? "Pubblicato" : "Bozza"}</span>` : `<span class="muted">Nessun giro</span>`}
        </div>
        <p class="muted" style="margin:8px 0 0">${fmtData(data)}${tappe.length ? ` · consegnate ${fatte} di ${tappe.length}` : ""}</p>
      </div>
      <div class="card">
        <div class="row">
          <label class="pri" style="margin:0;padding:12px 16px;border-radius:10px;background:var(--blu);color:#fff;font-weight:600;cursor:pointer;font-size:14px">
            Carica DDT (PDF)<input type="file" id="pdf" accept="application/pdf" multiple class="hide"></label>
          <button class="sec" id="man">+ Tappa manuale</button>
          <div class="grow"></div>
          ${giro ? `<button class="pri" id="pub" ${!tappe.length ? "disabled" : ""}>${giro.pubblicato ? "Ritira (torna bozza)" : "Pubblica giro"}</button>` : ""}
        </div>
        <p class="muted" id="msg">${esc(msg)}</p>
        <p class="muted">L'ordine delle tappe lo decidi tu con le frecce. Controlla sempre i dati letti dal PDF prima di pubblicare.</p>
      </div>
      <div id="lista">${tappe.map(cardMag).join("") || `<p class="muted">Nessuna tappa. Carica i DDT scaricati dal gestionale.</p>`}</div>`;

    $("dt").onchange = async e => { data = e.target.value || oggi(); await caricaGiro(); render(); };
    $("pdf").onchange = caricaPdf;
    $("man").onclick = () => aggiungiTappe([{ destinatario: "", indirizzo: "", note: "", ddt_numero: "" }]);
    if ($("pub")) $("pub").onclick = async () => {
      await sb.from("giri").update({ pubblicato: !giro.pubblicato }).eq("id", giro.id);
      await caricaGiro(); render();
    };
    $app.querySelectorAll("[data-campo]").forEach(el => el.onchange = async () => {
      await sb.from("tappe").update({ [el.dataset.campo]: el.value }).eq("id", el.dataset.id);
    });
    $app.querySelectorAll("[data-su]").forEach(b => b.onclick = () => sposta(b.dataset.su, -1));
    $app.querySelectorAll("[data-giu]").forEach(b => b.onclick = () => sposta(b.dataset.giu, +1));
    $app.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
      if (!confirm("Eliminare questa tappa?")) return;
      await sb.from("tappe").delete().eq("id", b.dataset.del); await caricaGiro(); render();
    });
  }

  function cardMag(t, i) {
    const f = t.stato === "consegnato";
    return `<div class="card ${f ? "done" : ""}">
      <div class="row"><span class="num">${i + 1}</span>
        <strong class="grow">${t.ddt_numero ? "DDT " + esc(t.ddt_numero) : "Tappa"}</strong>
        <span class="badge ${f ? "b-ok" : "b-da"}">${f ? "Consegnato " + new Date(t.consegnato_at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : "Da consegnare"}</span>
        <button class="ico" data-su="${t.id}" ${i === 0 ? "disabled" : ""} title="Sposta su">▲</button>
        <button class="ico" data-giu="${t.id}" ${i === tappe.length - 1 ? "disabled" : ""} title="Sposta giù">▼</button>
        <button class="ico" data-del="${t.id}" title="Elimina">🗑</button></div>
      <label>Destinatario</label><input data-id="${t.id}" data-campo="destinatario" value="${esc(t.destinatario)}">
      <label>Indirizzo di consegna</label><input data-id="${t.id}" data-campo="indirizzo" value="${esc(t.indirizzo)}">
      <label>Note per l'autista</label><textarea rows="2" data-id="${t.id}" data-campo="note">${esc(t.note)}</textarea>
    </div>`;
  }

  async function sposta(id, d) {
    const i = tappe.findIndex(t => t.id === id), j = i + d;
    if (j < 0 || j >= tappe.length) return;
    [tappe[i], tappe[j]] = [tappe[j], tappe[i]];
    await Promise.all(tappe.map((t, k) => t.ordine === k ? null : sb.from("tappe").update({ ordine: k }).eq("id", t.id)));
    await caricaGiro(); render();
  }

  async function aggiungiTappe(nuove) {
    const g = await assicuraGiro();
    const base = tappe.length;
    const righe = nuove.map((t, k) => ({ giro_id: g.id, ordine: base + k, ...t }));
    const { error } = await sb.from("tappe").insert(righe);
    if (error) alert("Errore: " + error.message);
    await caricaGiro(); render();
  }

  async function caricaPdf(e) {
    const files = [...e.target.files]; if (!files.length) return;
    const nuove = [], falliti = [];
    for (const f of files) {
      $("msg").textContent = `Leggo ${f.name}…`;
      try { nuove.push(parseDDT(await righeDaPdf(f))); } catch (err) { falliti.push(f.name); }
    }
    if (nuove.length) await aggiungiTappe(nuove);
    msg = `Lette ${nuove.length} bolle.` + (falliti.length ? ` Non riuscito: ${falliti.join(", ")}.` : "") +
      (nuove.some(t => !t.destinatario || !t.indirizzo) ? " Alcuni dati mancano: completali a mano." : "");
    $("msg").textContent = msg;
  }

  // Legge un PDF digitale e restituisce le righe con le posizioni delle parole
  async function righeDaPdf(file) {
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const items = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const tc = await (await pdf.getPage(p)).getTextContent();
      for (const it of tc.items) items.push({ str: it.str, x: it.transform[4], y: it.transform[5] - (p - 1) * 100000, w: it.width });
    }
    return costruisciRighe(items);
  }

  /* ----- Vista autista ----- */
  function vistaAutista() {
    if (!giro) {
      $app.innerHTML = `<div class="card"><h2 style="margin-top:0">Nessun giro pubblicato</h2>
        <p class="muted">Quando il magazziniere pubblica il giro lo trovi qui.</p>
        <button class="pri" id="agg">Aggiorna</button></div>`;
      $("agg").onclick = async () => { await caricaGiro(); render(); }; return;
    }
    const da = tappe.filter(t => t.stato !== "consegnato"), fatte = tappe.filter(t => t.stato === "consegnato");
    const url = mapsUrl(da);
    $app.innerHTML = `
      <div class="card"><div class="row"><div class="grow"><strong>${fmtData(giro.data)}</strong>
        <div class="muted">${fatte.length} consegnate · ${da.length} da fare</div></div>
        <button class="sec" id="agg">Aggiorna</button></div>
        ${url ? `<a href="${url}" target="_blank" rel="noopener"><button class="pri" style="width:100%;margin-top:12px;font-size:17px">🗺 Apri il giro in Google Maps</button></a>` : ""}
      </div>
      ${da.length ? da.map((t, i) => `<div class="card tappa-d"><div class="row"><span class="num">${i + 1}</span>
          <div class="grow"><h3>${esc(t.destinatario) || "(senza nome)"}</h3>
          <p>${esc(t.indirizzo)}</p>${t.ddt_numero ? `<p class="muted">DDT ${esc(t.ddt_numero)}</p>` : ""}</div></div>
          ${t.note ? `<div class="nota">${esc(t.note)}</div>` : ""}
          <div class="row" style="margin-top:10px">
            <a class="grow" target="_blank" rel="noopener" href="${mapsUrl([t]) || "#"}"><button class="sec" style="width:100%">Naviga qui</button></a>
            <button class="ok grow" data-ok="${t.id}">✔ Consegnato</button></div></div>`).join("")
        : `<div class="card"><h2 style="margin:0">Giro completato 🎉</h2></div>`}
      ${fatte.length ? `<details class="card"><summary>Consegnate (${fatte.length})</summary>${fatte.map(t => `
        <div class="row done" style="margin-top:10px"><span class="num">✔</span><div class="grow"><strong>${esc(t.destinatario)}</strong>
        <div class="muted">${esc(t.indirizzo)}</div></div><button class="ico" data-undo="${t.id}">Annulla</button></div>`).join("")}</details>` : ""}`;

    $("agg").onclick = async () => { await caricaGiro(); render(); };
    $app.querySelectorAll("[data-ok]").forEach(b => b.onclick = () => imposta(b.dataset.ok, true, b));
    $app.querySelectorAll("[data-undo]").forEach(b => b.onclick = () => imposta(b.dataset.undo, false, b));
  }

  async function imposta(id, consegnato, btn) {
    btn.disabled = true;
    const { error } = await sb.from("tappe").update({
      stato: consegnato ? "consegnato" : "da_consegnare", consegnato_at: consegnato ? new Date().toISOString() : null }).eq("id", id);
    if (error) { alert("Non riesco a salvare (controlla la connessione): " + error.message); btn.disabled = false; return; }
    await caricaGiro(); render();
  }

  avvio();
})();
