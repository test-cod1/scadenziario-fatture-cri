// ============================================================
//  Cloudflare Pages Function — Calcolo percorso (km e durata)
//  Endpoint: POST /api/route   body: { coordinates:[[lon,lat],...], avoidTolls }
//
//  Proxy verso OpenRouteService Directions. Richiede env.ORS_KEY
//  (vedi istruzioni in functions/api/geocode.js).
// ============================================================

import { requireUser, ruoloSezione } from '../_lib/auth.js';
import { consumaQuota, errore429 } from '../_lib/quota.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  const user = await requireUser(request, env);
  if (!user) return json({ error: 'Accesso non autorizzato: effettua il login.' }, 401);

  // Non basta essere autenticati: la chiave OpenRouteService (e la quota
  // giornaliera che ci sta dietro) e' di questa sezione, quindi la puo'
  // consumare solo chi e' autorizzato ai trasporti.
  // Indirizzi e percorsi servono a compilare un preventivo: chi ha la sola
  // visualizzazione non ne compila, e non spende la quota di tutti.
  const ruolo = await ruoloSezione(request, env, 'trasporti');
  if (!ruolo) {
    return json({ error: 'Non sei autorizzato ad accedere ai trasporti lunghi: chiedi a un amministratore del portale.' }, 403);
  }
  if (ruolo === 'lettore') {
    return json({ error: 'Hai accesso ai trasporti lunghi in sola visualizzazione.' }, 403);
  }
  if (!env.ORS_KEY) return json({ error: 'Chiave OpenRouteService non configurata (ORS_KEY).' }, 500);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Body non valido.' }, 400); }
  // `body?.`: il JSON "null" è valido e request.json() lo restituisce così
  // com'è; leggerne un campo mandava la function in eccezione (sul Worker
  // l'errore 1101, senza nemmeno le intestazioni di sicurezza).
  const coordinates = body?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2 || coordinates.length > 25) {
    return json({ error: 'Servono tra 2 e 25 coordinate.' }, 400);
  }
  const valid = coordinates.every(c =>
    Array.isArray(c) && c.length === 2 &&
    Number.isFinite(c[0]) && c[0] >= -180 && c[0] <= 180 &&
    Number.isFinite(c[1]) && c[1] >= -90 && c[1] <= 90);
  if (!valid) return json({ error: 'Coordinate non valide.' }, 400);

  // Tetto giornaliero per persona: la quota esterna e' di tutto il
  // Comitato, non di chi la sta spendendo (vedi _lib/quota.js).
  const quota = await consumaQuota(request, env, 'route');
  if (!quota.ok) return json(errore429('route', quota), 429);

  const payload = { coordinates };
  if (body?.avoidTolls) payload.options = { avoid_features: ['tollways'] };

  let res;
  try {
    res = await fetch('https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson', {
      method: 'POST',
      headers: {
        'Authorization': env.ORS_KEY,
        'Content-Type': 'application/json',
        'Accept': 'application/geo+json',
      },
      body: JSON.stringify(payload),
    });
  } catch (e) { return json({ error: 'OpenRouteService non raggiungibile.' }, 502); }

  if (!res.ok) {
    // Il dettaglio di OpenRouteService va nei log, non al browser, e il suo
    // codice non diventa il nostro: un 401/403 della NOSTRA chiave arrivava
    // al portale come «non sei autorizzato». Resta distinto solo il caso
    // utile a chi compila: fra quei punti un percorso non c'è (400/404).
    let dettaglio = '';
    try { const e = await res.json(); dettaglio = e?.error?.message || e?.error || ''; } catch {}
    console.error(`[route] OpenRouteService ${res.status}: ${String(dettaglio).slice(0, 300)}`);
    if (res.status === 400 || res.status === 404) {
      return json({ error: 'Nessun percorso stradale trovato fra questi punti: controlla gli indirizzi.' }, 422);
    }
    return json({ error: 'Calcolo del percorso non disponibile in questo momento: riprova tra poco o inserisci i km a mano.' }, 502);
  }
  let data;
  try { data = await res.json(); }
  catch { return json({ error: 'Risposta non valida dal servizio dei percorsi.' }, 502); }
  return json(data);
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
