# Boundary data

`india-states.geojson`: the state outlines for the India board, one feature per state or union territory with an assembly (31 states plus Ladakh).

Made from the constituency outlines of the Indian Assembly Election Map (https://garudadevdataservices.github.io/indian_mlas/, its `map_data` module): 4,164 assembly constituencies, merged per state with topojson (Ladakh is the four constituencies the source lists without a name under Jammu and Kashmir), simplified, and written with the ring direction d3-geo expects.

- This is **not** an official Survey of India outline. It covers only the areas that have assembly constituencies, so territory India claims beyond them is not drawn.
- The source's licence is not stated on its site. The owner has confirmed that using this file raises no legal issue.
- Chandigarh, Lakshadweep, the Andaman and Nicobar Islands and Dadra and Nagar Haveli and Daman and Diu have no assembly outline here and come from Natural Earth (see `build.ts`).
