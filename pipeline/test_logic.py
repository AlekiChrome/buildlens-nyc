import unittest
from datetime import date

from pipeline.ingest import (
    add_months,
    delay_risk,
    ecb_class,
    ecb_open,
    fit_logistic,
    make_bbl,
    money,
    norm_street,
    parse_date,
    predict,
    roc_auc,
    severity,
)


class ParseTests(unittest.TestCase):
    def test_dates(self):
        self.assertEqual(parse_date("20200102"), date(2020, 1, 2))
        self.assertEqual(parse_date("01/08/2018"), date(2018, 1, 8))
        self.assertEqual(parse_date("2019-05-20T00:00:00.000"), date(2019, 5, 20))
        self.assertIsNone(parse_date(""))

    def test_add_months(self):
        self.assertEqual(add_months(date(2020, 3, 31), -1), date(2020, 2, 29))
        self.assertEqual(add_months(date(2021, 3, 31), -1), date(2021, 2, 28))
        self.assertEqual(add_months(date(2020, 1, 15), -24), date(2018, 1, 15))

    def test_bbl(self):
        self.assertEqual(make_bbl("BROOKLYN", "4148", "67"), "3041480067")
        self.assertEqual(make_bbl("3", "04148", "00067"), "3041480067")
        self.assertEqual(make_bbl("MANHATTAN", "1", "1", "1000010001"), "1000010001")

    def test_street(self):
        self.assertEqual(norm_street("WEST 42 STREET"), "W 42 ST")
        self.assertEqual(norm_street("1st Avenue"), "1ST AVE")
        self.assertEqual(norm_street("Broadway"), "BROADWAY")


class EcbTests(unittest.TestCase):
    def test_status(self):
        self.assertTrue(ecb_open("ACTIVE"))
        self.assertFalse(ecb_open("RESOLVE"))
        self.assertIsNone(ecb_open(""))

    def test_class(self):
        self.assertEqual(ecb_class("CLASS - 2"), "Class 2")
        self.assertEqual(ecb_class("CLASS-1"), "Class 1")
        self.assertEqual(ecb_class("Non-Hazardous"), "Non-hazardous")
        self.assertEqual(ecb_class(""), "")

    def test_money(self):
        self.assertEqual(money("2500"), 2500.0)
        self.assertEqual(money("-1250"), -1250.0)
        self.assertIsNone(money(""))


class SnapshotCheckTests(unittest.TestCase):
    def test_new_source_is_allowed(self):
        from pipeline.check_snapshot import check

        prev = {"counts": {"buildings": 10, "permitRows": 10, "violations": 10, "complaints": 10}, "asOf": {}}
        new = {"counts": {"buildings": 10, "permitRows": 10, "violations": 10, "complaints": 10, "ecb": 5}, "asOf": {}}
        self.assertEqual(check(prev, new), [])
        dropped = {"counts": {**new["counts"], "ecb": 1}, "asOf": {}}
        self.assertEqual(len(check(new, dropped)), 1)


class RiskTests(unittest.TestCase):
    def test_known_mix(self):
        result = delay_risk(
            {
                "openHigh": 1,
                "openModerate": 0,
                "openStandard": 0,
                "complaints24m": 2,
                "complaintsOpen": 1,
                "permits24m": 4,
                "nbOrDm24m": 1,
                "buildingMedianDays": 100,
                "areaMedianDays": 40,
                "nearbyPermits12m": 20,
            }
        )
        self.assertEqual(result["parts"]["violations"], 12)
        self.assertEqual(result["parts"]["complaints"], 6)
        self.assertEqual(result["parts"]["permits"], 7.8)
        self.assertEqual(result["parts"]["drag"], 10)
        self.assertEqual(result["parts"]["nearby"], 7.5)
        self.assertEqual(result["total"], 43)
        self.assertEqual(result["band"], "Watch")

    def test_caps_and_missing_timeline(self):
        result = delay_risk(
            {
                "openHigh": 10,
                "openModerate": 0,
                "openStandard": 0,
                "complaints24m": 100,
                "complaintsOpen": 100,
                "permits24m": 100,
                "nbOrDm24m": 10,
                "buildingMedianDays": None,
                "areaMedianDays": 10,
                "nearbyPermits12m": 1000,
            }
        )
        self.assertEqual(result["parts"]["violations"], 34)
        self.assertEqual(result["parts"]["complaints"], 18)
        self.assertEqual(result["parts"]["permits"], 18)
        self.assertEqual(result["parts"]["drag"], 0)
        self.assertEqual(result["parts"]["nearby"], 15)
        self.assertEqual(result["total"], 85)
        self.assertEqual(result["band"], "High")

    def test_faster_than_area_adds_no_drag(self):
        result = delay_risk(
            {
                "openHigh": 0,
                "openModerate": 0,
                "openStandard": 0,
                "complaints24m": 0,
                "complaintsOpen": 0,
                "permits24m": 0,
                "nbOrDm24m": 0,
                "buildingMedianDays": 10,
                "areaMedianDays": 40,
                "nearbyPermits12m": None,
            }
        )
        self.assertEqual(result["total"], 0)
        self.assertEqual(result["band"], "Quiet")


class ModelTests(unittest.TestCase):
    def test_sigmoid_case(self):
        # intercept 0.2, one standardized feature with coefficient 0.5 and value 1
        score = predict([0.2, 0.5], [1.0, 1.0])
        self.assertAlmostEqual(score, 0.6681877722, places=9)

    def test_auc_edges(self):
        self.assertEqual(roc_auc([0, 0, 1, 1], [0.1, 0.2, 0.8, 0.9]), 1)
        self.assertEqual(roc_auc([0, 1], [0.5, 0.5]), 0.5)

    def test_fit_separates_a_toy_problem(self):
        rows = []
        labels = []
        for i in range(40):
            rows.append([1.0, -2.0 if i < 20 else 2.0])
            labels.append(0 if i < 20 else 1)
        weights, _nll, _epochs = fit_logistic(rows, labels, l2=0.01, lr=0.4, epochs=400)
        low = predict(weights, [1.0, -2.0])
        high = predict(weights, [1.0, 2.0])
        self.assertLess(low, 0.2)
        self.assertGreater(high, 0.8)
        self.assertGreater(roc_auc(labels, [predict(weights, row) for row in rows]), 0.95)


class SeverityTests(unittest.TestCase):
    def test_open_keywords(self):
        self.assertEqual(severity(True, "ROOF WAS DEFLECTING", "V-DOB VIOLATION - ACTIVE"), "high")
        self.assertEqual(severity(True, "plumbing fixture", "VW-VIOLATION WORK WITHOUT PERMIT - ACTIVE"), "moderate")
        self.assertEqual(severity(False, "UNSAFE", "DISMISSED"), "closed")
        self.assertEqual(severity(None, "", ""), "unspecified")


if __name__ == "__main__":
    unittest.main()
