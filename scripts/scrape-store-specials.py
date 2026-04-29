#!/usr/bin/env python3
"""
Scrape weekly specials from kosher grocery store websites.

Covers stores on the localexpress.io platform — they all share the same
React frontend with styled-components class prefixes:
  ProductCardWrapper- / ProductTitle- / ProductPrice- / PrevPrice-

Currently covered (6 stores):
  Williamsburg:   chestnut, hatzlacha, foodoo
  Crown Heights:  kahans
  Flatbush:       glattmart
  Lakewood:       foodex

NOT yet covered (different platforms — TODO):
  watsonsale.com:        moishas, goldbergs, krm, circus_fruits
  satmarmeatsbp.com:     satmar_bp           (Shopify)
  bingowholesale.com:    bingo_bp/lw/msy/inwood (single URL, complex layout)

After scraping each store, the script POSTs the result to the admin
endpoint /api/admin/upsert-specials, which does a minimal-diff sync against
the StoreSpecial DB table — only changes price/oldPrice/category fields
that actually differ, and removes items no longer on sale. Items that
haven't changed get their TTL refreshed but keep their original scrapedAt.

Usage:
  python3 scripts/scrape-store-specials.py
  python3 scripts/scrape-store-specials.py chestnut hatzlacha
  python3 scripts/scrape-store-specials.py --dry-run
  CHROME_BIN=/usr/bin/chromium \\
    SITE_URL=https://www.connect2kehilla.com \\
    CRON_SECRET=xxx \\
    python3 scripts/scrape-store-specials.py     # CI mode

Env vars:
  CHROME_BIN     — path to Chrome/Chromium (default: macOS Chrome.app)
  SITE_URL       — base URL of the deployed app (default: https://www.connect2kehilla.com)
  CRON_SECRET    — Bearer token for the admin endpoint
  SCRAPE_DRY_RUN — if "1", parse only, don't POST
"""
import argparse
import json
import os
import re
import subprocess
import sys
import urllib.request
import urllib.error
from datetime import datetime, timezone
from typing import List, Dict, Optional

from bs4 import BeautifulSoup

CHROME = os.environ.get(
    "CHROME_BIN",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
)
SITE_URL = os.environ.get("SITE_URL", "https://www.connect2kehilla.com").rstrip("/")
CRON_SECRET = os.environ.get("CRON_SECRET", "")
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36"
)
RENDER_BUDGET_MS = 25000

# ============================================
# Per-store config.
# Each entry has: url, storeName, area, platform.
# Platform → which parser to use (localexpress vs shopify).
#
# NOT covered (image-based flyers — would need OCR):
#   watsonsale.com   — moishas, goldbergs, krm, circus_fruits
#   bingowholesale   — bingo_bp/lw/msy/inwood
# ============================================
STORES: Dict[str, dict] = {
    # ─── localexpress.io platform (6 stores) ──────────────────────────
    "chestnut": {
        "url": "https://chestnutsupermarket.com/sale",
        "storeName": "Chestnut Supermarket",
        "area": "Williamsburg",
        "platform": "localexpress",
    },
    "hatzlacha": {
        "url": "https://www.hatzlachakosher.com/specials",
        "storeName": "Hatzlacha Kosher",
        "area": "Williamsburg",
        "platform": "localexpress",
    },
    "foodoo": {
        "url": "https://www.foodookosher.com/specials",
        "storeName": "Foodoo Kosher",
        "area": "Williamsburg",
        "platform": "localexpress",
    },
    "kahans": {
        "url": "https://www.kahanskosher.com/specials",
        "storeName": "Kahan's Superette",
        "area": "Crown Heights",
        "platform": "localexpress",
    },
    "glattmart": {
        "url": "https://www.glattmart.com/specials",
        "storeName": "Glatt Mart",
        "area": "Flatbush",
        "platform": "localexpress",
    },
    "foodex": {
        "url": "https://www.foodexsupermarket.com/specials",
        "storeName": "Foodex Kosher Supermarket",
        "area": "Lakewood",
        "platform": "localexpress",
    },
    # ─── Shopify platform (1 store) ───────────────────────────────────
    "satmar_bp": {
        "url": "https://satmarmeatsbp.com/collections/specials",
        "storeName": "Satmar Meats (Boro Park)",
        "area": "Borough Park",
        "platform": "shopify",
    },
}

# localexpress.io selectors (styled-components prefixes)
LE_CARD = "ProductCardWrapper-"
LE_TITLE = "ProductTitle-"
LE_PRICE = "ProductPrice-"
LE_OLD_PRICE = "PrevPrice-"

# Shopify selectors (Dawn/standard themes)
SHOPIFY_CARD = "card-wrapper.product-card-wrapper"
SHOPIFY_TITLE = ".card__heading"
SHOPIFY_SALE_PRICE = ".price-item--sale"
SHOPIFY_REGULAR_PRICE = ".price-item--regular"


