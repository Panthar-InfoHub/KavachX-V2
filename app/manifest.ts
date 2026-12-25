import type { MetadataRoute } from "next";

// Makes the site installable on phones and tablets. Colours match --k-rail and --k-bg (a manifest can't read CSS).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Kavach X",
    short_name: "Kavach X",
    description: "Search and alerts for your existing CCTV cameras",
    start_url: "/overview",
    scope: "/",
    display: "standalone",
    background_color: "#0f1e3d",
    theme_color: "#0f1e3d",
    categories: ["business", "security"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Search", url: "/search", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Alerts", url: "/alerts", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
