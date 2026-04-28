#!/usr/bin/env python3
"""
Scrape the NYS Department of Agriculture & Markets kosher establishment registry.

Source:
  https://apps.agriculture.ny.gov/FS/kosher-establishment-registrations.html

Legal basis (verified 2026-04-22):
  - robots.txt at agriculture.ny.gov allows /FS/ and /food-safety/ paths.
  - apps.agriculture.ny.gov/robots.txt returns 404 (no restrictions).
  - No copyright, ToS, or "do not scrape" disclaimer on the registry page.
  - Data is statutorily public under NY Agriculture and Markets Law §201-a
    (Kosher Law Protection Act of 2004) — disclosure regime, registry is
    consumer-facing by design.
  - hiQ Labs v. LinkedIn (9th Cir. 2022) — scraping public data is not a
    CFAA violation in the US.

Best practices observed:
  - Identifies ourselves with a real User-Agent including contact info.
  - Single request to a static HTML page (no rate-limiting needed).
  - Re-runs at most weekly (registry updates weekly per agency).

Usage:
  python3 scripts/scrape-nys-kosher.py
  python3 scripts/scrape-nys-kosher.py --output data/nys-kosher-registry.json
  python3 scripts/scrape-nys-kosher.py --print-stats

Output: JSON file with one object per establishment.
"""
import argparse
import json
import re
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from bs4 import BeautifulSoup

REGISTRY_URL = "https://apps.agriculture.ny.gov/FS/kosher-establishment-registrations.html"
USER_AGENT = (
    "Connect2Kehilla-Bot/1.0 "
    "(+https://www.connect2kehilla.com; contact@connect2kehilla.com)"
)

# Map raw column header → snake_case key in output JSON.
# Headers verified against live page on 2026-04-22.
# (Page has 22 columns total; no "Category" column despite earlier docs.)
COLUMN_MAP = {
    "Name of Establishment": "name",
    "Street Address of Establishment": "address",
    "City of Establishment": "city",
    "State of Establishment": "state",
    "Zip Code of Establishment": "zip",
    "Phone Number of Establishment": "phone",
    "Email of Establishment": "email",
    "Name of Individual or Organization Certifying Food as Kosher": "cert_name",
    "Address of Individual or Organization Certifying Food as Kosher": "cert_address",
    "Phone Number of Certifying Individual or Organization": "cert_phone",
    "Email of Certifying Individual or Organization": "cert_email",
    "Website for this Certifying Organization": "cert_website",
    "Affiliation & Education of Certifying Individual or Organization": "cert_affiliation",
    "The number of times the certifying individual or organization visits the establishment": "inspection_frequency",
    "Is ALL meat sold or served by this establishment": "meat_handling",
    "Please describe the soaking and salting process": "soaking_salting",
    "Do you exclusively sell or serve Kosher food": "exclusive_kosher",
    "Do you use separate ovens and sinks for Kosher and Non-Kosher Foods": "separate_ovens_sinks",
    "Do you use separate utensils, refrigerators, freezers and storage areas": "separate_utensils",
    "Are all utensils and equipment clearly identified as Kosher and Non-Kosher": "equipment_identified",
    "Are Non-Kosher products mixed with Kosher products and then sold as Kosher": "mixing_disclosure",
    "I affirm that the information provided above is accurate": "affirmation",
}


def normalize_header(text: str) -> str:
    """Find the matching key for a verbose header. Tolerant to wording drift."""
    t = re.sub(r"\s+", " ", text.strip())
    for prefix, key in COLUMN_MAP.items():
        if t.startswith(prefix):
            return key
    return None


def normalize_phone(raw: str) -> str:
    """Extract digits, return as +1XXXXXXXXXX or original if not a US 10-digit phone."""
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 10:
        return "+1" + digits
    if len(digits) == 11 and digits.startswith("1"):
        return "+" + digits
    return raw.strip()


def normalize_zip(raw: str) -> str:
    """Pad 4-digit ZIPs with leading zero (NJ-area), keep 5-digit as-is."""
    if not raw:
        return raw
    s = raw.strip()
    digits = re.sub(r"\D", "", s)
    if len(digits) == 4:
        return "0" + digits
    if len(digits) == 5:
        return digits
    if len(digits) == 9:
        return digits[:5] + "-" + digits[5:]
    return s


