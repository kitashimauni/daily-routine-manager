import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          alignItems: "center",
          backgroundColor: "#15364a",
          borderRadius: 40,
          color: "#ffffff",
          display: "flex",
          fontFamily: "Arial",
          fontSize: 76,
          fontWeight: 700,
          height: "100%",
          justifyContent: "center",
          width: "100%",
        }}
      >
        <div
          style={{
            alignItems: "center",
            border: "6px solid #e28b43",
            borderRadius: "50%",
            display: "flex",
            height: 104,
            justifyContent: "center",
            width: 104,
          }}
        >
          R
        </div>
      </div>
    ),
    size,
  );
}
