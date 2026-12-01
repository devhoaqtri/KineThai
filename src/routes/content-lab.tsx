import { createFileRoute, lazyRouteComponent, notFound } from "@tanstack/react-router";

/**
 * Look at and tune one content kind at a time (phrasal verbs, and the kinds after them) on
 * mock cards played in the reader's own card, in a phone-sized frame.
 *
 * Development only: a production build answers 404 here and carries none of the page.
 */
export const Route = createFileRoute("/content-lab")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  head: () => ({
    meta: [{ name: "robots", content: "noindex, nofollow" }, { title: "Content lab" }],
  }),
  component: import.meta.env.DEV
    ? lazyRouteComponent(() => import("@/features/vocabulary/lab/ContentLabPage"), "ContentLabPage")
    : () => null,
});
