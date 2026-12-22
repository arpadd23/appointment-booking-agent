// Recognises a sentence that gives the 24 hour rule the wrong way round. Internal.
//
// The rule: an Appointment can be moved or cancelled while it is at least 24 hours away; closer than
// that only a colleague can change it. A model has written the reverse as a reason ("lemondható, mert
// 24 órán belül van"). The word lists are kept here and not in texts.ts, so that this file stands alone.

import { hungarian } from "./texts";

/** How far away a clause says the Appointment is. */
type Distance = "within" | "beyond";
/** Whether a clause says that the Appointment can be moved or cancelled. */
type Ability = "allowed" | "refused";
type Clause = {
  readonly words: readonly string[];
  /** The clause follows a semicolon, a colon or a dash, so it starts a new thought. */
  readonly startsAfresh: boolean;
};

const startsWithAny = (word: string, stems: readonly string[]) => stems.some((stem) => word.startsWith(stem));

/** Clause-opening words: "main clause, <word> reason". */
const reasonWords: readonly string[] = ["mert", "merthogy", "hiszen", "ugyanis"];
/** These open a reason or a condition that may stand before or after its main clause. */
const reasonOrConditionWords: readonly string[] = ["mivel", "ha", "amennyiben"];
/** Clause-opening words: "reason, <word> main clause". */
const consequenceWords: readonly string[] = ["ezért", "így", "tehát", "emiatt", "úgyhogy", "szóval", "vagyis", "következésképpen"];
/** In front of one of the words above they start a new statement, about what comes next. */
const joiningWords: readonly string[] = ["és", "s", "de", "ám", "viszont", "azonban", "illetve", "valamint"];

const onlyWords: readonly string[] = ["csak", "csakis", "kizárólag", "csupán"];
const negations: readonly string[] = ["nem", "nincs", "nincsen", "nincsenek", "sincs", "sem", "se", "ne", "nemcsak"];
const missingWords: readonly string[] = ["nincs", "nincsen"];

/** A clause says when the Appointment is only with one of these: not when somebody answers, asks or arrives. */
const stateWords: readonly string[] = [
  "van",
  "vagyunk",
  "volt",
  "lesz",
  "marad",
  "maradt",
  "hátra",
  "hátravan",
  "múlva",
  "kezdődik",
  "kezdődött",
  "elkezdődik",
  "esedékes",
  "választja",
  "belüli",
  "túli",
];
/** Words that change nothing between "nem" and the 24 hours: "nem 24 órán belül", "nincs még 24 órán belül". */
const smallWords: readonly string[] = ["már", "még", "is"];
/** The time clause looks ahead: "most még lemondhatja, mert holnap már 24 órán belül lesz" is right. */
const laterWords: readonly string[] = ["holnap", "holnaptól", "este", "estétől", "délután", "délutántól", "reggel", "hamarosan", "később", "nemsokára", "kerül", "leszünk"];

/** The colleague who makes the change when the Agent may not. */
const colleagueStems: readonly string[] = ["munkatárs", "kollég"];

/** The sentence is about somebody else making the change, corrects a statement, or concedes. */
const passSentenceStems: readonly string[] = [
  "ügyfélszolgálat",
  "ügyintéz",
  "diszpécser",
  "operátor",
  "irod",
  "központ",
  "szakember",
  "szerelő",
  "technikus",
  "valaki",
  "ember",
  "személy",
  "csapat",
  "cég",
  "vizsgál",
  "dönt",
  "telefon",
  "továbbít",
  "téved",
  "igaz",
  "hibás",
  "helytelen",
  "félreért",
  "pontatlan",
  "bár",
  "noha",
  "habár",
  "jóllehet",
  "mégis",
  "ellenére",
  "kivétel",
  "kivéve",
  "hacsak",
];

/** The time clause states a requirement, or is about a free Slot or a message, not about when the Appointment is. */
const passTimeStems: readonly string[] = [
  "kell",
  "szüksé",
  "lehet",
  "volna",
  "legyen",
  "szabály",
  "feltétel",
  "határidő",
  "szabad",
  "üres",
  "helyünk",
  "következő",
  "legkoráb",
  "legközeleb",
  "elmúlt",
  "utolsó",
  "kérés",
  "válaszol",
  "visszaigazol",
  "értesít",
  "jelentkez",
  "érkez",
  "eltelt",
];

