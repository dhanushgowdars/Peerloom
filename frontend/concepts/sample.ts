// PROTOTYPE FIXTURE. A public page cannot read a private space, so the two landing pages show these
// facts, copied from the invented sample club in backend/seeds/sample.py. The pages say so.
export type Person = {
  name: string;
  teaches: string;
  wants: string;
  free: { day: number; from: number; to: number }[];
};
const at = (hour: number) => hour * 60;

export const PEOPLE: Person[] = [
  {
    name: "Asha",
    teaches: "SQL",
    wants: "Figma",
    free: [
      { day: 1, from: at(18), to: at(21) },
      { day: 3, from: at(18), to: at(21) },
      { day: 5, from: at(10), to: at(13) },
    ],
  },
  {
    name: "Ben",
    teaches: "Figma",
    wants: "SQL",
    free: [
      { day: 1, from: at(18.5), to: at(21) },
      { day: 3, from: at(18), to: at(20) },
    ],
  },
  {
    name: "Chen",
    teaches: "Python",
    wants: "Public speaking",
    free: [0, 1, 2, 3, 4].map((day) => ({ day, from: at(18), to: at(21) })),
  },
  {
    name: "Sara",
    teaches: "Data visualisation",
    wants: "Illustration",
    free: [
      { day: 1, from: at(14), to: at(17) },
      { day: 2, from: at(13), to: at(16) },
      { day: 5, from: at(14), to: at(17) },
    ],
  },
  {
    name: "Lina",
    teaches: "Illustration",
    wants: "Presenting",
    free: [
      { day: 2, from: at(9), to: at(10) },
      { day: 3, from: at(16), to: at(18) },
    ],
  },
  {
    name: "Olu",
    teaches: "Presenting",
    wants: "Data visualisation",
    free: [{ day: 0, from: at(18), to: at(21) }],
  },
  {
    name: "Yusuf",
    teaches: "Japanese",
    wants: "Python",
    free: [
      { day: 4, from: at(17), to: at(20) },
      { day: 5, from: at(14), to: at(15) },
    ],
  },
];

/** Who wants something that another of these people teaches. */
export const PAIRS = PEOPLE.flatMap((learner) => {
  const teacher = PEOPLE.find((one) => one.teaches === learner.wants);
  return teacher ? [{ learner, teacher, skill: learner.wants }] : [];
});
