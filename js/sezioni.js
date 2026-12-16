// ============================================================
//  SEZIONI DEL PORTALE
//  Elenco unico da cui si generano la home, il menu laterale e il pannello
//  delle autorizzazioni: aggiungere una sezione qui (con lo stesso id
//  presente nella tabella public.sezioni su Supabase) la fa comparire in
//  tutti e tre i posti senza altre modifiche.
//
//  tipo:
//    'interna' → la sezione vive dentro questo portale, su #/<id>/...
// ============================================================
import { ID_SEZIONI } from './sezioniIds.js';

// Icone delle card, disegnate a mano in SVG: alla dimensione della home le
// emoji cambiano forma e colore da un sistema all'altro, mentre qui il tratto
// è lo stesso ovunque e segue il colore del testo. Nel menu laterale, dove
// sono grandi come una riga di testo, si usa invece l'emoji del campo
// `emoji`: costa niente e sulla barra del telefono si legge meglio.
const ICONE = {
  scadenziario: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="5" y="3" width="23" height="30" rx="3"/><path d="M11 12h11M11 19h7M11 26h9"/></svg>`,
  formazione: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M18 3 27 12 18 21 9 12Z"/><path d="M18 21v5"/><path d="M7 26h22"/><circle cx="18" cy="31" r="2.4"/></svg>`,
  trasporti: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="2" y="9" width="18" height="13" rx="2"/><path d="M20 13h6l6 5v4H20z"/><circle cx="9" cy="27" r="3.2"/><circle cx="25" cy="27" r="3.2"/></svg>`,
  assistenze: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M18 3 30 7v10c0 7.6-5 13.2-12 16-7-2.8-12-8.4-12-16V7z"/><path d="M18 12v10M13 17h10"/></svg>`,
  straordinari: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="18" cy="20" r="13"/><path d="M18 13v7l5 3"/><path d="M13 3h10"/></svg>`,
  // Un organigramma: chi sta sopra e i rami che ne dipendono. È il disegno
  // che dice "direzione" senza ricorrere a una scrivania o a una cravatta.
  direttore: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="12" y="3" width="12" height="9" rx="2"/><path d="M18 12v6M8 24v-6h20v6"/>
    <rect x="2" y="24" width="12" height="9" rx="2"/><rect x="22" y="24" width="12" height="9" rx="2"/></svg>`,
  // Tre colonne e la linea dell'andamento che ci passa sopra: il disegno
  // di un'analisi, non di un singolo grafico a torta — che avrebbe
  // promesso una pagina sola invece di una sezione.
  analisi: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 4v27h27"/><path d="M11 25v-6M18 25v-12M25 25v-9"/><path d="M10 13 17 7l5 4 8-6"/></svg>`,
  // Una clessidra: il tempo che passa verso una data, che è tutto quello
  // che una scadenza è — di qualunque tipo sia.
  scadenze: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 3h18M9 33h18"/><path d="M11 3c0 8 14 9 14 15S11 25 11 33"/><path d="M25 3c0 8-14 9-14 15s14 7 14 15"/><path d="M14 29h8"/></svg>`,
  // Una tessera: la foto a sinistra e le righe dei dati, cioè una patente.
  patenti: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="2" y="7" width="32" height="22" rx="3"/><circle cx="11" cy="16" r="3.2"/><path d="M6 24c1-3 3-4 5-4s4 1 5 4"/><path d="M20 14h9M20 19h9M20 24h6"/></svg>`,
  // Una villa: il tetto a capanna, le colonne e il portone. Il progetto è
  // il recupero delle ville di Via Sturla.
  sturline: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 14 18 4l15 10"/><path d="M6 14v18M30 14v18M3 32h30"/><path d="M11 18v9M25 18v9"/><path d="M15 32v-7a3 3 0 0 1 6 0v7"/></svg>`,
  // Un blocco appunti con la lista dei passi spuntati: una procedura è
  // una sequenza di cose da fare, nell'ordine giusto.
  procedure: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="6" y="5" width="24" height="28" rx="3"/><path d="M13 3h10v5H13z"/><path d="m11 15 2 2 3-3M19 16h6M11 24l2 2 3-3M19 25h6"/></svg>`,
  // Un letto visto di fianco, con il cuscino: la sezione è l'accoglienza
  // delle famiglie nelle stanze delle ville di Via Sturla.
  accoglienza: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 8v22M3 24h30v6M33 24v-5a4 4 0 0 0-4-4H15v9"/><rect x="6" y="16" width="7" height="5" rx="2"/></svg>`,
};

