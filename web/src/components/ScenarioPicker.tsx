import type { ScenarioTag } from "../../../src/scenarios";
import type { ScenarioChoice } from "../replay";
import { hu } from "../strings";

type Props = {
  readonly choices: readonly ScenarioChoice[];
  readonly selectedId: string;
  readonly onSelect: (scenarioId: string) => void;
};

function groupName(group: ScenarioTag | "other"): string {
  return group === "other" ? hu.otherGroup : hu.tagGroups[group];
}

/** The Scenario list, grouped. A list of buttons on wide screens, a native select on a phone. */
export function ScenarioPicker({ choices, selectedId, onSelect }: Props) {
  const groups: { group: ScenarioTag | "other"; choices: ScenarioChoice[] }[] = [];
  for (const choice of choices) {
    const last = groups.at(-1);
    if (last && last.group === choice.group) last.choices.push(choice);
    else groups.push({ group: choice.group, choices: [choice] });
  }
  const selected = choices.find((choice) => choice.scenarioId === selectedId);
  const playsNote = selected ? hu.picker.playsSummary(selected.plays, selected.passedPlays) : "";

  return (
    <nav className="picker" aria-labelledby="picker-title">
      <h2 id="picker-title" className="picker-title">
        {hu.picker.heading}
      </h2>

      <div className="picker-list">
        {groups.map(({ group, choices: inGroup }) => (
          <div className="picker-group" key={group} role="group" aria-labelledby={`group-${group}`}>
            <span className="picker-group-name" id={`group-${group}`}>
              {groupName(group)}
            </span>
            <ul>
              {inGroup.map((choice) => (
                <li key={choice.scenarioId}>
                  <button
                    type="button"
                    className="picker-item"
                    aria-pressed={choice.scenarioId === selectedId}
                    onClick={() => onSelect(choice.scenarioId)}
                  >
                    {choice.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <label className="picker-select">
        <span className="visually-hidden">{hu.picker.heading}</span>
        <select value={selectedId} onChange={(event) => onSelect(event.target.value)}>
          {groups.map(({ group, choices: inGroup }) => (
            <optgroup key={group} label={groupName(group)}>
              {inGroup.map((choice) => (
                <option key={choice.scenarioId} value={choice.scenarioId}>
                  {choice.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>

      {playsNote !== "" && <p className="plays-note">{playsNote}</p>}
    </nav>
  );
}
