import { describe, expect, it } from 'vitest';
import {
  geocodeAddress,
  geocodeCoordinates,
  getCensusTractBlock,
  getCongressionalDistrict,
  InputError,
  matchStructuredAddress,
} from '../src/core.js';
import { normalizeProtocolVersion } from '../src/worker.js';
import { TOOL_INFO } from '../src/tools.js';
import type { FetchText } from '../src/types.js';

const GEOGRAPHIES = {
  States: [{ NAME: 'Maryland', STUSAB: 'MD', STATE: '24', GEOID: '24' }],
  Counties: [{ NAME: "Prince George's County", STATE: '24', COUNTY: '033', GEOID: '24033' }],
  'Census Tracts': [{ TRACT: '802405', GEOID: '24033802405', STATE: '24', COUNTY: '033' }],
  '2020 Census Blocks': [{ STATE: '24', COUNTY: '033', TRACT: '802405', BLKGRP: '2', BLOCK: '2001', GEOID: '240338024052001' }],
  '119th Congressional Districts': [{ NAME: 'Congressional District 4', GEOID: '2404' }],
  '2024 State Legislative Districts - Upper': [{ NAME: 'State Senate District 25' }],
  '2024 State Legislative Districts - Lower': [{ NAME: 'State Legislative District 25' }],
};

const LOCATION_MATCH_JSON = JSON.stringify({
  result: {
    addressMatches: [
      {
        matchedAddress: '4600 SILVER HILL RD, WASHINGTON, DC, 20233',
        coordinates: { x: -76.928366, y: 38.845056 },
        tigerLine: { tigerLineId: '657091557', side: 'L' },
        addressComponents: { zip: '20233', streetName: 'SILVER HILL', state: 'DC', city: 'WASHINGTON' },
      },
    ],
  },
});

const GEO_MATCH_JSON = JSON.stringify({
  result: {
    addressMatches: [
      {
        matchedAddress: '4600 SILVER HILL RD, WASHINGTON, DC, 20233',
        coordinates: { x: -76.928366, y: 38.845056 },
        addressComponents: { zip: '20233', state: 'DC', city: 'WASHINGTON' },
        geographies: GEOGRAPHIES,
      },
    ],
  },
});

const COORD_GEO_JSON = JSON.stringify({
  result: {
    geographies: GEOGRAPHIES,
  },
});

const mockFetch: FetchText = async (url) => {
  if (url.includes('/locations/onelineaddress')) return LOCATION_MATCH_JSON;
  if (url.includes('/geographies/coordinates')) return COORD_GEO_JSON;
  if (url.includes('/geographies/onelineaddress')) return GEO_MATCH_JSON;
  if (url.includes('/geographies/address')) return GEO_MATCH_JSON;
  if (url.includes('/locations/address')) return LOCATION_MATCH_JSON;
  throw new Error(`Unexpected URL: ${url}`);
};

describe('us-census-geocoder-fips-mcp', () => {
  it('registers all 5 expected tools', () => {
    expect(TOOL_INFO.map((t) => t.name)).toEqual([
      'geocode_address',
      'geocode_coordinates',
      'get_census_tract_block',
      'get_congressional_district',
      'match_structured_address',
    ]);
  });

  it('geocodeAddress returns matched coordinates and TIGER ID', async () => {
    const res = await geocodeAddress(mockFetch, { address: '4600 Silver Hill Rd, Washington, DC 20233' });
    expect(res.match_count).toBe(1);
    expect(res.matches[0].latitude).toBeCloseTo(38.845056);
    expect(res.matches[0].tiger_line_id).toBe('657091557');
  });

  it('geocodeAddress rejects too-short address', async () => {
    await expect(geocodeAddress(mockFetch, { address: '123' })).rejects.toThrow(InputError);
  });

  it('geocodeCoordinates resolves FIPS, tract, and districts', async () => {
    const res = await geocodeCoordinates(mockFetch, { latitude: 38.845985, longitude: -76.92744 });
    expect(res.fips_and_tract.state_fips).toBe('24');
    expect(res.fips_and_tract.county_geoid).toBe('24033');
    expect(res.fips_and_tract.block_geoid).toBe('240338024052001');
    expect(res.districts.congressional_district_name).toBe('Congressional District 4');
  });

  it('geocodeCoordinates rejects invalid latitude', async () => {
    await expect(geocodeCoordinates(mockFetch, { latitude: 95, longitude: -76 })).rejects.toThrow(InputError);
  });

  it('getCensusTractBlock works by address', async () => {
    const res = await getCensusTractBlock(mockFetch, { address: '4600 Silver Hill Rd, Washington, DC 20233' });
    expect(res.tract_block?.tract_code).toBe('802405');
    expect(res.tract_block?.block_code).toBe('2001');
  });

  it('getCensusTractBlock works by coordinates', async () => {
    const res = await getCensusTractBlock(mockFetch, { latitude: 38.845985, longitude: -76.92744 });
    expect(res.tract_block?.state_abbr).toBe('MD');
  });

  it('getCensusTractBlock requires address or coordinates', async () => {
    await expect(getCensusTractBlock(mockFetch, {})).rejects.toThrow(InputError);
  });

  it('getCongressionalDistrict resolves congressional and state legislative districts', async () => {
    const res = await getCongressionalDistrict(mockFetch, { address: '4600 Silver Hill Rd, Washington, DC 20233' });
    expect(res.districts?.congressional_district_geoid).toBe('2404');
    expect(res.districts?.state_senate_district).toBe('State Senate District 25');
  });

  it('matchStructuredAddress matches street + zip with geographies', async () => {
    const res = await matchStructuredAddress(mockFetch, { street: '4600 Silver Hill Rd', zip: '20233' });
    expect(res.match_count).toBe(1);
    expect(res.matches[0].fips_and_tract?.county_fips).toBe('033');
  });

  it('matchStructuredAddress rejects missing city/state and zip', async () => {
    await expect(matchStructuredAddress(mockFetch, { street: '4600 Silver Hill Rd' })).rejects.toThrow(InputError);
  });

  it('normalizeProtocolVersion clamps 2026-07-28 to SDK version', () => {
    const req = new Request('https://example.com/mcp', {
      method: 'POST',
      headers: { 'mcp-protocol-version': '2026-07-28' },
    });
    const norm = normalizeProtocolVersion(req);
    expect(norm.headers.get('mcp-protocol-version')).not.toBe('2026-07-28');
  });
});
