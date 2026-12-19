import { useState } from "react";
import {
  favoriteHandicap,
  withPrice,
  type Pick,
  type Criteria,
} from "@vision/model/slip";
import { pct } from "../util";
import { slipToggle } from "../store";
import { Button, Input } from "./ui";

export function priceLabel(p: Pick) {
  return p.price
    ? (p.priceSource === "entered" ? "Yours " : p.estimated ? "Est. " : "") +
        p.price.toFixed(2)
    : "—";
}

export function SlipMarkets({
  pick,
  choices,
  filter,
  active,
}: {
  pick: Pick;
  choices: Pick[];
  filter: Criteria;
  active: boolean;
}) {
  const alternate = favoriteHandicap(choices, filter);
  const featured =
    alternate && alternate.label !== pick.label ? alternate : undefined;
  const [label, setLabel] = useState(
    pick.priceSource === "entered" ? pick.label : "",
  );
  const [input, setInput] = useState(
    pick.priceSource === "entered" ? pick.price.toFixed(2) : "",
  );
  const line =
    choices.find((p) => p.label === label) ??
    featured ??
    choices.find((p) => p.label === pick.label) ??
    pick;
  const entered = input.trim() ? withPrice(line, input.trim()) : line;
  const allowed =
    entered && entered.price >= filter.min && entered.price <= filter.max;
  const gap = Math.abs(
    line.probability - (line.alternative ?? line.probability),
  );
  const price = entered?.price;
  const origin =
    line.priceSource === "feed"
      ? "DraftKings via ESPN"
      : line.priceSource === "market"
        ? "Est. odds from related lines"
        : "Est. odds from forecast";
  return (
    <details className="slip-markets">
      <summary>
        Compare markets
        {featured && (
          <span>
            {featured.label} · {priceLabel(featured)}
          </span>
        )}
      </summary>
      <div className="line-editor">
        <select
          aria-label={"Market for " + pick.game.home}
          value={line.label}
          onChange={(e) => {
            setLabel(e.target.value);
            setInput("");
          }}
        >
          {choices.map((p) => (
            <option key={p.label} value={p.label}>
              {p.label} · {priceLabel(p)}
            </option>
          ))}
        </select>
        <div className="line-numbers">
          <span>
            Forecast <b>{pct(line.probability)}</b>
          </span>
          {line.alternative !== undefined && (
            <span>
              Form <b>{pct(line.alternative)}</b>
            </span>
          )}
          <span>
            Break-even <b>{price ? (100 / price).toFixed(1) + "%" : "—"}</b>
          </span>
        </div>
        <p className="note">
          {line.marketProbability !== undefined && (
            <>Market estimate {pct(line.marketProbability)} · </>
          )}
          {origin} {line.price.toFixed(2)}
          {line.market === "handicap" &&
            line.line !== undefined &&
            line.line < -0.5 &&
            " · " +
              (line.side === "home" ? pick.game.home : pick.game.away) +
              " must win by at least " +
              Math.ceil(-line.line) +
              " goals."}
        </p>
        <label className="line-input">
          Your bookmaker odds
          <Input
            inputMode="decimal"
            placeholder="Optional"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        <div aria-live="polite">
          {!entered ? (
            <p className="note warn">Enter decimal odds from 1.01 to 1000.</p>
          ) : !allowed ? (
            <p className="note warn">
              Outside your {filter.min.toFixed(2)}–{filter.max.toFixed(2)}{" "}
              range.
            </p>
          ) : (
            <>
              {gap >= 0.1 && (
                <p className="note warn">
                  Models differ by {Math.round(gap * 100)} percentage points.
                </p>
              )}
              {Math.max(line.probability, line.alternative ?? 0) *
                entered.price <
                1 && (
                <p className="note warn">
                  {line.alternative !== undefined
                    ? "Both forecasts are"
                    : "Forecast is"}{" "}
                  below break-even at {entered.price.toFixed(2)}.
                </p>
              )}
            </>
          )}
        </div>
        <Button
          wide
          disabled={!allowed}
          onClick={(e) => {
            slipToggle(pick.game.id, line, input.trim());
            e.currentTarget.closest("details")?.removeAttribute("open");
          }}
        >
          {active ? "Replace this pick" : "Choose this market"}
          {allowed && " · " + priceLabel(entered)}
        </Button>
      </div>
    </details>
  );
}