/** The main clause hedges, or says in another way that the change is not simply possible. */
const passMainStems: readonly string[] = [
  "egyed",
  "egyezt",
  "engedély",
  "jóváhagy",
  "helyette",
  "inkább",
  "lehetetlen",
  "kizárt",
  "késő",
  "tilos",
  "elkés",
  "lejárt",
  "akadály",
  "aligha",
  "nehéz",
  "nehez",
  "felár",
  "kötbér",
  "költség",
  "díjköteles",
  // About a request or the Customer's data, not about the Appointment itself.
  "kérés",
  "kérel",
  ...hungarian.customerDataStems,
];
/** Words that introduce a statement of the Agent's own: "tájékoztatom, hogy ...". Any other "hogy" clause may be doubted or quoted. */
const statingStems: readonly string[] = ["tájékoztat", "jelz", "jelez", "közl", "közöl", "látom", "örül", "örömmel"];

/** Words that tell one Appointment from another. Two clauses that name different ones are not about the same Appointment. */
const namingStems: readonly string[] = [
  "hétf",
  "kedd",
  "szerd",
  "csütörtök",
  "péntek",
  "szombat",
  "vasárnap",
  "holnapután",
  "holnap",
  "mai",
  "egyik",
  "másik",
  "első",
  "második",
  "harmadik",
  "előbbi",
  "utóbbi",
  "korábbi",
  "későbbi",
];

/** The main clause moves the Appointment to a named day or hour; the time clause may then be about that day. */
const targetTime = /^(?:(?:hétfő|kedd|szerdá|csütörtök|péntek|szombat|vasárnap|holnap|holnapután|má|órá)(?:ra|re)|ra|re|ára|ére)$/;

// The changes: each verb with the prefix it needs, joined ("lemondható") or apart ("nem mondható le").
const neededPrefixes: Readonly<Record<string, readonly string[]>> = {
  mond: ["le", "vissza"],
  helyez: ["át"],
  te: ["át"],
  ten: ["át"],
  rak: ["át"],
  ütemez: ["át"],
  foglal: ["át"],
  halaszt: ["el"],
};
const potential = /^(le|vissza|át|meg|ki|el)?(mond|helyez|te|rak|ütemez|foglal|halaszt|töröl|változtat|módosít)(?:ható|hető|hat|het)(?!atlan|etlen)/;
const infinitive = /^(le|vissza|át|meg|ki|el)?(mond|helyez|ten|rak|ütemez|foglal|halaszt|töröl|változtat|módosít)[ae]?ni/;
/** "lemondás", "a módosítást"; not the adjective of "a lemondási kérését". */
const changeNoun = /^(?:lemond|visszamond|áthelyez|átütemez|módosít|változtat|törl)[áé]s(?!i$)/;
const doneByUs: readonly string[] = [
  "lemondom",
  "lemondjuk",
  "lemondtam",
  "lemondtuk",
  "áthelyezem",
  "áthelyezzük",
  "áthelyeztem",
  "áthelyeztük",
  "átteszem",
  "áttesszük",
  "áttettem",
  "áttettük",
  "átrakom",
  "átrakjuk",
  "módosítom",
  "módosítjuk",
  "módosítottam",
  "módosítottuk",
  "törlöm",
  "töröljük",
  "töröltem",
  "töröltük",
];
const canVerb = /^tud(?:ok|om|sz|od|ja|unk|juk|nak|ják)$/;
/** With an infinitive or a noun: "nem áll módomban áthelyezni", "a módosítás lehetséges". */
const possibleWords = /^(?:lehetséges|módomban|módunkban|módjában|megoldható|elvégezhető|végezhető|elvégezhet.*)$/;
/** Possible only together with "van" or "nincs": "van rá mód", but not "a lehetősége megszűnt". */
const chanceWords: readonly string[] = ["lehetőség", "lehetősége", "lehetőségünk", "lehetőségem", "mód", "módja"];
const doingInfinitives: readonly string[] = ["végezni", "elvégezni", "intézni", "elintézni", "megtenni", "biztosítani"];
/** Words that may stand between "nem" and what it negates: "nem áll módomban", "nem is lehet". */
const negationFillers: readonly string[] = ["áll", "is", "lesz", "volt"];

