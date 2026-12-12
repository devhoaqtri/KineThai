import { createFileRoute, lazyRouteComponent, notFound } from "@tanstack/react-router";
import { getSiteLocale } from "@/features/vocabulary/api/site-locale.functions";
import { errorFeedSearch } from "@/features/vocabulary/lib/error-marking-feed";
import { sitePageHead } from "@/features/vocabulary/lib/target-language";

const VocabularyFeedPage = lazyRouteComponent(
  () => import("@/features/vocabulary/components/VocabularyFeedPage"),
  "VocabularyFeedPage",
);

export const Route = createFileRoute("/feed/error-marking")({
  ssr: "data-only",
  validateSearch: errorFeedSearch,
  loader: async () => {
    const locale = await getSiteLocale();
    if (locale !== "en") throw notFound();
    return { locale };
  },
  head: ({ loaderData }) => sitePageHead(loaderData?.locale),
  component: function ErrorMarkingRoute() {
    const filters = Route.useSearch();
    const navigate = Route.useNavigate();
    return (
      <VocabularyFeedPage
        locale="en"
        errorFilters={filters}
        onErrorFilters={(search) => void navigate({ search, replace: true, resetScroll: false })}
      />
    );
  },
});
