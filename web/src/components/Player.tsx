import { useCallback, useEffect, useMemo, useState } from "react";
import type { ScenarioRecord } from "../../../src/scenarios";
import { frameAt, replayOf, type Replay } from "../replay";
import { CalendarPane } from "./CalendarPane";
import { ControlBar, TimelineLegend } from "./ControlBar";
import { ConversationPane } from "./ConversationPane";
import { ResultPanel } from "./ResultPanel";
import { StepsPane } from "./StepsPane";
import { useStrings } from "./useStrings";

export type PaneId = "conversation" | "steps" | "calendar";
const PANES: readonly PaneId[] = ["conversation", "steps", "calendar"];

/** How long the replay rests on a Stop while playing: longer for more text to read. */
function dwellMs(replay: Replay, position: number): number {
  const stop = replay.stops[position];
  if (!stop) return 1200;
  const characters =
    stop.lines.reduce((sum, line) => sum + line.text.length, 0) +
    (stop.step ? stop.step.description.title.length + (stop.step.description.result?.length ?? 0) : 0);
  return Math.min(Math.max(900 + characters * 22, 1400), 5200);
}

/** Keys that belong to the focused control, not to the replay. */
function keyBelongsToControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.closest("input, select, textarea, button, summary, a") !== null;
}

/**
 * One record, replayed. It opens on the Customer's first message, so the visitor sees at once what
 * the Conversation is about; the restart button goes back to before it.
 *
 * The control bar is rendered twice, once above the panes (wide screens, sticky at the top) and once
 * below them (phones, sticky at the bottom); CSS shows one. That way the order a keyboard or a
 * screen reader meets the controls is the order they appear in on every screen.
 */
export function Player({ record }: { readonly record: ScenarioRecord }) {
  const strings = useStrings();
  const replay = useMemo(() => replayOf(record, strings), [record, strings]);
  const length = replay.length;
  const [position, setPosition] = useState(() => Math.min(1, length));
  const [playing, setPlaying] = useState(false);
  const [pane, setPane] = useState<PaneId>("conversation");

  const goTo = useCallback((next: number) => setPosition(Math.min(Math.max(next, 0), length)), [length]);

  const togglePlay = useCallback(() => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (position >= length) setPosition(0);
    setPlaying(true);
  }, [playing, position, length]);

  // Playing: advance one Stop at a time; stop at the end.
  useEffect(() => {
    if (!playing) return;
    if (position >= length) {
      setPlaying(false);
      return;
    }
    // The first Stop comes at once after pressing play.
    const timer = window.setTimeout(() => setPosition((current) => current + 1), position === 0 ? 250 : dwellMs(replay, position));
    return () => window.clearTimeout(timer);
  }, [playing, position, replay, length]);

  // Keyboard: space plays or pauses, arrows step, Home and End jump.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || keyBelongsToControl(event.target)) return;
      if (event.key === " ") togglePlay();
      else if (event.key === "ArrowLeft") {
        setPlaying(false);
        goTo(position - 1);
      } else if (event.key === "ArrowRight") {
        setPlaying(false);
        goTo(position + 1);
      } else if (event.key === "Home") goTo(0);
      else if (event.key === "End") goTo(length);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, goTo, position, length]);

  const frame = frameAt(replay, position);
  const controls = (placement: "top" | "bottom") => (
    <ControlBar
      placement={placement}
      replay={replay}
      position={frame.position}
      playing={playing}
      onTogglePlay={togglePlay}
      onGoTo={(next) => {
        setPlaying(false);
        goTo(next);
      }}
    />
  );

  return (
    <>
      <TimelineLegend replay={replay} />
      {controls("top")}

      <div className="tabs" role="group" aria-label={strings.panes.switcher}>
        {PANES.map((id) => (
          <button key={id} type="button" aria-pressed={pane === id} aria-controls={`pane-${id}`} className="tab" onClick={() => setPane(id)}>
            {strings.panes.short[id]}
            {frame.changed[id] && pane !== id && (
              <span className="tab-dot">
                <span className="visually-hidden">, {strings.panes.changed}</span>
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="panes" data-pane={pane}>
        <ConversationPane frame={frame} active={pane === "conversation"} />
        <StepsPane frame={frame} active={pane === "steps"} />
        <CalendarPane replay={replay} frame={frame} active={pane === "calendar"} />
      </div>

      {controls("bottom")}

      <ResultPanel record={record} frame={frame} onJumpToEnd={() => goTo(length)} />
    </>
  );
}
