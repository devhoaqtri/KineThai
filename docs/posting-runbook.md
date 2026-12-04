# Posting runbook: the todo, every edge case, and its fix

Read this before any posting work. "Check the posting", a failed-job notification, a missing post,
or a change to the pipeline all start here. It is the operator's manual. It covers what to check,
in what order, what can go wrong and what fixed it each time. As of 2026-12-05.

Background on how it is built: [posting-pipeline-handoff.md](posting-pipeline-handoff.md)
(architecture; its schedule and draft sections are out of date, so trust this file where they
differ), [meta-publishing.md](meta-publishing.md), [youtube-publishing.md](youtube-publishing.md),
[vps-posting-move.md](vps-posting-move.md) (a plan; nothing built), and the header comments of
`scripts/tiktok.ts`, `scripts/tiktok-auto.ts` and `scripts/post-to-tiktok.ts`.

---

## 0. Ground rules (never break these)

1. **Nothing waits on the owner.** Never ask them to choose or accept. Pick the default, act and
   report. What only they can physically do goes to them as a task, not a question: sign-ins,
   `sudo pmset`, YouTube Studio under their Google account, and deleting a live post.
2. **Accounts:**
   - Facebook is the Page **Anh.ChayLá** (1850058198626898), never the restaurant Page.
   - Instagram is **anh.chayla** (17841441424999220), never the personal @phdong12.
   - YouTube is the **Anh.ChayLá** channel (UC8Sy1JlzVMRH7IjLJTi3lBA), never "Do Phuong Dong".
   - Threads is **@anh.chayla**. TikTok is the account signed in on the TikTokPoster emulator.
3. **B1 and harder only** (`MIN_POST_LEVEL`, `isPostLevel`). A1/A2 words never go out anywhere.
4. **No word goes out twice.** `scripts/data/exported-words.json` lists every word ever exported:
   - `plan` and `swap` skip listed words, and `render` refuses one.
   - A post made by hand gets recorded with `npm run tiktok -- exported add <code> --where tiktok --ref <link>`.
5. **What goes out on each platform:**

   | Platform | Format |
   |---|---|
   | Instagram | a carousel of still pages, never the video |
   | Threads | a carousel |
   | Facebook | a Reel |
   | YouTube | a Short |
   | TikTok | the clip, posted directly with no drafts |

6. **Captions never name the word.**
   - TikTok and YouTube keep the full caption.
   - Facebook, Instagram and Threads carry only "Học thêm mỗi ngày tại <site>/w/<code>" plus tags (and the CC BY credit on Facebook).
   - The duplicate guard finds a live post by that link, "Từ số N/365" or the rotated tag set. Never strip all three from a caption.
7. **Catch-up posting goes 2 h apart.** Never send a burst; see recipe R3. Scheduled posts at their own times are fine.
8. **TikTokPoster emulator:**
   - Never boot it from a snapshot (that once erased 8 drafts).
   - Leave it running when you are done. Shut it down only when asked, and only with `adb emu kill`.
9. **Never kill a running posting job** (the permission classifier refuses it anyway). A slow run finishes on its own, so wait for it.
10. **Never edit `src/` in the render tree while a recording runs.** Renders run in
    `~/KineMedia-tiktok/render-tree` (a worktree of main) on port **5299**, so edits in this checkout are safe.
11. **Commit and push when done.** Push `scripts/data/*` changes the jobs wrote (calendar, sounds,
    views, exported words) to main as their own `chore(posting): …` commit.
    - main is checked out in another worktree, so push this way: `git worktree add --detach <dir> origin/main`, cherry-pick, then `git push origin HEAD:main`.

---

## 1. The schedule as it runs now

