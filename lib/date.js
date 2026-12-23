// Date come stringhe YYYY-MM-DD, settimane dal lunedì alla domenica, ora italiana.
const giornoRoma = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
})

export const inItalia = (istante) => giornoRoma.format(new Date(istante))

export function aggiungi(giorno, n) {
  const d = new Date(giorno + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export const lunediDi = (giorno) => aggiungi(giorno, -((new Date(giorno + 'T00:00:00Z').getUTCDay() + 6) % 7))

export function numeroSettimana(giorno) {
  const d = new Date(aggiungi(lunediDi(giorno), 3) + 'T00:00:00Z')
  const inizioAnno = Date.UTC(d.getUTCFullYear(), 0, 1)
  return 1 + Math.floor((d - inizioAnno) / (7 * 864e5))
}

/** La settimana in corso e le 8 precedenti, dalla più recente. */
export function settimaneDisponibili(oggi) {
  const corrente = lunediDi(oggi)
  return Array.from({ length: 9 }, (_, i) => aggiungi(corrente, -7 * i))
}
