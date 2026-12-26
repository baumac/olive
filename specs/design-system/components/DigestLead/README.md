# DigestLead

The first story of a weekly digest. It is a subject that two or more people reviewed in the week, or the best entry of the week. See decision 00013.

Project component. Lives in `@/components/app/DigestLead.vue`, because it links to the subject and the reviews. Props: `lead` from `leadOf` of `@/lib/weeks`.

- The photo of the lead at full width, 224px high on a phone and 288px from `sm`, with `radius-2xl`. The `md` `ScoreStamp` sits on it. Without a photo, `CoverPhoto` shows the icon on `muted`.
- The stamp of a shared lead shows the average main score of its entries, with one decimal.
- The kicker is the subject with the icon of the kind. A shared lead adds the count: "Luigi's Trattoria · 2 visits".
- The heading is the headline, such as "Priya and Marco both went to Luigi's Trattoria" or "Ana tasted Comté 24 months". It links to the subject.
- Below it, each entry of the lead is one `ScoreLine`: the reviewer, the title as a link to the review, a dotted leader, and the main score.
- A double rule in `foreground` (`ol-rule-double`) starts the digest on the home, like the masthead of a newspaper.