| What | When (Mac time = Vietnam, UTC+7) |
|---|---|
| Post slots | **13:30 and 18:30** daily (2 a day since 2026-11-25). Posts 1–48 keep the times they went out at |
| `com.kinemedia.tiktok-render` | 03:00: renders the next 6 planned posts in the render tree on :5299 |
| `com.kinemedia.tiktok-draft` (name kept; it saves no drafts) | 13:30: renders anything due within 24 h with no clip, picks songs (`music-due`, accepted at once), publishes what is due, then reads the newest 10 TikTok videos' views, `platform-views` and `youtube-frames` |
| `com.kinemedia.tiktok-publish` | at every publish time (13:30, 18:30, plus a leftover 23:30 that is harmless): `publish-due` for Facebook, Instagram, YouTube and Threads, then `tiktok-due` posts **one** TikTok post (the oldest due), at least 2 h after the last TikTok post (`TIKTOK_SPACING_MS`) |

How these jobs behave:

- **Grace:** a post goes out on its own up to **6 h** after its slot (`postsToPublish`, `graceHours = 6`). After that it is never retried automatically (recipe R2).
- **TikTok runs late:** because of the 2 h spacing, TikTok often goes out at the next run. 18:30's post often goes at 23:30.
- **Locks:**
  - The render job, the draft job and TikTok posting share `logs/tiktok-auto/run.lock`.
  - Publishing to the other platforms takes no lock.
  - Every calendar or exported-words write goes through `scripts/lib/locked-file` (`updateCalendar` / `updateExported`).
- **Logs:**
  - Runs log to `logs/tiktok-auto/<date>-<job>.log` and launchd's own output to `logs/tiktok-auto/launchd-*.log`.
  - Emulator failures leave a screenshot and UI dump in `logs/tiktok-auto/failures/`.
  - Every run ends with a macOS notification.
- **Run without logs:** a publish run with nothing due writes no log and shows no notification.

---

## 2. The todo: "check the posting" (do it in this order)

```bash
npm run tiktok:status                       # calendar: streak, next posts, runway, warnings
npx tsx scripts/tiktok-auto.ts status       # jobs loaded, last exit codes, publish times vs calendar
```

1. **Jobs healthy.** All three are `loaded` with `last exit 0`. The last line is
   `publish runs at …; the calendar posts at …`. If it says the times no longer match, run
   `npx tsx scripts/tiktok-auto.ts install`. A leftover extra time (23:30) is harmless. A missing one is not.
2. **Every past post is out everywhere.** For each post since the last check, the calendar must hold
   `status: "posted"` and five live tracks (facebook, instagram, youtube, threads, plus TikTok's
   `postedAt`). This prints them:

   ```bash
   FROM=44 TO=50 node -e 'const c=require("./scripts/data/tiktok-calendar.json"),[f,t]=[+process.env.FROM,+process.env.TO];for(const d of c.days.filter(d=>d.day>=f&&d.day<=t)){console.log(d.day,d.date,d.time,d.status,d.code,d.postedAt||"-",JSON.stringify(Object.fromEntries(Object.entries(d.platforms||{}).map(([k,v])=>[k,v.status+(v.error?" ✗ "+v.error.slice(0,80):"")]))),d.tiktokTry||"")}'
   ```

   Set FROM and TO to the posts since the last check. TikTok's state is the post's own `status` and
   `postedAt`, plus `tiktokTry` when a try is unsettled.
   - A track can be `failed`, `publishing` for more than 30 min, `pending` past the slot,
     missing entirely, or the post can be `rendered` past its slot. Go to section 3 by platform.
   - A `note` such as "live although the upload answered: …" is a **false failure that was caught**. It is fine.
3. **No duplicates.** Compare the recorded URLs and ids across the last few posts on each platform.
   The same id on two posts, or two live posts for one word, is a duplicate. See E-DUP.
4. **The upcoming post is ready.** The next 24 h of posts are `rendered`, and each clip file and
   carousel folder exists. `status` says "rendered through post N … K day(s) of clips". **K under
   3 means the 03:00 render is failing** (E-R1).
5. **Today's logs.** Open `ls -t logs/tiktok-auto/*.log | head` and read the latest draft and publish logs for `✗` lines.
   For the YouTube feed-frame check, `youtube-frames` exits 3 when a Short's feed picture shows
   the answer (E-YT3).
