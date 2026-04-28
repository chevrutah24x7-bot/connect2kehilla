#!/usr/bin/env python3
"""
Scrape weekly specials from kosher grocery store websites that don't expose
a public JSON API (Chestnut, Hatzlacha, Kahan's, Foodoo, Glatt Mart, Moisha's).

These sites are React-rendered, so we use headless Chrome (or Chromium in
GitHub Actions) to render the page first, then parse the resulting DOM.

Output: data/scraped-specials.json — merged with existing entries (stores
not scraped this run keep their previous data so a partial failure doesn't
wipe everything).

Usage:
  python3 scripts/scrape-store-specials.py                  # all stores
  python3 scripts/scrape-store-specials.py chestnut         # one store
  python3 scripts/scrape-store-specials.py --dry-run        # parse, don't write
  CHROME_BIN=/usr/bin/chromium python3 scripts/scrape-store-specials.py  # CI

Env vars:
  CHROME_BIN  — path to Chrome/Chromium binary (default: macOS Chrome)
"""
import argparse
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Dict, Optional

from bs4 import BeautifulSoup

CHROME = os.environ.get(
    "CHROME_BIN",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
)
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36"
)
RENDER_BUDGET_MS = 25000
OUTPUT = Path("data/scraped-specials.json")


# ============================================
# Per-store config: URL + DOM selectors.
# Most kosher sites we target run on localexpress.io React frontend, which
# uses styled-components. We match on the static class-name prefix.
# ============================================
STORES = {
    "chestnut": {
        "url": "https://chestnutsupermarket.com/sale",
        "card": "ProductCardWrapper-",
        "title": "ProductTitle-",
        "price": "ProductPrice-",
        "old_price": "PrevPrice-",
    },
    "hatzlacha": {
        "url": "https://www.hatzlachakosher.com/specials",
        "card": "ProductCardWrapper-",
        "title": "ProductTitle-",
        "price": "ProductPrice-",
        "old_price": "PrevPrice-",
    },
    "kahans": {
        "url": "https://www.kahanskosher.com/specials",
        "card": "ProductCardWrapper-",
        "title": "ProductTitle-",
        "price": "ProductPrice-",
        "old_price": "PrevPrice-",
    },
}


def render_page(url: str) -> str:
    """Use headless Chrome to render JS and dump DOM."""
    print(f"  Rendering {url} ...", file=sys.stderr)
    result = subprocess.run(
        [
            CHROME,
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",  # required in CI containers
            "--disable-dev-shm-usage",
            "--dump-dom",
            f"--virtual-time-budget={RENDER_BUDGET_MS}",
            f"--user-agent={USER_AGENT}",
            url,
        ],
        capture_output=True,
        timeout=60,
    )
    html = result.stdout.decode("utf-8", errors="replace")
    print(f"  -> {len(html):,} bytes", file=sys.stderr)
    return html


def class_starts_with(prefix: str):
    pat = re.compile(r"(^|\s)" + re.escape(prefix))
    return lambda v: bool(v and pat.search(v))


def parse_specials(html: str, cfg: dict) -> List[dict]:
    soup = BeautifulSoup(html, "html.parser")
    cards = soup.find_all(class_=class_starts_with(cfg["card"]))
    specials = []
    seen = set()
    for card in cards:
        title_el = card.find(class_=class_starts_with(cfg["title"]))
        price_el = card.find(class_=class_starts_with(cfg["price"]))
        old_price_el = card.find(class_=class_starts_with(cfg["old_price"]))

        if not title_el or not price_el or not old_price_el:
            continue  # only keep items that are actually on sale

        name = re.sub(r"\s+", " ", title_el.get_text(separator=" ", strip=True))
        price = price_el.get_text(strip=True)
        old_price = old_price_el.get_text(strip=True)

        key = f"{name}|{price}"
        if key in seen:
            continue
        seen.add(key)

        specials.append({
            "name": name,
            "price": price,
            "oldPrice": old_price,
            "category": "Sale",
        })

    return specials


def scrape_store(store_id: str, cfg: dict) -> Optional[dict]:
    print(f"\n[{store_id}]", file=sys.stderr)
    try:
        html = render_page(cfg["url"])
    except Exception as e:
        print(f"  ! render failed: {e}", file=sys.stderr)
        return None

    if "403 Forbidden" in html[:500] or "<title>403" in html[:500]:
        print("  ! 403 Forbidden — site blocked Chrome", file=sys.stderr)
        return None

    specials = parse_specials(html, cfg)
    print(f"  -> parsed {len(specials)} specials", file=sys.stderr)

    if not specials:
        print("  ! no specials parsed — skipping update for this store",
              file=sys.stderr)
        return None

    return {
        "specials": specials,
        "scrapedAt": datetime.now(timezone.utc).isoformat(),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("stores", nargs="*",
                    help=f"Store IDs to scrape (default: all). Available: {', '.join(STORES)}")
    ap.add_argument("--dry-run", action="store_true",
                    help="Parse but don't write output file")
    args = ap.parse_args()

    targets = args.stores or list(STORES.keys())
    unknown = [s for s in targets if s not in STORES]
    if unknown:
        print(f"Unknown store IDs: {unknown}. Available: {list(STORES)}",
              file=sys.stderr)
        return 1

    if OUTPUT.exists():
        existing = json.loads(OUTPUT.read_text(encoding="utf-8"))
    else:
        existing = {}

    updated = dict(existing)
    summary = []
    failures = 0

    for store_id in targets:
        result = scrape_store(store_id, STORES[store_id])
        if result is None:
            old_at = existing.get(store_id, {}).get("scrapedAt", "—")
            summary.append((store_id, "FAILED", 0, old_at))
            failures += 1
            continue
        updated[store_id] = result
        summary.append((store_id, "OK", len(result["specials"]),
                        result["scrapedAt"]))

    print("\n=== SUMMARY ===", file=sys.stderr)
    print(f"  {'store':<12} {'status':<8} {'count':>6}  scrapedAt",
          file=sys.stderr)
    for store_id, status, count, when in summary:
        print(f"  {store_id:<12} {status:<8} {count:>6}  {when}",
              file=sys.stderr)

    if args.dry_run:
        print("\nDRY RUN — not writing file", file=sys.stderr)
        return 0

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(updated, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    size_kb = OUTPUT.stat().st_size / 1024
    print(f"\nWrote {OUTPUT} ({size_kb:.1f} KB)", file=sys.stderr)

    # Exit non-zero if EVERY target failed (prevents pointless commit in CI)
    if failures == len(targets):
        print("ERROR: all stores failed — nothing updated", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
