// Tool registry shared by the stdio and Cloudflare Worker entries.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  geocodeAddress,
  geocodeCoordinates,
  getCensusTractBlock,
  getCongressionalDistrict,
  InputError,
  matchStructuredAddress,
  REPO,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.0';

export const META = {
  alias: 'us-census-geocoder-fips',
  metaDescription:
    'Live US Census Bureau Geocoder for street address geocoding, reverse coordinate lookups, State/County FIPS codes, Census tracts, blocks, and Congressional districts over MCP.',
  intro:
    'Live US Census Bureau Geocoder for US street addresses, reverse coordinates, State/County FIPS codes, Census tracts, blocks, and Congressional districts.',
};

export const TOOL_INFO = [
  {
    name: 'geocode_address',
    blurb: 'Geocode a single-line US street address to latitude, longitude, standardized address components, and TIGER/Line ID.',
  },
  {
    name: 'geocode_coordinates',
    blurb: 'Resolve any US latitude and longitude to official Census States, Counties, Tracts, Blocks, and Districts.',
  },
  {
    name: 'get_census_tract_block',
    blurb: 'Extract exact State FIPS, County FIPS, Census Tract, Block Group, and Block GEOID for an address or coordinate.',
  },
  {
    name: 'get_congressional_district',
    blurb: 'Look up the current US Congressional District, State Legislative Districts, and County FIPS for an address or point.',
  },
  {
    name: 'match_structured_address',
    blurb: 'Geocode a structured street, city, state, and ZIP input with optional full Census geography layers.',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream US Census Geocoder API error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => Promise<Record<string, unknown> & { summary: string }>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION });

  server.registerTool(
    'geocode_address',
    {
      title: 'Geocode a US street address',
      description:
        'Geocode a single-line US street address using the official US Census TIGER/Line Geocoder, returning coordinates and standardized components.',
      inputSchema: {
        address: z.string().min(5).describe('Full single-line US address (e.g. "4600 Silver Hill Rd, Washington, DC 20233").'),
        benchmark: z.string().optional().describe('Census benchmark name (default "Public_AR_Current").'),
      },
      annotations: { title: 'Geocode a US street address', ...RO },
    },
    wrap((a: any) => geocodeAddress(fetchText, a))
  );

  server.registerTool(
    'geocode_coordinates',
    {
      title: 'Reverse geocode US coordinates to Census geographies',
      description:
        'Resolve US latitude and longitude coordinates to official Census geographies including State/County FIPS, Census Tract, Block GEOID, and districts.',
      inputSchema: {
        latitude: z.number().min(-90).max(90).describe('Latitude in decimal degrees (e.g. 38.845985).'),
        longitude: z.number().min(-180).max(180).describe('Longitude in decimal degrees (e.g. -76.92744).'),
        benchmark: z.string().optional().describe('Census benchmark (default "Public_AR_Current").'),
        vintage: z.string().optional().describe('Census vintage (default "Current_Current").'),
      },
      annotations: { title: 'Reverse geocode US coordinates to Census geographies', ...RO },
    },
    wrap((a: any) => geocodeCoordinates(fetchText, a))
  );

  server.registerTool(
    'get_census_tract_block',
    {
      title: 'Get Census tract, block, and FIPS codes',
      description:
        'Extract State FIPS, County FIPS, Census Tract, Block Group, and Census Block GEOID from a US street address or latitude/longitude pair.',
      inputSchema: {
        address: z.string().optional().describe('Single-line US address (provide either address or latitude+longitude).'),
        latitude: z.number().min(-90).max(90).optional().describe('Latitude in decimal degrees.'),
        longitude: z.number().min(-180).max(180).optional().describe('Longitude in decimal degrees.'),
        benchmark: z.string().optional().describe('Census benchmark (default "Public_AR_Current").'),
        vintage: z.string().optional().describe('Census vintage (default "Current_Current").'),
      },
      annotations: { title: 'Get Census tract, block, and FIPS codes', ...RO },
    },
    wrap((a: any) => getCensusTractBlock(fetchText, a))
  );

  server.registerTool(
    'get_congressional_district',
    {
      title: 'Get US Congressional and legislative districts',
      description:
        'Look up the current US Congressional District, State Senate District, State House District, and County FIPS for any US address or coordinate.',
      inputSchema: {
        address: z.string().optional().describe('Single-line US address (provide either address or latitude+longitude).'),
        latitude: z.number().min(-90).max(90).optional().describe('Latitude in decimal degrees.'),
        longitude: z.number().min(-180).max(180).optional().describe('Longitude in decimal degrees.'),
        benchmark: z.string().optional().describe('Census benchmark (default "Public_AR_Current").'),
        vintage: z.string().optional().describe('Census vintage (default "Current_Current").'),
      },
      annotations: { title: 'Get US Congressional and legislative districts', ...RO },
    },
    wrap((a: any) => getCongressionalDistrict(fetchText, a))
  );

  server.registerTool(
    'match_structured_address',
    {
      title: 'Match a structured US street address',
      description:
        'Geocode a structured US address with separate street, city, state, and ZIP fields, optionally returning Census FIPS and tract data.',
      inputSchema: {
        street: z.string().min(2).describe('Street address line (e.g. "4600 Silver Hill Rd").'),
        city: z.string().optional().describe('City name (e.g. "Washington").'),
        state: z.string().optional().describe('2-letter US state code (e.g. "DC", "MD").'),
        zip: z.string().optional().describe('5-digit US ZIP code (e.g. "20233").'),
        include_geographies: z.boolean().optional().describe('Include Census FIPS and tract geography data (default true).'),
        benchmark: z.string().optional().describe('Census benchmark (default "Public_AR_Current").'),
        vintage: z.string().optional().describe('Census vintage (default "Current_Current").'),
      },
      annotations: { title: 'Match a structured US street address', ...RO },
    },
    wrap((a: any) => matchStructuredAddress(fetchText, a))
  );

  return server;
}