6. **Dated chores** in section 5: is any due?
7. **Report** to the owner, one line per post:
   `post N word: FB ✓ IG ✓ YT ✓ Threads ✓ TikTok ✓`. Add next due posts with times, what you fixed, and anything that is theirs to do.
8. **Commit and push** the data files the jobs changed (rule 11).

---

## 3. Edge cases, by area: symptom → cause → fix

### Mac and launchd

- **E-M1. A night job failed, or "ran" in 2 s and did nothing.**
  - **Cause:** the Mac was asleep on battery with the lid shut. launchd fires missed jobs in DarkWakes
    (`pmset -g systemstate` lists no `Graphics`). Every job now waits for a full wake before it starts.
  - **Fix:** check `pmset -g log | grep -iE 'wake|sleep' | tail -40`. Nothing to repair in code. The
    work runs at the next full wake.
  - The 6 h grace covers most of it. Past that, use R2.
  - To wake the Mac each night, the owner runs `sudo pmset repeat wake MTWRFSU 02:55:00` (theirs: sudo).
- **E-M2. Render crawled (12 fps, hours).**
  - **Cause:** the launchd job was missing `ProcessType Interactive`, or the Mac was on battery or in a dark wake.
  - **Fix:** reinstall with `npx tsx scripts/tiktok-auto.ts install`. It writes Interactive. Renders on power while awake succeed.
- **E-M3. `status` says the publish times don't match the calendar.**
  - **Cause:** the times were changed with `npm run tiktok -- times …` and the jobs were not reinstalled.
  - **Fix:** `npx tsx scripts/tiktok-auto.ts install`.
- **E-M4. A fix to a script does not take effect at night.**
  - **Cause:** launchd runs the scripts from **this checkout**, whatever branch it is on (often `test/long-clues`). Renders use the render tree at main.
  - **Fix:** land a script fix on main **and** on the branch this checkout has out.
- **E-M5. A job hangs for hours** (for example the song pick, where each UI dump took 20–30 s).
  - **Fix:** wait. Don't kill it. It finished on its own every time. The lock makes the next job wait, so nothing doubles.

### Rendering (clips and carousels)

- **E-R1. Runway shrinking ("K day(s) of clips" falls), or a due post has no clip.**
  - **Cause:** the 03:00 render failed (E-M1, E-R2 or E-R3).
  - **Fix:** `npx tsx scripts/tiktok-auto.ts render` renders the next 6. To render chosen posts,
    use `npx tsx scripts/tiktok-auto.ts render --day 50,51`. Both run in the render tree.
  - The 13:30 job also renders anything due within 24 h.
- **E-R2. The render refuses: "a server on :5299 from another folder".**
  - **Cause:** something else is on the render's port.
  - **Fix:** find it with `lsof -nP -iTCP:5299 -sTCP:LISTEN` and stop it if it is a leftover render server.
    Never point the render at :5195 (session previews use that port).
- **E-R3. "bun install failed in the render tree".**
  - **Cause:** the render tree reinstalls with `bun install` whenever `bun.lock` changes. Don't use
    `npm ci`, which refuses the lagging package-lock.json. launchd's PATH lacks `~/.bun/bin`.
  - **Fix:** read the log, then run `~/.bun/bin/bun install` inside `~/KineMedia-tiktok/render-tree` and rerun the render.
- **E-R4. The clip is cut short, ends before the answer, or goes blank mid-take.**
  - **Cause:** the take hit `--max`, or Vite reloaded (an edit in the tree being recorded).
  - **Fix:** `tiktok.ts` passes `--require-finish`, so a short take fails instead of being kept.
    Re-render the post (`render --day N`). Never edit the render tree.
- **E-R5. Text is cut off at the sides on phones.**
  - **Cause:** TikTok crops about 48 px per side of 1080 on an iPhone 12.
  - **Fix:** already handled from post 45 by `--vocab-crop-side: 20px` (vocabulary-export.css). Posts 44 and earlier keep the old margins.
    Don't shrink the card. The owner chose text size.
- **E-R6. The carousel folder is missing for a post.**
  - **Fix:** `npm run tiktok -- carousel --day N`.
