import type { Moment, Replay, Stop } from "../replay";
import { BackIcon, ForwardIcon, PauseIcon, PlayIcon, RestartIcon } from "./Icons";
import type { Strings } from "../strings";
import { useRecordTextsLang, useStrings } from "./useStrings";

type Props = {
  /** Above the panes on wide screens, below them on a phone; CSS shows the one that fits. */
  readonly placement: "top" | "bottom";
  readonly replay: Replay;
  readonly position: number;
  readonly playing: boolean;
  readonly onTogglePlay: () => void;
  readonly onGoTo: (position: number) => void;
};

/** What just happened at this Stop, in one line: in the page's words, and the message itself (`said`) if it is one. */
function captionOf(stop: Stop | undefined, strings: Strings): { moment: Moment | undefined; text: string; said?: string } {
  if (!stop) return { moment: undefined, text: strings.controls.atStart };
  // A Step's description says what happened by itself; a message needs who said it.
  if (stop.step) return { moment: stop.moment, text: stop.step.description.title };
  const line = stop.lines[0];
  if (line?.kind === "confirmation") return { moment: stop.moment, text: strings.conversation.confirmation[line.change] };
  if (line?.kind === "notice") return { moment: stop.moment, text: strings.conversation.notice[line.purpose] };
  return { moment: stop.moment, text: `${strings.moments[stop.moment]}:`, said: line?.text ?? "" };
}

/** Play, pause, step, and the timeline: one mark per Stop, shaped by what kind of moment it is. */
export function ControlBar({ placement, replay, position, playing, onTogglePlay, onGoTo }: Props) {
  const strings = useStrings();
  const textsLang = useRecordTextsLang();
  const caption = captionOf(replay.stops[position - 1], strings);
  const atEnd = position >= replay.length;

  return (
    <div className={`controls controls--${placement}`} role="region" aria-label={strings.controls.region}>
      <div className="controls-row">
        <div className="buttons">
          <button type="button" className="icon-button" onClick={() => onGoTo(0)} aria-label={strings.controls.replayFromStart} title={strings.controls.replayFromStart}>
            <RestartIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => onGoTo(position - 1)}
            disabled={position === 0}
            aria-label={strings.controls.back}
            title={strings.controls.back}
          >
            <BackIcon />
          </button>
          <button
            type="button"
            className="icon-button icon-button--primary"
            onClick={onTogglePlay}
            aria-label={playing ? strings.controls.pause : strings.controls.play}
            title={playing ? strings.controls.pause : strings.controls.play}
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => onGoTo(position + 1)}
            disabled={atEnd}
            aria-label={strings.controls.forward}
            title={strings.controls.forward}
          >
            <ForwardIcon />
          </button>
        </div>

        <div className="timeline">
          <ol className="marks" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${replay.length}, minmax(0, 1fr))` }}>
            {replay.stops.map((stop, index) => (
              <li key={index} className={`mark mark--${stop.moment}${index < position ? " mark--done" : ""}`} />
            ))}
          </ol>
          <input
            className="scrubber"
            type="range"
            min={0}
            max={replay.length}
            step={1}
            value={position}
            onChange={(event) => onGoTo(Number(event.target.value))}
            aria-label={strings.controls.timeline}
            aria-valuetext={[strings.controls.positionLong(position, replay.length), caption.text, caption.said].filter(Boolean).join(" ")}
          />
        </div>

        <span className="counter" aria-hidden="true">
          {strings.controls.position(position, replay.length)}
        </span>
      </div>

      <p className={`caption${caption.moment ? ` caption--${caption.moment}` : ""}`} aria-live="polite">
        {caption.text}
        {caption.said !== undefined && (
          <>
            {" "}
            <span data-said lang={textsLang}>{caption.said}</span>
          </>
        )}
      </p>
    </div>
  );
}

/** What the timeline marks mean, for the kinds of moment this replay has, and the keys. */
export function TimelineLegend({ replay }: { readonly replay: Replay }) {
  const strings = useStrings();
  const legend: readonly Moment[] = ["customer", "agent", "action", "change", "refused", "blocked", "handoff"];
  const present = new Set(replay.stops.map((stop) => stop.moment));
  return (
    <div className="timeline-help">
      <ul className="legend" aria-label={strings.controls.legend}>
        {legend
          .filter((moment) => present.has(moment))
          .map((moment) => (
            <li key={moment}>
              <span className={`mark mark--${moment} mark--done mark--legend`} aria-hidden="true" />
              {strings.moments[moment]}
            </li>
          ))}
      </ul>
      <p className="keyboard-hint">{strings.controls.keyboardHint}</p>
    </div>
  );
}
