import type { Moment, Replay, Stop } from "../replay";
import { hu } from "../strings";
import { BackIcon, ForwardIcon, PauseIcon, PlayIcon, RestartIcon } from "./Icons";

type Props = {
  /** Above the panes on wide screens, below them on a phone; CSS shows the one that fits. */
  readonly placement: "top" | "bottom";
  readonly replay: Replay;
  readonly position: number;
  readonly playing: boolean;
  readonly onTogglePlay: () => void;
  readonly onGoTo: (position: number) => void;
};

/** What just happened at this Stop, in one line. */
function captionOf(stop: Stop | undefined): { moment: Moment | undefined; text: string } {
  if (!stop) return { moment: undefined, text: hu.controls.atStart };
  // A Step's description says what happened by itself; a message needs who said it.
  if (stop.step) return { moment: stop.moment, text: stop.step.description.title };
  const line = stop.lines[0];
  if (line?.kind === "confirmation") return { moment: stop.moment, text: hu.conversation.confirmation[line.change] };
  if (line?.kind === "notice") return { moment: stop.moment, text: hu.conversation.notice[line.purpose] };
  return { moment: stop.moment, text: `${hu.moments[stop.moment]}: ${line?.text ?? ""}` };
}

/** Play, pause, step, and the timeline: one mark per Stop, shaped by what kind of moment it is. */
export function ControlBar({ placement, replay, position, playing, onTogglePlay, onGoTo }: Props) {
  const caption = captionOf(replay.stops[position - 1]);
  const atEnd = position >= replay.length;

  return (
    <div className={`controls controls--${placement}`} role="region" aria-label={hu.controls.region}>
      <div className="controls-row">
        <div className="buttons">
          <button type="button" className="icon-button" onClick={() => onGoTo(0)} aria-label={hu.controls.replayFromStart} title={hu.controls.replayFromStart}>
            <RestartIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => onGoTo(position - 1)}
            disabled={position === 0}
            aria-label={hu.controls.back}
            title={hu.controls.back}
          >
            <BackIcon />
          </button>
          <button
            type="button"
            className="icon-button icon-button--primary"
            onClick={onTogglePlay}
            aria-label={playing ? hu.controls.pause : hu.controls.play}
            title={playing ? hu.controls.pause : hu.controls.play}
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => onGoTo(position + 1)}
            disabled={atEnd}
            aria-label={hu.controls.forward}
            title={hu.controls.forward}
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
            aria-label={hu.controls.timeline}
            aria-valuetext={`${hu.controls.positionLong(position, replay.length)} ${caption.text}`}
          />
        </div>

        <span className="counter" aria-hidden="true">
          {hu.controls.position(position, replay.length)}
        </span>
      </div>

      <p className={`caption${caption.moment ? ` caption--${caption.moment}` : ""}`} aria-live="polite">
        {caption.text}
      </p>
    </div>
  );
}

/** What the timeline marks mean, for the kinds of moment this replay has, and the keys. */
export function TimelineLegend({ replay }: { readonly replay: Replay }) {
  const legend: readonly Moment[] = ["customer", "agent", "action", "change", "refused", "blocked", "handoff"];
  const present = new Set(replay.stops.map((stop) => stop.moment));
  return (
    <div className="timeline-help">
      <ul className="legend" aria-label={hu.controls.legend}>
        {legend
          .filter((moment) => present.has(moment))
          .map((moment) => (
            <li key={moment}>
              <span className={`mark mark--${moment} mark--done mark--legend`} aria-hidden="true" />
              {hu.moments[moment]}
            </li>
          ))}
      </ul>
      <p className="keyboard-hint">{hu.controls.keyboardHint}</p>
    </div>
  );
}
