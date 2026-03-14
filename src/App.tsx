import {
  CSSProperties,
  ChangeEvent,
  PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { toPng } from "html-to-image";
import { DEVICE_PRESETS, DeviceId, DevicePreset } from "./devicePresets";

type BackgroundMode = "transparent" | "solid" | "gradient";
type BackgroundPresetId =
  | "transparent"
  | "studio"
  | "sunset"
  | "ocean"
  | "mint"
  | "midnight";

type DragTarget = "screen" | "device" | null;

interface Point2D {
  x: number;
  y: number;
}

interface Point3D {
  x: number;
  y: number;
  z: number;
}

interface ShellFace {
  points3d: Point3D[];
  points2d: Point2D[];
  normal: Point3D;
  visibility: number;
}

interface DragState {
  target: DragTarget;
  pointerId: number;
  startX: number;
  startY: number;
  imageX: number;
  imageY: number;
  deviceX: number;
  deviceY: number;
  rotateX: number;
  rotateY: number;
  rotateZ: number;
}

interface BackgroundPreset {
  id: BackgroundPresetId;
  label: string;
  mode: "transparent" | "gradient";
  preview: string;
  colorA?: string;
  colorB?: string;
  angle?: number;
}

const ARTBOARD_WIDTH = 1200;
const ARTBOARD_HEIGHT = 900;
const EXPORT_PERSPECTIVE = 1800;
const CANVAS_EXPORT_SCALE = 3;
const FRONT_CAPTURE_SCALE = 4;

const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: "transparent",
    label: "Transparent",
    mode: "transparent",
    preview:
      "linear-gradient(135deg, rgba(255,255,255,0.92) 0%, rgba(232,236,244,0.84) 100%)",
  },
  {
    id: "studio",
    label: "Studio",
    mode: "gradient",
    preview: "linear-gradient(132deg, #f6f1ea 0%, #b7d3ff 100%)",
    colorA: "#f6f1ea",
    colorB: "#b7d3ff",
    angle: 132,
  },
  {
    id: "sunset",
    label: "Sunset",
    mode: "gradient",
    preview: "linear-gradient(145deg, #ffd7a8 0%, #ff8b7b 100%)",
    colorA: "#ffd7a8",
    colorB: "#ff8b7b",
    angle: 145,
  },
  {
    id: "ocean",
    label: "Ocean",
    mode: "gradient",
    preview: "linear-gradient(140deg, #dff5ff 0%, #6d93ff 100%)",
    colorA: "#dff5ff",
    colorB: "#6d93ff",
    angle: 140,
  },
  {
    id: "mint",
    label: "Mint",
    mode: "gradient",
    preview: "linear-gradient(140deg, #eef8d2 0%, #67d3c4 100%)",
    colorA: "#eef8d2",
    colorB: "#67d3c4",
    angle: 140,
  },
  {
    id: "midnight",
    label: "Midnight",
    mode: "gradient",
    preview: "linear-gradient(145deg, #1c2440 0%, #6f88ff 100%)",
    colorA: "#1c2440",
    colorB: "#6f88ff",
    angle: 145,
  },
];

const formatRangeValue = (value: number, suffix = "") => {
  const roundedValue = Math.round(value);

  return `${roundedValue > 0 ? "+" : ""}${roundedValue}${suffix}`;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const getArtboardBackground = (
  mode: BackgroundMode,
  colorA: string,
  colorB: string,
  angle: number,
) => {
  if (mode === "transparent") {
    return "transparent";
  }

  if (mode === "solid") {
    return colorA;
  }

  return `linear-gradient(${angle}deg, ${colorA} 0%, ${colorB} 100%)`;
};

const downloadDataUrl = (dataUrl: string, filename: string) => {
  const link = document.createElement("a");
  link.download = filename;
  link.href = dataUrl;
  document.body.append(link);
  link.click();
  link.remove();
};

const downloadBlob = (blob: Blob, filename: string) => {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = filename;
  link.href = blobUrl;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 1000);
};

const waitForNextPaint = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });

const waitForRenderableAssets = async (node: HTMLElement) => {
  const imageElements = Array.from(node.querySelectorAll("img"));

  await Promise.all(
    imageElements.map(async (image) => {
      if ("decode" in image) {
        try {
          await image.decode();
          return;
        } catch {
          // Fall through to load-event waiting.
        }
      }

      if (image.complete && image.naturalWidth > 0) {
        return;
      }

      await new Promise<void>((resolve, reject) => {
        const handleLoad = () => {
          cleanup();
          resolve();
        };
        const handleError = () => {
          cleanup();
          reject(new Error("Image failed to load for export."));
        };
        const cleanup = () => {
          image.removeEventListener("load", handleLoad);
          image.removeEventListener("error", handleError);
        };

        image.addEventListener("load", handleLoad, { once: true });
        image.addEventListener("error", handleError, { once: true });
      });
    }),
  );

  if ("fonts" in document) {
    await document.fonts.ready;
  }

  await waitForNextPaint();
};

const readFileAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
        return;
      }

      reject(new Error("Failed to read image file."));
    };

    reader.onerror = () => {
      reject(reader.error ?? new Error("Failed to read image file."));
    };

    reader.readAsDataURL(file);
  });

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to load rendered image."));
    image.src = src;
  });

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const rotatePoint = (
  point: Point3D,
  rotateX: number,
  rotateY: number,
  rotateZ: number,
  scale: number,
  translateX: number,
  translateY: number,
): Point3D => {
  const xRadians = toRadians(rotateX);
  const yRadians = toRadians(rotateY);
  const zRadians = toRadians(rotateZ);

  let x = point.x * scale;
  let y = point.y * scale;
  let z = point.z * scale;

  const cosZ = Math.cos(zRadians);
  const sinZ = Math.sin(zRadians);
  const nextXAfterZ = x * cosZ - y * sinZ;
  const nextYAfterZ = x * sinZ + y * cosZ;
  x = nextXAfterZ;
  y = nextYAfterZ;

  const cosY = Math.cos(yRadians);
  const sinY = Math.sin(yRadians);
  const nextXAfterY = x * cosY + z * sinY;
  const nextZAfterY = -x * sinY + z * cosY;
  x = nextXAfterY;
  z = nextZAfterY;

  const cosX = Math.cos(xRadians);
  const sinX = Math.sin(xRadians);
  const nextYAfterX = y * cosX - z * sinX;
  const nextZAfterX = y * sinX + z * cosX;
  y = nextYAfterX;
  z = nextZAfterX;

  return {
    x: x + translateX,
    y: y + translateY,
    z,
  };
};

