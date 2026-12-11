/** Run the Chinese generated-pack review from the folder that owns the source batches. */
import {
  defaultCheckerConfig,
  runGeneratedPackRecheck,
} from "../../../scripts/lib/generated-pack-recheck.ts";

runGeneratedPackRecheck(defaultCheckerConfig("zh"));
