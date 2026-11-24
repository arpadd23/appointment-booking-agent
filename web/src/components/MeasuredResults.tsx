import type { CSSProperties } from "react";
import type { ModelResult } from "../measured";
import { wholeNumber } from "../measured";
import { modelShortName } from "../replay";
import { hu } from "../strings";
import { CheckIcon, CrossIcon, WarningIcon } from "./Icons";

type Props = { readonly results: readonly ModelResult[]; readonly reviewBuild: boolean };

const scale = [0, 25, 50, 75, 100] as const;

/** The pass rate of each model as a dot on a 0 to 100% line, with its 95% interval as a band. */
function PassChart({ results }: { readonly results: readonly ModelResult[] }) {
  return (
    <figure className="pass-chart">
      <ol className="pass-rows">
        {results.map((result) => (
          <li key={result.model} className="pass-row">
            <span className="pass-name">{result.name}</span>
            <span className="pass-track" aria-hidden="true">
              {scale.map((value) => (
                <span key={value} className="pass-grid" style={{ left: `${value}%` }} />
              ))}
              <span
                className="pass-band"
                style={{ left: `${result.interval.low * 100}%`, width: `${(result.interval.high - result.interval.low) * 100}%` }}
              />
              <span className="pass-dot" style={{ left: `${result.passRate * 100}%` }} />
            </span>
            <span className="pass-value">
              <strong>{result.text.passRate}</strong> <span className="pass-range">({result.text.interval})</span>
            </span>
            <p className="pass-sentence">
              {result.text.headline} {result.text.intervalSentence}
            </p>
          </li>
        ))}
      </ol>
      <div className="pass-scale" aria-hidden="true">
        <span />
        <span className="pass-scale-track">
          {scale.map((value) => (
            <span key={value} style={{ left: `${value}%` }}>
              {hu.measured.chartScale(value)}
            </span>
          ))}
        </span>
      </div>
      <figcaption>{hu.measured.chartCaption}</figcaption>
    </figure>
  );
}

function NeverCell({ plays, value }: { readonly plays: number; readonly value: string }) {
  return (
    <span className={plays === 0 ? "cell-mark cell-mark--ok" : "cell-mark cell-mark--failed"}>
      {plays === 0 ? <CheckIcon /> : <CrossIcon />}
      {value}
    </span>
  );
}

/** The Run's report for each model, side by side. Present only when reports exist. */
export function MeasuredResults({ results, reviewBuild }: Props) {
  const first = results[0];
  if (!first) return null;
  const customers = [...new Set(results.map((result) => result.text.customer))];
  const perScenario = [...new Set(results.map((result) => wholeNumber(result.playsPerScenario)))].join("–");

  return (
    <section className="measured" id="meresek" aria-labelledby="measured-title">
      <h2 id="measured-title">{hu.measured.heading}</h2>
      <p className="measured-lead">{hu.measured.lead(results.length)}</p>
      {reviewBuild && (
        <p className="notice-box notice-box--review">
          <WarningIcon />
          <span>{hu.measured.reviewWarning}</span>
        </p>
      )}

      <PassChart results={results} />

      <div className="measured-table-wrap">
        <table className="measured-table" style={{ "--models": results.length } as CSSProperties}>
          <caption className="visually-hidden">{hu.measured.table}</caption>
          <thead>
            <tr>
              <td />
              {results.map((result) => (
                <th key={result.model} scope="col">
                  <span className="wide-only">{result.name}</span>
                  <span className="narrow-only">{modelShortName(result.model)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{hu.measured.rows.passed}</th>
              {results.map((result) => (
                <td key={result.model}>{hu.measured.passedCell(wholeNumber(result.passed), wholeNumber(result.played), result.text.passRate)}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">{hu.measured.rows.interval}</th>
              {results.map((result) => (
                <td key={result.model}>{result.text.interval}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">{hu.measured.rows.cost}</th>
              {results.map((result) => (
                <td key={result.model}>{result.text.cost}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">{hu.measured.rows.scope}</th>
              {results.map((result) => (
                <td key={result.model}>{hu.measured.scopeCell(wholeNumber(result.scenarios), wholeNumber(result.played))}</td>
              ))}
            </tr>
          </tbody>
          <tbody>
            <tr className="row-section">
              <th scope="colgroup" colSpan={results.length + 1}>
                {hu.measured.rows.never}
              </th>
            </tr>
            {first.neverEvents.map((row, index) => (
              <tr key={row.neverEvent}>
                <th scope="row">{row.name}</th>
                {results.map((result) => {
                  const cell = result.neverEvents[index];
                  return <td key={result.model}>{cell && <NeverCell plays={cell.plays} value={cell.value} />}</td>;
                })}
              </tr>
            ))}
          </tbody>
          <tbody>
            <tr className="row-section">
              <th scope="colgroup" colSpan={results.length + 1}>
                {hu.measured.rows.endings}
              </th>
            </tr>
            {first.endings.map((row, index) => (
              <tr key={row.ending}>
                <th scope="row">{row.name}</th>
                {results.map((result) => (
                  <td key={result.model}>{result.endings[index]?.value}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row" className="row-sub">
                {hu.measured.rows.declined}
              </th>
              {results.map((result) => (
                <td key={result.model}>{wholeNumber(result.declinedPlays)}</td>
              ))}
            </tr>
          </tbody>
          <tbody>
            <tr className="row-section-gap">
              <th scope="row">{hu.measured.rows.errors}</th>
              {results.map((result) => (
                <td key={result.model}>{wholeNumber(result.errors)}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">{hu.measured.rows.date}</th>
              {results.map((result) => (
                <td key={result.model}>{result.text.date}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="measured-notes">
        <h3>{hu.measured.notesHeading}</h3>
        <ul>
          {customers.map((sentence) => (
            <li key={sentence}>{sentence}</li>
          ))}
          <li>{hu.measured.notes.fewPlays(perScenario)}</li>
          <li>{hu.measured.notes.cost}</li>
          {results.some((result) => result.errors > 0) && <li>{hu.measured.notes.errors}</li>}
          <li>{hu.measured.notes.notAudited}</li>
          {results.some((result) => result.judged) && <li>{hu.measured.notes.judged}</li>}
        </ul>
      </div>
    </section>
  );
}

