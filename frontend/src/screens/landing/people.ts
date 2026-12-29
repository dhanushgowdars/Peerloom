// A public page cannot read a private community, so these are facts about invented people, copied
// from backend/seeds/sample.py and backend/app/guests/scenarios.py. The pages say that they are
// invented. Change them there and here together.
export type Someone = { display_name: string; portrait: string; teaches: string; wants: string };

const one = (display_name: string, drawing: string, teaches: string, wants: string): Someone => ({
  display_name,
  portrait: `peeps-${drawing}`,
  teaches,
  wants,
});

export const ASHA = one("Asha", "01", "SQL", "Figma");
export const BEN = one("Ben", "02", "Figma", "SQL");
export const KAI = one("Kai", "12", "", "Machine learning");
export const YARA = one("Yara", "13", "Public speaking", "Machine learning");
export const NOAH = one("Noah", "24", "Python", "React");
export const LUKAS = one("Lukas", "16", "React", "Python");
export const DINA = one("Dina", "09", "Kotlin", "3D modelling");

export const PEOPLE: Someone[] = [
  ASHA,
  BEN,
  one("Chen", "03", "Python", "Public speaking"),
  one("Sara", "17", "Data visualisation", "Illustration"),
  one("Lina", "10", "Illustration", "Presenting"),
  one("Olu", "05", "Presenting", "Data visualisation"),
  one("Yusuf", "15", "Japanese", "Python"),
];

export type Pair = { learner: Someone; teacher: Someone; skill: string };
/** Who wants something that another of these people teaches. */
export const PAIRS: Pair[] = PEOPLE.flatMap((learner) => {
  const teacher = PEOPLE.find((other) => other.teaches === learner.wants);
  return teacher ? [{ learner, teacher, skill: learner.wants }] : [];
});
