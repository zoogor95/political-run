# Boundary data

`india-states.geojson`: the state outlines for the India board, one feature per state or union territory with an assembly (31 states plus Ladakh).

Made from the constituency outlines of the Indian Assembly Election Map (https://garudadevdataservices.github.io/indian_mlas/, its `map_data` module): 4,164 assembly constituencies, merged per state with topojson (Ladakh is the four constituencies the source lists without a name under Jammu and Kashmir), simplified, and written with the ring direction d3-geo expects.

- This is **not** an official Survey of India outline. It covers only the areas that have assembly constituencies, so territory India claims beyond them is not drawn.
- The source's licence is not stated on its site. The owner has confirmed that using this file raises no legal issue.
- Chandigarh, Lakshadweep, the Andaman and Nicobar Islands and Dadra and Nagar Haveli and Daman and Diu have no assembly outline here and come from Natural Earth (see `build.ts`).

## Indonesia

The Indonesia board needs no file here: `pnpm maps` downloads the BPS regency outlines (geoBoundaries IDN ADM2, simplified, pinned by commit and sha256 in `src/sources.ts`) and dissolves them into the 38 provinces (`src/indonesia.ts`).

- Licence: CC BY 3.0 IGO, which asks for a credit. The credit line, on the board, the maps README and the Terms page: "Indonesia's regency outlines: BPS, WFP and OCHA ROAP, via geoBoundaries (CC BY 3.0 IGO)."
- Each regency is placed in a province by a point inside it, tested against Natural Earth's provinces (public domain). Natural Earth predates North Kalimantan (2012) and the Papua split (2022), so those regencies are listed by name, as are two that the coarser Natural Earth borders misplace (Kepulauan Seribu and Kota Bekasi). Five polygons in the file are lakes, a forest and reservoirs, not regencies, and are dropped.
- The geoBoundaries province file (ADM1) is **not** used: it comes from OpenStreetMap under the ODbL, a share-alike licence, and still shows 34 provinces.
