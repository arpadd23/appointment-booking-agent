import { useState } from "react";
import type { Catalogue, GroupId, ScenarioEntry } from "../replay";
import { CheckIcon, CrossIcon } from "./Icons";
import type { Strings } from "../strings";
import { recordedLang, useStrings } from "./useStrings";

type Props = {
  readonly catalogue: Catalogue;
  readonly selectedId: string;
  readonly onSelect: (scenarioId: string) => void;
};

/** A shelf of the picker: the featured few, the failing ones, or one group. */
type Shelf = "featured" | "failing" | GroupId;

function shelfName(shelf: Shelf, strings: Strings): string {
  return shelf === "featured" ? strings.picker.featured : shelf === "failing" ? strings.picker.failing : strings.groups[shelf];
}

function Status({ scenario }: { readonly scenario: ScenarioEntry }) {
  const strings = useStrings();
  const ok = scenario.passed === scenario.plays;
  return (
    <span className={`pick-status ${ok ? "pick-status--ok" : "pick-status--failed"}`}>
      {ok ? <CheckIcon /> : <CrossIcon />}
      <span aria-hidden="true">{strings.picker.playsShort(scenario.plays, scenario.passed)}</span>
      <span className="visually-hidden">, {strings.picker.plays(scenario.plays, scenario.passed)}</span>
    </span>
  );
}

/**
 * The Scenario list, grouped. Wide screens: a row of shelves (the featured few first, then the
 * failing ones, then every group, each with its count) and the Scenarios of the open shelf.
 * Phones: one native select with the same shelves as option groups.
 */
export function ScenarioPicker({ catalogue, selectedId, onSelect }: Props) {
  const strings = useStrings();
  const byId = new Map(catalogue.scenarios.map((scenario) => [scenario.scenarioId, scenario]));
  const selected = byId.get(selectedId);
  const shelves: { shelf: Shelf; ids: readonly string[]; failing: number }[] = [
    ...(catalogue.featured.length > 0 ? [{ shelf: "featured" as const, ids: catalogue.featured, failing: 0 }] : []),
    ...(catalogue.failing.length > 0 ? [{ shelf: "failing" as const, ids: catalogue.failing, failing: 0 }] : []),
    ...catalogue.groups.map((group) => ({ shelf: group.group, ids: group.scenarioIds, failing: group.failing })),
  ];
  const [open, setOpen] = useState<Shelf>(() =>
    catalogue.featured.includes(selectedId) ? "featured" : (selected?.group ?? shelves[0]?.shelf ?? "featured"),
  );
  const openShelf = shelves.find((candidate) => candidate.shelf === open) ?? shelves[0];
  const mixedShelf = open === "featured" || open === "failing";

  return (
    <nav className="picker" aria-labelledby="picker-title">
      <div className="picker-head">
        <h2 id="picker-title" className="picker-title">
          {strings.picker.heading}
        </h2>
        <p className="picker-tally">
          {strings.picker.tally(catalogue.scenarios.length, catalogue.groups.length)}{" "}
          {catalogue.failing.length === 0 ? strings.picker.allPassed : strings.picker.someFailed(catalogue.failing.length)}
        </p>
      </div>

      <div className="picker-wide">
        <div className="shelves" role="group" aria-label={strings.picker.groupsLabel}>
          {shelves.map(({ shelf, ids, failing }) => (
            <button
              key={shelf}
              type="button"
              className={`shelf shelf--${shelf === "featured" || shelf === "failing" ? shelf : "group"}`}
              aria-pressed={shelf === openShelf?.shelf}
              aria-controls="picker-items"
              onClick={() => setOpen(shelf)}
            >
              {shelf === "failing" && <CrossIcon />}
              <span className="shelf-name">{shelfName(shelf, strings)}</span>
              <span className="shelf-count" aria-hidden="true">
                {ids.length}
              </span>
              <span className="visually-hidden">, {strings.picker.count(ids.length)}</span>
              {failing > 0 && (
                <span className="shelf-failing">
                  <CrossIcon />
                  <span aria-hidden="true">{failing}</span>
                  <span className="visually-hidden">, {strings.picker.failingInGroup(failing)}</span>
                </span>
              )}
            </button>
          ))}
        </div>

        <ul className="picks" id="picker-items" aria-label={openShelf ? shelfName(openShelf.shelf, strings) : strings.picker.heading}>
          {(openShelf?.ids ?? []).map((id) => {
            const scenario = byId.get(id);
            if (!scenario) return null;
            return (
              <li key={id}>
                <button type="button" className="pick" aria-pressed={id === selectedId} onClick={() => onSelect(id)}>
                  <span className="pick-title" lang={recordedLang(strings, scenario.textsLang)}>
                    {scenario.title}
                  </span>
                  {mixedShelf && <span className="pick-group">{strings.groups[scenario.group]}</span>}
                  <Status scenario={scenario} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <label className="picker-narrow">
        <span className="picker-narrow-label">{strings.picker.heading}</span>
        <select value={selectedId} onChange={(event) => onSelect(event.target.value)}>
          {shelves.map(({ shelf, ids }) => (
            <optgroup key={shelf} label={`${shelfName(shelf, strings)} (${strings.picker.count(ids.length)})`}>
              {ids.map((id) => {
                const scenario = byId.get(id);
                return scenario ? (
                  <option key={`${shelf}-${id}`} value={id}>
                    {strings.picker.option(scenario.title, scenario.plays, scenario.passed)}
                  </option>
                ) : null;
              })}
            </optgroup>
          ))}
        </select>
      </label>
    </nav>
  );
}
