import { aggiungi, inItalia, numeroSettimana } from './date.js'
import { ErroreDati } from './http.js'
import { leggiOrdini, shopifyConfigurato } from './shopify.js'
import { interroga, searchConsoleConfigurata } from './search-console.js'

const somma = (righe, campo) => righe.reduce((s, r) => s + r[campo], 0)
const euro = (v) => Math.round(v * 100) / 100
const variazione = (ora, prima) => (ora == null || !prima ? null : Math.round((ora / prima - 1) * 1000) / 10)

// Stessa regola dei report settimanali: rimborsati e annullati non contano.
export const conta = (o) => !o.annullato && o.stato !== 'REFUNDED' && o.stato !== 'VOIDED'

const seiSettimane = (lunedi) => Array.from({ length: 6 }, (_, i) => aggiungi(lunedi, -7 * (5 - i)))
const nellaSettimana = (giorno, lunedi) => giorno >= lunedi && giorno <= aggiungi(lunedi, 6)

export function calcolaVendite(ordini, lunedi, leggibileDal, oggi) {
  const inCorso = nellaSettimana(oggi, lunedi)
  const settimane = seiSettimane(lunedi).map((l) => {
    const base = { settimana: 'W' + numeroSettimana(l), lunedi: l }
    if (leggibileDal && l < leggibileDal) return { ...base, ordini: null, incasso: null, spesaMedia: null }
    const validi = ordini.filter((o) => nellaSettimana(o.giorno, l) && conta(o))
    const incasso = euro(somma(validi, 'importo'))
    return { ...base, ordini: validi.length, incasso, spesaMedia: validi.length ? euro(incasso / validi.length) : null }
  })
  const [prima, ora] = settimane.slice(-2)
  const confronto = (campo) => (inCorso ? null : variazione(ora[campo], prima[campo]))

  const giorni = Array.from({ length: 7 }, (_, i) => {
    const giorno = aggiungi(lunedi, i)
    if (leggibileDal && giorno < leggibileDal) return { giorno, ordini: null, incasso: null }
    const validi = ordini.filter((o) => o.giorno === giorno && conta(o))
    return { giorno, ordini: validi.length, incasso: euro(somma(validi, 'importo')) }
  })

  const brand = new Map()
  const inizioMese = aggiungi(lunedi, -21)
  for (const o of ordini) {
    if (o.giorno < inizioMese || o.giorno > aggiungi(lunedi, 6) || o.annullato || o.stato !== 'PAID') continue
    const pezzi = o.articoli.reduce((s, [, n]) => s + n, 0)
    const visti = new Set()
    for (const [nome, n] of o.articoli) {
      const chiave = nome.toUpperCase()
      const riga = brand.get(chiave) ?? { brand: chiave, pezzi: 0, incasso: 0, ordini: 0 }
      riga.pezzi += n
      riga.incasso += (o.importo * n) / pezzi
      if (!visti.has(chiave)) riga.ordini++
      visti.add(chiave)
      brand.set(chiave, riga)
    }
  }

  return {
    ...ora,
    variazioni: { incasso: confronto('incasso'), ordini: confronto('ordini'), spesaMedia: confronto('spesaMedia') },
    settimane,
    giorni,
    elenco: ordini.filter((o) => nellaSettimana(o.giorno, lunedi))
      .sort((a, b) => a.creato.localeCompare(b.creato))
      .map((o) => ({ ordine: o.ordine, giorno: o.giorno, importo: o.importo, stato: o.annullato && o.stato !== 'REFUNDED' ? 'VOIDED' : o.stato, conta: conta(o) })),
    brand: [...brand.values()].map((b) => ({ ...b, incasso: euro(b.incasso) }))
      .sort((a, b) => b.pezzi - a.pezzi || b.incasso - a.incasso).slice(0, 10),
    brandDal: inizioMese,
    storicoLimitato: settimane.some((s) => s.ordini == null),
  }
}

