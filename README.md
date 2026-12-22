# Exitlytics

**What happened after you sold?** Exitlytics turns a Groww order history into a trade journal and compares actual sale proceeds with later market prices. It covers Indian equities, with a separate view for IPO exits.

[Open the demo](https://exitlytics.onrender.com/dashboard/) · [Landing page](https://exitlytics.onrender.com/) · [Architecture](docs/ARCHITECTURE.md) · [Test guide](docs/TESTING.md)

## Try it in a minute

1. Choose **Explore demo**. Select **Sold Early** and open RENTOMOJO. Compare the exit with the sample market price.
2. Switch to **Cut Loss** and select PAYTM. A realized loss and a decline avoided after selling can coexist.
3. Open **Trade Journal**, search for INFY and filter by **Sell**. Inspect the execution behind the portfolio summary or export the filtered rows.

The demo starts with six positions and twelve orders. For the IPO history chart, import a workbook with dated executions. The [test guide](docs/TESTING.md) includes a reproducible example.

## What you can investigate

| Question | Feature |
| --- | --- |
| What did I earn? | FIFO matching across purchase lots, partial exits and remaining quantities |
| How did each sale age? | Post-sale upside and avoided declines, calculated separately for each exit |
| Did I sell my IPO too early? | Individual fills, listing-day open, high, low and close, and 7, 30 and 90-day comparisons |
| What changed since my last export? | Saved portfolios with incremental imports, duplicate checks and a preview before merging |
| Can I explain a decision later? | Searchable trade journal with filters, notes and CSV export |

**Example.** Buy 92 shares at ₹162. Sell 40 at ₹160 and 52 at ₹165. The first sale loses ₹80 and the second earns ₹156. Gross realized profit is **₹76**. Later price changes affect the comparison, while the ₹76 remains fixed.

Prices can be delayed or missing. Check the market date and coverage before interpreting a result. IPO classification is an estimate and can be corrected. Figures exclude brokerage and taxes. Exitlytics analyzes past trades and does not place orders.

## Run locally

Use Node.js 22, npm, Python 3 with pip and a MongoDB Atlas development database. From the repository root in PowerShell, install each app's dependencies.

```powershell
foreach ($app in 'backend','dashboard','frontend') {
    Push-Location $app
    try { npm ci } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { throw "Install failed in $app" }
}
python -m pip install -r backend/python/requirements.txt
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

Edit the local `backend/.env`. Supply your own Atlas connection string and allow your development IP in Atlas. Keep credentials out of Git and browser builds.

```dotenv
PORT=3002
DASHBOARD_ORIGIN=http://localhost:3001
PYTHON_EXECUTABLE=python
MONGODB_URI=<your Atlas connection string>
```

```powershell
npm run doctor
npm run dev
```

Open the [landing page](http://localhost:3000), [dashboard](http://localhost:3001) or [API health check](http://localhost:3002/api/health). The root launcher assigns the ports. Stop older development servers first to avoid an unexpected port change.

## Project structure

| Directory | Responsibility |
| --- | --- |
| frontend | React landing page, interactive preview and account entry links |
| dashboard | React workspace, workbook parsing, trade calculations, charts and journal |
| backend | Express API, Mongoose persistence and Python market data integration |
| scripts | Development launcher, repository checks and production builds |

Production runs both React builds and the API on one Render Docker service. See the [deployment notes](docs/ARCHITECTURE.md#deployment) and [verification commands](docs/TESTING.md#automated-checks).
