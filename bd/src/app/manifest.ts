import type { MetadataRoute } from "next";

/** Added to a phone's home screen, the app opens on what is close by. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Prospect Map",
    short_name: "Prospects",
    start_url: "/near",
    display: "standalone",
    background_color: "#f3f6f5",
    theme_color: "#0e2925",
    icons: [
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
