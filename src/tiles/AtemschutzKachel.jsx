import React, { useEffect, useState } from "react";
import { AlertTriangle, Check, Download, Pencil, Plus, RotateCcw } from "lucide-react";
import { ATEMSCHUTZ_UEBUNG_TYPES } from "../lib/constants";
import { atemschutzStatus, daysSince, fmtDate, todayISO } from "../lib/helpers";
import { styles } from "../lib/styles";
import { useApp } from "../AppContext";
import { ArztKontakt } from "../components/Shared";
import { useDokumentScan } from "../components/DokumentScanner";

// G26-Nachweisfoto: seit 2.29 im privaten Speicher – der Link kommt vom Server und gilt 1 Stunde.
// (Alte Fotos mit öffentlicher Adresse werden bis zum automatischen Umzug noch direkt gezeigt.)
const g26Links = new Map();
function G26Bild({ eintrag, breite, setLightboxSrc, callAuthed }) {
  const g = (eintrag && eintrag.g26) || {};
  const schluessel = g.fotoPfad ? `${eintrag.name}|${g.fotoPfad}` : "";
  const [url, setUrl] = useState(() => (g.photoUrl && !g.fotoPfad ? g.photoUrl : (g26Links.get(schluessel) || null)));
  useEffect(() => {
    let aktiv = true;
    if (!g.fotoPfad) { setUrl(g.photoUrl || null); return undefined; }
    const gemerkt = g26Links.get(schluessel);
    if (gemerkt && gemerkt.bis > Date.now()) { setUrl(gemerkt.url); return undefined; }
    callAuthed("person", { action: "g26Foto", name: eintrag.name }).then((r) => {
      if (!aktiv || !r.ok || !r.data.url) return;
      g26Links.set(schluessel, { url: r.data.url, bis: Date.now() + 50 * 60 * 1000 });
      setUrl(r.data.url);
    });
    return () => { aktiv = false; };
  }, [schluessel, g.photoUrl]);
  if (!g.fotoPfad && !g.photoUrl) return null;
  if (!url) return <div style={{ fontSize: 11, color: "#8A8C86", marginBottom: 6 }}>Foto wird geladen …</div>;
  return <img src={typeof url === "string" ? url : url.url} alt="G26-Nachweis" data-testid="g26-bild" style={{ maxWidth: breite, borderRadius: 6, border: "1px solid #E2DFD6", display: "block", marginBottom: 6, cursor: "zoom-in" }} onClick={() => setLightboxSrc(typeof url === "string" ? url : url.url)} />;
}

