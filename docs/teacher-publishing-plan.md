# Teacher publishing experiment

**Status:** Design only. Target branch: `feature/collocation-pilot`. No migration
or rollout is part of this plan.

The sample reader preview is available at `/feed/beta` on an
English-host build. It mixes the regular word stream with a finite set of
shuffled mock lessons. Only mock teacher content ships with the preview;
the regular feed, accounts and publishing are not changed. The preview and
sample profile are not listed in the sitemap.

## Product Boundaries

Teachers are approved contributors, not a separate sign-in system. A teacher
keeps their normal account and can still learn. Staff grant the teacher role
and assign **one target language**. Every lesson by that teacher belongs to that
language. The assigned language and public badge are not editable profile
fields. Start with invited English teachers in a sandbox, while testing
isolation with at least one non-English teacher.

Readers can browse a teacher's published lessons, share an individual lesson,
and discover lessons at random or within their chosen difficulty. A lesson has
**four to eight playable scenes**. Teachers choose predefined animation types and
edit the content fields for each page; they cannot supply animation code.

## What Stays In Place

- Supabase Auth and `profiles` still identify an account. Community posts and
  their existing composer stay separate. Do not store lessons as community
  `canvas_html`.
- The public vocabulary catalog still reads the compiled decks through
  [catalog.server.ts](../src/features/vocabulary/api/catalog.server.ts). No
  compiled deck migration, no change to the default word feed, and no loading
  teacher drafts into its catalog.
