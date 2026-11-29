// Dokument-Scanner (seit 2.41): Foto eines Papierdokuments zuschneiden und gerade ziehen.
// Benutzung: const [scanStart, scanDialog] = useDokumentScan(); … const f = await scanStart(datei); (null = abgebrochen) … {scanDialog}
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ScanLine, X } from "lucide-react";
import { styles } from "../lib/styles";
import { alsJpegDatei, bildLaden, eckenFinden, entzerren, filterAnwenden, standardEcken } from "../lib/dokumentScan";

const FILTER = [["dokument", "Dokument"], ["sw", "Schwarz-Weiß"], ["original", "Original"]];

function ScannerFenster({ file, onFertig, onAbbruch }) {
  const [schritt, setSchritt] = useState("laden"); // laden | ecken | vorschau
  const [quelle, setQuelle] = useState(null);
  const [ecken, setEcken] = useState(null);
  const [sicher, setSicher] = useState(true);
  const [filter, setFilter] = useState("dokument");
  const [entzerrt, setEntzerrt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState("");
  const anzeigeRef = useRef(null);
  const vorschauRef = useRef(null);
  const ziehen = useRef(-1);

  useEffect(() => {
    let weg = false;
    (async () => {
      try {
        const c = await bildLaden(file);
        if (weg) return;
        const r = eckenFinden(c);
        setQuelle(c); setEcken(r.ecken); setSicher(r.sicher); setSchritt("ecken");
      } catch (e) { if (!weg) onFertig(file); } // Bild nicht lesbar: einfach das Original weitergeben
    })();
    return () => { weg = true; };
  }, []);

  // Anzeigegröße der Ecken-Ansicht
  const maxB = Math.min(typeof window !== "undefined" ? window.innerWidth - 40 : 340, 420);
  const maxH = typeof window !== "undefined" ? Math.round(window.innerHeight * 0.55) : 420;
  const skala = quelle ? Math.min(maxB / quelle.width, maxH / quelle.height) : 1;
  const aw = quelle ? Math.round(quelle.width * skala) : 0, ah = quelle ? Math.round(quelle.height * skala) : 0;

  useEffect(() => {
    if (schritt !== "ecken" || !quelle || !anzeigeRef.current) return;
    const c = anzeigeRef.current; c.width = aw; c.height = ah;
    c.getContext("2d").drawImage(quelle, 0, 0, aw, ah);
  }, [schritt, quelle, aw, ah]);

  useEffect(() => {
    if (schritt !== "vorschau" || !entzerrt || !vorschauRef.current) return;
    const f = filterAnwenden(entzerrt, filter);
    const c = vorschauRef.current; c.width = f.width; c.height = f.height;
    c.getContext("2d").drawImage(f, 0, 0);
  }, [schritt, entzerrt, filter]);

  function punktAusEreignis(e) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(aw, Math.max(0, e.clientX - r.left)) / skala, y: Math.min(ah, Math.max(0, e.clientY - r.top)) / skala };
  }
  function bewegen(e) {
    if (ziehen.current < 0) return;
    const p = punktAusEreignis(e);
    setEcken((alt) => alt.map((q, i) => (i === ziehen.current ? p : q)));
  }

  async function zuschneiden() {
    setBusy(true); setFehler("");
    // kurz warten, damit die Anzeige „Wird berechnet“ erscheint
    await new Promise((r) => setTimeout(r, 30));
    try { setEntzerrt(entzerren(quelle, ecken)); setSchritt("vorschau"); }
    catch (e) { setFehler("Zuschneiden hat nicht geklappt. Bitte „Original verwenden“ wählen."); }
    setBusy(false);
  }
  async function uebernehmen() {
    setBusy(true); setFehler("");
    await new Promise((r) => setTimeout(r, 30));
    try { onFertig(await alsJpegDatei(filterAnwenden(entzerrt, filter))); }
    catch (e) { setFehler("Das Bild konnte nicht gespeichert werden."); setBusy(false); }
  }

  const knopf = { ...styles.saveBtn, flex: "none", width: "100%", gap: 6 };
  const knopfLeise = { background: "white", color: "#2C2F2A", border: "1px solid #D9D6CC", borderRadius: 6, padding: "10px 12px", fontSize: 13.5, fontWeight: 600, width: "100%", cursor: "pointer" };

  return (
    <div style={{ ...styles.modalBackdrop, zIndex: 140, alignItems: "center", justifyContent: "center", padding: 10 }} data-testid="scanner">
      <div style={{ background: "#F3F1EC", borderRadius: 14, padding: "14px 14px 16px", width: "100%", maxWidth: 460, maxHeight: "96vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <div style={{ ...styles.modalTitle, display: "flex", alignItems: "center", gap: 6 }}><ScanLine size={17} /> Dokument zuschneiden</div>
          <button style={styles.iconBtn} aria-label="Abbrechen" data-testid="scanner-x" onClick={onAbbruch}><X size={18} color="#5C5F58" /></button>
        </div>

        {schritt === "laden" && <div data-testid="scanner-laden" style={{ padding: "40px 0", textAlign: "center", fontSize: 13, color: "#8A8C86" }}>Foto wird geladen …</div>}

        {schritt === "ecken" && quelle && ecken && (
          <>
            <div data-testid="scanner-hinweis" style={{ fontSize: 12, color: sicher ? "#2E7D4F" : "#B26A00", marginBottom: 8, lineHeight: 1.4 }}>
              {sicher ? "Das Blatt wurde erkannt. Mit dem Finger kannst du die vier Ecken nachziehen." : "Das Blatt wurde nicht sicher erkannt. Bitte ziehe die vier Ecken an die Ecken des Blattes."}
            </div>
            <div style={{ position: "relative", width: aw, height: ah, margin: "0 auto 10px", touchAction: "none" }}>
              <canvas ref={anzeigeRef} data-testid="scanner-bild" style={{ display: "block", width: aw, height: ah, borderRadius: 4 }} />
              <svg width={aw} height={ah} style={{ position: "absolute", left: 0, top: 0, touchAction: "none" }} data-testid="scanner-ecken"
                onPointerMove={bewegen} onPointerUp={() => { ziehen.current = -1; }} onPointerCancel={() => { ziehen.current = -1; }}>
                <polygon points={ecken.map((p) => `${p.x * skala},${p.y * skala}`).join(" ")} fill="rgba(193,39,45,0.12)" stroke="#C1272D" strokeWidth="2" />
                {ecken.map((p, i) => (
                  <g key={i} data-testid={`scanner-ecke-${i}`} onPointerDown={(e) => { ziehen.current = i; try { e.currentTarget.ownerSVGElement.setPointerCapture(e.pointerId); } catch (x) { /* egal */ } e.preventDefault(); }} style={{ cursor: "grab" }}>
                    <circle cx={p.x * skala} cy={p.y * skala} r="22" fill="transparent" />
                    <circle cx={p.x * skala} cy={p.y * skala} r="10" fill="white" stroke="#C1272D" strokeWidth="3" />
                  </g>
                ))}
              </svg>
            </div>
            {fehler && <div style={{ ...styles.errorText, marginBottom: 8 }}>{fehler}</div>}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button style={knopf} disabled={busy} onClick={zuschneiden} data-testid="scanner-zuschneiden">{busy ? "Wird berechnet …" : "Zuschneiden"}</button>
              <div style={{ display: "flex", gap: 8 }}>
                <button style={knopfLeise} disabled={busy} data-testid="scanner-neu" onClick={() => { const r = eckenFinden(quelle); setEcken(r.ecken); setSicher(r.sicher); }}>Neu erkennen</button>
                <button style={knopfLeise} disabled={busy} data-testid="scanner-ganz" onClick={() => setEcken(standardEcken(quelle.width, quelle.height, 0.02))}>Ganzes Bild</button>
              </div>
              <button style={knopfLeise} disabled={busy} data-testid="scanner-original" onClick={() => onFertig(file)}>Original verwenden (ohne Zuschneiden)</button>
            </div>
          </>
        )}

        {schritt === "vorschau" && entzerrt && (
          <>
            <div style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
              {FILTER.map(([k, t]) => (
                <button key={k} data-testid={`scanner-filter-${k}`} aria-pressed={filter === k} onClick={() => setFilter(k)}
                  style={{ padding: "6px 11px", borderRadius: 16, fontSize: 12.5, fontWeight: 600, cursor: "pointer", border: "1px solid " + (filter === k ? "#C1272D" : "#D9D6CC"), background: filter === k ? "#C1272D" : "white", color: filter === k ? "white" : "#2C2F2A" }}>{t}</button>
              ))}
            </div>
            <div style={{ background: "#E7E4DB", borderRadius: 6, padding: 6, marginBottom: 10, textAlign: "center" }}>
              <canvas ref={vorschauRef} data-testid="scanner-vorschau" style={{ maxWidth: "100%", maxHeight: "55vh", boxShadow: "0 1px 4px rgba(0,0,0,0.25)" }} />
            </div>
            {fehler && <div style={{ ...styles.errorText, marginBottom: 8 }}>{fehler}</div>}
            <div style={{ display: "flex", gap: 8 }}>
              <button style={knopfLeise} disabled={busy} data-testid="scanner-zurueck" onClick={() => setSchritt("ecken")}>Zurück</button>
              <button style={{ ...knopf, flex: 1 }} disabled={busy} data-testid="scanner-uebernehmen" onClick={uebernehmen}>{busy ? "Speichert …" : "Übernehmen"}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// Gibt [start, dialog] zurück. `start(datei)` öffnet das Fenster und liefert die fertige JPEG-Datei (oder null bei Abbruch).
export function useDokumentScan() {
  const [anfrage, setAnfrage] = useState(null);
  const start = useCallback((file) => new Promise((resolve) => {
    if (!file || !file.type || !/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type)) { resolve(file || null); return; }
    setAnfrage({ file, resolve });
  }), []);
  const fertig = (f) => { const a = anfrage; setAnfrage(null); if (a) a.resolve(f); };
  const dialog = anfrage ? <ScannerFenster key={anfrage.file.name + anfrage.file.size} file={anfrage.file} onFertig={fertig} onAbbruch={() => fertig(null)} /> : null;
  return [start, dialog];
}