export const SEZIONI = [
  {
    id: 'scadenziario',
    label: 'Scadenziario',
    descrizione: 'Fatture fornitori e clienti, scadenze e proposte di pagamento.',
    emoji: '🧾',
    colore: '#EE0000',
    ombra: 'rgba(238,0,0,.25)',
    tipo: 'interna',
    // Rotta di ingresso: lo scadenziario ha due sotto-sezioni (passive/attive)
    // e parte dalle passive, come faceva quando era l'intera applicazione.
    home: '#/scadenziario/passive/fatture',
    // Copione del tour guidato (js/tour/): il pulsante 🎓 compare solo nelle
    // sezioni che ne dichiarano uno, e il file si carica al primo clic.
    tour: () => import('./tour/scadenziario.js'),
    icona: ICONE.scadenziario,
  },
  {
    id: 'formazione',
    label: 'Formazione Esterna',
    descrizione: 'Preventivi, corsi effettuati e statistiche della formazione ad aziende ed enti.',
    emoji: '🎓',
    colore: '#1a1d23',
    ombra: 'rgba(0,0,0,.2)',
    tipo: 'interna',
    home: '#/formazione/nuovo',
    menu: [
      { id: 'preventivi', icon: '📋', label: 'Preventivi', attivoAnche: ['preventivo'] },
      { id: 'nuovo', icon: '➕', label: 'Nuovo preventivo', scrive: true },
      { id: 'corsi', icon: '📅', label: 'Corsi', attivoAnche: ['corso'] },
      { id: 'statistiche', icon: '📊', label: 'Statistiche' },
      { id: 'rubrica', icon: '📇', label: 'Rubrica committenti' },
      { id: 'impostazioni', icon: '⚙️', label: 'Impostazioni' },
    ],
    tour: () => import('./tour/formazione.js'),
    icona: ICONE.formazione,
  },
  {
    id: 'trasporti',
    label: 'Trasporti lunghi',
    descrizione: 'Preventivi per i trasporti sanitari fuori Genova.',
    emoji: '🚐',
    colore: '#6b7280',
    ombra: 'rgba(0,0,0,.15)',
    tipo: 'interna',
    home: '#/trasporti/nuovo',
    tour: () => import('./tour/trasporti.js'),
    // Menu interno della sezione (barra laterale, e barra in basso sul
    // telefono). Le impostazioni sono qui e non fra le voci riservate agli
    // admin perché sono i parametri di calcolo di tutti i giorni: nel
    // gestionale da cui arriva questa sezione li modificava anche
    // l'operatore, e cambiare la regola nel trasloco avrebbe tolto una
    // funzione a chi la usava.
    menu: [
      { id: 'preventivi', icon: '📋', label: 'Preventivi', attivoAnche: ['preventivo'] },
      { id: 'nuovo', icon: '➕', label: 'Nuovo preventivo', scrive: true },
      { id: 'impostazioni', icon: '⚙️', label: 'Impostazioni' },
    ],
    icona: ICONE.trasporti,
  },
  {
    id: 'assistenze',
    label: 'Assistenze sanitarie',
    descrizione: 'Servizi di assistenza a manifestazioni ed eventi.',
    emoji: '⛑️',
    colore: '#374151',
    ombra: 'rgba(0,0,0,.18)',
    tipo: 'interna',
    home: '#/assistenze/nuovo',
    menu: [
      { id: 'preventivi', icon: '📋', label: 'Preventivi', attivoAnche: ['preventivo'] },
      { id: 'nuovo', icon: '➕', label: 'Nuovo preventivo', scrive: true },
      { id: 'rubrica', icon: '📇', label: 'Rubrica clienti' },
      { id: 'impostazioni', icon: '⚙️', label: 'Impostazioni' },
    ],
    tour: () => import('./tour/assistenze.js'),
    icona: ICONE.assistenze,
  },
  {
    id: 'straordinari',
    label: 'Straordinari',
    descrizione: 'Ore in più richieste ai dipendenti dalla centrale operativa.',
    emoji: '🕒',
    colore: '#0f766e',
    ombra: 'rgba(15,118,110,.22)',
    tipo: 'interna',
    home: '#/straordinari/registro',
    // Le impostazioni stanno nel menu della sezione e non fra le voci
    // riservate agli admin (dove sta quella dello scadenziario) perché la
    // pagina si apre anche in sola lettura: chi registra deve poter vedere
    // quali causali sono state configurate.
    menu: [
      { id: 'registro', icon: '📋', label: 'Registro', attivoAnche: ['registrazione'] },
      { id: 'nuovo', icon: '➕', label: 'Registra ore', scrive: true },
      { id: 'riepilogo', icon: '📅', label: 'Riepilogo mensile' },
      { id: 'dipendenti', icon: '👤', label: 'Dipendenti' },
      { id: 'impostazioni', icon: '⚙️', label: 'Impostazioni' },
    ],
    tour: () => import('./tour/straordinari.js'),
    icona: ICONE.straordinari,
  },
  {
    id: 'direttore',
    label: 'Direttore',
    descrizione: 'Gli impegni della direzione, per urgenza, importanza e scadenza, la to-do list di ogni giornata e le idee da valutare.',
    emoji: '🧭',
    colore: '#1e40af',
    ombra: 'rgba(30,64,175,.22)',
    tipo: 'interna',
    home: '#/direttore/impegni',
    menu: [
      { id: 'impegni', icon: '🗒️', label: 'Impegni', attivoAnche: ['impegno'] },
      // Il piano del giorno è personale e si scrive soltanto: chi ha la
      // sezione in sola visualizzazione non ne ha uno, quindi niente voce.
      { id: 'giornata', icon: '✅', label: 'Giornata', scrive: true },
      { id: 'calendario', icon: '📅', label: 'Calendario' },
      { id: 'idee', icon: '💡', label: 'Idee' },
      { id: 'nuovo', icon: '➕', label: 'Nuovo impegno', scrive: true },
    ],
    tour: () => import('./tour/direttore.js'),
    icona: ICONE.direttore,
  },
  {
    id: 'analisi',
    label: 'Analisi',
    descrizione: 'I centri di costo: quanto è costata e quanto ha reso ogni attività.',
    emoji: '📊',
    // Un viola profondo, non acceso: le card della home sono tutte scure
    // tranne quella rossa dello scadenziario, che è l'unico colore
    // dell'Associazione e deve restare la sola a spiccare.
    colore: '#5b21b6',
    ombra: 'rgba(91,33,182,.22)',
    tipo: 'interna',
    home: '#/analisi/centri',
    // Analisi è nata per avere più sottosezioni: i centri di costo sono la
    // prima. Le prossime si aggiungono qui e in js/analisi/sezione.js.
    menu: [
      { id: 'centri', icon: '🎯', label: 'Centri di costo', attivoAnche: ['centro'] },
    ],
    tour: () => import('./tour/analisi.js'),
    icona: ICONE.analisi,
  },
  {
    id: 'scadenze',
    label: 'Scadenze',
    descrizione: 'Assicurazioni, bolli, revisioni, contratti, certificazioni: tutto quello che scade, per tempo.',
    emoji: '⏰',
    // Un ambra scuro: la sezione è un promemoria, e il colore lo dice senza
    // confondersi con il rosso dello scadenziario.
    colore: '#92400e',
    ombra: 'rgba(146,64,14,.22)',
    tipo: 'interna',
    home: '#/scadenze/elenco',
    menu: [
      { id: 'elenco', icon: '⏰', label: 'Scadenze', attivoAnche: ['scadenza'] },
      { id: 'calendario', icon: '📅', label: 'Calendario' },
      { id: 'nuova', icon: '➕', label: 'Nuova scadenza', scrive: true },
    ],
    tour: () => import('./tour/scadenze.js'),
    icona: ICONE.scadenze,
  },
  {
    id: 'patenti',
    label: 'Patenti',
    descrizione: 'Emissione e rinnovo delle patenti CRI: le richieste dei volontari e il link per mandarle.',
    emoji: '🪪',
    colore: '#0e7490',
    ombra: 'rgba(14,116,144,.22)',
    tipo: 'interna',
    home: '#/patenti/richieste',
    menu: [
      { id: 'richieste', icon: '📋', label: 'Richieste' },
      { id: 'link', icon: '🔗', label: 'Link per i volontari' },
      { id: 'domande', icon: '❓', label: 'Domande e risposte' },
    ],
    tour: () => import('./tour/patenti.js'),
    icona: ICONE.patenti,
  },
  {
    id: 'sturline',
    label: 'Progetto Sturline',
    descrizione: 'Il recupero delle ville di Via Sturla: contatti, fonti di sostegno, fondazioni, aziende, istituzioni e idee.',
    emoji: '🏡',
    // Un verde oliva: è un progetto, non un gestionale di tutti i giorni,
    // e il colore non si confonde con le altre card della home.
    colore: '#3f6212',
    ombra: 'rgba(63,98,18,.22)',
    tipo: 'interna',
    home: '#/sturline/panoramica',
    // Le pagine sono quelle di js/sturline/dati.js (PAGINE): se se ne
    // aggiunge una, va aggiunta anche qui.
    menu: [
      { id: 'panoramica', icon: '🧭', label: 'Panoramica' },
      { id: 'sostegno', icon: '💶', label: 'Fonti di sostegno' },
      { id: 'fondazioni', icon: '🏛️', label: 'Fondazioni' },
      { id: 'aziende', icon: '🏢', label: 'Aziende e immobiliare' },
      { id: 'istituzioni', icon: '🗳️', label: 'Istituzioni' },
      { id: 'stampa', icon: '📰', label: 'Stampa' },
      { id: 'idee', icon: '💡', label: 'Idee' },
    ],
    tour: () => import('./tour/sturline.js'),
    icona: ICONE.sturline,
  },
  {
    id: 'procedure',
    label: 'Procedure',
    descrizione: 'Come si fa, passo per passo: le procedure del Comitato divise in card, ognuna una to do list da spuntare.',
    emoji: '📘',
    // Un prugna scuro: non si confonde con le altre card della home e
    // lascia il rosso allo scadenziario.
    colore: '#86198f',
    ombra: 'rgba(134,25,143,.22)',
    tipo: 'interna',
    home: '#/procedure/elenco',
    menu: [
      { id: 'elenco', icon: '📘', label: 'Procedure', attivoAnche: ['cartella', 'procedura', 'modifica', 'nuova'] },
    ],
    tour: () => import('./tour/procedure.js'),
    icona: ICONE.procedure,
  },
  {
    // L'id non è «sturline»: quello è il Progetto Sturline (le idee per il
    // recupero delle ville). Questa è la gestione di tutti i giorni delle
    // stanze già aperte e delle famiglie che ci stanno.
    id: 'accoglienza',
    label: 'Gestione Sturline',
    descrizione: 'Le stanze delle ville di Via Sturla e le prenotazioni delle famiglie seguite dal Gaslini.',
    emoji: '🛏️',
    // Un marrone caldo: non si confonde con il verde del Progetto Sturline
    // né con le altre card della home.
    colore: '#7c2d12',
    ombra: 'rgba(124,45,18,.22)',
    tipo: 'interna',
    home: '#/accoglienza/tabellone',
    menu: [
      { id: 'tabellone', icon: '🗓️', label: 'Tabellone' },
      { id: 'prenotazioni', icon: '📋', label: 'Prenotazioni', attivoAnche: ['prenotazione'] },
      { id: 'nuova', icon: '➕', label: 'Nuova prenotazione', scrive: true },
      { id: 'stanze', icon: '🛏️', label: 'Stanze' },
    ],
    tour: () => import('./tour/accoglienza.js'),
    icona: ICONE.accoglienza,
  },
];

