// Apify Store Pay-Per-Event Runtime Entrypoint (Datadijk & Rolfeed)
import { Actor } from 'apify';
import { fetchRdwPlates, fetchPdokAddresses, fetchEuPowerPrices, fetchPublicAtsJobs } from '../datadijk_rolfeed_engines.mjs';

await Actor.init();
const input = (await Actor.getInput()) || { mode: 'pdok_bag', items: ['Damrak 1 Amsterdam'] };
let rows = [];

if (input.mode === 'rdw') rows = await fetchRdwPlates(input.items || []);
else if (input.mode === 'pdok_bag') rows = await fetchPdokAddresses(input.items || []);
else if (input.mode === 'power_prices') rows = [await fetchEuPowerPrices(input.date)];
else if (input.mode === 'rolfeed_ats') rows = await fetchPublicAtsJobs(input.items || []);

await Actor.pushData(rows);
await Actor.exit();
