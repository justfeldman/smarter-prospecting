"use client";

import { useState } from "react";
import { prepareNext } from "@/app/linkedin-actions";
import { Button, control } from "@/components/ui";
import { COUNTRIES, COUNTRY_KEYS } from "@/lib/countries";
import { useAction } from "./editor";

/** Drafts for the next people, best first. */
export function PrepareForm() {
  const [country, setCountry] = useState<string>(COUNTRY_KEYS[0]);
  const [said, setSaid] = useState("");
  const { pending, problem, run } = useAction();
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Country"
          className={control}
          value={country}
          onChange={(event) => setCountry(event.target.value)}
        >
          {COUNTRY_KEYS.map((key) => (
            <option key={key} value={key}>
              {COUNTRIES[key].label}
            </option>
          ))}
        </select>
        <Button
          disabled={pending}
          onClick={() =>
            run(async () => {
              const { prepared, error } = await prepareNext(country);
              setSaid(
                prepared
                  ? `${prepared} drafts are ready to read below.`
                  : "Nobody new here. Research more companies to find names.",
              );
              return { error };
            })
          }
        >
          {pending ? "Writing" : "Prepare the next 20"}
        </Button>
      </div>
      {(problem || said) && (
        <p
          role={problem ? "alert" : "status"}
          className={problem ? "text-negative" : ""}
        >
          {problem || said}
        </p>
      )}
    </div>
  );
}
