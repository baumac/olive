# TopScores

The best entry of each kind after the lead, as one card like a menu. See decision 00013.

Project component. Lives in `@/components/app/TopScores.vue`. Props: `tops` from `topScoresOf` of `@/lib/weeks`.

- A `card` with `radius-2xl` and the heading "Top scores".
- Each kind has one `ScoreLine`: the kind as a `kicker` ("Ate out", "Cooked", "Tasted"), the subject in the serif as a link, a dotted leader, and the main score.
- The reviewer and the title of the entry are `small` text below the line. The title links to the review.
- The order is "Ate out", "Cooked", and "Tasted". A kind without an entry is not there.
- The lines have no rank numbers. Rank numbers make the digest a leaderboard.
