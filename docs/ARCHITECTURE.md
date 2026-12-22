# How Exitlytics processes a trade

[Project overview](../README.md) · [Verification](TESTING.md)

```mermaid
flowchart TD
    L["Landing page /"] --> D["React dashboard /dashboard/"]
    W["Groww workbook"] --> D
    D --> F["FIFO matching and exit charts"]
    D --> A["Express /api/account/"]
    A --> M[("MongoDB Atlas via Mongoose")]
    D --> P["Market API"]
    P --> Y["Python and yfinance"]
    Y --> Q["Yahoo Finance"]
```

## From workbook to portfolio

The dashboard reads the first worksheet, identifies the order table and retains executed trades. For a signed-in portfolio, the server validates rows and checks ownership. Use **Create new** for another trading account. Use **Update existing** when an export overlaps a previous report.

An order can execute in several fills. Deduplicating by order ID alone could erase real trades. Stable fill IDs identify executions when available. Otherwise matching uses trade details and occurrence counts so two identical fills can both survive. Conflicting data for a stable ID requires review. A revision check protects against applying a preview to a changed portfolio.

For example, a file containing 62 previously stored executions and six new ones should bring the total to 68. Importing that file again should add zero. This is a test case, not a user activity statistic.

## Calculation rules

- **Realized gross P&L** matches sold shares to the oldest available purchases and sums quantity × (sale price − matched cost). Unmatched sales need earlier purchase history.
- **Weighted exit** divides total proceeds by total sold quantity. Keep full precision until display.
- **Missed upside** sums quantity × max(later price − exit, 0) for each sale. **Avoided decline** reverses the price difference. This preserves both outcomes when exits straddle the later price.
- **Worked check** at a hypothetical ₹163, the 40 shares sold at ₹160 contribute ₹120 upside. The 52 sold at ₹165 contribute ₹104 avoided decline. Combining them into ₹16 would hide both effects.
- **IPO history** compares actual proceeds with later closes. Listing-day analysis uses the selected date. Confirm it against the listing date because the default first sale may be later. A session high is a benchmark, not evidence the full order could have filled there.
- **Coverage** matters. Preserve realized results when prices are unavailable. An unknown comparison should remain unavailable.

## Account and market data boundaries

The account layer uses salted scrypt password hashes and server-side sessions with a fixed 12-hour lifetime. The production cookie uses HttpOnly, Secure and SameSite=Strict. Account requests check the dashboard header and origin. Ownership is checked on portfolio operations. The data model separates users, sessions, reports, trades, import batches, annotations and cached market prices.

The Python helper fetches market data on request. The retrieval timestamp and the trading date answer different questions. A successful refresh can still return an older closing price. Treat the demo quotes as illustrative.

## Deployment

Use the repository root and `Dockerfile.exitlytics` on Render. The landing page uses `/`, the dashboard uses `/dashboard/`, and API calls use `/api/`. Keep the dashboard asset path and router base aligned. The service must listen on the assigned port. Store the MongoDB URI in Render's environment and configure Atlas access for the service.

Use the exact public origin, such as `https://exitlytics.onrender.com`, without a trailing slash or dashboard path for `PUBLIC_ORIGIN`. Ensure the container startup command preserves that value. Check [health](https://exitlytics.onrender.com/api/health), then load [sign in](https://exitlytics.onrender.com/dashboard/?auth=login) directly and reload. A healthy API alone cannot establish that a nested React route works.
