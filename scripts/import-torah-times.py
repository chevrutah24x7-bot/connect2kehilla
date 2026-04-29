#!/usr/bin/env python3
"""
Import weekly specials from a Torah Times Weekly Supermarket Specials Guide.

Torah Times publishes a multi-page PDF flipbook each week aggregating
specials from ~7 kosher grocery stores in NY (Boro Park, Flatbush, Crown
Heights). The URL format is:

  https://issues.torahtimes.net/grocery/<WEEK-CODE>/

Each issue's WEEK-CODE changes (e.g., "84-29-26"). Pass it as the only
positional argument to this script.

Pipeline:
  1. Read totalPageCount from <issue>/javascript/config.js
  2. For each page, download <issue>/files/mobile/<n>.jpg (~200KB JPEG)
  3. Send each image to Claude Vision (claude-sonnet-4-5)
     → returns { storeName, specials: [{name, price, oldPrice, category}] }
  4. Fuzzy-match storeName → storeId from STORE_MAP below
  5. Group specials by storeId, POST each group to /api/admin/upsert-specials

Cost: ~$0.55/run (21 pages × ~$0.025 Sonnet vision call). Run once weekly
when the user shares the new URL.

Usage:
  python3 scripts/import-torah-times.py 84-29-26
  python3 scripts/import-torah-times.py 84-29-26 --dry-run

Env vars (required):
  ANTHROPIC_API_KEY  — Claude API key
  SCRAPER_SECRET     — Bearer token for /api/admin/upsert-specials
  APP_URL            — base URL of deployed app (default: connect2kehilla.com)
"""
import argparse
import base64
import json
import os
import re
import sys
import urllib.request
import urllib.error
from typing import List, Dict, Optional

ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "").strip()
SCRAPER_SECRET = (os.environ.get("SCRAPER_SECRET") or
                  os.environ.get("CRON_SECRET") or "").strip()
APP_URL = (os.environ.get("APP_URL") or
           "https://www.connect2kehilla.com").rstrip("/")
ANTHROPIC_MODEL = os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-4-5")
USER_AGENT = "Connect2Kehilla-TorahTimes-Importer/1.0"

# ============================================
# Store-name → storeId mapping (fuzzy substring match, lowercase)
# Add new entries here when Torah Times features a new store.
# ============================================
STORE_MAP: List[tuple] = [
    # (regex, storeId, storeName, area)
    (re.compile(r"krm|kollel super", re.I),         "krm", "KRM Kollel Supermarket", "Borough Park"),
    (re.compile(r"moisha", re.I),                    "moishas", "Moisha's Discount Supermarket", "Flatbush"),
    (re.compile(r"glatt mart", re.I),                "glattmart", "Glatt Mart", "Flatbush"),
    (re.compile(r"goldberg", re.I),                  "goldbergs", "Goldberg's Freshmarket", "Borough Park"),
    (re.compile(r"landau", re.I),                    "landaus", "Landau's Supermarket", "Borough Park"),
    (re.compile(r"mountain fruit|shopmountainfruit", re.I), "mountainfruit", "Mountain Fruit", "Flatbush"),
    (re.compile(r"circus fruit", re.I),              "circus_fruits", "Circus Fruits", "Borough Park"),
    (re.compile(r"appetizing plus", re.I),           "appetizing_plus", "Appetizing Plus", "Borough Park"),
    # Paperific has 2 locations — Torah Times typically dedicates separate
    # pages to each (BP page 6, Coney Island Ave page 7). The OCR will
    # sometimes return just "Paperific" — we route that to the BP location
    # by default, but if "Coney Island" or "CIA" appears in storeName we
    # route to the Flatbush location instead.
    (re.compile(r"paperific.*coney|paperific.*cia|coney.*paperific", re.I),
                                                     "paperific_cia", "Paperific Supermarket (Coney Island Ave)", "Flatbush"),
    (re.compile(r"paperific", re.I),                 "paperific_bp", "Paperific Supermarket (Boro Park)", "Borough Park"),
    # Skipped: "The Cut Above" — operates inside Moisha's (315 Ave M) and
    # at 1333 39th St BP. Specials overlap with Moisha's meat dept on
    # page 8. Keeping unmapped to avoid duplicate entries.
    (re.compile(r"the cut above", re.I),             None, "The Cut Above", "Borough Park"),
]


