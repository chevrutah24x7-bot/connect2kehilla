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
import base64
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
# APP_URL is the GH Actions secret name; SITE_URL kept for backwards compat.
SITE_URL = (os.environ.get("APP_URL") or os.environ.get("SITE_URL") or
            "https://www.connect2kehilla.com").rstrip("/")
# SCRAPER_SECRET is the GH Actions secret name; CRON_SECRET kept for back compat.
# .strip() guards against trailing newline/whitespace in the GH secret value
# (otherwise urllib rejects the Authorization header as "Invalid header value").
SCRAPER_SECRET = (os.environ.get("SCRAPER_SECRET") or
                  os.environ.get("CRON_SECRET") or "").strip()
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "").strip()
ANTHROPIC_MODEL = os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-4-5")
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36"
)
RENDER_BUDGET_MS = int(os.environ.get("SCRAPE_RENDER_BUDGET_MS", "25000"))
RENDER_TIMEOUT_SECONDS = int(os.environ.get("SCRAPE_RENDER_TIMEOUT_SECONDS", "120"))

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
        "platform": "kahans",  # Custom Angular site — own selectors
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

    # ─── Watson Sale image-flyers (4 stores) ─────────────────────────
    # Each store on watsonsale.com shows its weekly flyer as a single image
    # (special-banner-wrap > img). When the store is between flyers, the page
    # shows a placeholder "no-specials-image.webp" — we detect that and skip.
    "moishas": {
        "url": "https://watsonsale.com/flatbush/moishas-discount-supermarket/",
        "storeName": "Moisha's Discount Supermarket",
        "area": "Flatbush",
        "platform": "image-ocr",
        "image_selector": "figure.special-banner-wrap img",
    },
    "goldbergs": {
        "url": "https://watsonsale.com/supermarkets/goldbergs-supermarket/",
        "storeName": "Goldberg's Freshmarket",
        "area": "Borough Park",
        "platform": "image-ocr",
        "image_selector": "figure.special-banner-wrap img",
    },
    "krm": {
        "url": "https://watsonsale.com/supermarkets/krm-kollel-supermarket/",
        "storeName": "KRM Kollel Supermarket",
        "area": "Borough Park",
        "platform": "image-ocr",
        "image_selector": "figure.special-banner-wrap img",
    },
    "circus_fruits": {
        "url": "https://watsonsale.com/supermarkets/circus-fruits/",
        "storeName": "Circus Fruits",
        "area": "Borough Park",
        "platform": "image-ocr",
        "image_selector": "figure.special-banner-wrap img",
    },

    # ─── Bingo Wholesale (4 locations, one URL) ──────────────────────
    # Bingo's weekly-specials page hosts the same flyer for all 4 locations.
    # We OCR it once but report under all 4 store IDs so each location's
    # SMS reply shows the same items.
    "bingo_bp": {
        "url": "https://www.bingowholesale.com/weekly-specials",
        "storeName": "Bingo Wholesale (Boro Park)",
        "area": "Borough Park",
        "platform": "image-ocr",
        "image_selector": "img[src*='wixstatic']",  # find largest Wix image
    },
    "bingo_lw": {
        "url": "https://www.bingowholesale.com/weekly-specials",
        "storeName": "Bingo Wholesale (Lakewood)",
        "area": "Lakewood",
        "platform": "image-ocr",
        "image_selector": "img[src*='wixstatic']",
    },
    "bingo_msy": {
        "url": "https://www.bingowholesale.com/weekly-specials",
        "storeName": "Bingo Wholesale (Monsey)",
        "area": "Monsey",
        "platform": "image-ocr",
        "image_selector": "img[src*='wixstatic']",
    },
    "bingo_inwood": {
        "url": "https://www.bingowholesale.com/weekly-specials",
        "storeName": "Bingo Wholesale (Inwood)",
        "area": "Inwood",
        "platform": "image-ocr",
        "image_selector": "img[src*='wixstatic']",
    },
}

# How many Bingo OCR calls per run? They share one URL and one flyer.
# We avoid hitting Claude 4× for the same image by caching per-run.
_OCR_CACHE: Dict[str, List[dict]] = {}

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
    # Anti-detection flags — without these, some sites (kahanskosher.com)
    # detect headless Chrome and serve a stripped-down 31KB shell instead
    # of the full 356KB SPA with products.
    #   --disable-blink-features=AutomationControlled  hides navigator.webdriver
    #   --window-size makes layout deterministic, helps responsive SPAs
    result = subprocess.run(
        [
            CHROME,
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--disable-blink-features=AutomationControlled",
            "--window-size=1366,768",
            "--dump-dom",
            f"--virtual-time-budget={RENDER_BUDGET_MS}",
            f"--user-agent={USER_AGENT}",
            url,
        ],
        capture_output=True,
        timeout=RENDER_TIMEOUT_SECONDS,
    )
    html = result.stdout.decode("utf-8", errors="replace")
    print(f"  -> {len(html):,} bytes", file=sys.stderr)
    return html


