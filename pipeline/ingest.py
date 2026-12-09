#!/usr/bin/env python3
"""Download a NYC DOB study extract and write the files the app reads.

Study area is eight ZIP codes, one window for every source. Records join on
BIN, then on borough-block-lot, then on house number + normalized street + ZIP.
Personal owner names and phone numbers are not requested.

Rerun is safe: successful SODA responses are cached under data/raw.
"""

from __future__ import annotations

import calendar
import hashlib
import json
import math
import os
import random
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
RAW = DATA / "raw"
HOST = "https://data.cityofnewyork.us/resource"
UA = "BuildLensNYC/0.1 (portfolio study extract; contact local dev)"

# Common names for the ZIP, not official neighborhood boundaries.
# Neighborhoods on a building come from the permit's NTA field.
STUDY_ZIPS = [
    ("10001", "Chelsea / Hudson Yards"),
    ("10013", "Tribeca / SoHo"),
    ("11101", "Long Island City"),
    ("11201", "Downtown Brooklyn / DUMBO"),
    ("11211", "Williamsburg"),
    ("11222", "Greenpoint"),
    ("10454", "Mott Haven"),
    ("10301", "St. George"),
]

WINDOW_START = date(2020, 1, 1)
WINDOW_END = date(2027, 1, 1)  # exclusive
PERMIT_CAP_FOR_2020 = 80000

BOROUGH_NAMES = {
    "MANHATTAN": "Manhattan",
    "NEW YORK": "Manhattan",
    "MN": "Manhattan",
    "1": "Manhattan",
    "BRONX": "Bronx",
    "THE BRONX": "Bronx",
    "BX": "Bronx",
    "2": "Bronx",
    "BROOKLYN": "Brooklyn",
    "KINGS": "Brooklyn",
    "BK": "Brooklyn",
    "3": "Brooklyn",
    "QUEENS": "Queens",
    "QN": "Queens",
    "4": "Queens",
    "STATEN ISLAND": "Staten Island",
    "RICHMOND": "Staten Island",
    "SI": "Staten Island",
    "5": "Staten Island",
}
BOROUGH_CODE = {
    "Manhattan": "1",
    "Bronx": "2",
    "Brooklyn": "3",
    "Queens": "4",
    "Staten Island": "5",
}

SUFFIX = {
    "STREET": "ST",
    "STR": "ST",
    "AVENUE": "AVE",
    "AV": "AVE",
    "BOULEVARD": "BLVD",
    "PLACE": "PL",
    "ROAD": "RD",
    "DRIVE": "DR",
    "LANE": "LN",
    "COURT": "CT",
    "TERRACE": "TER",
    "PARKWAY": "PKWY",
    "HIGHWAY": "HWY",
    "EXPRESSWAY": "EXPY",
    "PLAZA": "PLZ",
    "SQUARE": "SQ",
}
DIRECTION = {"EAST": "E", "WEST": "W", "NORTH": "N", "SOUTH": "S"}

HIGH_WORDS = (
    "UNSAFE",
    "COLLAPSE",
    "STRUCTURAL",
    "FACADE",
    "FAÇADE",
    "STOP WORK",
    "IMMEDIATELY HAZARDOUS",
    "IMMINENT",
    "DEFLECT",
    "STABILITY",
    "IN DANGER OF COLLAPSE",
)
MODERATE_WORDS = (
    "WORK WITHOUT PERMIT",
    "WORK W/O PERMIT",
    "WITHOUT PERMIT",
    "ELEVATOR",
    "BOILER",
    "OCCUPANCY",
    "EGRESS",
    "SPRINKLER",
)

FEATURE_SPEC = [
    ("log1p_permit_rows", "Permit volume"),
    ("log1p_permit_rows_3y", "Recent permit volume"),
    ("share_nb_jobs", "Share of jobs that are new buildings"),
    ("share_a1_jobs", "Share of jobs that are Alteration type 1"),
    ("share_dm_jobs", "Share of jobs that are demolitions"),
    ("log1p_contractors", "Distinct contractor names"),
    ("median_days", "Median days from filing to issuance"),
    ("median_days_missing", "Filing-to-issuance median was imputed"),
    ("log1p_complaints_3y", "Complaints in the last 3 years of that extract"),
    ("share_complaints_open", "Share of those complaints still open"),
    ("log1p_nearby_12m", "Nearby permits in the last 12 months"),
    ("residential", "Residential flag on the permit"),
    ("residential_unknown", "Residential flag was blank"),
    ("boro_bronx", "Borough is the Bronx"),
    ("boro_brooklyn", "Borough is Brooklyn"),
    ("boro_queens", "Borough is Queens"),
    ("boro_staten_island", "Borough is Staten Island"),
    ("nta_open_rate", "Share of other buildings in the area with an open violation"),
]

SOURCES = [
    {
        "id": "rbx6-tga4",
        "name": "DOB NOW: Build – Approved Permits",
        "url": "https://data.cityofnewyork.us/Housing-Development/DOB-NOW-Build-Approved-Permits/rbx6-tga4",
        "note": "Current permits. Approval-to-issuance is not the original filing clock, so these rows are left out of the issuance-drag score.",
    },
    {
        "id": "ipu4-2q9a",
        "name": "DOB Permit Issuance",
        "url": "https://data.cityofnewyork.us/Housing-Development/DOB-Permit-Issuance/ipu4-2q9a",
        "note": "BIS permits from 2019 through June 2020, requested so the filing clock can be compared with DOB NOW. A snapshot may contain none of these rows when that service times out.",
    },
    {
        "id": "3h2n-5cm9",
        "name": "DOB Violations",
        "url": "https://data.cityofnewyork.us/Housing-Development/DOB-Violations/3h2n-5cm9",
        "note": "Older BIS civil penalties. Some rows are also in the safety-violation file.",
    },
    {
        "id": "855j-jady",
        "name": "DOB Safety Violations",
        "url": "https://data.cityofnewyork.us/Housing-Development/DOB-Safety-Violations/855j-jady",
        "note": "Newer safety violations. Status Active is treated as unresolved.",
    },
    {
        "id": "eabe-havv",
        "name": "DOB Complaints Received",
        "url": "https://data.cityofnewyork.us/Housing-Development/DOB-Complaints-Received/eabe-havv",
        "note": "Complaints from 311 and DOB staff. A complaint is an allegation, not a finding.",
    },
    {
        "id": "6bgk-3dad",
        "name": "DOB ECB Violations",
        "url": "https://data.cityofnewyork.us/Housing-Development/DOB-ECB-Violations/6bgk-3dad",
        "note": "Summonses DOB issues that OATH (formerly ECB) adjudicates. Issued since 2021, plus older ones still active. Shown on profiles only: they are not part of the delay signal or the model.",
    },
]


class SplitNeeded(Exception):
    pass


class ServerBusy(Exception):
    pass


def sval(row: dict, key: str) -> str:
    value = row.get(key)
    if value is None:
        return ""
    return str(value).strip()


def parse_date(value: str | None) -> date | None:
    if not value:
        return None
    text = str(value).strip()
    if not text:
        return None
    candidates = [text]
    if "T" in text:
        candidates.insert(0, text[:10])
    for candidate in candidates:
        for fmt in ("%Y-%m-%d", "%Y%m%d", "%m/%d/%Y", "%m/%d/%y"):
            try:
                return datetime.strptime(candidate, fmt).date()
            except ValueError:
                continue
    return None


def iso(value: date | None) -> str | None:
    return value.isoformat() if value else None


def add_months(value: date, months: int) -> date:
    month_index = value.month - 1 + months
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def in_window(value: date | None, as_of: date | None, months: int) -> bool:
    if value is None or as_of is None:
        return False
    return add_months(as_of, -months) <= value <= as_of


def median(values: list[float]) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    mid = len(ordered) // 2
    if len(ordered) % 2:
        return float(ordered[mid])
    return (ordered[mid - 1] + ordered[mid]) / 2


def round1(value: float) -> float:
    return math.floor(value * 10 + 0.5) / 10


def round_half_up(value: float) -> int:
    return int(math.floor(value + 0.5))


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def delay_risk(inputs: dict) -> dict:
    """Weighted index. Caps sum to 100. See the method page for the reading."""
    violations = round1(
        clamp(
            inputs["openHigh"] * 12
            + inputs["openModerate"] * 7
            + inputs["openStandard"] * 4,
            0,
            34,
        )
    )
    complaints = round1(
        clamp(inputs["complaints24m"] * 1.5 + inputs["complaintsOpen"] * 3, 0, 18)
    )
    permits = round1(
        clamp(inputs["permits24m"] * 1.2 + inputs["nbOrDm24m"] * 3, 0, 18)
    )
    building_days = inputs["buildingMedianDays"]
    area_days = inputs["areaMedianDays"]
    if building_days is None or area_days is None:
        drag = 0.0
    else:
        delta = building_days - area_days
        drag = 0.0 if delta <= 0 else round1(clamp(delta / 90 * 15, 0, 15))
    nearby_value = inputs["nearbyPermits12m"]
    nearby = (
        0.0
        if nearby_value is None
        else round1(clamp(nearby_value / 40 * 15, 0, 15))
    )
    total = clamp(round_half_up(violations + complaints + permits + drag + nearby), 0, 100)
    if total >= 75:
        band = "High"
    elif total >= 50:
        band = "Elevated"
    elif total >= 25:
        band = "Watch"
    else:
        band = "Quiet"
    return {
        "total": int(total),
        "band": band,
        "parts": {
            "violations": violations,
            "complaints": complaints,
            "permits": permits,
            "drag": drag,
            "nearby": nearby,
        },
    }


def norm_borough(value: str) -> str:
    return BOROUGH_NAMES.get(value.strip().upper(), "")


def norm_zip(value: str) -> str:
    digits = re.sub(r"\D", "", value or "")
    return digits[:5]


def norm_bin(value: str) -> str:
    digits = re.sub(r"\D", "", value or "")
    stripped = digits.lstrip("0")
    return stripped or ("0" if digits else "")