# ============================================
# OCR prompt for Claude Vision
# ============================================
OCR_PROMPT = """You are extracting weekly specials from a kosher grocery store flyer page.

Return ONLY a single JSON object. No prose. Schema:
{
  "storeName": string | null,
  "specials": [
    { "name": string, "price": string, "oldPrice": string | null, "category": string | null }
  ]
}

Rules:
- storeName: the store this page belongs to (e.g. "Moisha's Supermarket",
  "Goldberg's Freshmarket", "KRM Kollel Supermarket", "Glatt Mart",
  "Mountain Fruit", "Circus Fruits", "Landau's Market", "Paperific",
  "Appetizing Plus", "The Cut Above"). If the page is a cover, sponsor
  ad, or directory page, return storeName: null and specials: [].
- specials[].name: full product name as printed (preserve brand, size).
- specials[].price: sale/featured price WITH "$" sign and unit if shown
  ("$3.99", "$2.49/lb", "2/$5", "$13.99 ea").
- specials[].oldPrice: regular/strikethrough price WITH "$" sign, OR null
  if no original price is shown.
- specials[].category: section header from the page if visible
  ("Grocery", "Meat", "Produce", "Bakery", "Dairy", "Frozen", "Deli",
  "Sushi", "Fish", "Takeout", "Appetizing", "Beverage", "Household",
  "Candy", "Snacks"). null if no clear section.
- Skip ads, contact-info banners, store-hours blocks, decorative text.
- For multi-line product names, join with a single space.
- For "Buy 2 for $5" / "2/$5" deals: price="2/$5", oldPrice=null.
- Be thorough — extract every product visible.
- If you cannot read the page reliably, return {"storeName": null, "specials": []}.

Output exactly: a JSON object. Nothing else."""


# ============================================
# HTTP helpers
# ============================================
def http_get(url: str, timeout: int = 30) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def detect_image_media_type(data: bytes) -> str:
    if data.startswith(b"\xff\xd8\xff"):       return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):  return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP": return "image/webp"
    return "image/jpeg"


# ============================================
# Discover total page count by probing.
#
# We tried reading totalPageCount from config.js, but:
#   - mobile/javascript/config.js — the value is templated; the real number
#     is injected at runtime by JS, never in the static file.
#   - javascript/config.js (desktop) — gets removed on the CDN within hours
#     of issue publication, so it 404s for any non-current week.
#
# Reliable approach: probe /files/mobile/<n>.jpg sequentially. Real pages
# return image/jpeg with size > 10 KB. Past the last page, the URL
# returns HTML (~987 bytes) or a non-image cached blob from a different
# issue's URL slot. Stop at the first non-image response.
# ============================================
PAGE_PROBE_LIMIT = 60        # safety cap — no real issue exceeds this
MIN_REAL_PAGE_BYTES = 5000   # placeholder HTML pages are <1KB


def looks_like_jpeg(data: bytes) -> bool:
    return len(data) >= 4 and data[:3] == b"\xff\xd8\xff"


def get_total_pages(week_code: str) -> int:
    """Probe pages sequentially. Stop at first non-image."""
    base = f"https://issues.torahtimes.net/grocery/{week_code}/files/mobile"
    print(f"Probing pages at {base}/N.jpg ...", file=sys.stderr)
    last_real = 0
    for n in range(1, PAGE_PROBE_LIMIT + 1):
        try:
            data = http_get(f"{base}/{n}.jpg", timeout=15)
        except Exception as e:
            print(f"  page {n}: error ({e}) — stopping", file=sys.stderr)
            break
        if not looks_like_jpeg(data) or len(data) < MIN_REAL_PAGE_BYTES:
            print(f"  page {n}: non-image ({len(data)}b) — boundary detected",
                  file=sys.stderr)
            break
        last_real = n
    if last_real == 0:
        raise RuntimeError(
            f"No real pages found at {base}/N.jpg — issue {week_code} "
            f"may not exist or URL format has changed"
        )
    print(f"  -> {last_real} pages", file=sys.stderr)
    return last_real


