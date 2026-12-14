import { z } from "zod";
import { ERROR_FOCUSES } from "./content-types/error-marking-schema";
import { CEFR_LEVELS } from "./schema";

export const errorFeedSearch = z.object({
  focus: z.enum(ERROR_FOCUSES).optional().catch(undefined),
  level: z.enum(CEFR_LEVELS).optional().catch(undefined),
});
export type ErrorFeedFilters = z.infer<typeof errorFeedSearch>;
