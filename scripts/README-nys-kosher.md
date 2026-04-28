# NYS Kosher Registry Scraper

Scrapes the **NYS Department of Agriculture & Markets** kosher establishment registry — the official, statutorily-public list of all kosher-certified establishments in New York State.

## What it pulls

- ~1,300 kosher establishments (restaurants, bakeries, butchers, caterers, retailers)
- Per-establishment data: name, address, phone, email
- Certifying authority: name, contact, website, affiliation/credentials
- Inspection frequency, meat handling, exclusivity, equipment separation policies

Source: https://apps.agriculture.ny.gov/FS/kosher-establishment-registrations.html

The agency updates the registry weekly.

## Legal basis

Verified 2026-04-22:

- `agriculture.ny.gov/robots.txt` explicitly allows `/FS/` and `/food-safety/` paths.
- `apps.agriculture.ny.gov/robots.txt` returns 404 (no crawler restrictions).
- No copyright, ToS, or "do not scrape" disclaimer on the registry page itself.
- Statutorily public under [NY Agriculture and Markets Law §201-a](https://www.nysenate.gov/legislation/laws/AGM/201-A) (Kosher Law Protection Act, 2004) — the registry is consumer-facing **by design**.
- Data also accessible via [NY Freedom of Information Law](https://www.dos.ny.gov/coog/foil2.html) (FOIL §87).
- Federal: *hiQ Labs v. LinkedIn*, 31 F.4th 1180 (9th Cir. 2022) — scraping public data is not a CFAA violation.

## Best practices observed

- Real `User-Agent` header identifies us with a contact email.
- Single GET to a static HTML page — no rate limiting needed.
- Re-runs at most weekly (matches agency update cadence).

## Usage

```bash
# Scrape and write JSON
python3 scripts/scrape-nys-kosher.py

# Custom output path
python3 scripts/scrape-nys-kosher.py --output /tmp/registry.json

# Print summary stats (top cities, states, certifying orgs)
python3 scripts/scrape-nys-kosher.py --print-stats

# Test parsing without writing
python3 scripts/scrape-nys-kosher.py --dry-run
```

Default output: `data/nys-kosher-registry.json`.

## Output format

```json
{
  "source": "https://apps.agriculture.ny.gov/FS/kosher-establishment-registrations.html",
  "scrapedAt": "2026-04-22T...",
  "count": 1303,
  "establishments": [
    {
      "name": "Rosemary Kosher",
      "address": "...",
      "city": "Brooklyn",
      "state": "New York",
      "zip": "11211",
      "phone": "+17185551234",
      "email": "info@example.com",
      "cert_name": "Central Rabbinical Congress",
      "cert_address": "...",
      "cert_phone": "+17185559876",
      "cert_website": "https://crcusa.org",
      "cert_affiliation": "...",
      "inspection_frequency": "1 time Daily",
      "meat_handling": "IS soaked and salted",
      "exclusive_kosher": "We DO exclusively sell or serve kosher food",
      ...
    }
  ]
}
```

## Top certifying agencies in the dataset

| Agency | Establishments |
|---|---:|
| Central Rabbinical Congress (CRC) | 110 |
| Vaad Harabanim of Queens | 108 |
| Orthodox Union (OU) | 57 |
| Vaad Hakashrus of the Five Towns | 56 |
| Kehilah Kashrus | 48 |
| OK Kosher Certification | 40 |
| Tartikov Beth Din | 33 |
| KOF-K Kosher Supervision | 29 |
| KJ Kosher / Vaad Hakashrus of Kiryas Joel | 29 |
| National Kosher Supervision | 29 |

## Top cities

| City | Count |
|---|---:|
| Brooklyn | 483 |
| New York (Manhattan) | 158 |
| Monsey | 62 |
| Flushing | 44 |
| Cedarhurst | 33 |
| Great Neck | 33 |
| Monroe | 29 |
| Lawrence | 25 |
| Monticello | 25 |
| Bronx | 23 |
| Spring Valley | 23 |
| Forest Hills | 21 |

## Next steps

1. **Sync to Business model** — match NYS records to our existing `Business` rows by phone (E.164) and address. Tag matched rows with:
   - `verified:NYS` — official registration on file with NY State
   - `cert:OU`, `cert:CRC`, `cert:Star-K`, etc. — certifying agency
2. **Cron job** — weekly re-scrape via Vercel Cron + sync.
3. **SMS UX** — show ✓ next to verified businesses in search results.
4. **Halal** — same agency publishes a halal registry at the same domain; pull it the same way.

## Related state registries (research)

| State | Registry | Status |
|---|---|---|
| NJ | `njconsumeraffairs.gov/Pages/Kosher.aspx` | Disclosure regime, scrapeable (TBD verify ToS) |
| MA | `mass.gov` | Limited; PDF-only |
| MD | Not online | FOIA request only |
| IL | Limited online list | Small dataset |
| MI | Limited online list | Small dataset |
| GA | Law struck down 2002 | Dead |
| Other 43 states | None | — |

NY is the gold standard. NJ second priority.
