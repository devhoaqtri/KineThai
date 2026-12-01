import { createFileRoute, lazyRouteComponent, notFound } from "@tanstack/react-router";
import { z } from "zod";

/**
 * The frame /content-lab plays its mock cards in: full screen, so the card lays out for the
 * frame's own size. Development only: a production build answers 404 here.
 */
const searchSchema = () =>
  z.object({
    kind: z.enum(["phrasal", "collocation"]).catch("phrasal"),
    /** The lab's tuning override, as JSON. */
    t: z.string().max(4000).optional(),
    card: z.string().max(80).optional(),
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
