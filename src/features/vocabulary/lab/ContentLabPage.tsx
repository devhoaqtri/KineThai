/**
 * /content-lab: look at and tune one content kind at a time. Each kind has its own tab, its
 * own mock deck (./lab-decks) and its own tuning file (lib/content-types/<kind>-tuning.ts), so
 * tuning one never moves another.
 *
 * The cards play in the reader's own card inside a phone-sized frame (/content-lab-play), so
 * they lay out exactly as on a phone. Beside it: the kind's cards, the reader's settings (pace,
 * palette, reduced motion, loop) and the frame's size, the "Tinh chỉnh" panel with every value
 * of the kind's tuning, and the playing card's pages as the stage builder writes them.
 *
 * Tuning: a change is laid over the kind's file in the frame (and in the page list here) a
 * moment after the last edit, and kept in this browser per kind until "Về mặc định". "Chép
 * cấu hình" copies the result as the TypeScript to paste into the kind's tuning file; nothing
 * the lab does reaches a reader until that file changes.
 *
 * Development only (the route answers 404 in a production build).
 *
 * Exports: ContentLabPage
 * Depends on: ./lab-decks, ../lib/content-types (+ tuning), ../lib/presets, ../lib/slot-reel
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { buildCardStages, cardCoda, stageDurationMs } from "../lib/content-types";
import {
  baseTuning,
  mergeTuning,
  QUIZ_KINDS,
  setTuningOverride,
  tuningSource,
  type KindTuning,
  type QuizKind,
  type ReelTuning,
  type SpinLook,
  type TuningOverride,
} from "../lib/content-types/tuning";
import { THEMES } from "../lib/presets";
import { reelSeconds, readingDwellSeconds } from "../lib/slot-reel";
import type { ReadingPace } from "../types";
import { ERROR_FOCUSES, ERROR_FOCUS_LABELS } from "../lib/content-types/error-marking-schema";
import { CEFR_LEVELS } from "../lib/schema";
import {
  LAB_DECKS,
  LAB_KINDS,
  errorLabCards,
  labCards,
  type ErrorLabFilters,
  type LabKind,
} from "./lab-decks";
import "./content-lab.css";

const FRAMES = {
  phone: { label: "Điện thoại 390×844", width: 390, height: 844 },
  small: { label: "Máy nhỏ 360×740", width: 360, height: 740 },
  landscape: { label: "Nằm ngang 844×390", width: 844, height: 390 },
} as const;
type FrameId = keyof typeof FRAMES;

const PACE_LABEL: Record<ReadingPace, string> = { slow: "Chậm", normal: "Vừa", fast: "Nhanh" };

type NumberField<K> = { key: K; label: string; min: number; max: number; step: number };

const REEL_FIELDS: NumberField<keyof ReelTuning>[] = [
  { key: "startS", label: "Chờ trước khi quay (s)", min: 0, max: 2, step: 0.05 },
  { key: "launchCellsPerS", label: "Tốc độ quay ban đầu (ô/s)", min: 4, max: 40, step: 1 },
  { key: "laps", label: "Số vòng", min: 2, max: 6, step: 1 },
  { key: "holdS", label: "Dừng ở mỗi lựa chọn (s)", min: 0.1, max: 1.2, step: 0.02 },
  { key: "moveS", label: "Chuyển sang ô kế (s)", min: 0.05, max: 0.8, step: 0.01 },
  { key: "restS", label: "Nghỉ trên ? (s)", min: 0, max: 3, step: 0.1 },
  {
    key: "staticStaggerS",
    label: "Giảm chuyển động: cách nhau (s)",
    min: 0.05,
    max: 1,
    step: 0.01,
  },
  { key: "staticRestS", label: "Giảm chuyển động: nghỉ cuối (s)", min: 0, max: 4, step: 0.1 },
];

const LOOK_FIELDS: NumberField<keyof SpinLook>[] = [
  { key: "windowRows", label: "Số hàng trong khung", min: 3, max: 7, step: 2 },
  { key: "sizeScale", label: "Cỡ chữ so với gợi ý", min: 0.6, max: 1.6, step: 0.05 },
  { key: "maxFontPx", label: "Cỡ chữ tối đa (px)", min: 30, max: 100, step: 1 },
  { key: "cellEm", label: "Chiều cao mỗi hàng (em)", min: 1, max: 2, step: 0.02 },
  { key: "gapEm", label: "Khoảng cách tới khung (em)", min: 0, max: 1, step: 0.02 },
  { key: "framePadEm", label: "Lề trong khung (em)", min: 0, max: 1, step: 0.02 },
  { key: "neighbourOpacity", label: "Độ mờ hàng bên cạnh", min: 0, max: 1, step: 0.05 },
  { key: "slotRuleEm", label: "Độ dày vạch khung (em)", min: 0, max: 0.2, step: 0.01 },
];

const LABEL_FIELDS: { key: keyof KindTuning["labels"]; label: string }[] = [
  { key: "teaser", label: "Trang gợi ý" },
  { key: "definition", label: "Trang nghĩa" },
  { key: "spin", label: "Trang quay" },
  { key: "anticipation", label: "Trang đoán" },
  { key: "reveal", label: "Trang đáp án" },
];

const TEASER_VARIANTS = [
  "underline",
  "color",
  "frame",
  "sweep",
  "pulse",
  "outline",
  "jiggle",
] as const;

const STORE_KEY = "kinemedia.content-lab.tuning";

/** @returns What `draft` changes against the kind's file, section by section. */
function diffTuning(kind: QuizKind, draft: KindTuning): TuningOverride {
  const base = baseTuning(kind);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(draft) as (keyof KindTuning)[]) {
    const value = draft[key];
    const was = base[key];
    if (value && typeof value === "object") {
      const changed = Object.fromEntries(
        Object.entries(value).filter(
          ([inner, next]) => (was as Record<string, unknown>)[inner] !== next,
        ),
      );
      if (Object.keys(changed).length) out[key] = changed;
    } else if (value !== was) out[key] = value;
  }
  return out as TuningOverride;
}

