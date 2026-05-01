// Fuzzy matching: typo tolerance, synonyms, transliterations
// Supports English, Yiddish transliteration, Hebrew transliteration, Hebrew & Yiddish script

// Common category aliases & misspellings → normalized category
const CATEGORY_ALIASES: Record<string, string> = {
  // Typos & variations
  'plumer': 'plumber', 'plummer': 'plumber', 'plumbing': 'plumber',
  'electrition': 'electrician', 'electrcian': 'electrician', 'electric': 'electrician',
  'docter': 'doctor', 'dr': 'doctor', 'doc': 'doctor',
  'dentis': 'dentist', 'dental': 'dentist',
  'laywer': 'lawyer', 'lawer': 'lawyer', 'attorney': 'lawyer',
  'restarant': 'restaurant', 'restraunt': 'restaurant', 'resturant': 'restaurant',
  'locksmth': 'locksmith', 'locsmith': 'locksmith',
  'carservice': 'car_service', 'car servce': 'car_service', 'taxi': 'car_service', 'cab': 'car_service',
  'exterminator': 'exterminating', 'pest': 'exterminating', 'pest control': 'exterminating',
  'accountent': 'accountants', 'cpa': 'accountants', 'tax': 'accountants',
  'fotografer': 'photography', 'photographer': 'photography', 'photo': 'photography',
  'caterer': 'catering', 'catring': 'catering',
  'insurence': 'insurance', 'insurnce': 'insurance',
  'car rental': 'car_rentals', 'rental car': 'car_rentals', 'rent a car': 'car_rentals',
  'bus': 'buses', 'busses': 'buses', 'shuttle': 'buses',
  'pharmacy': 'pharmacies', 'drugstore': 'pharmacies',
  'grocer': 'grocery', 'supermarket': 'grocery', 'market': 'grocery',
  'wig': 'wigs', 'sheitel': 'wigs', 'shaitel': 'wigs',
  'shtreimel': 'shtreimlech', 'shtreimal': 'shtreimlech',
  'mover': 'movers', 'moving': 'movers',
  'painter': 'paint_stores', 'painting': 'paint_stores',
  'bank': 'banks', 'banking': 'banks',
  'shower door': 'glass_and_mirror', 'shower doors': 'glass_and_mirror', 'glass door': 'glass_and_mirror',
  'glass': 'glass_and_mirror', 'mirror': 'glass_and_mirror', 'glazer': 'glass_and_mirror', 'glazier': 'glass_and_mirror',
  'handiman': 'handyman', 'handy man': 'handyman',
  'tutoring': 'tutor', 'teacher': 'tutor',
  'cleaning': 'cleaning_service', 'cleaner': 'cleaning_service',
  'real estate': 'real_estate', 'realtor': 'real_estate', 'realty': 'real_estate',
  'apartment': 'real_estate', 'apt': 'real_estate', 'housing': 'real_estate',
  'jewlery': 'jewelry', 'jeweler': 'jewelry',
  'optician': 'optical', 'eye doctor': 'optical', 'glasses': 'optical',
  'glass shop': 'glass_and_mirror', 'glass store': 'glass_and_mirror',
  'travel agent': 'travel', 'flights': 'travel',
  'printing': 'printing', 'printer': 'printing', 'print shop': 'printing',

  // Organizations / Institutions
  'kollel': 'kollel', 'beis medrash': 'beis_medrash', 'beis midrash': 'beis_medrash',
  'bais medrash': 'beis_medrash', 'beit midrash': 'beis_medrash',

  // Beis Din / Rabbinical Court (all spelling variants → beis_din)
  'beis din': 'beis_din', 'bais din': 'beis_din', 'beth din': 'beis_din',
  'bet din': 'beis_din', 'beit din': 'beis_din', 'beys din': 'beis_din',
  'rabbinical court': 'beis_din', 'rabbinic court': 'beis_din',
  'jewish court': 'beis_din', 'בית דין': 'beis_din', 'בעצ דין': 'beis_din',

  // Torah class / Shiur — daily lessons by neighborhood
  'torah class': 'torah_class', 'torah classes': 'torah_class',
  'torah lesson': 'torah_class', 'torah lessons': 'torah_class',
  'shiur': 'torah_class', 'shiurim': 'torah_class', 'shiurei': 'torah_class',
  'shiyur': 'torah_class', 'shir': 'torah_class',
  'class': 'torah_class', 'classes': 'torah_class',
  'lesson': 'torah_class', 'lessons': 'torah_class',
  'urok': 'torah_class', 'урок': 'torah_class', 'уроки': 'torah_class',
  'класс торы': 'torah_class', 'урок торы': 'torah_class',
  'שיעור': 'torah_class', 'שיעורים': 'torah_class',
  'דף יומי': 'torah_class', 'daf yomi': 'torah_class',

  // Hashgacha / Kashrus certifications
  'ou': 'cert:OU', 'orthodox union': 'cert:OU',
  'ok': 'cert:OK', 'ok kosher': 'cert:OK',
  'star-k': 'cert:Star-K', 'star k': 'cert:Star-K', 'stark': 'cert:Star-K',
  'kof-k': 'cert:KOF-K', 'kof k': 'cert:KOF-K', 'kofk': 'cert:KOF-K',
  'chk': 'cert:CHK',
  'crc': 'cert:CRC',
  'vaad flatbush': 'cert:Vaad_Flatbush', 'vaad of flatbush': 'cert:Vaad_Flatbush',
  'vaad five towns': 'cert:Vaad_5T', 'vaad 5t': 'cert:Vaad_5T',
  'tartikov': 'cert:Tartikov',
  'bobov': 'cert:Bobov',
  'belz kashrus': 'cert:Belz', 'belz kosher': 'cert:Belz',
  'beit yosef': 'cert:Beit_Yosef', 'bet yosef': 'cert:Beit_Yosef',
  'badatz eida': 'cert:badatz_eida', 'eida hachareidis': 'cert:badatz_eida',
  'hashgacha': 'cert:badatz_eida', 'mehadrin': 'cert:badatz_eida',

  'headquarters': 'headquarters', 'hq': 'headquarters',
  'publishing': 'publishing', 'publisher': 'publishing',
  'media': 'media', 'fund': 'fund', 'campaign': 'campaign',
  'institute': 'institute', 'library': 'library',
  'development': 'development', 'nonprofit': 'nonprofit', 'non profit': 'nonprofit',

  // Yiddish transliterations (Latin script)
  'shlasser': 'locksmith', 'doktor': 'doctor', 'advokat': 'lawyer',
  'apteik': 'pharmacies', 'bakery': 'bakeries', 'bekery': 'bakeries',
  'fleisher': 'meat', 'fleish': 'meat', 'fish': 'fish', 'fisch': 'fish',
  'shuster': 'shoe_repair', 'shnyder': 'alterations', 'tailor': 'alterations',
  'maler': 'paint_stores', 'elektriker': 'electrician',
  'tischler': 'furniture', 'carpenter': 'furniture',
  'blumen': 'flowers', 'muzikant': 'orchestras_singers', 'musician': 'orchestras_singers',

  // Hebrew transliterations (Latin script)
  'shpahtler': 'plumber', 'rofe': 'doctor', 'orech din': 'lawyer', 'beit marpeh': 'doctor',

  // ── Hebrew (עברית) ──
  'רופא': 'doctor', 'דוקטור': 'doctor', 'רופא שיניים': 'dentist',
  'שיניים': 'dentist', 'עורך דין': 'lawyer', 'עו״ד': 'lawyer',
  'חשמלאי': 'electrician', 'שרברב': 'plumber', 'אינסטלטור': 'plumber',
  'מנעולן': 'locksmith', 'מסעדה': 'restaurant', 'בית מרקחת': 'pharmacies',
  'רוקח': 'pharmacies', 'מכולת': 'grocery', 'סופרמרקט': 'grocery',
  'בנק': 'banks', 'ביטוח': 'insurance', 'עורך חשבון': 'accountants',
  'רואה חשבון': 'accountants', 'צלם': 'photography', 'קייטרינג': 'catering',
  'הובלות': 'movers', 'ניקיון': 'cleaning_service', 'תיקון': 'appliances_repair',
  'נדלן': 'real_estate', 'תכשיטים': 'jewelry', 'פרחים': 'flowers',
  'נגר': 'furniture', 'צבעי': 'paint_stores', 'מוניות': 'car_service',
  'אוטובוס': 'buses', 'טיסות': 'travel', 'נסיעות': 'travel',
  'דפוס': 'printing', 'הדפסה': 'printing', 'אופטיקה': 'optical',
  'משקפיים': 'optical', 'נעליים': 'shoe_stores', 'תיקון נעליים': 'shoe_repair',
  'בגדי נשים': 'womens_wear', 'פאות': 'wigs', 'שטריימל': 'shtreimlech',
  'סופר': 'sofrim', 'מוהל': 'sofrim', 'מזוזות': 'religious_articles',
  'תפילין': 'religious_articles', 'ספרים': 'books', 'אלרם': 'alarms',
  'מנקה': 'cleaning_service', 'הדברה': 'exterminating', 'גנן': 'landscaping',

  // ── Yiddish (אידיש) ──
  'דאקטער': 'doctor', 'דאקטאר': 'doctor', 'צוינדאקטער': 'dentist',
  'אדוואקאט': 'lawyer', 'שלאסער': 'locksmith', 'עלעקטריקער': 'electrician',
  'אפטייק': 'pharmacies', 'פליישער': 'meat', 'פלייש': 'meat',
  'שוסטער': 'shoe_repair', 'שניידער': 'alterations', 'טישלער': 'furniture',
  'מאלער': 'paint_stores', 'בלומען': 'flowers', 'מוזיקאנט': 'orchestras_singers',
  'בעקער': 'bakeries', 'בעקעריי': 'bakeries', 'פישער': 'fish',
  'לעדיג': 'real_estate', 'דירה': 'real_estate', 'וואונונג': 'real_estate',
  'שפאכטלער': 'plumber', 'גלעזער': 'glass_mirror',
  'גאלדשמיד': 'jewelry', 'זייגערמאכער': 'jewelry',
  'שטאף': 'fabrics', 'שיך': 'shoe_stores',
  'מובער': 'movers', 'טאקסי': 'car_service', 'באס': 'buses',
  'דרוקעריי': 'printing', 'קאמפיוטער': 'computers',
  'אייזן וואריג': 'hardware_housewares', 'קוכער': 'catering',
}

