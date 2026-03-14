export type DeviceId = "iphone" | "android" | "tablet";

export interface DevicePreset {
  id: DeviceId;
  name: string;
  family: string;
  frameWidth: number;
  frameHeight: number;
  depth: number;
  borderRadius: number;
  framePadding: number;
  bezelColor: string;
  backColor: string;
  sideColor: string;
  rimColor: string;
  glassTint: string;
  accent: string;
  shadowColor: string;
  brandMark?: "apple" | "none";
  notch?: {
    width: number;
    height: number;
    radius: number;
  };
  cameraHole?: {
    size: number;
    top: number;
    left: number;
  };
  speaker?: {
    width: number;
    height: number;
    top: number;
  };
  screen: {
    x: number;
    y: number;
    width: number;
    height: number;
    radius: number;
  };
  buttons?: Array<{
    side: "left" | "right";
    top: number;
    length: number;
    thickness: number;
    radius: number;
  }>;
}

export const DEVICE_PRESETS: Record<DeviceId, DevicePreset> = {
  iphone: {
    id: "iphone",
    name: "iPhone 17 Pro",
    family: "Phone",
    frameWidth: 288,
    frameHeight: 600,
    depth: 35,
    borderRadius: 54,
    framePadding: 8,
    bezelColor: "linear-gradient(180deg, #20324f 0%, #0a1220 100%)",
    backColor: "linear-gradient(180deg, #476289 0%, #1d2e45 100%)",
    sideColor: "linear-gradient(180deg, #dce4ec 0%, #7c8ea7 44%, #edf3f8 100%)",
    rimColor: "#afbccb",
    glassTint: "linear-gradient(180deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.02) 35%, rgba(255,255,255,0.12) 100%)",
    accent: "#7aa0d6",
    shadowColor: "rgba(9, 14, 24, 0.55)",
    brandMark: "apple",
    notch: {
      width: 90,
      height: 22,
      radius: 13,
    },
    screen: {
      x: 11,
      y: 10,
      width: 266,
      height: 579,
      radius: 40,
    },
    buttons: [
      { side: "left", top: 120, length: 28, thickness: 6, radius: 4 },
      { side: "left", top: 169, length: 42, thickness: 6, radius: 4 },
      { side: "left", top: 220, length: 42, thickness: 6, radius: 4 },
      { side: "right", top: 176, length: 94, thickness: 6, radius: 5 },
      { side: "right", top: 406, length: 58, thickness: 6, radius: 4 },
    ],
  },
  android: {
    id: "android",
    name: "Galaxy S26 Ultra",
    family: "Phone",
    frameWidth: 312,
    frameHeight: 654,
    depth: 32,
    borderRadius: 30,
    framePadding: 8,
    bezelColor: "linear-gradient(180deg, #2b2330 0%, #100d13 100%)",
    backColor: "linear-gradient(180deg, #f2d3d0 0%, #d0aba6 100%)",
    sideColor: "linear-gradient(180deg, #f5ebe8 0%, #c79a98 48%, #fff5f1 100%)",
    rimColor: "#d8b2ac",
    glassTint: "linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.01) 38%, rgba(255,255,255,0.12) 100%)",
    accent: "#f0c1b8",
    shadowColor: "rgba(6, 12, 18, 0.5)",
    brandMark: "none",
    cameraHole: {
      size: 12,
      top: 14,
      left: 149,
    },
    screen: {
      x: 9,
      y: 10,
      width: 294,
      height: 634,
      radius: 18,
    },
    buttons: [
      { side: "right", top: 160, length: 58, thickness: 6, radius: 4 },
      { side: "right", top: 231, length: 42, thickness: 6, radius: 4 },
    ],
  },
  tablet: {
    id: "tablet",
    name: "Tablet Air",
    family: "Tablet",
    frameWidth: 760,
    frameHeight: 552,
    depth: 14,
    borderRadius: 40,
    framePadding: 18,
    bezelColor: "linear-gradient(180deg, #202935 0%, #0d1015 100%)",
    backColor: "linear-gradient(180deg, #313b47 0%, #161b23 100%)",
    sideColor: "linear-gradient(180deg, #8b97aa 0%, #566173 55%, #aab5c6 100%)",
    rimColor: "#748196",
    glassTint: "linear-gradient(180deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.02) 36%, rgba(255,255,255,0.1) 100%)",
    accent: "#ffbc83",
    shadowColor: "rgba(12, 15, 24, 0.48)",
    cameraHole: {
      size: 12,
      top: 270,
      left: 18,
    },
    screen: {
      x: 34,
      y: 26,
      width: 692,
      height: 500,
      radius: 22,
    },
  },
};
