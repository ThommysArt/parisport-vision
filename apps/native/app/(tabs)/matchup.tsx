import { useState } from "react";
import { Page, Leagues } from "../../shell";
import { CourtLab } from "../../court-lab";
import { SportSwitch } from "../../courts";
import { Picker } from "../../picker";
export default function Matchup() {
  const [sport, select] = useState(0);
  const [code, setCode] = useState("E0");
  return (
    <Page tab="matchup" title="Matchup">
      <SportSwitch prefix="Matchup" index={sport} select={select} />
      {sport ? (
        <CourtLab key={sport} basketball={sport === 1} />
      ) : (
        <>
          <Leagues code={code} select={setCode} />
          <Picker key={code} code={code} />
        </>
      )}
    </Page>
  );
}
