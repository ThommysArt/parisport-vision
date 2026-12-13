import { useState } from "react";
import { Page, Leagues } from "../../shell";
import { Picker } from "../../picker";
export default function Matchup() {
  const [code, setCode] = useState("E0");
  return (
    <Page title="Matchup">
      <Leagues code={code} select={setCode} />
      <Picker key={code} code={code} />
    </Page>
  );
}
