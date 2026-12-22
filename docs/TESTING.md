# Release checks · 22 December 2026

[Overview](../README.md) · [Calculation rules](ARCHITECTURE.md)

## Public deployment

Checked the [Render dashboard](https://exitlytics.onrender.com/dashboard/) in guest mode with sample data. Results describe this run. Market prices may change.

| Check | Observation |
| --- | --- |
| Account entry | Sign-in and create-account screens opened. No credentials were submitted. |
| Demo totals | 6 positions, 12 orders, ₹12,500 realized, ₹7,640 missed, 61% ratio and 5 profitable positions |
| Verdict filters | 3 Sold Early, 2 Optimal and 1 Cut Loss. Summary totals stayed at portfolio scope. |
| Stock selection | Switching from HINDCOPPER to RENTOMOJO changed charts and assessment from 47% to 59%. |
| Classification | Marking RENTOMOJO as IPO gave one IPO with ₹2,400 realized and ₹1,700 missed. Reset restored zero IPOs. |
| Empty search | An unmatched ticker showed no rows. Show all trades restored six. |
| Journal | INFY showed two orders. Sell narrowed it to 30 shares at ₹1,680 and ₹7,800 profit. A temporary note could be read back. |
| CSV | Export triggered a download. File contents were not validated. |
| Excel import | Four input rows became three executions and one probable IPO. The rejected sale was excluded. |
| Missing data | Before price refresh, CMP showed N/A and realized profit remained ₹76. |
| Market refresh | 1 of 1 priced at ₹229.57. The displayed close was dated 18 December, four days before retrieval. |
| IPO analysis | Three chart points and three orders. Listing-day comparison displayed open, close, high and low. All three time windows loaded. |

## Repeat the split-sale check

Use a guest session. The Phase 15 bundle includes a synthetic workbook named `sample-orders.xlsx`. To rebuild it manually, paste this tab-separated table into A1 in Excel, keeping Execution Time as text. Save as an Excel workbook. The ticker is real and the trades are invented.

```text
Stock Name	Symbol	ISIN	Type	Quantity	Total Value	Exchange	Order ID	Execution Time	Status
PARKHOSPS (sample)	PARKHOSPS		BUY	92	14904	NSE	DEMO0	16-12-2025 10:00 AM	Executed
PARKHOSPS (sample)	PARKHOSPS		SELL	40	6400	NSE	DEMO1	17-12-2025 10:05 AM	Executed
PARKHOSPS (sample)	PARKHOSPS		SELL	52	8580	NSE	DEMO2	17-12-2025 11:00 AM	Executed
PARKHOSPS (sample)	PARKHOSPS		SELL	10	2000	NSE	DEMO3	17-12-2025 11:05 AM	Rejected
```

1. Import the workbook. Expect 92 bought, 92 sold, zero held, ₹162.83 weighted exit and ₹76 profit.
2. Choose **Analyze exit history**. This run showed −₹1,330.88 at 7 days, −₹1,050.28 at 30 days and +₹2,936.08 at 90 days. These are displayed provider-dependent differences. They have not been reconciled against an independent exchange feed.
3. Expand **Listing-day comparison** and choose **Compare this date**. Confirm that changing the holding period also updates the chart heading.
4. Choose **Refresh prices** and check coverage and market date. The original profit should still be ₹76.

## Automated checks

Run from the project root. The local verification copy passed eight backend checks and four deployment checks. Those tests use fixtures and local HTTP servers. The four exit tests and both React builds previously passed on the developer's PC. Repeat on the release commit.

```powershell
npm run check:abc
npm run check:deploy
npm run test:exits
npm run audit:repo
npm run check:build
```

## Remaining release checks

- [ ] Use a dedicated test account to check registration, logout, sign-in, expired sessions and refresh persistence.
- [ ] Save only the synthetic portfolio. Update with the same file and expect zero new executions. Append a new execution, preview one addition, merge and undo it. Confirm the other portfolios stay unchanged.
- [ ] Check that a second test account sees only its own reports. Verify notes after a new login.
- [ ] Compare the exported CSV with the filtered journal. Check narrow-screen navigation and keyboard access.
- [ ] Replace the old TradeLens footer text. Consider a built-in sample IPO so visitors can try historical comparisons without uploading a file.

Gmail import was intentionally excluded. No personal workbook or production account was used.
