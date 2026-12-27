// netlify/functions/neujahrPush.js
// Neujahrs-Gruß per Push (seit 2.42): einmal am 1. Januar ab 9 Uhr (deutsche Zeit) an alle Mitglieder, ohne Animation.
// Läuft in der stündlichen Funktion (umfrage-erinnerung.js). Merker in kv_store „neujahrPush“ ({ jahr, am }) – nie doppelt.
// Nur am 1. Januar zwischen 9 und 20 Uhr (fiel die Funktion kurz aus, kommt der Gruß beim nächsten Lauf; danach nicht mehr).
// Wer die Benachrichtigungen pausiert hat, bekommt ihn nicht (macht send-push.js).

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
  return { jahr: Number(t.year), monat: Number(t.month), tag: Number(t.day), stunde: Number(t.hour) };
}

export const NEUJAHR_TITEL = "Grüße von der Feuerwehr";
export const neujahrText = (jahr) => `Ein gesundes und glückliches neues Jahr ${jahr} wünscht die Feuerwehr Regglisweiler dir und deiner Familie. Danke für Zeit, Einsatz und Rückhalt!`;

export async function pruefeNeujahrsPush(jetzt = new Date()) {
  const b = berlin(jetzt);
  if (!(b.monat === 1 && b.tag === 1 && b.stunde >= 9 && b.stunde <= 20)) return { gesendet: false };
  const [merker, roster, usersRes] = await Promise.all([getKv("neujahrPush"), getKv("roster"), db.from("app_users").select("name,blocked")]);
  if (merker && merker.jahr === b.jahr) return { gesendet: false, schon: true };
  await db.from("kv_store").upsert({ key: "neujahrPush", value: { jahr: b.jahr, am: jetzt.toISOString() }, updated_at: jetzt.toISOString() });
  const gesperrt = new Set(((usersRes && usersRes.data) || []).filter((u) => u.blocked).map((u) => u.name));
  const an = (Array.isArray(roster) ? roster : []).filter((r) => r && r.name && !r.gesperrt && !gesperrt.has(r.name)).map((r) => r.name);
  if (!an.length) return { gesendet: false };
  try {
    await sendPush({ httpMethod: "POST", intern: true, body: JSON.stringify({ an, title: NEUJAHR_TITEL, text: neujahrText(b.jahr), sender: "", url: "/" }) });
  } catch (e) { /* Push ist Zusatz */ }
  return { gesendet: true, an: an.length };
}
