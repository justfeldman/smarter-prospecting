"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { saveGrowth, startRegion, startRound } from "@/app/actions";
import { Button, control, quietButton } from "@/components/ui";
import type { Growth } from "@/data/model";
import { READS_WEB } from "@/lib/environment";

const PACES = [1, 4, 12, 24];
const REFRESH = 5000;

/** Opens a region now, for somebody who does not want to wait for the engine. */
export function OpenRegion({
  choices,
  busy,
}: {
  choices: { country: string; region: string; name: string }[];
  busy: boolean;
}) {
  const [pending, start] = useTransition();
  const [chosen, setChosen] = useState(0);
  const choice = choices[Math.min(chosen, choices.length - 1)];
  if (!READS_WEB || !choice) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <select
        aria-label="Region to open"
        className={control}
        value={choices.indexOf(choice)}
        onChange={(event) => setChosen(Number(event.target.value))}
      >
        {choices.map(({ country, region, name }, index) => (
          <option key={country + region} value={index}>
            {name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className={quietButton}
        disabled={pending || busy}
        onClick={() => start(() => startRegion(choice.country, choice.region))}
      >
        Open this region
      </button>
    </div>
  );
}

/** Turns the engine on and off, and shows what it is doing. */
export function EngineSwitch({
  growth,
  step,
  sites,
}: {
  growth: Growth;
  step: string | null;
  sites: number;
}) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const router = useRouter();
  useEffect(() => {
    if (!step) return;
    const timer = setInterval(() => router.refresh(), REFRESH);
    return () => clearInterval(timer);
  }, [step, router]);
  if (!READS_WEB)
    return (
      <p className="border-t border-line pt-3 text-muted">
        This page cannot read websites, so rounds run in the installed app. The
        learning below works here too.
      </p>
    );
  const act = (work: () => Promise<void>) =>
    start(async () => {
      setFailed(false);
      await work().catch(() => setFailed(true));
    });
  const { isOn, roundsPerDay } = growth;
  return (
    <div className="grid gap-3 border-t border-line pt-4">
      <p role="status">
        <strong className="font-semibold">
          {step ? "Working" : isOn ? "On" : "Off"}
        </strong>
        {step
          ? `: ${step}. This can take several minutes.`
          : isOn
            ? `: a round starts by itself up to ${roundsPerDay} ${roundsPerDay === 1 ? "time" : "times"} a day while the app is running.`
            : ": it only works when you start a round."}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={pending}
          onClick={() => act(() => saveGrowth(!isOn, roundsPerDay))}
        >
          {isOn ? "Turn off" : "Turn on"}
        </Button>
        <button
          type="button"
          className={quietButton}
          disabled={pending || !!step}
          onClick={() => act(startRound)}
        >
          Run one round now
        </button>
        <label className="flex items-center gap-2">
          Pace
          <select
            className={control}
            value={roundsPerDay}
            disabled={pending}
            onChange={(event) =>
              act(() => saveGrowth(isOn, Number(event.target.value)))
            }
          >
            {PACES.map((pace) => (
              <option key={pace} value={pace}>
                {(pace * sites).toLocaleString("en-CA")} websites a day
              </option>
            ))}
          </select>
        </label>
      </div>
      {failed && (
        <p role="alert" className="text-negative">
          That did not work. Try again.
        </p>
      )}
    </div>
  );
}
