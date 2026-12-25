"use client";

import { useState } from "react";
import { Panel } from "@/components/ui/panel";
import type { Ownership } from "@/types/ownership";
import { OwnershipDetails } from "./ownership-details";
import { useRefreshWhile } from "./use-refresh-while";

export function OwnershipPanel({
  slug,
  ownership: loaded,
}: {
  slug: string;
  ownership: Ownership;
}) {
  const [saved, setSaved] = useState({ loaded, value: loaded });
  // What was just saved counts until the page has loaded newer data.
  const ownership = saved.loaded === loaded ? saved.value : loaded;
  useRefreshWhile(ownership.isChecking);
  return (
    <Panel title="Ownership">
      <div className="p-4">
        <OwnershipDetails
          ownership={ownership}
          path={`/prospects/${slug}`}
          onChange={(value) => setSaved({ loaded, value })}
        />
      </div>
    </Panel>
  );
}
