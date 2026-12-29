import { useEffect, useMemo, useState } from "react";
import type { ScenarioRecord } from "../../src/scenarios";
import { InfoIcon, WarningIcon } from "./components/Icons";
import { MeasuredResults } from "./components/MeasuredResults";
import { Player } from "./components/Player";
import { RecordingChooser } from "./components/RecordingChooser";
import { ScenarioPicker } from "./components/ScenarioPicker";
import { firstScreenResult, type ModelResult } from "./measured";
import { buildCatalogue, playsOf, type RecordEntry } from "./replay";
import { recordedLang, useStrings } from "./components/useStrings";

type Props = {
  readonly entries: readonly RecordEntry[];
  readonly loadRecord: (file: string) => Promise<ScenarioRecord>;
  readonly results: readonly ModelResult[];
  readonly reviewBuild: boolean;
};

function scenarioIdFromHash(): string {
  return decodeURIComponent(window.location.hash.replace(/^#/, ""));
}

/** The record of one file, loaded when the file changes. */
function useRecord(file: string | undefined, loadRecord: Props["loadRecord"]) {
  const [state, setState] = useState<{ file: string; record?: ScenarioRecord; failed?: boolean } | undefined>();
  useEffect(() => {
    if (file === undefined) return;
    let current = true;
    loadRecord(file).then(
      (record) => current && setState({ file, record }),
      () => current && setState({ file, failed: true }),
    );
    return () => {
      current = false;
    };
  }, [file, loadRecord]);
  return state?.file === file ? state : undefined;
}

/** The link back to the portfolio site's main page, in the same tab. */
function BackToPortfolio() {
  const strings = useStrings();
  return (
    <p className="back">
      <a className="back-link" href={strings.page.backToPortfolioHref}>
        <span aria-hidden="true">←</span> {strings.page.backToPortfolio}
      </a>
    </p>
  );
}

export function App({ entries, loadRecord, results, reviewBuild }: Props) {
  const strings = useStrings();
  const catalogue = useMemo(() => buildCatalogue(entries, strings.lang), [entries, strings.lang]);
  const [scenarioId, setScenarioId] = useState(() => {
    const fromHash = scenarioIdFromHash();
    if (catalogue.scenarios.some((scenario) => scenario.scenarioId === fromHash)) return fromHash;
    return catalogue.featured[0] ?? catalogue.scenarios[0]?.scenarioId ?? "";
  });
  // The model the visitor chose last; kept across Scenarios that this model played.
  const [model, setModel] = useState<string | undefined>();
  const [playIndex, setPlayIndex] = useState(0);

  const scenario = catalogue.scenarios.find((candidate) => candidate.scenarioId === scenarioId) ?? catalogue.scenarios[0];
  const modelPlays = scenario ? playsOf(scenario, model) : undefined;
  const play = modelPlays?.plays[playIndex] ?? modelPlays?.plays[0];
  const loaded = useRecord(play?.file, loadRecord);

  const selectScenario = (id: string) => {
    setScenarioId(id);
    setPlayIndex(0);
    try {
      window.history.replaceState(null, "", `#${encodeURIComponent(id)}`);
    } catch {
      // A sandboxed embed may refuse; the page works without the address.
    }
  };

  const result = firstScreenResult(results, strings, { reviewBuild });
  const notice =
    catalogue.data === "stand-in" ? strings.page.standInNotice.body : catalogue.data === "mixed" ? strings.page.standInNotice.mixedBody : undefined;

  return (
    <div className="page">
      <header className="intro">
        <div className="intro-main">
          <div className="intro-links">
            <BackToPortfolio />
            <a className="study-link" href={strings.page.caseStudyHref}>
              {strings.page.caseStudy} <span aria-hidden="true">→</span>
            </a>
          </div>
          <h1>{strings.page.heading}</h1>
        </div>
        <div className="intro-side">
          <p className="lead lead--top">{strings.page.lead}</p>
          <div className="no-model">
            <InfoIcon />
            <div>
              <p>
                <strong>{result?.outcome ?? strings.page.noModelHere}</strong>
                {result?.handedOff && <> {result.handedOff}</>}
                {strings.page.recordedLanguage !== null && <> {strings.page.recordedLanguage}</>}
                {results.length > 0 && (
                  <>
                    {" "}
                    <a href="#meresek">{strings.page.toResults}</a>
                  </>
                )}
              </p>
              {result && <p className="result-meaning result-meaning--top">{strings.page.result.meaning}</p>}
            </div>
          </div>
          {reviewBuild && (
            <aside className="notice-box notice-box--review" aria-labelledby="review-title">
              <WarningIcon />
              <p>
                <strong id="review-title">{strings.page.reviewNotice.title}</strong> {strings.page.reviewNotice.body}
              </p>
            </aside>
          )}
          {notice !== undefined && (
            <aside className="notice-box" aria-labelledby="stand-in-title">
              <WarningIcon />
              <p>
                <strong id="stand-in-title">{strings.page.standInNotice.title}</strong> {notice}
              </p>
            </aside>
          )}
        </div>
      </header>

      {!scenario || !modelPlays || !play ? (
        <p className="empty-page">{strings.page.noRecords}</p>
      ) : (
        <>
          <ScenarioPicker catalogue={catalogue} selectedId={scenario.scenarioId} onSelect={selectScenario} />

          <section className="scenario" aria-labelledby="scenario-title">
            <div className="scenario-head">
              <h2 id="scenario-title" lang={recordedLang(strings, scenario.textsLang)}>
                {scenario.title}
              </h2>
              <p className="summary" lang={recordedLang(strings, scenario.textsLang)}>
                {scenario.summary}
              </p>
              <RecordingChooser
                scenario={scenario}
                shown={modelPlays}
                playIndex={modelPlays.plays.indexOf(play)}
                onModel={(next) => {
                  setModel(next);
                  setPlayIndex(0);
                }}
                onPlay={setPlayIndex}
                sayWhoRecorded={catalogue.data !== "stand-in"}
              />
            </div>

            {loaded?.record ? (
              <Player key={play.file} record={loaded.record} />
            ) : (
              <p className="loading" role="status">
                {loaded?.failed ? strings.page.loadFailed : strings.page.loading}
              </p>
            )}
          </section>
        </>
      )}

      {results.length > 0 && <MeasuredResults results={results} reviewBuild={reviewBuild} />}

      <footer className="page-foot">
        <p className="lead lead--bottom">{strings.page.lead}</p>
        {result && <p className="result-meaning result-meaning--bottom">{strings.page.result.meaning}</p>}
        {loaded?.record && <p className="company">{strings.page.companyIntro(loaded.record.company.companyName)}</p>}
        <p>{strings.page.footer}</p>
        <BackToPortfolio />
      </footer>
    </div>
  );
}