- **E-R7. A word must be replaced before it goes out** (offensive, an A1/A2 word, already exported).
  - **Fix:** `npm run tiktok -- swap N` (optionally `--word vi-<id>`), then `render --day N` through tiktok-auto.
  - Swap only posts that have not gone out anywhere.

### Calendar and data integrity

- **E-C1. Records vanished after a run, and the same post was sent twice.**
  - **Cause (2026-11-18):** a job saved a whole calendar it had read minutes earlier.
  - **Fix:** never add a whole-file save of a copy held across slow work. Always use
    `updateCalendar` / `updateExported` (fresh read under the `.lock` dir), and `claimTrack` before an upload.
- **E-C2. A `.lock` directory is left behind** (`scripts/data/tiktok-calendar.json.lock`,
  `logs/tiktok-auto/run.lock`) and every job waits.
  - **Fix:** first check no job is running: `ps aux | grep -E 'tiktok(-auto)?\.ts|post-to-tiktok' | grep -v grep`.
    Only then remove the stale lock.
- **E-C3. A post is `posted` on one platform but the calendar says otherwise** (a manual fix).
  - **Fix for TikTok:** `npm run tiktok -- mark N posted --url <link>`.
  - **Fix for another platform:** edit only that post's `platforms.<p>` track (`status`, `id`, `url`, `at`) through a small script that uses `updateCalendar`.
- **E-C4. The calendar or exported-words changed but isn't committed.**
  - **Fix:** commit and push as `chore(posting): …` (rule 11). These files are the pipeline's memory. A lost one means duplicates.

### Duplicates (any platform): E-DUP

- **E-DUP1. One post went up twice.** Causes seen so far:
  - a stale calendar save (E-C1);
  - a blind re-send of a "dead" upload;
  - a timed-out upload that went live anyway;
  - TikTok replaying a post after being force-stopped too soon (E-T6).

  Guards in place:
  - `publishDay` asks each platform for a live post of that day (`postNumberIn` / `postIsDay`:
    share link, "Từ số N/365" or the rotated tags) before every upload.
  - `findLiveAfterError` re-asks 3 × 15 s after an errored upload.
  - `uploadClaimedElsewhere` stops one post claiming another's upload.

  **Fix:**
  - Keep the first copy (its id is in the calendar).
  - Deleting the other is the owner's call **and** needs their yes in chat: tell them which URL to delete.
- **E-DUP2. A late retry recorded another post's upload as its own** (same level, same text: 24→27 and 25→28 on Instagram).
  - **Fix:** check each platform's URLs across days for repeats after any night of failures.
  - Correct the wrong track to `pending` and send it with R2, 2 h spacing.

### Facebook (Reel)

- **E-FB1. `failed` with a 60 s Graph timeout after `finish`, but the reel is live.**
  - **Fix:** usually auto-caught by `findLiveAfterError`. If not, look on the Page.
  - If it is live, record its id and URL (E-C3). Never re-send blind.