# ============================================
# OCR via Claude Vision
# ============================================
def ocr_page(image_data: bytes, page_num: int) -> Optional[dict]:
    if not ANTHROPIC_API_KEY:
        raise RuntimeError("ANTHROPIC_API_KEY not set")

    image_b64 = base64.standard_b64encode(image_data).decode("ascii")
    media_type = detect_image_media_type(image_data)

    payload = {
        "model": ANTHROPIC_MODEL,
        "max_tokens": 8192,
        "messages": [{
            "role": "user",
            "content": [
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": media_type,
                        "data": image_b64,
                    },
                },
                {"type": "text", "text": OCR_PROMPT},
            ],
        }],
    }

    req = urllib.request.Request(
        "https://api.anthropic.com/v1/messages",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-api-key": ANTHROPIC_API_KEY,
            "anthropic-version": "2023-06-01",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8")[:300]
        print(f"  ! Claude API HTTP {e.code}: {body}", file=sys.stderr)
        return None
    except Exception as e:
        print(f"  ! Claude API call failed: {e}", file=sys.stderr)
        return None

    text = data.get("content", [{}])[0].get("text", "").strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```\s*$", "", text)
    try:
        return json.loads(text)
    except Exception as e:
        print(f"  ! Claude returned non-JSON (page {page_num}): {e}", file=sys.stderr)
        print(f"    First 200: {text[:200]}", file=sys.stderr)
        return None


# ============================================
# Fuzzy store-name → storeId
# ============================================
def map_store(store_name: Optional[str]) -> Optional[tuple]:
    if not store_name:
        return None
    for re_pat, store_id, canonical, area in STORE_MAP:
        if re_pat.search(store_name):
            return (store_id, canonical, area)
    return None


# ============================================
# Upsert one store's specials
# ============================================
def upsert_store(store_id: str, store_name: str, area: str,
                 specials: List[dict]) -> Optional[dict]:
    if not SCRAPER_SECRET:
        raise RuntimeError("SCRAPER_SECRET not set")

    payload = json.dumps({
        "storeId": store_id,
        "storeName": store_name,
        "area": area,
        "specials": specials,
        "preserveOnEmpty": True,
    }).encode("utf-8")

    req = urllib.request.Request(
        f"{APP_URL}/api/admin/upsert-specials",
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {SCRAPER_SECRET}",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8")[:300]
        print(f"  ! POST failed for {store_id}: HTTP {e.code} — {body}",
              file=sys.stderr)
        return None
    except Exception as e:
        print(f"  ! POST failed for {store_id}: {e}", file=sys.stderr)
        return None


# ============================================
# Main
# ============================================
def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("week_code",
                    help='Issue code, e.g. "84-29-26"')
    ap.add_argument("--dry-run", action="store_true",
                    help="Skip the final upsert step; print what would be sent")
    ap.add_argument("--pages", type=str, default=None,
                    help="Comma-separated page numbers to process (default: all)")
    args = ap.parse_args()

    if not ANTHROPIC_API_KEY:
        print("ERROR: ANTHROPIC_API_KEY not set", file=sys.stderr)
        return 1
    if not args.dry_run and not SCRAPER_SECRET:
        print("ERROR: SCRAPER_SECRET not set (use --dry-run to preview)",
              file=sys.stderr)
        return 1

    # Discover page count
    try:
        total = get_total_pages(args.week_code)
    except Exception as e:
        print(f"ERROR resolving total pages: {e}", file=sys.stderr)
        return 1
    print(f"Issue {args.week_code}: {total} pages", file=sys.stderr)

    # Filter pages
    if args.pages:
        targets = [int(x) for x in args.pages.split(",") if x.strip()]
    else:
        targets = list(range(1, total + 1))

    # Process each page → group by storeId
    by_store: Dict[str, dict] = {}
    skipped_store_names = []
    skipped_pages = []

    for n in targets:
        url = f"https://issues.torahtimes.net/grocery/{args.week_code}/files/mobile/{n}.jpg"
        print(f"\n[page {n}/{total}] {url}", file=sys.stderr)
        try:
            img = http_get(url)
        except Exception as e:
            print(f"  ! download failed: {e}", file=sys.stderr)
            skipped_pages.append((n, "download-failed"))
            continue
        print(f"  -> image: {len(img):,} bytes", file=sys.stderr)

        result = ocr_page(img, n)
        if result is None:
            skipped_pages.append((n, "ocr-failed"))
            continue

        store_name = result.get("storeName")
        specials = result.get("specials") or []

        if not store_name or not specials:
            print(f"  -> no store / no specials (cover or ad page)", file=sys.stderr)
            skipped_pages.append((n, "empty"))
            continue

        mapped = map_store(store_name)
        if mapped is None or mapped[0] is None:
            print(f"  ! unmapped store: \"{store_name}\" "
                  f"({len(specials)} specials skipped)", file=sys.stderr)
            skipped_store_names.append((n, store_name, len(specials)))
            continue

        store_id, canonical_name, area = mapped
        print(f"  -> {canonical_name} ({store_id}): {len(specials)} specials",
              file=sys.stderr)

        if store_id not in by_store:
            by_store[store_id] = {
                "storeName": canonical_name,
                "area": area,
                "specials": [],
            }
        by_store[store_id]["specials"].extend(specials)

    # Dedupe specials per store by (name, price)
    for sid, info in by_store.items():
        seen = set()
        deduped = []
        for s in info["specials"]:
            key = (s.get("name", "").strip(), s.get("price", "").strip())
            if key in seen or not key[0]:
                continue
            seen.add(key)
            deduped.append(s)
        info["specials"] = deduped

    # Print summary
    print("\n=== SUMMARY ===", file=sys.stderr)
    for sid, info in by_store.items():
        print(f"  {sid:<16} {len(info['specials']):>4} specials  ({info['storeName']})",
              file=sys.stderr)
    if skipped_store_names:
        print("\n  Unmapped stores (skipped — add to STORE_MAP if needed):",
              file=sys.stderr)
        for n, name, count in skipped_store_names:
            print(f"    page {n}: \"{name}\" ({count} specials)", file=sys.stderr)
    if skipped_pages:
        print("\n  Skipped pages: " +
              ", ".join(f"{n}({why})" for n, why in skipped_pages),
              file=sys.stderr)

    if args.dry_run:
        print("\nDRY RUN — would POST to upsert-specials:", file=sys.stderr)
        for sid, info in by_store.items():
            print(f"\n--- {sid} ---", file=sys.stderr)
            print(json.dumps({
                "storeId": sid,
                "storeName": info["storeName"],
                "area": info["area"],
                "specials": info["specials"][:5],  # preview only
                "_total_specials": len(info["specials"]),
            }, indent=2, ensure_ascii=False))
        return 0

    # Upsert each store
    print("\n=== UPSERTING ===", file=sys.stderr)
    for sid, info in by_store.items():
        result = upsert_store(sid, info["storeName"], info["area"],
                              info["specials"])
        if result:
            print(f"  {sid:<16} +{result.get('added',0):<3} "
                  f"~{result.get('updated',0):<3} "
                  f"={result.get('unchanged',0):<3} "
                  f"-{result.get('removed',0):<3}", file=sys.stderr)
        else:
            print(f"  {sid:<16} UPSERT_FAILED", file=sys.stderr)

    print("\nDone.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