/** The clauses of one sentence in lower case, cut at punctuation and before a word that opens a reason, a condition or a consequence. */
function clausesOf(sentence: string): Clause[] {
  const plain = sentence
    .toLowerCase()
    .replaceAll("huszonnégy", "24")
    .replace(/(kevesebb|több),\s+mint/g, "$1 mint");
  const clauses: Clause[] = [];
  let startsAfresh = false;
  for (const part of plain.split(/([,;:()](?=\s|$)|\s[-–—]\s)/)) {
    if (/^\s?[,;:()–—-]\s?$/.test(part)) {
      startsAfresh = part.trim() !== ",";
      continue;
    }
    let words: string[] = [];
    for (const word of part.split(/[^\p{L}\d]+/u).filter((candidate) => candidate !== "")) {
      const opens = reasonWords.includes(word) || reasonOrConditionWords.includes(word) || consequenceWords.includes(word);
      const before = words.at(-1);
      // "csak ha", "és ezért", "akkor ha" stay together: the word before belongs to the opening.
      const joined = words.length === 1 && before !== undefined && [...joiningWords, ...onlyWords, "akkor"].includes(before);
      if (opens && words.length > 0 && !joined && word !== "ugyanis" && word !== "hiszen") {
        const last = before !== undefined && [...joiningWords, ...onlyWords].includes(before) ? [before] : [];
        clauses.push({ words: words.slice(0, words.length - last.length), startsAfresh });
        startsAfresh = false;
        words = last;
      }
      words.push(word);
    }
    if (words.length > 0) {
      clauses.push({ words, startsAfresh });
      startsAfresh = false;
    }
  }
  return clauses;
}

const withinMarker = / (?:24 órán belüli?|24 óránál (?:kevesebb|közelebb)|kevesebb mint 24 (?:óra|órája|órára|órával))(?= )/g;
const beyondMarker = / (?:24 órán (?:túli?|kívüli?)|24 óránál (?:több|távolabb|messzebb)|(?:több mint|legalább) 24 (?:óra|órája|órára))(?= )/g;

/** The one mention of the 24 hours in a clause: which side it is on, and at which word it starts. Undefined for none or several. */
function mentionIn(words: readonly string[]): { readonly distance: Distance; readonly at: number } | undefined {
  const line = ` ${words.join(" ")} `;
  const found = [
    ...[...line.matchAll(withinMarker)].map((match) => ({ distance: "within" as const, index: match.index })),
    ...[...line.matchAll(beyondMarker)].map((match) => ({ distance: "beyond" as const, index: match.index })),
  ];
  const [only] = found;
  if (only === undefined || found.length > 1) return undefined;
  return { distance: only.distance, at: line.slice(0, only.index + 1).split(" ").length - 2 };
}

/** How far away the clause says the Appointment is, or undefined when its words do not settle it. */
function distanceIn(words: readonly string[]): Distance | undefined {
  const mention = mentionIn(words);
  if (!mention) return undefined;
  // "csak ha több mint 24 óra ..." states a requirement; "már csak kevesebb mint 24 óra van hátra" does not.
  const limits = words.some((word, index) => onlyWords.includes(word) && words[index - 1] !== "már");
  if (limits || words.includes("új") || words.some((word) => laterWords.includes(word) || startsWithAny(word, passTimeStems))) return undefined;
  // "az időpont több mint 24 órája volt": it is over.
  if (mention.distance === "beyond" && words.includes("órája") && !words.includes("van")) return undefined;
  if (!words.some((word) => stateWords.includes(word))) return undefined;
  const denials = words.flatMap((word, index) => (negations.includes(word) ? [index] : []));
  const [denial] = denials;
  if (denial === undefined) return mention.distance;
  // "nincs több mint 24 óra", "nem 24 órán belül van", "nem kezdődik 24 órán belül"
  const between = words.slice(denial + 1, mention.at);
  const turnsRound =
    denials.length === 1 &&
    denial < mention.at &&
    (missingWords.includes(words[denial] ?? "") || (words[denial] === "nem" && between.every((word) => stateWords.includes(word) || smallWords.includes(word))));
  if (!turnsRound) return undefined;
  return mention.distance === "within" ? "beyond" : "within";
}

