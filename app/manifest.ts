import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "routine — 毎日のルーティーン",
    short_name: "routine",
    description: "毎日やりたいことを、無理なく記録する。",
    start_url: "/",
    display: "standalone",
    theme_color: "#15364a",
    background_color: "#f6f9fa",
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon/512-maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
