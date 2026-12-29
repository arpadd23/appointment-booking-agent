// The build-time data module made by web/vite-data.ts.
declare module "virtual:demo-data" {
  import type { ScenarioRecord } from "../../src/scenarios";
  import type { IndexedRecord, IndexedScenario } from "./replay";
  import type { RecordTranslation } from "./translation";

  export const reviewBuild: boolean;
  export const scenarios: Readonly<Record<string, IndexedScenario>>;
  export const records: readonly IndexedRecord[];
  /** Parsed `*.report.json` files; not yet checked. */
  export const reports: readonly unknown[];
  export const loaders: Readonly<Record<string, () => Promise<{ default: ScenarioRecord }>>>;
  export const translationLoaders: Readonly<Record<string, () => Promise<{ default: RecordTranslation }>>>;
}