- **E-FB2. "Application request limit reached".**
  - **Cause:** Meta's hourly app limit. A burst of carousels is the usual trigger.
  - **Fix:** wait an hour, then R2. Look for leftover unpublished Page photos (the Instagram carousel's temporary hosts) and delete them. Never burst again.
- **E-FB3. The cover is TikTok's first frame, not the hint page.**
  - **Fix:** `npm run tiktok -- fb-cover N` (`--dry-run` first). Automatic since post 21.
- **E-FB4. No song.**
  - **Cause:** Openverse search failed (anonymous `page_size` over 20 gives a 401) or no track fitted.
  - **Fix:** `npm run tiktok -- music N` picks and mixes again, accepted at once. An old `proposed` song still holds a post until `npm run tiktok -- music accept N`.
  - Songs are CC BY from Openverse, streamed and credited in the text. Never download libraries. Meta's Sound Collection tracks are Meta-only.

### Instagram (carousel)

- **E-IG1. `media_publish` answered an error (rate limit) but the post is live.**
  - **Fix:** usually auto-caught (the note "live although the upload answered"). Otherwise look on the profile and record it (E-C3).
- **E-IG2. "Too many hashtags".**
  - **Cause:** Instagram enforces 5 hashtags (since 2025-12). Its tag set has 5 by design, with the "broad audience" group in place of discovery.
  - **Fix:** never add a tag to the Instagram caption.
- **E-IG3. Carousel images missing.**
  - **Fix:** E-R6, then R2.

### YouTube (Short)

- **E-YT1. `invalid_grant`.**
  - **Cause:** the refresh token was revoked. The app is In production, so it does not expire on its own.
  - **Fix:** `npm run tiktok -- youtube-setup`. This is the owner's sign-in: hand it to them as a task. They must pick **Anh.ChayLá**.
- **E-YT2. An upload timed out, but the Short is live** (post 44: WRn7nJFQaVA).
  - **Fix:** find it on the channel by its rotated hashtags and record it (E-C3). Don't re-send.
- **E-YT3. `youtube-frames` exits 3: the Shorts feed picture (`i.ytimg.com/vi/<id>/oar2.jpg`) shows the answer.**
  - **Cause:** YouTube chooses the feed frame and ignores the API thumbnail.
  - **Fix:** recipe R6 (YouTube Studio, owner's Google sign-in, in the built-in browser).
- **E-YT4. `quotaExceeded`.**
  - **Cause:** the daily API quota is spent. Two uploads a day sit well inside it, so something looped or re-sent uploads.
  - **Fix:** find and stop that first. The quota resets at midnight Pacific time; then retry with R2.

### Threads (carousel)

- **E-TH1. A Threads token error (an expired-session OAuth error).**
  - **Cause:** the 60-day long-lived token lapsed. It was set up 2026-11-20 and is not refreshed by any job.
  - **Fix:** `npm run tiktok -- threads-setup --refresh` while it is still valid. Once it has expired, the owner must make a new token
    (`threads-setup --token …`).
  - See the dated chore in section 5.
- **E-TH2. Every post sits under one topic.**
  - **Fix:** posts send `topic_tag` from `THREADS_TOPICS` (rotated per level). Check `npm run tiktok -- threads-topics`.
  - `keyword_search` is not permitted for this app. Don't try it.

### TikTok: emulator and device

- **E-T1. "TikTokPoster is not running".**
  - **Fix:** the scripts' `--boot` cold-boots it. By hand:
    `ANDROID_HOME=~/Library/Android/sdk ANDROID_SDK_ROOT=~/Library/Android/sdk ~/Library/Android/sdk/emulator/emulator -avd TikTokPoster -no-snapshot-load -no-snapshot-save`
    (run in the background).
  - Use the **Android Studio SDK**, not Homebrew's ("Cannot find AVD system path").
  - `~/.android/avd/TikTokPoster.avd/config.ini` must say `fastboot.forceColdBoot=yes` and `fastboot.forceFastBoot=no`. Fix that first if it doesn't.
- **E-T2. "Process system isn't responding", or a second emulator refuses to start.**
  - **Fix:** `adb emu kill`, wait until `pgrep -f qemu-system` is empty, then boot (E-T1).
- **E-T3. TikTok says "Something went wrong" or "couldn't shorten video link", or has no sounds or location.**
  - **Cause:** the emulator lost its network after a Mac sleep.
  - **Fix:** `npx tsx scripts/post-to-tiktok.ts --online` (pings tiktok.com from the device, toggles wifi, then airplane mode; time-limited).
- **E-T4. "Not enough space" or under 500 MB free.**
  - **Cause:** /data is 7.7 GB and cannot grow without a wipe, which loses sign-ins (the owner chose no wipe).
  - **Fix:** `npm run tiktok -- clean` (force-stop, `pm trim-caches 999G`, deletes pushed clips). This runs after every post anyway.
- **E-T5. TikTok closes mid-flow.**
  - **Cause:** the low-memory killer.
  - **Fix:** RAM is already 6 GB (`hw.ramSize=6144`). Reboot the emulator (E-T2) and retry.
- **E-T6. A post went up twice on TikTok** (post 43).
  - **Cause:** TikTok was force-stopped right after the post showed live, and replayed it on relaunch.
  - **Fix:** in place since 2026-12-02: `POST_SETTLE_MS` (90 s) before any force-stop. Never shorten it.
- **E-T7. Screen reads fail ("could not get idle state").**
  - **Cause:** `uiautomator dump` waits for idle while a video plays.
  - **Fix:** reading uses KDump (`scripts/android/KDump`, kdump.dex in /data/local/tmp). After editing KDump.java, run `scripts/android/build-kdump.sh`.

### TikTok: posting flow

- **E-T8. The poster exited 4 (`TIKTOK_UNSETTLED_EXIT`): it failed *after* tapping Post.**
  - The post may be live. The day keeps `tiktokTry`, and the next try reads the **whole profile** first and posts nothing if it is there.
  - **Fix:** let the next publish run handle it. To force it now: `npm run tiktok -- tiktok-due`.
- **E-T9. The post went live with no description, or a run failed 4× on the Post screen** (post 41).
  - **Cause:** the location picker overlays the Post screen, or Gboard is in floating mode.
  - **Fix:** handled since 2026-12-01. If it recurs, read the failure screenshot and dump in `logs/tiktok-auto/failures/`. Never press Back while Post and Drafts are showing.
  - A stopped run leaves a "Continue editing this post?" banner. Swipe it up. It is not a draft.
- **E-T10. TikTok asks for contacts after a cold start.**
  - **Fix:** the script taps "Don't allow". If it is stuck, check that the button text did not change.
- **E-T11. The caption lost its Vietnamese marks or extra hashtags.**
  - The caption must go through the emulator's gRPC clipboard (`lib/emulator-clipboard`), never `adb input text`.
  - TikTok keeps only the first 5 hashtags (`MAX_HASHTAGS`).
- **E-T12. Every post gets the same song.**
  - **Cause:** the sound ledger (`scripts/data/tiktok-sounds.json`) was not recording.
  - **Fix:** a live post counts like a draft now. A live post's song cannot be changed.
- **E-T13. The cover is the first frame instead of the hint page.**
  - A post now goes up only with the hint page as its cover (`lib/cover-match`).
  - **Fix for a live one** (once a day, within 7 days of posting): open the video → Share → swipe the bottom row to **Edit post** → Edit cover → **tap** the strip at the hint fraction → Save → Save.
  - Delete sits in the same row, and the row above holds real contacts. Tap carefully.
- **E-T14. A video was matched to the wrong post in views, or a duplicate was flagged.**
  - **Cause:** every TikTok caption of a level is the same, so `views` pairs by tag set **and** order (`assignVideos`).
  - **Fix:** a post's `tiktokTags` must be the tags its live video really carries. Correct them if a hand edit changed them.
- **E-T15. A caption edit is refused, or a paste is ignored.**
  - **Cause:** TikTok allows one edit a day, within 7 days of posting.
  - **Fix:** past 7 days, nothing can be done.

### Hashtag and view readings

- **E-V1. `views` or `platform-views` failed.**
  - **Fix:** not urgent: posting matters more. Rerun `npm run tiktok -- views --limit 10` or `npm run tiktok -- platform-views` later.
  - `scripts/data/tiktok-views.ndjson` and `scripts/data/platform-views.ndjson` are append-only. Never rewrite them.
- **E-V2. Someone wants a verdict on hashtags.**
  - **Fix:** `npm run tiktok -- hashtags` (TikTok) and `npm run tiktok -- tags-report` (other platforms, at 3 days old).
  - Don't trust either before a full round of 25 measured posts. For the other platforms that is mid-December 2026.

### Type-checking scripts

- `npx tsc -p .` does **not** check `scripts/`. Use:
  `npx tsc --noEmit --skipLibCheck --target es2022 --module esnext --moduleResolution bundler --strict --types node scripts/tiktok.ts scripts/tiktok-auto.ts scripts/post-to-tiktok.ts`
- Tests: `npx vitest run src/features/vocabulary/lib/__tests__/tiktok-calendar.test.ts`.

---

## 4. Recovery recipes

- **R1. Dry run anything first.**
  - `npm run tiktok -- publish N --platform <p> --dry-run`
  - `npm run tiktok -- publish-due --dry-run`
  - `npm run tiktok -- retag N --dry-run`
  - `npm run tiktok -- fb-cover N --dry-run`
- **R2. Retry one post on one platform** (past the 6 h grace, or after a fix):
  `npm run tiktok -- publish N --platform facebook|instagram|youtube|threads`.
  - It checks the platform for a live copy first, so it is safe to run once.
  - For TikTok, run `npm run tiktok -- tiktok-due` (oldest due post, 2 h spacing). To post one by number, run `npm run tiktok -- handoff N --publish`, which refuses a post that is or may be live.
- **R3. Backfill several posts:** one at a time, 2 h apart, on clock time. macOS `sleep` stops while
  the Mac sleeps. Run it in the background:

  ```bash
  next=$(date +%s); for n in 61 62 63; do
    until [ "$(date +%s)" -ge "$next" ]; do sleep 60; done
    npm run tiktok -- publish "$n" --platform threads; next=$(( $(date +%s) + 7200 ))
  done
  ```

  Replace the post numbers and the platform.
- **R4. Re-render posts:** `npx tsx scripts/tiktok-auto.ts render --day N[,M]`.
  - Then check the clip plays to its end and that `<clip>.meta.json` holds `revealFraction`.
  - A post already live on some platform keeps its old clip there. Re-render only posts not yet out.
- **R5. Mark the record straight:**
  - `npm run tiktok -- mark N posted --url <link>`
  - `npm run tiktok -- mark N missed --note "<why>"`
  - `npm run tiktok -- exported add <code> --where <platform> --ref <link>` for a post made outside the tools.
- **R6. Fix a Short's feed frame:**
  1. Open the built-in browser, signed in as the owner, at 1280 px wide.
  2. Go to `studio.youtube.com/video/<id>/edit`.
  3. Hover Thumbnail → Options → **Select from video**.
  4. Pick the hint page, then Done, then Save.
  5. `i.ytimg` caches the old picture for a while.

  If the owner isn't signed in, give it to them as a task.
- **R7. Reinstall the jobs** after any change to times or tiktok-auto: `npx tsx scripts/tiktok-auto.ts install`, then `… status`.
- **R8. Leave the emulator** running on TikTok when done. Shut it down only on request, with `adb emu kill`.

---

## 5. Dated and periodic chores

| When | Chore |
|---|---|
| every check | runway at least 3 days of clips; jobs exit 0; data files committed |
| **by 2027-01-04** | `npm run tiktok -- threads-setup --refresh` (the 60-day token from about 2026-11-20 lapses about 2027-01-19). Then add the next date here, 45 days on |
| mid-December 2026 | first full hashtag round on Facebook, Instagram and YouTube (`tags-report`). Report the winners to the owner as a finding and change nothing on your own |
| when each Threads topic has about 5 posts 3+ days old | `threads-topics`: revisit `THREADS_TOPICS` |
| when the calendar's phase changes (`npm run tiktok:status` header) | reinstall the jobs (R7) |
| weekly | free space on the emulator (`npm run tiktok -- clean`) |
| owner's choice, open | the VPS move (docs/vps-posting-move.md, plan only). Old duplicates of post 10, unrecorded, for the owner to delete if they want: YT Short WpDyPuSZKkA and FB reel 2342143259658277. The recorded copies are YT 2Jc_KB_Kic4 and FB 2207205427340425 |

---

## 6. What "done" looks like for a check

- Every past post is out on all five platforms, with ids and URLs in the calendar.
- No duplicates, or each duplicate reported with the URL to delete.
- At least 3 days of clips ahead, and the jobs loaded with exit 0.
- Any failure fixed, retried with R2 or R3, or reported with the reason.
- Data files committed and pushed.
- The emulator left running.
- A short report to the owner: per post per platform, the next posts, and their tasks if any.

When you hit a case that is not here, fix it, then **add it to section 3** with symptom, cause and fix.
That keeps this list complete.
