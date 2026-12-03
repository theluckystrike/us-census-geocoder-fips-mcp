// Pure domain logic for US Census Bureau Geocoder (geocoding.geo.census.gov/geocoder) API.
import type { FetchText } from './types.js';

export const REPO = 'us-census-geocoder-fips-mcp';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=gh.${REPO}`;
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';

export const CENSUS_BASE = 'https://geocoding.geo.census.gov/geocoder';

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

function validateLatLon(lat: number, lon: number) {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new InputError('latitude must be between -90 and 90.');
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new InputError('longitude must be between -180 and 180.');
  }
}

function extractTractBlock(geographies: Record<string, any[]> = {}) {
  const states = geographies['States'] ?? [];
  const counties = geographies['Counties'] ?? [];
  const tracts = geographies['Census Tracts'] ?? [];
  const blocks = geographies['2020 Census Blocks'] ?? geographies['Census Blocks'] ?? [];
  const state = states[0] ?? null;
  const county = counties[0] ?? null;
  const tract = tracts[0] ?? null;
  const block = blocks[0] ?? null;

  return {
    state_name: state?.NAME ?? null,
    state_abbr: state?.STUSAB ?? null,
    state_fips: state?.STATE ?? block?.STATE ?? tract?.STATE ?? null,
    county_name: county?.NAME ?? null,
    county_fips: county?.COUNTY ?? block?.COUNTY ?? tract?.COUNTY ?? null,
    county_geoid: county?.GEOID ?? null,
    tract_code: tract?.TRACT ?? block?.TRACT ?? null,
    tract_geoid: tract?.GEOID ?? null,
    block_group: block?.BLKGRP ?? null,
    block_code: block?.BLOCK ?? null,
    block_geoid: block?.GEOID ?? null,
  };
}

function extractDistricts(geographies: Record<string, any[]> = {}) {
  const cdKey = Object.keys(geographies).find((k) => /Congressional Districts/i.test(k));
  const slduKey = Object.keys(geographies).find((k) => /State Legislative Districts - Upper/i.test(k));
  const sldlKey = Object.keys(geographies).find((k) => /State Legislative Districts - Lower/i.test(k));
  const cd = cdKey ? geographies[cdKey]?.[0] ?? null : null;
  const sldu = slduKey ? geographies[slduKey]?.[0] ?? null : null;
  const sldl = sldlKey ? geographies[sldlKey]?.[0] ?? null : null;
  const state = geographies['States']?.[0] ?? null;
  const county = geographies['Counties']?.[0] ?? null;

  return {
    state_name: state?.NAME ?? null,
    state_abbr: state?.STUSAB ?? null,
    state_fips: state?.STATE ?? null,
    county_name: county?.NAME ?? null,
    county_geoid: county?.GEOID ?? null,
    congressional_layer: cdKey ?? null,
    congressional_district_name: cd?.NAME ?? null,
    congressional_district_geoid: cd?.GEOID ?? null,
    state_senate_district: sldu?.NAME ?? null,
    state_house_district: sldl?.NAME ?? null,
  };
}

export async function geocodeAddress(
  fetchText: FetchText,
  args: { address: string; benchmark?: string }
) {
  const address = args.address?.trim();
  if (!address || address.length < 5) {
    throw new InputError('address must be a non-empty US street address (e.g. "4600 Silver Hill Rd, Washington, DC 20233").');
  }
  const benchmark = args.benchmark?.trim() || 'Public_AR_Current';
  const params = new URLSearchParams({ address, benchmark, format: 'json' });
  const url = `${CENSUS_BASE}/locations/onelineaddress?${params.toString()}`;
  const data = JSON.parse(await fetchText(url, { cacheTtl: 3600 }));
  const matches = (data?.result?.addressMatches ?? []).map((m: any) => ({
    matched_address: m.matchedAddress ?? null,
    latitude: m.coordinates?.y ?? null,
    longitude: m.coordinates?.x ?? null,
    tiger_line_id: m.tigerLine?.tigerLineId ?? null,
    side: m.tigerLine?.side ?? null,
    address_components: m.addressComponents ?? null,
  }));

  return {
    summary: `Found ${matches.length} geocoded match(es) for "${address}".`,
    query: address,
    benchmark,
    match_count: matches.length,
    matches,
    source_url: url,
  };
}

export async function geocodeCoordinates(
  fetchText: FetchText,
  args: { latitude: number; longitude: number; benchmark?: string; vintage?: string }
) {
  validateLatLon(args.latitude, args.longitude);
  const benchmark = args.benchmark?.trim() || 'Public_AR_Current';
  const vintage = args.vintage?.trim() || 'Current_Current';
  const params = new URLSearchParams({
    x: String(args.longitude),
    y: String(args.latitude),
    benchmark,
    vintage,
    format: 'json',
  });
  const url = `${CENSUS_BASE}/geographies/coordinates?${params.toString()}`;
  const data = JSON.parse(await fetchText(url, { cacheTtl: 3600 }));
  const geographies = data?.result?.geographies ?? {};
  const tractBlock = extractTractBlock(geographies);
  const districts = extractDistricts(geographies);
  const layers = Object.keys(geographies);

  return {
    summary: `Resolved (${args.latitude}, ${args.longitude}) to ${tractBlock.county_name ?? 'Unknown County'}, ${tractBlock.state_abbr ?? 'US'} (Block GEOID ${tractBlock.block_geoid ?? 'N/A'}).`,
    latitude: args.latitude,
    longitude: args.longitude,
    fips_and_tract: tractBlock,
    districts,
    available_layers: layers,
    source_url: url,
  };
}

export async function getCensusTractBlock(
  fetchText: FetchText,
  args: { address?: string; latitude?: number; longitude?: number; benchmark?: string; vintage?: string }
) {
  const benchmark = args.benchmark?.trim() || 'Public_AR_Current';
  const vintage = args.vintage?.trim() || 'Current_Current';
  let url: string;
  let matchedAddress: string | null = null;
  let coords: { latitude: number | null; longitude: number | null } = { latitude: null, longitude: null };
  let geographies: Record<string, any[]> = {};

  if (args.address && args.address.trim().length > 0) {
    const params = new URLSearchParams({
      address: args.address.trim(),
      benchmark,
      vintage,
      format: 'json',
    });
    url = `${CENSUS_BASE}/geographies/onelineaddress?${params.toString()}`;
    const data = JSON.parse(await fetchText(url, { cacheTtl: 3600 }));
    const first = data?.result?.addressMatches?.[0];
    if (!first) {
      return {
        summary: `No Census address match found for "${args.address.trim()}".`,
        matched_address: null,
        coordinates: coords,
        tract_block: null,
        source_url: url,
      };
    }
    matchedAddress = first.matchedAddress ?? null;
    coords = { latitude: first.coordinates?.y ?? null, longitude: first.coordinates?.x ?? null };
    geographies = first.geographies ?? {};
  } else if (args.latitude !== undefined && args.longitude !== undefined) {
    validateLatLon(args.latitude, args.longitude);
    const params = new URLSearchParams({
      x: String(args.longitude),
      y: String(args.latitude),
      benchmark,
      vintage,
      format: 'json',
    });
    url = `${CENSUS_BASE}/geographies/coordinates?${params.toString()}`;
    const data = JSON.parse(await fetchText(url, { cacheTtl: 3600 }));
    coords = { latitude: args.latitude, longitude: args.longitude };
    geographies = data?.result?.geographies ?? {};
  } else {
    throw new InputError('Provide either address or both latitude and longitude.');
  }

  const tractBlock = extractTractBlock(geographies);
  return {
    summary: `Census Tract ${tractBlock.tract_code ?? 'N/A'}, Block ${tractBlock.block_code ?? 'N/A'} (GEOID ${tractBlock.block_geoid ?? 'N/A'}) in ${tractBlock.county_name ?? 'Unknown'}, ${tractBlock.state_abbr ?? 'US'}.`,
    matched_address: matchedAddress,
    coordinates: coords,
    tract_block: tractBlock,
    source_url: url,
  };
}

export async function getCongressionalDistrict(
  fetchText: FetchText,
  args: { address?: string; latitude?: number; longitude?: number; benchmark?: string; vintage?: string }
) {
  const benchmark = args.benchmark?.trim() || 'Public_AR_Current';
  const vintage = args.vintage?.trim() || 'Current_Current';
  let url: string;
  let matchedAddress: string | null = null;
  let geographies: Record<string, any[]> = {};

  if (args.address && args.address.trim().length > 0) {
    const params = new URLSearchParams({
      address: args.address.trim(),
      benchmark,
      vintage,
      format: 'json',
    });
    url = `${CENSUS_BASE}/geographies/onelineaddress?${params.toString()}`;
    const data = JSON.parse(await fetchText(url, { cacheTtl: 3600 }));
    const first = data?.result?.addressMatches?.[0];
    if (!first) {
      return {
        summary: `No Census address match found for "${args.address.trim()}".`,
        matched_address: null,
        districts: null,
        source_url: url,
      };
    }
    matchedAddress = first.matchedAddress ?? null;
    geographies = first.geographies ?? {};
  } else if (args.latitude !== undefined && args.longitude !== undefined) {
    validateLatLon(args.latitude, args.longitude);
    const params = new URLSearchParams({
      x: String(args.longitude),
      y: String(args.latitude),
      benchmark,
      vintage,
      format: 'json',
    });
    url = `${CENSUS_BASE}/geographies/coordinates?${params.toString()}`;
    const data = JSON.parse(await fetchText(url, { cacheTtl: 3600 }));
    geographies = data?.result?.geographies ?? {};
  } else {
    throw new InputError('Provide either address or both latitude and longitude.');
  }

  const districts = extractDistricts(geographies);
  return {
    summary: `Resolved ${districts.congressional_district_name ?? 'Congressional District'} (${districts.state_abbr ?? 'US'}).`,
    matched_address: matchedAddress,
    districts,
    source_url: url,
  };
}

export async function matchStructuredAddress(
  fetchText: FetchText,
  args: {
    street: string;
    city?: string;
    state?: string;
    zip?: string;
    include_geographies?: boolean;
    benchmark?: string;
    vintage?: string;
  }
) {
  const street = args.street?.trim();
  if (!street) throw new InputError('street is required (e.g. "4600 Silver Hill Rd").');
  if (!args.zip && (!args.city || !args.state)) {
    throw new InputError('Provide either zip or both city and state alongside street.');
  }
  const benchmark = args.benchmark?.trim() || 'Public_AR_Current';
  const vintage = args.vintage?.trim() || 'Current_Current';
  const includeGeo = args.include_geographies ?? true;

  const params = new URLSearchParams({ street, benchmark, format: 'json' });
  if (args.city) params.set('city', args.city.trim());
  if (args.state) params.set('state', args.state.trim().toUpperCase());
  if (args.zip) params.set('zip', args.zip.trim());
  if (includeGeo) params.set('vintage', vintage);

  const returnType = includeGeo ? 'geographies' : 'locations';
  const url = `${CENSUS_BASE}/${returnType}/address?${params.toString()}`;
  const data = JSON.parse(await fetchText(url, { cacheTtl: 3600 }));
  const matches = (data?.result?.addressMatches ?? []).map((m: any) => ({
    matched_address: m.matchedAddress ?? null,
    latitude: m.coordinates?.y ?? null,
    longitude: m.coordinates?.x ?? null,
    address_components: m.addressComponents ?? null,
    fips_and_tract: includeGeo ? extractTractBlock(m.geographies ?? {}) : undefined,
  }));

  return {
    summary: `Matched ${matches.length} structured address candidate(s) for "${street}".`,
    match_count: matches.length,
    matches,
    source_url: url,
  };
}
