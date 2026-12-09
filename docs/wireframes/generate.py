"""Draw lo-fi wireframes of the BuildLens NYC pages as SVG.

Usage: python3 docs/wireframes/generate.py [output folder]
"""
from pathlib import Path
import sys

INK = "#2f2f2f"
MID = "#8a8a8a"
LIGHT = "#d9d9d9"
FILL = "#efefef"
PAPER = "#fbfbf8"
NOTE = "#2a6fdb"
FONT = "Helvetica, Arial, 'DejaVu Sans', sans-serif"
W = 1200


class Svg:
    def __init__(self, h, title):
        self.h = h
        self.parts = []
        self.title = title
        self.notes = 0

    def add(self, s):
        self.parts.append(s)

    def rect(self, x, y, w, h, fill="none", stroke=INK, sw=1.5, r=6, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')

    def text(self, x, y, s, size=16, weight="normal", color=INK, anchor="start", italic=False):
        s = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        st = ' font-style="italic"' if italic else ""
        self.add(f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" font-weight="{weight}" fill="{color}" text-anchor="{anchor}"{st}>{s}</text>')

    def line(self, x1, y1, x2, y2, color=INK, sw=1.5, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" stroke-width="{sw}" stroke-linecap="round"{d}/>')

    def bars(self, x, y, widths, gap=14, h=8):
        """Gray placeholder lines standing in for body text."""
        for i, w in enumerate(widths):
            self.rect(x, y + i * gap, w, h, fill=LIGHT, stroke="none", r=4)

    def xbox(self, x, y, w, h, label=None):
        """A crossed-out box: a placeholder for a map, chart, or image."""
        self.rect(x, y, w, h, fill=FILL, stroke=MID, sw=1.2, r=4)
        self.line(x, y, x + w, y + h, MID, 1)
        self.line(x + w, y, x, y + h, MID, 1)
        if label:
            tw = len(label) * 7.6 + 20
            self.rect(x + w / 2 - tw / 2, y + h / 2 - 15, tw, 30, fill=PAPER, stroke=MID, sw=1, r=4)
            self.text(x + w / 2, y + h / 2 + 5, label, 14, color="#555", anchor="middle")

    def button(self, x, y, w, label, primary=False, h=36):
        self.rect(x, y, w, h, fill=INK if primary else "white", r=6)
        self.text(x + w / 2, y + h / 2 + 5, label, 14, "bold" if primary else "normal",
                  "white" if primary else INK, "middle")

    def select(self, x, y, w, label, h=36):
        self.rect(x, y, w, h, fill="white", r=6)
        self.text(x + 12, y + h / 2 + 5, label, 14)
        self.add(f'<path d="M{x+w-22} {y+h/2-3} l6 6 l6 -6" fill="none" stroke="{INK}" stroke-width="1.5"/>')

    def badge(self, x, y, label, w=None, fill=FILL):
        w = w or len(label) * 8 + 22
        self.rect(x, y, w, 26, fill=fill, r=13)
        self.text(x + w / 2, y + 18, label, 13, "bold", anchor="middle")
        return w

    def card(self, x, y, w, h, title=None):
        self.rect(x, y, w, h, fill="white")
        if title:
            self.text(x + 18, y + 30, title, 17, "bold")

    def note(self, x, y, label):
        """A numbered blue callout explaining a region."""
        self.notes += 1
        self.add(f'<circle cx="{x}" cy="{y}" r="13" fill="{NOTE}"/>')
        self.text(x, y + 5, str(self.notes), 14, "bold", "white", "middle")
        self.legend.append(label)

    def chrome(self, path):
        """Browser frame, site header."""
        self.legend = []
        self.add(f'<rect width="{W}" height="{self.h}" fill="{PAPER}"/>')
        self.rect(20, 20, W - 40, self.h - 40, fill="white", sw=2, r=12)
        self.line(20, 62, W - 20, 62, INK, 2)
        for i, c in enumerate(["#e0e0e0"] * 3):
            self.add(f'<circle cx="{46 + i * 20}" cy="41" r="6" fill="{c}" stroke="{MID}"/>')
        self.rect(130, 30, 560, 22, fill=FILL, stroke=LIGHT, r=11)
        self.text(146, 46, f"buildlens.nyc{path}", 13, color="#666")
        # site header
        self.text(52, 104, "BuildLens", 22, "bold")
        self.text(160, 104, "NYC", 14, "bold", MID)
        for i, (lbl, on) in enumerate(self.navs):
            x = 880 + i * 105
            self.text(x, 103, lbl, 15, "bold" if on else "normal")
            if on:
                self.line(x, 112, x + len(lbl) * 8.5, 112, INK, 2.5)
        self.line(20, 128, W - 20, 128, LIGHT, 1.5)

    def footer(self, y):
        self.line(20, y, W - 20, y, LIGHT, 1.5)
        self.text(52, y + 30, "BuildLens NYC", 14, "bold")
        self.bars(52, y + 42, [420])
        self.text(W - 52, y + 30, "Snapshot <date> · permits through the extract", 13, color="#666", anchor="end")

    def legend_block(self, y):
        self.text(52, y, "Notes", 15, "bold", NOTE)
        for i, lbl in enumerate(self.legend):
            yy = y + 26 + i * 24
            self.add(f'<circle cx="62" cy="{yy - 5}" r="10" fill="{NOTE}"/>')
            self.text(62, yy, str(i + 1), 12, "bold", "white", "middle")
            self.text(82, yy, lbl, 14, color="#333")

    def render(self):
        body = "\n".join(self.parts)
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{self.h}" viewBox="0 0 {W} {self.h}" role="img">\n'
                f'<title>{self.title}</title>\n{body}\n</svg>\n')


def nav(active):
    return [(n, n == active) for n in ["Explore", "Analytics", "Method"]]


# ---------------------------------------------------------------- Explore
def explore():
    s = Svg(1240, "BuildLens NYC wireframe: Explore")
    s.navs = nav("Explore")
    s.chrome("/")
    s.text(52, 172, "DOB STUDY EXTRACT · THROUGH <NEWEST PERMIT DATE>", 13, "bold", MID)
    s.note(500, 167, "The date comes from data/meta.json and moves forward with each nightly refresh.")
    s.text(52, 214, "Filings, violations, and a delay signal you can open up.", 30, "bold")
    s.bars(52, 236, [640, 560])
    # example cards
    for i, (lbl, addr) in enumerate([("Highest delay signal", "210 Joralemon Street"),
                                     ("Quiet record with several permits", "16 Oxholm Avenue"),
                                     ("Busy file in the new-building cluster", "18 India Street")]):
        x = 52 + i * 372
        s.rect(x, 280, 352, 64, fill="white")
        s.text(x + 16, 305, lbl, 13, color="#666")
        s.text(x + 16, 330, addr, 16, "bold")
    s.note(1145, 312, "Three example buildings, picked by the pipeline.")
    # search
    s.text(52, 382, "Search", 13, "bold", MID)
    s.rect(52, 392, 1096, 46, fill="white", r=8)
    s.text(70, 421, "123 Main Street, BIN, or BBL", 16, color="#999")
    xs = 52
    for lbl, w in [("All boroughs", 170), ("Any signal", 160), ("Any job", 220), ("Sort: Delay signal", 210)]:
        s.select(xs, 452, w, lbl)
        xs += w + 12
    s.button(xs, 452, 110, "Search", primary=True)
    s.note(xs + 136, 470, "Filters run as a plain GET form, so every search is a shareable URL.")
    s.bars(52, 506, [520])
    # list
    s.card(52, 540, 470, 580)
    s.text(70, 572, "Buildings", 19, "bold")
    s.text(504, 572, "1,234 matches", 13, color="#666", anchor="end")
    for i in range(6):
        y = 596 + i * 76
        s.line(70, y, 504, y, LIGHT, 1)
        s.text(70, y + 30, f"{i+1}.", 15, "bold", MID)
        s.bars(96, y + 20, [210 - i * 12])
        s.bars(96, y + 42, [150])
        s.badge(450, y + 22, str(72 - i * 6), 48, fill=["#cfcfcf", "#dedede", "#ececec"][min(i // 2, 2)])
    s.note(420, 631, "Each row: address, borough and NTA, and the delay signal score.")
    s.button(70, 1066, 90, "< Prev")
    s.text(287, 1089, "Page 1 of 62", 14, color="#666", anchor="middle")
    s.button(414, 1066, 90, "Next >")
    # map
    s.xbox(546, 540, 602, 580, "Map: clustered dots, shaded by signal band")
    s.button(1096, 556, 36, "+", h=32)
    s.button(1096, 594, 36, "-", h=32)
    s.note(570, 1094, "Map draws up to 2,500 of the matches, clustered when zoomed out.")
    s.footer(1150)
    return s


# ---------------------------------------------------------------- Building
def building():
    s = Svg(1560, "BuildLens NYC wireframe: Building profile")
    s.navs = nav("Explore")
    s.chrome("/building/3002558")
    s.text(52, 184, "210 Joralemon Street", 32, "bold")
    s.badge(1010, 160, "High signal", 138, fill="#cfcfcf")
    for i, lbl in enumerate(["BIN", "BBL", "Use", "Building type"]):
        x = 52 + i * 200
        s.text(x, 222, lbl, 12, "bold", MID)
        s.bars(x, 232, [150])
    s.note(986, 173, "Signal band badge. The band, not the raw score, sets the shade.")
    # delay signal card
    s.card(52, 270, 540, 330, "Delay signal")
    s.text(70, 350, "72", 54, "bold")
    s.text(160, 345, "of 100 · High", 16, color="#666")
    for i, lbl in enumerate(["Open violations", "Complaints", "Permit load", "Issuance drag", "Nearby activity"]):
        y = 386 + i * 40
        s.text(70, y + 13, lbl, 14)
        s.rect(240, y, 320, 16, fill=FILL, stroke=LIGHT, r=8)
        s.rect(240, y, [220, 140, 180, 8, 110][i], 16, fill="#9a9a9a", stroke="none", r=8)
    s.note(575, 300, "Five capped parts that add up to the score. Caps are listed on Method.")
    # model card
    s.card(608, 270, 540, 330, "Unresolved-violation model")
    s.text(626, 350, "81%", 54, "bold")
    s.bars(740, 330, [300])
    s.text(626, 392, "Largest feature contributions", 14, "bold")
    for i, w in enumerate([200, 150, -110, 80, -60]):
        y = 410 + i * 34
        s.bars(626, y + 4, [150])
        cx = 960
        s.line(cx, y - 4, cx, y + 22, LIGHT, 1)
        x0 = cx if w > 0 else cx + w
        s.rect(x0, y, abs(w) * 0.8, 16, fill="#9a9a9a" if w > 0 else "#d0d0d0", stroke="none", r=3)
    s.note(1130, 300, "Probability of an open violation. Its features never include violation counts.")
    # comparison
    s.card(52, 620, 1096, 200, "Against <NTA name>")
    for i, lbl in enumerate(["Delay signal", "Median days, filing to issuance", "Complaints in the extract", "Share with an open violation"]):
        x = 70 + i * 268
        s.text(x, 690, lbl, 12, "bold", MID)
        s.text(x, 724, "00", 26, "bold")
        s.bars(x + 50, 712, [150])
    s.text(70, 768, "Similar files in the same NTA", 14, "bold")
    for i in range(4):
        s.rect(70 + i * 268, 780, 250, 28, fill=FILL, stroke=LIGHT, r=14)
    # timeline
    s.card(52, 840, 1096, 150, "Permit timeline")
    s.line(80, 920, 1110, 920, INK, 2)
    for i, x in enumerate([110, 190, 260, 420, 470, 610, 760, 820, 960, 1060]):
        s.add(f'<circle cx="{x}" cy="920" r="8" fill="{"white" if i % 3 else "#9a9a9a"}" stroke="{INK}" stroke-width="1.5"/>')
    s.text(80, 960, "2022", 12, color="#666")
    s.text(1110, 960, "2026", 12, color="#666", anchor="end")
    s.text(1130, 872, "Showing the 40 most recent", 12, color="#666", anchor="end")
    # violations + complaints
    s.card(52, 1010, 540, 250, "Violations")
    s.button(70, 1056, 110, "Open (n)", primary=True)
    s.button(190, 1056, 230, "Closed or unspecified (n)")
    for i in range(4):
        y = 1112 + i * 34
        s.line(70, y - 10, 574, y - 10, LIGHT, 1)
        s.bars(70, y, [90, ])
        s.bars(180, y, [300 - i * 30])
    s.card(608, 1010, 540, 250, "Complaints and inspections")
    for i, h in enumerate(["Entered", "Category", "Status", "Inspected", "Disposition"]):
        s.text(626 + i * 102, 1074, h, 12, "bold", MID)
    for i in range(5):
        y = 1096 + i * 30
        s.line(626, y - 8, 1130, y - 8, LIGHT, 1)
        for j in range(5):
            s.bars(626 + j * 102, y, [70])
    s.note(1130, 1040, "A complaint is an allegation, not a finding. The table shows disposition.")
    # nearby
    s.card(52, 1280, 1096, 180, "Nearby construction")
    for i, r in enumerate(["100 m", "200 m", "400 m", "800 m"]):
        s.button(820 + i * 80, 1290, 72, r, primary=(r == "200 m"), h=30)
    for i in range(3):
        x = 70 + i * 362
        s.rect(x, 1336, 344, 104, fill="white", stroke=LIGHT)
        s.bars(x + 16, 1356, [200, 300, 260, 140])
    s.note(800, 1305, "Radius links change only this list. The signal always uses 200 m.")
    s.footer(1480)
    return s


# ---------------------------------------------------------------- Analytics
def analytics():
    s = Svg(1600, "BuildLens NYC wireframe: Analytics")
    s.navs = nav("Analytics")
    s.chrome("/analytics")
    s.text(52, 172, "STUDY AREA", 13, "bold", MID)
    s.text(52, 214, "What the eight ZIP codes have been filing.", 30, "bold")
    s.bars(52, 236, [700, 520])
    for i, lbl in enumerate(["Buildings", "Permit rows", "Open violations", "Holdout AUC"]):
        x = 52 + i * 280
        s.card(x, 280, 260, 92)
        s.text(x + 18, 308, lbl, 13, "bold", MID)
        s.text(x + 18, 350, "0.00" if lbl == "Holdout AUC" else "0,000", 28, "bold")
    s.note(1126, 300, "Headline counts from data/meta.json and the model holdout.")
    # permits by month
    s.card(52, 392, 1096, 260, "Permits issued by month and borough")
    import math
    for i in range(48):
        x = 80 + i * 21.5
        total = 60 + 50 * math.sin(i / 5) + (i % 7) * 6
        y = 630
        for k, sh in enumerate(["#5a5a5a", "#8a8a8a", "#b4b4b4", "#d6d6d6"]):
            h = total * [0.35, 0.3, 0.2, 0.15][k]
            y -= h
            s.rect(x, y, 15, h, fill=sh, stroke="none", r=0)
    s.note(1130, 420, "Stacked bars, one shade per borough, from the start of the window to the newest permit.")
    # duration + season
    s.card(52, 672, 540, 240, "Median days from filing to issuance")
    for i, w in enumerate([380, 300, 260, 210, 150]):
        y = 722 + i * 34
        s.bars(70, y + 4, [110])
        s.rect(196, y, w, 18, fill="#9a9a9a", stroke="none", r=3)
    s.card(608, 672, 540, 240, "Season and year")
    for i, h in enumerate([60, 70, 95, 110, 120, 130, 125, 118, 100, 90, 75, 62]):
        s.rect(630 + i * 42, 890 - h, 30, h, fill="#b4b4b4", stroke="none", r=2)
    s.note(1130, 700, "Average permits for each calendar month across the years in the extract.")
    # neighborhoods table
    s.card(52, 932, 1096, 210, "Neighborhoods")
    s.text(1130, 962, "Scroll sideways for the rest", 12, color="#666", anchor="end")
    heads = ["NTA", "Borough", "Buildings", "Permits", "Heavy work, 12 mo", "A1, 12 mo", "Open rate", "Median days"]
    for i, h in enumerate(heads):
        s.text(70 + i * 134, 994, h, 12, "bold", MID)
    for r in range(4):
        y = 1014 + r * 30
        s.line(70, y - 8, 1130, y - 8, LIGHT, 1)
        for i in range(8):
            s.bars(70 + i * 134, y, [100 if i < 2 else 50])
    # violations / complaints
    for i, t in enumerate(["Violations issued", "Complaints entered"]):
        x = 52 + i * 556
        s.card(x, 1162, 540, 180, t)
        pts = " ".join(f"{x + 24 + k * 30},{1310 - 40 - 30 * math.sin(k / 2 + i) - k * 1.5:.0f}" for k in range(17))
        s.add(f'<polyline points="{pts}" fill="none" stroke="#7a7a7a" stroke-width="2.5" stroke-linejoin="round"/>')
    # contractors
    s.card(52, 1362, 1096, 130, "Contractors named on permits")
    for i, h in enumerate(["Business name on the permit", "Permits", "Buildings", "Buildings with an open violation", "Median days"]):
        s.text(70 + [0, 300, 420, 560, 860][i], 1420, h, 12, "bold", MID)
    for r in range(2):
        y = 1440 + r * 26
        s.line(70, y - 8, 1130, y - 8, LIGHT, 1)
        for i, w in enumerate([200, 50, 50, 50, 50]):
            s.bars(70 + [0, 300, 420, 560, 860][i], y, [w])
    s.note(1126, 1392, "Only names with 8+ permits. A named contractor is not treated as a cause.")
    s.footer(1512)
    return s


# ---------------------------------------------------------------- Method
def method():
    s = Svg(1120, "BuildLens NYC wireframe: Method")
    s.navs = nav("Method")
    s.chrome("/method")
    s.text(52, 172, "METHOD", 13, "bold", MID)
    s.text(52, 214, "How a record becomes a score.", 30, "bold")
    s.bars(52, 236, [700])
    y = 280
    sections = [
        ("Sources", [620, 580, 640], None),
        ("Joining records", [600, 540], None),
        ("Delay signal", [640, 500], None),
        ("The model", [580, 600], "table"),
        ("Complaint codes", [520], None),
        ("What this does not do", [600, 480, 560], None),
    ]
    for title, lines, extra in sections:
        s.text(52, y + 22, title, 20, "bold")
        s.bars(52, y + 40, lines)
        y += 40 + len(lines) * 14 + 16
        if extra:
            s.rect(52, y, 520, 110, fill="white")
            s.text(70, y + 24, "Feature", 12, "bold", MID)
            s.text(400, y + 24, "Coefficient", 12, "bold", MID)
            for r in range(3):
                yy = y + 46 + r * 22
                s.bars(70, yy, [200])
                s.bars(400, yy, [60])
            s.rect(596, y, 520, 110, fill="white")
            s.text(614, y + 24, "Holdout calibration", 12, "bold", MID)
            for r in range(3):
                s.bars(614, y + 46 + r * 22, [440])
            y += 130
        y += 18
    s.note(160, 296, "Long-form page. Each heading is a plain section, no tabs.")
    s.note(220, 616, "Coefficients and calibration tables come from data/model.json.")
    s.footer(1040)
    return s


out = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent)
out.mkdir(parents=True, exist_ok=True)
for name, fn in [("explore", explore), ("building", building), ("analytics", analytics), ("method", method)]:
    svg = fn()
    base = svg.h
    svg.h = base + 30 + len(svg.legend) * 24 + 20
    # rebuild page backdrop and frame at the final height
    svg.parts[0] = f'<rect width="{W}" height="{svg.h}" fill="{PAPER}"/>'
    svg.parts[1] = f'<rect x="20" y="20" width="{W-40}" height="{base-40}" rx="12" fill="white" stroke="{INK}" stroke-width="2"/>'
    svg.legend_block(base + 20)
    (out / f"{name}.svg").write_text(svg.render())
    print(name, svg.h)
