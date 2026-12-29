import type { Strings } from "../strings";

type Props = {
  readonly texts: NonNullable<Strings["translation"]>;
  /** Whether the translation is on the screen; false also when it could not be loaded. */
  readonly translated: boolean;
  readonly failed: boolean;
  readonly onChange: (translated: boolean) => void;
};

/**
 * The conversation in English translation or as recorded, on the English page only. Every note the
 * switch can show takes up its place all the time and only one is visible, so switching moves nothing.
 */
export function TextsSwitch({ texts, translated, failed, onChange }: Props) {
  const originalNote = failed ? texts.failedNote : texts.originalNote;
  return (
    <div className="texts-switch">
      <div className="texts-options" role="group" aria-label={texts.label}>
        <button type="button" className="texts-option" aria-pressed={translated} disabled={failed} onClick={() => onChange(true)}>
          {texts.translated}
        </button>
        <button type="button" className="texts-option" aria-pressed={!translated} onClick={() => onChange(false)}>
          {texts.original}
        </button>
      </div>
      <div className="texts-notes" role={failed ? "status" : undefined}>
        <p data-shown={translated}>{texts.translatedNote}</p>
        <p data-shown={!translated}>{originalNote}</p>
      </div>
    </div>
  );
}