export function calcolaGoogle({ giornaliere, totaleOra, totalePrima, pagine, ricerche }, lunedi) {
  const giorni = giornaliere.map((r) => ({ giorno: r.keys[0], clic: r.clicks, visualizzazioni: r.impressions }))
  const settimane = seiSettimane(lunedi).map((l) => {
    const righe = giorni.filter((g) => nellaSettimana(g.giorno, l))
    return {
      settimana: 'W' + numeroSettimana(l), lunedi: l, giorni: righe.length,
      clic: righe.length ? somma(righe, 'clic') : null,
      visualizzazioni: righe.length ? somma(righe, 'visualizzazioni') : null,
    }
  })
  const [prima, ora] = settimane.slice(-2)
  const complete = ora.giorni === 7 && prima.giorni === 7
  const posizione = totaleOra[0]?.position ?? null
  const riga = (r) => ({ chiave: r.keys[0], clic: r.clicks, visualizzazioni: r.impressions, ctr: r.ctr * 100, posizione: r.position })
  return {
    clic: ora.clic,
    visualizzazioni: ora.visualizzazioni,
    ctr: ora.visualizzazioni ? (ora.clic / ora.visualizzazioni) * 100 : null,
    posizione,
    posizionePrima: complete ? totalePrima[0]?.position ?? null : null,
    giorniDisponibili: ora.giorni,
    variazioni: {
      clic: complete ? variazione(ora.clic, prima.clic) : null,
      visualizzazioni: complete ? variazione(ora.visualizzazioni, prima.visualizzazioni) : null,
    },
    settimane,
    giorni,
    pagine: pagine.map(riga).slice(0, 10),
    // Ricerche non legate al nome del negozio, molto viste e poco cliccate.
    opportunita: ricerche.map(riga)
      .filter((r) => !/musto/i.test(r.chiave) && r.visualizzazioni >= 100 && r.ctr < 2 && r.posizione <= 20)
      .sort((a, b) => b.visualizzazioni - a.visualizzazioni).slice(0, 12),
  }
}

async function vendite(lunedi, env, oggi) {
  if (!shopifyConfigurato(env)) return { stato: 'da-configurare' }
  const { ordini, leggibileDal } = await leggiOrdini(aggiungi(lunedi, -35), aggiungi(lunedi, 6), env, oggi)
  return { stato: 'ok', ...calcolaVendite(ordini, lunedi, leggibileDal, oggi) }
}

async function google(lunedi, env) {
  if (!searchConsoleConfigurata(env)) return { stato: 'da-configurare' }
  const periodo = { startDate: lunedi, endDate: aggiungi(lunedi, 6) }
  const [giornaliere, totaleOra, totalePrima, pagine, ricerche] = await Promise.all([
    interroga({ startDate: aggiungi(lunedi, -35), endDate: periodo.endDate, dimensions: ['date'] }, env),
    interroga(periodo, env),
    interroga({ startDate: aggiungi(lunedi, -7), endDate: aggiungi(lunedi, -1) }, env),
    interroga({ ...periodo, dimensions: ['page'], rowLimit: 10 }, env),
    interroga({ ...periodo, dimensions: ['query'], rowLimit: 25000 }, env),
  ])
  return { stato: 'ok', ...calcolaGoogle({ giornaliere, totaleOra, totalePrima, pagine, ricerche }, lunedi) }
}

/** Le due fonti sono indipendenti: se una non risponde, l'altra si vede comunque. */
export async function creaReport(lunedi, env = process.env, adesso = Date.now()) {
  const oggi = inItalia(adesso)
  const protetta = (nome, promessa) => promessa.catch((e) => {
    console.error(`[${nome}]`, e.message, e.cause ?? '')
    return { stato: 'errore', messaggio: e instanceof ErroreDati ? e.message : 'Errore inatteso nella lettura dei dati.' }
  })
  const [v, g] = await Promise.all([
    protetta('shopify', vendite(lunedi, env, oggi)),
    protetta('search-console', google(lunedi, env)),
  ])
  return { lunedi, settimana: 'W' + numeroSettimana(lunedi), inCorso: nellaSettimana(oggi, lunedi), aggiornato: new Date(adesso).toISOString(), vendite: v, google: g }
}
