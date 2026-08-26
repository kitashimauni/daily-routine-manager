import { ImageResponse } from "next/og";

export function generateImageMetadata() {
  return [
    { id: "192", alt: "routine", size: { width: 192, height: 192 }, contentType: "image/png" },
    { id: "512", alt: "routine", size: { width: 512, height: 512 }, contentType: "image/png" },
    { id: "512-maskable", alt: "routine", size: { width: 512, height: 512 }, contentType: "image/png" },
  ];
}

export default async function Icon({ id }: { id: Promise<string | number> }) {
  const iconId = String(await id);
  const size = iconId === "192" ? 192 : 512;
  const maskable = iconId === "512-maskable";
  const markSize = Math.round(size * 0.58);

  return new ImageResponse(
    (
      <div
        style={{
          alignItems: "center",
          backgroundColor: "#15364a",
          borderRadius: maskable ? 0 : Math.round(size * 0.22),
          color: "#ffffff",
          display: "flex",
          fontFamily: "Arial",
          fontSize: Math.round(size * 0.42),
          fontWeight: 700,
          height: "100%",
          justifyContent: "center",
          width: "100%",
        }}
      >
        <div
          style={{
            alignItems: "center",
            border: `${Math.max(4, Math.round(size * 0.035))}px solid #e28b43`,
            borderRadius: "50%",
            display: "flex",
            height: markSize,
            justifyContent: "center",
            width: markSize,
          }}
        >
          R
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