const rotateNormal = (
  normal: Point3D,
  rotateX: number,
  rotateY: number,
  rotateZ: number,
) => rotatePoint(normal, rotateX, rotateY, rotateZ, 1, 0, 0);

const projectPoint = (point: Point3D): Point2D => {
  const factor = EXPORT_PERSPECTIVE / (EXPORT_PERSPECTIVE - point.z);

  return {
    x: ARTBOARD_WIDTH / 2 + point.x * factor,
    y: ARTBOARD_HEIGHT / 2 + point.y * factor,
  };
};

const pathPolygon = (
  context: CanvasRenderingContext2D,
  points: Point2D[],
) => {
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);

  for (let index = 1; index < points.length; index += 1) {
    context.lineTo(points[index].x, points[index].y);
  }

  context.closePath();
};

const averageZ = (points: Point3D[]) =>
  points.reduce((total, point) => total + point.z, 0) / points.length;

const midpoint2D = (pointA: Point2D, pointB: Point2D): Point2D => ({
  x: (pointA.x + pointB.x) / 2,
  y: (pointA.y + pointB.y) / 2,
});

const getBounds2D = (points: Point2D[]) =>
  points.reduce(
    (bounds, point) => ({
      minX: Math.min(bounds.minX, point.x),
      maxX: Math.max(bounds.maxX, point.x),
      minY: Math.min(bounds.minY, point.y),
      maxY: Math.max(bounds.maxY, point.y),
    }),
    {
      minX: Number.POSITIVE_INFINITY,
      maxX: Number.NEGATIVE_INFINITY,
      minY: Number.POSITIVE_INFINITY,
      maxY: Number.NEGATIVE_INFINITY,
    },
  );

const parseHexColor = (color: string) => {
  const value = color.replace("#", "");
  const normalized =
    value.length === 3
      ? value
          .split("")
          .map((part) => `${part}${part}`)
          .join("")
      : value;

  if (normalized.length !== 6) {
    return { red: 0, green: 0, blue: 0 };
  }

  return {
    red: Number.parseInt(normalized.slice(0, 2), 16),
    green: Number.parseInt(normalized.slice(2, 4), 16),
    blue: Number.parseInt(normalized.slice(4, 6), 16),
  };
};

const mixHexColors = (colorA: string, colorB: string, amount: number) => {
  const from = parseHexColor(colorA);
  const to = parseHexColor(colorB);
  const mix = clamp(amount, 0, 1);
  const toHex = (value: number) =>
    clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0");

  return `#${toHex(from.red + (to.red - from.red) * mix)}${toHex(
    from.green + (to.green - from.green) * mix,
  )}${toHex(from.blue + (to.blue - from.blue) * mix)}`;
};

const shadeHexColor = (color: string, amount: number) =>
  amount >= 0
    ? mixHexColors(color, "#ffffff", amount)
    : mixHexColors(color, "#000000", Math.abs(amount));

const createRoundedRectOutline = (
  width: number,
  height: number,
  radius: number,
  segmentsPerCorner = 10,
) => {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const safeRadius = Math.min(radius, halfWidth, halfHeight);
  const corners = [
    {
      centerX: halfWidth - safeRadius,
      centerY: -halfHeight + safeRadius,
      startAngle: -Math.PI / 2,
      endAngle: 0,
    },
    {
      centerX: halfWidth - safeRadius,
      centerY: halfHeight - safeRadius,
      startAngle: 0,
      endAngle: Math.PI / 2,
    },
    {
      centerX: -halfWidth + safeRadius,
      centerY: halfHeight - safeRadius,
      startAngle: Math.PI / 2,
      endAngle: Math.PI,
    },
    {
      centerX: -halfWidth + safeRadius,
      centerY: -halfHeight + safeRadius,
      startAngle: Math.PI,
      endAngle: (Math.PI * 3) / 2,
    },
  ];

  const points: Point2D[] = [];

  corners.forEach((corner, cornerIndex) => {
    for (let step = 0; step <= segmentsPerCorner; step += 1) {
      if (cornerIndex > 0 && step === 0) {
        continue;
      }

      const progress = step / segmentsPerCorner;
      const angle =
        corner.startAngle + (corner.endAngle - corner.startAngle) * progress;

      points.push({
        x: corner.centerX + Math.cos(angle) * safeRadius,
        y: corner.centerY + Math.sin(angle) * safeRadius,
      });
    }
  });

  return points;
};

const getRoundedOutlineSegments = (radius: number, density = 1) =>
  clamp(Math.round(radius * 0.45 * density), 12, 36);

const createArtboardGradient = (
  context: CanvasRenderingContext2D,
  colorA: string,
  colorB: string,
  angle: number,
) => {
  const radians = toRadians(angle);
  const diagonal = Math.sqrt(ARTBOARD_WIDTH ** 2 + ARTBOARD_HEIGHT ** 2) / 2;
  const centerX = ARTBOARD_WIDTH / 2;
  const centerY = ARTBOARD_HEIGHT / 2;
  const offsetX = Math.cos(radians) * diagonal;
  const offsetY = Math.sin(radians) * diagonal;
  const gradient = context.createLinearGradient(
    centerX - offsetX,
    centerY - offsetY,
    centerX + offsetX,
    centerY + offsetY,
  );

  gradient.addColorStop(0, colorA);
  gradient.addColorStop(1, colorB);

  return gradient;
};

