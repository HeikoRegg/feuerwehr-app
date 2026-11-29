import React, { useState, useEffect, useRef } from "react";
import { ArrowLeft, ChevronRight, KeyRound, Lock, Plus, Printer, X } from "lucide-react";
import { supabase } from "../supabaseClient";
import { ATEMSCHUTZ_LEHRGANG, FUEHRERSCHEIN_KLASSEN, FUNKTION_FLAG, JUBILAEUMS_JAHRE, MASCHINIST_LEHRGANG, RUNDE_GEBURTSTAGE_EXTRA, VERLAUF_VORLAGEN } from "../lib/constants";
import { atemschutzAusLehrgaengen, bereicheAbleiten, fuehrungAusFunktionen, istAtemschutzLehrgang } from "../lib/zugehoerigkeit";
import { callServer, compressImage, currentYear, dienstbeginn, dienstjahreImJahr, fmtDate, geschlechtsForm, matchesSearch, todayISO, uid } from "../lib/helpers";
import { styles } from "../lib/styles";
import { bereiteFensterVor, oeffneBericht } from "../lib/bericht";
import { SearchBox, AnrufKnopf, MailKnopf } from "../components/Shared";
import { Avatar } from "../components/Profilfoto";
import { useDokumentScan } from "../components/DokumentScanner";
import { useApp } from "../AppContext";

// ============================================================================
// Personalakte – sichtbar nur für die Person selbst und den Admin.
// Alle Daten laufen ausschließlich über die geschützte Serverfunktion
// "personalakte" (Netlify), nie direkt über die öffentliche Datenbank.
// ============================================================================
export const emptyAkte = () => ({
  geschlecht: "",
  strasse: "", plz: "", ort: "", email: "", telefon: "", geburtsdatum: "",
  arbeitgeber: { name: "", telefon: "", email: "" },
  notfallkontakt: { name: "", telefon: "" },
  // Seit 2.34: zweiter (optionaler) Notfallkontakt – nur bei Jugendlichen angezeigt.
  notfallkontakt2: { name: "", telefon: "" },
  bemerkung: "", eintrittsdatum: "",
  lehrgaenge: [], leistungsabzeichen: [], funktionen: [], mitgliedsverlauf: [],
  befoerderungen: [], ehrungen: [],
});
export function normalizeAkte(d) {
  const b = emptyAkte(); d = d || {};
  return {
    ...b, ...d,
    arbeitgeber: { ...b.arbeitgeber, ...(d.arbeitgeber || {}) },
    notfallkontakt: { ...b.notfallkontakt, ...(d.notfallkontakt || {}) },
    notfallkontakt2: { ...b.notfallkontakt2, ...(d.notfallkontakt2 || {}) },
    lehrgaenge: d.lehrgaenge || [], leistungsabzeichen: d.leistungsabzeichen || [],
    // Funktionen früher nur als Name gespeichert – jetzt mit Status aktiv / a.D. und Datum.
    funktionen: (d.funktionen || []).map((f) => (typeof f === "string" ? { name: f, status: "aktiv", seit: "", adSeit: "" } : { status: "aktiv", seit: "", adSeit: "", ...f })),
    mitgliedsverlauf: d.mitgliedsverlauf || [], befoerderungen: d.befoerderungen || [], ehrungen: d.ehrungen || [],
  };
}
// Seit 2.8 ist Maschinist ein Lehrgang: eine noch aktive Funktion "Maschinist" wird beim Öffnen in einen Lehrgang umgewandelt.
// (Der Server macht das einmalig für alle Akten – das hier ist nur das Sicherheitsnetz.)
export function maschinistUmziehen(akte) {
  const alt = akte.funktionen.find((f) => f.name === MASCHINIST_LEHRGANG && f.status === "aktiv");
  if (!alt) return akte;
  const hatLehrgang = akte.lehrgaenge.some((l) => l.titel === MASCHINIST_LEHRGANG);
  return {
    ...akte,
    funktionen: akte.funktionen.filter((f) => f !== alt),
    lehrgaenge: hatLehrgang ? akte.lehrgaenge : [...akte.lehrgaenge, { id: uid(), titel: MASCHINIST_LEHRGANG, datum: alt.seit || "", photoPath: null }],
  };
}
export const hatMaschinistLehrgang = (lehrgaenge) => (lehrgaenge || []).some((l) => l.titel === MASCHINIST_LEHRGANG);
// Jugendliche = Jugendfeuerwehr, aber (noch) nicht in der Einsatzabteilung. Nur diese verwaltet der Jugendwart.
export const istJugendlicher = (r) => !!r && r.bereiche.includes("jugendfeuerwehr") && !r.bereiche.includes("einsatzabteilung");
export function aktuellerRang(akte) {
  const list = [...((akte && akte.befoerderungen) || [])].filter((b) => b.rang).sort((a, b) => (a.datum || "").localeCompare(b.datum || ""));
  return list.length ? list[list.length - 1] : null;
}
export function nextBirthdayInfo(iso) {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const today = new Date(todayISO() + "T00:00:00");
  let next = new Date(today.getFullYear(), m - 1, d);
  if (next < today) next = new Date(today.getFullYear() + 1, m - 1, d);
  return { days: Math.round((next - today) / 86400000), age: next.getFullYear() - y, date: next };
}

