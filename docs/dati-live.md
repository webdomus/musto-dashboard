# Dati live: configurazione

`live.html` chiede i dati a `/api/dati`, una funzione Vercel che legge Shopify e Google Search Console.
Le chiavi restano sul server. La funzione ripete il controllo della password e riusa la stessa risposta per
10 minuti. I report settimanali statici non cambiano.

## Variabili d'ambiente

Vercel, progetto `musto-dashboard`, **Settings → Environment Variables**. Spuntare **Production**, e anche
**Preview** per provare la pagina prima del merge. Valgono solo per i deploy creati dopo averle salvate.

| Variabile | Obbligatoria | Valore |
|---|---|---|
| `AUTH_USER` | sì, **prima del merge** | utente per entrare nel sito |
| `AUTH_PASS` | sì, **prima del merge** | password nuova, mai usata prima |
| `SHOPIFY_SHOP` | per le vendite | dominio tecnico del negozio, `nome.myshopify.com` |
| `SHOPIFY_CLIENT_ID` | per le vendite | Client ID dell'app Shopify |
| `SHOPIFY_CLIENT_SECRET` | per le vendite | Client secret dell'app Shopify |
| `GSC_PROPERTY` | per Google | `sc-domain:mustocalzature.com` |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | per Google, metodo A | contenuto intero del file JSON del service account |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | per Google, metodo B | credenziali OAuth |

`AUTH_USER` e `AUTH_PASS` non hanno più un valore predefinito: se mancano, tutto il sito risponde 503.
Shopify e Google sono indipendenti: se uno manca, la pagina mostra l'altro.

## Shopify

1. Dall'admin del negozio aprire il Dev Dashboard e creare un'app. App e negozio devono appartenere alla stessa
   organizzazione Shopify, altrimenti Shopify risponde `shop_not_permitted`.
2. Nella versione dell'app scegliere solo i permessi `read_orders` e `read_all_orders`, poi pubblicarla.
   Senza `read_all_orders` Shopify nasconde gli ordini oltre 60 giorni e la pagina li segna "n.d.".
3. Installare l'app sul negozio.
4. In **Settings** dell'app copiare Client ID e Client secret.

Se esiste già una vecchia app personalizzata con un token `shpat_…` e gli stessi permessi, si può usare
`SHOPIFY_ADMIN_TOKEN` al posto di Client ID e secret.

La funzione legge numero d'ordine, data, stato, importo e brand. Non chiede mai dati di chi acquista.

## Google Search Console

**Metodo A, service account.** In Google Cloud attivare "Google Search Console API", creare un service account e
una chiave JSON. In Search Console, **Impostazioni → Utenti e autorizzazioni**, aggiungere la sua email con
autorizzazione "Con restrizioni". Dalla primavera 2026 Google rifiuta alcuni service account nuovi con
"email not found": in quel caso usarne uno che ha già accesso alla proprietà, oppure il metodo B.

**Metodo B, OAuth.** Con un account Google che vede la proprietà, creare un client OAuth e ottenere un refresh token
per lo scope `https://www.googleapis.com/auth/webmasters.readonly`. La schermata di consenso deve essere
"Interna" o pubblicata: in modalità test il token scade dopo 7 giorni. Se sono presenti entrambi, vale il metodo B.

## Verifica

1. In una finestra anonima il sito deve chiedere la password, e così `/api/dati`.
2. Con la password, `live.html` deve mostrare entrambe le sezioni.
3. Confrontare l'incasso di una settimana con l'admin Shopify e i clic con Search Console.

Se una sezione segnala un errore, il dettaglio è in Vercel, **Logs**, cercando `[shopify]` o `[search-console]`.

Test automatici: `npm test`.
