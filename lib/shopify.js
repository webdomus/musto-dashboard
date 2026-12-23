import { aggiungi, inItalia } from './date.js'
import { chiediJson, conToken, ErroreDati } from './http.js'

const VERSIONE_API = '2026-10'
const MAX_PAGINE = 10

// Nessun dato di chi acquista: solo numero d'ordine, data, stato, importo e brand.
const QUERY = `query($q: String!, $after: String) {
  currentAppInstallation { accessScopes { handle } }
  orders(first: 100, after: $after, query: $q, sortKey: CREATED_AT) {
    nodes {
      name createdAt displayFinancialStatus cancelledAt
      currentTotalPriceSet { shopMoney { amount } }
      lineItems(first: 20) { nodes { vendor quantity } }
    }
    pageInfo { hasNextPage endCursor }
  }
}`

const tokenTemporaneo = conToken((env) =>
  chiediJson('Shopify', `https://${env.SHOPIFY_SHOP}/admin/oauth/access_token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: env.SHOPIFY_CLIENT_ID,
      client_secret: env.SHOPIFY_CLIENT_SECRET,
    }),
  }))

export function shopifyConfigurato(env) {
  return Boolean(env.SHOPIFY_SHOP && (env.SHOPIFY_ADMIN_TOKEN || (env.SHOPIFY_CLIENT_ID && env.SHOPIFY_CLIENT_SECRET)))
}

/**
 * Ordini creati dal giorno `da` al giorno `a` compresi (ora italiana).
 * `leggibileDal` è il primo giorno completo che l'app può leggere: senza il
 * permesso read_all_orders Shopify nasconde, senza errori, gli ordini oltre 60 giorni.
 */
export async function leggiOrdini(da, a, env = process.env, oggi = inItalia(Date.now())) {
  if (!/^[a-z0-9-]+\.myshopify\.com$/i.test(env.SHOPIFY_SHOP)) {
    throw new ErroreDati('SHOPIFY_SHOP deve avere la forma nome-negozio.myshopify.com.')
  }
  const token = env.SHOPIFY_ADMIN_TOKEN || await tokenTemporaneo(env)
  // Un giorno di margine per lato copre il fuso orario; il filtro esatto è sotto.
  const q = `created_at:>=${aggiungi(da, -1)} created_at:<${aggiungi(a, 2)}`
  const nodi = []
  let after = null
  let permessi = []
  for (let pagina = 0; ; pagina++) {
    if (pagina === MAX_PAGINE) throw new ErroreDati('Troppi ordini Shopify nel periodo: totale non calcolabile.')
    const { data, errors } = await chiediJson('Shopify', `https://${env.SHOPIFY_SHOP}/admin/api/${VERSIONE_API}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body: JSON.stringify({ query: QUERY, variables: { q, after } }),
    })
    if (errors || !data?.orders) {
      throw new ErroreDati('Shopify non ha restituito gli ordini: controllare i permessi dell\'app.', { cause: JSON.stringify(errors)?.slice(0, 500) })
    }
    permessi = data.currentAppInstallation?.accessScopes?.map((s) => s.handle) ?? []
    nodi.push(...data.orders.nodes)
    if (!data.orders.pageInfo.hasNextPage) break
    after = data.orders.pageInfo.endCursor
  }
  const ordini = nodi.map(normalizza).filter((o) => o.giorno >= da && o.giorno <= a)
  return { ordini, leggibileDal: permessi.includes('read_all_orders') ? null : aggiungi(oggi, -59) }
}

export function normalizza(o) {
  return {
    ordine: o.name,
    creato: o.createdAt,
    giorno: inItalia(o.createdAt),
    stato: o.displayFinancialStatus,
    annullato: Boolean(o.cancelledAt),
    importo: Number(o.currentTotalPriceSet.shopMoney.amount),
    // Le righe senza brand sono spese accessorie (per esempio il contrassegno).
    articoli: o.lineItems.nodes.filter((r) => r.vendor?.trim()).map((r) => [r.vendor.trim(), r.quantity]),
  }
}
