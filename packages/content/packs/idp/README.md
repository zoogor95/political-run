# Indonesia presidential pack

Draft numbers for tuning. The owner has confirmed there is no legal issue with the Indonesia board or packs, since they are in no way insulting. A trademark check on party emblems is still needed.

## How the race is counted

Indonesia elects its president and vice president as a ticket, by national popular vote (Law 7/2017 on General Elections; see IFES's 2024 Indonesia elections FAQ). This pack plays that rule, with `rules.count: "popular"`:

- **Votes.** Each province's votes are split by pip share, as seats are on parliamentary maps. A province's weight is its number of House seats (580 in all), which the KPU allots by population, so the board's dots work as before: one dot is about 350,000 voters.
- **Winning outright.** More than half of the votes cast **and** at least 20% of the vote in 20 or more of the 38 provinces (`spreadPct: 20`, `spreadRegions: 20`). Votes cast are the votes of provinces where anyone campaigned.
- **Runoff.** Otherwise every ticket outside the top two is eliminated at once and the top two go on campaigning. With only two tickets, both go on. At the runoff's count the higher share of the vote wins; the spread rule no longer applies. Ties go to more pips, then more money spent, then the earlier seat, as on the US map.
- **Not modelled:** the nomination threshold (20% of House seats), party coalitions behind a ticket, and the regional head elections.

## Running mates

Picked on turn 5, as on the US map, from every candidate except yourself and your opponents' candidates; a running mate adds 20% of their bonuses and penalties.

## Board, provinces, groups and candidates

The same as the House map (`packs/id`): the 38-province board (`maps/id.json`), the provinces' voters and call order, the nine place groups and five kinds-of-voter groups, and the same sixteen politicians with the same ids, so one list is reviewed for both maps and drawings are shared. The list is provisional and is shown to the owner before it is final. Portraits use the fallback until the owner supplies drawings.

## Money

Rupiah ("Rp"), at the House map's scale, and meter rules from the House map (15 steps, contention at 3, costs growing 1.1x a step): finer steps suit a share count and make 20% a real target. See "Balance" for the tuning.

## Balance

See `docs/balance/idp.md`.
