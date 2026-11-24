import type { ConversationLine, Frame } from "../replay";
import { hu } from "../strings";
import { PersonIcon, SlipIcon, WarningIcon, WithheldIcon } from "./Icons";
import { useFollowCurrent } from "./useFollowCurrent";

function Line({ line, current }: { line: ConversationLine; current: boolean }) {
  const common = { "data-item": true, "data-current": current ? "true" : "false" } as const;
  switch (line.kind) {
    case "customer":
      return (
        <li className="line line--customer" {...common}>
          <span className="speaker">{hu.conversation.customer}</span>
          <p className="said">{line.text}</p>
        </li>
      );
    case "agent":
      return (
        <li className="line line--agent" {...common}>
          <span className="speaker">{hu.conversation.agent}</span>
          <p className="said">{line.text}</p>
        </li>
      );
    case "confirmation":
      return (
        <li className="line line--slip" {...common}>
          <span className="speaker" aria-hidden="true" />
          <div className="slip">
            <p className="slip-head">
              <SlipIcon />
              {hu.conversation.confirmation[line.change]}
            </p>
            <p className="slip-body">{line.text}</p>
            <p className="slip-note">{hu.conversation.confirmationNote}</p>
          </div>
        </li>
      );
    case "withheld":
      return (
        <li className="line line--withheld" {...common}>
          <span className="speaker">{hu.conversation.agent}</span>
          <div className="withheld">
            <p className="withheld-head">
              <WithheldIcon />
              {hu.conversation.withheld}
            </p>
            <p className="said">
              <del>{line.text}</del>
            </p>
            <p className="withheld-note">{hu.conversation.withheldNote}</p>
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
              {hu.conversation.notice[line.purpose]}
            </p>
            <p className="said">{line.text}</p>
          </div>
        </li>
      );
  }
}

export function ConversationPane({ frame, active }: { frame: Frame; active: boolean }) {
  const ref = useFollowCurrent<HTMLDivElement>(`${frame.position}-${active}`);
  return (
    <section className="pane pane--conversation" id="pane-conversation" data-active={active} aria-labelledby="h-conversation">
      <h3 className="pane-title" id="h-conversation">
        {hu.panes.conversation}
      </h3>
      <div className="pane-scroll" ref={ref} tabIndex={0} aria-labelledby="h-conversation">
        {frame.conversation.length === 0 ? (
          <p className="pane-empty">{hu.conversation.empty}</p>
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
