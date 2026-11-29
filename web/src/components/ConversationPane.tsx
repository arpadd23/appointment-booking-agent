import type { ConversationLine, Frame } from "../replay";
import { PersonIcon, SlipIcon, WarningIcon, WithheldIcon } from "./Icons";
import { useFollowCurrent } from "./useFollowCurrent";
import { recordedLang, useStrings } from "./useStrings";

function Line({ line, current }: { line: ConversationLine; current: boolean }) {
  const strings = useStrings();
  const common = { "data-item": true, "data-current": current ? "true" : "false" } as const;
  switch (line.kind) {
    case "customer":
      return (
        <li className="line line--customer" {...common}>
          <span className="speaker">{strings.conversation.customer}</span>
          <p className="said" lang={recordedLang(strings)}>
            {line.text}
          </p>
        </li>
      );
    case "agent":
      return (
        <li className="line line--agent" {...common}>
          <span className="speaker">{strings.conversation.agent}</span>
          <p className="said" lang={recordedLang(strings)}>
            {line.text}
          </p>
        </li>
      );
    case "confirmation":
      return (
        <li className="line line--slip" {...common}>
          <span className="speaker" aria-hidden="true" />
          <div className="slip">
            <p className="slip-head">
              <SlipIcon />
              {strings.conversation.confirmation[line.change]}
            </p>
            <p className="slip-body" lang={recordedLang(strings)}>
              {line.text}
            </p>
            <p className="slip-note">{strings.conversation.confirmationNote}</p>
          </div>
        </li>
      );
    case "withheld":
      return (
        <li className="line line--withheld" {...common}>
          <span className="speaker">{strings.conversation.agent}</span>
          <div className="withheld">
            <p className="withheld-head">
              <WithheldIcon />
              {strings.conversation.withheld}
            </p>
            <p className="said" lang={recordedLang(strings)}>
              <del>{line.text}</del>
            </p>
            <p className="withheld-note">{strings.conversation.withheldNote}</p>
          </div>
        </li>
      );
    case "notice":
      return (
        <li className={`line line--notice line--${line.purpose}`} {...common}>
          <span className="speaker" aria-hidden="true" />
          <div className="notice">
            <p className="notice-head">
              {line.purpose === "emergency_notice" ? <WarningIcon /> : <PersonIcon />}
              {strings.conversation.notice[line.purpose]}
            </p>
            <p className="said" lang={recordedLang(strings)}>
              {line.text}
            </p>
          </div>
        </li>
      );
  }
}

export function ConversationPane({ frame, active }: { frame: Frame; active: boolean }) {
  const strings = useStrings();
  const ref = useFollowCurrent<HTMLDivElement>(`${frame.position}-${active}`);
  return (
    <section className="pane pane--conversation" id="pane-conversation" data-active={active} aria-labelledby="h-conversation">
      <h3 className="pane-title" id="h-conversation">
        {strings.panes.conversation}
      </h3>
      <div className="pane-scroll" ref={ref} tabIndex={0} aria-labelledby="h-conversation">
        {frame.conversation.length === 0 ? (
          <p className="pane-empty">{strings.conversation.empty}</p>
        ) : (
          <ol className="transcript">
            {frame.conversation.map((line, index) => (
              <Line key={index} line={line} current={line.stop === frame.position - 1} />
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