export function AkteSection({ title, children, adminOnly }) {
  return (
    <div style={styles.kontrollRow}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#8A8C86", letterSpacing: "0.04em", marginBottom: 8 }}>{title}{adminOnly && <span style={{ fontWeight: 600, color: "#A5A79F" }}> · nur Admin trägt ein</span>}</div>
      {children}
    </div>
  );
}
export function AkteField({ label, value, onChange, type = "text", readOnly, placeholder, anruf = true, mail = true, kontaktName, testId }) {
  return (
    <div style={{ marginBottom: 6 }} data-testid={testId}>
      <div style={{ fontSize: 11, color: "#8A8C86", marginBottom: 2, display: "flex", alignItems: "center", gap: 8 }}>{label}
        {type === "tel" && value && anruf && <AnrufKnopf nummer={value} name={kontaktName} />}
        {type === "email" && value && mail && <MailKnopf adresse={value} text="Schreiben" />}
      </div>
      {readOnly ? (
        <div style={{ fontSize: 13, color: "#2C2F2A", minHeight: 18 }}>{type === "date" ? fmtDate(value) : (value || "—")}</div>
      ) : type === "textarea" ? (
        <textarea style={{ ...styles.input, minHeight: 60, resize: "vertical", fontSize: 13 }} value={value || ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input style={{ ...styles.input, padding: "7px 9px", fontSize: 13 }} type={type} value={value || ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}
// Auswahl aus einer Liste – auf Wunsch mit "Anderer (selbst eintragen)" für Besonderes.
const FREI = "__frei__";
export function AuswahlOderFrei({ value, frei, options, label = (x) => x, onChange, placeholder = "Bitte wählen", erlaubeFrei = true, style }) {
  const inListe = options.includes(value);
  if (erlaubeFrei && options.length === 0) {
    return <input style={{ ...styles.input, padding: "6px 8px", fontSize: 12.5, ...style }} placeholder={placeholder} value={value || ""} onChange={(e) => onChange(e.target.value, true)} />;
  }
  const zeigeFrei = erlaubeFrei && (frei || (!!value && !inListe));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, ...style }}>
      <select style={{ ...styles.input, padding: "6px 8px", fontSize: 12.5 }} value={zeigeFrei ? FREI : (value || "")}
        onChange={(e) => { const v = e.target.value; if (v === FREI) onChange("", true); else onChange(v, false); }}>
        <option value="">— {placeholder} —</option>
        {options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
        {!erlaubeFrei && value && !inListe && <option value={value}>{label(value)}</option>}
        {erlaubeFrei && <option value={FREI}>Anderer – selbst eintragen …</option>}
      </select>
      {zeigeFrei && <input style={{ ...styles.input, padding: "6px 8px", fontSize: 12.5 }} autoFocus={!value} placeholder="Bezeichnung eintragen" value={value || ""} onChange={(e) => onChange(e.target.value, true)} />}
    </div>
  );
}

// Liste aus Einträgen mit Titel/Datum (Leistungsabzeichen, Ehrungen, Mitgliedsverlauf, Dienstgrade)
export function AkteList({ items, onChange, readOnly, textKey = "titel", textLabel = "Bezeichnung", options, frei = false, label = (x) => x, addLabel = "Eintrag hinzufügen" }) {
  const update = (id, patch) => onChange(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  const sorted = [...items].sort((a, b) => (a.datum || "9999").localeCompare(b.datum || "9999"));
  return (
    <div>
      {sorted.length === 0 && <div style={{ fontSize: 12, color: "#A5A79F", marginBottom: 6 }}>Noch keine Einträge.</div>}
      {sorted.map((it, idx) => (
        readOnly ? (
          <div key={it.id || `z${idx}`} style={{ fontSize: 12.5, color: "#2C2F2A", marginBottom: 4 }}>{label(it[textKey]) || "—"} <span style={{ color: "#8A8C86" }}>{it.datum ? `· ${fmtDate(it.datum)}` : ""}</span></div>
        ) : (
          <div key={it.id} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "flex-start", flexWrap: "wrap" }}>
            {options ? (
              <AuswahlOderFrei style={{ flex: 1, minWidth: 140 }} value={it[textKey]} frei={it.frei} options={options} label={label} erlaubeFrei={frei}
                placeholder={`${textLabel} wählen`} onChange={(v, istFrei) => update(it.id, { [textKey]: v, frei: istFrei })} />
            ) : (
              <input style={{ ...styles.input, flex: 1, minWidth: 140, padding: "6px 8px", fontSize: 12.5 }} placeholder={textLabel} value={it[textKey] || ""} onChange={(e) => update(it.id, { [textKey]: e.target.value })} />
            )}
            <input style={{ ...styles.input, width: 140, padding: "6px 8px", fontSize: 12.5 }} type="date" value={it.datum || ""} onChange={(e) => update(it.id, { datum: e.target.value })} />
            <button style={styles.tinyIconBtn} aria-label="Entfernen" onClick={() => onChange(items.filter((x) => x.id !== it.id))}><X size={12} /></button>
          </div>
        )
      ))}
      {!readOnly && <button style={styles.smallAddBtn} onClick={() => onChange([...items, { id: uid(), [textKey]: "", datum: "" }])}><Plus size={12} /> {addLabel}</button>}
    </div>
  );
}
export function ChipPicker({ options, selected, onToggle, readOnly, emptyHint }) {
  if (!options.length) return <div style={{ fontSize: 12, color: "#A5A79F" }}>{emptyHint}</div>;
  if (readOnly) return <div style={{ fontSize: 12.5, color: "#2C2F2A" }}>{selected.length ? selected.join(", ") : "—"}</div>;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {options.map((o) => {
        const on = selected.includes(o);
        return <button key={o} onClick={() => onToggle(o)} style={{ ...styles.categoryChip, fontSize: 11.5, padding: "4px 10px", background: on ? "#2C2F2A" : "#F3F1EC", color: on ? "white" : "#5C5F58", borderColor: on ? "#2C2F2A" : "#E2DFD6" }}>{o}</button>;
      })}
    </div>
  );
}

// Aktive Funktionen als Ja/Nein für die gekoppelten Rechte (Gruppenführer, Maschinist, Gerätewart)
export function funktionsFlags(funktionen) {
  const flags = {};
  Object.entries(FUNKTION_FLAG).forEach(([name, flag]) => { flags[flag] = (funktionen || []).some((f) => f.name === name && f.status === "aktiv"); });
  return flags;
}
function FunktionenEditor({ items, onChange, options, readOnly, label = (x) => x }) {
  const [neu, setNeu] = useState("");
  const update = (name, patch) => onChange(items.map((f) => (f.name === name ? { ...f, ...patch } : f)));
  const frei = options.filter((o) => !items.some((f) => f.name === o));
  if (readOnly) return <div style={{ fontSize: 12.5, color: "#2C2F2A" }}>{items.length ? items.map((f) => `${label(f.name)}${f.status === "ad" ? " a.D." : ""}`).join(", ") : "—"}</div>;
  return (
    <div>
      {items.length === 0 && <div style={{ fontSize: 12, color: "#A5A79F", marginBottom: 6 }}>Noch keine Funktionen.</div>}
      {items.map((f) => (
        <div key={f.name} style={{ border: "1px solid #E2DFD6", borderRadius: 6, padding: "7px 8px", marginBottom: 6, background: f.status === "ad" ? "#F3F1EC" : "white" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: f.status === "ad" ? "#8A8C86" : "#2C2F2A" }}>{label(f.name)}{f.status === "ad" ? " a.D." : ""}</span>
            <div style={{ display: "flex", gap: 4 }}>
              <button onClick={() => update(f.name, { status: "aktiv", adSeit: "" })} style={{ ...styles.tinyBtn, background: f.status === "aktiv" ? "#1F6F5C" : "#F3F1EC", color: f.status === "aktiv" ? "white" : "#5C5F58", borderColor: f.status === "aktiv" ? "#1F6F5C" : "#E2DFD6" }}>aktiv</button>
              <button onClick={() => update(f.name, { status: "ad", adSeit: f.adSeit || todayISO() })} style={{ ...styles.tinyBtn, background: f.status === "ad" ? "#5C5F58" : "#F3F1EC", color: f.status === "ad" ? "white" : "#5C5F58", borderColor: f.status === "ad" ? "#5C5F58" : "#E2DFD6" }}>a.D.</button>
              <button style={styles.tinyIconBtn} aria-label="Entfernen" onClick={() => onChange(items.filter((x) => x.name !== f.name))}><X size={12} /></button>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 11, color: "#8A8C86" }}>seit</span>
            <input style={{ ...styles.input, width: 135, padding: "4px 7px", fontSize: 12 }} type="date" value={f.seit || ""} onChange={(e) => update(f.name, { seit: e.target.value })} />
            {f.status === "ad" && (<>
              <span style={{ fontSize: 11, color: "#8A8C86" }}>a.D. seit</span>
              <input style={{ ...styles.input, width: 135, padding: "4px 7px", fontSize: 12 }} type="date" value={f.adSeit || ""} onChange={(e) => update(f.name, { adSeit: e.target.value })} />
            </>)}
          </div>
        </div>
      ))}
      {frei.length > 0 && (
        <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
          <select style={{ ...styles.input, flex: 1, padding: "6px 8px", fontSize: 12.5 }} value={neu} onChange={(e) => setNeu(e.target.value)}>
            <option value="">— Funktion hinzufügen —</option>
            {frei.map((o) => <option key={o} value={o}>{label(o)}</option>)}
          </select>
          <button style={{ ...styles.saveBtn, flex: "none", padding: "0 12px" }} disabled={!neu} onClick={() => { onChange([...items, { name: neu, status: "aktiv", seit: todayISO(), adSeit: "" }]); setNeu(""); }}><Plus size={14} /></button>
        </div>
      )}
    </div>
  );
}

