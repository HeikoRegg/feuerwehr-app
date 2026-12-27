// netlify/functions/terminErinnerung.js
// Push-Erinnerung vor dem Anmeldeschluss eines Termins (seit 2.42). Läuft in der stündlichen Funktion
// (umfrage-erinnerung.js), kostet also keine zusätzliche Veröffentlichung.
//
// Regeln:
//  - Nur Termine, bei denen der Ersteller „Zusätzlich per Push erinnern“ angehakt hat (ev.anmeldeschlussPush)
//    und die einen Anmeldeschluss haben (ev.anmeldeschluss, Datum). Die Tage vorher kommen aus ev.anmeldeschlussReminderDays.
//  - Der Push geht EINMAL je Termin raus, sobald der Anmeldeschluss höchstens so viele Tage entfernt ist (heute eingeschlossen),
//    frühestens ab 9 Uhr und nur bis 20 Uhr (deutsche Zeit). Wurde der Termin erst innerhalb der Frist angelegt, kommt der Push
//    also am selben Tag ab 9 Uhr bzw. am nächsten Morgen.
//  - Empfänger: Mitglieder, die in einem der Bereiche des Termins sind und noch weder zu- noch abgesagt haben
//    (keine Gäste, keine gesperrten). Wer die Benachrichtigungen pausiert hat, bekommt nichts (macht send-push.js).
//  - Merker in kv_store „terminErinnerung“ ({ [terminId]: { am, anmeldeschluss } }): nie doppelt, auch nicht nach einer
//    späteren Änderung des Termins.

import { createClient } from "@supabase/supabase-js";
import { handler as sendPush } from "./send-push.js";

const db = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function getKv(key) {
  const { data } = await db.from("kv_store").select("value").eq("key", key).maybeSingle();
  return data ? data.value : null;
}

function berlin(d) {
  const t = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(d).filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
  return { iso: `${t.year}-${t.month}-${t.day}`, stunde: Number(t.hour) };
}
const tageZwischen = (vonIso, bisIso) => Math.round((Date.parse(bisIso + "T00:00:00Z") - Date.parse(vonIso + "T00:00:00Z")) / 864e5);
const datumDe = (iso) => { const [j, m, t] = String(iso).split("-"); return `${t}.${m}.${j}`; };
const bereicheVon = (ev) => (Array.isArray(ev.bereiche) && ev.bereiche.length ? ev.bereiche : ev.bereich ? [ev.bereich] : []);

export function erinnerungsText(ev, tage) {
  const titel = String(ev.title || "Termin").slice(0, 60);
  const wann = tage <= 0 ? "heute" : tage === 1 ? "morgen" : `am ${datumDe(ev.anmeldeschluss)}`;
  return {
    title: "📅 Kurze Erinnerung",
    text: `Hast du schon zu- oder abgesagt? Für „${titel}“ ist ${wann} Anmeldeschluss. Danke dir! 🙏`,
  };
}

export async function pruefeTerminErinnerungen(jetzt = new Date()) {
  const b = berlin(jetzt);
  if (b.stunde < 9 || b.stunde > 20) return { gesendet: 0, zeit: false };
  const [events, roster, usersRes, merker0] = await Promise.all([getKv("events"), getKv("roster"), db.from("app_users").select("name,blocked"), getKv("terminErinnerung")]);
  const liste = Array.isArray(events) ? events : [];
  const merker = merker0 && typeof merker0 === "object" ? { ...merker0 } : {};
  const gesperrtApp = new Set(((usersRes && usersRes.data) || []).filter((u) => u.blocked).map((u) => u.name));
  const mitglieder = (Array.isArray(roster) ? roster : []).filter((r) => r && r.name && !r.gesperrt && !gesperrtApp.has(r.name));

  const faellig = liste.filter((ev) => {
    if (!ev || !ev.id || !ev.anmeldeschluss || ev.anmeldeschlussPush !== true || merker[ev.id]) return false;
    const rest = tageZwischen(b.iso, ev.anmeldeschluss);
    const tage = Number.isFinite(Number(ev.anmeldeschlussReminderDays)) ? Math.max(0, Number(ev.anmeldeschlussReminderDays)) : 3;
    return rest >= 0 && rest <= tage;
  });

  let gesendet = 0;
  const ergebnis = [];
  for (const ev of faellig) {
    const bereiche = bereicheVon(ev);
    const an = mitglieder
      .filter((r) => (r.bereiche || []).some((x) => bereiche.includes(x)) && !(ev.responses || {})[r.name])
      .map((r) => r.name);
    // Merker zuerst, damit nichts doppelt rausgeht – auch wenn niemand mehr offen ist
    merker[ev.id] = { am: jetzt.toISOString(), anmeldeschluss: ev.anmeldeschluss, empfaenger: an.length };
    await db.from("kv_store").upsert({ key: "terminErinnerung", value: merker, updated_at: jetzt.toISOString() });
    if (!an.length) { ergebnis.push({ id: ev.id, empfaenger: 0 }); continue; }
    const { title, text } = erinnerungsText(ev, tageZwischen(b.iso, ev.anmeldeschluss));
    try {
      await sendPush({ httpMethod: "POST", intern: true, body: JSON.stringify({ an, title, text, sender: "", url: "/" }) });
      gesendet += an.length;
    } catch (e) { /* Push ist Zusatz */ }
    ergebnis.push({ id: ev.id, empfaenger: an.length });
  }

  // Alte Merker aufräumen (Termine, die es nicht mehr gibt, oder sehr alte)
  const ids = new Set(liste.map((ev) => ev && ev.id));
  const alt = Object.entries(merker).filter(([id, m]) => !ids.has(id) && m && Date.parse(m.am) < jetzt.getTime() - 90 * 864e5).map(([id]) => id);
  if (alt.length) {
    for (const id of alt) delete merker[id];
    await db.from("kv_store").upsert({ key: "terminErinnerung", value: merker, updated_at: jetzt.toISOString() });
  }
  return { gesendet, termine: ergebnis };
}
