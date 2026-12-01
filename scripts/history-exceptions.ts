// The history check's named exceptions: single findings in old commits that the Owner decided to
// leave in the history and allow by name. The CLI in check-history.ts applies this list.
//
// An exception allows one finding only: the same commit (its full hash), the same file, the same
// kind and the same value as found, letter case included. The same value in any other commit or
// file is still a finding. Never add a whole domain, pattern, commit or file here.
//
// This file is scanned by the history check itself, so each value is put together at run time and
// the source text never holds an address the check would report.

import type { FindingException } from "./history-check";

const AT = "@";
const address = (local: string, domain: string): string => [local, domain].join(AT);

// Full hashes, not the 12-character prefix the report prints: a prefix can come to name another
// commit as the history grows, a full hash cannot.
// "Scope the Front desk per Customer; add move, cancel and Handoff (slice 2)"
const SLICE_2_COMMIT = "d566dff29d9e04a2a5f30c7ec735acc160052d1d";
// "Add scaffold and Front desk booking core (slices 0-1)"
const SLICES_0_1_COMMIT = "dce0c176ca25b09661bc92a0f040f29e55e2cff8";

const FICTIONAL_TEST_ADDRESS =
  "fictional test address on the reserved example domain, removed in a later commit; " +
  "the Owner's decision of 2026-12-01: named exception, history not rewritten";

export const NAMED_FINDING_EXCEPTIONS: readonly FindingException[] = [
  { commit: SLICE_2_COMMIT, file: "src/demo-company.test.ts", value: address("zoltan.horvath", "example.hu") },
  { commit: SLICE_2_COMMIT, file: "src/front-desk/customer-desk.test.ts", value: address("someone.else", "example.hu") },
  { commit: SLICE_2_COMMIT, file: "src/front-desk/customer-desk.test.ts", value: address("Peter.Nagy", "Example.HU") },
  { commit: SLICE_2_COMMIT, file: "src/front-desk/customer-desk.test.ts", value: address("peter.nagy", "example.hu") },
  { commit: SLICE_2_COMMIT, file: "src/front-desk/test-support.ts", value: address("peter.nagy", "example.hu") },
  { commit: SLICES_0_1_COMMIT, file: "src/demo-company.test.ts", value: address("zoltan.horvath", "example.hu") },
].map((entry) => ({ ...entry, kind: "email" as const, reason: FICTIONAL_TEST_ADDRESS }));
