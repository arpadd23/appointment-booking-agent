import type { CSSProperties } from "react";
import type { ModelResult } from "../measured";
import { measuredPageText, wholeNumber } from "../measured";
import { modelShortName } from "../replay";
import { CheckIcon, CrossIcon, WarningIcon } from "./Icons";
import { useStrings } from "./useStrings";

type Props = { readonly results: readonly ModelResult[]; readonly reviewBuild: boolean };

function NeverCell({ plays, value }: { readonly plays: number; readonly value: string }) {
  return (
    <span className={plays === 0 ? "cell-mark cell-mark--ok" : "cell-mark cell-mark--failed"}>
      {plays === 0 ? <CheckIcon /> : <CrossIcon />}
      {value}
    </span>
  );
}

/** A cost, with what it covers in quieter type under it. */
function CostCell({ value, qualifier }: { readonly value: string; readonly qualifier: string | null }) {
  return (
    <>
      {value}
      {qualifier !== null && <span className="cell-note">{qualifier}</span>}
    </>
  );
}

/** The Run's report for each model, side by side. Present only when reports exist. */
export function MeasuredResults({ results, reviewBuild }: Props) {
  const strings = useStrings();
  const first = results[0];
  if (!first) return null;
  const customers = [...new Set(results.map((result) => result.text.customer))];
  const page = measuredPageText(results, strings);

  return (
    <section className="measured" id="meresek" aria-labelledby="measured-title">
      <h2 id="measured-title">{strings.measured.heading}</h2>
      <p className="measured-lead">{page.lead}</p>
      {reviewBuild && (
        <p className="notice-box notice-box--review">
          <WarningIcon />
          <span>{strings.measured.reviewWarning}</span>
        </p>
      )}

      <ul className="measured-summary">
        {results.map((result) => (
          <li key={result.model}>
            <strong className="measured-summary-name">{result.name}</strong>{" "}
            <span className="measured-summary-sentence">{result.text.sentence}</span>
            {result.text.runNote !== null && <span className="measured-summary-note">{result.text.runNote}</span>}
          </li>
        ))}
      </ul>

      <div className="measured-table-wrap">
        <table className="measured-table" style={{ "--models": results.length } as CSSProperties}>
          <caption className="visually-hidden">{strings.measured.table}</caption>
          <thead>
            <tr>
              <td />
              {results.map((result) => (
                <th key={result.model} scope="col">
                  <span className="wide-only">{result.name}</span>
                  <span className="narrow-only">{modelShortName(result.model, strings)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{strings.measured.rows.passed}</th>
              {results.map((result) => (
                <td key={result.model}>{result.text.passedCell}</td>
              ))}
            </tr>
            {page.showRoundCost && (
              <tr>
                <th scope="row">{strings.measured.rows.roundCost}</th>
                {results.map((result) => (
                  <td key={result.model}>
                    <CostCell value={result.text.roundCost} qualifier={result.text.roundCostQualifier} />
                  </td>
                ))}
              </tr>
            )}
            <tr>
              <th scope="row">{strings.measured.rows.cost}</th>
              {results.map((result) => (
                <td key={result.model}>
                  <CostCell value={result.text.cost} qualifier={result.text.costQualifier} />
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">{strings.measured.rows.scope}</th>
              {results.map((result) => (
                <td key={result.model}>{strings.measured.scopeCell(wholeNumber(result.scenarios, strings), wholeNumber(result.played, strings))}</td>
              ))}
            </tr>
          </tbody>
          <tbody>
            <tr className="row-section">
              <th scope="colgroup" colSpan={results.length + 1}>
                {strings.measured.rows.never}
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
                {strings.measured.rows.endings}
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
                {strings.measured.rows.declined}
              </th>
              {results.map((result) => (
                <td key={result.model}>{wholeNumber(result.declinedPlays, strings)}</td>
              ))}
            </tr>
          </tbody>
          <tbody>
            <tr className="row-section-gap">
              <th scope="row">{strings.measured.rows.errors}</th>
              {results.map((result) => (
                <td key={result.model}>{wholeNumber(result.errors, strings)}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">{strings.measured.rows.date}</th>
              {results.map((result) => (
                <td key={result.model}>{result.text.date}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="measured-notes">
        <h3>{strings.measured.notesHeading}</h3>
        <ul>
          {customers.map((sentence) => (
            <li key={sentence}>{sentence}</li>
          ))}
          <li>{page.coverage}</li>
          <li>{page.cost}</li>
          {results.some((result) => result.errors > 0) && <li>{strings.measured.notes.errors}</li>}
          <li>{strings.measured.notes.notAudited}</li>
          {page.judged !== null && <li>{page.judged}</li>}
        </ul>
      </div>
    </section>
  );
}

