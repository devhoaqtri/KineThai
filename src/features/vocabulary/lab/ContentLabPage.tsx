/**
 * /content-lab: look at and tune one content kind at a time. Each kind has its own tab and
 * its own mock deck (./lab-decks), so tuning one never moves another.
 *
 * The cards play in the reader's own card inside a phone-sized frame (/content-lab-play), so
 * they lay out exactly as on a phone. Beside it: the kind's cards, the controls that change
 * what a reader could change (pace, palette, reduced motion, loop) plus the frame's size, and
 * the selected card's pages as the stage builder writes them, with the spin's options and
 * timings, which is what a tuning pass reads.
 *
 * Development only (the route answers 404 in a production build).
 *
 * Exports: ContentLabPage
 * Depends on: ./lab-decks, ../lib/content-types, ../lib/presets, ../lib/particle-reel
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { buildCardStages, stageDurationMs } from "../lib/content-types";
import { THEMES } from "../lib/presets";
import { reelSeconds, readingDwellSeconds } from "../lib/particle-reel";
import type { ReadingPace } from "../types";
import { LAB_DECKS, LAB_KINDS, labCards, type LabKind } from "./lab-decks";
import "./content-lab.css";

const FRAMES = {
  phone: { label: "Điện thoại 390×844", width: 390, height: 844 },
  small: { label: "Máy nhỏ 360×740", width: 360, height: 740 },
  landscape: { label: "Nằm ngang 844×390", width: 844, height: 390 },
} as const;
type FrameId = keyof typeof FRAMES;

const PACE_LABEL: Record<ReadingPace, string> = { slow: "Chậm", normal: "Vừa", fast: "Nhanh" };

export function ContentLabPage() {
  const [kind, setKind] = useState<LabKind>("phrasal");
  const cards = useMemo(() => labCards(kind), [kind]);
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

  // The frame reports the card it is showing; the list follows it as cards play on.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; id?: string; playing?: boolean } | null;
      if (event.origin !== window.location.origin || data?.type !== "content-lab-card") return;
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

  // Choosing a card (or any setting) starts the frame over on the chosen card.
  const src = useMemo(() => {
    const query = new URLSearchParams({
      kind,
      card: selected,
      pace,
      theme,
      n: String(nonce),
      ...(reduced ? { reduced: "true" } : {}),
      ...(loop ? { loop: "true" } : {}),
    });
    return `/content-lab-play?${query}`;
  }, [kind, selected, pace, theme, reduced, loop, nonce]);

  const shown = cards.find((card) => card.id === (onScreen ?? selected)) ?? cards[0]!;
  const stages = useMemo(() => buildCardStages(shown, "detective"), [shown]);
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
                setSelected(labCards(id)[0]!.id);
                setOnScreen(null);
              }}
            >
              {LAB_DECKS[id].label}
            </button>
          ))}
        </div>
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
                <span>{card.word}</span>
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
        <h2>Cài đặt</h2>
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
                    {stage.spin.base} + [{stage.spin.options.join(" · ")}] → ?
                    <br />
                    <small>
                      reel {reelSeconds(stage.spin.options.length).toFixed(2)} s, mỗi lựa chọn{" "}
                      {readingDwellSeconds().toFixed(2)} s, trang {((own ?? 0) / 1000).toFixed(2)} s
                      × tốc độ
                    </small>
                  </p>
                ) : (
                  <p>
                    {stage.text}
                    {stage.dataEmphasis?.length ? (
                      <small> · sáng: {stage.dataEmphasis.join(", ")}</small>
                    ) : stage.reveal ? null : (
                      <small className="content-lab-dark"> · không có từ sáng</small>
                    )}
                    {stage.secondaryEmphasis ? (
                      <small> · gạch: {stage.secondaryEmphasis.phrase}</small>
                    ) : null}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </aside>
    </main>
  );
}