// Area aliases & misspellings (neighborhoods within Brooklyn / upstate)
const AREA_ALIASES: Record<string, string> = {
  // English
  'willy': 'Williamsburg', 'wburg': 'Williamsburg', 'wmsburg': 'Williamsburg', 'wb': 'Williamsburg',
  'williamsburgh': 'Williamsburg', 'williamsberg': 'Williamsburg',
  'bp': 'Borough Park', 'boro park': 'Borough Park', 'boropark': 'Borough Park',
  'borough pk': 'Borough Park', 'boro pk': 'Borough Park',
  'ch': 'Crown Heights', 'crown hts': 'Crown Heights', 'crownheights': 'Crown Heights',
  'flatbsh': 'Flatbush', 'flat bush': 'Flatbush',
  'monsy': 'Monsey', 'monsay': 'Monsey',
  'lakewod': 'Lakewood', 'lkwd': 'Lakewood',
  'five twns': 'Five Towns', '5 towns': 'Five Towns', '5towns': 'Five Towns',
  'teneck': 'Teaneck', 'teanek': 'Teaneck',
  'passaik': 'Passaic', 'pasaic': 'Passaic',

  // Manhattan and synonyms — Manhattan is canonical; "New York" is too
  // ambiguous so users say "manhattan" / "nyc" / a sub-neighborhood.
  'manhatan': 'Manhattan', 'menhattan': 'Manhattan',
  'nyc': 'Manhattan', 'new york city': 'Manhattan',
  'midtown': 'Manhattan', 'downtown': 'Manhattan',
  'uws': 'Manhattan', 'ues': 'Manhattan',
  'upper west side': 'Manhattan', 'upper east side': 'Manhattan',
  'washington heights': 'Manhattan', 'lower manhattan': 'Manhattan',
  'financial district': 'Manhattan', 'fidi': 'Manhattan',

  // Far Rockaway / Five Towns sub-neighborhoods
  'far rockaway': 'Far Rockaway', 'farrockaway': 'Far Rockaway', 'far rock': 'Far Rockaway',
  'cedarhurst': 'Five Towns', 'lawrence': 'Five Towns', 'woodmere': 'Five Towns', 'hewlett': 'Five Towns', 'inwood': 'Five Towns',

  // Queens neighborhoods → Queens (so SMS users can search by familiar name)
  'flushing': 'Queens', 'rego park': 'Queens', 'forest hills': 'Queens', 'fresh meadows': 'Queens',
  'kew gardens': 'Queens', 'kew gardens hills': 'Queens', 'briarwood': 'Queens', 'jamaica': 'Queens', 'jamaica estates': 'Queens',

  // Hebrew/Yiddish → area
  'וויליאמסבורג': 'Williamsburg',
  'בארא פארק': 'Borough Park', 'בורו פארק': 'Borough Park',
  'קראון הייטס': 'Crown Heights', 'קראון הייס': 'Crown Heights',
  'פלעטבוש': 'Flatbush',
  'מאנהעטן': 'Manhattan',
}

