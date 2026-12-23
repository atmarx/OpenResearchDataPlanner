// Have the clouds changed the prices in config/cloud-prices.yaml?
//
//   node scripts/cloud-price-check.mjs
//
// Reads AWS's and Azure's own public price feeds (no key, no account) and
// lists each figure that no longer matches.  Google publishes no open feed, so
// its rows are printed with the page to look at.  Run it monthly, fix what
// moved, then update `as_of`.
//
// It writes nothing and exits 0 whatever it finds, unless a feed can't be
// read: then it says which rows went unchecked and exits 1.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const prices = yaml.load(fs.readFileSync(path.resolve(HERE, '..', 'config', 'cloud-prices.yaml'), 'utf8')).cloud_prices
const HOURS = 8760

async function getJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(45000) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}
const once = {}
const cached = (url) => (once[url] ??= getJson(url))

// ---- AWS: the files behind its pricing pages, US East (N. Virginia)
const AWS = 'https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current'
const REGION = encodeURIComponent('US East (N. Virginia)')
async function ec2(type, year) {
  const d = await cached(year
    ? `${AWS}/ec2-reservedinstance/1%20year/No%20Upfront/${REGION}/Linux/Shared/index.json`
    : `${AWS}/ec2-ondemand-without-sec-sel/${REGION}/Linux/index.json`)
  const row = Object.values(Object.values(d.regions)[0]).find(v => v['Instance Type'] === type)
  if (!row) throw new Error(`${type} not listed`)
  return Number(row.price)
}
async function s3(volumeType) {
  const d = await cached('https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/us-east-1/index.json')
  const p = Object.values(d.products).find(x => x.productFamily === 'Storage' && x.attributes.volumeType === volumeType && /^TimedStorage/.test(x.attributes.usagetype))
  const dims = Object.values(d.terms.OnDemand[p.sku]).flatMap(t => Object.values(t.priceDimensions))
  return Number(dims.find(x => x.beginRange === '0').pricePerUnit.USD)
}

// ---- Azure: the Retail Prices API
async function azure(filter) {
  const d = await cached('https://prices.azure.com/api/retail/prices?$filter=' + encodeURIComponent(filter))
  return d.Items.filter(i => !/Windows|Cloud Services/.test(i.productName))
}
async function vm(sku, year, region = 'eastus') {
  const rows = await azure(`armRegionName eq '${region}' and serviceName eq 'Virtual Machines' and armSkuName eq '${sku}'`)
  const row = rows.find(i => year ? i.reservationTerm === '1 Year' : i.type === 'Consumption' && !/Spot|Low Priority/.test(i.skuName))
  if (!row) throw new Error(`${sku} not listed`)
  return year ? row.retailPrice / HOURS : row.retailPrice
}
async function spot(sku, regions, pick) {
  const all = await Promise.all(regions.map(r => azure(`armRegionName eq '${r}' and serviceName eq 'Virtual Machines' and armSkuName eq '${sku}'`)))
  const found = all.flat().filter(i => i.type === 'Consumption' && /Spot/.test(i.skuName)).map(i => i.retailPrice)
  if (!found.length) throw new Error(`${sku} spot not listed`)
  return pick(...found)
}
async function blob(tier) {
  const rows = await azure("armRegionName eq 'eastus' and serviceName eq 'Storage' and contains(meterName,'LRS Data Stored')")
  return rows.find(i => i.productName === 'General Block Blob v2' && i.meterName === `${tier} LRS Data Stored` && !i.tierMinimumUnits).retailPrice
}

const A100_REGIONS = ['eastus', 'eastus2', 'centralus', 'southcentralus', 'westus2']
const CHECKS = {
  'gpu-a100-hour/AWS': [async () => await ec2('p4d.24xlarge', true) / 8, async () => await ec2('p4d.24xlarge') / 8],
  'gpu-a100-hour/Azure': [() => vm('Standard_NC24ads_A100_v4', true), () => vm('Standard_NC24ads_A100_v4')],
  // AWS sells these by the hour only, so low and high are the same figure.
  'gpu-h200-hour/AWS': [async () => await ec2('p5en.48xlarge') / 8, async () => await ec2('p5en.48xlarge') / 8],
  'gpu-h200-hour/Azure': [async () => await vm('Standard_ND96isr_H200_v5', true, 'eastus2') / 8, async () => await vm('Standard_ND96isr_H200_v5', false, 'eastus2') / 8],
  'gpu-b200-hour/AWS': [async () => await ec2('p6-b200.48xlarge') / 8, async () => await ec2('p6-b200.48xlarge') / 8],
  'gpu-b300-hour/AWS': [async () => await ec2('p6-b300.48xlarge') / 8, async () => await ec2('p6-b300.48xlarge') / 8],
  'cpu-core-hour/AWS': [async () => await ec2('c7a.4xlarge', true) / 16, async () => await ec2('c7a.4xlarge') / 16],
  'cpu-core-hour/Azure': [async () => await vm('Standard_HB120rs_v3', true) / 120, async () => await vm('Standard_HB120rs_v3') / 120],
  'storage-tb-month/AWS': [async () => await s3('Standard - Infrequent Access') * 1000, async () => await s3('Standard') * 1000],
  'storage-tb-month/Azure': [async () => await blob('Cool') * 1000, async () => await blob('Hot') * 1000],
  'gpu-a100-hour-interruptible/Azure': [() => spot('Standard_NC24ads_A100_v4', A100_REGIONS, Math.min), () => spot('Standard_NC24ads_A100_v4', A100_REGIONS, Math.max)],
  'cpu-core-hour-interruptible/Azure': [async () => await spot('Standard_HB120rs_v3', ['eastus'], Math.min) / 120, async () => await spot('Standard_D16as_v5', ['eastus'], Math.max) / 8]
}

const moved = [], byHand = [], failed = []
let same = 0
await Promise.all(prices.flatMap(price => price.providers.map(async p => {
  const at = `${price.slug} / ${p.name}`
  const check = CHECKS[`${price.slug}/${p.name}`]
  if (!check) return byHand.push(`${at} (${p.what}): $${p.low} to $${p.high}\n      ${p.url}`)
  try {
    const now = await Promise.all(check.map(f => f()))
    ;['low', 'high'].forEach((k, i) => {
      // Ours are cut off at four decimals, so allow for that and no more.
      if (Math.abs(now[i] - p[k]) < 0.0002) same++
      else moved.push(`${at} ${k}: we say $${p[k]}, now $${now[i].toFixed(4)}`)
    })
  } catch (e) { failed.push(`${at}: ${e.message}`) }
})))

const list = (title, rows) => { if (rows.length) console.log(`\n${title}\n` + rows.sort().map(r => `  - ${r}`).join('\n')) }
console.log(`${same} figures match the providers' feeds.`)
list('Moved: update config/cloud-prices.yaml', moved)
list('Look at these by hand', byHand)
list('Not checked, the feed could not be read', failed)
if (failed.length) process.exitCode = 1
