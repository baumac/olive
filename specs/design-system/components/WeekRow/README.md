# WeekRow

One week of the archive at `/weeks`. See decision 00013.

Project component. Lives in `@/components/app/WeekRow.vue`, because it links to the week. Props: `summary` (the week and its entries), `inProgress`.

- A `card` row with `radius-xl`, like the `row` form of `EntryCard`. The whole row is one link to the week.
- A 64px thumbnail of the photo of the lead, or the icon of its kind on `accent`.
- The title is "Week of 16 November 2026". Below it are the counts, such as "14 entries from 6 people", and the headline of the lead.
- The current week has the tag "In progress". Its counts end with "so far".
- A row has no score.
