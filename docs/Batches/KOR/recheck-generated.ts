/** Run the Korean generated-pack review from the folder reserved for source batches. */
import {
  defaultCheckerConfig,
  runGeneratedPackRecheck,
} from "../../../scripts/lib/generated-pack-recheck.ts";

runGeneratedPackRecheck(defaultCheckerConfig("ko"));
