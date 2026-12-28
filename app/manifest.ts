import type { MetadataRoute } from "next";

// Makes the site installable on phones and tablets. Colours match --k-bg and --k-surface of the dark theme (a manifest can't read CSS).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Kavach X",
    short_name: "Kavach X",
    description: "Search and alerts for your existing CCTV cameras",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#101113",
    theme_color: "#191b1e",
    categories: ["business", "security"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Moment Finder", url: "/search", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Smart Alerts", url: "/alerts", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