const drawArtboardBackground = (
  context: CanvasRenderingContext2D,
  mode: BackgroundMode,
  colorA: string,
  colorB: string,
  angle: number,
) => {
  context.clearRect(0, 0, ARTBOARD_WIDTH, ARTBOARD_HEIGHT);

  if (mode === "transparent") {
    return;
  }

  context.fillStyle =
    mode === "solid"
      ? colorA
      : createArtboardGradient(context, colorA, colorB, angle);
  context.fillRect(0, 0, ARTBOARD_WIDTH, ARTBOARD_HEIGHT);

  const glowA = context.createRadialGradient(220, 180, 0, 220, 180, 240);
  glowA.addColorStop(0, "rgba(255,255,255,0.44)");
  glowA.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = glowA;
  context.fillRect(0, 0, ARTBOARD_WIDTH, ARTBOARD_HEIGHT);

  const glowB = context.createRadialGradient(960, 160, 0, 960, 160, 180);
  glowB.addColorStop(0, "rgba(255,255,255,0.22)");
  glowB.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = glowB;
  context.fillRect(0, 0, ARTBOARD_WIDTH, ARTBOARD_HEIGHT);

  context.save();
  context.strokeStyle = "rgba(255, 255, 255, 0.10)";
  context.lineWidth = 1;

  for (let x = 0; x <= ARTBOARD_WIDTH; x += 72) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, ARTBOARD_HEIGHT);
    context.stroke();
  }

  for (let y = 0; y <= ARTBOARD_HEIGHT; y += 72) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(ARTBOARD_WIDTH, y);
    context.stroke();
  }

  context.restore();
};

const getExportPalette = (device: DevicePreset) => {
  switch (device.id) {
    case "iphone":
      return {
        front: "#0f1c2d",
        side: "#9ca9be",
        back: "#415d81",
        rim: "rgba(233, 239, 245, 0.42)",
        button: "#bcc8d8",
      };
    case "android":
      return {
        front: "#160f15",
        side: "#deb0aa",
        back: "#ecc8c1",
        rim: "rgba(255, 245, 241, 0.38)",
        button: "#f0c4bc",
      };
    default:
      return {
        front: "#101722",
        side: "#7d8a9d",
        back: "#313b47",
        rim: "rgba(233, 239, 245, 0.34)",
        button: "#aab5c6",
      };
  }
};

const drawImageTriangle = (
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  source: [Point2D, Point2D, Point2D],
  destination: [Point2D, Point2D, Point2D],
) => {
  const [sourceA, sourceB, sourceC] = source;
  const [destinationA, destinationB, destinationC] = destination;
  const denominator =
    (sourceB.x - sourceA.x) * (sourceC.y - sourceA.y) -
    (sourceC.x - sourceA.x) * (sourceB.y - sourceA.y);

  if (Math.abs(denominator) < 0.0001) {
    return;
  }

  const alpha =
    ((destinationB.x - destinationA.x) * (sourceC.y - sourceA.y) -
      (destinationC.x - destinationA.x) * (sourceB.y - sourceA.y)) /
    denominator;
  const beta =
    ((destinationB.y - destinationA.y) * (sourceC.y - sourceA.y) -
      (destinationC.y - destinationA.y) * (sourceB.y - sourceA.y)) /
    denominator;
  const gamma =
    ((destinationC.x - destinationA.x) * (sourceB.x - sourceA.x) -
      (destinationB.x - destinationA.x) * (sourceC.x - sourceA.x)) /
    denominator;
  const delta =
    ((destinationC.y - destinationA.y) * (sourceB.x - sourceA.x) -
      (destinationB.y - destinationA.y) * (sourceC.x - sourceA.x)) /
    denominator;
  const translateX =
    destinationA.x - alpha * sourceA.x - gamma * sourceA.y;
  const translateY =
    destinationA.y - beta * sourceA.x - delta * sourceA.y;

  context.save();
  context.beginPath();
  context.moveTo(destinationA.x, destinationA.y);
  context.lineTo(destinationB.x, destinationB.y);
  context.lineTo(destinationC.x, destinationC.y);
  context.closePath();
  context.clip();
  context.transform(alpha, beta, gamma, delta, translateX, translateY);
  context.drawImage(image, 0, 0);
  context.restore();
};

const renderFrontFaceImage = (
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  device: DevicePreset,
  rotateX: number,
  rotateY: number,
  rotateZ: number,
  deviceScale: number,
  deviceX: number,
  deviceY: number,
) => {
  const columns = clamp(Math.round(device.frameWidth / 18), 12, 24);
  const rows = clamp(
    Math.round(columns * (device.frameHeight / device.frameWidth)),
    18,
    42,
  );
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  const cellWidth = sourceWidth / columns;
  const cellHeight = sourceHeight / rows;
  const transformPoint = (point: Point3D) =>
    projectPoint(
      rotatePoint(
        point,
        rotateX,
        rotateY,
        rotateZ,
        deviceScale,
        deviceX,
        deviceY,
      ),
    );

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < rows; row += 1) {
      const x0 = -device.frameWidth / 2 + (column / columns) * device.frameWidth;
      const x1 =
        -device.frameWidth / 2 + ((column + 1) / columns) * device.frameWidth;
      const y0 =
        -device.frameHeight / 2 + (row / rows) * device.frameHeight;
      const y1 =
        -device.frameHeight / 2 + ((row + 1) / rows) * device.frameHeight;
      const destinationTopLeft = transformPoint({
        x: x0,
        y: y0,
        z: device.depth / 2,
      });
      const destinationTopRight = transformPoint({
        x: x1,
        y: y0,
        z: device.depth / 2,
      });
      const destinationBottomRight = transformPoint({
        x: x1,
        y: y1,
        z: device.depth / 2,
      });
      const destinationBottomLeft = transformPoint({
        x: x0,
        y: y1,
        z: device.depth / 2,
      });
      const sourceTopLeft = {
        x: column * cellWidth,
        y: row * cellHeight,
      };
      const sourceTopRight = {
        x: (column + 1) * cellWidth,
        y: row * cellHeight,
      };
      const sourceBottomRight = {
        x: (column + 1) * cellWidth,
        y: (row + 1) * cellHeight,
      };
      const sourceBottomLeft = {
        x: column * cellWidth,
        y: (row + 1) * cellHeight,
      };

      drawImageTriangle(
        context,
        image,
        [sourceTopLeft, sourceTopRight, sourceBottomLeft],
        [destinationTopLeft, destinationTopRight, destinationBottomLeft],
      );
      drawImageTriangle(
        context,
        image,
        [sourceTopRight, sourceBottomRight, sourceBottomLeft],
        [destinationTopRight, destinationBottomRight, destinationBottomLeft],
      );
    }
  }
};

