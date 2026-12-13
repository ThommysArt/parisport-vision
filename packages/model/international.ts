export const tournaments: Record<string, string> = {
  "3947": "European qualifying",
  "5699": "Concacaf Champions Cup",
  "3902": "AFC Champions League Elite",
  "2391": "CAF Champions League",
  "5462": "UEFA Super Cup",
  "22902": "Intercontinental Cup",
  "775": "Champions League",
  "776": "Europa League",
  "20296": "Conference League",
  "783": "Copa Libertadores",
  "5454": "Copa Sudamericana",
  "5501": "Club World Cup",
  "606": "World Cup",
  "781": "European Championship",
  "780": "Copa América",
  "3908": "Africa Cup of Nations",
  "20219": "Asian Cup",
  "4004": "Gold Cup",
  "2395": "UEFA Nations League",
  "19267": "Concacaf Nations League",
  "3922": "International friendly",
  "786": "World Cup qualifying · UEFA",
  "787": "World Cup qualifying · CONMEBOL",
  "788": "World Cup qualifying · Concacaf",
  "789": "World Cup qualifying · AFC",
  "790": "World Cup qualifying · CAF",
  "792": "World Cup qualifying · OFC",
};
export const globalCodes: Record<string, string> = Object.fromEntries(
  Object.keys(tournaments).map((id) => [
    id,
    [
      "5699",
      "3902",
      "2391",
      "5462",
      "22902",
      "775",
      "776",
      "20296",
      "783",
      "5454",
      "5501",
    ].includes(id)
      ? "CLUB"
      : "INT",
  ]),
);
export const worldNames: Record<string, string> = {
  INT: "National teams",
  CLUB: "International clubs",
};
import aliases from "./countries.json" with { type: "json" };
export const countries: Record<string, string> = aliases;