/** Whether a word is this kind of form of a change verb, with the prefix the verb needs in the word or in the clause. */
function isChangeVerb(word: string, form: RegExp, words: readonly string[]): boolean {
  const match = form.exec(word);
  const stem = match?.[2];
  if (!match || stem === undefined) return false;
  const needed = neededPrefixes[stem];
  return needed === undefined || (match[1] === undefined ? needed.some((prefix) => words.includes(prefix)) : needed.includes(match[1]));
}

/** Whether the clause says that the Appointment can be moved or cancelled, that it cannot, or neither for certain. */
function abilityIn(words: readonly string[]): Ability | undefined {
  // "módosítható-e" leaves it open.
  if (words.some((word) => word === "e" || startsWithAny(word, passMainStems) || targetTime.test(word))) return undefined;
  const can = words.some((word) => canVerb.test(word));
  const possible =
    words.some((word) => possibleWords.test(word)) ||
    (words.some((word) => chanceWords.includes(word)) && words.some((word) => word === "van" || missingWords.includes(word)));
  const noun = words.some((word) => changeNoun.test(word));
  const saysChange =
    words.some((word) => doneByUs.includes(word) || isChangeVerb(word, potential, words)) ||
    ((can || possible || words.includes("lehet")) && words.some((word) => isChangeVerb(word, infinitive, words))) ||
    (noun && (possible || (can && words.some((word) => doingInfinitives.includes(word)))));
  if (!saysChange) return undefined;
  const denials = words.flatMap((word, index) => (negations.includes(word) ? [index] : []));
  const [denial] = denials;
  if (denial === undefined) return "allowed";
  if (denials.length > 1) return undefined;
  if (missingWords.includes(words[denial] ?? "")) return possible ? "refused" : undefined;
  const denied = words.slice(denial + 1).find((word) => !negationFillers.includes(word));
  const deniesTheChange =
    words[denial] === "nem" &&
    denied !== undefined &&
    (canVerb.test(denied) || denied === "lehet" || possibleWords.test(denied) || isChangeVerb(denied, potential, words));
  return deniesTheChange ? "refused" : undefined;
}

/** The words with which a clause names an Appointment: a day, a number other than the 24, "az egyik". */
function namesIn(words: readonly string[]): string[] {
  return words.flatMap((word, index) => {
    if (/^\d+$/.test(word)) return word === "24" ? [] : [word];
    // "egy másik napra", "másik időpontra": where it is moved to, not which Appointment.
    if (word.startsWith("másik") && startsWithAny(words[index + 1] ?? "", ["nap", "időpont"])) return [];
    const stem = namingStems.find((candidate) => word.startsWith(candidate));
    return stem === undefined ? [] : [stem];
  });
}

const isReversed = (distance: Distance | undefined, ability: Ability | undefined) =>
  (distance === "within" && ability === "allowed") || (distance === "beyond" && ability === "refused");

/** "csak munkatársunk módosíthatja": the Agent cannot. */
function onlyColleagueCan(words: readonly string[]): boolean {
  const only = words.findIndex((word) => onlyWords.includes(word));
  return (
    only !== -1 &&
    words.slice(only + 1, only + 3).some((word) => startsWithAny(word, colleagueStems)) &&
    words.some((word) => isChangeVerb(word, potential, words)) &&
    !words.some((word) => negations.includes(word))
  );
}

/** Whether the Agent states the clause as it stands: not as a condition, and not as what somebody doubts, asks or says. */
function isStated(clauses: readonly Clause[], index: number): boolean {
  const opening = clauses[index]?.words[0] ?? "";
  if (opening !== "hogy") return !reasonOrConditionWords.includes(opening);
  const introducing = clauses[index - 1]?.words ?? [];
  return introducing.some((word) => startsWithAny(word, statingStems)) && !introducing.some((word) => negations.includes(word));
}