// Kachel Atemschutz: G26.3, Streckendurchgang, Übung, Unterweisung, Admin-Übersicht
export default function AtemschutzKachel() {
  const { callAuthed, config, roster, me, setConfirmResetG26Name, g26EditOpen, setG26EditOpen, g26DateInput, setG26DateInput, setLightboxSrc, myEntry, isAdmin, canEditAtemschutzUnterweisung, persistConfig, setStreckendurchgang, resetStreckendurchgang, setAtemschutzUebung, resetAtemschutzUebung, setAtemschutzUnterweisung, resetAtemschutzUnterweisung, saveG26Date, adminConfirmG26, g26PhotoUploading, uploadG26Photo, removeG26Photo, g26ReminderActive, exportAtemschutz, adminPendingG26 } = useApp();
  const [scanStart, scanDialog] = useDokumentScan(); // Dokument-Scanner (seit 2.41)
  return (
              <div>
                {myEntry && myEntry.atemschutz && (
                  <div style={styles.kontrollRow}>
                    <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>Meine G26.3-Untersuchung</div>
                    <div style={{ fontSize: 13, color: "#5C5F58", marginBottom: 8 }}>Nächster Termin: <strong>{fmtDate(myEntry.g26.dueDate)}</strong>{myEntry.g26.pendingConfirmation && <span style={styles.pinPendingTag}> wartet auf Bestätigung</span>}</div>
                    {!g26EditOpen ? (
                      <button style={styles.smallAddBtn} onClick={() => { setG26EditOpen(true); setG26DateInput(myEntry.g26.dueDate || ""); }}><Pencil size={12} /> Neuen Termin eintragen</button>
                    ) : (
                      <div style={{ display: "flex", gap: 6 }}>
                        <input style={{ ...styles.input, flex: 1 }} type="date" value={g26DateInput} onChange={(e) => setG26DateInput(e.target.value)} />
                        <button style={{ ...styles.saveBtn, flex: "none", padding: "0 14px" }} onClick={() => g26DateInput && saveG26Date(g26DateInput)}><Check size={15} /></button>
                      </div>
                    )}
                    {config && <ArztKontakt config={config} />}
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed #E2DFD6" }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: "#8A8C86", marginBottom: 6 }}>NACHWEIS-FOTO (nur du und Admin sehen das)</div>
                      {myEntry.g26.photoUrl || myEntry.g26.fotoPfad ? (
                        <div>
                          <G26Bild eintrag={myEntry} breite={160} setLightboxSrc={setLightboxSrc} callAuthed={callAuthed} />
                          <button style={styles.tinyBtn} onClick={removeG26Photo}>Foto entfernen</button>
                        </div>
                      ) : (
                        <label style={styles.smallAddBtn}>
                          {g26PhotoUploading ? "Lädt hoch …" : <><Plus size={12} /> Foto hochladen</>}
                          <input type="file" accept="image/*" capture="environment" data-testid="g26-foto-datei" style={{ display: "none" }} onChange={async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; const g = await scanStart(f); if (g) uploadG26Photo(g); }} />
                        </label>
                      )}
                    </div>
                    {scanDialog}
                  </div>
                )}

                {myEntry && myEntry.atemschutz && (() => {
                  const st = atemschutzStatus(myEntry);
                  return (
                    <div style={styles.kontrollRow}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                        <span style={{ width: 12, height: 12, borderRadius: "50%", background: st.allValid ? "#1F6F5C" : "#C1272D", flexShrink: 0 }} />
                        <div style={{ fontWeight: 700, fontSize: 13.5 }}>{st.allValid ? `Einsatztauglich bis ${fmtDate(st.bis)}` : "Nicht einsatztauglich"}</div>
                      </div>
                      <div style={{ fontSize: 12, color: st.g26Valid ? "#1F6F5C" : "#C1272D", marginBottom: 8 }}>G26.3: {st.g26Valid ? "aktuell" : "abgelaufen/fehlt"}</div>

                      <div style={{ fontSize: 12, color: st.streckeValid ? "#1F6F5C" : "#C1272D", marginBottom: 4 }}>Streckendurchgang: {myEntry.streckendurchgang.date ? `${fmtDate(myEntry.streckendurchgang.date)}${st.streckeValid ? "" : " (abgelaufen)"}` : "noch nicht eingetragen"}</div>
                      <div style={{ display: "flex", gap: 6, marginBottom: 10, alignItems: "center" }}>
                        <input style={{ ...styles.input, flex: 1, padding: "6px 9px", fontSize: 12 }} type="date" defaultValue={myEntry.streckendurchgang.date || ""} onBlur={(e) => { if (e.target.value && e.target.value !== myEntry.streckendurchgang.date) setStreckendurchgang(me, e.target.value); }} />
                        {myEntry.streckendurchgang.date && <button style={styles.tinyIconBtn} aria-label="zurücksetzen" onClick={() => resetStreckendurchgang(me)}><RotateCcw size={12} /></button>}
                      </div>

                      <div style={{ fontSize: 12, color: st.uebungValid ? "#1F6F5C" : "#C1272D", marginBottom: 4 }}>Übung (Container/Warmer Einsatz/Einsatznah): {myEntry.atemschutzUebung.date ? `${ATEMSCHUTZ_UEBUNG_TYPES[myEntry.atemschutzUebung.type] || ""} am ${fmtDate(myEntry.atemschutzUebung.date)}${st.uebungValid ? "" : " (abgelaufen)"}` : "noch nicht eingetragen"}</div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10, alignItems: "center" }}>
                        <select style={{ ...styles.input, width: 150, padding: "6px 9px", fontSize: 12 }} defaultValue={myEntry.atemschutzUebung.type || ""} onChange={(e) => { const type = e.target.value; if (type) setAtemschutzUebung(me, type, myEntry.atemschutzUebung.date || todayISO()); }}>
                          <option value="">— Art wählen —</option>
                          {Object.entries(ATEMSCHUTZ_UEBUNG_TYPES).map(([k, label]) => (<option key={k} value={k}>{label}</option>))}
                        </select>
                        <input style={{ ...styles.input, flex: 1, padding: "6px 9px", fontSize: 12 }} type="date" defaultValue={myEntry.atemschutzUebung.date || ""} onBlur={(e) => { if (e.target.value && e.target.value !== myEntry.atemschutzUebung.date) setAtemschutzUebung(me, myEntry.atemschutzUebung.type || "einsatznah", e.target.value); }} />
                        {myEntry.atemschutzUebung.date && <button style={styles.tinyIconBtn} aria-label="zurücksetzen" onClick={() => resetAtemschutzUebung(me)}><RotateCcw size={12} /></button>}
                      </div>

                      <div style={{ fontSize: 12, color: st.unterweisungValid ? "#1F6F5C" : "#C1272D" }}>
                        Atemschutzunterweisung: {myEntry.atemschutzUnterweisung && myEntry.atemschutzUnterweisung.date ? `${fmtDate(myEntry.atemschutzUnterweisung.date)}${st.unterweisungValid ? "" : " (abgelaufen)"}` : "noch nicht eingetragen"}
                        <span style={{ fontSize: 10.5, color: "#8A8C86", display: "block", marginTop: 2 }}>(wird von Admin/Berechtigten eingetragen)</span>
                      </div>
                    </div>
                  );
                })()}

                {canEditAtemschutzUnterweisung && roster.filter((r) => r.atemschutz).length > 0 && (
                  <div style={styles.kontrollRow}>
                    <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>Atemschutzunterweisung eintragen</div>
                    {roster.filter((r) => r.atemschutz).map((r) => {
                      const u = r.atemschutzUnterweisung || {};
                      const valid = !!(u.date && daysSince(u.date) <= 365);
                      return (
                        <div key={r.name} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                          <span style={{ fontSize: 11.5, color: "#5C5F58", width: 110 }}>{r.name}:</span>
                          <input style={{ ...styles.input, width: 130, padding: "5px 8px", fontSize: 11.5 }} type="date" defaultValue={u.date || ""} onBlur={(e) => { if (e.target.value && e.target.value !== u.date) setAtemschutzUnterweisung(r.name, e.target.value); }} />
                          <span style={{ fontSize: 11, color: valid ? "#1F6F5C" : "#C1272D", fontWeight: 600 }}>{u.date ? (valid ? "gültig" : "abgelaufen") : "offen"}</span>
                          {u.date && <button style={styles.tinyIconBtn} aria-label="zurücksetzen" onClick={() => resetAtemschutzUnterweisung(r.name)}><RotateCcw size={12} /></button>}
                        </div>
                      );
                    })}
                  </div>
                )}

                {isAdmin && (
                  <>
                    <button style={styles.exportBtn} onClick={exportAtemschutz}><Download size={14} /> Als Excel-Liste exportieren</button>
                    {adminPendingG26.length > 0 && (
                      <div style={styles.reminderCard}><AlertTriangle size={14} color="#B8791A" /><div style={{ fontSize: 12, color: "#5C5F58" }}>{adminPendingG26.length} Bestätigung(en) offen — bitte Nachweis zeigen lassen.</div></div>
                    )}
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#8A8C86", margin: "14px 0 6px", letterSpacing: "0.04em" }}>ARZT-KONTAKT PFLEGEN</div>
                    <input key={`docname-${config.doctorName}`} style={styles.input} placeholder="Name des Arztes" defaultValue={config.doctorName || ""} onBlur={(e) => { if (e.target.value !== config.doctorName) persistConfig({ ...config, doctorName: e.target.value }); }} />
                    <input key={`docaddr-${config.doctorAddress}`} style={{ ...styles.input, marginTop: 6 }} placeholder="Adresse" defaultValue={config.doctorAddress || ""} onBlur={(e) => { if (e.target.value !== config.doctorAddress) persistConfig({ ...config, doctorAddress: e.target.value }); }} />
                    <input key={`docphone-${config.doctorPhone}`} style={{ ...styles.input, marginTop: 6 }} placeholder="Telefonnummer" defaultValue={config.doctorPhone || ""} onBlur={(e) => { if (e.target.value !== config.doctorPhone) persistConfig({ ...config, doctorPhone: e.target.value }); }} />
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#8A8C86", margin: "12px 0 6px", letterSpacing: "0.04em" }}>2. ARZT (OPTIONAL)</div>
                    <input key={`doc2name-${config.doctor2Name}`} style={styles.input} placeholder="Name des 2. Arztes" aria-label="Name des 2. Arztes" defaultValue={config.doctor2Name || ""} onBlur={(e) => { if (e.target.value !== (config.doctor2Name || "")) persistConfig({ ...config, doctor2Name: e.target.value }); }} />
                    <input key={`doc2addr-${config.doctor2Address}`} style={{ ...styles.input, marginTop: 6 }} placeholder="Adresse" aria-label="Adresse des 2. Arztes" defaultValue={config.doctor2Address || ""} onBlur={(e) => { if (e.target.value !== (config.doctor2Address || "")) persistConfig({ ...config, doctor2Address: e.target.value }); }} />
                    <input key={`doc2phone-${config.doctor2Phone}`} style={{ ...styles.input, marginTop: 6 }} type="tel" placeholder="Telefonnummer" aria-label="Telefon des 2. Arztes" defaultValue={config.doctor2Phone || ""} onBlur={(e) => { if (e.target.value !== (config.doctor2Phone || "")) persistConfig({ ...config, doctor2Phone: e.target.value }); }} />
                    <div style={{ fontSize: 10.5, color: "#8A8C86", marginTop: 4 }}>Wird beim Verlassen des Feldes gespeichert.</div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#8A8C86", margin: "16px 0 6px", letterSpacing: "0.04em" }}>ATEMSCHUTZTRÄGER ÜBERSICHT</div>
                    {roster.filter((r) => r.atemschutz).map((r) => {
                      const st = atemschutzStatus(r);
                      return (
                      <div key={r.name} style={styles.kontrollRow}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                            <span style={{ width: 10, height: 10, borderRadius: "50%", background: st.allValid ? "#1F6F5C" : "#C1272D", flexShrink: 0 }} />
                            <div>
                              <div style={{ fontWeight: 600, fontSize: 13.5 }}>{r.name}</div>
                              <div style={{ fontSize: 11, color: "#8A8C86" }}>{st.allValid ? `tauglich bis ${fmtDate(st.bis)}` : "nicht tauglich"}</div>
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 6 }}>
                            {r.g26.pendingConfirmation && <button style={styles.tinyIconBtn} aria-label="G26 zurücksetzen" onClick={() => setConfirmResetG26Name(r.name)}><RotateCcw size={12} /></button>}
                            {r.g26.pendingConfirmation && <button style={styles.smallAddBtn} onClick={() => adminConfirmG26(r.name)}><Check size={12} /> G26 bestätigen</button>}
                          </div>
                        </div>
                        <div style={{ fontSize: 11.5, color: "#5C5F58", marginBottom: 6 }}>G26.3: {fmtDate(r.g26.dueDate)}{r.g26.pendingConfirmation && <span style={styles.pinPendingTag}>offen</span>}</div>
                        <G26Bild eintrag={r} breite={100} setLightboxSrc={setLightboxSrc} callAuthed={callAuthed} />

                        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 11.5, color: "#5C5F58", width: 130 }}>Streckendurchgang:</span>
                          <input style={{ ...styles.input, width: 130, padding: "5px 8px", fontSize: 11.5 }} type="date" defaultValue={r.streckendurchgang.date || ""} onBlur={(e) => { if (e.target.value && e.target.value !== r.streckendurchgang.date) setStreckendurchgang(r.name, e.target.value); }} />
                          {r.streckendurchgang.date && <button style={styles.tinyIconBtn} aria-label="zurücksetzen" onClick={() => resetStreckendurchgang(r.name)}><RotateCcw size={12} /></button>}
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 11.5, color: "#5C5F58", width: 130 }}>Übung:</span>
                          <select style={{ ...styles.input, width: 140, padding: "5px 8px", fontSize: 11.5 }} defaultValue={r.atemschutzUebung.type || ""} onChange={(e) => { const type = e.target.value; if (type) setAtemschutzUebung(r.name, type, r.atemschutzUebung.date || todayISO()); }}>
                            <option value="">— wählen —</option>
                            {Object.entries(ATEMSCHUTZ_UEBUNG_TYPES).map(([k, label]) => (<option key={k} value={k}>{label}</option>))}
                          </select>
                          <input style={{ ...styles.input, width: 130, padding: "5px 8px", fontSize: 11.5 }} type="date" defaultValue={r.atemschutzUebung.date || ""} onBlur={(e) => { if (e.target.value && e.target.value !== r.atemschutzUebung.date) setAtemschutzUebung(r.name, r.atemschutzUebung.type || "einsatznah", e.target.value); }} />
                          {r.atemschutzUebung.date && <button style={styles.tinyIconBtn} aria-label="zurücksetzen" onClick={() => resetAtemschutzUebung(r.name)}><RotateCcw size={12} /></button>}
                        </div>
                      </div>
                      );
                    })}
                  </>
                )}
              </div>
  );
}
