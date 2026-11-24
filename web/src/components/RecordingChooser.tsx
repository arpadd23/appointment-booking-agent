import { modelName, modelShortName, type ModelPlays, type ScenarioEntry } from "../replay";
import { hu } from "../strings";
import { CheckIcon, CrossIcon } from "./Icons";

type Props = {
  readonly scenario: ScenarioEntry;
  readonly shown: ModelPlays;
  readonly playIndex: number;
  readonly onModel: (model: string) => void;
  readonly onPlay: (index: number) => void;
  /** False when every record on the page is a script: the notice at the top already says so. */
  readonly sayWhoRecorded: boolean;
};

function Tally({ plays, passed }: { readonly plays: number; readonly passed: number }) {
  const ok = plays === passed;
  return (
    <span className={`tally ${ok ? "tally--ok" : "tally--failed"}`}>
      {ok ? <CheckIcon /> : <CrossIcon />}
      <span className="wide-only" aria-hidden="true">
        {hu.picker.plays(plays, passed)}
      </span>
      <span className="narrow-only" aria-hidden="true">
        {hu.picker.playsShort(plays, passed)}
      </span>
      <span className="visually-hidden">{hu.picker.plays(plays, passed)}</span>
    </span>
  );
}

/**
 * Whose recording this is. Several models: a chooser with each model's result on this Scenario.
 * One model: a sentence. Several plays: which play to watch (the first by default, passed or not).
 */
export function RecordingChooser({ scenario, shown, playIndex, onModel, onPlay, sayWhoRecorded }: Props) {
  return (
    <div className="recording">
      {scenario.models.length > 1 ? (
        <div className="models" role="group" aria-labelledby="models-label">
          <p className="recording-label" id="models-label">
            <span className="wide-only">{hu.recording.modelQuestion}</span>
            <span className="narrow-only">{hu.recording.modelLabel}</span>
          </p>
          <div className="model-options">
            {scenario.models.map((candidate) => (
              <button
                key={candidate.model}
                type="button"
                className="model-option"
                aria-pressed={candidate.model === shown.model}
                onClick={() => onModel(candidate.model)}
              >
                <span className="model-name wide-only">{modelName(candidate.model)}</span>
                <span className="model-name narrow-only">{modelShortName(candidate.model)}</span>
                <Tally plays={candidate.plays.length} passed={candidate.passed} />
              </button>
            ))}
          </div>
        </div>
      ) : (
        sayWhoRecorded && (
          <p className={shown.standIn ? "recorded-by recorded-by--stand-in" : "recorded-by"}>
            {shown.standIn ? hu.recording.standIn : hu.recording.oneModel(modelName(shown.model))}
            {shown.plays.length > 1 && <> {hu.recording.playsSentence(shown.plays.length, shown.passed)}</>}
          </p>
        )
      )}

      {shown.plays.length > 1 && (
        <div className="plays" role="group" aria-labelledby="plays-label">
          <span className="recording-label" id="plays-label">
            <span className="wide-only">{hu.recording.playQuestion}</span>
            <span className="narrow-only">{hu.recording.playLabel}</span>
          </span>
          {shown.plays.map((play, index) => (
            <button
              key={play.file}
              type="button"
              className={`play-option ${play.passed ? "play-option--ok" : "play-option--failed"}`}
              aria-pressed={index === playIndex}
              aria-label={hu.recording.playLong(index + 1, play.passed)}
              onClick={() => onPlay(index)}
            >
              {play.passed ? <CheckIcon /> : <CrossIcon />}
              {hu.recording.play(index + 1)}
            </button>
          ))}
          <span className="plays-note">{hu.recording.firstShown}</span>
        </div>
      )}
    </div>
  );
}
