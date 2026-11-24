import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPane } from "./components/CalendarPane";
import { ControlBar, TimelineLegend } from "./components/ControlBar";
import { ConversationPane } from "./components/ConversationPane";
import { InfoIcon, WarningIcon } from "./components/Icons";
import { ResultPanel } from "./components/ResultPanel";
import { ScenarioPicker } from "./components/ScenarioPicker";
import { StepsPane } from "./components/StepsPane";
import { chooseRecords, frameAt, isStandIn, replayOf, type LoadedRecord, type Replay } from "./replay";
import { hu } from "./strings";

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

function scenarioIdFromHash(): string {
  return decodeURIComponent(window.location.hash.replace(/^#/, ""));
}

/** Keys that belong to the focused control, not to the replay. */
function keyBelongsToControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.closest("input, select, textarea, button, summary, a") !== null;
}

export function App({ records }: { records: readonly LoadedRecord[] }) {
  const choices = useMemo(() => chooseRecords(records), [records]);
  const [scenarioId, setScenarioId] = useState(() => {
    const fromHash = scenarioIdFromHash();
    return choices.some((choice) => choice.scenarioId === fromHash) ? fromHash : (choices[0]?.scenarioId ?? "");
  });
  const choice = choices.find((candidate) => candidate.scenarioId === scenarioId) ?? choices[0];
  const replay = useMemo(() => (choice ? replayOf(choice.record) : undefined), [choice]);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pane, setPane] = useState<PaneId>("conversation");

  const length = replay?.length ?? 0;
  const goTo = useCallback((next: number) => setPosition(Math.min(Math.max(next, 0), length)), [length]);

  const selectScenario = useCallback((id: string) => {
    setScenarioId(id);
    setPosition(0);
    setPlaying(false);
    try {
      window.history.replaceState(null, "", `#${encodeURIComponent(id)}`);
    } catch {
      // A sandboxed embed may refuse; the page works without the address.
    }
  }, []);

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
    if (!playing || !replay) return;
    if (position >= replay.length) {
      setPlaying(false);
      return;
    }
    // The first Stop comes at once after pressing play.
    const timer = window.setTimeout(() => setPosition((current) => current + 1), position === 0 ? 250 : dwellMs(replay, position));
    return () => window.clearTimeout(timer);
  }, [playing, position, replay]);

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

  const frame = replay ? frameAt(replay, position) : undefined;
  const standIn = choice ? isStandIn(choice.record) : false;
  const anyStandIn = choices.some((candidate) => isStandIn(candidate.record));

  return (
    <div className="page">
      <header className="intro">
        <h1>{hu.page.heading}</h1>
        <div className="intro-side">
          <p className="lead">{hu.page.lead}</p>
          <p className="no-model">
            <InfoIcon />
            <span>{hu.page.noModelHere}</span>
          </p>
          {anyStandIn && (
            <aside className="stand-in" aria-labelledby="stand-in-title">
              <WarningIcon />
              <div>
                <h2 id="stand-in-title">{hu.page.standInNotice.title}</h2>
                <p>{hu.page.standInNotice.body}</p>
              </div>
            </aside>
          )}
        </div>
      </header>

      {!choice || !replay || !frame ? (
        <p className="empty-page">{hu.page.noRecords}</p>
      ) : (
        <>
          <ScenarioPicker choices={choices} selectedId={choice.scenarioId} onSelect={selectScenario} />

          <section className="scenario" aria-labelledby="scenario-title">
            <div className="scenario-head">
              <h2 id="scenario-title">{choice.title}</h2>
              <p className="summary">{choice.summary}</p>
              <p className="meta">
                <span>{hu.page.companyIntro(choice.record.company.companyName)}</span>{" "}
                <span className={standIn ? "model model--stand-in" : "model"}>
                  {hu.page.recordedWith(choice.record.labels.agentModel)}
                </span>
              </p>
            </div>

            <TimelineLegend replay={replay} />

            <ControlBar
              replay={replay}
              position={frame.position}
              playing={playing}
              onTogglePlay={togglePlay}
              onGoTo={(next) => {
                setPlaying(false);
                goTo(next);
              }}
            />

            <div className="tabs" role="group" aria-label={hu.panes.switcher}>
              {PANES.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={pane === id}
                  aria-controls={`pane-${id}`}
                  className="tab"
                  onClick={() => setPane(id)}
                >
                  {hu.panes.short[id]}
                  {frame.changed[id] && pane !== id && (
                    <span className="tab-dot">
                      <span className="visually-hidden">, {hu.panes.changed}</span>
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

            <ResultPanel choice={choice} frame={frame} onJumpToEnd={() => goTo(length)} />
          </section>
        </>
      )}

      <footer className="page-foot">
        <p>{hu.page.footer}</p>
      </footer>
    </div>
  );
}