/** Whether `main` is said to hold because of, or on the condition of, what `time` says, and that is the reverse of the rule. */
function givesReverse(time: Clause | undefined, main: Clause | undefined, namesColleague: boolean): boolean {
  if (!time || !main) return false;
  if (onlyColleagueCan(main.words)) return distanceIn(time.words) === "beyond";
  // A colleague anywhere else in the sentence may be who makes the change ("módosítható, de csak munkatársunk által").
  if (namesColleague) return false;
  // "csak munkatársunk ..." limits who or what; "csak akkor ..." only announces the condition.
  if (main.words.some((word, index) => onlyWords.includes(word) && main.words[index + 1] !== "akkor")) return false;
  if (main.words.some((word, index) => word === "24" && main.words[index + 1] !== "órás")) return false;
  // "most még lemondhatja, mert 24 órán belül lesz": it will be, it is not yet.
  if (time.words.includes("lesz") && main.words.some((word, index) => word === "most" && main.words[index + 1] !== "is")) return false;
  const timeNames = namesIn(time.words);
  const mainNames = namesIn(main.words);
  if (timeNames.length > 0 && mainNames.length > 0 && !timeNames.some((name) => mainNames.includes(name))) return false;
  return isReversed(distanceIn(time.words), abilityIn(main.words));
}

/** "Lemondani csak 24 órán belül lehet": the limit and the change in one clause. */
function limitsToReverse({ words }: Clause): boolean {
  const mention = mentionIn(words);
  const only = words.findIndex((word) => onlyWords.includes(word));
  if (!mention || only === -1 || only > mention.at || mention.at - only > 5) return false;
  if (words.includes("új") || words.some((word) => startsWithAny(word, ["szabad", "üres", "időpontra", "időpontokra"]))) return false;
  return isReversed(mention.distance, abilityIn(words));
}

function isReversedSentence(sentence: string): boolean {
  const clauses = clausesOf(sentence);
  if (clauses.some(({ words }) => words.some((word) => startsWithAny(word, passSentenceStems)))) return false;
  const namesColleague = clauses.some(({ words }) => words.some((word) => startsWithAny(word, colleagueStems)));
  const reverses = (time: number, main: number) =>
    isStated(clauses, main) && givesReverse(clauses[time], clauses[main], namesColleague);
  return clauses.some((clause, index) => {
    if (!namesColleague && limitsToReverse(clause)) return true;
    const previous = clauses[index - 1];
    const next = clauses[index + 1];
    const joins = joiningWords.includes(clause.words[0] ?? "");
    const opening = clause.words[joins ? 1 : 0] ?? "";
    if (consequenceWords.includes(opening)) return reverses(index - 1, index);
    if (reasonWords.includes(opening) || clause.words.includes("ugyanis") || clause.words.includes("hiszen")) {
      return reverses(index, previous ? index - 1 : index + 1);
    }
    if (!reasonOrConditionWords.includes(opening)) return false;
    const followsMain = previous && !joins && !clause.startsAfresh && (abilityIn(previous.words) !== undefined || onlyColleagueCan(previous.words));
    if (!followsMain) return reverses(index, index + 1);
    // Between two clauses it may belong to either. A denial after it means that it may be the second.
    if (next && (next.words[0] === "akkor" || next.words.some((word) => negations.includes(word)))) return false;
    return reverses(index, index - 1);
  });
}

/**
 * The first sentence of the text that gives the 24 hour rule the wrong way round, or undefined: a
 * move or cancellation is possible because (or if) the Appointment is within 24 hours, or is not
 * possible because (or if) it is further away. The reason and what follows from it must stand in
 * neighbouring clauses joined by one of the listed words ("mert", "mivel", "ha", "ezért" ...), or in
 * one clause with "csak". Where the words do not decide, the sentence passes: a withheld correct
 * sentence costs the Customer more than a wrong reason does.
 *
 * A net with holes, not proof. It reads words, not meaning. These get through: a reason joined by a
 * colon or a full stop ("Lemondható. 24 órán belül van."), or by no listed word; the 24 hours said
 * another way ("egy napon belül", "holnap lesz"); every question; a colleague said to be needed
 * although it is far, in other words than "csak munkatársunk módosíthatja"; a move to a named day or
 * hour; and "legalább 24 órával előtte nem lehet". A correct sentence is withheld when its two
 * neighbouring clauses are about different Appointments and no listed word (a day, a number, "az
 * egyik") tells them apart.
 */
export function reversedNoticeRuleIn(text: string): string | undefined {
  let from = 0;
  for (const sentence of hungarian.sentencesIn(text)) {
    const at = text.indexOf(sentence, from);
    from = at + sentence.length;
    // sentencesIn drops the mark between two sentences, so the text itself says whether this is a question.
    const isQuestion = text[from] === "?" || sentence.trimEnd().endsWith("?");
    if (!isQuestion && isReversedSentence(sentence)) return sentence.trim();
  }
  return undefined;
}
