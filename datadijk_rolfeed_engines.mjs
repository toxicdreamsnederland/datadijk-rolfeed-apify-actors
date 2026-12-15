// Datadijk & Rolfeed — 4 Zero-Proxy, Zero-PII EU Open-Data & Public ATS JSON Engines
// Can run natively as Apify PPE Actors (via Actor.main) OR standalone Node/n8n HTTP fetch modules!

// 1. RDW Open Data Vehicle Enricher (CC0 — strictly vehicle technical specs, ZERO owner data!)
export async function fetchRdwPlates(plates) {
  const results = [];
  for (const raw of (plates || []).slice(0, 100)) {
    const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 4 || clean.length > 8) continue;
    const url = `https://opendata.rdw.nl/resource/m9d7-ebf2.json?kenteken=${encodeURIComponent(clean)}`;
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!r.ok) { results.push({ kenteken: clean, found: false, httpStatus: r.status }); continue; }
    const arr = await r.json();
    const v = arr?.[0];
    if (!v) { results.push({ kenteken: clean, found: false }); continue; }
    results.push({
      kenteken: v.kenteken,
      found: true,
      merk: v.merk || null,
      handelsbenaming: v.handelsbenaming || null,
      voertuigsoort: v.voertuigsoort || null,
      inrichting: v.inrichting || null,
      eerste_toelating: v.datum_eerste_toelating || null,
      apk_vervaldatum: v.vervaldatum_apk || null,
      massa_ledig_kg: v.massa_ledig_voertuig ? Number(v.massa_ledig_voertuig) : null,
      catalogusprijs_eur: v.catalogusprijs ? Number(v.catalogusprijs) : null,
      zuinigheidsclassificatie: v.zuinigheidsclassificatie || null,
      source: 'opendata.rdw.nl'
    });
  }
  return results;
}

// 2. PDOK BAG Address Normalizer & Geocoder (NL Official Open Data — api.pdok.nl)
export async function fetchPdokAddresses(queries) {
  const results = [];
  for (const q of (queries || []).slice(0, 100)) {
    const url = `https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?q=${encodeURIComponent(String(q))}&fq=type:adres&rows=1`;
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!r.ok) { results.push({ query: q, found: false, httpStatus: r.status }); continue; }
    const data = await r.json();
    const doc = data?.response?.docs?.[0];
    if (!doc) { results.push({ query: q, found: false }); continue; }
    const pt = String(doc.centroide_ll || '').match(/POINT\(([0-9.-]+)\s+([0-9.-]+)\)/);
    results.push({
      query: q,
      found: true,
      weergavenaam: doc.weergavenaam,
      straatnaam: doc.straatnaam || null,
      huisnummer: doc.huisnummer || null,
      postcode: doc.postcode || null,
      woonplaatsnaam: doc.woonplaatsnaam || null,
      gemeentenaam: doc.gemeentenaam || null,
      provincienaam: doc.provincienaam || null,
      lat: pt ? Number(pt[2]) : null,
      lon: pt ? Number(pt[1]) : null,
      bag_id: doc.nummeraanduiding_id || doc.id || null,
      source: 'api.pdok.nl/locatieserver'
    });
  }
  return results;
}

// 3. EU / NL Day-Ahead Dynamic Power Prices (Public EnergyZero / Open Data)
export async function fetchEuPowerPrices(isoDate) {
  const day = isoDate || new Date().toISOString().slice(0, 10);
  const from = `${day}T00:00:00.000Z`;
  const till = `${day}T23:59:59.999Z`;
  const url = `https://api.energyzero.nl/v1/energyprices?fromDate=${encodeURIComponent(from)}&tillDate=${encodeURIComponent(till)}&interval=4&usageType=1&inclBtw=false`;
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) return { date: day, ok: false, httpStatus: r.status, hours: [] };
  const json = await r.json();
  const hours = (json.Prices || []).map(p => ({
    utc: p.readingDate,
    eur_per_kwh_bare: Number(p.price),
    eur_per_kwh_nl_est_allin: Number(((Number(p.price) + 0.1088) * 1.21).toFixed(4))
  }));
  const sorted = [...hours].sort((a, b) => a.eur_per_kwh_bare - b.eur_per_kwh_bare);
  return {
    date: day,
    ok: true,
    count: hours.length,
    cheapestHour: sorted[0] || null,
    priciestHour: sorted[sorted.length - 1] || null,
    negativeHoursCount: hours.filter(h => h.eur_per_kwh_bare < 0).length,
    hours,
    source: 'energyzero-epex-nl'
  };
}

// 4. Rolfeed — Public ATS JSON Job Boards (Greenhouse / Lever / Ashby — ZERO personal recruiter fields!)
export async function fetchPublicAtsJobs(boards) {
  const jobs = [];
  for (const b of (boards || []).slice(0, 50)) {
    const ats = String(b.ats || 'greenhouse').toLowerCase();
    const slug = String(b.slug || '').trim();
    if (!slug) continue;
    let url = '';
    if (ats === 'greenhouse') url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`;
    else if (ats === 'lever') url = `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;
    else if (ats === 'ashby') url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`;
    else continue;

    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (r.status === 403 || r.status === 429) {
      jobs.push({ ats, board: slug, skipped: true, reason: `HTTP ${r.status} fail-closed` });
      continue;
    }
    if (!r.ok) continue;
    const data = await r.json();
    const rawList = ats === 'greenhouse' ? (data.jobs || []) : ats === 'lever' ? (Array.isArray(data) ? data : []) : (data.jobs || []);
    for (const item of rawList.slice(0, 100)) {
      jobs.push({
        ats,
        company_slug: slug,
        job_id: String(item.id || item.jobUrl || ''),
        title: String(item.title || item.text || '').trim(),
        location: String(item.location?.name || item.categories?.location || item.location || 'Unspecified').trim(),
        department: String(item.departments?.[0]?.name || item.categories?.department || item.department || '').trim(),
        url: String(item.absolute_url || item.hostedUrl || item.jobUrl || '').trim(),
        updated_at: item.updated_at || item.createdAt || item.publishedAt || null
        // Strictly NO recruiter names, emails, or personal data fields!
      });
    }
  }
  return jobs;
}
