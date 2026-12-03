# us-census-geocoder-fips-mcp

Live US Census Bureau Geocoder for US street address geocoding, coordinate reverse lookup, State and County FIPS codes, Census tracts and blocks, and Congressional districts over Model Context Protocol (MCP). Tax compliance teams, underwriters, and GIS analysts can enrich US addresses with official TIGER/Line geographies using zero API keys and zero sign-up. It connects right away.

## Hosted endpoint

Point any Streamable HTTP MCP client at the free hosted Cloudflare Worker endpoint.

```text
https://us-census-geocoder-fips-mcp.lipmichal.workers.dev/mcp
```

## Available tools

| Tool | Purpose |
| --- | --- |
| `geocode_address` | Geocode a single-line US street address to latitude, longitude, standardized address components, and TIGER/Line ID |
| `geocode_coordinates` | Resolve any US latitude and longitude to official Census States, Counties, Tracts, Blocks, and Districts |
| `get_census_tract_block` | Extract exact State FIPS, County FIPS, Census Tract, Block Group, and Block GEOID for an address or coordinate |
| `get_congressional_district` | Look up the current US Congressional District, State Legislative Districts, and County FIPS for an address or point |
| `match_structured_address` | Geocode a structured street, city, state, and ZIP input with optional full Census geography layers |

## Client configuration

Add the remote URL to Claude Desktop, Cursor, or VS Code MCP settings.

```json
{
  "mcpServers": {
    "us-census-geocoder-fips": {
      "url": "https://us-census-geocoder-fips-mcp.lipmichal.workers.dev/mcp"
    }
  }
}
```

## Run locally over stdio

You can also run the server locally on Node 20 or newer over stdio.

```bash
npm install
npm run build
npm start
```

## Compliance and reliability

Every upstream request queries `geocoding.geo.census.gov/geocoder/` with a polite `User-Agent` header (`mcpstamp-census/1.0 (hello@mcpstamp.com)`) and automatic retry on transient network or 5xx errors. Cloudflare edge caching applies only to HTTP 2xx responses, so upstream faults don't linger in cache. All five tools declare read-only, non-destructive, idempotent, open-world annotations, and the Worker negotiates protocol version `2026-07-28` down to the SDK version cleanly.

## More MCP Servers and Readiness Check

This server belongs to the public MCP directory maintained by MCPStamp and Zovo.

- [Free live-data MCP directory](https://www.mcpstamp.com/free-servers/) with hosted keyless endpoints and client setup guides.
- [Free MCP readiness checker](https://www.mcpstamp.com/check/) to score any MCP server for Claude, ChatGPT, and registry submission.
- [MCP Readiness Audit ($490)](https://www.mcpstamp.com/services/#audit) for teams shipping a production server who want a hands-on security, schema, and store review.
- [Zovo Pro MCP Bundle ($39 one-time)](https://mcp.zovo.one/buy/bundle?src=gh.us-census-geocoder-fips-mcp) with hosted commercial servers and priority endpoints.
