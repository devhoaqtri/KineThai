# Teacher Template Lab

Run the dev server and open `/teacher-template-lab`. This is a local prototype
for the [teacher publishing plan](teacher-publishing-plan.md), not a teacher
account or publishing endpoint. Drafts persist only in the current browser.
The existing account and community routes remain gated; the lab does not
reactivate them.

The lab has eleven starter types: Kinetic Text, Compare, Correction, Translation
Flip, Slot Spin, Clue Reveal, Fill the Gap, Spelling Build, Listen and Reveal,
Word Family, and Picture Clue. Each occupies one
scene. A complete lesson mixes four to eight scenes. Shorter drafts can still
be saved and tested one scene at a time. Use full-lesson playback to check how
the scenes read and fit in sequence.

## Template Contracts

The [registry](../src/features/teacher-lessons/templates.ts) owns stable IDs,
contract versions, content fields, validation, and samples. A page is
`{ id, template, version, fields }`. Keep old renderers and validators
available when extending an already published contract. Adding a new template
is a code change and deploy, not a database migration, as long as it fits the
existing typed page payload. Teacher permissions, server publish validation,
and public lesson storage are still future work.

## Listening And Images

- **Listen and Reveal** uses an installed English device voice. The transcript
  and optional translation come after playback; if no voice is available, the
  transcript still appears. No draft content is sent to a speech API.
- **Word Family** builds a root and 2–4 distinct related forms in sequence.
  Each form can have a part-of-speech label.
- **Picture Clue** uses the app's existing photo choices. It has an editable
  text clue so the activity still works for readers who cannot see the image.
  Arbitrary URLs and uploads are not accepted in the lab.