def make_bbl(borough: str, block: str, lot: str, existing: str = "") -> str:
    existing_digits = re.sub(r"\D", "", existing or "")
    if len(existing_digits) == 10 and existing_digits[0] in "12345":
        return existing_digits
    code = BOROUGH_CODE.get(norm_borough(borough) or "")
    if not code and borough.strip() in "12345" and len(borough.strip()) == 1:
        code = borough.strip()
    if not code:
        named = norm_borough(borough)
        code = BOROUGH_CODE.get(named, "")
    if not code:
        return ""
    block_digits = re.sub(r"\D", "", block or "")
    lot_digits = re.sub(r"\D", "", lot or "")
    if not block_digits or not lot_digits:
        return ""
    block5 = block_digits.zfill(5)[-5:]
    lot4 = lot_digits[-4:].zfill(4) if len(lot_digits) > 4 else lot_digits.zfill(4)
    return code + block5 + lot4


def norm_street(name: str) -> str:
    tokens = re.sub(r"[^A-Z0-9 ]", " ", (name or "").upper()).split()
    out = []
    for token in tokens:
        if token in SUFFIX:
            out.append(SUFFIX[token])
        elif token in DIRECTION:
            out.append(DIRECTION[token])
        else:
            out.append(token)
    return " ".join(out)


def house_tokens(house: str) -> list[str]:
    raw = re.sub(r"[^A-Z0-9]", "", (house or "").upper())
    tokens: list[str] = []
    match = re.match(r"(\d+)", raw)
    if match:
        tokens.append(match.group(1))
    if raw and raw not in tokens:
        tokens.append(raw)
    return tokens


def title_street(name: str) -> str:
    parts = []
    for token in re.sub(r"\s+", " ", (name or "").strip()).split(" "):
        bare = re.sub(r"[^A-Za-z0-9]", "", token).upper()
        if re.fullmatch(r"\d+(ST|ND|RD|TH)", bare):
            parts.append(bare)
        else:
            parts.append(token.capitalize())
    return " ".join(parts)


def display_address(house: str, street: str) -> str:
    house = (house or "").strip()
    street = title_street(street)
    if house and street:
        return f"{house} {street}"
    return house or street or "Address not listed"


def format_community_board(value: str, borough: str) -> str:
    text = (value or "").strip().upper()
    match = re.fullmatch(r"([1-5])(\d{2})", text)
    if match and match.group(1) == BOROUGH_CODE.get(borough, ""):
        return f"CB {int(match.group(2))}"
    match = re.fullmatch(r"(MN|BX|BK|QN|SI)\s*-?\s*(\d{1,2})", text)
    if match:
        return f"CB {int(match.group(2))}"
    return text


def search_blob(
    house: str, street: str, borough: str, zip_code: str, bin_: str, bbl: str, nta: str
) -> str:
    original = re.sub(r"[^A-Z0-9 ]", " ", (street or "").upper())
    parts = [
        " ".join(house_tokens(house)),
        norm_street(street),
        original,
        borough.upper(),
        zip_code,
        bin_,
        bbl,
        (nta or "").upper(),
    ]
    seen: set[str] = set()
    words: list[str] = []
    for part in parts:
        for word in re.sub(r"[^A-Z0-9 ]", " ", part.upper()).split():
            if word not in seen:
                seen.add(word)
                words.append(word)
    return " ".join(words)


def clean_text(value: str, limit: int = 360) -> str:
    text = re.sub(r"\s+", " ", (value or "")).strip()
    if len(text) > limit:
        return text[: limit - 1].rstrip() + "…"
    return text


def parse_residential(value: str) -> bool | None:
    text = (value or "").strip().upper()
    if not text:
        return None
    if text in {"YES", "Y", "TRUE", "T", "1", "RESIDENTIAL"}:
        return True
    if text in {"NO", "N", "FALSE", "F", "0", "NON-RESIDENTIAL", "NONRESIDENTIAL"}:
        return False
    return None


def norm_contractor(name: str) -> str:
    text = re.sub(r"[^A-Z0-9 ]", " ", (name or "").upper())
    text = re.sub(r"\b(INC|LLC|LLP|CORP|CORPORATION|CO|COMPANY|LTD|THE)\b", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    if text in {"NA", "N A", "NONE", "UNKNOWN", "SELF", "OWNER", "TBD", "TEST"}:
        return ""
    return text if len(text) >= 3 else ""


def bis_open(category: str) -> bool | None:
    text = (category or "").upper()
    if "DISMISSED" in text or "RESOLVED" in text:
        return False
    if "ACTIVE" in text:
        return True
    return None


def safety_open(status: str) -> bool | None:
    text = (status or "").strip().upper()
    if text in {"ACTIVE", "OPEN"}:
        return True
    if any(word in text for word in ("CLOSE", "DISMISS", "RESOLV", "RESCIND")):
        return False
    return None


def ecb_open(status: str) -> bool | None:
    """ECB status is ACTIVE until the summons is resolved."""
    value = (status or "").strip().upper()
    if value == "ACTIVE":
        return True
    if value.startswith("RESOLVE"):
        return False
    return None


def ecb_class(value: str) -> str:
    """'CLASS - 2' becomes 'Class 2'. Older rows say Hazardous or Non-Hazardous."""
    text = (value or "").strip()
    match = re.match(r"(?i)class\s*-?\s*(\d)", text)
    if match:
        return f"Class {match.group(1)}"
    if not text:
        return ""
    return text[:1].upper() + text[1:].lower()


def money(value: str) -> float | None:
    try:
        return round(float(value), 2)
    except (TypeError, ValueError):
        return None


def severity(is_open: bool | None, text: str, category: str) -> str:
    if is_open is False:
        return "closed"
    if is_open is None:
        return "unspecified"
    blob = f"{text} {category}".upper()
    if any(word in blob for word in HIGH_WORDS):
        return "high"
    if any(word in blob for word in MODERATE_WORDS):
        return "moderate"
    return "standard"


def haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6_371_000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(min(1, a)))


def in_bounds(lat: float | None, lng: float | None) -> bool:
    if lat is None or lng is None:
        return False
    return 40.4 <= lat <= 40.95 and -74.3 <= lng <= -73.7


def parse_coord(value: str) -> float | None:
    if not value:
        return None
    try:
        number = float(value)
    except ValueError:
        return None
    if not math.isfinite(number) or number == 0:
        return None
    return number


def most_common(values: list[str]) -> str:
    counts: dict[str, int] = defaultdict(int)
    for value in values:
        if value:
            counts[value] += 1
    if not counts:
        return ""
    return max(counts.items(), key=lambda item: (item[1], item[0]))[0]


def sigmoid(z: float) -> float:
    if z > 30:
        return 1.0
    if z < -30:
        return 0.0
    return 1 / (1 + math.exp(-z))


def fit_logistic(x_rows: list[list[float]], y: list[int], l2: float = 0.08, lr: float = 0.45, epochs: int = 700):
    n = len(x_rows)
    p = len(x_rows[0])
    weights = [0.0] * p
    previous = None
    used = 0
    nll = 0.0
    for epoch in range(epochs):
        grad = [0.0] * p
        nll = 0.0
        for i in range(n):
            z = sum(weights[j] * x_rows[i][j] for j in range(p))
            h = sigmoid(z)
            clipped = min(1 - 1e-12, max(1e-12, h))
            nll -= y[i] * math.log(clipped) + (1 - y[i]) * math.log(1 - clipped)
            err = h - y[i]
            for j in range(p):
                grad[j] += err * x_rows[i][j]
        nll /= n
        for j in range(p):
            penalty = l2 * weights[j] if j else 0.0
            weights[j] -= lr * (grad[j] / n + penalty)
        used = epoch + 1
        if previous is not None and abs(previous - nll) < 1e-7 and epoch > 80:
            break
        previous = nll
        lr *= 0.997
    return weights, nll, used


def roc_auc(y: list[int], scores: list[float]) -> float | None:
    n_pos = sum(y)
    n_neg = len(y) - n_pos
    if n_pos == 0 or n_neg == 0:
        return None
    order = sorted(range(len(y)), key=lambda i: scores[i])
    ranks = [0.0] * len(y)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and scores[order[j + 1]] == scores[order[i]]:
            j += 1
        average = (i + 1 + j + 1) / 2
        for k in range(i, j + 1):
            ranks[order[k]] = average
        i = j + 1
    sum_pos = sum(ranks[i] for i in range(len(y)) if y[i] == 1)
    return (sum_pos - n_pos * (n_pos + 1) / 2) / (n_pos * n_neg)


def brier(y: list[int], scores: list[float]) -> float:
    return sum((score - label) ** 2 for score, label in zip(scores, y)) / len(y)


def log_loss(y: list[int], scores: list[float]) -> float:
    total = 0.0
    for label, score in zip(y, scores):
        clipped = min(1 - 1e-12, max(1e-12, score))
        total -= label * math.log(clipped) + (1 - label) * math.log(1 - clipped)
    return total / len(y)


def predict(weights: list[float], row: list[float]) -> float:
    return sigmoid(sum(w * x for w, x in zip(weights, row)))


