# India pack

Draft numbers for tuning. The owner has confirmed there is no legal issue with the India board or pack (the map outline, its source data and the real politicians). A trademark check on party emblems is still needed.

## Seats

- **General seats (543):** the Lok Sabha's 543 constituencies by state and union territory: Uttar Pradesh 80, Maharashtra 48, West Bengal 42, Bihar 40, Tamil Nadu 39, Madhya Pradesh 29, Karnataka 28, Gujarat 26, Andhra Pradesh 25, Rajasthan 25, Odisha 21, Kerala 20, Telangana 17, Assam 14, Jharkhand 14, Punjab 13, Chhattisgarh 11, Haryana 10, Delhi 7, Jammu and Kashmir 5, Uttarakhand 5, Himachal Pradesh 4, and 1 to 2 for each of the rest. Each state or union territory is one region, so 36 regions.
- **Majority:** 272 of 543. Government formation works as in the other parliamentary packs: the largest party leads, and the next largest join until a majority is reached.
- **No reserved seats** are modelled (the 131 seats set aside for Scheduled Castes and Tribes are counted in their states).

## Voters

About 969 million registered voters (the 2024 electorate, rounded), spread across the regions by seats. These are estimates, not state rolls: a state's real electorate per seat differs.

## Money

Amounts are in rupees: base income ₹5.4M a turn for two players, cut 15% for each extra player like every pack. A state's first step costs about ₹160K plus ₹14K per seat. Group incomes and national group costs are drafts, tuned with the balance simulator (`docs/balance/in.md`).

## Groups

State groups are places: the Northern states, the Hindi heartland, the Western states, the Southern states, the Eastern states, the North East and the Ganga plain. National groups are kinds of voter by where they live, what they do or their age: urban voters, farmers, young voters, women voters, business owners, and factory and gig workers. There are deliberately no groups by caste or religion.

## Candidates

Sixteen real politicians with bonuses and penalties from public facts (the seat they hold or held, the state they govern or governed, their party's 2024 results by region), never from opinion. Notes are short and factual.

## Board

`packages/content/maps/in.json`: state outlines dissolved from the assembly-constituency outlines of the Indian Assembly Election Map (`packages/mapbuild/data/`), plus Natural Earth for Chandigarh, Lakshadweep, the Andaman and Nicobar Islands and Dadra and Nagar Haveli and Daman and Diu. It is **not** the Survey of India's official outline: territory India claims beyond the areas its assembly constituencies cover is not drawn. The owner has confirmed this raises no legal issue; replace it with the official outline if one is ever supplied.
