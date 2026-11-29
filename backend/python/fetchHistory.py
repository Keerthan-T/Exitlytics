"""Return completed daily OHLCV candles as JSON; requested end date is inclusive."""
import contextlib
import json
import math
import sys
from datetime import date, datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))


def finite(value):
    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except (ValueError, TypeError, OverflowError):
        return None


def extract_candles(data, start, end, now):
    rows = {}
    if data is None or data.empty:
        return []
    for timestamp, row in data.sort_index().iterrows():
        day = timestamp.date()
        if not start <= day <= end or day > now.date():
            continue
        if day == now.date() and now.hour < 16:
            continue
        prices = [finite(row.get(key)) for key in ("Open", "High", "Low", "Close")]
        if any(p is None or p <= 0 for p in prices):
            continue
        o, h, l, c = prices
        if h < max(o, l, c) or l > min(o, c):
            continue
        volume = finite(row.get("Volume"))
        dividend = finite(row.get("Dividends"))
        split = finite(row.get("Stock Splits"))
        rows[day.isoformat()] = {
            "date": day.isoformat(), "open": round(o, 4), "high": round(h, 4),
            "low": round(l, 4), "close": round(c, 4),
            "volume": int(volume) if volume is not None and volume >= 0 and volume.is_integer() else None,
            "dividend": dividend if dividend is not None and dividend >= 0 else None,
            "split": split if split is not None and split >= 0 else None,
        }
    return [rows[key] for key in sorted(rows)]


def main():
    request = json.load(sys.stdin)
    ticker = request["security"]["ticker"]
    start = date.fromisoformat(request["startDate"])
    end = date.fromisoformat(request["endDate"])
    with contextlib.redirect_stdout(sys.stderr):
        import yfinance as yf
        data = yf.Ticker(ticker).history(
            start=start.isoformat(), end=(end + timedelta(days=1)).isoformat(),
            interval="1d", auto_adjust=False, actions=True, timeout=20,
            raise_errors=True,
        )
        candles = extract_candles(data, start, end, datetime.now(IST))
    print(json.dumps({"ticker": ticker, "candles": candles}, allow_nan=False))


if __name__ == "__main__":
    main()