// City aliases — maps typos, abbreviations, Hebrew/Yiddish to canonical city name
const CITY_ALIASES: Record<string, string> = {
  // Brooklyn typos & abbreviations
  'brooklin': 'Brooklyn', 'bklyn': 'Brooklyn', 'bk': 'Brooklyn', 'brklyn': 'Brooklyn',
  'brookyn': 'Brooklyn', 'broooklyn': 'Brooklyn',
  // Monsey
  'monsy': 'Monsey', 'monsay': 'Monsey', 'monsie': 'Monsey',
  // Monroe
  'monro': 'Monroe', 'monrow': 'Monroe', 'kiryas joel': 'Monroe', 'kj': 'Monroe',
  // New Square
  'new sqare': 'New Square', 'new sq': 'New Square', 'newsquare': 'New Square', 'skver': 'New Square',
  // Spring Valley
  'spring vally': 'Spring Valley', 'spring val': 'Spring Valley', 'sv': 'Spring Valley',
  // Staten Island
  'staten iland': 'Staten Island', 'si': 'Staten Island', 'statenisland': 'Staten Island',
  // Lakewood
  'lakewod': 'Lakewood', 'lkwd': 'Lakewood', 'lakwood': 'Lakewood',
  // Suffern
  'sufern': 'Suffern', 'suffren': 'Suffern',
  // Others
  'new york': 'New York', 'ny': 'New York', 'nyc': 'New York', 'manhattan': 'New York',

  // ── Hebrew (עברית) ──
  'ברוקלין': 'Brooklyn', 'מאנסי': 'Monsey', 'מונסי': 'Monsey',
  'לייקווד': 'Lakewood', 'ניו יורק': 'New York',
  'סטעטן איילענד': 'Staten Island', 'סטטן איילנד': 'Staten Island',
  'מונרו': 'Monroe', 'ניו סקווער': 'New Square',
  'ספרינג וואלי': 'Spring Valley',

  // ── Yiddish (אידיש) — only unique keys not already in Hebrew section ──
  'לעיקוואוד': 'Lakewood', 'ניו יארק': 'New York',
  'מאנרא': 'Monroe',
  'סקווירא': 'New Square', 'קרית יואל': 'Monroe',
}

