// ============================================================
//  Cloudflare Worker Function — Estrazione campi da fattura ATTIVA (PDF/immagine)
//  Endpoint: POST /api/estrai-fattura-attiva
//  Body: { filename, mimeType, dataBase64 }  (file codificato in base64)
//
//  Stesso proxy verso Gemini di estrai-fattura.js, ma il prompt istruisce il
//  modello a leggere il CLIENTE destinatario (fattura emessa da noi), non
//  l'emittente: è l'unica differenza che conta per una fattura attiva.
// ============================================================

import { requireUser, ruoloSezione } from '../_lib/auth.js';
import { consumaQuota, errore429 } from '../_lib/quota.js';
import { MODELLO_GEMINI, RAGIONAMENTO_GEMINI } from '../_lib/gemini.mjs';
import { normalizzaPartitaIva } from '../../js/lib/xmlFattura.js';

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    cliente: { type: 'STRING', description: 'Nome del cliente destinatario della fattura (il soggetto a cui viene fatturato, NON chi emette il documento)' },
    partita_iva: { type: 'STRING', description: 'Partita IVA (con prefisso del paese, es. IT01234567890) o, se manca, codice fiscale della controparte indicata sopra' },
    numero_fattura: { type: 'STRING', description: 'Numero della fattura' },
    data_fattura: { type: 'STRING', description: 'Data di emissione della fattura, formato YYYY-MM-DD' },
    importo: { type: 'NUMBER', description: 'Importo totale della fattura (numero, punto decimale, senza simbolo di valuta)' },
    metodo_pagamento: { type: 'STRING', description: 'Modalità di incasso se indicata: bonifico, RIBA, RID, contanti, altro' },
    note: { type: 'STRING', description: 'Eventuali dettagli utili non altrimenti catalogabili (es. rate/acconti indicati nel documento)' },
    nota_credito: { type: 'BOOLEAN', description: 'true se il documento è una NOTA DI CREDITO (storno di una fattura precedente, tipo documento TD04/TD08), altrimenti false' },
    riferimento: { type: 'STRING', description: 'Solo per le note di credito: numero della fattura che il documento storna, se indicato' },
  },
  required: ['cliente', 'importo'],
};

const PROMPT = `Sei un assistente contabile. Analizza il documento allegato (una fattura di vendita EMESSA da noi verso un cliente) ed estrai i campi richiesti secondo lo schema JSON fornito. Il campo "cliente" deve riportare il destinatario/acquirente del documento (chi deve pagare), MAI la ragione sociale di chi ha emesso la fattura. Usa il formato data YYYY-MM-DD. Se un campo non è presente nel documento, omettilo o lascialo vuoto: non inventare valori. Per l'importo usa sempre il totale finale del documento (IVA inclusa). Per metodo_pagamento restituisci SOLO una di queste parole, senza codici né altro testo: bonifico, RIBA, RID, contanti, altro. Se il documento indica una ritenuta d'acconto o l'IVA in split payment (scissione dei pagamenti), in "importo" metti la cifra effettivamente da pagare (totale meno ritenuta e/o IVA scissa) e scrivi in "note" il totale del documento e le voci sottratte.`;

export async function onRequestPost(context) {
  const { request, env } = context;
  const user = await requireUser(request, env);
  if (!user) return json({ error: 'Accesso non autorizzato: effettua il login.' }, 401);

  // Vedi il commento gemello in estrai-fattura.js: un account non ancora
  // abilitato ha un token valido e poteva esaurire la quota Gemini di tutti.
  const ruolo = await ruoloSezione(request, env, 'scadenziario');
  if (!ruolo) {
    return json({ error: 'Non sei autorizzato ad accedere allo scadenziario: chiedi a un amministratore del portale.' }, 403);
  }
  // Chi ha la sola visualizzazione non registra fatture: la lettura AI non gli serve.
  if (ruolo === 'lettore') {
    return json({ error: 'Hai accesso allo scadenziario in sola visualizzazione.' }, 403);
  }

  if (!env.GEMINI_API_KEY) return json({ error: 'Chiave Gemini non configurata (GEMINI_API_KEY).' }, 500);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Body non valido.' }, 400); }
  const { mimeType, dataBase64 } = body || {};
  if (!dataBase64 || !mimeType) return json({ error: 'File mancante.' }, 400);
  if (!/^application\/pdf$|^image\//.test(mimeType)) return json({ error: 'Formato file non supportato (usa PDF o immagine).' }, 400);
  if (dataBase64.length > 20_000_000) return json({ error: 'File troppo grande.' }, 413);

  // Tetto giornaliero per persona: la quota esterna e' di tutto il
  // Comitato, non di chi la sta spendendo (vedi _lib/quota.js).
  const quota = await consumaQuota(request, env, 'estrai-fattura');
  if (!quota.ok) return json(errore429('estrai-fattura', quota), 429);

  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${MODELLO_GEMINI}:generateContent`;
  const payload = {
    contents: [{
      parts: [
        { text: PROMPT },
        { inline_data: { mime_type: mimeType, data: dataBase64 } },
      ],
    }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: SCHEMA,
      temperature: 0,
      thinkingConfig: RAGIONAMENTO_GEMINI,
    },
  };

  let res;
  try {
    res = await fetch(apiUrl, {
      method: 'POST',
      // La chiave nell'intestazione e non nell'indirizzo (?key=…), che finisce
      // nei log di chi lo attraversa, compresa l'osservabilità di Cloudflare.
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify(payload),
    });
  } catch {
    return json({ error: 'Gemini non raggiungibile.' }, 502);
  }
  if (!res.ok) {
    if (res.status === 429) return json({ error: 'Quota gratuita giornaliera di Gemini esaurita: riprova più tardi.' }, 429);
    // Il testo di Gemini va nei log, non al browser, e il suo codice non
    // diventa il nostro: un 403 della NOSTRA chiave arrivava al portale come
    // «non autorizzato». Distinto resta solo il file che Gemini non sa
    // leggere (400), perché lì chi carica può fare qualcosa.
    let dettaglio = '';
    try { const e = await res.json(); dettaglio = e?.error?.message || ''; } catch {}
    console.error(`[estrai-fattura] Gemini ${res.status}: ${String(dettaglio).slice(0, 300)}`);
    if (res.status === 400) return json({ error: 'Il documento non si è potuto leggere: prova con un altro file o compila i campi a mano.' }, 422);
    return json({ error: 'Lettura automatica non disponibile in questo momento: riprova tra poco o compila i campi a mano.' }, 502);
  }

  let data;
  try { data = await res.json(); }
  catch { return json({ error: 'Risposta AI non interpretabile.' }, 502); }
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return json({ error: 'Risposta AI vuota: il documento potrebbe non essere leggibile.' }, 502);

  let estratti;
  try { estratti = JSON.parse(text); } catch { return json({ error: 'Risposta AI non interpretabile.' }, 502); }

  // La partita IVA nella stessa forma di quella letta dall'XML (IT + 11 cifre,
  // senza spazi): l'AI la restituisce a volte senza paese o con gli spazi, e
  // il confronto per stringa la faceva sembrare un altro soggetto (Report,
  // controllo dei doppioni, abbinamento delle note di credito).
  if (estratti && typeof estratti === 'object' && 'partita_iva' in estratti) {
    estratti.partita_iva = normalizzaPartitaIva(estratti.partita_iva);
  }

  return json({ estratti });
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
