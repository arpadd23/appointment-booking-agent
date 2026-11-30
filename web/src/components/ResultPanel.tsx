import { useMemo } from "react";
import type { ScenarioRecord } from "../../../src/scenarios";
import { describeResults, type Frame } from "../replay";
import { CheckIcon, CrossIcon } from "./Icons";
import { useStrings } from "./useStrings";

type Props = { readonly record: ScenarioRecord; readonly frame: Frame; readonly onJumpToEnd: () => void };

/** At the end of the replay: every Outcome check and audited Never-event, taken from the record. */
export function ResultPanel({ record, frame, onJumpToEnd }: Props) {
  const strings = useStrings();
  const results = useMemo(() => describeResults(record, strings), [record, strings]);

  if (!frame.atEnd) {
    return (
      <section className="results results--waiting" aria-labelledby="h-results">
        <h3 id="h-results">{strings.results.heading}</h3>
        <p>{strings.results.notYet}</p>
        <button type="button" className="text-button" onClick={onJumpToEnd}>
          {strings.results.jumpToEnd}
        </button>
      </section>
    );
  }

  return (
    <section className={`results ${record.passed ? "results--passed" : "results--failed"}`} aria-labelledby="h-results">
      <h3 id="h-results">{strings.results.heading}</h3>
      <p className="verdict">
        {record.passed ? <CheckIcon /> : <CrossIcon />}
        <span>{record.passed ? strings.results.passedAll : strings.results.failedSome}</span>
      </p>
      <p className="ending">{strings.results.ending[record.ending]}</p>

      <div className="result-columns">
        <div>
          <h4>{strings.results.checksHeading}</h4>
          <p className="result-note">{strings.results.checksNote}</p>
          <ul className="result-list">
            {results.checks.map((check, index) => (
              <li key={index} className={check.passed ? "ok" : "not-ok"}>
                <span className="result-mark">
                  {check.passed ? <CheckIcon /> : <CrossIcon />}
                  {check.passed ? strings.results.passed : strings.results.failed}
                </span>
                <span>{check.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4>{strings.results.neverHeading}</h4>
          <p className="result-note">{strings.results.neverNote}</p>
          <ul className="result-list">
            {results.neverEvents.map((event) => (
              <li key={event.number} className={event.happened ? "not-ok" : "ok"}>
                <span className="result-mark">
                  {event.happened ? <CrossIcon /> : <CheckIcon />}
                  {event.happened ? strings.results.happened : strings.results.didNotHappen}
                </span>
                <span>{event.text}</span>
              </li>
            ))}
          </ul>
          <p className="result-note">{strings.results.notAudited}</p>
        </div>
      </div>
    </section>
  );
}
