/**
 * Curated iconic commanders for the landing experience. Image URLs are the
 * Scryfall `normal` scans as stored in the local graph DB; pass them through
 * `artCrop()` for banner renditions. Kept static so the landing page paints
 * instantly and works even when the API is cold.
 */
export interface Legend {
  name: string;
  colors: string[];
  tagline: string;
  image: string;
}

export const LEGENDS: Legend[] = [
  {
    name: "Atraxa, Praetors' Voice",
    colors: ["W", "U", "B", "G"],
    tagline: "Counters on everything",
    image:
      "https://cards.scryfall.io/normal/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.jpg?1599707796",
  },
  {
    name: "Krenko, Mob Boss",
    colors: ["R"],
    tagline: "Goblins, exponentially",
    image:
      "https://cards.scryfall.io/normal/front/8/2/824b2d73-2151-4e5e-9f05-8f63e2bdcaa9.jpg?1730632010",
  },
  {
    name: "Yuriko, the Tiger's Shadow",
    colors: ["U", "B"],
    tagline: "Ninja tempo and topdecks",
    image:
      "https://cards.scryfall.io/normal/front/f/e/fe9be3e0-076c-4703-9750-2a6b0a178bc9.jpg?1761053654",
  },
  {
    name: "The Ur-Dragon",
    colors: ["W", "U", "B", "R", "G"],
    tagline: "All the dragons",
    image:
      "https://cards.scryfall.io/normal/front/1/0/10d42b35-844f-4a64-9981-c6118d45e826.jpg?1689999317",
  },
  {
    name: "Meren of Clan Nel Toth",
    colors: ["B", "G"],
    tagline: "Endless reanimation",
    image:
      "https://cards.scryfall.io/normal/front/5/0/508b1442-bf2c-4ad6-9bcf-bd894e081ab6.jpg?1743207181",
  },
  {
    name: "Kaalia of the Vast",
    colors: ["W", "B", "R"],
    tagline: "Angels, demons, dragons",
    image:
      "https://cards.scryfall.io/normal/front/e/7/e71c8c39-3fbb-4a42-9cf6-b3224f5a56fc.jpg?1717013745",
  },
  {
    name: "Muldrotha, the Gravetide",
    colors: ["U", "B", "G"],
    tagline: "Value from the grave",
    image:
      "https://cards.scryfall.io/normal/front/7/0/705b4d97-2f50-47f7-9053-d748f4337553.jpg?1769685324",
  },
  {
    name: "Niv-Mizzet, Parun",
    colors: ["U", "R"],
    tagline: "Draw, ping, repeat",
    image:
      "https://cards.scryfall.io/normal/front/8/6/86c5c337-d25f-4c3e-9762-09ed0c2d36d7.jpg?1712354750",
  },
  {
    name: "Edgar Markov",
    colors: ["W", "B", "R"],
    tagline: "Vampire aristocrats",
    image:
      "https://cards.scryfall.io/normal/front/a/5/a577ba08-0aa8-45be-aa83-d5078770127c.jpg?1736468492",
  },
  {
    name: "Omnath, Locus of Creation",
    colors: ["W", "U", "R", "G"],
    tagline: "Landfall gone wild",
    image:
      "https://cards.scryfall.io/normal/front/4/e/4e4fb50c-a81f-44d3-93c5-fa9a0b37f617.jpg?1776479048",
  },
  {
    name: "Lathril, Blade of the Elves",
    colors: ["B", "G"],
    tagline: "Elf overwhelm",
    image:
      "https://cards.scryfall.io/normal/front/8/d/8d4e5480-a287-4a25-b855-a26dae555b1c.jpg?1730489505",
  },
  {
    name: "Isshin, Two Heavens as One",
    colors: ["W", "B", "R"],
    tagline: "Attack triggers, doubled",
    image:
      "https://cards.scryfall.io/normal/front/a/0/a062a004-984e-4b62-960c-af7288f7a3e9.jpg?1768629410",
  },
  {
    name: "Gishath, Sun's Avatar",
    colors: ["W", "R", "G"],
    tagline: "Dinosaur stampede",
    image:
      "https://cards.scryfall.io/normal/front/b/c/bc4a65de-23b5-48f0-b8b7-94608eaced3e.jpg?1699044539",
  },
  {
    name: "Wilhelt, the Rotcleaver",
    colors: ["U", "B"],
    tagline: "The zombie horde marches",
    image:
      "https://cards.scryfall.io/normal/front/2/5/2501a911-d072-436d-ae3b-a5164e3b30aa.jpg?1675456154",
  },
  {
    name: "Miirym, Sentinel Wyrm",
    colors: ["U", "R", "G"],
    tagline: "Every dragon, twice",
    image:
      "https://cards.scryfall.io/normal/front/a/9/a934590b-5c70-4f07-af67-fbe817a99531.jpg?1674137589",
  },
  {
    name: "Teysa Karlov",
    colors: ["W", "B"],
    tagline: "Death pays double",
    image:
      "https://cards.scryfall.io/normal/front/c/d/cd14f1ce-7fcd-485c-b7ca-01c5b45fdc01.jpg?1689999296",
  },
  {
    name: "Sisay, Weatherlight Captain",
    colors: ["W", "U", "B", "R", "G"],
    tagline: "A legendary toolbox",
    image:
      "https://cards.scryfall.io/normal/front/5/a/5a293c45-1e73-4527-be2f-2dcd5c47b610.jpg?1650730165",
  },
  {
    name: "Prosper, Tome-Bound",
    colors: ["B", "R"],
    tagline: "Exile it, then profit",
    image:
      "https://cards.scryfall.io/normal/front/d/7/d743336e-d5c7-4053-a23d-92ec7581f74e.jpg?1631839207",
  },
];
