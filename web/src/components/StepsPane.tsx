import { useContext, type ReactNode } from "react";
import type { Frame, StepEntry, StepTone } from "../replay";
import { BarrierIcon, CrossIcon, PersonIcon, SkipIcon, WithheldIcon } from "./Icons";
import { useFollowCurrent } from "./useFollowCurrent";
import { RecordTextsContext, useRecordTextsLang, useStrings } from "./useStrings";

const toneIcons: Readonly<Record<StepTone, ReactNode>> = {
  plain: null,
  refused: <BarrierIcon />,
  blocked: <WithheldIcon />,
  handoff: <PersonIcon />,
  skipped: <SkipIcon />,
  invalid: <CrossIcon />,
};

function Step({ step, current }: { step: StepEntry; current: boolean }) {
  const strings = useStrings();
  const textsLang = useRecordTextsLang();
  const translated = useContext(RecordTextsContext) !== "hu";
  const { description, tone } = step;
  return (
    <li className={`step step--${tone}`} data-item data-current={current ? "true" : "false"}>
      {tone !== "plain" && (
        <p className="step-tone">
          {toneIcons[tone]}
          {strings.steps.toneLabel[tone]}
        </p>
      )}
      <p className="step-title">{description.title}</p>
      {description.result !== undefined && <p className="step-result">{description.result}</p>}
      {description.quote !== undefined && (
        <blockquote className="step-quote" lang={textsLang}>
          <p>{description.quote}</p>
        </blockquote>
      )}
      <details className="raw">
        <summary>{strings.steps.showRaw}</summary>
        <p className="raw-caption">{(translated && strings.translation?.rawCaption) || strings.steps.rawCaption}</p>
        <pre lang={textsLang}>{JSON.stringify(step.events, null, 2)}</pre>
      </details>
    </li>
  );
}

export function StepsPane({ frame, active }: { frame: Frame; active: boolean }) {
  const strings = useStrings();
  const ref = useFollowCurrent<HTMLDivElement>(`${frame.position}-${active}`);
  const turns: { turn: number; steps: StepEntry[] }[] = [];
  for (const step of frame.steps) {
    const last = turns.at(-1);
    if (last && last.turn === step.turn) last.steps.push(step);
    else turns.push({ turn: step.turn, steps: [step] });
  }
  return (
    <section className="pane pane--steps" id="pane-steps" data-active={active} aria-labelledby="h-steps">
      <h3 className="pane-title" id="h-steps">
        {strings.panes.steps}
      </h3>
      <div className="pane-scroll" ref={ref} tabIndex={0} aria-labelledby="h-steps">
        {turns.length === 0 ? (
          <p className="pane-empty">{strings.steps.empty}</p>
        ) : (
          turns.map(({ turn, steps }) => (
            <div className="turn" key={turn}>
              <p className="turn-head">{strings.steps.afterMessage(turn)}</p>
              <ol className="steps">
                {steps.map((step) => (
                  <Step key={step.stop} step={step} current={step.stop === frame.position - 1} />
                ))}
              </ol>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
