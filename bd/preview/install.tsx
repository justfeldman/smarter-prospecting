/** "Install as app", where the Claude desktop app offers it. In its own window it only draws the icon. */
import { useEffect, useState } from "react";

type Desktop = {
  install?: {
    state(): Promise<"available" | "installed" | "unavailable">;
    request(): Promise<string>;
    open?(): Promise<string>;
  };
  app?: { dock: { setIcon(png: string): Promise<unknown> } };
};

/** The app's own icon, as src/app/icon.svg. */
function icon(): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const draw = canvas.getContext("2d")!;
  draw.scale(8, 8);
  draw.fillStyle = "#0e2925";
  draw.beginPath();
  draw.roundRect(0, 0, 32, 32, 7);
  draw.fill();
  draw.fillStyle = "#3cc4a8";
  draw.fill(
    new Path2D("M16 26s8-7.200 8-13a8 8 0 1 0-16 0c0 5.800 8 13 8 13z"),
  );
  draw.fillStyle = "#0e2925";
  draw.beginPath();
  draw.arc(16, 13, 3, 0, 2 * Math.PI);
  draw.fill();
  return canvas.toDataURL("image/png");
}

export function InstallButton({ className }: { className: string }) {
  const [install, setInstall] = useState<Desktop["install"]>();
  const [isInstalled, setIsInstalled] = useState(false);
  useEffect(() => {
    void (async () => {
      const desktop: Desktop | null = await window.claude?.use("desktop");
      if (desktop?.app) await desktop.app.dock.setIcon(icon());
      const state = await desktop?.install?.state();
      if (state === "available") setInstall(desktop!.install);
      if (state === "installed" && desktop!.install!.open && !desktop!.app) {
        setInstall(desktop!.install);
        setIsInstalled(true);
      }
    })().catch(console.error);
  }, []);
  if (!install) return null;
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        void (isInstalled ? install.open!() : install.request()).then(
          (state) => state === "installed" && setIsInstalled(true),
          console.error,
        )
      }
    >
      {isInstalled ? "Open app" : "Install as app"}
    </button>
  );
}
