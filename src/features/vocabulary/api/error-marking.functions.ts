import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { notFound } from "@tanstack/react-router";
import { servedCatalogFor } from "./catalog.server";
import { errorFeedRequest, readErrorMarkingFeed } from "../lib/error-marking-feed";
import { resolveTarget } from "../lib/target-language";

export const getErrorMarkingFeed = createServerFn({ method: "GET" })
  .validator(errorFeedRequest)
  .handler(({ data }) => {
    const request = getRequest();
    if (resolveTarget(request.headers.get("host") ?? new URL(request.url).host) !== "en")
      throw notFound();
    return readErrorMarkingFeed(servedCatalogFor("en"), data);
  });
