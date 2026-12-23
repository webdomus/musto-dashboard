/**
 * Vercel Middleware — Basic Auth su tutto il sito.
 * Credenziali: variabili d'ambiente AUTH_USER e AUTH_PASS (vedi docs/dati-live.md).
 */
import { negaAccesso } from './lib/auth.js'

export default function middleware(request) {
  return negaAccesso(request) ?? undefined
}