// ── Product/Service keywords → category mapping ──
// When someone searches for a specific product or service, map to the right category
const KEYWORD_TO_CATEGORY: Record<string, string> = {
  // Glass & Mirror
  'shower door': 'glass_mirror', 'shower doors': 'glass_mirror',
  'table top': 'glass_mirror', 'tabletop': 'glass_mirror',
  'mirror': 'glass_mirror', 'mirrors': 'glass_mirror',
  'glass': 'glass_mirror', 'glass repair': 'glass_mirror', 'glazer': 'glass_mirror', 'glazier': 'glass_mirror',
  'window glass': 'glass_mirror', 'broken glass': 'glass_mirror',
  'glass table': 'glass_mirror', 'glass shelf': 'glass_mirror',
  'שפיגל': 'glass_mirror', 'גלאז': 'glass_mirror',

  // Plumbing
  'plumber': 'plumber', 'plumbers': 'plumber', 'plumbing': 'plumber',
  'leak': 'plumber', 'leaking': 'plumber', 'pipe': 'plumber', 'pipes': 'plumber',
  'faucet': 'plumber', 'toilet': 'plumber', 'drain': 'plumber', 'clogged': 'plumber',
  'boiler': 'boiler_repairs', 'boiler repair': 'boiler_repairs',
  'water heater': 'plumber', 'hot water': 'plumber',

  // Electrical
  'electrician': 'electrician', 'electricians': 'electrician', 'electric': 'electrician', 'electrical': 'electrician',
  'wiring': 'electrician', 'outlet': 'electrician', 'light fixture': 'electrician',
  'circuit breaker': 'electrician', 'fuse': 'electrician', 'power outage': 'electrician',

  // Locksmith
  'locked out': 'locksmith', 'key': 'locksmith', 'keys': 'locksmith',
  'lock change': 'locksmith', 'door lock': 'locksmith',

  // Appliances
  'fridge': 'appliances_repair', 'refrigerator': 'appliances_repair',
  'washing machine': 'appliances_repair', 'dryer': 'appliances_repair',
  'oven': 'appliances_repair', 'dishwasher': 'appliances_repair',
  'stove': 'appliances_repair', 'ac': 'air_conditioning', 'air conditioner': 'air_conditioning',

  // Construction / Home improvement
  'roof': 'roofing', 'roofing': 'roofing', 'roof leak': 'roofing',
  'floor': 'floors', 'flooring': 'floors', 'tile': 'tiles_marble', 'tiles': 'tiles_marble',
  'marble': 'tiles_marble', 'countertop': 'tiles_marble', 'granite': 'tiles_marble',
  'kitchen': 'kitchens', 'kitchen remodel': 'kitchens', 'cabinets': 'kitchens',
  'closet': 'closets', 'shelving': 'shelving',
  'window shade': 'window_shades', 'blinds': 'window_shades', 'curtain': 'window_shades',
  'window': 'windows', 'window repair': 'windows_repair',
  'door': 'doors', 'garage door': 'garage_doors',

  // Pest control
  'mice': 'exterminating', 'mouse': 'exterminating', 'roach': 'exterminating',
  'bed bugs': 'exterminating', 'bedbug': 'exterminating', 'ants': 'exterminating',
  'rats': 'exterminating', 'termite': 'exterminating',

  // Cleaning
  'carpet cleaning': 'carpet_cleaning', 'rug cleaning': 'carpet_cleaning',
  'dryer vent': 'dryer_vent_cleaning', 'duct cleaning': 'air_condition_duct_cleaning',

  // Car
  'car accident': 'auto_collision', 'collision': 'auto_collision',
  'tire': 'tires', 'flat tire': 'tires',
  'tow': 'car_service', 'towing': 'car_service',
  'oil change': 'auto_dealers',

  // Medical
  'eye exam': 'optical', 'vision': 'optical',
  'hearing': 'hearing_aids', 'hearing aid': 'hearing_aids',
  'breast pump': 'breast_pumps',
  'wheelchair': 'surgical_supplies', 'walker': 'surgical_supplies',
  'pharmacy': 'pharmacies', 'pharmacies': 'pharmacies', 'drugstore': 'pharmacies', 'drug store': 'pharmacies',
  'prescription': 'pharmacies', 'medication': 'pharmacies', 'apteka': 'pharmacies',
  'doctor': 'doctors', 'doctors': 'doctors', 'physician': 'doctors', 'md': 'doctors',
  'dentist': 'dentists', 'dentists': 'dentists',
  'podiatrist': 'podiatrist', 'podiatrists': 'podiatrist', 'foot doctor': 'podiatrist',
  'chiropractor': 'chiropractor', 'chiropractors': 'chiropractor',
  'pediatrician': 'pediatrician', 'pediatrics': 'pediatrician', 'kids doctor': 'pediatrician',
  'cardiologist': 'cardiologist', 'dermatologist': 'dermatologist',
  'lawyer': 'lawyers', 'lawyers': 'lawyers', 'attorney': 'lawyers', 'attorneys': 'lawyers',
  'accountant': 'accountants', 'accountants': 'accountants', 'cpa': 'accountants', 'tax preparer': 'accountants',
  'florist': 'flowers', 'flowers': 'flowers', 'flower shop': 'flowers',
  'photographer': 'photography', 'photo': 'photography', 'photographers': 'photography',
  'jeweler': 'jewelry', 'jewelers': 'jewelry', 'jewelry': 'jewelry',
  'optician': 'optical', 'optometrist': 'optical', 'eyeglasses': 'optical', 'glasses store': 'optical',
  'painter': 'painters', 'painters': 'painters', 'painting': 'painters',
  'carpenter': 'carpenters', 'carpenters': 'carpenters', 'carpentry': 'carpenters',
  'contractor': 'contractors', 'contractors': 'contractors', 'general contractor': 'contractors',
  'mover': 'movers', 'movers': 'movers', 'moving': 'movers', 'moving company': 'movers',
  'cleaner': 'cleaning_service', 'cleaning': 'cleaning_service', 'cleaning service': 'cleaning_service',
  'house cleaning': 'cleaning_service', 'maid service': 'cleaning_service',
  'tutor': 'tutoring', 'tutors': 'tutoring', 'tutoring': 'tutoring',
  'realtor': 'real_estate', 'real estate': 'real_estate', 'realestate': 'real_estate', 'real estate agent': 'real_estate',
  'mortgage': 'mortgages', 'mortgages': 'mortgages', 'mortgage broker': 'mortgages',
  'insurance': 'insurance', 'insurance agent': 'insurance', 'insurance broker': 'insurance',
  'travel agent': 'travel', 'travel agency': 'travel', 'travel': 'travel',
  'car rental': 'car_rentals', 'rental car': 'car_rentals',
  'limo': 'car_service', 'limousine': 'car_service', 'car service': 'car_service',
  'tailor': 'tailoring', 'tailoring': 'tailoring', 'alterations': 'tailoring',
  'shoemaker': 'shoe_repair', 'shoe repair': 'shoe_repair',
  'dry cleaner': 'cleaners', 'dry cleaners': 'cleaners', 'dry cleaning': 'cleaners',
  'wig': 'wigs', 'wigs': 'wigs', 'sheitel': 'wigs', 'sheitels': 'wigs',
  'barber': 'barber_shops', 'barbershop': 'barber_shops', 'barber shop': 'barber_shops',
  'hair salon': 'hair_salon',

  // Events
  'wedding hall': 'halls', 'event space': 'halls', 'party hall': 'halls',
  'wedding band': 'orchestras_singers', 'band': 'orchestras_singers',
  'singer': 'orchestras_singers', 'dj': 'orchestras_singers',
  'invitation': 'invitations', 'invitations': 'invitations',
  'balloon': 'balloons', 'balloons': 'balloons',
  'flowers for wedding': 'flowers',
  'chair rental': 'chair_table_rental', 'table rental': 'chair_table_rental',

  // Religious
  'mezuzah': 'religious_articles', 'mezuzos': 'religious_articles',
  'tefillin': 'religious_articles', 'tallis': 'talisim',
  'esrog': 'religious_articles', 'lulav': 'religious_articles',
  'sefer torah': 'sofrim', 'sofer': 'sofrim',
  'shaimos': 'shaimos_services',
  'mikvah': 'mikvah', 'mikveh': 'mikvah', 'womens mikvah': 'mikvah', "women's mikvah": 'mikvah',

  // Beis Din / Rabbinical Court
  'beis din': 'beis_din', 'bais din': 'beis_din', 'beth din': 'beis_din',
  'bet din': 'beis_din', 'beit din': 'beis_din',
  'rabbinical court': 'beis_din', 'rabbinic court': 'beis_din',

  // Pesach / Matza
  'matza': 'matza', 'matzah': 'matza', 'matzo': 'matza', 'matzos': 'matza', 'matzot': 'matza',
  'shmurah matza': 'matza', 'shmura matza': 'matza',
  'pesach': 'pesach', 'passover': 'pesach',

  // Gmach / Free Loans
  'gmach': 'gmach', 'gemach': 'gmach', 'gemilut chasadim': 'gmach',
  'free loan': 'gmach', 'free loans': 'gmach', 'hebrew free loan': 'gmach',
  'interest-free loan': 'gmach', 'interest free loan': 'gmach',

  // ── Food / Restaurants (most common queries) ──
  'pizza': 'restaurant', 'pizzeria': 'restaurant', 'pizza shop': 'restaurant',
  'sushi': 'restaurant', 'sushi bar': 'restaurant',
  'bagel': 'bakeries', 'bagels': 'bakeries',
  'bakery': 'bakeries', 'bake shop': 'bakeries', 'bakeshop': 'bakeries',
  'coffee': 'restaurant', 'coffee shop': 'restaurant', 'cafe': 'restaurant', 'café': 'restaurant',
  'restaurant': 'restaurant', 'restaurants': 'restaurant', 'diner': 'restaurant', 'eatery': 'restaurant',
  'falafel': 'restaurant', 'shawarma': 'restaurant', 'shwarma': 'restaurant', 'shwrma': 'restaurant',
  'burger': 'restaurant', 'burgers': 'restaurant',
  'chinese': 'restaurant', 'chinese food': 'restaurant',
  'deli': 'restaurant', 'kosher deli': 'restaurant',
  'bbq': 'restaurant', 'grill': 'restaurant', 'steakhouse': 'restaurant',
  'ice cream': 'restaurant', 'yogurt': 'restaurant', 'froyo': 'restaurant',
  'sandwich': 'restaurant', 'wrap': 'restaurant',
  'take out': 'restaurant', 'takeout': 'restaurant', 'takeaway': 'restaurant',
  'food': 'restaurant', 'eat': 'restaurant', 'lunch': 'restaurant', 'dinner': 'restaurant',

  // ── Grocery / Supermarket ──
  // Multi-word entries first so "kosher market" doesn't fall through to the
  // generic "kosher" → restaurant rule below.
  'kosher supermarket': 'grocery', 'kosher market': 'grocery', 'kosher store': 'grocery',
  'kosher grocery': 'grocery', 'kosher groceries': 'grocery', 'kosher grocer': 'grocery',
  'jewish supermarket': 'grocery', 'jewish grocery': 'grocery',
  'supermarket': 'grocery', 'super market': 'grocery', 'grocery': 'grocery', 'groceries': 'grocery',
  'grocer': 'grocery', 'grocery store': 'grocery',
  'produce': 'grocery', 'vegetables': 'grocery', 'fruits': 'grocery',

  // ── Butcher / Fish ──
  'butcher': 'meat', 'meats': 'meat', 'chicken': 'meat', 'beef': 'meat',
  'fish store': 'fish', 'fishery': 'fish',

  // ── Kosher (qualifier — map to restaurant as fallback) ──
  'kosher': 'restaurant', 'glatt': 'restaurant', 'heimish': 'restaurant', 'haimish': 'restaurant',
  'cholov yisroel': 'restaurant', 'chalav yisroel': 'restaurant', 'pas yisroel': 'restaurant',

  // ── Services (commonly searched) ──
  'haircut': 'haircuts_and_hair_styling', 'salon': 'hair_salon',
  'nails': 'beauty', 'manicure': 'beauty', 'pedicure': 'beauty', 'spa': 'beauty',
  'gym': 'gyms', 'fitness': 'gyms', 'yoga': 'gyms',
  'daycare': 'daycare', 'preschool': 'preschool', 'nursery': 'preschool',
  'school': 'schools', 'yeshiva': 'schools',
  'carwash': 'car_service', 'car wash': 'car_service',
  'mechanic': 'auto_repair', 'auto repair': 'auto_repair', 'car repair': 'auto_repair', 'car mechanic': 'auto_repair', 'auto mechanic': 'auto_repair',
  'gas station': 'gas_stations', 'gas': 'gas_stations',
  'hotel': 'lodging', 'motel': 'lodging', 'bnb': 'lodging', 'airbnb': 'lodging',

  // ── Shopping ──
  'clothes': 'clothing', 'clothing': 'clothing', 'shirt': 'clothing', 'suit': 'mens_wear',
  'shoes': 'shoe_stores', 'sneakers': 'shoe_stores', 'boots': 'shoe_stores',
  'toys': 'toys', 'toy store': 'toys', 'baby store': 'baby_stores',
  'gift': 'gifts', 'gifts': 'gifts', 'gift shop': 'gifts',
  'stationery': 'stationery', 'office supplies': 'stationery',
  'hardware': 'hardware_housewares', 'hardware store': 'hardware_housewares',
}

