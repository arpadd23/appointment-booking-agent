import { useMemo } from "react";
import { describeResults, type Frame, type ScenarioChoice } from "../replay";
import { hu } from "../strings";
import { CheckIcon, CrossIcon } from "./Icons";

type Props = { readonly choice: ScenarioChoice; readonly frame: Frame; readonly onJumpToEnd: () => void };

/** At the end of the replay: every Outcome check and audited Never-event, taken from the record. */
export function ResultPanel({ choice, frame, onJumpToEnd }: Props) {
  const results = useMemo(() => describeResults(choice.record), [choice.record]);

  if (!frame.atEnd) {
    return (
      <section className="results results--waiting" aria-labelledby="h-results">
        <h3 id="h-results">{hu.results.heading}</h3>
        <p>{hu.results.notYet}</p>
        <button type="button" className="text-button" onClick={onJumpToEnd}>
          {hu.results.jumpToEnd}
        </button>
      </section>
    );
  }

  const { record } = choice;
  return (
    <section className={`results ${record.passed ? "results--passed" : "results--failed"}`} aria-labelledby="h-results">
      <h3 id="h-results">{hu.results.heading}</h3>
      <p className="verdict">
        {record.passed ? <CheckIcon /> : <CrossIcon />}
        <span>{record.passed ? hu.results.passedAll : hu.results.failedSome}</span>
      </p>
      <p className="ending">{hu.results.ending[record.ending]}</p>

      <div className="result-columns">
        <div>
          <h4>{hu.results.checksHeading}</h4>
          <p className="result-note">{hu.results.checksNote}</p>
          <ul className="result-list">
            {results.checks.map((check, index) => (
              <li key={index} className={check.passed ? "ok" : "not-ok"}>
                <span className="result-mark">
                  {check.passed ? <CheckIcon /> : <CrossIcon />}
                  {check.passed ? hu.results.passed : hu.results.failed}
                </span>
                <span>{check.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4>{hu.results.neverHeading}</h4>
          <p className="result-note">{hu.results.neverNote}</p>
          <ul className="result-list">
            {results.neverEvents.map((event) => (
              <li key={event.number} className={event.happened ? "not-ok" : "ok"}>
                <span className="result-mark">
                  {event.happened ? <CrossIcon /> : <CheckIcon />}
                  {event.happened ? hu.results.happened : hu.results.didNotHappen}
                </span>
                <span>{event.text}</span>
              </li>
            ))}
          </ul>
          <p className="result-note">{hu.results.notAudited}</p>
        </div>
      </div>
    </section>
  );
}
