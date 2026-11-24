// The build-time data module made by web/vite-data.ts.
declare module "virtual:demo-data" {
  import type { OutcomeCheck, ScenarioRecord, ScenarioTag } from "../../src/scenarios";

  export const reviewBuild: boolean;
  export const scenarios: Readonly<
    Record<
      string,
      {
        readonly title: string;
        readonly summary: string;
        readonly tags: readonly ScenarioTag[];
        readonly checks: readonly { readonly kind: OutcomeCheck["kind"] }[];
      }
    >
  >;
  export const records: readonly (readonly [file: string, scenarioId: string, agentModel: string, passed: boolean])[];
  /** Parsed `*.report.json` files; not yet checked. */
  export const reports: readonly unknown[];
  export const loaders: Readonly<Record<string, () => Promise<{ default: ScenarioRecord }>>>;
}
