/** Errore con un messaggio che può essere mostrato nella pagina (mai segreti). */
export class ErroreDati extends Error {}

export async function chiediJson(servizio, url, opzioni) {
  let risposta
  try {
    risposta = await fetch(url, { ...opzioni, signal: AbortSignal.timeout(15000) })
  } catch (e) {
    throw new ErroreDati(`${servizio} non ha risposto in tempo.`, { cause: e })
  }
  const testo = await risposta.text()
  if (!risposta.ok) {
    // Il dettaglio resta nei log di Vercel; nella pagina va solo il codice.
    throw new ErroreDati(`${servizio} ha rifiutato la richiesta (codice ${risposta.status}).`, { cause: testo.slice(0, 500) })
  }
  try {
    return JSON.parse(testo)
  } catch (e) {
    throw new ErroreDati(`${servizio} ha dato una risposta non leggibile.`, { cause: e })
  }
}

/** Riusa un token finché mancano più di 60 secondi alla scadenza; le richieste parallele ne chiedono uno solo. */
export function conToken(ottieni) {
  let attuale = null
  let scadenza = 0
  return (env) => {
    if (!attuale || Date.now() > scadenza - 60_000) {
      scadenza = Infinity
      attuale = ottieni(env).then((t) => {
        scadenza = Date.now() + Number(t.expires_in) * 1000
        return t.access_token
      })
      attuale.catch(() => { attuale = null })
    }
    return attuale
  }
}
