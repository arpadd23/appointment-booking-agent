import { useEffect, useMemo, useState } from "react";
import type { ScenarioRecord } from "../../src/scenarios";
import { InfoIcon, WarningIcon } from "./components/Icons";
import { MeasuredResults } from "./components/MeasuredResults";
import { Player } from "./components/Player";
import { RecordingChooser } from "./components/RecordingChooser";
import { ScenarioPicker } from "./components/ScenarioPicker";
import { firstScreenResult, type ModelResult } from "./measured";
import { buildCatalogue, playsOf, type RecordEntry } from "./replay";
import { TextsSwitch } from "./components/TextsSwitch";
import { RecordTextsContext, recordedLang, useStrings } from "./components/useStrings";
import { translatedRecord, type RecordTranslation } from "./translation";

type Props = {
  readonly entries: readonly RecordEntry[];
  readonly loadRecord: (file: string) => Promise<ScenarioRecord>;
  /** Whether a record has an English translation, and that translation, fetched when it is asked for. */
  readonly hasTranslation: (file: string) => boolean;
  readonly loadTranslation: (file: string) => Promise<RecordTranslation>;
  readonly results: readonly ModelResult[];
  readonly reviewBuild: boolean;
};

function scenarioIdFromHash(): string {
  return decodeURIComponent(window.location.hash.replace(/^#/, ""));
}

/** What belongs to one file, loaded when the file changes: undefined while it loads. */
function useLoaded<T>(file: string | undefined, load: (file: string) => Promise<T>) {
  const [state, setState] = useState<{ file: string; value?: T; failed?: boolean } | undefined>();
  useEffect(() => {
    if (file === undefined) return;
    let current = true;
    load(file).then(
      (value) => current && setState({ file, value }),
      () => current && setState({ file, failed: true }),
    );
    return () => {
      current = false;
    };
  }, [file, load]);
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

export function App({ entries, loadRecord, hasTranslation, loadTranslation, results, reviewBuild }: Props) {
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
  const loaded = useLoaded(play?.file, loadRecord);
  const record = loaded?.value;

  // The English page shows a recording in translation unless the visitor asked for the original; the
  // choice holds for every Scenario until the page is left. A translation that cannot be fetched
  // leaves the recording as it is.
  const [original, setOriginal] = useState(false);
  const translationFile = strings.translation !== null && play && hasTranslation(play.file) ? play.file : undefined;
  const translation = useLoaded(translationFile, loadTranslation);
  const translated = useMemo(
    () => (record && translation?.value ? translatedRecord(record, translation.value, strings) : undefined),
    [record, translation, strings],
  );
  const inTranslation = translated !== undefined && !original;
  const ready = translationFile === undefined || translation !== undefined;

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
    <div className={translationFile === undefined ? "page" : "page page--switch"}>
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
                {result?.handedOff && <span className="wide-only"> {result.handedOff}</span>}
                {result && (
                  <span className="narrow-only">
                    {result.handedOffShort && <> {result.handedOffShort}</>}
                    {" "}
                    <span className="result-caveat">{strings.page.result.meaningShort}</span>
                  </span>
                )}
                {results.length > 0 && (
                  <>
                    {" "}
                    <a href="#meresek">
                      <span className="wide-only">{strings.page.toResults}</span>
                      <span className="narrow-only">{strings.page.toResultsShort}</span>
                    </a>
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
            <div className={translationFile === undefined ? "scenario-head" : "scenario-head scenario-head--switch"}>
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
              {strings.translation !== null && translationFile !== undefined && (
                <TextsSwitch
                  texts={strings.translation}
                  translated={translation?.failed ? false : !original}
                  failed={translation?.failed === true}
                  onChange={(translatedNow) => setOriginal(!translatedNow)}
                />
              )}
            </div>

            {record && ready ? (
              <RecordTextsContext.Provider value={inTranslation ? strings.lang : "hu"}>
                <Player key={play.file} record={inTranslation ? translated : record} />
              </RecordTextsContext.Provider>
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
        {record && <p className="company">{strings.page.companyIntro(record.company.companyName)}</p>}
        <p>{strings.page.footer}</p>
        <BackToPortfolio />
      </footer>
    </div>
  );
}
