import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, createVerify } from 'node:crypto'
import { negaAccesso } from '../lib/auth.js'
import { inItalia, lunediDi, numeroSettimana, settimaneDisponibili } from '../lib/date.js'
import { creaReport } from '../lib/report.js'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
const ENV = {
  AUTH_USER: 'utente', AUTH_PASS: 'pàss:word',
  SHOPIFY_SHOP: 'prova.myshopify.com', SHOPIFY_CLIENT_ID: 'id', SHOPIFY_CLIENT_SECRET: 'segreto',
  GSC_PROPERTY: 'sc-domain:example.com', GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'a@b.iam', private_key: privateKey }),
}
const ADESSO = Date.parse('2026-12-23T12:00:00Z')
const LUNEDI = '2026-12-14'

const ordine = (name, createdAt, stato, amount, vendor = 'Musto', cancelledAt = null) => ({
  name, createdAt, displayFinancialStatus: stato, cancelledAt,
  currentTotalPriceSet: { shopMoney: { amount } }, lineItems: { nodes: [{ vendor, quantity: 1 }, { vendor: null, quantity: 1 }] },
})

function simula(t, { permessi = ['read_orders'], shopifyStato = 200 } = {}) {
  const chiamate = []
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    url = String(url)
    chiamate.push({ url, corpo: String(o.body) })
    if (url.endsWith('/admin/oauth/access_token')) return Response.json({ access_token: 'shp', expires_in: 86399 })
    if (url.includes('graphql.json')) {
      if (shopifyStato !== 200) return new Response('dettaglio riservato', { status: shopifyStato })
      const seconda = JSON.parse(o.body).variables.after === 'c1'
      return Response.json({ data: {
        currentAppInstallation: { accessScopes: permessi.map((handle) => ({ handle })) },
        orders: seconda
          ? { nodes: [ordine('#4', '2026-12-15T10:00:00Z', 'PENDING', '50.0'), ordine('#5', '2026-12-16T10:00:00Z', 'VOIDED', '0.0', 'Musto', '2026-12-17T10:00:00Z')], pageInfo: { hasNextPage: false } }
          : { nodes: [ordine('#1', '2026-12-13T22:30:00Z', 'PAID', '100.0'), ordine('#2', '2026-12-13T23:30:00Z', 'PAID', '200.0'), ordine('#3', '2026-12-14T10:00:00Z', 'REFUNDED', '0.0')], pageInfo: { hasNextPage: true, endCursor: 'c1' } },
      } })
    }
    if (url.includes('oauth2.googleapis.com')) return Response.json({ access_token: 'goo', expires_in: 3599 })
    const c = JSON.parse(o.body)
    if (c.dimensions?.[0] === 'date') return Response.json({ rows: Array.from({ length: 14 }, (_, i) => ({ keys: [`2026-12-${String(7 + i).padStart(2, '0')}`], clicks: i < 7 ? 10 : 20, impressions: 1000 })) })
    if (c.dimensions?.[0] === 'query') return Response.json({ rows: [['musto milano', 0, 900, 3], ['mocassini', 1, 500, 6], ['scarpe', 0, 50, 5]].map(([k, clicks, impressions, position]) => ({ keys: [k], clicks, impressions, ctr: clicks / impressions, position })) })
    if (c.dimensions) return Response.json({ rows: [{ keys: ['https://example.com/a'], clicks: 5, impressions: 50, ctr: .1, position: 2 }] })
    return Response.json({ rows: [{ clicks: 1, impressions: 1, ctr: 1, position: c.startDate === LUNEDI ? 6 : 7 }] })
  })
  return chiamate
}

test('settimane in ora italiana', () => {
  assert.equal(inItalia('2026-12-13T23:30:00Z'), '2026-12-14')
  assert.equal(lunediDi('2026-12-20'), LUNEDI)
  assert.equal(numeroSettimana('2026-10-19'), 43)
  assert.equal(numeroSettimana('2026-12-28'), 53)
  assert.equal(numeroSettimana('2027-01-04'), 1)
  assert.deepEqual(settimaneDisponibili('2026-12-23').slice(0, 2), ['2026-12-21', LUNEDI])
})

test('accesso negato senza credenziali valide o senza configurazione', () => {
  const con = (h) => new Request('https://x/', { headers: h ? { Authorization: h } : {} })
  const basic = (s) => 'Basic ' + Buffer.from(s).toString('base64')
  assert.equal(negaAccesso(con(basic('utente:pàss:word')), ENV), null)
  for (const h of [null, 'Basic %%%', basic('utente'), basic('utente:'), basic('utente:pàss:wor'), basic('altro:pàss:word')]) {
    assert.equal(negaAccesso(con(h), ENV).status, 401)
  }
  assert.equal(negaAccesso(con(basic(':')), {}).status, 503)
})

test('report completo da entrambe le fonti', async (t) => {
  const chiamate = simula(t)
  const r = await creaReport(LUNEDI, ENV, ADESSO)
  assert.equal(r.vendite.stato, 'ok')
  // #1 è di domenica 13 in Italia; #2 è già lunedì 14; rimborsati e annullati esclusi.
  assert.equal(r.vendite.ordini, 2)
  assert.equal(r.vendite.incasso, 250)
  assert.equal(r.vendite.variazioni.incasso, 150)
  assert.deepEqual(r.vendite.elenco.map((o) => o.ordine), ['#2', '#3', '#4', '#5'])
  assert.deepEqual(r.vendite.brand, [{ brand: 'MUSTO', pezzi: 2, incasso: 300, ordini: 2 }])
  assert.equal(r.vendite.storicoLimitato, false)
  assert.equal(r.google.clic, 140)
  assert.equal(r.google.variazioni.clic, 100)
  assert.equal(r.google.posizionePrima, 7)
  assert.deepEqual(r.google.opportunita.map((q) => q.chiave), ['mocassini'])
  // Un solo token Google per le cinque richieste parallele, con firma valida.
  const token = chiamate.filter((c) => c.url.includes('oauth2.googleapis.com'))
  assert.equal(token.length, 1)
  const [h, p, firma] = new URLSearchParams(token[0].corpo).get('assertion').split('.')
  assert.ok(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(publicKey, firma, 'base64url'))
})

test('senza read_all_orders le settimane non leggibili non diventano zero', async (t) => {
  simula(t)
  const r = await creaReport('2026-11-09', ENV, ADESSO)
  assert.equal(r.vendite.storicoLimitato, true)
  assert.equal(r.vendite.settimane[0].ordini, null)
  assert.equal(r.vendite.settimane.at(-1).ordini, 0)
})

test('con read_all_orders lo storico è completo', async (t) => {
  simula(t, { permessi: ['read_all_orders'] })
  assert.equal((await creaReport('2026-11-09', ENV, ADESSO)).vendite.storicoLimitato, false)
})

test('una fonte in errore non blocca l\'altra e non mostra dettagli', async (t) => {
  t.mock.method(console, 'error', () => {})
  simula(t, { shopifyStato: 403 })
  const r = await creaReport(LUNEDI, ENV, ADESSO)
  assert.deepEqual(r.vendite, { stato: 'errore', messaggio: 'Shopify ha rifiutato la richiesta (codice 403).' })
  assert.equal(r.google.stato, 'ok')
})

test('senza variabili le fonti risultano da configurare', async () => {
  const r = await creaReport(LUNEDI, {}, ADESSO)
  assert.equal(r.vendite.stato, 'da-configurare')
  assert.equal(r.google.stato, 'da-configurare')
})
