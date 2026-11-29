// Jahreszeiten-Deko (seit 2.40; Ostern = Korb mit Eiern, Sommer = Cocktail seit 2.41): kleines Motiv am Löwen im Kopf und kurzer Schneefall beim Öffnen der App im Winter.
import React, { useEffect, useMemo, useState } from "react";

// Kleine Nikolausmütze, sitzt schräg auf dem Löwen
function Muetze() {
  return (
    <svg data-testid="deko-muetze" width="22" height="17" viewBox="0 0 44 34" style={{ position: "absolute", top: -9, left: 7, transform: "rotate(-14deg)", pointerEvents: "none" }} aria-hidden="true">
      <path d="M4 26 C10 10, 24 2, 36 6 C32 12, 34 18, 38 24 Z" fill="#C8102E" />
      <circle cx="38" cy="25" r="4.5" fill="#fff" />
      <rect x="1" y="23" width="30" height="8" rx="4" fill="#fff" />
    </svg>
  );
}

// Osterkorb mit drei bunten Eiern (seit 2.41)
function Osterkorb() {
  return (
    <svg data-testid="deko-korb" width="25" height="22.5" viewBox="0 0 60 54" style={{ position: "absolute", right: -6, bottom: -6, pointerEvents: "none", filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.35))" }} aria-hidden="true">
      <ellipse cx="17" cy="22" rx="9" ry="12" fill="#E8618C" transform="rotate(-16 17 22)" />
      <path d="M9 21 q8 -4 16 2" stroke="#fff" strokeWidth="2" fill="none" transform="rotate(-16 17 22)" />
      <ellipse cx="43" cy="22" rx="9" ry="12" fill="#4FA8E0" transform="rotate(16 43 22)" />
      <path d="M35 23 q8 4 16 -2" stroke="#fff" strokeWidth="2" fill="none" transform="rotate(16 43 22)" />
      <ellipse cx="30" cy="19" rx="9.5" ry="13" fill="#F2C94C" />
      <circle cx="26" cy="15" r="1.9" fill="#E8618C" /><circle cx="34" cy="20" r="1.9" fill="#4FA8E0" /><circle cx="29" cy="25" r="1.9" fill="#7BC67E" />
      <path d="M6 28 q24 -9 48 0 l-5 22 q-19 5 -38 0 z" fill="#C9954A" />
      <path d="M9 35 h42 M11 41 h38 M13 46 h34" stroke="#A8782F" strokeWidth="1.4" />
      <path d="M20 29 v21 M30 29 v22 M40 29 v21" stroke="#A8782F" strokeWidth="1.4" />
      <path d="M6 28 q24 -9 48 0" fill="none" stroke="#A8782F" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

// Cocktail mit Papierschirmchen (seit 2.41)
function Cocktail() {
  return (
    <svg data-testid="deko-cocktail" width="17" height="21.5" viewBox="0 0 44 56" style={{ position: "absolute", right: -4, bottom: -5, pointerEvents: "none", filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.35))" }} aria-hidden="true">
      <path d="M13 22 L33 4" stroke="#E8618C" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M13 22 L33 4" stroke="#fff" strokeWidth="1.2" strokeDasharray="3 3.5" strokeLinecap="round" />
      <path d="M12 26 V10" stroke="#8C6A4A" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M2 11 q10 -12 20 0 z" fill="#4FA8E0" />
      <path d="M2 11 q5 -12 10 -12 v12 z" fill="#fff" opacity="0.9" />
      <path d="M5 26 h34 l-14 17 v8 h-6 v-8 z" fill="#FF8A3D" />
      <path d="M5 26 h34 l-14 17 v8 h-6 v-8 z" fill="none" stroke="#F4F0E6" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M14 55 h16" stroke="#F4F0E6" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="37" cy="26" r="6.5" fill="#FFB347" /><circle cx="37" cy="26" r="4.2" fill="#FFD27A" />
      <path d="M32 26 h10 M37 21 v10" stroke="#FFB347" strokeWidth="1" />
    </svg>
  );
}

const MOTIV = {
  advent: { zeichen: "🎄", titel: "Frohe Adventszeit" },
  ostern: { titel: "Frohe Ostern" },
  sommer: { titel: "Schöne Sommerpause" },
};

// Legt sich um das Logo im Kopf; ohne Motiv nur das Logo.
export function KopfDeko({ motiv, children }) {
  const m = motiv ? MOTIV[motiv] : null;
  return (
    <span style={{ position: "relative", display: "inline-flex" }} data-testid={m ? `deko-${motiv}` : undefined} title={m ? m.titel : undefined}>
      {children}
      {motiv === "advent" && <Muetze />}
      {motiv === "ostern" && <Osterkorb />}
      {motiv === "sommer" && <Cocktail />}
      {m && m.zeichen && (
        <span aria-hidden="true" style={{ position: "absolute", right: -9, bottom: -4, fontSize: 13, lineHeight: 1, pointerEvents: "none", filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.35))" }}>{m.zeichen}</span>
      )}
    </span>
  );
}

// Schneefall über der ganzen App, ein paar Sekunden lang, dann ausblenden. Blockiert keine Eingaben.
export function Schneefall({ dauer = 4500 }) {
  const ruhig = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [an, setAn] = useState(!ruhig);
  const [aus, setAus] = useState(false);
  useEffect(() => {
    if (ruhig) return undefined;
    const t1 = setTimeout(() => setAus(true), dauer - 900);
    const t2 = setTimeout(() => setAn(false), dauer);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);
  const flocken = useMemo(() => Array.from({ length: 46 }, (_, i) => ({
    links: Math.random() * 100, groesse: 4 + Math.random() * 7, verz: Math.random() * 1.6, dauer: 2.6 + Math.random() * 2.2, drift: (Math.random() - 0.5) * 60, i,
  })), []);
  if (!an) return null;
  return (
    <div data-testid="schneefall" aria-hidden="true" style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 200, overflow: "hidden", opacity: aus ? 0 : 1, transition: "opacity 0.9s ease", background: "linear-gradient(180deg, rgba(220,232,245,0.28), rgba(255,255,255,0))" }}>
      <style>{`@keyframes ffwSchnee { from { transform: translate3d(0,-20px,0); } to { transform: translate3d(var(--drift), 105vh, 0); } }`}</style>
      {flocken.map((f) => (
        <span key={f.i} style={{ position: "absolute", top: -12, left: `${f.links}%`, width: f.groesse, height: f.groesse, borderRadius: "50%", background: "white", boxShadow: "0 0 4px rgba(120,150,190,0.55)", opacity: 0.9,
          animation: `ffwSchnee ${f.dauer}s linear ${f.verz}s forwards`, "--drift": `${f.drift}px` }} />
      ))}
    </div>
  );
}