def class_starts_with(prefix: str):
    pat = re.compile(r"(^|\s)" + re.escape(prefix))
    return lambda v: bool(v and pat.search(v))


def _clean_localexpress_meta_special(meta_name: str) -> Optional[dict]:
    """Parse LocalExpress Angular meta names such as:
      - Buy Lowfat Milk for $3.19
      - Buy Organic Strawberry Water Pops 8 ct for $5.69 When you spend $10 ...
      - Klein's Raw Almonds - Only $5.49/Lb When you spend $10 ...
    """
    raw = re.sub(r"\s+", " ", meta_name or "").strip()
    if not raw:
        return None

    buy = re.match(r"^Buy (.+?) for (\$\d+(?:\.\d{1,2})?(?:/[A-Za-z]+)?)\b(?:\s+When\b.*)?$", raw, re.I)
    if buy:
        return {"name": buy.group(1).strip(), "price": buy.group(2).strip(), "oldPrice": None, "category": "Sale"}

    only = re.match(r"^(.+?)\s+-\s+Only\s+(\$\d+(?:\.\d{1,2})?(?:/[A-Za-z]+)?)(?:\s+When\b.*)?$", raw, re.I)
    if only:
        return {"name": only.group(1).strip(), "price": only.group(2).strip(), "oldPrice": None, "category": "Sale"}

    return None


def _price_text(el) -> Optional[str]:
    if not el:
        return None
    txt = re.sub(r"\s+", " ", el.get_text(separator=" ", strip=True))
    m = re.search(r"\$\d+(?:\.\d{1,2})?(?:/[A-Za-z]+)?", txt)
    return m.group(0) if m else None


def parse_localexpress(html: str, cfg: dict = None) -> List[dict]:
    """LocalExpress storefronts.

    Older builds used styled-components classes (ProductCardWrapper-/...).
    Current builds are Angular and render div.item.special-item cards. Support
    both so a CSS/frontend deploy does not silently wipe prices.
    """
    soup = BeautifulSoup(html, "html.parser")
    specials = []
    seen = set()

    # Legacy styled-components markup.
    cards = soup.find_all(class_=class_starts_with(LE_CARD))
    for card in cards:
        title_el = card.find(class_=class_starts_with(LE_TITLE))
        price_el = card.find(class_=class_starts_with(LE_PRICE))
        old_price_el = card.find(class_=class_starts_with(LE_OLD_PRICE))

        if not title_el or not price_el:
            continue

        name = re.sub(r"\s+", " ", title_el.get_text(separator=" ", strip=True))
        price = price_el.get_text(strip=True)
        old_price = old_price_el.get_text(strip=True) if old_price_el else None

        key = f"{name}|{price}"
        if key in seen:
            continue
        seen.add(key)
        specials.append({"name": name, "price": price, "oldPrice": old_price, "category": "Sale"})

    # Current Angular markup: div.item.special-item.
    for card in soup.select("div.item.special-item"):
        parsed = None

        # Foodoo-style cards expose explicit name/sale/regular price nodes.
        name_el = card.select_one(".data .name, .name")
        sale_el = card.select_one(".sale-price")
        regular_el = card.select_one(".regular-price")
        if name_el and sale_el:
            brand_el = card.select_one(".brand")
            weight_el = card.select_one(".weight")
            parts = []
            if brand_el:
                brand = re.sub(r"\s+", " ", brand_el.get_text(" ", strip=True)).strip()
                if brand:
                    parts.append(brand)
            name = re.sub(r"\s+", " ", name_el.get_text(" ", strip=True)).strip()
            if name and (not parts or name.lower() not in parts[0].lower()):
                parts.append(name)
            if weight_el:
                weight = re.sub(r"\s+", " ", weight_el.get_text(" ", strip=True)).strip()
                if weight:
                    parts.append(weight)
            price = _price_text(sale_el)
            old_price = _price_text(regular_el)
            if name and price:
                parsed = {"name": " ".join(parts) or name, "price": price, "oldPrice": old_price if old_price != price else None, "category": "Sale"}

        # Hatzlacha/GlattMart/Foodex-style cards often only expose a Schema.org
        # meta name like "Buy X for $Y" plus a promotion tag.
        if not parsed:
            meta = card.find("meta", attrs={"itemprop": "name"})
            parsed = _clean_localexpress_meta_special(meta.get("content", "") if meta else "")

        if not parsed or not parsed.get("name") or not parsed.get("price"):
            continue
        key = f"{parsed['name']}|{parsed['price']}"
        if key in seen:
            continue
        seen.add(key)
        specials.append(parsed)

    return specials