def request_json(dataset: str, params: dict) -> list:
    query = urllib.parse.urlencode(params)
    url = f"{HOST}/{dataset}.json?{query}"
    digest = hashlib.sha1(url.encode()).hexdigest()
    cached = RAW / f"{digest}.json"
    if cached.exists() and not os.environ.get("REFRESH"):
        return json.loads(cached.read_text())
    delay = 2.0
    last_error = "unknown"
    for attempt in range(8):
        headers = {"User-Agent": UA, "Accept": "application/json"}
        token = os.environ.get("SODA_APP_TOKEN", "").strip()
        if token:
            # An app token gets a higher rate limit than anonymous requests.
            headers["X-App-Token"] = token
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=45) as response:
                body = response.read()
            data = json.loads(body)
            if isinstance(data, dict) and data.get("message"):
                raise RuntimeError(data.get("message"))
            if not isinstance(data, list):
                raise RuntimeError(f"unexpected payload from {dataset}")
            RAW.mkdir(parents=True, exist_ok=True)
            cached.write_text(body.decode())
            time.sleep(1.25)
            return data
        except urllib.error.HTTPError as error:
            detail = error.read().decode()[:240]
            last_error = f"{error.code} {detail}"
            if error.code == 429:
                wait = min(40, 12 * (attempt + 1))
                print(f"  {dataset} rate limited, waiting {wait:.0f}s", flush=True)
                time.sleep(wait)
                continue
            if error.code in {500, 502, 503, 504}:
                print(f"  {dataset} {error.code} on attempt {attempt + 1}", flush=True)
                if attempt >= 3:
                    raise ServerBusy(last_error)
                time.sleep(8 * (attempt + 1))
                continue
            raise RuntimeError(last_error) from error
        except (TimeoutError, urllib.error.URLError) as error:
            last_error = str(error)
            print(f"  {dataset} network retry: {last_error}", flush=True)
            if attempt >= 2:
                raise ServerBusy(last_error)
            time.sleep(5)
    raise RuntimeError(f"{dataset} failed after retries: {last_error}")


def soda_count(dataset: str, where: str) -> int:
    rows = request_json(dataset, {"$select": "count(*)", "$where": where})
    return int(float(next(iter(rows[0].values()))))


def fetch_where(dataset: str, select: str, where: str, limit: int = 50000, order: str = "") -> list:
    """Page until a short page. If the server caps below the requested limit, follow that cap."""
    rows: list = []
    offset = 0
    page_limit = limit
    while offset <= 300000:
        params = {
            "$select": select,
            "$where": where,
            "$limit": str(page_limit),
            "$offset": str(offset),
        }
        if order:
            params["$order"] = order
        page = request_json(dataset, params)
        rows.extend(page)
        if len(page) < page_limit:
            capped = page and offset == 0 and page_limit > len(page) and len(page) in {1000, 2000, 5000, 10000}
            if capped:
                page_limit = len(page)
                offset = len(page)
                print(f"    {dataset} page cap {page_limit}", flush=True)
                continue
            return rows
        offset += len(page)
        print(f"    {dataset} offset {offset}", flush=True)
    raise RuntimeError(f"slice still truncated: {where[:180]}")


def fetch_offset(dataset: str, select: str, where: str) -> list:
    rows: list = []
    offset = 0
    limit = 50000
    while offset <= 200000:
        page = request_json(
            dataset,
            {
                "$select": select,
                "$where": where,
                "$limit": str(limit),
                "$offset": str(offset),
            },
        )
        rows.extend(page)
        print(f"    offset {offset} +{len(page)}", flush=True)
        if len(page) < limit:
            return rows
        offset += limit
    raise RuntimeError(f"slice still truncated: {where}")


def fetch_stepped(
    dataset: str,
    select: str,
    where_fn,
    start: date,
    end: date,
    step_days: int,
    limit: int = 50000,
    order: str = "",
) -> list:
    """Ask for shorter date windows first. A five-year SODA query is what the server answers with 503."""
    rows: list = []
    cursor = start
    while cursor < end:
        nxt = min(end, cursor + timedelta(days=step_days))
        print(f"    {dataset} {cursor.isoformat()} .. {nxt.isoformat()}", flush=True)
        rows.extend(fetch_range(dataset, select, where_fn, cursor, nxt, limit=limit, order=order))
        cursor = nxt
    return rows


