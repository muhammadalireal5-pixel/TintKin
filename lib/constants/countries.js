// ISO 3166-1 alpha-2 codes the country picker offers. Names come from the
// platform (Intl.DisplayNames), so there is no name list to keep in sync.
export const COUNTRY_CODES = Object.freeze(
  ('AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI KH CM CA CV CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT PR QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW').split(' '),
);

let names = null;
function displayNames() {
  if (names === null) {
    try {
      names = new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      names = false;
    }
  }
  return names || null;
}

/** English country name for a code, or the code itself if the platform does not know it. */
export function countryName(code) {
  const c = String(code ?? '').toUpperCase();
  return displayNames()?.of(c) ?? c;
}

/** True for a code in the picker list. */
export function isCountryCode(code) {
  return typeof code === 'string' && COUNTRY_CODES.includes(code.toUpperCase());
}

/** Picker options sorted by name. */
export function countryOptions() {
  return COUNTRY_CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Best guess of the visitor's country from a locale like "en-AU", or null. */
export function guessCountry(locale) {
  const region = /[-_]([A-Za-z]{2})\b/.exec(String(locale ?? ''))?.[1]?.toUpperCase();
  return region && isCountryCode(region) ? region : null;
}