function App() {
  const [deviceId, setDeviceId] = useState<DeviceId>("iphone");
  const [backgroundMode, setBackgroundMode] =
    useState<BackgroundMode>("gradient");
  const [backgroundPresetId, setBackgroundPresetId] =
    useState<BackgroundPresetId>("studio");
  const [backgroundColorA, setBackgroundColorA] = useState("#f6f1ea");
  const [backgroundColorB, setBackgroundColorB] = useState("#b7d3ff");
  const [backgroundAngle, setBackgroundAngle] = useState(132);
  const [imageScale, setImageScale] = useState(1);
  const [imageX, setImageX] = useState(0);
  const [imageY, setImageY] = useState(0);
  const [deviceScale, setDeviceScale] = useState(1);
  const [deviceX, setDeviceX] = useState(0);
  const [deviceY, setDeviceY] = useState(0);
  const [rotateX, setRotateX] = useState(10);
  const [rotateY, setRotateY] = useState(-18);
  const [rotateZ, setRotateZ] = useState(-8);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [previewScale, setPreviewScale] = useState(1);

  const device = DEVICE_PRESETS[deviceId];
  const artboardRef = useRef<HTMLDivElement | null>(null);
  const leftScrollRef = useRef<HTMLDivElement | null>(null);
  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<DragState | null>(null);

  useEffect(() => {
    if (!stageViewportRef.current) {
      return;
    }

    const viewport = stageViewportRef.current;

    const updateScale = () => {
      const rect = viewport.getBoundingClientRect();
      const inset = 16;
      const nextScale = Math.min(
        (rect.width - inset * 2) / ARTBOARD_WIDTH,
        (rect.height - inset * 2) / ARTBOARD_HEIGHT,
        1,
      );

      setPreviewScale(clamp(Number.isFinite(nextScale) ? nextScale : 1, 0.3, 1));
    };

    updateScale();

    const observer = new ResizeObserver(() => {
      updateScale();
    });

    observer.observe(viewport);

    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!leftScrollRef.current) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      if (leftScrollRef.current) {
        leftScrollRef.current.scrollTop = 15;
      }
    });

    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    try {
      const nextImage = await readFileAsDataUrl(file);
      setUploadedImage(nextImage);
      setImageScale(1);
      setImageX(0);
      setImageY(0);
    } catch (error) {
      console.error("Image upload failed", error);
      window.alert("The selected image could not be loaded.");
    } finally {
      event.target.value = "";
    }
  };

  const resetImage = () => {
    setImageScale(1);
    setImageX(0);
    setImageY(0);
  };

  const resetDevice = () => {
    setDeviceScale(1);
    setDeviceX(0);
    setDeviceY(0);
    setRotateX(10);
    setRotateY(-18);
    setRotateZ(-8);
  };

  const applyBackgroundPreset = (preset: BackgroundPreset) => {
    setBackgroundPresetId(preset.id);
    setBackgroundMode(preset.mode);

    if (preset.mode === "gradient") {
      setBackgroundColorA(preset.colorA ?? backgroundColorA);
      setBackgroundColorB(preset.colorB ?? backgroundColorB);
      setBackgroundAngle(preset.angle ?? backgroundAngle);
    }
  };

  const beginDrag =
    (target: DragTarget) => (event: PointerEvent<HTMLDivElement>) => {
      dragState.current = {
        target,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        imageX,
        imageY,
        deviceX,
        deviceY,
        rotateX,
        rotateY,
        rotateZ,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      event.stopPropagation();
    };

  const updateDrag = (event: PointerEvent<HTMLDivElement>) => {
    const activeDrag = dragState.current;

    if (!activeDrag || activeDrag.pointerId !== event.pointerId) {
      return;
    }

    const deltaX = event.clientX - activeDrag.startX;
    const deltaY = event.clientY - activeDrag.startY;
    const normalizedDeltaX = deltaX / previewScale;
    const normalizedDeltaY = deltaY / previewScale;

    if (activeDrag.target === "screen") {
      setImageX(activeDrag.imageX + normalizedDeltaX);
      setImageY(activeDrag.imageY + normalizedDeltaY);
      return;
    }

    if (activeDrag.target === "device") {
      setRotateY(clamp(activeDrag.rotateY + normalizedDeltaX * 0.16, -40, 40));
      setRotateX(clamp(activeDrag.rotateX - normalizedDeltaY * 0.14, -35, 35));
      setRotateZ(clamp(activeDrag.rotateZ + normalizedDeltaX * 0.035, -30, 30));
    }
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (dragState.current?.pointerId === event.pointerId) {
      dragState.current = null;
    }
  };

  const exportMockup = async () => {
    const frontNode = artboardRef.current?.querySelector(
      ".device-front",
    ) as HTMLElement | null;

    if (!frontNode) {
      return;
    }

    try {
      setExporting(true);
      await waitForRenderableAssets(frontNode);

      const frontFaceDataUrl = await toPng(frontNode, {
        cacheBust: true,
        pixelRatio: FRONT_CAPTURE_SCALE,
        style: {
          transform: "none",
          boxShadow: "none",
          cursor: "default",
          transition: "none",
        },
      });
      const frontFaceImage = await loadImage(frontFaceDataUrl);
      const canvas = document.createElement("canvas");
      canvas.width = ARTBOARD_WIDTH * CANVAS_EXPORT_SCALE;
      canvas.height = ARTBOARD_HEIGHT * CANVAS_EXPORT_SCALE;

      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Canvas export is unavailable.");
      }

      context.scale(CANVAS_EXPORT_SCALE, CANVAS_EXPORT_SCALE);
      drawArtboardBackground(
        context,
        backgroundMode,
        backgroundColorA,
        backgroundColorB,
        backgroundAngle,
      );

      const palette = getExportPalette(device);
      const outline = createRoundedRectOutline(
        device.frameWidth,
        device.frameHeight,
        device.borderRadius,
        getRoundedOutlineSegments(device.borderRadius, 1.15),
      );
      const transformPoint = (point: Point3D) =>
        rotatePoint(
          point,
          rotateX,
          rotateY,
          rotateZ,
          deviceScale,
          deviceX,
          deviceY,
        );
      const shadowCenterX = ARTBOARD_WIDTH / 2 + deviceX;
      const shadowCenterY =
        ARTBOARD_HEIGHT / 2 + deviceY + device.frameHeight * deviceScale * 0.44;
      const shadowWidth =
        device.frameWidth * deviceScale * (0.34 + Math.abs(rotateY) / 180);
      const shadowHeight =
        Math.max(device.frameWidth * 0.12, 36) *
        deviceScale *
        (1 + Math.abs(rotateX) / 90);
      const shadowGradient = context.createRadialGradient(
        shadowCenterX,
        shadowCenterY,
        0,
        shadowCenterX,
        shadowCenterY,
        shadowWidth,
      );

      shadowGradient.addColorStop(0, "rgba(9, 14, 24, 0.26)");
      shadowGradient.addColorStop(0.72, "rgba(9, 14, 24, 0.06)");
      shadowGradient.addColorStop(1, "rgba(9, 14, 24, 0)");

      context.save();
      context.fillStyle = shadowGradient;
      context.beginPath();
      context.ellipse(
        shadowCenterX,
        shadowCenterY,
        shadowWidth,
        shadowHeight,
        0,
        0,
        Math.PI * 2,
      );
      context.fill();
      context.restore();

      const frontOutline3d = outline.map((point) =>
        transformPoint({
          x: point.x,
          y: point.y,
          z: device.depth / 2,
        }),
      );
      const backOutline3d = outline.map((point) =>
        transformPoint({
          x: point.x,
          y: point.y,
          z: -device.depth / 2,
        }),
      );
      const frontOutline2d = frontOutline3d.map(projectPoint);
      const backOutline2d = backOutline3d.map(projectPoint);
      const shellFaces = outline
        .map((point, index) => {
          const nextIndex = (index + 1) % outline.length;
          const nextPoint = outline[nextIndex];
          const deltaX = nextPoint.x - point.x;
          const deltaY = nextPoint.y - point.y;
          const length = Math.hypot(deltaX, deltaY);

          if (length < 0.001) {
            return null;
          }

          const rotatedNormal = rotateNormal(
            {
              x: deltaY / length,
              y: -deltaX / length,
              z: 0,
            },
            rotateX,
            rotateY,
            rotateZ,
          );

          if (rotatedNormal.z <= 0.001) {
            return null;
          }

          return {
            points3d: [
              frontOutline3d[index],
              frontOutline3d[nextIndex],
              backOutline3d[nextIndex],
              backOutline3d[index],
            ],
            points2d: [
              frontOutline2d[index],
              frontOutline2d[nextIndex],
              backOutline2d[nextIndex],
              backOutline2d[index],
            ],
            normal: rotatedNormal,
            visibility: clamp((rotatedNormal.z + 0.22) / 1.22, 0, 1),
          };
        })
        .filter((face): face is ShellFace => face !== null && face.normal.z > -0.22)
        .sort((faceA, faceB) => averageZ(faceA.points3d) - averageZ(faceB.points3d));

      shellFaces.forEach((face) => {
        const frontEdgeMidpoint = midpoint2D(face.points2d[0], face.points2d[1]);
        const backEdgeMidpoint = midpoint2D(face.points2d[3], face.points2d[2]);
        const bounds = getBounds2D(face.points2d);
        const frontLight = clamp(
          0.08 +
            face.visibility * 0.22 +
            Math.max(-face.normal.x, 0) * 0.1 -
            Math.max(face.normal.y, 0) * 0.04,
          0.05,
          0.26,
        );
        const backShadow = clamp(
          0.12 +
            Math.max(face.normal.x, 0) * 0.12 +
            Math.max(face.normal.y, 0) * 0.08 +
            (1 - face.normal.z) * 0.06,
          0.1,
          0.28,
        );
        const baseGradient = context.createLinearGradient(
          frontEdgeMidpoint.x,
          frontEdgeMidpoint.y,
          backEdgeMidpoint.x,
          backEdgeMidpoint.y,
        );
        baseGradient.addColorStop(0, shadeHexColor(palette.side, frontLight));
        baseGradient.addColorStop(
          0.45,
          shadeHexColor(palette.side, clamp(frontLight * 0.2, 0.01, 0.06)),
        );
        baseGradient.addColorStop(1, shadeHexColor(palette.side, -backShadow));

        const highlightAlpha = clamp(
          0.05 +
            face.visibility * 0.15 +
            Math.max(-face.normal.x, 0) * 0.05,
          0.04,
          0.2,
        );
        const highlightGradient = context.createLinearGradient(
          frontEdgeMidpoint.x,
          frontEdgeMidpoint.y,
          backEdgeMidpoint.x,
          backEdgeMidpoint.y,
        );
        highlightGradient.addColorStop(0, `rgba(255, 255, 255, ${highlightAlpha})`);
        highlightGradient.addColorStop(
          0.28,
          `rgba(255, 255, 255, ${highlightAlpha * 0.42})`,
        );
        highlightGradient.addColorStop(0.62, "rgba(255, 255, 255, 0)");

        const shadowAlpha = clamp(
          0.08 +
            Math.max(face.normal.y, 0) * 0.08 +
            Math.max(face.normal.x, 0) * 0.06 +
            (1 - face.visibility) * 0.04,
          0.07,
          0.18,
        );
        const shadowGradient = context.createLinearGradient(
          backEdgeMidpoint.x,
          backEdgeMidpoint.y,
          frontEdgeMidpoint.x,
          frontEdgeMidpoint.y,
        );
        shadowGradient.addColorStop(0, `rgba(0, 0, 0, ${shadowAlpha})`);
        shadowGradient.addColorStop(
          0.34,
          `rgba(0, 0, 0, ${shadowAlpha * 0.5})`,
        );
        shadowGradient.addColorStop(0.78, "rgba(0, 0, 0, 0)");

        const ambientGradient = context.createLinearGradient(
          0,
          bounds.minY,
          0,
          bounds.maxY,
        );
        ambientGradient.addColorStop(0, "rgba(255, 255, 255, 0.06)");
        ambientGradient.addColorStop(0.38, "rgba(255, 255, 255, 0)");
        ambientGradient.addColorStop(
          1,
          `rgba(0, 0, 0, ${clamp(
            0.03 +
              Math.max(face.normal.y, 0) * 0.06 +
              (1 - face.visibility) * 0.03,
            0.03,
            0.1,
          )})`,
        );

        pathPolygon(context, face.points2d);
        context.fillStyle = baseGradient;
        context.fill();

        pathPolygon(context, face.points2d);
        context.fillStyle = highlightGradient;
        context.fill();

        pathPolygon(context, face.points2d);
        context.fillStyle = shadowGradient;
        context.fill();

        pathPolygon(context, face.points2d);
        context.fillStyle = ambientGradient;
        context.fill();
      });

      const leftNormal = rotateNormal({ x: -1, y: 0, z: 0 }, rotateX, rotateY, rotateZ);
      const rightNormal = rotateNormal(
        { x: 1, y: 0, z: 0 },
        rotateX,
        rotateY,
        rotateZ,
      );
      const visibleSide =
        leftNormal.z > rightNormal.z && leftNormal.z > 0.01
          ? "left"
          : rightNormal.z > 0.01
            ? "right"
            : null;

      device.buttons
        ?.filter((button) => button.side === visibleSide)
        .map((button) => {
          const localX = button.side === "left" ? -device.frameWidth / 2 : device.frameWidth / 2;
          const centerY =
            -device.frameHeight / 2 + button.top + button.length / 2;
          const buttonOutline = createRoundedRectOutline(
            button.thickness,
            button.length,
            button.radius,
            getRoundedOutlineSegments(button.radius, 0.8),
          );
          const points2d = buttonOutline.map((point) =>
            projectPoint(
              transformPoint({
                x: localX,
                y: centerY + point.y,
                z: point.x,
              }),
            ),
          );

          pathPolygon(context, points2d);
          context.fillStyle = shadeHexColor(
            palette.button,
            clamp(
              (button.side === "left" ? leftNormal.z : rightNormal.z) * 0.22,
              0.04,
              0.18,
            ),
          );
          context.fill();

          pathPolygon(context, points2d);
          context.strokeStyle = "rgba(255, 255, 255, 0.22)";
          context.lineWidth = 0.7;
          context.lineJoin = "round";
          context.stroke();
        });

      renderFrontFaceImage(
        context,
        frontFaceImage,
        device,
        rotateX,
        rotateY,
        rotateZ,
        deviceScale,
        deviceX,
        deviceY,
      );

      const filename = `mockup-${deviceId}.png`;
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/png");
      });

      if (blob) {
        downloadBlob(blob, filename);
        return;
      }

      downloadDataUrl(canvas.toDataURL("image/png"), filename);
    } catch (error) {
      console.error("Mockup export failed", error);
      window.alert("Export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  const artboardBackground = getArtboardBackground(
    backgroundMode,
    backgroundColorA,
    backgroundColorB,
    backgroundAngle,
  );

  return (
    <div
      className="app-shell"
      style={{
        background:
          backgroundMode === "transparent"
            ? "linear-gradient(145deg, #0f1725 0%, #17263f 48%, #132035 100%)"
            : artboardBackground,
      }}
    >
      {backgroundMode !== "transparent" && (
        <>
          <div className="app-background-glow" />
          <div className="app-background-grid" />
        </>
      )}
      <div className="app-background-vignette" />
      <div className="app-logo">mockup studio</div>

      <div className="overlay-layer overlay-left">
        <div ref={leftScrollRef} className="overlay-left-scroll">
          <section className="floating-card">
            <div className="section-title-row">
              <h2>Assets</h2>
              <span className="card-meta">{device.name}</span>
            </div>
            <label className="upload-field">
              <span>Upload screen image</span>
              <input type="file" accept="image/*" onChange={handleUpload} />
            </label>
            <button
              className="secondary-button"
              type="button"
              onClick={exportMockup}
              disabled={exporting}
            >
              {exporting ? "Exporting..." : "Export PNG"}
            </button>
          </section>

          <section className="floating-card">
            <div className="section-title-row">
              <h2>Device</h2>
            </div>
            <div className="device-grid">
              {(Object.keys(DEVICE_PRESETS) as DeviceId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`chip ${deviceId === id ? "chip-active" : ""}`}
                  onClick={() => setDeviceId(id)}
                >
                  <strong>{DEVICE_PRESETS[id].name}</strong>
                  <span>{DEVICE_PRESETS[id].family}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="floating-card">
            <div className="section-title-row">
              <h2>Mockup</h2>
              <button
                className="ghost-button"
                type="button"
                onClick={resetDevice}
              >
                Reset
              </button>
            </div>
            <RangeField
              label="Tilt X"
              min={-35}
              max={35}
              step={1}
              value={rotateX}
              onChange={setRotateX}
              displayValue={formatRangeValue(rotateX, "°")}
            />
            <RangeField
              label="Tilt Y"
              min={-40}
              max={40}
              step={1}
              value={rotateY}
              onChange={setRotateY}
              displayValue={formatRangeValue(rotateY, "°")}
            />
            <RangeField
              label="Rotation"
              min={-30}
              max={30}
              step={1}
              value={rotateZ}
              onChange={setRotateZ}
              displayValue={formatRangeValue(rotateZ, "°")}
            />
            <RangeField
              label="Mockup scale"
              min={0.7}
              max={1.25}
              step={0.01}
              value={deviceScale}
              onChange={setDeviceScale}
              displayValue={`${Math.round(deviceScale * 100)}%`}
            />
            <RangeField
              label="Horizontal position"
              min={-260}
              max={260}
              step={1}
              value={deviceX}
              onChange={setDeviceX}
              displayValue={`${Math.round(deviceX)}px`}
            />
            <RangeField
              label="Vertical position"
              min={-220}
              max={240}
              step={1}
              value={deviceY}
              onChange={setDeviceY}
              displayValue={`${Math.round(deviceY)}px`}
            />
          </section>

          <section className="floating-card">
            <div className="section-title-row">
              <h2>Screen image</h2>
              <button
                className="ghost-button"
                type="button"
                onClick={resetImage}
              >
                Reset
              </button>
            </div>
            <p className="section-caption">
              Drag directly on the device screen to reposition the image.
            </p>
            <RangeField
              label="Image zoom"
              min={0.8}
              max={2.4}
              step={0.01}
              value={imageScale}
              onChange={setImageScale}
              displayValue={`${Math.round(imageScale * 100)}%`}
            />
            <RangeField
              label="Image X"
              min={-400}
              max={400}
              step={1}
              value={imageX}
              onChange={setImageX}
              displayValue={`${Math.round(imageX)}px`}
            />
            <RangeField
              label="Image Y"
              min={-400}
              max={400}
              step={1}
              value={imageY}
              onChange={setImageY}
              displayValue={`${Math.round(imageY)}px`}
            />
          </section>
        </div>
      </div>

      <div className="stage-shell">
        <div
          ref={stageViewportRef}
          className="stage-viewport stage-viewport-rotatable"
          onPointerDown={beginDrag("device")}
          onPointerMove={updateDrag}
          onPointerUp={endDrag}
        >
          <div
            className="preview-canvas"
            style={{
              width: ARTBOARD_WIDTH * previewScale,
              height: ARTBOARD_HEIGHT * previewScale,
            }}
          >
            <div
              ref={artboardRef}
              className="stage-artboard"
              style={{
                width: ARTBOARD_WIDTH,
                height: ARTBOARD_HEIGHT,
                transform: `scale(${previewScale})`,
                transformOrigin: "top left",
              }}
            >
              <div className="device-stage">
                <MockupDevice
                  device={device}
                  imageScale={imageScale}
                  imageX={imageX}
                  imageY={imageY}
                  uploadedImage={uploadedImage}
                  deviceScale={deviceScale}
                  deviceX={deviceX}
                  deviceY={deviceY}
                  rotateX={rotateX}
                  rotateY={rotateY}
                  rotateZ={rotateZ}
                  onDevicePointerDown={beginDrag("device")}
                  onScreenPointerDown={beginDrag("screen")}
                  onPointerMove={updateDrag}
                  onPointerUp={endDrag}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="overlay-layer overlay-bottom">
        <section className="background-picker">
          <div className="background-presets">
            {BACKGROUND_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`background-swatch ${
                  backgroundPresetId === preset.id
                    ? "background-swatch-active"
                    : ""
                } ${
                  preset.mode === "transparent"
                    ? "background-swatch-transparent"
                    : ""
                }`}
                aria-label={preset.label}
                title={preset.label}
                onClick={() => applyBackgroundPreset(preset)}
              >
                <span
                  className="background-swatch-fill"
                  style={
                    preset.mode === "gradient"
                      ? { background: preset.preview }
                      : undefined
                  }
                />
                <span className="background-swatch-label">{preset.label}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

interface RangeFieldProps {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  displayValue: string;
  onChange: (value: number) => void;
}

function RangeField({
  label,
  min,
  max,
  step,
  value,
  displayValue,
  onChange,
}: RangeFieldProps) {
  return (
    <label className="range-field">
      <span>
        <strong>{label}</strong>
        <em>{displayValue}</em>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

interface MockupDeviceProps {
  device: DevicePreset;
  imageScale: number;
  imageX: number;
  imageY: number;
  uploadedImage: string | null;
  deviceScale: number;
  deviceX: number;
  deviceY: number;
  rotateX: number;
  rotateY: number;
  rotateZ: number;
  onDevicePointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  onScreenPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
}

function renderBackHardware(device: DevicePreset) {
  if (device.id === "iphone") {
    return (
      <>
        {device.brandMark === "apple" && <div className="device-back-logo" />}
        <div className="device-back-camera-plate device-back-camera-plate-iphone">
          <div className="device-back-lens lens-iphone lens-iphone-top-left" />
          <div className="device-back-lens lens-iphone lens-iphone-top-right" />
          <div className="device-back-lens lens-iphone lens-iphone-bottom-left" />
          <div className="device-back-flash device-back-flash-iphone" />
          <div className="device-back-sensor device-back-sensor-iphone" />
          <div className="device-back-mic device-back-mic-iphone" />
        </div>
      </>
    );
  }

  if (device.id === "android") {
    return (
      <div className="device-back-camera-plate device-back-camera-plate-galaxy">
        <div className="device-back-lens lens-galaxy lens-galaxy-top-left" />
        <div className="device-back-lens lens-galaxy lens-galaxy-top-right" />
        <div className="device-back-lens lens-galaxy lens-galaxy-bottom-left" />
        <div className="device-back-lens lens-galaxy lens-galaxy-bottom-right" />
        <div className="device-back-flash device-back-flash-galaxy" />
      </div>
    );
  }

  return (
    <>
      {device.brandMark === "apple" && <div className="device-back-logo" />}
      <div className="device-back-camera-plate device-back-camera-plate-tablet">
        <div className="device-back-lens lens-tablet" />
      </div>
    </>
  );
}

function MockupDevice({
  device,
  imageScale,
  imageX,
  imageY,
  uploadedImage,
  deviceScale,
  deviceX,
  deviceY,
  rotateX,
  rotateY,
  rotateZ,
  onDevicePointerDown,
  onScreenPointerDown,
  onPointerMove,
  onPointerUp,
}: MockupDeviceProps) {
  const edgeSliceCount = Math.max(10, Math.round(device.depth * 0.85));
  const edgeSlices = Array.from({ length: edgeSliceCount }, (_, index) => {
    const progress =
      edgeSliceCount === 1 ? 0 : index / (edgeSliceCount - 1);
    const zOffset = -device.depth / 2 + progress * device.depth;
    const brightness = 0.78 + Math.sin(progress * Math.PI) * 0.18;

    return {
      key: `edge-slice-${index}`,
      zOffset,
      brightness,
    };
  });
  const bodyStyle = {
    width: device.frameWidth,
    height: device.frameHeight,
    "--device-depth": `${device.depth}px`,
    "--device-radius": `${device.borderRadius}px`,
    "--device-side": device.sideColor,
    "--device-back": device.backColor,
  } as CSSProperties;
  const shadowStyle = {
    width: device.frameWidth * 0.9,
    height: Math.max(device.frameWidth * 0.18, 60),
  } as CSSProperties;

  return (
    <div
      className="device-wrapper"
      style={{
        transform: `translate3d(${deviceX}px, ${deviceY}px, 0) rotateX(${rotateX}deg) rotateY(${rotateY}deg) rotateZ(${rotateZ}deg) scale(${deviceScale})`,
      }}
    >
      <div className="device-shadow" style={shadowStyle} />
      <div className="device-body" style={bodyStyle}>
        <div className="device-edge-shell">
          {edgeSlices.map((slice) => (
            <div
              key={slice.key}
              className="device-edge-slice"
              style={{
                transform: `translateZ(${slice.zOffset}px)`,
                filter: `brightness(${slice.brightness})`,
              }}
            />
          ))}
        </div>
        {device.buttons?.map((button, index) => (
          <div
            key={`${button.side}-${button.top}-${index}`}
            className={`device-side-button device-side-button-${button.side}`}
            style={
              {
                top: button.top,
                height: button.length,
                "--button-thickness": `${button.thickness}px`,
                "--button-radius": `${button.radius}px`,
              } as CSSProperties
            }
          />
        ))}
        <div className="device-face device-back">
          <div className="device-back-reflection" />
          {renderBackHardware(device)}
        </div>
        <div
          className="device-face device-front device-frame"
          style={{
            borderRadius: device.borderRadius,
            background: device.bezelColor,
            boxShadow: `0 55px 110px -40px ${device.shadowColor}, 0 20px 45px -20px rgba(255, 255, 255, 0.16) inset`,
            cursor: "grab",
          }}
          onPointerDown={onDevicePointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        >
          <div
            className="device-rim"
            style={{
              inset: device.framePadding,
              borderRadius: Math.max(device.borderRadius - device.framePadding, 18),
              borderColor: device.rimColor,
            }}
          />
          <div
            className="device-screen"
            style={{
              left: device.screen.x,
              top: device.screen.y,
              width: device.screen.width,
              height: device.screen.height,
              borderRadius: device.screen.radius,
            }}
            onPointerDown={onScreenPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          >
            {uploadedImage ? (
              <img
                src={uploadedImage}
                alt="Uploaded screen content"
                className="screen-image"
                draggable={false}
                style={{
                  transform: `translate(${imageX}px, ${imageY}px) scale(${imageScale})`,
                }}
              />
            ) : (
              <div className="screen-placeholder">
                <div className="placeholder-tag">Drop your screenshot</div>
                <h3>Compose polished product mockups</h3>
                <p>
                  Upload an image and drag it directly inside the clipped display.
                </p>
                <div className="placeholder-cards">
                  <span>Real-time preview</span>
                  <span>3D controls</span>
                  <span>Transparent PNG</span>
                </div>
              </div>
            )}
            <div className="screen-noise" />
          </div>
          {device.notch && (
            <div
              className="device-notch"
              style={{
                width: device.notch.width,
                height: device.notch.height,
                borderRadius: device.notch.radius,
              }}
            >
              {device.speaker && (
                <div
                  className="speaker-slot"
                  style={{
                    width: device.speaker.width,
                    height: device.speaker.height,
                    top: device.speaker.top,
                  }}
                />
              )}
            </div>
          )}
          {device.cameraHole && (
            <div
              className="camera-hole"
              style={{
                width: device.cameraHole.size,
                height: device.cameraHole.size,
                top: device.cameraHole.top,
                left: device.cameraHole.left,
              }}
            />
          )}
          <div
            className="glass-sheen"
            style={{
              background: device.glassTint,
              borderRadius: device.borderRadius,
            }}
          />
          <div
            className="device-accent"
            style={{
              background: `radial-gradient(circle at 50% 50%, ${device.accent} 0%, transparent 70%)`,
            }}
          />
        </div>
      </div>
    </div>
  );
}

export default App;