// Rete di sicurezza sull'elenco condiviso con il Worker (js/sezioniIds.js):
// una sezione aggiunta qui ma non lì verrebbe proposta dal form "Aggiungi un
// utente" e poi scartata in silenzio da /api/crea-utente, che quel permesso
// non lo riconoscerebbe. È già successo con gli Straordinari, e non se n'era
// accorto nessuno: meglio dirlo subito in console a chi ci sta lavorando.
{
  const soloQui = SEZIONI.filter(s => !ID_SEZIONI.includes(s.id)).map(s => s.id);
  const soloLi = ID_SEZIONI.filter(id => !SEZIONI.some(s => s.id === id));
  if (soloQui.length || soloLi.length) {
    console.error('[sezioni] elenco disallineato con js/sezioniIds.js —',
      soloQui.length ? `mancano in sezioniIds.js: ${soloQui.join(', ')}` : '',
      soloLi.length ? `non esistono più in sezioni.js: ${soloLi.join(', ')}` : '');
  }
}

export function getSezione(id) {
  return SEZIONI.find(s => s.id === id) || null;
}

// Pagina d'ingresso di una sezione, ricavata dalla sua `home`: la usa il
// router quando l'indirizzo non dice quale pagina aprire (#/assistenze senza
// altro). Ricavarla invece di scriverla due volte evita che la card della
// home e l'indirizzo abbreviato finiscano su pagine diverse — è quello che
// sarebbe successo spostando l'ingresso sul preventivo nuovo.
export function paginaIniziale(sezione) {
  return (sezione?.home || '').replace(/^#\//, '').split('/')[1] || null;
}

// Ruolo dell'utente in una sezione: 'admin', 'operatore', 'lettore' (sola
// visualizzazione: vede tutto, non modifica nulla) o null se non vi ha
// accesso. Il super admin è admin ovunque, esattamente come nella funzione
// ruolo_sezione() lato database: le due regole devono restare identiche,
// quella lato server è l'unica che protegge davvero i dati.
export function ruoloIn(user, sezioneId) {
  if (!user) return null;
  if (user.ruoloPortale === 'super_admin') return 'admin';
  return user.sezioni?.[sezioneId] || null;
}