// modus "jugend": Jugendwart verwaltet die Jugendlichen (anlegen, Akte pflegen, sperren/entsperren) – ohne Admin-Rechte.
export default function PersonalakteView({ me, isAdmin, roster, config, callAuthed, flashError, onOpenPhoto, onSetKlassen, onSetFlags, onClose, modus = "normal", onAddMember, onRequestBlock }) {
  const profilApp = useApp() || {}; // Profilfoto (seit 2.35): Anzeige und „Foto ändern“
  const jugendModus = modus === "jugend";
  const uebersicht = isAdmin || jugendModus; // mit Übersicht über mehrere Akten
  const darfAdminFelder = isAdmin && !jugendModus; // Dienstgrad, Ehrungen, Funktionen
  const weiblich = (config && config.weiblich) || {};
  const [target, setTarget] = useState(uebersicht ? null : me);
  const [neuJ, setNeuJ] = useState({ name: "", geburtsdatum: "", eintritt: todayISO() });
  const [neuBusy, setNeuBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [akte, setAkte] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [uploadingId, setUploadingId] = useState(null);
  const [scanStart, scanDialog] = useDokumentScan(); // Dokument-Scanner (seit 2.41)
  const [scanFuer, setScanFuer] = useState(null);
  const [overview, setOverview] = useState(null);
  const [errorText, setErrorText] = useState("");
  // Freischaltung für fremde Akten: gilt nur, solange diese Kachel offen ist.
  const [elevated, setElevated] = useState(null);
  const [pinInput, setPinInput] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [agMode, setAgMode] = useState(false);
  const [agSelected, setAgSelected] = useState([]);
  const elevatedRef = useRef(null);
  useEffect(() => { elevatedRef.current = elevated; }, [elevated]);
  useEffect(() => () => {
    // Beim Schließen der Kachel die Freischaltung auch auf dem Server sofort beenden.
    if (elevatedRef.current) callServer("auth", { action: "dropElevation", elevatedToken: elevatedRef.current });
  }, []);

  useEffect(() => {
    if (!target) { setAkte(null); if (uebersicht && elevated) loadOverview(); return; }
    loadAkte(target);
  }, [target, elevated]);

  // Anfrage an die Personalakte-Funktion; bei fremden Akten mit Freischaltung.
  async function akteCall(body) {
    const r = await callAuthed("personalakte", { ...body, elevatedToken: elevatedRef.current });
    if (r.status === 403 && r.data && r.data.code === "PIN_NOETIG") { setElevated(null); setTarget(null); }
    return r;
  }
  async function freischalten() {
    if (!/^\d{4}$/.test(pinInput)) { setErrorText("Bitte deine 4-stellige PIN eingeben."); return; }
    setPinBusy(true); setErrorText("");
    const r = await callAuthed("auth", { action: "elevate", pin: pinInput });
    setPinBusy(false); setPinInput("");
    if (r.ok && r.data.elevatedToken) setElevated(r.data.elevatedToken);
    else if (r.data.error !== "abgebrochen") setErrorText(r.data.error || "PIN stimmt nicht.");
  }
  async function loadOverview() {
    setErrorText("");
    const r = await akteCall({ action: "list" });
    if (r.ok) setOverview(r.data.items || []);
    else if (r.data.error === "abgebrochen") onClose();
    else if (r.data.code !== "PIN_NOETIG") setErrorText(r.data.error || "Übersicht konnte nicht geladen werden.");
  }
  async function loadAkte(name) {
    setLoading(true); setErrorText("");
    const r = await akteCall({ action: "get", target: name });
    setLoading(false);
    if (r.ok) { setAkte(maschinistUmziehen(normalizeAkte(r.data.data))); setDirty(false); }
    else if (r.data.error === "abgebrochen") { if (uebersicht) setTarget(null); else onClose(); }
    else if (r.data.code !== "PIN_NOETIG") setErrorText(r.data.error || "Personalakte konnte nicht geladen werden.");
  }
  async function arbeitgeberlisteDrucken() {
    if (agSelected.length === 0) return;
    const w = bereiteFensterVor(); // PC: Fenster sofort öffnen, sonst blockiert der Browser es
    const r = await akteCall({ action: "arbeitgeber", names: agSelected });
    if (!r.ok) { if (w) w.close(); if (r.data.error !== "abgebrochen" && r.data.code !== "PIN_NOETIG") flashError(r.data.error || "Liste konnte nicht erstellt werden."); return; }
    const zeilen = (r.data.items || []).map((i) => [i.name, i.arbeitgeber.name || "—", i.arbeitgeber.telefon || "—", i.arbeitgeber.email || "—"]);
    const ok = oeffneBericht({ titel: "Arbeitgeberliste", untertitel: `Arbeitgeberliste · erstellt am ${fmtDate(todayISO())}`, dateiname: `Arbeitgeberliste_${todayISO()}`,
      blocks: [
        { t: "tabelle", kopf: ["Name", "Arbeitgeber", "Telefon", "E-Mail"], zeilen, breiten: [2, 3, 2, 3] },
        { t: "text", text: "Vertraulich – enthält personenbezogene Daten. Nur für den dienstlichen Gebrauch.", klein: true, grau: true },
      ] }, w);
    if (!ok) { flashError("Das Druckfenster wurde vom Browser blockiert."); return; }
    setAgMode(false);
  }
  function upd(patch) { setAkte((a) => ({ ...a, ...patch })); setDirty(true); }
  async function save(data) {
    setSaving(true);
    const clean = { ...data, lehrgaenge: data.lehrgaenge.map(({ photoUrl, ...rest }) => rest) };
    const r = await akteCall({ action: "save", target, data: clean });
    setSaving(false);
    if (r.ok) {
      setDirty(false);
      // Gekoppelte Rechte (nur Ja/Nein) in die Mitgliederliste übernehmen: Funktionen darf nur der Admin ändern,
      // Maschinist ergibt sich aus dem Lehrgang.
      if (onSetFlags) {
        const entry = roster.find((x) => x.name === target);
        // Seit 2.39: Atemschutzträger (Lehrgang, nicht a.D.) und Bereiche Atemschutz/Führungskräfte ergeben sich aus der Akte.
        const traeger = atemschutzAusLehrgaengen(data.lehrgaenge);
        const flags = { maschinist: hatMaschinistLehrgang(data.lehrgaenge), atemschutz: traeger, ...(darfAdminFelder ? funktionsFlags(data.funktionen) : {}) };
        const auto = { atemschutz: traeger, fuehrung: darfAdminFelder ? fuehrungAusFunktionen(data.funktionen) : undefined };
        if (entry) {
          const neuBereiche = bereicheAbleiten({ ...entry, ...flags }, auto);
          const bereicheAnders = neuBereiche.length !== (entry.bereiche || []).length || neuBereiche.some((b) => !(entry.bereiche || []).includes(b));
          if (bereicheAnders || Object.keys(flags).some((k) => !!entry[k] !== flags[k])) onSetFlags(target, flags, auto);
        }
      }
      return true;
    }
    if (r.data.error !== "abgebrochen") flashError(r.data.error || "Personalakte konnte nicht gespeichert werden.");
    return false;
  }
  async function uploadLehrgangFoto(id, file) {
    if (!file) return;
    setUploadingId(id);
    try {
      file = await compressImage(file);
      const r = await akteCall({ action: "uploadUrl", target, filename: file.name });
      if (!r.ok) throw new Error(r.data.error || "Upload nicht möglich.");
      const { error } = await supabase.storage.from("personalakte").uploadToSignedUrl(r.data.path, r.data.uploadToken, file);
      if (error) throw error;
      const next = { ...akte, lehrgaenge: akte.lehrgaenge.map((l) => (l.id === id ? { ...l, photoPath: r.data.path } : l)) };
      if (await save(next)) await loadAkte(target);
    } catch (e) { flashError("Foto-Upload fehlgeschlagen."); }
    setUploadingId(null);
  }
  function back() {
    if (dirty && !window.confirm("Es gibt ungespeicherte Änderungen. Trotzdem zurück?")) return;
    if (uebersicht && target) setTarget(null); else onClose();
  }
  // Jugendwart: neue Jugendliche anlegen – Mitgliederliste (Bereich Jugendfeuerwehr) + Akte mit Eintritt im Mitgliedsverlauf.
  async function jugendlichenAnlegen() {
    const name = neuJ.name.trim();
    if (!name) { flashError("Bitte einen Namen eingeben."); return; }
    if (roster.some((r) => r.name.toLowerCase() === name.toLowerCase())) { flashError("Diesen Namen gibt es schon."); return; }
    if (!neuJ.eintritt) { flashError("Bitte das Eintrittsdatum eingeben."); return; }
    setNeuBusy(true);
    const ok = await onAddMember(name, ["jugendfeuerwehr"]);
    if (!ok) { setNeuBusy(false); return; }
    const r = await akteCall({ action: "jugendAnlegen", target: name, geburtsdatum: neuJ.geburtsdatum, eintrittsdatum: neuJ.eintritt });
    setNeuBusy(false);
    if (!r.ok) { if (r.data.error !== "abgebrochen") flashError(r.data.error || "Personalakte konnte nicht angelegt werden."); return; }
    setNeuJ({ name: "", geburtsdatum: "", eintritt: todayISO() });
    setTarget(name);
  }

  // ---------- Übersicht: PIN-Freischaltung ----------
  if (uebersicht && !target && !elevated) {
    return (
      <div>
        <div style={styles.fullscreenHeader}><button style={styles.fullscreenBackBtn} onClick={onClose}><ArrowLeft size={18} /> Zurück</button></div>
        <div style={styles.modalTitle}>{jugendModus ? "Jugendfeuerwehr" : "Personalakten"}</div>
        <div style={{ ...styles.kontrollRow, marginTop: 14, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", padding: "18px 14px" }}>
          <KeyRound size={22} color="#C1272D" style={{ marginBottom: 8 }} />
          <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 4 }}>Zum Öffnen der {jugendModus ? "Akten der Jugendlichen" : "Personalakten"} bitte deine PIN eingeben</div>
          <div style={{ fontSize: 11.5, color: "#8A8C86", marginBottom: 12 }}>Die Freischaltung gilt, bis du diese Kachel wieder schließt.</div>
          <input style={{ ...styles.gateInput, letterSpacing: "0.5em", maxWidth: 180 }} type="password" inputMode="numeric" maxLength={4} value={pinInput} autoFocus
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))} onKeyDown={(e) => e.key === "Enter" && freischalten()} />
          {errorText && <div style={styles.errorText}>{errorText}</div>}
          <button style={{ ...styles.saveBtn, marginTop: 12, width: "100%", maxWidth: 220 }} disabled={pinBusy} onClick={freischalten}>{pinBusy ? "Prüfe …" : "Freischalten"}</button>
        </div>
        {!jugendModus && <button style={{ ...styles.rosterItem, marginTop: 10 }} onClick={() => setTarget(me)}><span>Nur meine eigene Akte öffnen</span><ChevronRight size={15} color="#A5A79F" /></button>}
      </div>
    );
  }

  // ---------- Jugendwart-Übersicht ----------
  if (jugendModus && !target) {
    const alter = (geb) => { if (!geb) return null; const [y, m, d] = geb.split("-").map(Number); const h = new Date(); let a = h.getFullYear() - y; if (h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < d)) a--; return a; };
    const gebByName = Object.fromEntries((overview || []).map((i) => [i.name, i.geburtsdatum]));
    const jugendliche = roster.filter((r) => istJugendlicher(r) && !r.gesperrt);
    const gesperrte = roster.filter((r) => istJugendlicher(r) && r.gesperrt);
    return (
      <div>
        <div style={styles.fullscreenHeader}><button style={styles.fullscreenBackBtn} onClick={onClose}><ArrowLeft size={18} /> Zurück</button></div>
        <div style={styles.modalTitle}>Jugendfeuerwehr</div>
        <div style={{ fontSize: 11.5, color: "#8A8C86", margin: "2px 0 12px" }}>Jugendliche anlegen, ihre Akten pflegen und bei Austritt sperren. Jugendliche, die schon in der Einsatzabteilung sind, verwaltet der Admin.</div>
        {errorText && <div style={styles.errorText}>{errorText}</div>}
        <AkteSection title="JUGENDLICHE ANLEGEN">
          <AkteField label="Vor- und Nachname" value={neuJ.name} onChange={(v) => setNeuJ({ ...neuJ, name: v })} placeholder="Vorname Nachname" />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 130 }}><AkteField label="Geburtsdatum" type="date" value={neuJ.geburtsdatum} onChange={(v) => setNeuJ({ ...neuJ, geburtsdatum: v })} /></div>
            <div style={{ flex: 1, minWidth: 130 }}><AkteField label="Eintritt Jugendfeuerwehr" type="date" value={neuJ.eintritt} onChange={(v) => setNeuJ({ ...neuJ, eintritt: v })} /></div>
          </div>
          <button style={{ ...styles.saveBtn, width: "100%", marginTop: 4 }} disabled={neuBusy} onClick={jugendlichenAnlegen}>{neuBusy ? "Legt an …" : "Anlegen"}</button>
          <div style={{ fontSize: 10.5, color: "#8A8C86", marginTop: 6 }}>Kommt automatisch in den Bereich Jugendfeuerwehr, im Mitgliedsverlauf steht „Eintritt Jugendfeuerwehr“. Die PIN vergibt sich die Person beim ersten Login selbst.</div>
        </AkteSection>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#8A8C86", margin: "14px 0 6px", letterSpacing: "0.04em" }}>JUGENDLICHE ({jugendliche.length})</div>
        <SearchBox value={search} onChange={setSearch} placeholder="Name suchen …" />
        {overview === null && !errorText && <div style={{ fontSize: 12.5, color: "#8A8C86" }}>Lädt …</div>}
        {jugendliche.filter((r) => matchesSearch(r.name, search)).map((r) => (
          <div key={r.name} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
            <button style={{ ...styles.rosterItem, flex: 1 }} onClick={() => setTarget(r.name)}>
              <span>{r.name}{alter(gebByName[r.name]) !== null && <span style={{ fontSize: 11, color: "#8A8C86" }}> · {alter(gebByName[r.name])} Jahre</span>}</span>
              <ChevronRight size={15} color="#A5A79F" />
            </button>
            {onRequestBlock && <button style={{ ...styles.rosterRemoveBtn, width: 40 }} title="Sperren" aria-label={`${r.name} sperren`} onClick={() => onRequestBlock({ name: r.name, gesperrt: true })}><Lock size={14} /></button>}
          </div>
        ))}
        {jugendliche.length === 0 && <div style={{ fontSize: 12, color: "#A5A79F" }}>Noch keine Jugendlichen eingetragen.</div>}
        {gesperrte.length > 0 && (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#8A8C86", margin: "14px 0 6px", letterSpacing: "0.04em" }}>GESPERRT (AUSGETRETEN)</div>
            {gesperrte.map((r) => (
              <div key={r.name} style={{ ...styles.rosterManageItemFull, display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6, opacity: 0.8 }}>
                <span style={{ fontSize: 13 }}>{r.name}{r.gesperrtSeit && <span style={{ fontSize: 11, color: "#8A8C86" }}> · seit {fmtDate(r.gesperrtSeit)}</span>}</span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button style={styles.tinyBtn} onClick={() => setTarget(r.name)}>Akte</button>
                  {onRequestBlock && <button style={styles.tinyBtn} onClick={() => onRequestBlock({ name: r.name, gesperrt: false })}>Entsperren</button>}
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    );
  }

  if (isAdmin && !target) {
    const gesperrtNamen = new Set(roster.filter((r) => r.gesperrt).map((r) => r.name));
    const items = (overview || []).filter((i) => !gesperrtNamen.has(i.name));
    const aktive = roster.filter((r) => !r.gesperrt);
    const byName = Object.fromEntries(items.map((i) => [i.name, i]));
    const geburtstage = items.map((i) => ({ ...i, bd: nextBirthdayInfo(i.geburtsdatum) })).filter((i) => i.bd && i.bd.days <= 30).sort((a, b) => a.bd.days - b.bd.days);
    const rundeGeburtstage = items.filter((i) => i.geburtsdatum).map((i) => {
      const alter = currentYear() - Number(i.geburtsdatum.slice(0, 4));
      const datum = `${currentYear()}${i.geburtsdatum.slice(4)}`;
      return { ...i, alter, datum, vorbei: datum < todayISO() };
    }).filter((i) => RUNDE_GEBURTSTAGE_EXTRA.includes(i.alter) || (i.alter >= 20 && i.alter % 10 === 0)).sort((a, b) => a.datum.localeCompare(b.datum));
    const jubilaeen = items.filter((i) => i.eintrittsdatum).map((i) => ({ ...i, beginn: dienstbeginn(i.eintrittsdatum, i.geburtsdatum), jahre: dienstjahreImJahr(i.eintrittsdatum, i.geburtsdatum) })).filter((i) => JUBILAEUMS_JAHRE.includes(i.jahre)).sort((a, b) => b.jahre - a.jahre);
    return (
      <div>
        <div style={styles.fullscreenHeader}><button style={styles.fullscreenBackBtn} onClick={onClose}><ArrowLeft size={18} /> Zurück</button></div>
        <div style={styles.modalTitle}>Personalakten</div>
        {errorText && <div style={styles.errorText}>{errorText}</div>}
        {overview === null && !errorText && <div style={{ fontSize: 12.5, color: "#8A8C86", marginTop: 12 }}>Lädt …</div>}
        {overview !== null && (
          <div style={{ marginTop: 14 }}>
            {(roster || []).some((r) => istJugendlicher(r) && !r.gesperrt) && !(roster || []).some((r) => r.jugendwart && !r.gesperrt) && (
              <div data-testid="kein-jugendwart" style={{ fontSize: 12, color: "#9A5B00", background: "#FBF1E1", borderRadius: 8, padding: "8px 10px", marginBottom: 8 }}>Es ist kein Jugendwart eingetragen. Eintritt und Leistungsabzeichen der Jugendlichen kann nur ein Jugendwart eintragen – bitte die Funktion „Jugendwart“ in einer Personalakte vergeben.</div>
            )}
            <AkteSection title="GEBURTSTAGE (NÄCHSTE 30 TAGE)">
              {geburtstage.length === 0 ? <div style={{ fontSize: 12, color: "#A5A79F" }}>Keine anstehenden Geburtstage.</div> : geburtstage.map((g) => (
                <div key={g.name} style={{ fontSize: 12.5, marginBottom: 3 }}><strong>{g.name}</strong> wird {g.bd.age} · {g.bd.days === 0 ? "heute 🎉" : g.bd.days === 1 ? "morgen" : `in ${g.bd.days} Tagen`} <span style={{ color: "#8A8C86" }}>({fmtDate(g.bd.date.toISOString().slice(0, 10))})</span></div>
              ))}
            </AkteSection>
            <AkteSection title={`RUNDE GEBURTSTAGE ${currentYear()}`}>
              {rundeGeburtstage.length === 0 ? <div style={{ fontSize: 12, color: "#A5A79F" }}>Keine runden Geburtstage in diesem Jahr (bzw. Geburtsdaten noch nicht eingetragen).</div> : rundeGeburtstage.map((g) => (
                <div key={g.name} style={{ fontSize: 12.5, marginBottom: 3, color: g.vorbei ? "#A5A79F" : "#2C2F2A" }}><strong>{g.name}</strong> wird {g.alter} <span style={{ color: g.vorbei ? "#A5A79F" : "#8A8C86" }}>· {fmtDate(g.datum)}{g.vorbei ? " (war schon)" : ""}</span></div>
              ))}
            </AkteSection>
            <AkteSection title={`DIENSTJUBILÄEN ${currentYear()}`}>
              {jubilaeen.length === 0 ? <div style={{ fontSize: 12, color: "#A5A79F" }}>Keine Jubiläen in diesem Jahr (bzw. Eintrittsdaten noch nicht eingetragen).</div> : jubilaeen.map((j) => (
                <div key={j.name} style={{ fontSize: 12.5, marginBottom: 3 }}><strong>{j.name}</strong> · {j.jahre} Jahre <span style={{ color: "#8A8C86" }}>({j.beginn !== j.eintrittsdatum ? `gezählt ab 14. Geburtstag, ${fmtDate(j.beginn)}` : `Eintritt ${fmtDate(j.eintrittsdatum)}`})</span></div>
              ))}
            </AkteSection>
            <AkteSection title="ARBEITGEBERLISTE">
              {!agMode ? (
                <button style={styles.exportBtn} onClick={() => { setAgMode(true); setAgSelected([]); }}><Printer size={14} /> Arbeitgeberliste drucken</button>
              ) : (
                <div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                    <button style={styles.tinyBtn} onClick={() => setAgSelected(aktive.filter((r) => r.bereiche.includes("einsatzabteilung")).map((r) => r.name))}>Alle aus der Einsatzabteilung</button>
                    <button style={styles.tinyBtn} onClick={() => setAgSelected(aktive.map((r) => r.name))}>Alle</button>
                    <button style={styles.tinyBtn} onClick={() => setAgSelected([])}>Keine</button>
                  </div>
                  <div style={{ maxHeight: 260, overflowY: "auto", marginBottom: 8 }}>
                    {aktive.map((r) => (
                      <label key={r.name} style={styles.attendanceRow}>
                        <input type="checkbox" style={styles.attendanceCheckbox} checked={agSelected.includes(r.name)} onChange={() => setAgSelected((sel) => sel.includes(r.name) ? sel.filter((n) => n !== r.name) : [...sel, r.name])} />
                        <span>{r.name}</span>
                      </label>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button style={{ ...styles.deleteBtn, flex: 1, justifyContent: "center" }} onClick={() => setAgMode(false)}>Abbrechen</button>
                    <button style={{ ...styles.saveBtn, flex: 1 }} disabled={agSelected.length === 0} onClick={arbeitgeberlisteDrucken}>Drucken ({agSelected.length})</button>
                  </div>
                </div>
              )}
            </AkteSection>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#8A8C86", margin: "14px 0 6px", letterSpacing: "0.04em" }}>ALLE MITGLIEDER</div>
            <SearchBox value={search} onChange={setSearch} placeholder="Name suchen …" />
            {aktive.filter((r) => matchesSearch(r.name, search)).map((r) => (
              <button key={r.name} style={{ ...styles.rosterItem, marginBottom: 6 }} onClick={() => setTarget(r.name)}>
                <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}><Avatar name={r.name} size={28} /><span>{r.name}{byName[r.name] && byName[r.name].rang && <span style={{ fontSize: 11, color: "#8A8C86" }}> · {geschlechtsForm(byName[r.name].rang, byName[r.name].geschlecht, weiblich)}</span>}</span></span>
                <ChevronRight size={15} color="#A5A79F" />
              </button>
            ))}
            {roster.some((r) => r.gesperrt) && (
              <>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#8A8C86", margin: "14px 0 6px", letterSpacing: "0.04em" }}>GESPERRTE MITGLIEDER</div>
                {roster.filter((r) => r.gesperrt).map((r) => (
                  <button key={r.name} style={{ ...styles.rosterItem, marginBottom: 6, opacity: 0.7 }} onClick={() => setTarget(r.name)}>
                    <span>{r.name}{r.gesperrtSeit && <span style={{ fontSize: 11, color: "#8A8C86" }}> · gesperrt seit {fmtDate(r.gesperrtSeit)}</span>}</span>
                    <ChevronRight size={15} color="#A5A79F" />
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  // ---------- Einzelne Akte ----------
  const entry = roster.find((r) => r.name === target);
  const klassen = (entry && entry.fuehrerscheinKlassen) || [];
  const rang = akte ? aktuellerRang(akte) : null;
  const dienstjahre = akte ? dienstjahreImJahr(akte.eintrittsdatum, akte.geburtsdatum) : null;
  const dienstbeginnDatum = akte ? dienstbeginn(akte.eintrittsdatum, akte.geburtsdatum) : null;
  const form = (name) => geschlechtsForm(name, akte && akte.geschlecht, weiblich);
  const fremdeAkte = target !== me;
  const jugendlicherZiel = istJugendlicher(entry);
  // Seit 2.33: Eintritt, Mitgliedsverlauf und Leistungsabzeichen von Jugendlichen trägt nur der Jugendwart ein (auch nicht der Admin).
  const ichJugendwart = !!((roster || []).find((r) => r.name === me) || {}).jugendwart;
  const jfNurJugendwart = jugendlicherZiel && !ichJugendwart;
  // Seit 2.34: Bei Jugendlichen dürfen nur Jugendwart und Admin die Erziehungsberechtigten anrufen
  // (der Jugendliche selbst sieht seine Nummern, aber keinen Anruf-Knopf).
  const darfNotfallAnrufen = !jugendlicherZiel || ichJugendwart || !!isAdmin;
  return (
    <div>
      <div style={styles.fullscreenHeader}><button style={styles.fullscreenBackBtn} onClick={back}><ArrowLeft size={18} /> {jugendModus ? "Alle Jugendlichen" : isAdmin ? "Alle Personalakten" : "Zurück"}</button></div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Avatar name={target} size={58} onClick={profilApp.oeffneProfilfoto ? () => profilApp.oeffneProfilfoto(target) : undefined} testId="akte-avatar" />
        <div style={{ minWidth: 0 }}>
          <div style={styles.modalTitle}>Personalakte {target}</div>
          {rang && <div style={{ fontSize: 12.5, color: "#5C5F58", marginTop: 2 }}>{form(rang.rang)}{rang.datum ? ` seit ${fmtDate(rang.datum)}` : ""}</div>}
          {!fremdeAkte && profilApp.darfProfilfoto && profilApp.darfProfilfoto(me) && profilApp.oeffneProfilfoto && (
            <button style={{ ...styles.tinyBtn, marginTop: 4 }} data-testid="akte-foto-aendern" onClick={() => profilApp.oeffneProfilfoto(me)}>Foto ändern</button>
          )}
        </div>
      </div>
      <div style={{ fontSize: 10.5, color: "#A5A79F", margin: "4px 0 12px" }}>Nur {fremdeAkte ? `${target},` : "du,"} {jugendlicherZiel ? "die Jugendwarte und " : ""}der Admin können diese Akte sehen.</div>
      {errorText && <div style={styles.errorText}>{errorText}</div>}
      {loading && <div style={{ fontSize: 12.5, color: "#8A8C86" }}>Lädt …</div>}
      {akte && !loading && (
        <>
          <AkteSection title="PERSÖNLICHES">
            <div style={{ marginBottom: 6 }}>
              <div style={{ fontSize: 11, color: "#8A8C86", marginBottom: 2 }}>Geschlecht (für Bezeichnungen wie Truppführer/Truppführerin)</div>
              <div style={{ display: "flex", gap: 6 }}>
                {[["m", "männlich"], ["w", "weiblich"]].map(([k, l]) => (
                  <button key={k} onClick={() => upd({ geschlecht: akte.geschlecht === k ? "" : k })} style={{ ...styles.categoryChip, fontSize: 12, padding: "5px 12px", background: akte.geschlecht === k ? "#2C2F2A" : "#F3F1EC", color: akte.geschlecht === k ? "white" : "#5C5F58", borderColor: akte.geschlecht === k ? "#2C2F2A" : "#E2DFD6" }}>{l}</button>
                ))}
              </div>
            </div>
            <AkteField label="Geburtsdatum" type="date" value={akte.geburtsdatum} onChange={(v) => upd({ geburtsdatum: v })} />
            <AkteField label="Straße und Hausnummer" value={akte.strasse} onChange={(v) => upd({ strasse: v })} />
            <div style={{ display: "flex", gap: 8 }}>
              <div style={{ width: 90 }}><AkteField label="PLZ" value={akte.plz} onChange={(v) => upd({ plz: v })} /></div>
              <div style={{ flex: 1 }}><AkteField label="Ort" value={akte.ort} onChange={(v) => upd({ ort: v })} /></div>
            </div>
            <AkteField label="Telefon" type="tel" value={akte.telefon} anruf={fremdeAkte} kontaktName={target} onChange={(v) => upd({ telefon: v })} />
            <AkteField label="E-Mail" type="email" value={akte.email} mail={isAdmin} onChange={(v) => upd({ email: v })} />
          </AkteSection>

          <AkteSection title={jugendlicherZiel ? "NOTFALLKONTAKT / ERZIEHUNGSBERECHTIGTE" : "NOTFALLKONTAKT"}>
            <AkteField label="Name" value={akte.notfallkontakt.name} onChange={(v) => upd({ notfallkontakt: { ...akte.notfallkontakt, name: v } })} />
            <AkteField label="Telefon" type="tel" testId="notfall-telefon" anruf={darfNotfallAnrufen} kontaktName={akte.notfallkontakt.name || "den Notfallkontakt"} value={akte.notfallkontakt.telefon} onChange={(v) => upd({ notfallkontakt: { ...akte.notfallkontakt, telefon: v } })} />
            {jugendlicherZiel && (
              <div data-testid="notfallkontakt2" style={{ borderTop: "1px dashed #E2DFD6", marginTop: 8, paddingTop: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#8A8C86", marginBottom: 6 }}>2. KONTAKT <span style={{ fontWeight: 600, color: "#A5A79F" }}>(optional)</span></div>
                <AkteField label="Name" value={akte.notfallkontakt2.name} placeholder="optional" onChange={(v) => upd({ notfallkontakt2: { ...akte.notfallkontakt2, name: v } })} />
                <AkteField label="Telefon" type="tel" testId="notfall2-telefon" placeholder="optional" anruf={darfNotfallAnrufen} kontaktName={akte.notfallkontakt2.name || "den 2. Kontakt"} value={akte.notfallkontakt2.telefon} onChange={(v) => upd({ notfallkontakt2: { ...akte.notfallkontakt2, telefon: v } })} />
              </div>
            )}
          </AkteSection>

{!jugendlicherZiel && (
          <AkteSection title="ARBEITGEBER">
            <AkteField label="Name" value={akte.arbeitgeber.name} onChange={(v) => upd({ arbeitgeber: { ...akte.arbeitgeber, name: v } })} />
            <AkteField label="Telefon" type="tel" kontaktName={akte.arbeitgeber.name || "den Arbeitgeber"} value={akte.arbeitgeber.telefon} onChange={(v) => upd({ arbeitgeber: { ...akte.arbeitgeber, telefon: v } })} />
            <AkteField label="E-Mail" type="email" value={akte.arbeitgeber.email} onChange={(v) => upd({ arbeitgeber: { ...akte.arbeitgeber, email: v } })} />
          </AkteSection>
          )}

          <AkteSection title="FEUERWEHR">
            <AkteField label={jugendlicherZiel ? "Eintritt Jugendfeuerwehr" : "Eintrittsdatum"} type="date" readOnly={jfNurJugendwart} value={akte.eintrittsdatum} onChange={(v) => upd({ eintrittsdatum: v })} />
            {dienstjahre !== null && <div style={{ fontSize: 12, color: "#5C5F58", marginBottom: 8 }}>{dienstjahre} Dienstjahre (Stand {currentYear()}){dienstbeginnDatum !== akte.eintrittsdatum ? `, gezählt ab dem 14. Geburtstag (${fmtDate(dienstbeginnDatum)})` : ""}</div>}
            <div style={{ fontSize: 11, color: "#8A8C86", margin: "4px 0 4px" }}>Mitgliedsverlauf (Eintritt, Übertritte)</div>
            <AkteList items={akte.mitgliedsverlauf} onChange={(v) => upd({ mitgliedsverlauf: v })} readOnly={jfNurJugendwart} textKey="text" textLabel="Eintrag" options={VERLAUF_VORLAGEN} frei />
            {jfNurJugendwart && <div style={{ fontSize: 10.5, color: "#8A8C86", marginTop: 2 }} data-testid="nur-jugendwart">Eintritt und Abzeichen trägt der Jugendwart ein.</div>}
            <div style={{ fontSize: 11, color: "#8A8C86", margin: "10px 0 4px" }}>Funktionen{!darfAdminFelder ? " (trägt der Admin ein)" : ""}</div>
            <FunktionenEditor items={akte.funktionen} onChange={(v) => upd({ funktionen: v })} options={config.funktionen || []} readOnly={!darfAdminFelder} label={form} />
          </AkteSection>

{jugendlicherZiel ? (
            <AkteSection title="DIENSTGRAD">
              <div style={{ fontSize: 13, fontWeight: 600 }} data-testid="dienstgrad-jf">Jugendfeuerwehr</div>
            </AkteSection>
          ) : (
          <AkteSection title="DIENSTGRAD" adminOnly>
            <AkteList items={akte.befoerderungen} onChange={(v) => upd({ befoerderungen: v })} readOnly={!darfAdminFelder} textKey="rang" textLabel="Dienstgrad" options={config.raenge || []} label={form} addLabel="Dienstgrad eintragen" />
            {darfAdminFelder && (config.raenge || []).length === 0 && <div style={{ fontSize: 11, color: "#B8791A", marginTop: 4 }}>Bitte zuerst die Dienstgrade in den Einstellungen anlegen.</div>}
          </AkteSection>
          )}

{!jugendlicherZiel && (
          <AkteSection title="EHRUNGEN & AUSZEICHNUNGEN" adminOnly>
            <AkteList items={akte.ehrungen} onChange={(v) => upd({ ehrungen: v })} readOnly={!darfAdminFelder} textLabel="Ehrung" options={config.ehrungen || []} frei label={form} addLabel="Ehrung eintragen" />
          </AkteSection>
          )}

          <AkteSection title="LEISTUNGSABZEICHEN">
            <AkteList items={akte.leistungsabzeichen} onChange={(v) => upd({ leistungsabzeichen: v })} readOnly={jfNurJugendwart} textLabel="Abzeichen" options={config.leistungsabzeichen || []} frei label={form} addLabel="Abzeichen eintragen" />
          </AkteSection>

{!jugendlicherZiel && (
          <AkteSection title="LEHRGÄNGE">
            {akte.lehrgaenge.length === 0 && <div style={{ fontSize: 12, color: "#A5A79F", marginBottom: 6 }}>Noch keine Lehrgänge.</div>}
            {akte.lehrgaenge.map((l) => (
              <div key={l.id} style={{ borderBottom: "1px dashed #E2DFD6", paddingBottom: 8, marginBottom: 8 }}>
                <div style={{ display: "flex", gap: 6, alignItems: "flex-start", flexWrap: "wrap" }}>
                  <AuswahlOderFrei style={{ flex: 1, minWidth: 140 }} value={l.titel} frei={l.frei} options={config.lehrgaenge || []} label={form} placeholder="Lehrgang wählen"
                    onChange={(v, istFrei) => upd({ lehrgaenge: akte.lehrgaenge.map((x) => (x.id === l.id ? { ...x, titel: v, frei: istFrei } : x)) })} />
                  <input style={{ ...styles.input, width: 140, padding: "6px 8px", fontSize: 12.5 }} type="date" value={l.datum || ""} onChange={(e) => upd({ lehrgaenge: akte.lehrgaenge.map((x) => (x.id === l.id ? { ...x, datum: e.target.value } : x)) })} />
                  <button style={styles.tinyIconBtn} aria-label="Lehrgang entfernen" onClick={() => { if (window.confirm("Lehrgang samt Nachweis-Foto entfernen?")) upd({ lehrgaenge: akte.lehrgaenge.filter((x) => x.id !== l.id) }); }}><X size={12} /></button>
                </div>
                {istAtemschutzLehrgang(l.titel) && (
                  <div data-testid={`as-status-${l.id}`} style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <button data-testid={`as-aktiv-${l.id}`} style={{ ...styles.tinyBtn, background: l.status !== "ad" ? "#1F6F5C" : "#F3F1EC", color: l.status !== "ad" ? "white" : "#5C5F58" }} onClick={() => upd({ lehrgaenge: akte.lehrgaenge.map((x) => (x.id === l.id ? { ...x, status: "aktiv", adSeit: "" } : x)) })}>aktiv</button>
                    <button data-testid={`as-ad-${l.id}`} style={{ ...styles.tinyBtn, background: l.status === "ad" ? "#5C5F58" : "#F3F1EC", color: l.status === "ad" ? "white" : "#5C5F58" }} onClick={() => upd({ lehrgaenge: akte.lehrgaenge.map((x) => (x.id === l.id ? { ...x, status: "ad", adSeit: x.adSeit || todayISO() } : x)) })}>a.D.</button>
                    {l.status === "ad" ? (<>
                      <span style={{ fontSize: 11, color: "#8A8C86" }}>a.D. seit</span>
                      <input style={{ ...styles.input, width: 135, padding: "4px 7px", fontSize: 12 }} type="date" value={l.adSeit || ""} onChange={(e) => upd({ lehrgaenge: akte.lehrgaenge.map((x) => (x.id === l.id ? { ...x, adSeit: e.target.value } : x)) })} />
                      <span style={{ fontSize: 10.5, color: "#A5A79F", flexBasis: "100%" }}>Außer Dienst: keine G26-Pflicht mehr, nicht mehr im Bereich Atemschutz.</span>
                    </>) : <span style={{ fontSize: 10.5, color: "#A5A79F" }}>Atemschutzträger: G26-Pflicht und Bereich Atemschutz.</span>}
                  </div>
                )}
                <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8 }}>
                  {l.photoUrl && <img src={l.photoUrl} alt="Nachweis" style={{ width: 70, height: 50, objectFit: "cover", borderRadius: 4, border: "1px solid #E2DFD6", cursor: "zoom-in" }} onClick={() => onOpenPhoto(l.photoUrl)} />}
                  <label style={styles.smallAddBtn}>
                    {uploadingId === l.id ? "Lädt hoch …" : <><Plus size={12} /> {l.photoPath ? "Foto ersetzen" : "Nachweis-Foto"}</>}
                    <input type="file" accept="image/*" data-testid={`lehrgang-foto-${l.id}`} style={{ display: "none" }} onChange={async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; setScanFuer(l.id); const g = await scanStart(f); setScanFuer(null); if (g) uploadLehrgangFoto(l.id, g); }} />
                  </label>
                  {scanFuer === l.id && scanDialog}
                </div>
              </div>
            ))}
            <button style={styles.smallAddBtn} onClick={() => upd({ lehrgaenge: [...akte.lehrgaenge, { id: uid(), titel: "", datum: "", photoPath: null }] })}><Plus size={12} /> Lehrgang hinzufügen</button>
          </AkteSection>
          )}

          {!jugendlicherZiel && !(jugendModus && fremdeAkte) && <AkteSection title="FÜHRERSCHEINKLASSEN">
            <ChipPicker options={FUEHRERSCHEIN_KLASSEN} selected={klassen} onToggle={(k) => onSetKlassen(target, klassen.includes(k) ? klassen.filter((x) => x !== k) : [...klassen, k])} />
            <div style={{ fontSize: 10.5, color: "#8A8C86", marginTop: 6 }}>Wird sofort gespeichert. Bestimmt, ob PKW/LKW bei der Führerscheinkontrolle und den Fahrzeugeinweisungen erscheinen. FF = Feuerwehrführerschein.</div>
          </AkteSection>}

          <AkteSection title="BEMERKUNG">
            <AkteField label="" type="textarea" value={akte.bemerkung} onChange={(v) => upd({ bemerkung: v })} placeholder="Freitext …" />
          </AkteSection>

          <div style={{ position: "sticky", bottom: 0, background: "#F3F1EC", padding: "10px 0 4px" }}>
            <button style={{ ...styles.saveBtn, width: "100%", opacity: dirty ? 1 : 0.6 }} disabled={saving || !dirty} onClick={() => save(akte)}>{saving ? "Speichert …" : dirty ? "Änderungen speichern" : "Alles gespeichert"}</button>
          </div>
        </>
      )}
    </div>
  );
}
