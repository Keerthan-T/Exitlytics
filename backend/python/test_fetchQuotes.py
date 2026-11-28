import unittest
from datetime import datetime
import pandas as pd
from fetchQuotes import extract_rows, IST

class ClosingPriceTest(unittest.TestCase):
    def setUp(self):
        self.frame = pd.DataFrame({('HINDCOPPER.NS', 'Close'): [411.15, 418.5, 420],
                                   ('SILVERBEES.NS', 'Close'): [141.48, 147.49, float('nan')]},
                                  index=pd.to_datetime(['2026-11-26','2026-11-27','2026-11-28']))
    def test_intraday_excluded(self):
        rows = extract_rows(self.frame, ['HINDCOPPER.NS', 'SILVERBEES.NS', 'MISSING.NS'], datetime(2026,11,28,12,tzinfo=IST))
        self.assertEqual(len(rows),2)
        self.assertEqual(rows[0]['closePrice'],418.5)
        self.assertEqual(rows[0]['previousClose'],411.15)
        self.assertEqual(rows[1]['closePrice'],147.49)
    def test_after_cutoff(self):
        rows = extract_rows(self.frame, ['HINDCOPPER.NS'], datetime(2026,11,28,17,tzinfo=IST))
        self.assertEqual(rows[0]['closePrice'],420)

if __name__ == '__main__':
    unittest.main()