function readStore(): Partial<Record<LabKind, TuningOverride>> {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Partial<
      Record<LabKind, TuningOverride>
    >;
  } catch {
    return {};
  }
}

function writeStore(value: Partial<Record<LabKind, TuningOverride>>) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(value));
  } catch {
    // A private window: the tuning lasts the visit only.
  }
}

export function ContentLabPage() {
  const [kind, setKind] = useState<LabKind>("phrasal");
  const [errorFilters, setErrorFilters] = useState<ErrorLabFilters>({});
  const spinKind = kind === "error-marking" ? null : kind;
  const cards = useMemo(
    () => (kind === "error-marking" ? errorLabCards(errorFilters) : labCards(kind)),
    [kind, errorFilters],
  );
  const availableLevels = useMemo(() => {
    const levels = new Set(errorLabCards({ focus: errorFilters.focus }).map((card) => card.level));
    return CEFR_LEVELS.filter((level) => levels.has(level));
  }, [errorFilters.focus]);
  const [selected, setSelected] = useState(cards[0]!.id);
  const [onScreen, setOnScreen] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const [pace, setPace] = useState<ReadingPace>("normal");
  const [theme, setTheme] = useState("mix");
  const [reduced, setReduced] = useState(false);
  const [loop, setLoop] = useState(false);
  const [frame, setFrame] = useState<FrameId>("phone");
  const [nonce, setNonce] = useState(0);
  const iframe = useRef<HTMLIFrameElement>(null);
  const changeErrorFilters = (next: ErrorLabFilters) => {
    const matches = errorLabCards(next);
    const filters = matches.length ? next : { focus: next.focus };
    const first = matches[0] ?? errorLabCards(filters)[0]!;
    setErrorFilters(filters);
    setSelected(first.id);
    setOnScreen(null);
  };

  // Tuning: what the panel shows (draft, per kind) and what the frame plays (applied), which
  // follows the draft a moment after the last edit so a slider drag reloads the frame once.
  const [overrides, setOverrides] = useState<Partial<Record<LabKind, TuningOverride>>>({});
  const [applied, setApplied] = useState<Partial<Record<LabKind, TuningOverride>>>({});
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const stored = readStore();
    setOverrides(stored);
    setApplied(stored);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      setApplied(overrides);
      writeStore(overrides);
    }, 450);
    return () => clearTimeout(timer);
  }, [overrides]);
  const base = baseTuning(spinKind ?? "phrasal");
  const draft = useMemo(
    () => mergeTuning(base, spinKind ? overrides[spinKind] : null),
    [base, spinKind, overrides],
  );
  const live = useMemo(
    () => mergeTuning(base, spinKind ? applied[spinKind] : null),
    [base, spinKind, applied],
  );
  // This page's own copy of the tuning (for the page list below) follows what the frame plays.
  for (const each of QUIZ_KINDS) setTuningOverride(each, applied[each] ?? null);
  const appliedOverride = spinKind ? applied[spinKind] : null;
  const changedCount = useMemo(() => {
    if (!spinKind) return 0;
    const diff = diffTuning(spinKind, draft) as Record<string, unknown>;
    return Object.values(diff).reduce<number>(
      (sum, value) => sum + (value && typeof value === "object" ? Object.keys(value).length : 1),
      0,
    );
  }, [spinKind, draft]);

  const edit = (next: KindTuning) => {
    if (!spinKind) return;
    if (onScreen) setSelected(onScreen);
    setCopied(false);
    setOverrides((all) => ({ ...all, [spinKind]: diffTuning(spinKind, next) }));
  };
  const editReel = (key: keyof ReelTuning, value: number) =>
    edit({ ...draft, reel: { ...draft.reel, [key]: value } });
  const editLook = (key: keyof SpinLook, value: number) =>
    edit({ ...draft, look: { ...draft.look, [key]: value } });

  // The frame reports the card it is showing; the list follows it as cards play on.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; id?: string; playing?: boolean } | null;
      if (
        event.origin !== window.location.origin ||
        event.source !== iframe.current?.contentWindow ||
        data?.type !== "content-lab-card"
      )
        return;
      if (data.id) setOnScreen(data.id);
      if (typeof data.playing === "boolean") setPlaying(data.playing);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  /** A setting change starts the frame over on the card that is playing, not the first. */
  const restartHere = () => {
    if (onScreen) setSelected(onScreen);
  };

  const send = (cmd: "play" | "pause" | "next" | "prev") =>
    iframe.current?.contentWindow?.postMessage(
      { type: "content-lab", cmd },
      window.location.origin,
    );

  // Choosing a card, a setting or a tuning starts the frame over on the chosen card.
  const src = useMemo(() => {
    const query = new URLSearchParams({
      kind,
      card: selected,
      pace,
      theme,
      n: String(nonce),
      ...(reduced ? { reduced: "true" } : {}),
      ...(loop ? { loop: "true" } : {}),
      ...(kind === "error-marking" && errorFilters.focus ? { focus: errorFilters.focus } : {}),
      ...(kind === "error-marking" && errorFilters.level ? { level: errorFilters.level } : {}),
      ...(appliedOverride && Object.keys(appliedOverride).length
        ? { t: JSON.stringify(appliedOverride) }
        : {}),
    });
    return `/content-lab-play?${query}`;
  }, [kind, selected, pace, theme, reduced, loop, nonce, appliedOverride, errorFilters]);

  const shown = cards.find((card) => card.id === (onScreen ?? selected)) ?? cards[0]!;
  // The page list reads the tuning the frame is playing.
  const stages = useMemo(
    () => buildCardStages(shown, "detective"),
    // `applied` is read through the tuning module, set above on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, applied],
  );
  const size = FRAMES[frame];

  return (
    <main className="content-lab">
      <aside className="content-lab-side">
        <h1>Content lab</h1>
        <div className="content-lab-tabs" role="tablist">
          {LAB_KINDS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={kind === id}
              onClick={() => {
                setKind(id);
                setSelected(
                  (id === "error-marking" ? errorLabCards(errorFilters) : labCards(id))[0]!.id,
                );
                setOnScreen(null);
                setCopied(false);
              }}
            >
              {LAB_DECKS[id].label}
            </button>
          ))}
        </div>
        {kind === "error-marking" && (
          <div className="content-lab-filters">
            <label>
              Nhóm kỹ năng
              <select
                value={errorFilters.focus ?? ""}
                onChange={(event) =>
                  changeErrorFilters({
                    ...errorFilters,
                    focus: ERROR_FOCUSES.find((focus) => focus === event.target.value),
                  })
                }
              >
                <option value="">Tất cả</option>
                {ERROR_FOCUSES.map((focus) => (
                  <option key={focus} value={focus}>
                    {ERROR_FOCUS_LABELS[focus]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Trình độ CEFR
              <select
                value={errorFilters.level ?? ""}
                onChange={(event) =>
                  changeErrorFilters({
                    ...errorFilters,
                    level: availableLevels.find((level) => level === event.target.value),
                  })
                }
              >
                <option value="">Tất cả</option>
                {availableLevels.map((level) => (
                  <option key={level}>{level}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        <ol className="content-lab-cards">
          {cards.map((card) => (
            <li key={card.id}>
              <button
                type="button"
                data-selected={card.id === shown.id || undefined}
                onClick={() => {
                  setSelected(card.id);
                  setOnScreen(null);
                  setNonce((value) => value + 1);
                }}
              >
                <span className="content-lab-card-copy">
                  <span>{card.word}</span>
                  {card.kind === "error-marking" && <small>{ERROR_FOCUS_LABELS[card.focus]}</small>}
                </span>
                <small>{card.level}</small>
              </button>
            </li>
          ))}
        </ol>
      </aside>

      <section className="content-lab-stage">
        <div className="content-lab-transport">
          <button type="button" onClick={() => send("prev")}>
            ← Thẻ trước
          </button>
          <button type="button" onClick={() => send(playing ? "pause" : "play")}>
            {playing ? "Tạm dừng" : "Phát"}
          </button>
          <button type="button" onClick={() => setNonce((value) => value + 1)}>
            Phát lại thẻ này
          </button>
          <button type="button" onClick={() => send("next")}>
            Thẻ sau →
          </button>
        </div>
        <iframe
          key={src}
          ref={iframe}
          title="Thẻ đang phát"
          src={src}
          width={size.width}
          height={size.height}
          className="content-lab-frame"
        />
      </section>

      <aside className="content-lab-panel">
        <h2>Cài đặt người đọc</h2>
        <label>
          Tốc độ
          <select
            value={pace}
            onChange={(event) => {
              restartHere();
              setPace(event.target.value as ReadingPace);
            }}
          >
            {(Object.keys(PACE_LABEL) as ReadingPace[]).map((id) => (
              <option key={id} value={id}>
                {PACE_LABEL[id]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Giao diện
          <select
            value={theme}
            onChange={(event) => {
              restartHere();
              setTheme(event.target.value);
            }}
          >
            <option value="mix">Trộn</option>
            {THEMES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label} ({item.tone === "light" ? "sáng" : "tối"})
              </option>
            ))}
          </select>
        </label>
        <label>
          Khung
          <select
            value={frame}
            onChange={(event) => {
              restartHere();
              setFrame(event.target.value as FrameId);
            }}
          >
            {(Object.keys(FRAMES) as FrameId[]).map((id) => (
              <option key={id} value={id}>
                {FRAMES[id].label}
              </option>
            ))}
          </select>
        </label>
        <label className="content-lab-check">
          <input
            type="checkbox"
            checked={reduced}
            onChange={(event) => {
              restartHere();
              setReduced(event.target.checked);
            }}
          />
          Giảm chuyển động
        </label>
        {reduced && (
          <p className="content-lab-hint">
            Như trong app: thẻ không tự chạy, chạm nửa phải khung để lật trang.
          </p>
        )}
        <label className="content-lab-check">
          <input
            type="checkbox"
            checked={loop}
            onChange={(event) => {
              restartHere();
              setLoop(event.target.checked);
            }}
          />
          Lặp lại thẻ này
        </label>

        {spinKind && (
          <details className="content-lab-tuning" open>
            <summary>
              Tinh chỉnh: {LAB_DECKS[kind].label}{" "}
              <small>
                ({changedCount ? `${changedCount} giá trị đã đổi` : "đang dùng file"} ·{" "}
                <code>{kind}-tuning.ts</code>)
              </small>
            </summary>
            <div className="content-lab-tuning-actions">
              <button
                type="button"
                disabled={!changedCount}
                onClick={() => {
                  restartHere();
                  setCopied(false);
                  setOverrides((all) => ({ ...all, [kind]: {} }));
                }}
              >
                Về mặc định
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(tuningSource(spinKind, draft))
                    .then(() => setCopied(true))
                    .catch(() => setCopied(true));
                }}
              >
                Chép cấu hình
              </button>
            </div>
            {copied && (
              <textarea
                className="content-lab-source"
                readOnly
                rows={8}
                value={tuningSource(spinKind, draft)}
                onFocus={(event) => event.target.select()}
              />
            )}

            <h3>Vòng quay</h3>
            {REEL_FIELDS.map((field) => (
              <Slider
                key={field.key}
                field={field}
                value={draft.reel[field.key]}
                changed={draft.reel[field.key] !== base.reel[field.key]}
                onChange={(value) => editReel(field.key, value)}
              />
            ))}
            <h3>Giao diện vòng quay</h3>
            {LOOK_FIELDS.map((field) => (
              <Slider
                key={field.key}
                field={field}
                value={draft.look[field.key]}
                changed={draft.look[field.key] !== base.look[field.key]}
                onChange={(value) => editLook(field.key, value)}
              />
            ))}
            <h3>Trang và nhãn</h3>
            {LABEL_FIELDS.map((field) => (
              <label
                key={field.key}
                data-changed={draft.labels[field.key] !== base.labels[field.key] || undefined}
              >
                {field.label}
                <input
                  type="text"
                  value={draft.labels[field.key]}
                  onChange={(event) =>
                    edit({ ...draft, labels: { ...draft.labels, [field.key]: event.target.value } })
                  }
                />
              </label>
            ))}
            <label>
              Cách làm nổi từ tiếng Anh ở trang gợi ý
              <select
                value={draft.teaserVariant}
                onChange={(event) =>
                  edit({
                    ...draft,
                    teaserVariant: event.target.value as KindTuning["teaserVariant"],
                  })
                }
              >
                {TEASER_VARIANTS.map((variant) => (
                  <option key={variant} value={variant}>
                    {variant}
                  </option>
                ))}
              </select>
            </label>
            <label className="content-lab-check">
              <input
                type="checkbox"
                checked={draft.litAnswerPart}
                onChange={(event) => edit({ ...draft, litAnswerPart: event.target.checked })}
              />
              Đáp án làm sáng từ được hỏi
            </label>
            <label>
              Sau đáp án
              <select
                value={draft.coda}
                onChange={(event) =>
                  edit({ ...draft, coda: event.target.value as KindTuning["coda"] })
                }
              >
                <option value="spelling">Đánh vần từng chữ</option>
                <option value="none">Không có, sang thẻ sau</option>
              </select>
            </label>
            <Slider
              field={{
                key: "mixEvery",
                label: "Trong luồng trộn: 1 thẻ mỗi … thẻ (0 = không trộn)",
                min: 0,
                max: 20,
                step: 1,
              }}
              value={draft.mixEvery}
              changed={draft.mixEvery !== base.mixEvery}
              onChange={(value) => edit({ ...draft, mixEvery: value })}
            />
          </details>
        )}

        <h2>
          {shown.word} <small>{shown.id}</small>
        </h2>
        <ol className="content-lab-pages">
          {stages.map((stage) => {
            const own = stageDurationMs(stage, reduced);
            return (
              <li key={stage.id}>
                <b>{stage.label}</b> <code>{stage.id}</code>
                {stage.spin ? (
                  <p>
                    {[
                      stage.spin.before,
                      `[${stage.spin.options.join(" · ")}] → ?`,
                      stage.spin.after,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    <br />
                    <small>
                      reel {reelSeconds(stage.spin.options.length, live.reel).toFixed(2)} s, mỗi lựa
                      chọn {readingDwellSeconds(live.reel).toFixed(2)} s, trang{" "}
                      {((own ?? 0) / 1000).toFixed(2)} s × tốc độ
                    </small>
                  </p>
                ) : (
                  <p>
                    {stage.text}
                    {stage.dataEmphasis?.length ? (
                      <small> · sáng: {stage.dataEmphasis.join(", ")}</small>
                    ) : stage.errorScene && own ? (
                      <small> · {(own / 1000).toFixed(2)} s × tốc độ</small>
                    ) : stage.reveal ? null : (
                      <small className="content-lab-dark"> · không có từ sáng</small>
                    )}
                    {stage.secondaryEmphasis ? (
                      <small>
                        {" "}
                        · {stage.secondaryEmphasis.variant}: {stage.secondaryEmphasis.phrase}
                      </small>
                    ) : null}
                  </p>
                )}
              </li>
            );
          })}
          {cardCoda(shown) === "spelling" && (
            <li>
              <b>Đánh vần</b> <code>spelling</code>
            </li>
          )}
        </ol>
      </aside>
    </main>
  );
}

/** One tuning number: a slider and the exact value beside it. */
function Slider<K extends string>({
  field,
  value,
  changed,
  onChange,
}: {
  field: NumberField<K>;
  value: number;
  changed: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className="content-lab-slider" data-changed={changed || undefined}>
      <span>
        {field.label} <output>{value}</output>
      </span>
      <input
        type="range"
        min={field.min}
        max={field.max}
        step={field.step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}