def fetch_range(
    dataset: str,
    select: str,
    where_fn,
    start: date,
    end: date,
    limit: int = 50000,
    order: str = "",
) -> list:
    try:
        return fetch_where(dataset, select, where_fn(start, end), limit=limit, order=order)
    except (SplitNeeded, ServerBusy) as error:
        span = (end - start).days
        if span <= 7:
            for extra in range(3):
                print(f"    {dataset} still busy on a {span}-day slice, retry {extra + 1}", flush=True)
                time.sleep(8 * (extra + 1))
                try:
                    return fetch_where(dataset, select, where_fn(start, end), limit=limit, order=order)
                except ServerBusy:
                    if extra == 2:
                        raise
        mid = start + timedelta(days=span // 2)
        if mid <= start or mid >= end:
            return fetch_offset(dataset, select, where_fn(start, end))
        print(f"    splitting {dataset} {start.isoformat()} .. {end.isoformat()} after {type(error).__name__}", flush=True)
        left = fetch_range(dataset, select, where_fn, start, mid, limit=limit, order=order)
        right = fetch_range(dataset, select, where_fn, mid, end, limit=limit, order=order)
        return left + right


PERMIT_SELECT = ",".join(
    [
        "borough",
        "bin__",
        "house__",
        "street_name",
        "job__",
        "job_type",
        "work_type",
        "permit_status",
        "filing_status",
        "permit_type",
        "permit_sequence__",
        "filing_date",
        "issuance_date",
        "expiration_date",
        "zip_code",
        "block",
        "lot",
        "bbl",
        "community_board",
        "bldg_type",
        "residential",
        "gis_latitude",
        "gis_longitude",
        "gis_nta_name",
        "permittee_s_business_name",
    ]
)
BIS_SELECT = ",".join(
    [
        "boro",
        "bin",
        "block",
        "lot",
        "issue_date",
        "violation_type_code",
        "violation_number",
        "disposition_date",
        "description",
        "violation_category",
        "violation_type",
        "house_number",
        "street",
    ]
)
# Respondent names and addresses are left out, as owner names are on permits.
ECB_SELECT = ",".join(
    [
        "ecb_violation_number",
        "ecb_violation_status",
        "dob_violation_number",
        "bin",
        "boro",
        "block",
        "lot",
        "issue_date",
        "hearing_date",
        "severity",
        "violation_type",
        "violation_description",
        "penality_imposed",
        "amount_paid",
        "balance_due",
        "infraction_code1",
        "section_law_description1",
        "hearing_status",
        "certification_status",
    ]
)

SAFETY_SELECT = ",".join(
    [
        "bin",
        "violation_issue_date",
        "violation_number",
        "violation_type",
        "violation_remarks",
        "violation_status",
        "borough",
        "block",
        "lot",
        "house_number",
        "street",
        "zip",
        "latitude",
        "longitude",
        "bbl",
    ]
)
COMPLAINT_SELECT = ",".join(
    [
        "complaint_number",
        "status",
        "date_entered",
        "zip_code",
        "bin",
        "house_number",
        "house_street",
        "complaint_category",
        "disposition_date",
        "disposition_code",
        "inspection_date",
    ]
)


NOW_SELECT = ",".join(
    [
        "borough",
        "bin",
        "house_no",
        "street_name",
        "job_filing_number",
        "work_type",
        "permit_status",
        "filing_reason",
        "issued_date",
        "expired_date",
        "zip_code",
        "block",
        "lot",
        "bbl",
        "community_board",
        "latitude",
        "longitude",
        "nta",
        "applicant_business_name",
        "job_description",
        "sequence_number",
    ]
)
WINDOW_REASON = (
    "DOB NOW approved permits issued since 2022 are the current record in these ZIP codes. "
    "BIS Permit Issuance thins out here in early 2020, when DOB moved issuance into DOB NOW. "
    "The pipeline also requests BIS permits from 2019 through June 2020 so a filing-to-issuance clock can be compared. "
    "Violations and complaints come from their own files."
)


def normalize_now(row: dict) -> dict:
    work = sval(row, "work_type")
    return {
        "system": "DOB NOW",
        "borough": sval(row, "borough"),
        "bin__": sval(row, "bin"),
        "house__": sval(row, "house_no"),
        "street_name": sval(row, "street_name"),
        "job__": sval(row, "job_filing_number"),
        "job_type": work,
        "work_type": work,
        "permit_status": sval(row, "permit_status"),
        "filing_status": sval(row, "filing_reason"),
        "permit_type": "",
        "permit_sequence__": sval(row, "sequence_number"),
        "filing_date": "",
        "issuance_date": sval(row, "issued_date"),
        "expiration_date": sval(row, "expired_date"),
        "zip_code": sval(row, "zip_code"),
        "block": sval(row, "block"),
        "lot": sval(row, "lot"),
        "bbl": sval(row, "bbl"),
        "community_board": sval(row, "community_board"),
        "bldg_type": "",
        "residential": "",
        "gis_latitude": sval(row, "latitude"),
        "gis_longitude": sval(row, "longitude"),
        "gis_nta_name": sval(row, "nta"),
        "permittee_s_business_name": sval(row, "applicant_business_name"),
        "job_description": sval(row, "job_description"),
    }


def download() -> dict:
    print("downloading DOB NOW permits…", flush=True)
    permits = []
    for zip_code, _label in STUDY_ZIPS:
        def where_now(range_start: date, range_end: date, zip_code=zip_code):
            return (
                f"zip_code='{zip_code}' AND issued_date >= '{range_start.isoformat()}T00:00:00.000' "
                f"AND issued_date < '{range_end.isoformat()}T00:00:00.000'"
            )

        rows = fetch_range("rbx6-tga4", NOW_SELECT, where_now, date(2022, 1, 1), WINDOW_END)
        print(f"  NOW {zip_code}: {len(rows)}", flush=True)
        permits.extend(normalize_now(row) for row in rows)

    notes: list[str] = []
    start = date(2021, 1, 1)

    print("downloading safety violations…", flush=True)
    safety = []
    for zip_code, _label in STUDY_ZIPS:
        def where_safety(range_start: date, range_end: date, zip_code=zip_code):
            return (
                f"zip='{zip_code}' AND violation_issue_date >= '{range_start.isoformat()}T00:00:00.000' "
                f"AND violation_issue_date < '{range_end.isoformat()}T00:00:00.000'"
            )

        try:
            rows = fetch_stepped("855j-jady", SAFETY_SELECT, where_safety, start, WINDOW_END, 184)
        except (ServerBusy, RuntimeError, TimeoutError, urllib.error.URLError) as error:
            notes.append(f"Safety violations for ZIP {zip_code} stopped: {error}")
            print(f"  safety {zip_code} stopped: {error}", flush=True)
            break
        print(f"  {zip_code}: {len(rows)}", flush=True)
        safety.extend(rows)

    print("downloading BIS violations by borough and year…", flush=True)
    bis = []
    for code in "12345":
        def where_bis(range_start: date, range_end: date, code=code):
            return (
                f"boro='{code}' AND issue_date >= '{range_start.strftime('%Y%m%d')}' "
                f"AND issue_date < '{range_end.strftime('%Y%m%d')}'"
            )

        try:
            rows = fetch_stepped("3h2n-5cm9", BIS_SELECT, where_bis, start, WINDOW_END, 184)
        except (ServerBusy, RuntimeError, TimeoutError, urllib.error.URLError) as error:
            notes.append(f"BIS violations for borough {code} stopped: {error}")
            print(f"  BIS violations borough {code} stopped: {error}", flush=True)
            break
        print(f"  borough {code}: {len(rows)}", flush=True)
        bis.extend(rows)

    print("downloading ECB summonses by borough…", flush=True)
    ecb = []
    for code in "12345":
        def where_ecb(range_start: date, range_end: date, code=code):
            return (
                f"boro='{code}' AND issue_date >= '{range_start.strftime('%Y%m%d')}' "
                f"AND issue_date < '{range_end.strftime('%Y%m%d')}'"
            )

        older_active = (
            f"boro='{code}' AND ecb_violation_status='ACTIVE' "
            f"AND issue_date < '{start.strftime('%Y%m%d')}'"
        )
        try:
            rows = fetch_stepped("6bgk-3dad", ECB_SELECT, where_ecb, start, WINDOW_END, 184)
            try:
                rows.extend(fetch_where("6bgk-3dad", ECB_SELECT, older_active))
            except (SplitNeeded, ServerBusy):
                rows.extend(fetch_offset("6bgk-3dad", ECB_SELECT, older_active))
        except (ServerBusy, RuntimeError, TimeoutError, urllib.error.URLError) as error:
            notes.append(f"ECB summonses for borough {code} stopped: {error}")
            print(f"  ECB borough {code} stopped: {error}", flush=True)
            break
        print(f"  borough {code}: {len(rows)}", flush=True)
        ecb.extend(rows)

    print("downloading complaints…", flush=True)
    complaints = []
    year = 2019
    while year < WINDOW_END.year:
        for zip_code, _label in STUDY_ZIPS:
            # A year of one ZIP is usually small. Try the year, then months.
            # Unpadded month 1 (`1/%`) also matches 10, 11, and 12, so those months
            # are excluded from the single-digit pattern.
            where_year = f"zip_code='{zip_code}' AND date_entered like '%/{year}'"
            try:
                rows = fetch_where("eabe-havv", COMPLAINT_SELECT, where_year)
            except (RuntimeError, TimeoutError, urllib.error.URLError) as error:
                notes.append(f"Complaints for ZIP {zip_code} in {year} stopped: {error}")
                print(f"  complaints {zip_code} {year} stopped: {error}", flush=True)
                continue
            except (SplitNeeded, ServerBusy):
                rows = []
                for month in range(1, 13):
                    padded = f"{month:02d}"
                    if month < 10:
                        month_match = (
                            f"(date_entered like '{padded}/%/{year}' OR "
                            f"(date_entered like '{month}/%/{year}' AND "
                            f"date_entered not like '{month}_/%/{year}'))"
                        )
                    else:
                        month_match = f"date_entered like '{padded}/%/{year}'"
                    where_month = f"zip_code='{zip_code}' AND {month_match}"
                    try:
                        rows.extend(fetch_where("eabe-havv", COMPLAINT_SELECT, where_month))
                    except (SplitNeeded, ServerBusy):
                        rows.extend(fetch_offset("eabe-havv", COMPLAINT_SELECT, where_month))
            complaints.extend(rows)
        print(f"  complaints through {year}: {len(complaints)}", flush=True)
        year += 1

    print("downloading BIS permits for 2019 through June 2020…", flush=True)
    for zip_code, _label in STUDY_ZIPS:
        def where_permit(range_start: date, range_end: date, zip_code=zip_code):
            return (
                f"zip_code='{zip_code}' AND issuance_date >= '{range_start.isoformat()}T00:00:00.000' "
                f"AND issuance_date < '{range_end.isoformat()}T00:00:00.000'"
            )

        try:
            rows = fetch_stepped(
                "ipu4-2q9a",
                PERMIT_SELECT,
                where_permit,
                date(2019, 1, 1),
                date(2020, 7, 1),
                46,
                limit=2500,
                order="issuance_date",
            )
        except (ServerBusy, RuntimeError, TimeoutError, urllib.error.URLError) as error:
            notes.append(f"BIS permit issuance for ZIP {zip_code} stopped: {error}")
            print(f"  BIS {zip_code} stopped: {error}", flush=True)
            break
        print(f"  BIS {zip_code}: {len(rows)}", flush=True)
        for row in rows:
            row["system"] = "BIS"
        permits.extend(rows)

    return {
        "permits": permits,
        "safety": safety,
        "bis": bis,
        "complaints": complaints,
        "ecb": ecb,
        "notes": notes,
    }


def dated_days(filed: date | None, issued: date | None) -> int | None:
    if filed is None or issued is None:
        return None
    days = (issued - filed).days
    if days < 0 or days > 3650:
        return None
    return days


def transform(raw: dict, start: date, window_reason: str) -> None:
    quality = {
        "negativeOrExtremeDurations": 0,
        "permitsMissingIssuance": 0,
        "coordinateSwaps": 0,
        "duplicateViolationRows": 0,
        "unexpectedResidential": [],
    }
    unexpected_residential: set[str] = set()
    permits_by_bin: dict[str, list] = defaultdict(list)
    seen_permits: set[tuple] = set()

    for row in raw["permits"]:
        bin_ = norm_bin(sval(row, "bin__"))
        if not bin_ or bin_ == "0":
            continue
        zip_code = norm_zip(sval(row, "zip_code"))
        if zip_code not in {code for code, _label in STUDY_ZIPS}:
            continue
        filed = parse_date(sval(row, "filing_date"))
        issued = parse_date(sval(row, "issuance_date"))
        if issued is None:
            quality["permitsMissingIssuance"] += 1
        if issued and (issued < date(2019, 1, 1) or issued >= WINDOW_END):
            continue
        system = sval(row, "system") or "BIS"
        days = dated_days(filed, issued) if system == "BIS" else None
        raw_days = None
        if filed and issued:
            raw_days = (issued - filed).days
        if raw_days is not None and days is None:
            quality["negativeOrExtremeDurations"] += 1
        key = (
            bin_,
            sval(row, "job__"),
            sval(row, "permit_sequence__"),
            sval(row, "work_type"),
            sval(row, "permit_type"),
            iso(issued),
            iso(filed),
            sval(row, "permit_status"),
        )
        if key in seen_permits:
            continue
        seen_permits.add(key)
        lat = parse_coord(sval(row, "gis_latitude"))
        lng = parse_coord(sval(row, "gis_longitude"))
        if lat is not None and lng is not None and lat < 0 < lng:
            lat, lng = lng, lat
            quality["coordinateSwaps"] += 1
        if not in_bounds(lat, lng):
            lat, lng = None, None
        residential_raw = sval(row, "residential")
        residential = parse_residential(residential_raw)
        if residential is None and residential_raw:
            unexpected_residential.add(residential_raw[:40])
        borough = norm_borough(sval(row, "borough"))
        job_type = sval(row, "job_type")
        work_type = sval(row, "work_type")
        if system == "BIS":
            job_type = job_type.upper()
            work_type = work_type.upper()
        permits_by_bin[bin_].append(
            {
                "job": sval(row, "job__"),
                "jobType": job_type,
                "workType": work_type,
                "system": system,
                "summary": clean_text(sval(row, "job_description"), 180),
                "status": sval(row, "permit_status").upper(),
                "filingStatus": sval(row, "filing_status").upper(),
                "permitType": sval(row, "permit_type").upper(),
                "filed": filed,
                "issued": issued,
                "expires": parse_date(sval(row, "expiration_date")),
                "contractor": clean_text(sval(row, "permittee_s_business_name"), 80),
                "contractorKey": norm_contractor(sval(row, "permittee_s_business_name")),
                "days": days,
                "lat": lat,
                "lng": lng,
                "nta": clean_text(sval(row, "gis_nta_name"), 80),
                "borough": borough,
                "zip": zip_code,
                "bbl": make_bbl(sval(row, "borough"), sval(row, "block"), sval(row, "lot"), sval(row, "bbl")),
                "house": sval(row, "house__"),
                "street": sval(row, "street_name"),
                "residential": residential,
                "buildingType": clean_text(sval(row, "bldg_type"), 40),
                "cb": sval(row, "community_board"),
            }
        )

    buildings: dict[str, dict] = {}
    for bin_, rows in permits_by_bin.items():
        rows.sort(key=lambda item: (item["issued"] or date.min, item["filed"] or date.min))
        latest = rows[-1]
        lats = [item["lat"] for item in rows if item["lat"] is not None]
        lngs = [item["lng"] for item in rows if item["lng"] is not None]
        borough = most_common([item["borough"] for item in rows]) or latest["borough"]
        house = most_common([item["house"] for item in rows]) or latest["house"]
        street = most_common([item["street"].upper() for item in rows if item["street"]]) or latest["street"]
        nta = most_common([item["nta"] for item in rows]) or "NTA not listed"
        zip_code = most_common([item["zip"] for item in rows])
        bbl = most_common([item["bbl"] for item in rows])
        cb_raw = most_common([item["cb"] for item in rows])
        residential_values = [item["residential"] for item in rows if item["residential"] is not None]
        residential = residential_values[-1] if residential_values else None
        building_type = ""
        for item in reversed(rows):
            if item["buildingType"]:
                building_type = item["buildingType"]
                break
        buildings[bin_] = {
            "bin": bin_,
            "bbl": bbl,
            "address": display_address(house, street),
            "house": house,
            "street": title_street(street),
            "streetNorm": norm_street(street),
            "borough": borough or "Borough not listed",
            "zip": zip_code,
            "nta": nta,
            "communityBoard": format_community_board(cb_raw, borough),
            "lat": median([lat for lat in lats if lat is not None]),
            "lng": median([lng for lng in lngs if lng is not None]),
            "residential": residential,
            "buildingType": building_type,
            "permits": rows,
        }

    by_bin = buildings
    by_bbl: dict[str, list[str]] = defaultdict(list)
    by_addr: dict[tuple[str, str, str], list[str]] = defaultdict(list)
    for building in buildings.values():
        if building["bbl"]:
            by_bbl[building["bbl"]].append(building["bin"])
        house_key = house_tokens(building["house"])
        if house_key and building["streetNorm"] and building["zip"]:
            by_addr[(house_key[0], building["streetNorm"], building["zip"])].append(building["bin"])

    def resolve(bin_value: str, bbl_value: str, house: str, street: str, zip_code: str) -> tuple[str, str] | None:
        normalized = norm_bin(bin_value)
        if normalized and normalized in by_bin:
            return normalized, "bin"
        if bbl_value:
            matches = by_bbl.get(bbl_value, [])
            if len(matches) == 1:
                return matches[0], "bbl"
        house_key = house_tokens(house)
        street_key = norm_street(street)
        if house_key and street_key and zip_code:
            matches = by_addr.get((house_key[0], street_key, zip_code), [])
            unique = list(dict.fromkeys(matches))
            if len(unique) == 1:
                return unique[0], "address"
        return None

    match_counts = {
        "violations": {"bin": 0, "bbl": 0, "address": 0, "unmatched": 0},
        "complaints": {"bin": 0, "bbl": 0, "address": 0, "unmatched": 0},
        "ecb": {"bin": 0, "bbl": 0, "address": 0, "unmatched": 0},
    }
    violations_by_bin: dict[str, list] = defaultdict(list)
    seen_violations: set[tuple] = set()

    def add_violation(record: dict, bin_value: str, bbl_value: str, house: str, street: str, zip_code: str) -> None:
        resolved = resolve(bin_value, bbl_value, house, street, zip_code)
        if not resolved:
            match_counts["violations"]["unmatched"] += 1
            return
        bin_, method = resolved
        key = (record["source"], record["number"], bin_)
        if key in seen_violations:
            return
        seen_violations.add(key)
        record["match"] = method
        match_counts["violations"][method] += 1
        violations_by_bin[bin_].append(record)

    for row in raw["bis"]:
        issued = parse_date(sval(row, "issue_date"))
        if issued and issued < date(2021, 1, 1):
            continue
        opened = bis_open(sval(row, "violation_category"))
        text = clean_text(sval(row, "description") or sval(row, "violation_type"))
        category = clean_text(sval(row, "violation_category"), 80)
        kind = clean_text(sval(row, "violation_type"), 80)
        add_violation(
            {
                "source": "bis",
                "number": sval(row, "violation_number"),
                "issued": issued,
                "disposition": parse_date(sval(row, "disposition_date")),
                "status": "Active" if opened else ("Dismissed or resolved" if opened is False else "Unspecified"),
                "category": category,
                "type": kind,
                "severity": severity(opened, f"{text} {kind}", category),
                "open": opened is True,
                "summary": text,
            },
            sval(row, "bin"),
            make_bbl(sval(row, "boro"), sval(row, "block"), sval(row, "lot")),
            sval(row, "house_number"),
            sval(row, "street"),
            "",
        )

    for row in raw["safety"]:
        issued = parse_date(sval(row, "violation_issue_date"))
        if issued and issued < start:
            continue
        opened = safety_open(sval(row, "violation_status"))
        remarks = clean_text(sval(row, "violation_remarks"))
        kind = clean_text(sval(row, "violation_type"), 40)
        status = sval(row, "violation_status") or "Unspecified"
        add_violation(
            {
                "source": "safety",
                "number": sval(row, "violation_number"),
                "issued": issued,
                "disposition": None,
                "status": status,
                "category": "Safety violation",
                "type": kind,
                "severity": severity(opened, f"{remarks} {kind}", kind),
                "open": opened is True,
                "summary": remarks or kind,
            },
            sval(row, "bin"),
            make_bbl(sval(row, "borough"), sval(row, "block"), sval(row, "lot"), sval(row, "bbl")),
            sval(row, "house_number"),
            sval(row, "street"),
            norm_zip(sval(row, "zip")),
        )

    for bin_, records in list(violations_by_bin.items()):
        safety_numbers = {
            item["number"] for item in records if item["source"] == "safety" and item["number"]
        }
        if not safety_numbers:
            continue
        kept = []
        for item in records:
            if item["source"] == "bis" and item["number"] in safety_numbers:
                quality["duplicateViolationRows"] += 1
                continue
            kept.append(item)
        violations_by_bin[bin_] = kept

    # ECB summonses: issued since 2021, or older and still active. They carry no
    # property ZIP, so they join on BIN, then on borough-block-lot.
    ecb_by_bin: dict[str, list] = defaultdict(list)
    seen_ecb: set[str] = set()
    for row in raw.get("ecb", []):
        number = sval(row, "ecb_violation_number")
        if number and number in seen_ecb:
            continue
        issued = parse_date(sval(row, "issue_date"))
        opened = ecb_open(sval(row, "ecb_violation_status"))
        if not opened and (issued is None or issued < date(2021, 1, 1)):
            continue
        resolved = resolve(
            sval(row, "bin"),
            make_bbl(sval(row, "boro"), sval(row, "block"), sval(row, "lot")),
            "",
            "",
            "",
        )
        if not resolved:
            match_counts["ecb"]["unmatched"] += 1
            continue
        bin_, method = resolved
        if number:
            seen_ecb.add(number)
        dob_number = sval(row, "dob_violation_number")
        linked = any(item["number"] == dob_number for item in violations_by_bin.get(bin_, [])) if dob_number else False
        ecb_by_bin[bin_].append(
            {
                "number": number,
                "issued": issued,
                "hearing": parse_date(sval(row, "hearing_date")),
                "status": "Active" if opened else ("Resolved" if opened is False else "Unspecified"),
                "open": opened is True,
                "severityClass": ecb_class(sval(row, "severity")),
                "type": clean_text(sval(row, "violation_type"), 60),
                "hearingStatus": clean_text(sval(row, "hearing_status"), 60),
                "certificationStatus": clean_text(sval(row, "certification_status"), 60),
                "penalty": money(sval(row, "penality_imposed")),
                "paid": money(sval(row, "amount_paid")),
                "balanceDue": money(sval(row, "balance_due")),
                "infraction": sval(row, "infraction_code1"),
                "law": clean_text(sval(row, "section_law_description1"), 160),
                "summary": clean_text(sval(row, "violation_description")),
                "dobViolation": dob_number,
                "linkedViolation": linked,
                "match": method,
            }
        )
        match_counts["ecb"][method] += 1

    complaints_by_bin: dict[str, list] = defaultdict(list)
    seen_complaints: set[str] = set()
    for row in raw["complaints"]:
        number = sval(row, "complaint_number")
        if number and number in seen_complaints:
            continue
        entered = parse_date(sval(row, "date_entered"))
        if entered and entered < start:
            continue
        zip_code = norm_zip(sval(row, "zip_code"))
        resolved = resolve(
            sval(row, "bin"),
            "",
            sval(row, "house_number"),
            sval(row, "house_street"),
            zip_code,
        )
        if not resolved:
            match_counts["complaints"]["unmatched"] += 1
            continue
        bin_, method = resolved
        if number:
            seen_complaints.add(number)
        status = sval(row, "status").upper() or "UNSPECIFIED"
        closed = status.startswith("CLOSE")
        complaints_by_bin[bin_].append(
            {
                "number": number,
                "status": status,
                "entered": entered,
                "category": sval(row, "complaint_category").upper(),
                "disposition": parse_date(sval(row, "disposition_date")),
                "dispositionCode": sval(row, "disposition_code").upper(),
                "inspected": parse_date(sval(row, "inspection_date")),
                "open": not closed,
                "match": method,
            }
        )
        match_counts["complaints"][method] += 1

    def max_date(values: list[date | None]) -> date | None:
        present = [value for value in values if value is not None]
        return max(present) if present else None

    permit_as_of = max_date([item["issued"] for rows in permits_by_bin.values() for item in rows])
    complaint_as_of = max_date(
        [item["entered"] for rows in complaints_by_bin.values() for item in rows]
    )
    violation_as_of = max_date(
        [item["issued"] for rows in violations_by_bin.values() for item in rows]
    )
    ecb_as_of = max_date([item["issued"] for rows in ecb_by_bin.values() for item in rows])

    # Nearby permits: other buildings' issuances in the past 12 months, within 200m.
    cell = 0.004
    grid: dict[tuple[int, int], list[str]] = defaultdict(list)
    recent_counts: dict[str, int] = {}
    for bin_, building in buildings.items():
        recent_counts[bin_] = sum(
            1
            for item in building["permits"]
            if in_window(item["issued"], permit_as_of, 12)
        )
        if building["lat"] is not None and building["lng"] is not None:
            grid[(int(building["lat"] / cell), int(building["lng"] / cell))].append(bin_)

    for bin_, building in buildings.items():
        if building["lat"] is None or building["lng"] is None:
            building["nearby"] = None
            continue
        cx, cy = int(building["lat"] / cell), int(building["lng"] / cell)
        total = 0
        for dx in range(-2, 3):
            for dy in range(-2, 3):
                for other in grid.get((cx + dx, cy + dy), []):
                    if other == bin_:
                        continue
                    neighbor = buildings[other]
                    distance = haversine(
                        building["lat"], building["lng"], neighbor["lat"], neighbor["lng"]
                    )
                    if distance <= 200:
                        total += recent_counts[other]
        building["nearby"] = total

    dated_by_nta: dict[str, list[int]] = defaultdict(list)
    dated_by_boro: dict[str, list[int]] = defaultdict(list)
    all_dated: list[int] = []
    for building in buildings.values():
        for item in building["permits"]:
            if item["days"] is None:
                continue
            all_dated.append(item["days"])
            dated_by_nta[building["nta"]].append(item["days"])
            dated_by_boro[building["borough"]].append(item["days"])
    study_median_days = median(all_dated)
    nta_median_days = {
        key: median(values) for key, values in dated_by_nta.items() if len(values) >= 20
    }
    boro_median_days = {
        key: median(values) for key, values in dated_by_boro.items() if len(values) >= 20
    }

    def area_median(building: dict) -> float | None:
        return (
            nta_median_days.get(building["nta"])
            or boro_median_days.get(building["borough"])
            or study_median_days
        )

    for building in buildings.values():
        dated = [item["days"] for item in building["permits"] if item["days"] is not None]
        building_median = median(dated) if len(dated) >= 2 else None
        complaints = complaints_by_bin.get(building["bin"], [])
        open_violations = [
            item for item in violations_by_bin.get(building["bin"], []) if item["open"]
        ]
        inputs = {
            "openHigh": sum(1 for item in open_violations if item["severity"] == "high"),
            "openModerate": sum(1 for item in open_violations if item["severity"] == "moderate"),
            "openStandard": sum(1 for item in open_violations if item["severity"] == "standard"),
            "complaints24m": sum(
                1 for item in complaints if in_window(item["entered"], complaint_as_of, 24)
            ),
            "complaintsOpen": sum(1 for item in complaints if item["open"]),
            "permits24m": sum(
                1
                for item in building["permits"]
                if in_window(item["issued"] or item["filed"], permit_as_of, 24)
            ),
            "nbOrDm24m": sum(
                1
                for item in building["permits"]
                if heavy_work(item)
                and in_window(item["issued"] or item["filed"], permit_as_of, 24)
            ),
            "buildingMedianDays": building_median,
            "areaMedianDays": area_median(building),
            "nearbyPermits12m": building["nearby"],
        }
        building["riskInputs"] = inputs
        building["risk"] = delay_risk(inputs)
        building["label"] = 1 if open_violations else 0

    # Model features. Neighborhood rates used for the shipped scores exclude the building itself.
    nta_open: dict[str, int] = defaultdict(int)
    nta_n: dict[str, int] = defaultdict(int)
    boro_open: dict[str, int] = defaultdict(int)
    boro_n: dict[str, int] = defaultdict(int)
    for building in buildings.values():
        nta_n[building["nta"]] += 1
        boro_n[building["borough"]] += 1
        if building["label"]:
            nta_open[building["nta"]] += 1
            boro_open[building["borough"]] += 1

    def loo_rate(building: dict) -> float:
        if nta_n[building["nta"]] >= 9:
            denom = nta_n[building["nta"]] - 1
            numer = nta_open[building["nta"]] - building["label"]
            return numer / denom if denom else 0.0
        denom = boro_n[building["borough"]] - 1
        numer = boro_open[building["borough"]] - building["label"]
        return numer / denom if denom else 0.0

    observed_medians = [
        building["riskInputs"]["buildingMedianDays"]
        for building in buildings.values()
        if building["riskInputs"]["buildingMedianDays"] is not None
    ]
    global_median_days = median(observed_medians) or 0.0

    def feature_map(building: dict, nta_rate: float, imputed_median: float) -> dict[str, float]:
        permits = building["permits"]
        complaints = complaints_by_bin.get(building["bin"], [])
        jobs: dict[str, str] = {}
        for item in permits:
            jobs.setdefault(item["job"] or item["permitType"] + item["workType"], job_family(item))
        job_types = list(jobs.values()) or [""]
        n_jobs = len(job_types)
        recent_rows = sum(
            1 for item in permits if in_window(item["issued"], permit_as_of, 36)
        )
        recent_complaints = [
            item for item in complaints if in_window(item["entered"], complaint_as_of, 36)
        ]
        open_recent = sum(1 for item in recent_complaints if item["open"])
        contractors = {item["contractorKey"] for item in permits if item["contractorKey"]}
        own_median = building["riskInputs"]["buildingMedianDays"]
        borough = building["borough"]
        return {
            "log1p_permit_rows": math.log1p(len(permits)),
            "log1p_permit_rows_3y": math.log1p(recent_rows),
            "share_nb_jobs": sum(1 for kind in job_types if kind == "NB") / n_jobs,
            "share_a1_jobs": sum(1 for kind in job_types if kind == "A1") / n_jobs,
            "share_dm_jobs": sum(1 for kind in job_types if kind == "DM") / n_jobs,
            "log1p_contractors": math.log1p(len(contractors)),
            "median_days": own_median if own_median is not None else imputed_median,
            "median_days_missing": 1.0 if own_median is None else 0.0,
            "log1p_complaints_3y": math.log1p(len(recent_complaints)),
            "share_complaints_open": (open_recent / len(recent_complaints)) if recent_complaints else 0.0,
            "log1p_nearby_12m": math.log1p(building["nearby"] or 0),
            "residential": 1.0 if building["residential"] is True else 0.0,
            "residential_unknown": 1.0 if building["residential"] is None else 0.0,
            "boro_bronx": 1.0 if borough == "Bronx" else 0.0,
            "boro_brooklyn": 1.0 if borough == "Brooklyn" else 0.0,
            "boro_queens": 1.0 if borough == "Queens" else 0.0,
            "boro_staten_island": 1.0 if borough == "Staten Island" else 0.0,
            "nta_open_rate": nta_rate,
        }

    ordered = list(buildings.values())
    labels = [building["label"] for building in ordered]
    rng = random.Random(7)
    positive = [i for i, label in enumerate(labels) if label == 1]
    negative = [i for i, label in enumerate(labels) if label == 0]
    rng.shuffle(positive)
    rng.shuffle(negative)

    def split(indexes: list[int]) -> tuple[list[int], list[int]]:
        if len(indexes) < 4:
            return [], indexes
        n_test = max(1, int(round(len(indexes) * 0.25)))
        return indexes[:n_test], indexes[n_test:]

    test_pos, train_pos = split(positive)
    test_neg, train_neg = split(negative)
    test_index = test_pos + test_neg
    train_index = train_pos + train_neg
    train_buildings = [ordered[i] for i in train_index]

    def train_rate(building: dict) -> float:
        same = [
            other
            for other in train_buildings
            if other["nta"] == building["nta"] and other["bin"] != building["bin"]
        ]
        pool = same if len(same) >= 8 else [
            other
            for other in train_buildings
            if other["borough"] == building["borough"] and other["bin"] != building["bin"]
        ]
        if not pool:
            pool = [other for other in train_buildings if other["bin"] != building["bin"]]
        if not pool:
            return 0.0
        return sum(other["label"] for other in pool) / len(pool)

    train_medians = [
        building["riskInputs"]["buildingMedianDays"]
        for building in train_buildings
        if building["riskInputs"]["buildingMedianDays"] is not None
    ]
    train_imputed = median(train_medians) or 0.0

    def matrix(indexes: list[int], rate_fn, imputed: float):
        raw_rows = []
        ys = []
        for index in indexes:
            building = ordered[index]
            raw_rows.append(feature_map(building, rate_fn(building), imputed))
            ys.append(building["label"])
        return raw_rows, ys

    def design(raw_rows: list[dict], means: list[float] | None, stds: list[float] | None):
        keys = [key for key, _label in FEATURE_SPEC]
        columns = [[row[key] for row in raw_rows] for key in keys]
        if means is None or stds is None:
            means = [sum(column) / len(column) for column in columns]
            stds = []
            for column, mean in zip(columns, means):
                variance = sum((value - mean) ** 2 for value in column) / len(column)
                stds.append(math.sqrt(variance) or 1.0)
        x_rows = []
        for row in raw_rows:
            scaled = [1.0]
            for key, mean, std in zip(keys, means, stds):
                scaled.append((row[key] - mean) / std)
            x_rows.append(scaled)
        return x_rows, means, stds

    holdout_metrics = None
    if len(train_index) >= 40 and len(test_index) >= 10 and len(set(labels)) == 2:
        train_raw, train_y = matrix(train_index, train_rate, train_imputed)
        test_raw, test_y = matrix(test_index, train_rate, train_imputed)
        train_x, means, stds = design(train_raw, None, None)
        test_x, _, _ = design(test_raw, means, stds)
        weights, nll, epochs = fit_logistic(train_x, train_y)
        train_p = [predict(weights, row) for row in train_x]
        test_p = [predict(weights, row) for row in test_x]
        base = sum(train_y) / len(train_y)
        base_p = [base] * len(test_y)
        nta_p = [row["nta_open_rate"] for row in test_raw]
        bins = []
        edges = [0, 0.2, 0.4, 0.6, 0.8, 1.01]
        for left, right in zip(edges, edges[1:]):
            chosen = [i for i, score in enumerate(test_p) if left <= score < right]
            if not chosen:
                continue
            bins.append(
                {
                    "from": left,
                    "to": min(right, 1),
                    "count": len(chosen),
                    "meanPredicted": round(sum(test_p[i] for i in chosen) / len(chosen), 3),
                    "observedRate": round(sum(test_y[i] for i in chosen) / len(chosen), 3),
                }
            )
        holdout_metrics = {
            "auc": None if roc_auc(test_y, test_p) is None else round(roc_auc(test_y, test_p), 3),
            "brier": round(brier(test_y, test_p), 3),
            "logLoss": round(log_loss(test_y, test_p), 3),
            "baselineBrier": round(brier(test_y, base_p), 3),
            "neighborhoodBaselineBrier": round(brier(test_y, nta_p), 3),
            "baseRate": round(base, 3),
            "trainSize": len(train_y),
            "testSize": len(test_y),
            "trainPositiveRate": round(sum(train_y) / len(train_y), 3),
            "testPositiveRate": round(sum(test_y) / len(test_y), 3),
            "epochs": epochs,
            "trainLogLoss": round(nll, 3),
            "calibration": bins,
        }
        print(
            f"holdout AUC {holdout_metrics['auc']} Brier {holdout_metrics['brier']} "
            f"vs base {holdout_metrics['baselineBrier']}",
            flush=True,
        )

    # Production model: all buildings, leave-one-out area rate, scaling fit on all rows.
    prod_raw = [
        feature_map(building, loo_rate(building), global_median_days) for building in ordered
    ]
    prod_y = [building["label"] for building in ordered]
    prod_x, means, stds = design(prod_raw, None, None)
    weights, nll, epochs = fit_logistic(prod_x, prod_y)
    keys = [key for key, _label in FEATURE_SPEC]
    for building, row in zip(ordered, prod_raw):
        scaled = [1.0] + [(row[key] - mean) / std for key, mean, std in zip(keys, means, stds)]
        score = predict(weights, scaled)
        contributions = []
        for index, (key, label) in enumerate(FEATURE_SPEC):
            contributions.append(
                {
                    "key": key,
                    "label": label,
                    "contribution": round(weights[index + 1] * scaled[index + 1], 4),
                }
            )
        contributions.sort(key=lambda item: abs(item["contribution"]), reverse=True)
        building["features"] = {key: round(row[key], 6) for key in keys}
        building["probability"] = round(score, 6)
        building["factors"] = contributions[:4]

    model = {
        "outcome": "Probability that the building has at least one unresolved DOB violation in this extract.",
        "outcomeDetail": "Open means a BIS category still marked active, or a safety violation whose status is Active or Open. Features do not include violation counts. A complaint is an input, not a finding that work was unsafe.",
        "intercept": weights[0],
        "features": [
            {
                "key": key,
                "label": label,
                "mean": means[index],
                "std": stds[index],
                "coefficient": weights[index + 1],
            }
            for index, (key, label) in enumerate(FEATURE_SPEC)
        ],
        "metrics": holdout_metrics,
        "productionEpochs": epochs,
        "productionLogLoss": round(nll, 3),
        "reading": "Coefficients are on standardized features from the full study set. Discrimination and calibration were measured on a 25% holdout. Neighborhood rates and the imputed timeline median for that test were fit on the training buildings only. A positive coefficient is a correlation, not a cause, and not evidence that a contractor or an owner did unsafe work.",
        "seed": 7,
        "holdoutFraction": 0.25,
    }

    # Comparisons after scores exist.
    by_nta: dict[str, list[dict]] = defaultdict(list)
    for building in ordered:
        by_nta[building["nta"]].append(building)

    def median_risk(group: list[dict]) -> float | None:
        return median([item["risk"]["total"] for item in group])

    for building in ordered:
        group = by_nta[building["nta"]]
        others = [item for item in group if item["bin"] != building["bin"]]
        if building["residential"] is not None:
            same_use = [item for item in others if item["residential"] == building["residential"]]
            if len(same_use) >= 3:
                others = same_use
        others.sort(key=lambda item: (abs(len(item["permits"]) - len(building["permits"])), item["address"]))
        building["comparison"] = {
            "areaName": building["nta"],
            "areaBuildings": len(group),
            "areaMedianRisk": None if median_risk(group) is None else round(median_risk(group), 1),
            "areaMedianDays": None
            if area_median(building) is None
            else round(area_median(building), 1),
            "areaOpenRate": round(
                sum(item["label"] for item in group) / len(group), 3
            )
            if group
            else None,
            "areaMedianComplaints": median(
                [len(complaints_by_bin.get(item["bin"], [])) for item in group]
            ),
            "similar": [
                {
                    "bin": item["bin"],
                    "address": item["address"],
                    "risk": item["risk"]["total"],
                    "permits": len(item["permits"]),
                }
                for item in others[:4]
            ],
        }

    def export_permit(item: dict) -> dict:
        return {
            "job": item["job"],
            "jobType": item["jobType"],
            "workType": item["workType"],
            "system": item.get("system") or "BIS",
            "summary": item.get("summary") or "",
            "status": item["status"],
            "filingStatus": item["filingStatus"],
            "permitType": item["permitType"],
            "filed": iso(item["filed"]),
            "issued": iso(item["issued"]),
            "expires": iso(item["expires"]),
            "contractor": item["contractor"],
            "days": item["days"],
        }

    def export_violation(item: dict) -> dict:
        return {
            "source": item["source"],
            "number": item["number"],
            "issued": iso(item["issued"]),
            "disposition": iso(item["disposition"]),
            "status": item["status"],
            "category": item["category"],
            "type": item["type"],
            "severity": item["severity"],
            "open": item["open"],
            "summary": item["summary"],
            "match": item["match"],
        }

    def export_ecb(item: dict) -> dict:
        return {
            **{key: value for key, value in item.items() if key not in ("issued", "hearing")},
            "issued": iso(item["issued"]),
            "hearing": iso(item["hearing"]),
        }

    def export_complaint(item: dict) -> dict:
        return {
            "number": item["number"],
            "status": item["status"],
            "entered": iso(item["entered"]),
            "category": item["category"],
            "disposition": iso(item["disposition"]),
            "dispositionCode": item["dispositionCode"],
            "inspected": iso(item["inspected"]),
            "open": item["open"],
            "match": item["match"],
        }

    summaries = []
    permit_out: dict[str, list] = {}
    violation_out: dict[str, list] = {}
    complaint_out: dict[str, list] = {}
    ecb_out: dict[str, list] = {}
    for building in ordered:
        violations = violations_by_bin.get(building["bin"], [])
        complaints = complaints_by_bin.get(building["bin"], [])
        match = {
            "violations": {"bin": 0, "bbl": 0, "address": 0},
            "complaints": {"bin": 0, "bbl": 0, "address": 0},
        }
        for item in violations:
            match["violations"][item["match"]] += 1
        for item in complaints:
            match["complaints"][item["match"]] += 1
        issued_dates = [item["issued"] for item in building["permits"] if item["issued"]]
        summaries.append(
            {
                "bin": building["bin"],
                "bbl": building["bbl"],
                "address": building["address"],
                "house": building["house"],
                "street": building["street"],
                "borough": building["borough"],
                "zip": building["zip"],
                "nta": building["nta"],
                "communityBoard": building["communityBoard"],
                "lat": building["lat"],
                "lng": building["lng"],
                "residential": building["residential"],
                "buildingType": building["buildingType"],
                "search": search_blob(
                    building["house"],
                    building["street"],
                    building["borough"],
                    building["zip"],
                    building["bin"],
                    building["bbl"],
                    building["nta"],
                ),
                "permitRows": len(building["permits"]),
                "jobs": len({item["job"] for item in building["permits"] if item["job"]}),
                "openViolations": sum(1 for item in violations if item["open"]),
                "complaints": len(complaints),
                "complaintsOpen": sum(1 for item in complaints if item["open"]),
                "ecbOpen": sum(1 for item in ecb_by_bin.get(building["bin"], []) if item["open"]),
                "ecbBalanceDue": round(
                    sum(
                        item["balanceDue"]
                        for item in ecb_by_bin.get(building["bin"], [])
                        if item["open"] and item["balanceDue"] and item["balanceDue"] > 0
                    ),
                    2,
                ),
                "lastIssued": iso(max(issued_dates) if issued_dates else None),
                "riskTotal": building["risk"]["total"],
                "riskBand": building["risk"]["band"],
                "riskParts": building["risk"]["parts"],
                "riskInputs": {
                    **building["riskInputs"],
                    "buildingMedianDays": building["riskInputs"]["buildingMedianDays"],
                    "areaMedianDays": building["riskInputs"]["areaMedianDays"],
                },
                "probability": building["probability"],
                "factors": building["factors"],
                "features": building["features"],
                "comparison": building["comparison"],
                "match": match,
            }
        )
        permit_out[building["bin"]] = [
            export_permit(item)
            for item in sorted(
                building["permits"],
                key=lambda item: item["issued"] or date.min,
                reverse=True,
            )
        ]
        violation_out[building["bin"]] = [
            export_violation(item)
            for item in sorted(
                violations, key=lambda item: item["issued"] or date.min, reverse=True
            )
        ]
        ecb_rows = ecb_by_bin.get(building["bin"], [])
        if ecb_rows:
            ecb_out[building["bin"]] = [
                export_ecb(item)
                for item in sorted(
                    ecb_rows,
                    key=lambda item: (item["open"], item["issued"] or date.min),
                    reverse=True,
                )
            ]
        complaint_out[building["bin"]] = [
            export_complaint(item)
            for item in sorted(
                complaints, key=lambda item: item["entered"] or date.min, reverse=True
            )
        ]

    analytics = build_analytics(
        ordered, permits_by_bin, violations_by_bin, complaints_by_bin, permit_as_of
    )
    examples = pick_examples(summaries, ordered)
    quality["unexpectedResidential"] = sorted(unexpected_residential)
    meta = {
        "generatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "windowStart": start.isoformat(),
        "windowEnd": "2026-12-31",
        "windowReason": window_reason,
        "zips": [{"zip": code, "label": label} for code, label in STUDY_ZIPS],
        "asOf": {
            "permits": iso(permit_as_of),
            "violations": iso(violation_as_of),
            "complaints": iso(complaint_as_of),
            "ecb": iso(ecb_as_of),
        },
        "counts": {
            "buildings": len(summaries),
            "permitRows": sum(len(rows) for rows in permit_out.values()),
            "violations": sum(len(rows) for rows in violation_out.values()),
            "complaints": sum(len(rows) for rows in complaint_out.values()),
            "openViolations": sum(item["openViolations"] for item in summaries),
            "ecb": sum(len(rows) for rows in ecb_out.values()),
            "ecbOpen": sum(item["ecbOpen"] for item in summaries),
        },
        "match": match_counts,
        "quality": quality,
        "examples": examples,
        "sources": SOURCES,
        "score": {
            "nearbyMeters": 200,
            "caps": {"violations": 34, "complaints": 18, "permits": 18, "drag": 15, "nearby": 15},
        },
        "omitted": "Permittee phone numbers and owner personal names from the permit file are not copied.",
    }
    write_json("buildings.json", summaries)
    write_json("permits.json", permit_out)
    write_json("violations.json", violation_out)
    write_json("complaints.json", complaint_out)
    write_json("ecb.json", ecb_out)
    write_json("analytics.json", analytics)
    write_json("model.json", model)
    write_json("meta.json", meta)
    print(json.dumps(meta["counts"], indent=2), flush=True)
    print("as of", meta["asOf"], flush=True)
    print("match", match_counts, flush=True)


def build_analytics(buildings, permits_by_bin, violations_by_bin, complaints_by_bin, permit_as_of):
    boroughs = ["Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"]
    month_boro: dict[tuple[str, str], int] = defaultdict(int)
    year_counts: dict[str, int] = defaultdict(int)
    season: dict[tuple[int, int], int] = defaultdict(int)
    job_counts: dict[str, int] = defaultdict(int)
    job_days: dict[str, list[int]] = defaultdict(list)
    nta_rows: dict[str, dict] = {}
    contractors: dict[str, dict] = {}
    violation_months: dict[str, int] = defaultdict(int)
    complaint_months: dict[str, int] = defaultdict(int)
    bis_types: dict[str, dict] = defaultdict(lambda: {"open": 0, "closed": 0})
    safety_types: dict[str, dict] = defaultdict(lambda: {"open": 0, "closed": 0})

    for building in buildings:
        nta = nta_rows.setdefault(
            building["nta"],
            {
                "nta": building["nta"],
                "borough": building["borough"],
                "buildings": 0,
                "permits": 0,
                "nb12": 0,
                "a112": 0,
                "openBuildings": 0,
                "days": [],
            },
        )
        nta["buildings"] += 1
        nta["openBuildings"] += building["label"]
        for item in building["permits"]:
            nta["permits"] += 1
            issued = item["issued"]
            if issued:
                month = issued.strftime("%Y-%m")
                month_boro[(month, building["borough"])] += 1
                year_counts[str(issued.year)] += 1
                season[(issued.year, issued.month)] += 1
            if item["days"] is not None:
                job_days[item["jobType"] or "UNLISTED"].append(item["days"])
                nta["days"].append(item["days"])
            job_counts[item["jobType"] or "UNLISTED"] += 1
            if in_window(issued, permit_as_of, 12) and heavy_work(item):
                nta["nb12"] += 1
            if in_window(issued, permit_as_of, 12) and item["jobType"] == "A1":
                nta["a112"] += 1
            key = item["contractorKey"]
            if key:
                bucket = contractors.setdefault(
                    key,
                    {
                        "name": item["contractor"],
                        "permits": 0,
                        "buildings": set(),
                        "openBuildings": set(),
                        "days": [],
                    },
                )
                if len(item["contractor"]) > len(bucket["name"]):
                    bucket["name"] = item["contractor"]
                bucket["permits"] += 1
                bucket["buildings"].add(building["bin"])
                if building["label"]:
                    bucket["openBuildings"].add(building["bin"])
                if item["days"] is not None:
                    bucket["days"].append(item["days"])
        for item in violations_by_bin.get(building["bin"], []):
            if item["issued"]:
                violation_months[item["issued"].strftime("%Y-%m")] += 1
            target = bis_types if item["source"] == "bis" else safety_types
            label = item["type"] or item["category"] or "Unspecified"
            target[label]["open" if item["open"] else "closed"] += 1
        for item in complaints_by_bin.get(building["bin"], []):
            if item["entered"]:
                complaint_months[item["entered"].strftime("%Y-%m")] += 1

    months = sorted({month for month, _boro in month_boro})
    permits_by_month = []
    for month in months:
        row = {"month": month}
        for borough in boroughs:
            row[borough] = month_boro[(month, borough)]
        permits_by_month.append(row)

    years_present = sorted({year for year, _month in season})
    seasonality = []
    for month in range(1, 13):
        values = [season[(year, month)] for year in years_present]
        seasonality.append(
            {
                "month": month,
                "average": round(sum(values) / len(values), 1) if values else 0,
            }
        )

    def top_types(buckets: dict, limit: int = 8):
        rows = [
            {"label": label, "open": counts["open"], "closed": counts["closed"]}
            for label, counts in buckets.items()
        ]
        rows.sort(key=lambda item: item["open"] + item["closed"], reverse=True)
        return rows[:limit]

    contractor_rows = []
    for bucket in contractors.values():
        if bucket["permits"] < 8:
            continue
        buildings_n = len(bucket["buildings"])
        contractor_rows.append(
            {
                "name": bucket["name"],
                "permits": bucket["permits"],
                "buildings": buildings_n,
                "buildingsWithOpenViolation": len(bucket["openBuildings"]),
                "medianDays": None if not bucket["days"] else round(median(bucket["days"]), 1),
            }
        )
    contractor_rows.sort(key=lambda item: item["permits"], reverse=True)

    nta_list = []
    for row in nta_rows.values():
        nta_list.append(
            {
                "nta": row["nta"],
                "borough": row["borough"],
                "buildings": row["buildings"],
                "permits": row["permits"],
                "nb12": row["nb12"],
                "a112": row["a112"],
                "openRate": round(row["openBuildings"] / row["buildings"], 3) if row["buildings"] else 0,
                "medianDays": None if len(row["days"]) < 5 else round(median(row["days"]), 1),
            }
        )
    nta_list.sort(key=lambda item: (item["nb12"], item["permits"]), reverse=True)

    borough_rows = []
    for borough in boroughs:
        group = [building for building in buildings if building["borough"] == borough]
        if not group:
            continue
        days = [
            item["days"]
            for building in group
            for item in building["permits"]
            if item["days"] is not None
        ]
        borough_rows.append(
            {
                "borough": borough,
                "buildings": len(group),
                "permits": sum(len(building["permits"]) for building in group),
                "openViolationRate": round(
                    sum(building["label"] for building in group) / len(group), 3
                ),
                "medianDays": None if not days else round(median(days), 1),
            }
        )

    job_rows = []
    for code, count in sorted(job_counts.items(), key=lambda item: item[1], reverse=True):
        days = job_days.get(code, [])
        job_rows.append(
            {
                "code": code,
                "count": count,
                "medianDays": None if len(days) < 5 else round(median(days), 1),
                "withDates": len(days),
            }
        )

    return {
        "permitsByMonth": permits_by_month,
        "years": [{"year": year, "count": year_counts[year]} for year in sorted(year_counts)],
        "seasonality": seasonality,
        "jobTypes": job_rows,
        "boroughs": borough_rows,
        "ntas": nta_list,
        "contractors": contractor_rows[:12],
        "violationMonths": [
            {"month": month, "count": violation_months[month]} for month in sorted(violation_months)
        ],
        "complaintMonths": [
            {"month": month, "count": complaint_months[month]} for month in sorted(complaint_months)
        ],
        "bisTypes": top_types(bis_types),
        "safetyTypes": top_types(safety_types),
    }


def pick_examples(summaries: list[dict], buildings: list[dict]) -> list[dict]:
    located = [item for item in summaries if item["lat"] is not None and item["permitRows"] >= 1]
    if not located:
        return []
    busiest = max(located, key=lambda item: (item["riskTotal"], item["openViolations"]))
    quiet_pool = [item for item in located if item["permitRows"] >= 4 and item["openViolations"] == 0]
    quiet = min(quiet_pool or located, key=lambda item: (item["riskTotal"], -item["permitRows"]))
    nta_nb: dict[str, int] = defaultdict(int)
    for building in buildings:
        for item in building["permits"]:
            if heavy_work(item) and item["issued"] and item["issued"].year >= 2023:
                nta_nb[building["nta"]] += 1
    if nta_nb:
        nb_nta = max(nta_nb, key=nta_nb.get)
        hotspot_pool = [item for item in located if item["nta"] == nb_nta] or located
    else:
        hotspot_pool = located
    hotspot = max(hotspot_pool, key=lambda item: item["permitRows"])
    examples = [
        {"bin": busiest["bin"], "label": "Highest delay signal", "address": busiest["address"]},
        {"bin": quiet["bin"], "label": "Quiet record with several permits", "address": quiet["address"]},
        {"bin": hotspot["bin"], "label": "Busy file in the new-building cluster", "address": hotspot["address"]},
    ]
    unique = []
    seen = set()
    for example in examples:
        if example["bin"] in seen:
            continue
        seen.add(example["bin"])
        unique.append(example)
    return unique


def write_json(name: str, payload) -> None:
    path = DATA / name
    path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False))
    print(f"wrote {path.name} ({path.stat().st_size / 1_000_000:.1f} MB)", flush=True)