/**
 * Check if input matches a product/service keyword → category
 */
export function matchKeywordToCategory(input: string): string | null {
  const lower = input.toLowerCase().trim();

  // Exact match
  if (KEYWORD_TO_CATEGORY[lower]) return KEYWORD_TO_CATEGORY[lower];

  // Check if input contains a keyword (word-boundary match to avoid 'ac' matching inside 'pharmacy')
  for (const [keyword, category] of Object.entries(KEYWORD_TO_CATEGORY)) {
    // Only match if keyword appears as a whole word or phrase (not inside another word)
    if (keyword.length <= 2) {
      // Short keywords (ac, dj) — require exact match or word boundary
      const re = new RegExp(`\\b${keyword}\\b`, 'i')
      if (re.test(lower)) return category
    } else {
      if (lower.includes(keyword)) return category
    }
  }

  return null;
}

/**
 * Levenshtein distance between two strings
 */
function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

/**
 * Normalize category: check aliases, then fuzzy match known categories
 */
export function normalizeCategory(input: string): { category: string; didYouMean?: string } {
  const lower = input.toLowerCase().trim();
  const trimmed = input.trim();

  // Exact alias match (English)
  if (CATEGORY_ALIASES[lower]) {
    return { category: CATEGORY_ALIASES[lower] };
  }
  // Exact alias match (Hebrew/Yiddish — case-sensitive)
  if (CATEGORY_ALIASES[trimmed]) {
    return { category: CATEGORY_ALIASES[trimmed] };
  }

  // Check all aliases with Levenshtein distance ≤ 2
  let bestMatch = '';
  let bestDist = Infinity;
  for (const [alias, cat] of Object.entries(CATEGORY_ALIASES)) {
    const dist = levenshtein(lower, alias);
    if (dist < bestDist && dist <= 2) {
      bestDist = dist;
      bestMatch = cat;
    }
  }

  if (bestMatch) {
    return { category: bestMatch, didYouMean: bestMatch };
  }

  // No match — return as-is
  return { category: lower };
}

