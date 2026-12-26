import { useCourtLab } from "@vision/model/useCourtLab";
import type { Game } from "@vision/model/courts";
import { Panel, Segmented, Select, SelectItem, Button } from "./ui";
export function CourtLab({
  basketball,
  openPage,
}: {
  basketball: boolean;
  openPage: (g: Game) => void;
}) {
  const l = useCourtLab(basketball);
  return (
    <Panel className="court-lab stack">
      {!basketball && (
        <Segmented labels={["ATP", "WTA"]} value={l.women} onChange={l.tour} />
      )}
      <div className="court-pair">
        {l.sides.map((side, i) => (
          <div key={i}>
            <p className="eyebrow">{l.labels[i]}</p>
            <Select
              aria-label={l.labels[i]}
              value={side.id}
              onValueChange={(id) => l.choose(i, id)}
            >
              {l.options
                .filter((p) => p.id !== l.sides[1 - i].id)
                .map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
            </Select>
          </div>
        ))}
      </div>
      <Button onClick={l.swap}>Swap sides</Button>
      {!basketball && !l.women && (
        <Segmented
          labels={["Best of 3", "Best of 5"]}
          value={l.best}
          onChange={l.format}
        />
      )}
      <p className="note">
        Hypothetical games use current form and cannot be added to a slip.
      </p>
      <Button variant="primary" onClick={() => openPage(l.run())}>
        Run model
      </Button>
    </Panel>
  );
}
