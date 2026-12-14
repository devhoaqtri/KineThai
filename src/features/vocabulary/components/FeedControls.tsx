/** Public navigation and stream/presentation controls. Exports: FeedControls. Depends on: router, presets, difficulty tracks, transport types. */
import { CONTENT_KINDS, CONTENT_TYPES, DEFAULT_FEED_KIND, isFeedKind } from "../lib/content-types";
import { ERROR_FOCUSES, ERROR_FOCUS_LABELS } from "../lib/content-types/error-marking-schema";
import { CEFR_LEVELS } from "../lib/schema";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Library,
  Pause,
  Play,
  Plus,
  Settings,
  Shuffle,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { COMMUNITY_AVAILABLE, ECOSYSTEM_MENU_AVAILABLE } from "@/lib/feature-flags";
import { EcosystemMenu } from "@/features/ecosystem/components/EcosystemMenu";
import { stylePool, themePool } from "../lib/presets";
import {
  DIFFICULTY_ALL,
  formatLevelBand,
  formatLevelChip,
  countTrackWords,
  difficultyLevels,
  tracksFor,
} from "../lib/difficulty";
import { lapsFilled, scopeProgress, tierProgress, type LevelProgress } from "../lib/level-progress";
import { levelLadderFor } from "../lib/level-ladder";
import { activateCustomPack } from "../lib/custom-pack";
import { useCustomPacks } from "../hooks/useCustomPacks";
import { levelsFor, type NarrativeStyle } from "../lib/schema";
import { hasShortCluesSetting } from "../lib/short-clues";
import {
  historyEntries,
  scopeOfCell,
  type HistoryScope,
  type HistoryStats,
  type MemoryCell,
  type ViewHistory,
} from "../lib/history";
import { loadRecallMarks, type RecallMarks } from "../lib/recall-marks";
import { RecallSheet } from "./RecallSheet";
import { AppInfoContent } from "./AppInfoPage";
import { douyinStyleLabelVi, styleLabelVi, themeLabelVi, topicLabelVi } from "../lib/i18n";
import { siteBrand, type TargetLocale } from "../lib/target-language";
import { useAmbientSound } from "../hooks/useAmbientSound";
import type {
  FeedPage,
  Presentation,
  ReadingPace,
  VocabularyFilters,
  VisualDialect,
} from "../types";
import { usePresence } from "@/hooks/use-presence";
import { useStorageAccess } from "@/hooks/use-storage-access";
import { requestStorageDialog } from "@/lib/storage-access";
import { isStorageFeatureOff } from "../lib/storage-features";

const PACE_OPTIONS: { id: ReadingPace; label: string }[] = [
  { id: "slow", label: "Chậm" },
  { id: "normal", label: "Vừa" },
  { id: "fast", label: "Nhanh" },
];

/** Matches the exit keyframes' duration (--dur-quick) in vocabulary.css. */
const POPUP_EXIT_MS = 180;
/**
 * A forget confirm ignores taps this soon after it appears: the second half of a double
 * tap, or a finger still down while the sheet scrolls the button under it. Long enough to
 * outlast the scroll, short enough that a reader who means it barely waits; the button
 * shows it, dimmed until armed.
 */
const FORGET_ARM_MS = 700;
/** How long the app info takes to roll back up before the settings return. */
const INFO_FOLD_MS = 240;

/**
 * Invisible full-screen catcher behind a popup. A tap on it only dismisses, so it can
 * never also turn the card page underneath the way a document-level listener let it.
 */
function PopupScrim({ closing, onDismiss }: { closing: boolean; onDismiss: () => void }) {
  return (
    <div
      className="vocab-popup-scrim"
      data-closing={closing || undefined}
      aria-hidden="true"
      onClick={onDismiss}
    />
  );
}

/** Gap between a trigger and its list, and the margin kept from the sheet's edges. */
const PICKER_GAP = 6;
const PICKER_INSET = 10;
/** Matches .vocab-picker-list max-height: the tallest a list gets when there is room. */
const PICKER_MAX_HEIGHT = 240;
/** Shortest a list may be shrunk to while still sitting clear of its trigger. */
const PICKER_MIN_HEIGHT = 140;

/**
 * Keep a picker's list next to its trigger yet wholly inside the visible part of the
 * options sheet, which scrolls and clips. Below the trigger is preferred; above is
 * used when below is short and above has more room; when neither side holds the
 * whole list it shrinks into the roomier side (its rows scroll), and only when even
 * that side is cramped is it slid over the trigger to fit. Horizontally it starts at the trigger's
 * left edge and is nudged back from either side. Writes styles straight onto the list
 * so a sheet scroll or resize re-places it without a React render.
 */
function useContainedPicker(
  open: boolean,
  rootRef: RefObject<HTMLDivElement | null>,
  listRef: RefObject<HTMLDivElement | null>,
  /** Anything that changes the list's rows, so a grown or shrunk list is re-placed. */
  contentKey?: unknown,
) {
  useLayoutEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    const list = listRef.current;
    const trigger = root?.querySelector<HTMLElement>(".vocab-picker-trigger");
    if (!root || !list || !trigger) return;
    const sheet = root.closest<HTMLElement>(".vocab-options");

    const place = () => {
      const sheetRect = sheet?.getBoundingClientRect();
      const left = Math.max(sheetRect?.left ?? 0, 0) + PICKER_INSET;
      const right = Math.min(sheetRect?.right ?? innerWidth, innerWidth) - PICKER_INSET;
      const top = Math.max(sheetRect?.top ?? 0, 0) + PICKER_INSET;
      const bottom = Math.min(sheetRect?.bottom ?? innerHeight, innerHeight) - PICKER_INSET;
      const anchor = trigger.getBoundingClientRect();
      const origin = root.getBoundingClientRect();

      list.style.maxWidth = `${Math.max(0, right - left)}px`;
      const width = list.offsetWidth;
      const border = list.offsetHeight - list.clientHeight;
      const wanted = Math.min(list.scrollHeight + border, PICKER_MAX_HEIGHT);
      let height = Math.min(wanted, Math.max(0, bottom - top));

      const below = bottom - (anchor.bottom + PICKER_GAP);
      const above = anchor.top - PICKER_GAP - top;
      let y: number;
      let side: "below" | "above";
      if (below >= height) {
        y = anchor.bottom + PICKER_GAP;
        side = "below";
      } else if (above >= height) {
        y = anchor.top - PICKER_GAP - height;
        side = "above";
      } else if (Math.max(above, below) >= PICKER_MIN_HEIGHT) {
        side = above > below ? "above" : "below";
        height = Math.max(above, below);
        y = side === "below" ? anchor.bottom + PICKER_GAP : anchor.top - PICKER_GAP - height;
      } else {
        side = above > below ? "above" : "below";
        const preferred =
          side === "below" ? anchor.bottom + PICKER_GAP : anchor.top - PICKER_GAP - height;
        y = Math.min(Math.max(preferred, top), bottom - height);
      }
      const x = Math.min(Math.max(anchor.left, left), right - width);

      list.style.top = `${y - origin.top}px`;
      list.style.left = `${x - origin.left}px`;
      list.style.maxHeight = `${height}px`;
      list.dataset.side = side;
    };

    place();
    sheet?.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      sheet?.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [open, rootRef, listRef, contentKey]);
}

/**
 * Theme allow-list, deliberately the inverse of a single choice: every theme starts
 * picked and the reader only ever UNPICKS the ones they dislike, so the stream keeps
 * rotating (mix semantics) instead of wearing one skin forever. Each row leads with a
 * live gradient swatch — a theme IS its colors, and a name alone can't show that.
 * Stored as "mix" while everything is picked, else a comma-joined id list.
 */
/**
 * Single-select dropdown in the sheet's own skin.
 *
 * A native <select> was styled to match while closed, but the list it opens belongs to the
 * OS — the iOS wheel, the desktop menu — and no stylesheet can reach inside it, so the one
 * part a reader actually looks at never matched the app. This is the theme picker's popover
 * with one choice instead of many, so topic, theme and style all open the same thing.
 *
 * @param label Caption above the trigger
 * @param value Current option id
 * @param options Rows to choose from, in display order
 * @param onChange Called with the chosen id
 */
/** The "Loại thẻ" choices: each content kind by its registry label, then the mix. */
const FEED_KIND_OPTIONS = [
  ...CONTENT_KINDS.map((kind) => ({ id: kind, label: CONTENT_TYPES[kind].label })),
  { id: "mix", label: "Trộn tất cả" },
];

