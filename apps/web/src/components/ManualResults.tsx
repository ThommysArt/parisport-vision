// Manual results input for retraining.
// Allows users to input new match results and retrain the model.

import { useState } from "react";
import { Button, Panel, Input, Select } from "./ui";

export type ManualResult = {
  league: string;
  home: string;
  away: string;
  homeGoals: number;
  awayGoals: number;
  date: string;
};

export function ManualResultsInput({
  leagues,
  onSubmit,
}: {
  leagues: string[];
  onSubmit: (results: ManualResult[]) => void;
}) {
  const [results, setResults] = useState<ManualResult[]>([]);
  const [current, setCurrent] = useState<ManualResult>({
    league: leagues[0] ?? "E0",
    home: "",
    away: "",
    homeGoals: 0,
    awayGoals: 0,
    date: new Date().toISOString().slice(0, 10),
  });

  const addResult = () => {
    if (!current.home || !current.away) return;
    setResults([...results, current]);
    setCurrent({
      ...current,
      home: "",
      away: "",
      homeGoals: 0,
      awayGoals: 0,
    });
  };

  const removeResult = (index: number) => {
    setResults(results.filter((_, i) => i !== index));
  };

  const submit = () => {
    if (results.length > 0) {
      onSubmit(results);
      setResults([]);
    }
  };

  return (
    <Panel>
      <h2>Manual Results Input</h2>
      <p className="note">
        Enter match results manually to retrain the model with new data.
      </p>

      <div className="manual-result-form">
        <Select
          label="League"
          value={current.league}
          onChange={(v) => setCurrent({ ...current, league: v })}
        >
          {leagues.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </Select>

        <Input
          label="Home Team"
          value={current.home}
          onChange={(v) => setCurrent({ ...current, home: v })}
          placeholder="Home team"
        />

        <Input
          label="Away Team"
          value={current.away}
          onChange={(v) => setCurrent({ ...current, away: v })}
          placeholder="Away team"
        />

        <div className="score-inputs">
          <Input
            label="Home Goals"
            type="number"
            value={String(current.homeGoals)}
            onChange={(v) =>
              setCurrent({ ...current, homeGoals: Number(v) || 0 })
            }
          />
          <Input
            label="Away Goals"
            type="number"
            value={String(current.awayGoals)}
            onChange={(v) =>
              setCurrent({ ...current, awayGoals: Number(v) || 0 })
            }
          />
        </div>

        <Input
          label="Date"
          type="date"
          value={current.date}
          onChange={(v) => setCurrent({ ...current, date: v })}
        />

        <Button onClick={addResult}>Add Result</Button>
      </div>

      {results.length > 0 && (
        <div className="manual-results-list">
          <h3>Pending Results ({results.length})</h3>
          {results.map((r, i) => (
            <div key={i} className="result-row">
              <span>
                {r.league}: {r.home} {r.homeGoals}-{r.awayGoals} {r.away}
              </span>
              <Button variant="icon" onClick={() => removeResult(i)}>
                ×
              </Button>
            </div>
          ))}
          <Button wide onClick={submit}>
            Retrain with {results.length} Results
          </Button>
        </div>
      )}
    </Panel>
  );
}
