import { createFileRoute, lazyRouteComponent, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { ERROR_FOCUSES } from "@/features/vocabulary/lib/content-types/error-marking-schema";
import { CEFR_LEVELS } from "@/features/vocabulary/lib/schema";

/**
 * The frame /content-lab plays its mock cards in: full screen, so the card lays out for the
 * frame's own size. Development only: a production build answers 404 here.
 */
const searchSchema = () =>
  z.object({
    kind: z.enum(["phrasal", "collocation", "error-marking"]).catch("phrasal"),
    /** The lab's tuning override, as JSON. */
    t: z.string().max(4000).optional(),
    card: z.string().max(80).optional(),
    focus: z.enum(ERROR_FOCUSES).optional().catch(undefined),
    level: z.enum(CEFR_LEVELS).optional().catch(undefined),
    pace: z.enum(["slow", "normal", "fast"]).optional(),
    theme: z.string().max(80).optional(),
    reduced: z.coerce.boolean().optional(),
    loop: z.coerce.boolean().optional(),
    n: z.coerce.number().int().nonnegative().optional(),
  });

const Play = import.meta.env.DEV
  ? lazyRouteComponent(() => import("@/features/vocabulary/lab/ContentLabPlay"), "ContentLabPlay")
  : () => null;

export const Route = createFileRoute("/content-lab-play")({
  validateSearch: (import.meta.env.DEV ? searchSchema() : z.object({})) as ReturnType<
    typeof searchSchema
  >,
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  head: () => ({
    meta: [{ name: "robots", content: "noindex, nofollow" }, { title: "Content lab frame" }],
  }),
  component: function ContentLabPlayRoute() {
    const search = Route.useSearch();
    return <Play search={search} />;
  },
});
