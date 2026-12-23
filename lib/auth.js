// Basic Auth condivisa da middleware.js e dalle funzioni in api/.
// Le credenziali vengono solo dalle variabili d'ambiente: nessun valore predefinito.

function uguali(a, b) {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ (y[i] ?? 0)
  return diff === 0
}

function leggiCredenziali(header) {
  if (!header?.startsWith('Basic ')) return null
  try {
    const bytes = Uint8Array.from(atob(header.slice(6)), (c) => c.charCodeAt(0))
    const testo = new TextDecoder().decode(bytes)
    const i = testo.indexOf(':')
    return i < 0 ? null : [testo.slice(0, i), testo.slice(i + 1)]
  } catch {
    return null
  }
}

/** Restituisce una Response da inviare se l'accesso va negato, altrimenti null. */
export function negaAccesso(request, env = process.env) {
  const headers = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
  if (!env.AUTH_USER || !env.AUTH_PASS) {
    return new Response('Dashboard non configurata: mancano AUTH_USER e AUTH_PASS su Vercel.', { status: 503, headers })
  }
  const credenziali = leggiCredenziali(request.headers.get('Authorization'))
  if (credenziali) {
    const utenteOk = uguali(credenziali[0], env.AUTH_USER)
    const passwordOk = uguali(credenziali[1], env.AUTH_PASS)
    if (utenteOk && passwordOk) return null
  }
  return new Response('Accesso riservato. Inserire le credenziali.', {
    status: 401,
    headers: { ...headers, 'WWW-Authenticate': 'Basic realm="Musto Calzature Reports", charset="UTF-8"' },
  })
}
