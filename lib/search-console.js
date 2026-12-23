import { createSign } from 'node:crypto'
import { chiediJson, conToken, ErroreDati } from './http.js'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly'

const b64 = (v) => Buffer.from(v).toString('base64url')

function assertion(env) {
  let account
  try {
    account = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON)
  } catch {
    throw new ErroreDati('GOOGLE_SERVICE_ACCOUNT_JSON non è un JSON valido.')
  }
  const ora = Math.floor(Date.now() / 1000)
  const testo = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' +
    b64(JSON.stringify({ iss: account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: ora, exp: ora + 3600 }))
  try {
    return testo + '.' + createSign('RSA-SHA256').update(testo).sign(account.private_key, 'base64url')
  } catch {
    throw new ErroreDati('La chiave privata in GOOGLE_SERVICE_ACCOUNT_JSON non è valida.')
  }
}

const usaOAuth = (env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN)

const tokenGoogle = conToken((env) =>
  chiediJson('Google', TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams(usaOAuth(env)
      ? {
          grant_type: 'refresh_token',
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          refresh_token: env.GOOGLE_REFRESH_TOKEN,
        }
      : { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: assertion(env) }),
  }))

export function searchConsoleConfigurata(env) {
  return Boolean(env.GSC_PROPERTY && (env.GOOGLE_SERVICE_ACCOUNT_JSON || usaOAuth(env)))
}

/** Righe di Search Console (solo dati definitivi) dal giorno `startDate` a `endDate` compresi. */
export async function interroga(corpo, env = process.env) {
  const token = await tokenGoogle(env)
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(env.GSC_PROPERTY)}/searchAnalytics/query`
  const { rows = [] } = await chiediJson('Search Console', url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ dataState: 'final', type: 'web', ...corpo }),
  })
  return rows
}
