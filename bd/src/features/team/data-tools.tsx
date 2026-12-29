"use client";

import { useState } from "react";
import { quietButton } from "@/components/ui";

/** Moves a prospects.db file into this copy of the app. It goes straight there and nowhere else. */
export function AddFile() {
  const [note, setNote] = useState({ text: "", isProblem: false });
  const [isBusy, setIsBusy] = useState(false);
  const send = async (file: File) => {
    setIsBusy(true);
    setNote({
      text: "Adding. This takes a few minutes, and the app is slow until then. Keep this page open.",
      isProblem: false,
    });
    try {
      const response = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: file,
      });
      const { added, error } = await response.json();
      setNote(
        response.ok
          ? {
              text: `Done. ${added.toLocaleString("en-CA")} researched companies were added.`,
              isProblem: false,
            }
          : { text: error, isProblem: true },
      );
    } catch {
      setNote({
        text: "The connection broke. Look at the map before trying again; adding it twice does no harm.",
        isProblem: true,
      });
    }
    setIsBusy(false);
  };
  return (
    <div className="grid gap-2">
      <div>
        <label
          className={`${quietButton} cursor-pointer focus-within:outline-2`}
        >
          {isBusy ? "Adding" : "Add a prospects.db file"}
          <input
            type="file"
            accept=".db"
            disabled={isBusy}
            className="sr-only"
            onChange={(event) => {
              const [file] = event.target.files ?? [];
              event.target.value = "";
              if (file) void send(file);
            }}
          />
        </label>
      </div>
      {note.text && (
        <p
          role={note.isProblem ? "alert" : "status"}
          className={note.isProblem ? "text-negative" : ""}
        >
          {note.text}
        </p>
      )}
    </div>
  );
}
