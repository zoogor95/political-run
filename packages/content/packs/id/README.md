# Indonesia pack

Draft numbers for tuning. The owner has confirmed there is no legal issue with the Indonesia board or pack, since it is in no way insulting. A trademark check on party emblems is still needed.

## Seats

- **House of Representatives (DPR), 580 seats:** the KPU's 2024 allocation by province: West Java 91, East Java 87, Central Java 77, North Sumatra 30, South Sulawesi 24, Banten 22, Jakarta 21, Lampung 20, South Sumatra 17, West Sumatra 14, Aceh 13, Riau 13, East Nusa Tenggara 13, West Kalimantan 12, West Nusa Tenggara 11, South Kalimantan 11, Bali 9, and 3 to 8 for each of the rest. Each province is one region, so 38 regions.
- **Majority:** 291 of 580. Government formation works as in the other parliamentary packs: the largest party leads, and the next largest join until a majority is reached.
- **Not modelled:** the party-list system, open lists and the 4% national threshold. Seats come from the game's meters, as in every pack.

## Voters

About 204 million voters (the 2024 electorate, rounded), spread across the provinces by seats. These are estimates, not provincial rolls.

## Money

Amounts are in rupiah ("Rp") at the same scale as the other packs, so the game shows them in millions: base income Rp 5.4M a turn for two players, cut 15% for each extra player like every pack. A province's first step costs Rp 120K plus Rp 15K per seat. A place group pays Rp 200K plus Rp 22K per seat it covers each turn, so the small groups (Maluku, Papua) pay little; each kind-of-voter group pays Rp 1.35M. Custom candidates pay 5 points per 5% bonus on a kind-of-voter group, and a penalty gives back a fifth of a step's price, because Java is one big group that a custom build could otherwise drop for free points. All of it was tuned with the balance simulator (`docs/balance/id.md`): with the gate's seed, the closest strategy wins 58.7% of its duels, under the 60% limit.

## Groups

State groups are places: Northern Sumatra, Southern Sumatra, Jakarta, Banten and West Java, Central and East Java, Bali and Nusa Tenggara, Kalimantan, Sulawesi, Maluku and Papua. National groups are kinds of voter by where they live, what they do, their age or sex: city voters, farmers and fishers, young voters, women voters, and factory and gig workers. There are deliberately no groups by religion or ethnicity.

## Candidates

Sixteen real politicians with bonuses and penalties from public facts (the office they hold or held, the province they govern or governed, their party's or ticket's 2024 results by region), never from opinion. Notes are short and factual. The list is provisional and is shown to the owner before it is final; candidate ids are also the portrait drawing names, so they stay stable once chosen. Gibran Rakabuming Raka, Anies Baswedan and Khofifah Indar Parawansa are listed as independents because none of them holds a party card today.

Portraits use the fallback until the owner supplies drawings (`DRAWINGS_TO_COME` in `apps/web/src/game/portrait.test.ts`).

## Board

`packages/content/maps/id.json`: province outlines dissolved from the BPS regency outlines (geoBoundaries IDN ADM2, CC BY 3.0 IGO), with North Kalimantan and the six Papua provinces on today's borders. Java is drawn larger than its real size so its 306 seats can be read, and the seas between the island groups are narrower than they are; the islands keep their shapes. See `packages/mapbuild/src/indonesia.ts`.
