# MemoryList

The entries of the same week in earlier years. See decision 00013.

Project component. Lives in `@/components/app/MemoryList.vue`. Props: `years` from `memoriesOf` of `@/lib/weeks`, `headings` (`years` or `dates`).

- The heading is "Memories". Each year is a group with a `kicker` heading.
- On the home, the groups are "A year ago this week" and "3 years ago this week". On a digest page, they are the dates of the week in that year, such as "16–22 November 2025".
- Each memory is an `EntryCard` with `variant="row"`. A memory with the month and the day of today has the tag "On this day" with the `accent` fill.
- At most three years show, the nearest first. Each year has at most two memories.
- Without memories, the section is not there.
