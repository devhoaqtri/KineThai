import { createFileRoute, lazyRouteComponent, notFound } from "@tanstack/react-router";
import { getSiteLocale } from "@/features/vocabulary/api/site-locale.functions";
import { errorFeedSearch } from "@/features/vocabulary/lib/error-marking-feed";
import { sitePageHead } from "@/features/vocabulary/lib/target-language";

const ErrorMarkingFeedPage = lazyRouteComponent(
  () => import("@/features/vocabulary/components/ErrorMarkingFeedPage"),
  "ErrorMarkingFeedPage",
);

export const Route = createFileRoute("/feed/error-marking")({
  ssr: "data-only",
  validateSearch: errorFeedSearch,
  loader: async () => {
    const locale = await getSiteLocale();
    if (locale !== "en") throw notFound();
    return { locale };
  },
  head: ({ loaderData }) =>
    sitePageHead(
      loaderData?.locale,
      "Sửa lỗi tiếng Anh",
      "Luyện sửa lỗi tiếng Anh theo trình độ và nhóm kỹ năng.",
    ),
  component: function ErrorMarkingRoute() {
    const filters = Route.useSearch();
    const navigate = Route.useNavigate();
    return (
      <ErrorMarkingFeedPage
        filters={filters}
        onFilters={(search) => void navigate({ search, replace: true })}
      />
    );
  },
});