- Reuse the [studio's page editor and preview patterns](../src/features/create-studio),
  the vocabulary reader's navigation and sizing, and existing pause/replay
  primitives. A teacher lesson is not a vocabulary word, so it does not advance
  word-level progress or enter the vocabulary recall queue. Its own engagement
  and progress can follow after publishing is proven.
- Public language selection uses [the existing Host resolver](../src/features/vocabulary/lib/target-language.ts).
  Never use Host or a client-supplied locale to authorize a write.

## Proposed Data Model

| Entity | Purpose | Invariants |
| --- | --- | --- |
| `teacher_accounts` | Staff-managed capability for a real human profile | `profile_id` primary key; one supported `target_locale`; approved, suspended, or revoked; audit who granted or removed access |
| `teacher_profiles` | Public information for the teacher page | One row per teacher; short teaching bio and existing profile display name/avatar; project only public fields, never auth IDs, email, or approval notes |
| `lessons` | Stable identity, public slug, ownership and publication pointers | Fixed teacher and locale, enforced by a composite reference to the assignment; stable URL on rename; pointers may only reference versions of this lesson |
| `lesson_versions` | A draft or immutable published revision | Title, description, validated difficulty, template contract version, ordered pages, timestamps; teacher can edit own draft only; a published version is never mutated |
| `teacher_audit_events` | Record sensitive role and publishing actions | Staff-only audit access; server records grants, suspensions, publishes, and unpublishes |

For the page payload, use a bounded JSON array on the version. One lesson is
edited, validated, and published as a document; the profile and feed don't
query individual pages. Each page has a stable ID, a template ID and version,
and typed content fields. The database checks the array shape and a maximum of
eight scenes. Drafts may have fewer than four scenes; publishing checks the
four-to-eight range, each template payload, and the maximum payload size.
Reordering updates one draft, not a series of writes that could leave a
half-saved lesson.

Difficulty belongs to a version and has to match that language's existing
proficiency scheme. MVP English uses A1–C2. Do not pretend HSK, JLPT, or TOPIK
are CEFR values; map each to that site's existing filters when the language
opens. Index published listing metadata by locale/level and by
teacher/publication time. Keep the entire lesson payload out of the
randomization index; fetch versions only for the current page of results.

## Permissions And Publishing

- **Staff:** grant or rescind the capability and assign the language. No
  self-service role changes, no approvals from local demo accounts or bot
  identities, and no in-place language changes for the same teaching identity
  in MVP. Verify eligibility from the database on every teacher write.
- **Approved teacher:** create and edit only their own drafts, publish a
  validated revision, duplicate a lesson into a new draft, unpublish, and
  archive. A second draft does not change what readers see. Save with an
  expected version to detect concurrent edits; publish transactionally and
  make retries idempotent.
- **Learner or anonymous reader:** read only approved public teacher cards and
  the current published revision. A draft UUID, a guessed slug, a changed
  Host, or the community API must not widen these permissions.
- **Suspension, revocation or unpublish:** remove the lesson from feeds,
  profiles, and direct links immediately on the next server read. Keep
  prior revisions privately for recovery and invalidate listing snapshots.
  Do not recycle old slugs. Reserve destructive deletion for explicit retention
  and account-deletion policies.

Enforce ownership and visibility with database row-level security and minimal
grants. Use the authenticated session for teacher writes and reserve privileged
credentials for server-side admin tasks. Draft and admin responses are private
and not cacheable; public detail reads must recheck availability rather than
trust a cached feed insert. See [Supabase's RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security)
and [PostgreSQL's constraints guidance](https://www.postgresql.org/docs/current/ddl-constraints.html).

## Teacher Studio

1. Open **My lessons**, with Drafts and Published views and row actions for
   edit, duplicate, preview, publish, and unpublish. Show save state and retain
   retryable draft edits on a failed save.
2. Create a lesson with a title and difficulty. The assigned language is shown
   but locked. Open on a 9:16 preview and an ordered page list, with the active
   page's content fields below. One page is enough to start.
3. Add a page from an animation picker with working thumbnails. Edit content
   without losing the page when choosing a compatible template. For an
   incompatible change, preview what carries over before replacing it.
4. Tap a page to preview it; reorder or duplicate in the list, undo removal,
   and disable Add/Duplicate at 7. Provide button alternatives to drag actions
   and keep draft previews usable with reduced motion. Text should be readable
   while typing; preview playback requires an explicit play or template choice.
5. **Review and publish** shows the actual rendered order and field-specific
   problems. Validate text fit for a narrow phone, required fields, and total
   page count. Do not silently paginate one authored page into two or shrink
   it to unreadable text: ask the teacher to shorten or split within the limit.
   Publish returns the share link; subsequent edits start a private revision.

| Starter template | Teacher edits | Playback |
| --- | --- | --- |
| Kinetic text | Text, optional emphasis, palette/preset | Word or phrase entrance |
| Compare | Two phrases, optional short note | A clear before/after or contrast |
| Translation reveal | Target sentence and natural Vietnamese rendering | Pausable bilingual flip, with a reduced-motion fade |
| Mark a correction | Original phrase, marked span, fix, explanation | Only the selected correction on that page |

Each template produces exactly **one** playable page; a multi-edit proofreader
lesson builds its pages explicitly in the editor. Store only allowlisted
template IDs and validated field values. No arbitrary HTML, scripts, remote
embeds, or uploads in pilot. Version the template contract so an animation
update does not silently break published lessons.

## Discovery And Profiles

- **Pilot feed:** a Teacher Lessons choice in the existing settings or discovery
  surface. Without a level filter, shuffle within the visited language. With a
  filter, shuffle only matching lessons. An empty result explains the available
  levels; don't silently substitute another language or difficulty. The default
  vocabulary feed continues unchanged. A later experiment can mix lessons into
  eligible feeds at a controlled frequency, with an easy off switch.
- **Stable randomness:** the server freezes a small published eligibility index
  for a locale and filter, shuffles it with a per-stream seed, and pages the
  result with signed cursors. One lesson per cycle until the pool is exhausted;
  avoid consecutive cards from one teacher when alternatives exist. Don't
  call `ORDER BY random()` on every page. Changes to the public pool invalidate
  the index. Skip unavailable rows, preserve the visible card, and refill
  without silently reordering the active stream. Track fill failures and
  exposure per teacher before tuning weights.
- **Teacher profile:** a public, canonical URL on the assigned language's host
  with display name, avatar, teaching language, short bio, and a paginated
  newest-first lesson list. Add a level filter when there is enough content.
  Every teacher lesson links back to its profile. Reuse existing profile styling,
  but do not make a learner sign in for the legacy authenticated profile route.
  Public metadata uses `sitePageHead`; hidden locales remain unavailable to
  public readers. Cross-host links never pass or embed session tokens.
- **Lesson URL:** stable per lesson, opens the full player from page one.
  The same URL follows a newer approved version, but returns unavailable when
  unpublished. A private preview uses authenticated ownership checks rather
  than the public link. Add a report action and staff takedown before opening
  invitations more widely.

## Delivery And Acceptance

| Phase | Work | Exit test |
| --- | --- | --- |
| 1. Local vertical slice | Create schema and permission tests; invite sandbox teachers; publish one text-only lesson | Anonymous reads published but not draft; learner cannot publish; teacher cannot impersonate or change language; eight pages are rejected server-side |
| 2. Authoring beta | Add preview, page picker, autosave, revisions, publication and owner management | A teacher can create, reorder, preview, publish, edit, and unpublish on a phone; failed saves recover; a draft edit never replaces a public version |
| 3. Reader pilot | Public profile and lesson links, randomized or level-filtered teacher feed, reporting | No cross-language exposure, no duplicates within a seeded cycle, no public draft leaks, unpublish works on both profiles and deep links |
| 4. Evaluate | Check publish completion, lesson completion, reports, mobile fit, feed speed and author diversity | Decide whether to expand locales or blend into the main feed based on pilot feedback |

Add schema and RLS tests on a disposable Supabase environment before touching the
linked project. Run browser flows against both a learner and two differently
scoped teachers; include keyboard navigation and narrow mobile viewports.
Ship behind a pilot flag that can hide discovery and disable publishing without
deleting drafts. No production migration until the experiment is approved.

**Recommended first slice:** one invited teacher, one text template, one draft,
one publish, one public profile and playable link. Confirm that loop and the
permission boundaries before polishing the full template library or mixing
lessons into the default feed.
