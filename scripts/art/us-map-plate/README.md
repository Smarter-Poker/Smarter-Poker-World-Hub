# The Poker Discovery Map's country

Makes `public/data/us-poker-map.json`, `us-poker-map-near.json` and
`public/images/pnm-redesign/us-map-plate-v1*.webp`. Run only to change them, in an empty folder:

    npm i us-atlas@3 world-atlas@2 topojson-client all-the-cities@3 && pip install numpy scipy pillow shapely

1. The `foreign.json` and `usline.json` extracts come from `world-atlas/countries-10m.json`
   (`topojson.merge` of Canada, Mexico, Cuba and the Bahamas; `topojson.mesh` of the United States).
2. `neighbours.py`, then `borders-and-cities.cjs`, then `paint-plate.py`, with `OUT` set to this repository.

Borders: US Census and Natural Earth (public domain). City names: GeoNames (CC BY 4.0, credited on the map).
