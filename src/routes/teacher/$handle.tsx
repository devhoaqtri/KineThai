import { createFileRoute, lazyRouteComponent, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { authorLevelSearch } from "@/features/vocabulary/lab/author-lesson-filters";
import { getSiteLocale } from "@/features/vocabulary/api/site-locale.functions";
import { sitePageHead } from "@/features/vocabulary/lib/target-language";

export const Route = createFileRoute("/teacher/$handle")({
  ssr: "data-only",
  validateSearch: z.object({ teacherLevel: authorLevelSearch }),
  beforeLoad: ({ params }) => {
    if (params.handle !== "nova-rae") throw notFound();
  },
  loader: async () => {
    const locale = await getSiteLocale();
    if (locale !== "en") throw notFound();
    return { locale };
  },
  head: ({ loaderData }) => ({
    meta: [
      ...sitePageHead(loaderData?.locale, "Nova Rae").meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: lazyRouteComponent(
    () => import("@/features/vocabulary/lab/TeacherProfilePreview"),
    "TeacherProfilePreview",
  ),
});
