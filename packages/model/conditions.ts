import locations from "./venues.json" with { type: "json" };
import type { Fixture } from "./index.ts";
const venues = locations.venues as unknown as Record<
  string,
  [string, number, number]
>;
const bases: Record<string, string> = locations.bases;
export function location(venueId?: string, awayId?: string) {
  const venue = venues[venueId ?? ""],
    base = venues[bases[awayId ?? ""]];
  if (!venue) return;
  const [city, lat, lon] = venue;
  let distance;
  if (base) {
    const rad = Math.PI / 180;
    const a =
      Math.sin(((lat - base[1]) * rad) / 2) ** 2 +
      Math.cos(lat * rad) *
        Math.cos(base[1] * rad) *
        Math.sin(((lon - base[2]) * rad) / 2) ** 2;
    distance = Math.round(12742 * Math.asin(Math.min(1, Math.sqrt(a))));
  }
  return { city, lat, lon, distance };
}
export function weatherURL(f: Fixture) {
  const venue = location(f.venueId);
  if (!venue) return;
  return (
    "https://api.open-meteo.com/v1/forecast?latitude=" +
    venue.lat +
    "&longitude=" +
    venue.lon +
    "&hourly=temperature_2m,precipitation,wind_speed_10m&timezone=GMT&forecast_days=7"
  );
}
export function conditions(payload: any, f: Fixture) {
  const h = payload?.hourly;
  const i = h?.time?.indexOf(f.at.slice(0, 13) + ":00");
  if (!(i >= 0)) return;
  const values = [
    h.temperature_2m?.[i],
    h.precipitation?.[i],
    h.wind_speed_10m?.[i],
  ];
  if (!values.every(Number.isFinite)) return;
  return {
    temp: values[0] as number,
    rain: values[1] as number,
    wind: values[2] as number,
  };
}