def _clean_price(s: str) -> str:
    """Shopify often prefixes 'Price ' on prices — strip it."""
    return re.sub(r"^\s*price\s+", "", s, flags=re.IGNORECASE).strip()


def parse_shopify(html: str, cfg: dict = None) -> List[dict]:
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


def parse_kahans(html: str, cfg: dict = None) -> List[dict]:
    """Kahan's Superette uses a custom Angular-based ecommerce frontend.
    Selectors verified 2026-04-29 against kahanskosher.com/specials.

    Per card structure:
      div.item.special-item
        .name                  → product name (e.g. "Shmurah Matzah Whole Wheat")
                                 (NOT .text — that matches the "Add" button)
        .sale-price            → "Sale price$15.99instead"
        .regular-price         → "Regular price$43.99"
    """
    soup = BeautifulSoup(html, "html.parser")
    cards = soup.select("div.item.special-item")
    specials: List[dict] = []
    seen = set()
    for card in cards:
        # Title — `.name` is the actual product name; `.text` is the button label.
        name_el = card.select_one(".name")
        if not name_el:
            continue
        name = re.sub(r"\s+", " ", name_el.get_text(separator=" ", strip=True))
        if not name or name.lower() in ("add", "item", ""):
            continue

        # Sale price — "Sale price$15.99instead" → "$15.99"
        sale_el = card.select_one(".sale-price")
        if not sale_el:
            continue
        sale_txt = sale_el.get_text(separator=" ", strip=True)
        m = re.search(r"\$[\d.,]+", sale_txt)
        if not m:
            continue
        price = m.group(0)

        # Regular price — "Regular price$43.99" → "$43.99" (or null)
        reg_el = card.select_one(".regular-price")
        old_price = None
        if reg_el:
            reg_txt = reg_el.get_text(separator=" ", strip=True)
            rm = re.search(r"\$[\d.,]+", reg_txt)
            if rm and rm.group(0) != price:
                old_price = rm.group(0)

        key = f"{name}|{price}"
        if key in seen:
            continue
        seen.add(key)

        specials.append({
            "name": name,
            "price": price,
            "oldPrice": old_price,
            "category": "Sale" if old_price else "Featured",
        })
    return specials


PARSERS = {
    "localexpress": parse_localexpress,
    "shopify": parse_shopify,
    "kahans": parse_kahans,
}


# ============================================
# Image-OCR via Claude Vision API
# ============================================
def find_flyer_image_url(html: str, selector: str) -> Optional[str]:
    """Extract the flyer image URL from rendered HTML.

    For Watson: figure.special-banner-wrap > img (one image)
    For Bingo: pick the highest-resolution Wix image (the flyer is typically
        the biggest one)
    """
    soup = BeautifulSoup(html, "html.parser")
    if "wixstatic" in selector:
        # Bingo case — find largest Wix image by w_NNN parameter, but exclude
        # known non-flyer images (instagram icons, social media badges, etc).
        BLOCKLIST = ['instagram', 'facebook', 'twitter', 'logo', 'icon',
                     'social', 'app_', 'media_popular', 'whatsapp']
        imgs = soup.find_all("img", src=re.compile(r"wixstatic"))
        best = None
        best_w = 0
        for img in imgs:
            src = img.get("src", "")
            lc = src.lower()
            if any(b in lc for b in BLOCKLIST):
                continue
            m = re.search(r"w_(\d+)", src)
            if m:
                w = int(m.group(1))
                # Real flyer images are at least 400px wide — filter out
                # thumbnails and icons.
                if w < 400:
                    continue
                if w > best_w:
                    best_w = w
                    best = src
        return best
    else:
        # Watson case — straight CSS selector
        el = soup.select_one(selector)
        return el.get("src") if el else None


def is_placeholder(image_url: str) -> bool:
    """Detect Watson/Bingo "no flyer this week" placeholder images."""
    if not image_url:
        return True
    lc = image_url.lower()
    return ("no-specials-image" in lc or
            "no-special" in lc or
            "coming-soon" in lc or
            "placeholder" in lc)