def job_family(item: dict) -> str:
    """BIS codes stay as codes. DOB NOW new-building and demolition text maps onto NB and DM."""
    job = str(item.get("jobType") or "").strip()
    work = str(item.get("workType") or "").strip()
    upper_job = job.upper()
    if upper_job in {"NB", "A1", "A2", "A3", "DM", "SG"}:
        return upper_job
    blob = f"{job} {work}".upper()
    if "DEMOLITION" in blob:
        return "DM"
    if "NEW BUILDING" in blob:
        return "NB"
    return upper_job


def heavy_work(item: dict) -> bool:
    if job_family(item) in {"NB", "DM"}:
        return True
    return str(item.get("workType") or "") in {
        "Foundation",
        "Earth Work",
        "Support of Excavation",
    }


def main() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    DATA.mkdir(parents=True, exist_ok=True)
    print(WINDOW_REASON, flush=True)
    raw = download()
    if len(raw["permits"]) < 200:
        raise SystemExit(f"only {len(raw['permits'])} permits downloaded; refusing to publish a thin extract")
    bis_rows = sum(1 for row in raw["permits"] if row.get("system") == "BIS")
    reason = WINDOW_REASON
    if bis_rows == 0:
        reason += (
            " This snapshot has no BIS issuance rows, because that request timed out. "
            "There is no filing-to-issuance clock in the scores."
        )
    if raw.get("notes"):
        print("download notes:", "; ".join(raw["notes"]), flush=True)
    print(f"BIS permit rows: {bis_rows}", flush=True)
    transform(raw, date(2019, 1, 1), reason)


if __name__ == "__main__":
    main()
