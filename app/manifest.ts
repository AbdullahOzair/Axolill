import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Axonill Connect",
    short_name: "Axonill",
    description: "Your connected workspace for projects, communication and business management.",
    start_url: "/workspace",
    scope: "/",
    display: "standalone",
    orientation: "any",
    theme_color: "#101B2C",
    background_color: "#101B2C",
    lang: "en",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x193", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-icon.png", sizes: "513x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
