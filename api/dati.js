import { negaAccesso } from '../lib/auth.js'
import { inItalia, settimaneDisponibili } from '../lib/date.js'
import { creaReport } from '../lib/report.js'

// Le aperture ravvicinate riusano la stessa risposta, per non superare i limiti delle API.
const DURATA_CACHE = 10 * 60 * 1000
const cache = new Map()

function report(lunedi) {
  const salvato = cache.get(lunedi)
  if (salvato && Date.now() - salvato.quando < DURATA_CACHE) return salvato.promessa
  const promessa = creaReport(lunedi)
  cache.set(lunedi, { quando: Date.now(), promessa })
  const dimentica = () => { if (cache.get(lunedi)?.promessa === promessa) cache.delete(lunedi) }
  promessa.then((r) => { if (r.vendite.stato !== 'ok' || r.google.stato !== 'ok') dimentica() }, dimentica)
  return promessa
}

export async function GET(request) {
  // Ripete il controllo del middleware: i dati non escono mai senza password.
  const rifiuto = negaAccesso(request)
  if (rifiuto) return rifiuto

  const headers = { 'Cache-Control': 'private, no-store' }
  const settimane = settimaneDisponibili(inItalia(Date.now()))
  // Predefinita: l'ultima settimana completa.
  const lunedi = new URL(request.url, 'http://localhost').searchParams.get('settimana') ?? settimane[1]
  if (!settimane.includes(lunedi)) {
    return Response.json({ errore: 'Settimana non disponibile.' }, { status: 400, headers })
  }
  return Response.json({ settimane, ...(await report(lunedi)) }, { headers })
}
