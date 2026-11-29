# NewOnTheTable

The restaurants, recipes, and pantry items that users added in the week. See decision 00013.

Project component. Lives in `@/components/app/NewOnTheTable.vue`. Props: `subjects` (the subjects with their kind, the newest first).

- The heading is "New on the table".
- Each subject is a chip with the icon of the kind and the `accent` fill. The chip links to the subject. It is at least 44px high.
- More than six subjects show six chips and the text "and 2 more".
- A subject without reviews is also there.