/**
 * Normalize city name: check aliases, then fuzzy match
 */
export function normalizeCity(input: string): string | null {
  const lower = input.toLowerCase().trim();

  // Exact alias
  if (CITY_ALIASES[lower]) return CITY_ALIASES[lower];

  // Hebrew/Yiddish — check without lowercasing
  const trimmed = input.trim();
  if (CITY_ALIASES[trimmed]) return CITY_ALIASES[trimmed];

  // Known cities exact match
  const knownCities = [
    'Brooklyn', 'Monsey', 'Monroe', 'New Square', 'Spring Valley',
    'Staten Island', 'Lakewood', 'Suffern', 'New York', 'Airmont',
    'Pomona', 'New City', 'Teaneck', 'Passaic', 'Linden',
    'Highland Mills', 'Chestnut Ridge',
  ];
  for (const city of knownCities) {
    if (city.toLowerCase() === lower) return city;
  }

  // Fuzzy match aliases (distance ≤ 2)
  let bestMatch = '';
  let bestDist = Infinity;
  for (const [alias, city] of Object.entries(CITY_ALIASES)) {
    const dist = levenshtein(lower, alias.toLowerCase());
    if (dist < bestDist && dist <= 2) {
      bestDist = dist;
      bestMatch = city;
    }
  }

  // Fuzzy match known cities directly (distance ≤ 3)
  for (const city of knownCities) {
    const dist = levenshtein(lower, city.toLowerCase());
    if (dist < bestDist && dist <= 3) {
      bestDist = dist;
      bestMatch = city;
    }
  }

  return bestMatch || null;
}