def fetch_html() -> str:
    req = urllib.request.Request(REGISTRY_URL, headers={"User-Agent": USER_AGENT})
    print(f"GET {REGISTRY_URL}", file=sys.stderr)
    with urllib.request.urlopen(req, timeout=60) as resp:
        if resp.status != 200:
            raise RuntimeError(f"Unexpected HTTP {resp.status}")
        body = resp.read().decode("utf-8", errors="replace")
    print(f"  -> {len(body):,} bytes", file=sys.stderr)
    return body


def parse(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    table = soup.find("table")
    if table is None:
        raise RuntimeError("No <table> found on page — structure may have changed")

    headers_raw = [th.get_text(strip=True) for th in table.find_all("th")]
    keys: list[str | None] = [normalize_header(h) for h in headers_raw]
    unknown = [(i, h) for i, (h, k) in enumerate(zip(headers_raw, keys)) if k is None]
    if unknown:
        print(f"  ! {len(unknown)} unknown columns (ignored): "
              + ", ".join(h[:40] for _, h in unknown), file=sys.stderr)

    rows = []
    for tr in table.find_all("tr"):
        cells = tr.find_all("td")
        if not cells:
            continue  # header row
        if len(cells) != len(keys):
            # row has different cell count than header — log and skip
            print(f"  ! row has {len(cells)} cells, header has {len(keys)} — skipped",
                  file=sys.stderr)
            continue
        record: dict = {}
        for key, cell in zip(keys, cells):
            if key is None:
                continue
            text = cell.get_text(separator=" ", strip=True)
            text = re.sub(r"\s+", " ", text)
            # Normalize agency placeholder "Blank" / "N/A" → null
            if text.lower() in ("", "blank", "n/a", "none", "na", "-"):
                record[key] = None
            else:
                record[key] = text

        # Post-processing
        if record.get("phone"):
            record["phone"] = normalize_phone(record["phone"])
        if record.get("cert_phone"):
            record["cert_phone"] = normalize_phone(record["cert_phone"])
        if record.get("zip"):
            record["zip"] = normalize_zip(record["zip"])

        # Skip completely empty rows
        if any(v for v in record.values()):
            rows.append(record)

    return rows


def print_stats(rows: list[dict]) -> None:
    from collections import Counter
    print(f"\nTotal establishments: {len(rows):,}")

    states = Counter(r.get("state") or "(none)" for r in rows)
    print(f"\nStates:")
    for st, n in states.most_common():
        print(f"  {n:5d}  {st}")

    cities = Counter(r.get("city") or "(none)" for r in rows)
    print(f"\nTop cities:")
    for city, n in cities.most_common(15):
        print(f"  {n:5d}  {city}")

    certs = Counter(r.get("cert_name") or "(none)" for r in rows)
    print(f"\nTop certifying organizations:")
    for c, n in certs.most_common(15):
        print(f"  {n:5d}  {c[:60]}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--output", default="data/nys-kosher-registry.json",
                    help="Output JSON path (default: data/nys-kosher-registry.json)")
    ap.add_argument("--print-stats", action="store_true",
                    help="Print summary stats after scraping")
    ap.add_argument("--dry-run", action="store_true",
                    help="Parse but don't write output file")
    args = ap.parse_args()

    html = fetch_html()
    rows = parse(html)
    print(f"  -> parsed {len(rows):,} establishments", file=sys.stderr)

    if args.print_stats:
        print_stats(rows)

    if args.dry_run:
        print("DRY RUN — not writing file", file=sys.stderr)
        return 0

    output = {
        "source": REGISTRY_URL,
        "scrapedAt": datetime.now(timezone.utc).isoformat(),
        "count": len(rows),
        "establishments": rows,
    }
    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8")
    size_kb = out_path.stat().st_size / 1024
    print(f"Wrote {out_path} ({size_kb:,.1f} KB, {len(rows)} records)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