function OptionPicker({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const current = options.find((option) => option.id === value) ?? options[0];
  const presence = usePresence(open, POPUP_EXIT_MS);
  useContainedPicker(open, rootRef, listRef, options.length);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <div
      className="vocab-picker"
      ref={rootRef}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <span className="vocab-picker-label" id={labelId}>
        {label}
      </span>
      <button
        type="button"
        className="vocab-picker-trigger"
        onClick={() => setOpen((value2) => !value2)}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="vocab-picker-summary">{current?.label}</span>
        <ChevronDown size={15} />
      </button>
      {presence.mounted && (
        <div
          ref={listRef}
          className="vocab-picker-list"
          role="listbox"
          aria-labelledby={labelId}
          data-closing={presence.closing || undefined}
        >
          {options.map((option) => {
            const on = option.id === value;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={on}
                data-on={on || undefined}
                onClick={() => {
                  onChange(option.id);
                  setOpen(false);
                }}
              >
                <span className="vocab-picker-option-label">{option.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Topic and answer-style pickers are temporarily out of the options sheet, leaving the
 * theme picker on its own there. Nothing about them is deleted and neither filter is
 * reset — whatever the reader already chose stays in effect — so flipping this back to
 * true restores both controls exactly as they were.
 */
const SHOW_TOPIC_AND_STYLE_PICKERS: boolean = false;

/**
 * The theme picker's tone shortcut. "all" is the resting state; the other two keep only
 * the pale or only the deep backdrops, which is a one-tap way to drop half the pool
 * instead of unticking a dozen rows. A theme's tone is measured from its own gradient
 * (presets.ts classifyBackdropTone), so these follow what a card actually paints.
 */
const TONE_TABS = [
  { id: "all", label: "Tất cả" },
  { id: "light", label: "Sáng" },
  { id: "dark", label: "Tối" },
] as const;

type ToneTab = (typeof TONE_TABS)[number]["id"];

function ThemePicker({
  value,
  onChange,
  dialect,
}: {
  value: string;
  onChange: (theme: string) => void;
  /** Which collection the allow-list is read against; the Douyin pool on the zh host. */
  dialect?: VisualDialect;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const pool = useMemo(() => themePool("mix", dialect), [dialect]);
  const allIds = useMemo(() => pool.map((theme) => theme.id), [pool]);
  const selected = useMemo(() => {
    const ids = value
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
    return new Set(ids.length && !ids.includes("mix") ? ids : allIds);
  }, [value, allIds]);
  const isAll = selected.size === allIds.length;
  const lightIds = useMemo(
    () => pool.filter((theme) => theme.tone === "light").map((theme) => theme.id),
    [pool],
  );
  const darkIds = useMemo(
    () => pool.filter((theme) => theme.tone === "dark").map((theme) => theme.id),
    [pool],
  );
  // Derived, never stored: the tab reads the selection rather than keeping a second copy
  // of it, so unticking one row by hand drops the tab back to no active state instead of
  // leaving it claiming a filter that is no longer what is selected.
  const tone: ToneTab | null = isAll
    ? "all"
    : lightIds.length === selected.size && lightIds.every((id) => selected.has(id))
      ? "light"
      : darkIds.length === selected.size && darkIds.every((id) => selected.has(id))
        ? "dark"
        : null;
  // Pool order keeps the chips and the joined value stable across toggles.
  const pickedThemes = useMemo(
    () => pool.filter((theme) => selected.has(theme.id)),
    [pool, selected],
  );
  const presence = usePresence(open, POPUP_EXIT_MS);
  useContainedPicker(open, rootRef, listRef, isAll);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) {
      // The stream must always have something to wear: the last theme stays pinned.
      if (next.size === 1) return;
      next.delete(id);
    } else {
      next.add(id);
    }
    onChange(next.size === allIds.length ? "mix" : allIds.filter((id2) => next.has(id2)).join(","));
  }

  function pickTone(next: ToneTab) {
    const ids = next === "all" ? allIds : next === "light" ? lightIds : darkIds;
    // The stream must always have something to wear, same rule toggle() keeps. A pool
    // with no theme of that tone leaves the tab disabled, so this is belt and braces.
    if (!ids.length) return;
    onChange(ids.length === allIds.length ? "mix" : ids.join(","));
  }

  const summary = isAll
    ? "Trộn giao diện"
    : pickedThemes.length === 1
      ? themeLabelVi(pickedThemes[0].id, pickedThemes[0].label)
      : `${pickedThemes.length}/${allIds.length}`;

  return (
    <div
      className="vocab-picker"
      ref={rootRef}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <div className="vocab-picker-head">
        <span className="vocab-picker-label" id={labelId}>
          Giao diện
        </span>
        <div
          className="vocab-tone-tabs"
          role="group"
          aria-label="Lọc giao diện theo nền sáng hoặc tối"
        >
          {TONE_TABS.map((tab) => {
            const empty =
              tab.id === "light" ? !lightIds.length : tab.id === "dark" && !darkIds.length;
            return (
              <button
                key={tab.id}
                type="button"
                className="vocab-tone-tab"
                data-on={tone === tab.id || undefined}
                aria-pressed={tone === tab.id}
                disabled={empty}
                onClick={() => pickTone(tab.id)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
      <button
        type="button"
        className="vocab-picker-trigger"
        onClick={() => (open ? setOpen(false) : setOpen(true))}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="vocab-theme-chips" aria-hidden="true">
          {pickedThemes.slice(0, 3).map((theme) => (
            <span key={theme.id} style={{ background: theme.paint }} />
          ))}
        </span>
        <span className="vocab-picker-summary">{summary}</span>
        <ChevronDown size={15} />
      </button>
      {presence.mounted && (
        <div
          ref={listRef}
          className="vocab-picker-list"
          role="listbox"
          aria-multiselectable="true"
          aria-labelledby={labelId}
          data-closing={presence.closing || undefined}
        >
          {pool.map((theme) => {
            const on = selected.has(theme.id);
            return (
              <button
                key={theme.id}
                type="button"
                role="option"
                aria-selected={on}
                data-on={on || undefined}
                onClick={() => toggle(theme.id)}
              >
                <span className="vocab-theme-swatch" style={{ background: theme.paint }} />
                <span className="vocab-picker-option-label">
                  {themeLabelVi(theme.id, theme.label)}
                </span>
              </button>
            );
          })}
          {!isAll && (
            <button type="button" className="vocab-picker-reset" onClick={() => onChange("mix")}>
              Chọn lại tất cả
            </button>
          )}
        </div>
      )}
    </div>
  );
}

type DifficultyOption = {
  id: string;
  label: string;
  hint: string;
  band: string;
};

/**
 * The dropdown's rows: an explicit "all" escape hatch ahead of the ten tracks. In the
 * multi-select the "all" row means an EMPTY selection (no restriction), so clearing
 * every track returns to it. Each row shows its level band as a chip ahead of the name
 * and its real word count at the trailing edge. The rows are static per locale, so the
 * list renders before the first feed page resolves; the counts arrive with that page.
 */
function buildDifficultyOptions(locale: TargetLocale): DifficultyOption[] {
  const tracks = tracksFor(locale);
  const allLevels = levelsFor(locale);
  return [
    {
      id: DIFFICULTY_ALL,
      label: "tất cả",
      hint: "Mọi trình độ",
      band: formatLevelChip(allLevels),
    },
    ...tracks.map((track) => ({
      id: track.id,
      label: track.label,
      hint: track.hint,
      band: formatLevelChip(track.levels),
    })),
  ];
}

/** Split a committed `difficulty` value into its track ids, in canonical order. */
function parseDifficulty(value: string, tracks: readonly { id: string }[]): string[] {
  const seen = new Set(
    value
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
  return tracks.map((track) => track.id).filter((id) => seen.has(id));
}

/**
 * Summarise a selection for the trigger line: none → 🤯 "tất cả", one → that track's
 * emoji and label, several → 🧩 "tổng hợp" over the union band.
 */
function describeSelection(
  ids: string[],
  tracks: ReturnType<typeof tracksFor>,
): { emoji: string; label: string; band: string } {
  if (!ids.length) return { emoji: "🤯", label: "tất cả", band: "" };
  const selected = tracks.filter((track) => ids.includes(track.id));
  if (selected.length === 1) {
    const track = selected[0]!;
    return { emoji: track.emoji, label: track.label, band: formatLevelBand(track.levels) };
  }
  const levels = [...new Set(selected.flatMap((track) => track.levels))];
  return { emoji: "🧩", label: "tổng hợp", band: formatLevelBand(levels) };
}

/**
 * Difficulty picker whose trigger IS the page title: the brand sits where it always
 * did and the tagline slot reports the current selection, so the control needs no
 * separate button. It is multi-select — rows toggle into a draft and a "Done" button
 * commits it, so browsing choices never re-shuffle the live stream until confirmed. A
 * listbox rather than a native select so each row can carry its emoji, HSK band and
 * Vietnamese gloss, and so tap targets stay large.
 * Open state lives in the parent: the toolbar-level popup guardrail needs to know the
 * sheet is out, and one popup can never stay open while another is being reached for.
 * @param props Current comma-joined selection, change handler, and open state
 * @returns Brand trigger plus its popup list
 */
function DifficultyDropdown({
  value,
  onChange,
  open,
  onOpenChange,
  levelCounts,
  catalogLevels,
  total,
  locale,
  levelProgress,
}: {
  value: string;
  onChange: (next: string) => void;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  /** Distinct words seen per level, kept on this device; fills each row's bar. */
  levelProgress?: LevelProgress;
  /** Words per CEFR level from the feed; undefined until the first page has loaded. */
  levelCounts?: FeedPage["levelCounts"];
  /** Levels the catalog has any word for: decides which tracks are on offer at all. */
  catalogLevels?: FeedPage["levels"];
  /** Every word under the current topic; undefined until the first page has loaded. */
  total?: number;
  /** Visited address's deck locale: the brand title follows the host (hoa.* → hoa.chayLá). */
  locale?: TargetLocale;
}) {
  const listId = useId();
  const activeLocale = locale ?? "en";
  const tracks = tracksFor(activeLocale);
  const options = useMemo(() => buildDifficultyOptions(activeLocale), [activeLocale]);
  const committed = useMemo(() => parseDifficulty(value, tracks), [value, tracks]);
  const selection = describeSelection(committed, tracks);
  // The picker's second page: the reader's imported packs. While one is playing, the title's
  // sub-line names it instead of the difficulty, since the difficulty is not what is playing.
  const library = useCustomPacks();
  const playingPack = library.packs.find((pack) => pack.id === library.active);
  const summary = playingPack
    ? { emoji: "📦", label: playingPack.catalog.name, band: "" }
    : selection;
  const pager = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  // Finger offset while a page is being dragged sideways; null when the track is at rest.
  const [drag, setDrag] = useState<number | null>(null);
  // True for the frame the popup opens on, so it lands on its page without sliding there.
  const [instant, setInstant] = useState(false);
  // The pack page selects like the level page: a tap marks a pack and "Xong" plays it. A
  // draft, so browsing the list never restarts the stream until the reader confirms.
  const [draftPack, setDraftPack] = useState<string | null>(null);
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    sideways: boolean | null;
  } | null>(null);
  // A sideways drag can end with a click on whatever row it was released over; a click in
  // the moment after a drag is swallowed, or every swipe would also pick a level or a pack.
  // A time window, not a flag: a drag that produces no click must not eat the next real tap.
  const swallowClickUntil = useRef(0);
  const [draft, setDraft] = useState<Set<string>>(() => new Set(committed));
  const [cursor, setCursor] = useState(0);
  // "Done" stays hidden until the reader picks a row this session, then fades in.
  const [touched, setTouched] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const close = (restoreFocus: boolean) => {
    onOpenChange(false);
    if (restoreFocus) trigger.current?.focus();
  };
  // Multi-select edits a draft; only "Done" commits it, so a tap never re-shuffles the
  // live stream until the reader confirms.
  const toggle = (id: string) =>
    setDraft((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const selectAll = () => setDraft(new Set());
  // Every figure in the list is the catalog's own count — what the stream will actually
  // serve for that choice — not a placeholder. A row's number is the words at its levels;
  // the "tất cả" row shows the size of whatever is picked so far (the UNION of the picked
  // tracks' levels: tracks overlap, so adding their sizes would double-count), and the
  // whole topic again once nothing is picked. undefined = the first page has not arrived.
  // While a pack plays, the feed's figures are the pack's, but this page is the built-in
  // deck's (confirming a level here returns to it), so its counts come from the bundled
  // ladder instead.
  const ladder = useMemo(() => levelLadderFor(activeLocale), [activeLocale]);
  const builtInTotal = Object.values(ladder.levelCounts).reduce(
    (sum, count) => sum + (count ?? 0),
    0,
  );
  const countFor = (id: string): number | undefined => {
    const counts = playingPack ? ladder.levelCounts : levelCounts;
    const levels = playingPack ? ladder.levels : catalogLevels;
    if (!counts || !levels) return undefined;
    if (id !== DIFFICULTY_ALL) return countTrackWords([id], counts, levels);
    if (draft.size > 0) return countTrackWords(draft, counts, levels);
    return playingPack ? builtInTotal : total;
  };
  // A row's chip fills with the reader's progress through the row's levels: its own
  // track's, or for "tất cả" the union picked so far (every level once nothing is picked).
  // Sized from the bundled catalog counts rather than the topic-filtered ones above, so a
  // chip — and the badge it leads to — means the same thing whatever topic is on. It fills
  // towards the next target, 100 words apart, and starts over towards the one after.
  // Imported packs live only on this device: with storage refused, adding one is greyed.
  const importOff = isStorageFeatureOff("import", useStorageAccess().state);
  const openLibrary = (event: React.MouseEvent) => {
    if (importOff) {
      event.preventDefault();
      requestStorageDialog("import");
      return;
    }
    close(false);
  };
  const progressOf = (id: string) => {
    if (!levelProgress) return null;
    const levels =
      id === DIFFICULTY_ALL
        ? draft.size > 0
          ? difficultyLevels([...draft].join(","), ladder.levels)
          : ladder.levels
        : difficultyLevels(id, ladder.levels);
    if (!levels?.length) return null;
    const { seen, total } = scopeProgress(levels, levelProgress, ladder.levelCounts);
    return total > 0
      ? { seen, total, laps: lapsFilled(seen, total), ...tierProgress(seen, total) }
      : null;
  };
  // The first row is "tất cả" only while nothing is picked. With some packs picked it is
  // their total: "tổng cộng", its chip running from the lowest of their levels to the
  // highest, beside the union count countFor already gives it.
  const pickedLevels = tracksFor(activeLocale)
    .filter((track) => draft.has(track.id))
    .flatMap((track) => track.levels);
  const rowLabel = (option: DifficultyOption) =>
    option.id === DIFFICULTY_ALL && draft.size > 0 ? "tổng cộng" : option.label;
  const rowBand = (option: DifficultyOption) =>
    option.id === DIFFICULTY_ALL && pickedLevels.length > 0
      ? formatLevelChip(pickedLevels)
      : option.band;
  const pickRow = (id: string) => {
    // Shared by tap and keyboard: an empty track cannot be chosen by either.
    if (id !== DIFFICULTY_ALL && countFor(id) === 0) return;
    setTouched(true);
    if (id === DIFFICULTY_ALL) selectAll();
    else toggle(id);
  };
  const commit = () => {
    onChange(
      tracks
        .filter((track) => draft.has(track.id))
        .map((track) => track.id)
        .join(","),
    );
    // Levels belong to the built-in deck: confirming one while a pack plays goes back to it.
    if (playingPack) activateCustomPack(null);
    close(true);
  };
  const openAt = () => {
    setDraft(new Set(committed));
    setCursor(0);
    setTouched(false);
    onOpenChange(true);
  };

  // Opens on the page that is playing: the pack list while a pack plays, the levels
  // otherwise — in place, not sliding there — and focus goes into that page so the
  // keyboard works without a tab stop.
  useLayoutEffect(() => {
    if (!open) return;
    const start = playingPack ? 1 : 0;
    setPage(start);
    setDraftPack(library.active);
    setDrag(null);
    setInstant(true);
    const frame = requestAnimationFrame(() => {
      setInstant(false);
      if (start === 0) list.current?.focus({ preventScroll: true });
      else
        pager.current
          ?.querySelector<HTMLButtonElement>(".vocab-pack-pick[data-active]")
          ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
    // Only on opening: the page is the reader's to swipe after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // The pack page, and the switcher to it, exist only once the reader has imported a pack;
  // until then the foot keeps the plain library link and a swipe does nothing.
  const hasPacks = library.packs.length > 0;
  const goToPage = (next: number) => setPage(Math.max(0, Math.min(hasPacks ? 1 : 0, next)));
  // The last pack deleted (in another tab, say) takes its page with it.
  useEffect(() => {
    if (!hasPacks) setPage(0);
  }, [hasPacks]);
  // The two pages sit on one track moved by a transform, not in a scroller: what is
  // painted is then exactly the page in state. A finger dragging sideways moves the track
  // with it (with resistance past either end) and a release a fifth of the way across
  // turns the page. Vertical drags are left to each page's own scrolling (touch-action).
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!hasPacks || (event.pointerType === "mouse" && event.button !== 0)) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, sideways: null };
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (g.sideways === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.sideways = Math.abs(dx) > Math.abs(dy);
      if (g.sideways) event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (!g.sideways) return;
    const pastEdge = (page === 0 && dx > 0) || (page === 1 && dx < 0);
    setDrag(pastEdge ? dx / 3 : dx);
  };
  const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.id !== event.pointerId || !g.sideways) return;
    swallowClickUntil.current = Date.now() + 250;
    const dx = event.clientX - g.x;
    const width = pager.current?.clientWidth ?? 1;
    if (dx < -width / 5) goToPage(page + 1);
    else if (dx > width / 5) goToPage(page - 1);
    setDrag(null);
  };
  // A trackpad's sideways two-finger swipe turns the page too, once per gesture.
  const wheelLock = useRef(0);
  const onWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!hasPacks) return;
    if (Math.abs(event.deltaX) < 24 || Math.abs(event.deltaX) < Math.abs(event.deltaY) * 1.5)
      return;
    if (Date.now() < wheelLock.current) return;
    wheelLock.current = Date.now() + 450;
    goToPage(page + (event.deltaX > 0 ? 1 : -1));
  };
  // Tapping the marked pack again unmarks it; confirmed that way, it stops the pack and
  // the built-in deck plays.
  const togglePack = (id: string) => setDraftPack((current) => (current === id ? null : id));
  const commitPack = () => {
    activateCustomPack(draftPack);
    close(true);
  };
  // "Xong" is there whenever its page has something to confirm: a level picked, or on the
  // pack page any pack marked — the playing one included — or the playing one unmarked.
  const showDone = page === 0 ? touched : draftPack !== null || draftPack !== library.active;

  const presence = usePresence(open, POPUP_EXIT_MS);
  // The visible title is the host's brand, never a hardcoded default: the deck and
  // the document title already follow the visited address, and so must this one.
  const brand = siteBrand(locale ?? "en");

  return (
    <div className="vocab-difficulty" data-no-gesture>
      {/* The title doubles as the trigger; the tagline slot reports the current pick. */}
      <button
        ref={trigger}
        type="button"
        className="vocab-brand"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${brand.lead}${brand.accent} — độ khó: ${summary.label}. Đổi độ khó`}
        onClick={() => (open ? close(true) : openAt())}
      >
        {/* The title needs its own wrapper: .vocab-brand is a column flex, so a bare
            text node plus a span would become two stacked flex items and break
            "hoa.chayLá" across two lines. */}
        <span className="vocab-brand-name">
          {brand.lead}
          <span>{brand.accent}</span>
        </span>
        <small data-vocab-toolbar-caption>
          {/* Single nowrap line, taken out of flow in CSS so it can read in full
              without pushing the gear or the centred controls. */}
          <span className="vocab-difficulty-current">
            <span className="vocab-difficulty-current-emoji" aria-hidden="true">
              {summary.emoji}
            </span>
            {summary.label}
            {/* Its own span so the tightest portrait screens can drop it (vocabulary.css). */}
            {summary.band ? (
              <span className="vocab-difficulty-current-band"> · {summary.band}</span>
            ) : null}
          </span>
          <ChevronDown size={12} data-open={open || undefined} aria-hidden="true" />
        </small>
      </button>
      {presence.mounted && <PopupScrim closing={presence.closing} onDismiss={() => close(false)} />}
      {presence.mounted && (
        <div
          className="vocab-difficulty-pop"
          data-closing={presence.closing || undefined}
          inert={presence.closing || undefined}
        >
          {/* Two pages, side by side: the levels of the built-in deck, and — once the
              reader has imported any — their own packs. A swipe moves between them, as
              does the switcher in the corner of the foot. */}
          <div
            className="vocab-difficulty-pager"
            ref={pager}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onWheel={onWheel}
            onClickCapture={(event) => {
              if (Date.now() > swallowClickUntil.current) return;
              event.stopPropagation();
              event.preventDefault();
            }}
          >
            <div
              className="vocab-difficulty-track"
              data-dragging={drag !== null || undefined}
              data-instant={instant || undefined}
              style={{ transform: `translateX(calc(${-page * 100}% + ${drag ?? 0}px))` }}
            >
              <ul
                inert={page !== 0 && drag === null ? true : undefined}
                ref={list}
                id={listId}
                role="listbox"
                aria-multiselectable
                tabIndex={-1}
                className="vocab-difficulty-options vocab-difficulty-page"
                aria-label="Độ khó"
                aria-activedescendant={`${listId}-opt-${cursor}`}
                onKeyDown={(event) => {
                  switch (event.key) {
                    case "Escape":
                      event.preventDefault();
                      close(true);
                      break;
                    case "ArrowDown":
                      event.preventDefault();
                      setCursor((index) => (index + 1) % options.length);
                      break;
                    case "ArrowUp":
                      event.preventDefault();
                      setCursor((index) => (index - 1 + options.length) % options.length);
                      break;
                    case "Home":
                      event.preventDefault();
                      setCursor(0);
                      break;
                    case "End":
                      event.preventDefault();
                      setCursor(options.length - 1);
                      break;
                    case "Enter":
                    case " ":
                      event.preventDefault();
                      pickRow(options[cursor]!.id);
                      break;
                    default:
                      break;
                  }
                }}
              >
                {options.map((option, index) => {
                  const isSelected =
                    option.id === DIFFICULTY_ALL ? draft.size === 0 : draft.has(option.id);
                  const count = countFor(option.id);
                  const progress = progressOf(option.id);
                  // A track the catalog cannot serve yet (its defining level has no words) shows
                  // 0 and is greyed: it stays on the ladder as a promise, but cannot be picked.
                  const unavailable = count === 0 && option.id !== DIFFICULTY_ALL;
                  return (
                    <li
                      key={option.id}
                      id={`${listId}-opt-${index}`}
                      role="option"
                      aria-selected={isSelected}
                      data-active={isSelected || undefined}
                      data-cursor={index === cursor || undefined}
                      aria-disabled={unavailable || undefined}
                      className="vocab-difficulty-option"
                      onClick={() => {
                        pickRow(option.id);
                        setCursor(index);
                      }}
                      onMouseEnter={() => setCursor(index)}
                    >
                      <span className="vocab-difficulty-check" aria-hidden="true">
                        {isSelected ? "✓" : ""}
                      </span>
                      <span className="vocab-difficulty-option-label">
                        {/* The chip slot always renders, and every chip carries the same width
                        whether it holds "A2" or "A1–A2", so all the level names after it
                        begin on one vertical line. */}
                        <span
                          className="vocab-difficulty-band"
                          data-empty={rowBand(option) ? undefined : true}
                          aria-hidden={rowBand(option) ? undefined : true}
                          data-complete={(progress && progress.seen >= progress.total) || undefined}
                          data-laps={progress?.laps || undefined}
                          style={
                            progress
                              ? ({
                                  "--progress": `${progress.ratio * 100}%`,
                                } as React.CSSProperties)
                              : undefined
                          }
                        >
                          {/* A dot at the bar's start for every time it has been filled:
                          empty after the first 100 words, then the count, 2, 3… */}
                          {progress && progress.laps > 0 && (
                            <span className="vocab-difficulty-laps" aria-hidden="true">
                              {progress.laps > 1 ? progress.laps : ""}
                            </span>
                          )}
                          {rowBand(option)}
                          {progress && (
                            <span className="sr-only">
                              {progress.seen >= progress.total
                                ? `, đã xem trọn ${progress.total} từ`
                                : `, đã xem ${progress.seen}/${progress.target} từ`}
                              {progress.laps > 0 && `, thanh đã đầy ${progress.laps} lần`}
                            </span>
                          )}
                        </span>
                        {rowLabel(option)}
                      </span>
                      {/* key=count re-mounts the figure whenever the sum moves, which is what
                      (re)triggers the spring-and-flash CSS entrance on it. */}
                      <span className="vocab-difficulty-count" aria-hidden="true" key={count}>
                        {count === undefined ? "–" : count.toLocaleString("vi-VN")}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {hasPacks && (
                <div
                  className="vocab-difficulty-page vocab-pack-picks"
                  aria-label="Gói của bạn"
                  inert={page !== 1 && drag === null ? true : undefined}
                >
                  <ul>
                    {library.packs.map((pack) => {
                      const marked = pack.id === draftPack;
                      return (
                        <li key={pack.id}>
                          <button
                            type="button"
                            className="vocab-difficulty-option vocab-pack-pick"
                            data-active={marked || undefined}
                            data-playing={pack.id === library.active || undefined}
                            aria-pressed={marked}
                            onClick={() => togglePack(pack.id)}
                          >
                            <span className="vocab-difficulty-check" aria-hidden="true">
                              {marked ? "✓" : ""}
                            </span>
                            <span className="vocab-difficulty-option-label">
                              <span
                                className="vocab-difficulty-band"
                                data-empty={pack.catalog.levels.length ? undefined : true}
                              >
                                {pack.catalog.levels.length
                                  ? formatLevelChip(pack.catalog.levels)
                                  : "Gói"}
                              </span>
                              <span className="vocab-pack-pick-name">{pack.catalog.name}</span>
                            </span>
                            <span className="vocab-difficulty-count">
                              {pack.catalog.count.toLocaleString("vi-VN")}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          </div>
          {/* Floating confirm bar: a gradient fade lets the last rows read through it as
              they scroll beneath, while Library and Done stay clickable above. */}
          <div className="vocab-difficulty-foot">
            {/* Bottom left: the library link until the reader has packs; then, in its
                place, "+" to add one and the two pages — the built-in deck (its library
                icon) and the reader's own packs. */}
            {!hasPacks ? (
              <Link
                to="/feed/library"
                className="vocab-difficulty-library"
                data-storage-off={importOff || undefined}
                aria-disabled={importOff || undefined}
                onClick={openLibrary}
              >
                <Library size={16} aria-hidden="true" />
                Thêm từ mới
              </Link>
            ) : (
              <div className="vocab-difficulty-switch" role="group" aria-label="Nguồn từ">
                <Link
                  to="/feed/library"
                  className="vocab-difficulty-switch-add"
                  aria-label="Thêm gói từ JSON"
                  title="Thêm gói từ JSON"
                  data-storage-off={importOff || undefined}
                  aria-disabled={importOff || undefined}
                  onClick={openLibrary}
                >
                  <Plus size={17} aria-hidden="true" />
                </Link>
                <div
                  className="vocab-difficulty-switch-tabs"
                  role="tablist"
                  aria-label="Trang"
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight") goToPage(1);
                    else if (event.key === "ArrowLeft") goToPage(0);
                  }}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={page === 0}
                    tabIndex={page === 0 ? 0 : -1}
                    aria-label="Bộ từ có sẵn"
                    title="Bộ từ có sẵn"
                    onClick={() => goToPage(0)}
                  >
                    <Library size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={page === 1}
                    tabIndex={page === 1 ? 0 : -1}
                    onClick={() => goToPage(1)}
                  >
                    Từ thêm
                    <span aria-label={`${library.packs.length} gói`}>{library.packs.length}</span>
                  </button>
                </div>
              </div>
            )}
            {showDone && (
              <button
                type="button"
                className="vocab-difficulty-done"
                onClick={page === 0 ? commit : commitPack}
              >
                Xong
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Control word selection separately from appearance. @param props Settings and callbacks. @returns Public header and options panel. */
export function FeedControls({
  headerIdentity,
  movingTitleRef,
  metadata,
  levelProgress,
  filters,
  presentation,
  onFilters,
  onPresentation,
  open,
  onOpen,
  reducedMotion,
  history,
  historyStats,
  onClearHistory,
  onExport,
  locale,
}: {
  /** Replaces the title and its difficulty shortcut, for the local author preview. */
  headerIdentity?: React.ReactNode;
  movingTitleRef?: RefObject<HTMLDivElement | null>;
  metadata?: FeedPage;
  /** Distinct words seen per level on this device, for the difficulty picker's bars. */
  levelProgress?: LevelProgress;
  filters: VocabularyFilters;
  presentation: Presentation;
  onFilters: (value: VocabularyFilters) => void;
  onPresentation: (value: Presentation) => void;
  open: boolean;
  onOpen: (value: boolean) => void;
  reducedMotion: boolean;
  /** Raw on-device history, so a memory cell can open the words behind its count. */
  history: ViewHistory;
  historyStats: HistoryStats;
  onClearHistory: () => void;
  /** Open the export studio. Passed only for admins; absent, the control is not rendered. */
  onExport?: () => void;
  /** Visited address's deck locale; the brand title follows it (undefined → English). */
  locale?: TargetLocale;
}) {
  const panelId = useId();
  const navigate = useNavigate();
  // An imported pack plays only its own words, so the card-type choice is hidden under it.
  const errorMarking = filters.kind === "error-marking";
  const packPlaying = !!useCustomPacks().active && !errorMarking;
  const toggleButton = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLElement>(null);
  const hasCustomIdentity = !!headerIdentity;
  // The Chinese host plays the traditional-instrument pool only; every other host
  // keeps the administered/default pool and can never reach the Chinese tracks.
  // The transport pause stops the audio stream too: pausing the words pauses the music.
  const ambient = useAmbientSound(locale === "zh" ? "zh" : "default", !presentation.autoplay);
  const close = () => {
    onOpen(false);
    toggleButton.current?.focus();
  };
  const options = usePresence(open, POPUP_EXIT_MS);
  // The info row at the head of the sheet drops the app info down in place of the
  // settings below it; tapping it again folds the info away and the settings return.
  // The settings stay mounted underneath (only hidden), so the memory cells keep the
  // nodes the recall zoom measures. A sheet always reopens on its settings.
  const infoId = useId();
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoReturned, setInfoReturned] = useState(false);
  // Folding away is animated: the info stays mounted while it rolls up, and the settings
  // stay hidden until it is gone, then come back row by row (vocabulary.css).
  const info = usePresence(infoOpen, INFO_FOLD_MS);
  useEffect(() => {
    if (options.mounted) return;
    setInfoOpen(false);
    setInfoReturned(false);
  }, [options.mounted]);
  // "Forget history" asks first, inline: a warning and a confirm / cancel pair take the
  // button's place. The confirm ignores a tap in its first moments, so the second tap of
  // a double tap on the button can never land on it. A sheet always reopens unasked.
  const [forgetAsked, setForgetAsked] = useState(false);
  const forgetAskedAt = useRef(0);
  const forgetCancel = useRef<HTMLButtonElement>(null);
  const forgetButton = useRef<HTMLButtonElement>(null);
  const seenWords = Object.keys(history).length;
  useEffect(() => {
    if (!options.mounted) setForgetAsked(false);
  }, [options.mounted]);
  // While the prompt is up the sheet keeps the height it had, so the prompt growing in
  // at its foot pushes the content up instead of the sheet growing: the sheet then
  // scrolls to its end, the info row leaves the top, and the warning and both buttons
  // are in full view.
  const [forgetHeight, setForgetHeight] = useState<number | null>(null);
  useEffect(() => {
    if (!forgetAsked) {
      setForgetHeight(null);
      return;
    }
    // Focus moves only for a keyboard reader. Moved by script after a tap, Safari draws
    // its focus ring on the button, a box the reader never asked for.
    if (forgetByKeyboard.current) forgetCancel.current?.focus({ preventScroll: true });
    const panel = panelRef.current;
    panel?.scrollTo({
      top: panel.scrollHeight - panel.clientHeight,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [forgetAsked, reducedMotion]);
  const forgetByKeyboard = useRef(false);
  const askForget = (event: React.MouseEvent) => {
    // A click from Enter or Space has no pointer behind it, so it reports detail 0.
    forgetByKeyboard.current = event.detail === 0;
    forgetAskedAt.current = performance.now();
    setForgetHeight(panelRef.current?.offsetHeight ?? null);
    setForgetAsked(true);
  };
  const cancelForget = () => {
    setForgetAsked(false);
    // The button comes back on the next render; a keyboard reader's focus returns to it
    // once it is there (Escape counts, being a key).
    if (!forgetByKeyboard.current) return;
    window.setTimeout(() => forgetButton.current?.focus({ preventScroll: true }), 0);
  };
  // Armed is state as well as a timestamp: the timestamp is the guard (a render can lag),
  // the state is what the button shows.
  const [forgetArmed, setForgetArmed] = useState(false);
  useEffect(() => {
    if (!forgetAsked) {
      setForgetArmed(false);
      return;
    }
    const timer = window.setTimeout(() => setForgetArmed(true), FORGET_ARM_MS);
    return () => window.clearTimeout(timer);
  }, [forgetAsked]);
  const confirmForget = () => {
    if (performance.now() - forgetAskedAt.current < FORGET_ARM_MS) return;
    onClearHistory();
    setForgetAsked(false);
  };
  const toggleInfo = () => {
    setInfoReturned(infoOpen);
    setInfoOpen(!infoOpen);
    panelRef.current?.scrollTo({ top: 0 });
  };
  // A memory cell zoomed into the memory sheet. The scope stays set through the sheet's
  // own exit; it reports back once it has folded into its cell.
  const [recallScope, setRecallScope] = useState<HistoryScope | null>(null);
  const [recallNow, setRecallNow] = useState(0);
  const [recallMarks, setRecallMarks] = useState<RecallMarks>({});
  const memoryCells = useRef<Partial<Record<MemoryCell, HTMLButtonElement>>>({});
  const recallReturn = useRef<HTMLButtonElement | null>(null);
  const memoryNow = useMemo(() => (open ? Date.now() : 0), [open]);
  useEffect(() => {
    if (open) setRecallMarks(loadRecallMarks());
  }, [open]);
  useEffect(() => {
    if (!options.mounted) setRecallScope(null);
  }, [options.mounted]);
  const zoomCell = (cell: MemoryCell) => {
    const box = memoryCells.current[cell];
    if (!box) return null;
    return {
      box,
      count: box.querySelector<HTMLElement>(".vocab-memory-count"),
      label: box.querySelector<HTMLElement>(".vocab-memory-label"),
    };
  };
  const cellOfScope = (scope: HistoryScope) => {
    const cell = (["today", "yesterday", "week"] as const).find(
      (name) => scopeOfCell(name, recallNow) === scope,
    );
    return cell ? zoomCell(cell) : null;
  };
  // The memory cells review history kept on this device; with storage refused there is
  // none, so they are greyed and a tap says why.
  const storage = useStorageAccess();
  const memoryOff = isStorageFeatureOff("memory", storage.state);
  const openRecall = (cell: MemoryCell) => {
    const now = Date.now();
    recallReturn.current = memoryCells.current[cell] ?? null;
    setRecallNow(now);
    setRecallScope(scopeOfCell(cell, now));
  };
  // Each cell's own tally, so the hairline at its foot matches the sheet's meter.
  const memoryMeter = (cell: MemoryCell) => {
    const entries = historyEntries(history, scopeOfCell(cell, memoryNow), memoryNow);
    const yes = entries.filter((entry) => recallMarks[entry.id] === "yes").length;
    const no = entries.filter((entry) => recallMarks[entry.id] === "no").length;
    return { yes, no, open: entries.length - yes - no };
  };
  const [difficultyOpen, setDifficultyOpen] = useState(false);
  const [ecoOpen, setEcoOpen] = useState(false);
  // Guardrail while any sheet is out: the first tap on anything outside the open
  // popup — the gear, the title, a transport icon, the dock, even the empty toolbar —
  // only hides the sheet. It never also acts as a press of the control underneath,
  // so two popups can never overlap or trade places in one tap; the next tap works
  // normally. document capture (not the toolbar element) because the dock and the
  // scrims live outside the header; taps inside the sheets pass through untouched,
  // and keyboard events are not intercepted at all.
  // The listeners stay mounted for the whole session and read state through refs:
  // closing on pointerdown would otherwise re-run the effect and REMOVE the click
  // listener before the same gesture's click arrives, letting the tapped button
  // fire anyway (verified as a real leak). Instead the intercepted pointerdown arms
  // a one-shot that swallows exactly that trailing click — within a short window,
  // so a drag that never produces a click cannot eat the next real tap.
  const armedRef = useRef(false);
  const onOpenRef = useRef(onOpen);
  const swallowClickBefore = useRef(0);
  useEffect(() => {
    armedRef.current = open || difficultyOpen;
    onOpenRef.current = onOpen;
  });
  useEffect(() => {
    function onInterceptPointerDown(event: PointerEvent) {
      if (!armedRef.current) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      // instanceof Element, not HTMLElement: tapping a row's svg glyph must count as
      // inside the sheet too.
      if (target.closest(".vocab-options, .vocab-difficulty-pop, .vocab-recall")) return;
      event.preventDefault();
      event.stopPropagation();
      swallowClickBefore.current = event.timeStamp;
      setDifficultyOpen(false);
      onOpenRef.current(false);
    }
    function onInterceptClick(event: MouseEvent) {
      const armedAt = swallowClickBefore.current;
      if (!armedAt) return;
      swallowClickBefore.current = 0;
      // Only the click of the dismissing gesture itself — same time origin as
      // PointerEvent.timeStamp in every modern browser.
      if (event.timeStamp - armedAt > 700) return;
      event.preventDefault();
      event.stopPropagation();
    }
    document.addEventListener("pointerdown", onInterceptPointerDown, true);
    document.addEventListener("click", onInterceptClick, true);
    return () => {
      document.removeEventListener("pointerdown", onInterceptPointerDown, true);
      document.removeEventListener("click", onInterceptClick, true);
    };
  }, []);

  // Opening the app fan pauses the stream: the reader is looking at the menu, so
  // letting words keep turning behind it would lose them one per tick. Closing
  // restores whatever autoplay was before, rather than forcing it on.
  const resumeAfterEco = useRef(false);
  const toggleEco = useCallback(
    (next: boolean) => {
      setEcoOpen(next);
      if (next) {
        resumeAfterEco.current = presentation.autoplay;
        if (presentation.autoplay) onPresentation({ ...presentation, autoplay: false });
      } else if (resumeAfterEco.current) {
        resumeAfterEco.current = false;
        onPresentation({ ...presentation, autoplay: true });
      }
    },
    [presentation, onPresentation],
  );
  // The options sheet is notched around the gear in the top-right corner, so it
  // needs that control's real width — .vocab-icon-button is 44px but shrinks to
  // 34 and then 30 at narrower widths, and a hard-coded half would leave the
  // cut-out off the button on every small screen. Only the gear: the app pill
  // comes first in the DOM, so a selector that also matched it measured the pill.
  useLayoutEffect(() => {
    const host = toolbar.current;
    if (!host) return;
    const corner = host.querySelector<HTMLElement>(".vocab-corner-button");
    const controls = host.querySelector<HTMLElement>(".vocab-player-controls");
    const identity = host.querySelector<HTMLElement>(".vocab-toolbar-left");
    if (!corner) return;
    let measuredCaption: HTMLElement | null = null;
    const sync = () => {
      const hostBox = host.getBoundingClientRect();
      const controlsBox = controls?.getBoundingClientRect();
      host.style.setProperty("--vocab-corner", `${corner.offsetWidth}px`);
      // The now-playing ticker is sized and centred off the real transport group: its
      // width, so the label stays proportionate through every compaction tier, and its
      // two horizontal edges, so the label can be bound to the controls' own span rather
      // than to a share of the screen. Measured from the toolbar's left edge.
      if (controls && controlsBox) {
        host.style.setProperty("--vocab-controls-w", `${controls.offsetWidth}px`);
        host.style.setProperty("--vocab-controls-left", `${controlsBox.left - hostBox.left}px`);
        host.style.setProperty("--vocab-controls-right", `${controlsBox.right - hostBox.left}px`);
      }
      // Re-read the caption when the identity resizes: a preview can load after the header.
      const caption = identity?.querySelector<HTMLElement>("[data-vocab-toolbar-caption]") ?? null;
      if (caption !== measuredCaption) {
        if (measuredCaption) observer.unobserve(measuredCaption);
        if (caption) observer.observe(caption);
        measuredCaption = caption;
      }
      const label = caption ?? (hasCustomIdentity ? identity : null);
      if (!label) {
        host.style.removeProperty("--vocab-tagline-right");
        host.style.removeProperty("--vocab-tagline-mid");
        return;
      }
      const labelBox = label.getBoundingClientRect();
      // The ticker belongs to the fixed audio controls, not the travelling title.
      const titleY = Number.parseFloat(identity?.style.translate.split(" ")[1] ?? "") || 0;
      const labelMid = (labelBox.top + labelBox.bottom) / 2 - titleY;
      // The organization sits between the audio buttons' top and bottom. Keep the
      // ticker under the buttons even when it can't share the caption's baseline.
      const tickerMid =
        hasCustomIdentity && controlsBox ? Math.max(labelMid, controlsBox.bottom + 12) : labelMid;
      host.style.setProperty("--vocab-tagline-right", `${labelBox.right - hostBox.left}px`);
      host.style.setProperty("--vocab-tagline-mid", `${tickerMid - hostBox.top}px`);
    };
    const observer = new ResizeObserver(sync);
    sync();
    // The toolbar itself too: crossing a width tier (the super-narrow one docks the group
    // against the gear) moves the controls without resizing them, which left the ticker
    // bound to where they used to be.
    observer.observe(host);
    observer.observe(corner);
    if (controls) observer.observe(controls);
    if (identity) observer.observe(identity);
    return () => observer.disconnect();
  }, [hasCustomIdentity]);

  /** The stream is only really playing while autoplay is on AND motion is allowed. */
  const playing = presentation.autoplay && !reducedMotion;
  return (
    <header className="vocab-toolbar" ref={toolbar}>
      <div className="vocab-toolbar-row" data-moving-title={movingTitleRef ? "" : undefined}>
        {/* Far left: the app family, while ECOSYSTEM_MENU_AVAILABLE lets it show. */}
        {ECOSYSTEM_MENU_AVAILABLE && (
          <EcosystemMenu open={ecoOpen} onOpenChange={toggleEco} reducedMotion={reducedMotion} />
        )}
        {/* Then the title, which is the difficulty trigger. Settings holds the top-right
            corner — see the right column. */}
        <div className="vocab-toolbar-left" ref={movingTitleRef}>
          {headerIdentity ?? (
            <DifficultyDropdown
              value={filters.difficulty}
              onChange={(difficulty) =>
                onFilters({ ...filters, difficulty, level: errorMarking ? "" : filters.level })
              }
              open={difficultyOpen}
              onOpenChange={setDifficultyOpen}
              levelCounts={metadata?.levelCounts}
              catalogLevels={metadata?.levels}
              total={metadata?.topicTotal}
              locale={locale}
              levelProgress={levelProgress}
            />
          )}
        </div>
        {/* Centre: the three transport controls as bare icons split by two hairlines,
            centred on the top edge. */}
        <div className="vocab-player-controls">
          <button
            className="vocab-icon-button"
            type="button"
            disabled={reducedMotion}
            onClick={() => onPresentation({ ...presentation, autoplay: !presentation.autoplay })}
            aria-label={playing ? "Tạm dừng dòng" : "Phát dòng"}
            aria-pressed={playing}
            data-active={playing || undefined}
          >
            {playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} />}
          </button>
          <span className="vocab-control-sep" aria-hidden="true" />
          <button
            className="vocab-icon-button"
            type="button"
            onClick={ambient.toggle}
            aria-label={ambient.enabled ? "Tắt nhạc nền" : "Bật nhạc nền"}
            aria-pressed={ambient.enabled}
            data-active={ambient.enabled || undefined}
          >
            {ambient.enabled ? <Volume2 size={19} fill="currentColor" /> : <VolumeX size={19} />}
          </button>
          <span className="vocab-control-sep" aria-hidden="true" />
          <button
            className="vocab-icon-button"
            type="button"
            onClick={ambient.nextTrack}
            aria-label="Đổi bài hát nền"
          >
            <Shuffle size={19} />
          </button>
          {import.meta.env.DEV && onExport && (
            <button
              className="vocab-icon-button vocab-export-open"
              type="button"
              onClick={onExport}
              aria-label="Xuất từ này (admin)"
              title="Xuất từ này"
            >
              <Clapperboard size={19} />
            </button>
          )}
          {import.meta.env.DEV && (
            <Link
              className="vocab-icon-button vocab-burst-lab-open"
              to="/burst-lab"
              aria-label="Chọn hiệu ứng lộ từ (dev)"
              title="Reveal burst lab"
            >
              <Sparkles size={19} />
            </Link>
          )}
        </div>
        {/* Right: Settings, now permanently. The two used to trade this corner — the app
            panel took it when the store shipped and Settings stepped back into the panel
            as a tile — but the panel has moved to the far left, so neither has to give way
            and the sheet still pops from HERE. */}
        <button
          className="vocab-icon-button vocab-corner-button"
          type="button"
          ref={toggleButton}
          onClick={() => (open ? close() : onOpen(true))}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={open ? "Đóng tùy chọn" : "Mở tùy chọn luồng từ vựng"}
          data-active={open || undefined}
        >
          {open ? <X size={19} /> : <Settings size={19} />}
        </button>
      </div>
      {/* Now-playing: the shuffle control changes only the background track, so the song's
          name runs ONCE beneath the controls like a news ticker — never looping, fading out
          at both edges. Keyed on the name so each new track replays a single pass. */}
      {ambient.trackName && (
        <div className="vocab-now-playing">
          <span className="vocab-now-playing-run" key={ambient.trackName}>
            {ambient.trackName}
          </span>
        </div>
      )}
      {options.mounted && <PopupScrim closing={options.closing} onDismiss={() => onOpen(false)} />}
      {options.mounted && (
        <section
          id={panelId}
          ref={panelRef}
          className="vocab-options"
          data-closing={options.closing || undefined}
          style={forgetHeight !== null ? { height: forgetHeight } : undefined}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            // Escape steps back one thing at a time: an open forget prompt, then the
            // info, then the sheet itself.
            if (forgetAsked) {
              forgetByKeyboard.current = true;
              cancelForget();
            } else if (infoOpen) toggleInfo();
            else close();
          }}
        >
          <div
            className="vocab-options-zoom"
            ref={zoomRef}
            inert={recallScope !== null || undefined}
            data-info-open={info.mounted || undefined}
            data-info-returned={infoReturned || undefined}
          >
            {/* App info leads the sheet, alone beside the gear's notch and drawn bare, not
              boxed: what the app is (an experiment, AI-written decks, roadmap, cooperation)
              before how to tune it. Tapping it drops the info down in place of the rest. */}
            <button
              type="button"
              className="vocab-info-row"
              aria-expanded={infoOpen}
              aria-controls={infoId}
              onClick={toggleInfo}
            >
              <span className="vocab-info-row-icon" aria-hidden="true">
                🌿
              </span>
              <span className="vocab-info-row-text">
                <strong>Thông tin ứng dụng</strong>
                <small>
                  <span>🧪 Thử nghiệm</span>
                  <span>🤖 Nội dung AI</span>
                  <span>🚀 Lộ trình</span>
                </small>
              </span>
              <ChevronRight size={17} aria-hidden="true" />
            </button>
            {info.mounted && (
              <div
                id={infoId}
                className="vocab-info-drop"
                data-closing={info.closing || undefined}
                style={{ "--dur-info-fold": `${INFO_FOLD_MS}ms` } as React.CSSProperties}
              >
                <AppInfoContent locale={locale ?? "en"} />
              </div>
            )}
            <div className="vocab-options-secondary">
              {/* With only the theme picker left, the picker carries its own label and this
                heading would just say the same word twice. */}
              {SHOW_TOPIC_AND_STYLE_PICKERS && (
                <span className="vocab-group-label">Chủ đề, giao diện và cách hiện đáp án</span>
              )}
              <div className="vocab-select-grid">
                {/* Which kind of card plays (lib/content-types). Only the English deck has
                    more than one kind; an imported pack is always words. */}
                {(locale ?? "en") === "en" && !packPlaying && (
                  <OptionPicker
                    label="Loại thẻ"
                    value={filters.kind ?? DEFAULT_FEED_KIND}
                    options={FEED_KIND_OPTIONS}
                    onChange={(kind) => {
                      const next = isFeedKind(kind) ? kind : DEFAULT_FEED_KIND;
                      if (next === filters.kind) return;
                      if (next === "error-marking") void navigate({ to: "/feed/error-marking" });
                      else if (errorMarking)
                        void navigate({
                          to: "/feed",
                          search: next === "word" ? {} : { kind: next },
                        });
                      else onFilters({ ...filters, kind: next });
                    }}
                  />
                )}
                {errorMarking && (
                  <>
                    <OptionPicker
                      label="Nhóm kỹ năng"
                      value={filters.topic}
                      options={[
                        { id: "", label: "Mọi nhóm kỹ năng" },
                        ...ERROR_FOCUSES.map((focus) => ({
                          id: focus,
                          label: ERROR_FOCUS_LABELS[focus],
                        })),
                      ]}
                      onChange={(topic) => onFilters({ ...filters, topic })}
                    />
                    <OptionPicker
                      label="Trình độ CEFR"
                      value={filters.level}
                      options={[
                        { id: "", label: "Mọi trình độ" },
                        ...CEFR_LEVELS.map((level) => ({ id: level, label: level })),
                      ]}
                      onChange={(level) =>
                        onFilters({
                          ...filters,
                          level: CEFR_LEVELS.find((value) => value === level) ?? "",
                          difficulty: "",
                        })
                      }
                    />
                  </>
                )}
                {SHOW_TOPIC_AND_STYLE_PICKERS && !errorMarking && (
                  <OptionPicker
                    label="Chủ đề"
                    value={filters.topic}
                    options={[
                      { id: "", label: "Mọi chủ đề" },
                      ...(metadata?.topics ?? []).map((topic) => ({
                        id: topic,
                        label: topicLabelVi(topic),
                      })),
                    ]}
                    onChange={(topic) => onFilters({ ...filters, topic })}
                  />
                )}
                <ThemePicker
                  value={presentation.theme}
                  onChange={(theme) => onPresentation({ ...presentation, theme })}
                  dialect={presentation.dialect}
                />
                {SHOW_TOPIC_AND_STYLE_PICKERS && (
                  <OptionPicker
                    label="Cách hiện"
                    value={presentation.style}
                    options={[
                      { id: "mix", label: "Trộn cách hiện" },
                      ...stylePool(presentation.dialect).map((style) => ({
                        id: style.id,
                        label:
                          presentation.dialect === "douyin"
                            ? douyinStyleLabelVi(style.id, style.label)
                            : styleLabelVi(style.id, style.label),
                      })),
                    ]}
                    onChange={(style) =>
                      onPresentation({ ...presentation, style: style as NarrativeStyle | "mix" })
                    }
                  />
                )}
              </div>
            </div>
            <label className="vocab-autoplay">
              <input
                type="checkbox"
                checked={presentation.advance !== false && !reducedMotion}
                disabled={reducedMotion}
                onChange={(event) =>
                  onPresentation({ ...presentation, advance: event.target.checked })
                }
              />{" "}
              Tự động phát luồng
            </label>
            <p className="vocab-options-summary">
              {reducedMotion
                ? "Bạn đang bật chế độ giảm chuyển động, nên gợi ý lật thủ công."
                : presentation.advance === false
                  ? "Mỗi từ sẽ tự phát lại từ đầu cho đến khi bạn vuốt sang từ mới."
                  : "Gợi ý và từ ngữ tự động chạy hết màn hình. Tắt đi để một từ tự phát lại."}
            </p>
            <div className="vocab-pace" role="radiogroup" aria-label="Tốc độ đọc">
              <span className="vocab-pace-label">Tốc độ</span>
              <div className="vocab-pace-options">
                {PACE_OPTIONS.map((option) => {
                  const on = (presentation.pace ?? "normal") === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      data-on={on || undefined}
                      disabled={reducedMotion}
                      onClick={() => onPresentation({ ...presentation, pace: option.id })}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {locale && hasShortCluesSetting(locale) && (
              <label className="vocab-autoplay vocab-dialect">
                <input
                  type="checkbox"
                  checked={!presentation.shortClues}
                  onChange={(event) =>
                    onPresentation({ ...presentation, shortClues: !event.target.checked })
                  }
                />{" "}
                Gợi ý đủ đầy
                <small className="vocab-dialect-note">
                  7 bước tạo dấu ấn đậm hơn, nhớ mau hơn
                </small>
              </label>
            )}
            {/* Grammar only exists on the language decks; the English deck has none. */}
            {locale && locale !== "en" && (
              <label className="vocab-autoplay vocab-dialect">
                <input
                  type="checkbox"
                  checked={!!presentation.expandGrammar}
                  onChange={(event) =>
                    onPresentation({ ...presentation, expandGrammar: event.target.checked })
                  }
                />{" "}
                Luôn mở Nâng cao
                <small className="vocab-dialect-note">
                  Từ nào có phần Nâng cao sẽ mở sẵn, và màn hình đáp án của từ đó dài gấp đôi.
                </small>
              </label>
            )}
            {/* The Douyin dialect only exists on the Chinese host: it swaps the whole
              visual language — palettes, motion presets and highlight reskin — and
              deactivates the default one, so it is offered nowhere else. */}
            {locale === "zh" && (
              <label className="vocab-autoplay vocab-dialect">
                <input
                  type="checkbox"
                  checked={presentation.dialect === "douyin"}
                  onChange={(event) =>
                    onPresentation({
                      ...presentation,
                      // A dialect flip invalidates an allow-list picked from the other
                      // pool; "mix" reopens the full new collection instead.
                      theme: "mix",
                      dialect: event.target.checked ? "douyin" : "default",
                    })
                  }
                />{" "}
                Giao diện Douyin
                <small className="vocab-dialect-note">
                  Tắt toàn bộ giao diện mặc định, chỉ dùng bảng màu, nhịp hoạt hình và hiệu ứng nổi
                  bật kiểu Douyin.
                </small>
              </label>
            )}
            <div
              className="vocab-memory"
              aria-label="Bộ nhớ lượt xem trên thiết bị"
              data-storage-off={memoryOff || undefined}
            >
              <span className="vocab-group-label">Bộ nhớ trên thiết bị</span>
              {/* Distinct words seen, per window: yesterday, today in the middle carrying the
                accent, then the week. The number leads, the window names it, and a window
                with nothing in it is greyed rather than shouting a zero. */}
              <div className="vocab-memory-stats" role="group" aria-label="Ôn lại từ đã xem">
                {(
                  [
                    ["yesterday", "Hôm qua", historyStats.distinctYesterday],
                    ["today", "Hôm nay", historyStats.distinctToday],
                    ["week", "Tuần này", historyStats.distinct7d],
                  ] as const
                ).map(([cell, label, count]) => {
                  const meter = memoryMeter(cell);
                  return (
                    <button
                      key={cell}
                      ref={(node) => {
                        memoryCells.current[cell] = node ?? undefined;
                      }}
                      type="button"
                      data-today={cell === "today" || undefined}
                      data-empty={count === 0 || undefined}
                      aria-haspopup="dialog"
                      aria-label={
                        memoryOff
                          ? `${label}: trình duyệt đang chặn lưu dữ liệu`
                          : `${label}: ${count} từ. Mở để ôn lại`
                      }
                      aria-disabled={memoryOff || undefined}
                      onClick={() =>
                        memoryOff ? requestStorageDialog("memory") : openRecall(cell)
                      }
                    >
                      <span className="vocab-memory-label">{label}</span>
                      <span className="vocab-memory-count">{count}</span>
                      <ArrowUpRight
                        className="vocab-memory-open"
                        size={13}
                        strokeWidth={2.5}
                        aria-hidden="true"
                      />
                      {meter.yes + meter.no > 0 && (
                        <span className="vocab-memory-meter" aria-hidden="true">
                          <i data-kind="yes" style={{ flexGrow: meter.yes }} />
                          <i data-kind="no" style={{ flexGrow: meter.no }} />
                          <i style={{ flexGrow: meter.open }} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="vocab-options-summary">
                {memoryOff
                  ? "Trình duyệt đang chặn lưu dữ liệu, nên lịch sử đọc không được giữ lại."
                  : "Lịch sử đọc chỉ lưu trên thiết bị này. Xoá đi là mất mọi tiến độ."}
              </p>
              {/* Firefox can write the data yet refuse to keep it for good; nothing is greyed
                  for that, but the reader is told the browser may clear it, and how not to. */}
              {storage.state === "ok" && storage.persistDenied && (
                <button
                  type="button"
                  className="vocab-memory-keep"
                  onClick={() => requestStorageDialog("keep")}
                >
                  Trình duyệt có thể tự xoá dữ liệu này. Xem cách giữ lại
                </button>
              )}
            </div>
            <nav aria-label="Điều hướng trang" className="vocab-site-links">
              {/* The social network and its sign-in are switched off at the route level
                (lib/reader-routes ACCOUNT_FEATURES_ENABLED): /community and /auth answer 404,
                so neither has a link here. */}
              {COMMUNITY_AVAILABLE && <Link to="/community">Cộng đồng</Link>}
            </nav>
            {/* Forgetting is the sheet's foot: a strip flush with its bottom edge, never one
              tap — the warning opens inside the strip with cancel and confirm as its two
              halves. Last in the sheet, so nothing sits between it and the edge. */}
            <div className="vocab-forget" data-asked={forgetAsked || undefined}>
              {forgetAsked ? (
                <div role="group" aria-labelledby={`${panelId}-forget`}>
                  <p id={`${panelId}-forget`}>
                    Quên <strong>{seenWords} từ</strong> đã xem trên thiết bị này? Các ô ôn lại, dấu
                    nhớ / quên và tiến độ cấp độ sẽ mất, không khôi phục được.
                  </p>
                  <div className="vocab-forget-actions">
                    <button type="button" ref={forgetCancel} onClick={cancelForget}>
                      Thôi
                    </button>
                    <button
                      type="button"
                      data-danger=""
                      data-armed={forgetArmed || undefined}
                      aria-disabled={!forgetArmed}
                      style={{ "--forget-arm": `${FORGET_ARM_MS}ms` } as React.CSSProperties}
                      onClick={confirmForget}
                    >
                      Xác nhận
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  ref={forgetButton}
                  className="vocab-forget-open"
                  onClick={askForget}
                  disabled={seenWords === 0}
                >
                  Quên lịch sử đã xem
                </button>
              )}
            </div>
          </div>
          {recallScope !== null && (
            <RecallSheet
              history={history}
              initialScope={recallScope}
              now={recallNow}
              marks={recallMarks}
              onMarks={setRecallMarks}
              locale={locale ?? "en"}
              container={panelRef.current}
              scene={zoomRef.current}
              cellFor={cellOfScope}
              fallbackCell={() => zoomCell("week")}
              returnFocus={() => recallReturn.current?.focus({ preventScroll: true })}
              reducedMotion={reducedMotion}
              onClosed={() => setRecallScope(null)}
            />
          )}
        </section>
      )}
    </header>
  );
}