/**
 * Normalize area name: check aliases, then fuzzy match
 */
export function normalizeArea(input: string): string | null {
  const lower = input.toLowerCase().trim();
  const trimmed = input.trim();

  // Exact alias (including Hebrew/Yiddish)
  if (AREA_ALIASES[lower]) return AREA_ALIASES[lower];
  if (AREA_ALIASES[trimmed]) return AREA_ALIASES[trimmed];

  // Known areas exact match (case-insensitive)
  const knownAreas = ['Williamsburg', 'Borough Park', 'Crown Heights', 'Flatbush', 'Monsey', 'Lakewood', 'Five Towns', 'Teaneck', 'Passaic', 'Manhattan', 'Queens', 'Far Rockaway'];
  for (const area of knownAreas) {
    if (area.toLowerCase() === lower) return area;
  }

  // Fuzzy match aliases (distance ≤ 2)
  let bestMatch = '';
  let bestDist = Infinity;
  for (const [alias, area] of Object.entries(AREA_ALIASES)) {
    const dist = levenshtein(lower, alias);
    if (dist < bestDist && dist <= 2) {
      bestDist = dist;
      bestMatch = area;
    }
  }

  // Fuzzy match known areas directly (distance ≤ 3)
  for (const area of knownAreas) {
    const dist = levenshtein(lower, area.toLowerCase());
    if (dist < bestDist && dist <= 3) {
      bestDist = dist;
      bestMatch = area;
    }
  }

  return bestMatch || null;
}

/**
 * Detect language from input text
 */
export function detectLanguage(text: string): 'en' | 'yi' | 'he' {
  // Check for Hebrew/Yiddish characters (Unicode block 0590-05FF)
  const hebrewChars = text.match(/[\u0590-\u05FF]/g);
  if (hebrewChars && hebrewChars.length > text.length * 0.3) {
    // Yiddish typically has more vowel points (nikkud) and specific letters
    // Simple heuristic: if contains ײ,ױ,אַ,אָ → Yiddish
    if (/[ײױ]|אַ|אָ/.test(text)) return 'yi';
    return 'he';
  }
  return 'en';
}
