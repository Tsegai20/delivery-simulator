# Notices for material that comes with this project

The licence of the project's own code is not set yet. The items below keep their own licences.

## Programs

| File | What | Licence |
|---|---|---|
| `lib/three.min.js` | three.js r147, Copyright 2010-2022 Three.js Authors | MIT |
| `lib/jspdf.umd.min.js` | jsPDF, Copyright (c) 2010-2021 James Hall and contributors. The file also holds smaller parts by other authors, named in its comments | MIT, and the terms in the file's comments |

MIT licence text for both:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Data in the folder

| File | Source | Licence |
|---|---|---|
| `maps/baltimore.json`, `maps/apalachicola.json`, `tools/fsu.osm` | © OpenStreetMap contributors, https://www.openstreetmap.org/copyright | Open Database License (ODbL) 1.0. Changed versions of this data must be shared under the same licence |
| `maps/apalachicola_heights.json` | US Geological Survey, 3D Elevation Program | US public domain |
| `maps/apalachicola.jpg` | USGS and USDA, The National Map: Orthoimagery | US public domain |
| `data/towns.txt` | GeoNames, https://www.geonames.org (shortened) | Creative Commons Attribution 4.0 |
| `data/lines.json` | Natural Earth; US Census Bureau (states and counties) | Public domain |
| `data/scenarios*.json`, `flights.json` | Made for this project. The scenarios use street names and places from OpenStreetMap | As above for the map data in them |

## Pictures

Most textures were drawn for this project. The others are CC0 1.0 (public domain) from Poly Haven and ambientCG. `tex/README.txt`, `tex/drone/README.txt` and `tex/ruin/README.txt` name each one.

## Data fetched when a person chooses an own region

| What | Service | Credit |
|---|---|---|
| Streets and buildings | Overpass server of Private.coffee | © OpenStreetMap contributors, ODbL 1.0 |
| Address search | Nominatim, OpenStreetMap Foundation | © OpenStreetMap contributors, ODbL 1.0 |
| Heights and aerial photo in the US | The National Map | USGS 3D Elevation Program; USGS and USDA orthoimagery |
| Heights elsewhere | Terrain Tiles on AWS, by Mapzen and Tilezen | See the list below |

Terrain Tiles combine many sources. The full wording is at https://github.com/tilezen/joerd/blob/master/docs/attribution.md. In short:

- ArcticDEM: made from DigitalGlobe, Inc., imagery, funded by the US National Science Foundation
- Australia: Geoscience Australia
- Austria: Digitales Geländemodell (DGM) Österreich
- Canada: Open Government Licence, Canada
- Europe: EU-DEM, made with Copernicus data
- World: ETOPO1, US National Oceanic and Atmospheric Administration
- Mexico: INEGI, Continental relief
- New Zealand: Land Information New Zealand
- Norway: Kartverket
- United Kingdom: Environment Agency
- United States and world: 3DEP, GMTED2010 and SRTM, courtesy of the US Geological Survey
