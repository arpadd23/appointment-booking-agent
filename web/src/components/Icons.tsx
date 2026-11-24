// Small inline icons, drawn with round strokes in the current text colour. Decorative: every use
// sits next to a text label or carries an aria-label on its button.

import type { ReactNode } from "react";

function Icon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const PlayIcon = () => (
  <Icon>
    <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" />
  </Icon>
);

export const PauseIcon = () => (
  <Icon>
    <path d="M8 5v14M16 5v14" strokeWidth="3" />
  </Icon>
);

export const BackIcon = () => (
  <Icon>
    <path d="M18 5.5 9 12l9 6.5zM6 5v14" />
  </Icon>
);

export const ForwardIcon = () => (
  <Icon>
    <path d="M6 5.5 15 12l-9 6.5zM18 5v14" />
  </Icon>
);

export const RestartIcon = () => (
  <Icon>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
    <path d="M4 4v4.5h4.5" />
  </Icon>
);

/** A barrier: the rules did not allow it. */
export const BarrierIcon = () => (
  <Icon>
    <path d="M3 9.5h18v5H3z" />
    <path d="M7.5 9.5 4 14.5M13 9.5l-3.5 5M18.5 9.5 15 14.5" />
    <path d="M5.5 14.5V20M18.5 14.5V20M5.5 9.5V6.5M18.5 9.5V6.5" />
  </Icon>
);

/** A speech mark held back. */
export const WithheldIcon = () => (
  <Icon>
    <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5z" />
    <path d="m9 9 6 4.5M15 9l-6 4.5" />
  </Icon>
);

/** A person: the conversation goes to a colleague. */
export const PersonIcon = () => (
  <Icon>
    <circle cx="12" cy="8" r="3.5" />
    <path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6" />
  </Icon>
);

export const SkipIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.5" strokeDasharray="3 3" />
    <path d="M8.5 12h7" />
  </Icon>
);

export const CheckIcon = () => (
  <Icon>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);

export const CrossIcon = () => (
  <Icon>
    <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
  </Icon>
);

export const InfoIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5.5M12 7.8v.1" />
  </Icon>
);

/** A slip of paper: rendered by the system. */
export const SlipIcon = () => (
  <Icon>
    <path d="M6.5 3.5h11v17l-2.75-1.75L12 20.5l-2.75-1.75L6.5 20.5z" />
    <path d="M9.5 8h5M9.5 11.5h5" />
  </Icon>
);

export const WarningIcon = () => (
  <Icon>
    <path d="M12 4 2.8 19.5h18.4z" />
    <path d="M12 10v4.5M12 17.2v.1" />
  </Icon>
);