def render_page(url: str) -> str:
    print(f"  Rendering {url} ...", file=sys.stderr)
    result = subprocess.run(
        [
            CHROME,
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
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


def parse_localexpress(html: str) -> List[dict]:
    """localexpress.io React frontend with styled-components classes."""
    soup = BeautifulSoup(html, "html.parser")
    cards = soup.find_all(class_=class_starts_with(LE_CARD))
    specials = []
    seen = set()
    for card in cards:
        title_el = card.find(class_=class_starts_with(LE_TITLE))
        price_el = card.find(class_=class_starts_with(LE_PRICE))
        old_price_el = card.find(class_=class_starts_with(LE_OLD_PRICE))

        if not title_el or not price_el or not old_price_el:
            continue  # only keep items actually on sale (have a strikethrough price)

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


def _clean_price(s: str) -> str:
    """Shopify often prefixes 'Price ' on prices — strip it."""
    return re.sub(r"^\s*price\s+", "", s, flags=re.IGNORECASE).strip()


def parse_shopify(html: str) -> List[dict]:
    """Shopify standard theme (Dawn etc.) — works for satmarmeatsbp.com."""
    soup = BeautifulSoup(html, "html.parser")
    cards = soup.select("div." + SHOPIFY_CARD.replace(".", " ").replace(" ", "."))
    # The above produces ambiguous selector; do it directly:
    cards = soup.select("div.card-wrapper.product-card-wrapper")
    specials = []
    seen = set()
    for card in cards:
        title_el = card.select_one(SHOPIFY_TITLE)
        sale_el = card.select_one(SHOPIFY_SALE_PRICE)
        reg_el = card.select_one(SHOPIFY_REGULAR_PRICE)
        if not title_el or not sale_el:
            continue

        name = re.sub(r"\s+", " ", title_el.get_text(separator=" ", strip=True))
        price = _clean_price(sale_el.get_text(separator=" ", strip=True))
        old_price = _clean_price(reg_el.get_text(separator=" ", strip=True)) if reg_el else None

        # Only set oldPrice if it's actually a discount (different from sale)
        if old_price == price:
            old_price = None

        key = f"{name}|{price}"
        if key in seen:
            continue
        seen.add(key)
        specials.append({
            "name": name,
            "price": price,
            "oldPrice": old_price,
            "category": "Featured" if old_price is None else "Sale",
        })
    return specials


PARSERS = {
    "localexpress": parse_localexpress,
    "shopify": parse_shopify,
}


def scrape_store(store_id: str, cfg: dict) -> Optional[List[dict]]:
    print(f"\n[{store_id}] {cfg['storeName']}", file=sys.stderr)
    try:
        html = render_page(cfg["url"])
    except Exception as e:
        print(f"  ! render failed: {e}", file=sys.stderr)
        return None

    if "403 Forbidden" in html[:500] or "<title>403" in html[:500]:
        print("  ! 403 Forbidden — site blocked Chrome", file=sys.stderr)
        return None

    parser = PARSERS.get(cfg.get("platform", "localexpress"))
    if parser is None:
        print(f"  ! unknown platform: {cfg.get('platform')}", file=sys.stderr)
        return None
    specials = parser(html)
    print(f"  -> parsed {len(specials)} specials", file=sys.stderr)
    return specials


def post_upsert(store_id: str, cfg: dict, specials: List[dict]) -> Optional[dict]:
    if not CRON_SECRET:
        print("  ! CRON_SECRET not set — cannot POST upsert", file=sys.stderr)
        return None

    url = f"{SITE_URL}/api/admin/upsert-specials"
    body = json.dumps({
        "storeId": store_id,
        "storeName": cfg["storeName"],
        "area": cfg["area"],
        "specials": specials,
        "preserveOnEmpty": True,
    }).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {CRON_SECRET}",
            "User-Agent": "connect2kehilla-scraper/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        print(f"  ! POST failed: HTTP {e.code} — {e.read().decode('utf-8')[:200]}",
              file=sys.stderr)
        return None
    except Exception as e:
        print(f"  ! POST failed: {e}", file=sys.stderr)
        return None


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("stores", nargs="*",
                    help=f"Store IDs to scrape (default: all). Available: {', '.join(STORES)}")
    ap.add_argument("--dry-run", action="store_true",
                    default=os.environ.get("SCRAPE_DRY_RUN") == "1",
                    help="Scrape but don't POST to upsert endpoint")
    args = ap.parse_args()

    targets = args.stores or list(STORES.keys())
    unknown = [s for s in targets if s not in STORES]
    if unknown:
        print(f"Unknown store IDs: {unknown}. Available: {list(STORES)}",
              file=sys.stderr)
        return 1

    summary = []
    failures = 0

    for store_id in targets:
        cfg = STORES[store_id]
        specials = scrape_store(store_id, cfg)
        if specials is None:
            summary.append((store_id, "SCRAPE_FAILED", 0, "—"))
            failures += 1
            continue
        if not specials:
            summary.append((store_id, "EMPTY", 0, "preserved (preserveOnEmpty=true)"))
            continue

        if args.dry_run:
            summary.append((store_id, "DRY_RUN", len(specials), "—"))
            continue

        result = post_upsert(store_id, cfg, specials)
        if result is None:
            summary.append((store_id, "UPSERT_FAILED", len(specials), "—"))
            failures += 1
            continue

        outcome = (
            f"+{result.get('added',0)} ~{result.get('updated',0)} "
            f"={result.get('unchanged',0)} -{result.get('removed',0)}"
        )
        summary.append((store_id, "OK", len(specials), outcome))

    print("\n=== SUMMARY ===", file=sys.stderr)
    print(f"  {'store':<12} {'status':<14} {'count':>6}  diff", file=sys.stderr)
    for store_id, status, count, outcome in summary:
        print(f"  {store_id:<12} {status:<14} {count:>6}  {outcome}",
              file=sys.stderr)

    # Exit non-zero only if EVERY store failed
    if failures == len(targets):
        print("\nERROR: all stores failed", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
