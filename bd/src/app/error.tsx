"use client";

import { Button, Page } from "@/components/ui";

/** Shown when a page could not read the database, among others. */
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <Page
      title="This page could not be opened"
      intro="Nothing was lost. The window where Prospect Map runs says why. The usual reason is that the app is open twice."
    >
      <Button onClick={reset}>Try again</Button>
    </Page>
  );
}
