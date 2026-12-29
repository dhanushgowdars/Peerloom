// Words that more than one screen needs.
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const LEVELS = ["New to it", "Basics", "Working", "Advanced"];

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** "Asha, Ben and Chen" */
export const listOf = (words: string[]) =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

export const namesOf = (people: { display_name: string }[]) =>
  listOf(people.map((person) => person.display_name));

/** "1 person", "3 people" */
export const count = (number: number, one: string, many = `${one}s`) =>
  `${number} ${number === 1 ? one : many}`;

/** Up to two initials, for someone without a drawing. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : words;
  return letters.map((word) => [...(word ?? "")][0]?.toUpperCase() ?? "").join("");
}

const displays: Partial<Record<"language" | "region", Intl.DisplayNames>> = {};
function display(type: "language" | "region", code: string) {
  try {
    displays[type] ??= new Intl.DisplayNames(["en"], { type });
    return displays[type].of(code) ?? code;
  } catch {
    return code; // Not a code, so it is a name already.
  }
}
/** The English name for a code such as "kn". A name is returned as it is. */
export const languageName = (code: string) =>
  /^[a-z]{2,3}$/.test(code) ? display("language", code) : code;
/** The name for a code such as "IN". No flag: a flag says more than where someone lives. */
export const countryName = (code: string) => (/^[A-Z]{2}$/.test(code) ? display("region", code) : code);

/** The name for a code of GET /lists, or a readable form of it while the lists are loading. */
export const nameIn = (list: { code: string; name: string }[] | undefined, code: string) =>
  list?.find((one) => one.code === code)?.name ?? code.replaceAll("_", " ");

/** The bar at the top already says that this is a sample. */
export const placeName = (name: string) => name.replace(/^Sample: /, "");
