// Draws the two portrait sets once. The pictures are committed; the app does not need this file.
// Run it from a folder that has @dicebear/core@9 and @dicebear/collection@9: node make.mjs <this folder>
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const from = createRequire(pathToFileURL(`${process.cwd()}/x.js`));
const load = async (name) => import(pathToFileURL(from.resolve(name)).href);
const { createAvatar } = await load("@dicebear/core");
const { openPeeps, notionists } = await load("@dicebear/collection");
const out = process.argv[2];
const file = (set, i, svg) =>
  writeFileSync(`${out}/${set}/${String(i).padStart(2, "0")}.svg`, svg.replace(/ id="[^"]*title[^"]*"/, ""));

// Hair, face, skin, clothes, glasses, beard. The first ones are the people that the pages show largest.
const PEOPLE = [
  ["longCurly", "smile", "ae5d29", "2f49f5"],
  ["short4", "smile", "edb98a", "ffffff", "", "full"],
  ["mediumStraight", "calm", "ffdbb4", "17a673"],
  ["bangs", "cute", "d08b5b", "ff8fa8"],
  ["dreads1", "smile", "694d3d", "ffd84d"],
  ["turban", "smile", "ae5d29", "8fb4ff", "", "full3"],
  ["bun2", "smileBig", "d08b5b", "ffffff"],
  ["short2", "calm", "ffdbb4", "2f49f5", "glasses2"],
  ["medium1", "smile", "ae5d29", "17a673"],
  ["hijab", "smile", "d08b5b", "8fb4ff"],
  ["afro", "smileBig", "694d3d", "ff8fa8"],
  ["short5", "smile", "edb98a", "ffd84d"],
  ["longBangs", "calm", "ffdbb4", "2f49f5", "glasses"],
  ["twists", "cute", "694d3d", "ffffff"],
  ["pomp", "smile", "d08b5b", "17a673", "", "moustache4"],
  ["grayShort", "calm", "edb98a", "8fb4ff", "glasses3"],
  ["buns", "smileBig", "ae5d29", "ffd84d"],
  ["flatTop", "smile", "694d3d", "2f49f5"],
  ["medium3", "cute", "edb98a", "ff8fa8"],
  ["short1", "smileBig", "ae5d29", "ffffff"],
  ["long", "smile", "ffdbb4", "ffd84d"],
  ["cornrows", "calm", "694d3d", "17a673"],
  ["mediumBangs2", "smile", "d08b5b", "8fb4ff", "glasses4"],
  ["hatBeanie", "smile", "edb98a", "ff8fa8"],
];
PEOPLE.forEach(([head, face, skin, clothes, glasses, beard], i) =>
  file(
    "people",
    i,
    createAvatar(openPeeps, {
      seed: `peerloom-${i}`,
      head: [head],
      face: [face],
      skinColor: [skin],
      clothingColor: [clothes],
      headContrastColor: [["2c1b18", "191431", "4a312c"][i % 3]],
      accessories: glasses ? [glasses] : [],
      accessoriesProbability: glasses ? 100 : 0,
      facialHair: beard ? [beard] : [],
      facialHairProbability: beard ? 100 : 0,
      maskProbability: 0,
    }).toString(),
  ),
);

// Chosen by eye from the first 48 that the set draws.
const LINE = [17, 45, 21, 29, 14, 5, 34, 32, 8, 42, 4, 30, 43, 38, 0, 2, 35, 10, 40, 39, 47, 12, 41, 11];
LINE.forEach((seed, i) =>
  file("line", i, createAvatar(notionists, { seed: `p${seed}`, gestureProbability: 0 }).toString()),
);
