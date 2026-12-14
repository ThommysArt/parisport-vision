import ids from "./team-ids.json";
import historical from "./historical-crests.json";

// Former league members from ESPN season standings (2015–25) are display-only.
// Keep them out of the team registry used to resolve current fixtures.
const badges = new Map<string, string>([
  ...Object.entries(historical as Record<string, string>),
  ...Object.entries(ids).map(([id, name]) => [name, id] as const),
]);
export function crestUrl(name: string) {
  const id = badges.get(name);
  return id
    ? `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`
    : undefined;
}
