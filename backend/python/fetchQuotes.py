"""Return the latest available daily closing prices as JSON on stdout."""
import contextlib
import json
import math
import sys
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))


def extract_rows(data, tickers, now):
    rows = []
    if data is None or data.empty:
        return rows
    for ticker in tickers:
        try:
            series = data[ticker]["Close"].dropna().sort_index()
        except KeyError:
            continue
        valid = []
        for timestamp, value in series.items():
            price = float(value)
            date = timestamp.date()
            # During the trading day today's daily candle can still be moving.
            # 16:00 IST is a conservative regular-session cutoff, not an exchange calendar.
            if date > now.date() or (date == now.date() and now.hour < 16):
                continue
            if math.isfinite(price) and price > 0:
                valid.append((date.isoformat(), round(price, 4)))
        if not valid:
            continue
        date, price = valid[-1]
        previous_date, previous = valid[-2] if len(valid) > 1 else (None, None)
        rows.append({"ticker": ticker, "closePrice": price, "priceDate": date,
                     "previousClose": previous, "previousCloseDate": previous_date})
    return rows


def main():
    securities = json.load(sys.stdin)
    tickers = list(dict.fromkeys(item["ticker"] for item in securities))
    # Keep any library output away from the JSON response channel.
    with contextlib.redirect_stdout(sys.stderr):
        import yfinance as yf
        data = yf.download(tickers, period="5d", interval="1d", group_by="ticker",
                           auto_adjust=False, multi_level_index=True, threads=4,
                           progress=False, timeout=10, ignore_tz=True)
        rows = extract_rows(data, tickers, datetime.now(IST))
    print(json.dumps({"rows": rows}, allow_nan=False))


if __name__ == "__main__":
    main()