def download_image(url: str) -> Optional[bytes]:
    """Fetch an image with browser-like headers."""
    try:
        req = urllib.request.Request(url, headers={
            "User-Agent": USER_AGENT,
            "Accept": "image/webp,image/png,image/jpeg,*/*",
        })
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = resp.read()
        if len(data) < 1000:
            print(f"  ! image too small ({len(data)}b) — likely error",
                  file=sys.stderr)
            return None
        return data
    except Exception as e:
        print(f"  ! image download failed: {e}", file=sys.stderr)
        return None


def detect_image_media_type(data: bytes) -> str:
    """Sniff image format by magic bytes (Anthropic API requires media_type)."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"GIF8"):
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return "image/jpeg"  # safe fallback


OCR_PROMPT = """You are extracting product specials from a kosher grocery store flyer image.

Return ONLY a JSON array, no prose. Each element is an object with these keys:
  - name: full product name as shown on the flyer (string)
  - price: the sale/featured price including $ sign (string, e.g. "$3.99")
  - oldPrice: the regular/was/strikethrough price including $ sign, OR null if no original price is shown

Rules:
- Only include real products with a clearly visible price.
- Skip ads, store info, headers, decorative text, store hours, taglines.
- If multiple sizes/variants are listed, treat each as a separate item.
- Names should be exactly as printed (preserve spelling, brand, size, multilingual).
- If a "buy 2 for $5" / "2/$5" deal: price = "2/$5", oldPrice = null.
- If you cannot read prices reliably, return an empty array [].

Output exactly: a JSON array. Nothing else."""


def call_claude_vision(image_data: bytes, media_type: str) -> Optional[List[dict]]:
    """Send image to Claude Vision and parse out product list."""
    if not ANTHROPIC_API_KEY:
        print("  ! ANTHROPIC_API_KEY not set — cannot OCR", file=sys.stderr)
        return None

    image_b64 = base64.standard_b64encode(image_data).decode("ascii")

    payload = {
        "model": ANTHROPIC_MODEL,
        "max_tokens": 4096,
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
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8")[:500]
        print(f"  ! Claude API error {e.code}: {body}", file=sys.stderr)
        return None
    except Exception as e:
        print(f"  ! Claude API call failed: {e}", file=sys.stderr)
        return None

    text = data.get("content", [{}])[0].get("text", "").strip()
    # Trim possible markdown fences
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```\s*$", "", text)
    try:
        items = json.loads(text)
    except Exception as e:
        print(f"  ! Claude returned non-JSON: {e}", file=sys.stderr)
        print(f"    First 200 chars: {text[:200]}", file=sys.stderr)
        return None

    if not isinstance(items, list):
        return None

    # Clean & validate
    out = []
    for it in items:
        if not isinstance(it, dict):
            continue
        name = (it.get("name") or "").strip()
        price = (it.get("price") or "").strip()
        old_price = it.get("oldPrice")
        if isinstance(old_price, str):
            old_price = old_price.strip() or None
        if name and price:
            out.append({
                "name": name,
                "price": price,
                "oldPrice": old_price,
                "category": "Sale" if old_price else "Featured",
            })
    return out


def parse_image_ocr(html: str, cfg: dict) -> List[dict]:
    """Find flyer image, download it, send to Claude Vision."""
    image_url = find_flyer_image_url(html, cfg["image_selector"])
    if not image_url:
        print("  ! no flyer image found on page", file=sys.stderr)
        return []

    if is_placeholder(image_url):
        print(f"  ! placeholder image ({image_url[-50:]}) — store has no flyer this week",
              file=sys.stderr)
        return []

    # Per-run cache so Bingo's 4 locations only OCR the flyer once
    if image_url in _OCR_CACHE:
        print(f"  -> OCR cache hit for {image_url[-50:]}", file=sys.stderr)
        return _OCR_CACHE[image_url]

    print(f"  Downloading flyer: {image_url[:100]}...", file=sys.stderr)
    data = download_image(image_url)
    if data is None:
        return []

    media_type = detect_image_media_type(data)
    print(f"  -> image: {len(data):,} bytes, {media_type}", file=sys.stderr)

    items = call_claude_vision(data, media_type)
    if items is None:
        return []

    _OCR_CACHE[image_url] = items
    return items


PARSERS["image-ocr"] = parse_image_ocr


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
    specials = parser(html, cfg)
    print(f"  -> parsed {len(specials)} specials", file=sys.stderr)
    return specials


def post_upsert(store_id: str, cfg: dict, specials: List[dict]) -> Optional[dict]:
    if not SCRAPER_SECRET:
        print("  ! SCRAPER_SECRET not set — cannot POST upsert", file=sys.stderr)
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
            "Authorization": f"Bearer {SCRAPER_SECRET}",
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
