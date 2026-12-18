import { v4 as uuidv4 } from "uuid";

export interface Point2D {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export type BlendMode =
  | "normal"
  | "add"
  | "screen"
  | "multiply"
  | "overlay"
  | "difference";

export type GeneratorKind =
  | "testcard"
  | "stripes"
  | "plasma"
  | "tunnel"
  | "grid-pulse"
  | "mural-grid"
  | "solid";

export interface ClipSlot {
  id: string;
  name: string;
  sourceType: "asset" | "generator";
  assetId?: string;
  generatorKind?: GeneratorKind;
  color?: string;
  speed: number; // 0.25..3
  bpmSync: boolean;
}

export interface CompositionLayer {
  id: string;
  name: string;
  opacity: number; // 0..1
  blendMode: BlendMode;
  muted: boolean; // Bypass
  solo: boolean;
  activeClipId: string | null;
  clips: (ClipSlot | null)[]; // indexed by column (e.g. 6 columns)
  scale: number; // 0.2..3
  posX: number; // -1..1
  posY: number; // -1..1
  rotation: number; // degrees -180..180
  brightness: number; // 0..2
  contrast: number; // 0..2
  hueRotate: number; // 0..360
}

export interface EdgeBlendConfig {
  left: number; // 0..0.5
  right: number; // 0..0.5
  top: number; // 0..0.5
  bottom: number; // 0..0.5
  gamma: number; // 0.5..3.0 (default 1.8)
  power: number; // 1.0..4.0 (default 2.0)
}

export interface SliceColorConfig {
  opacity: number; // 0..1
  brightness: number; // 0..2
  contrast: number; // 0..2
  red: number; // 0..1.5
  green: number; // 0..1.5
  blue: number; // 0..1.5
}

export interface InputRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0.05..1
  h: number; // 0.05..1
}

export interface MappingSlice {
  id: string;
  name: string;
  enabled: boolean;
  locked: boolean;
  inputSource: "composition" | string; // 'composition' or a layerId
  inputRect: InputRect;
  /** [Top-Left, Top-Right, Bottom-Right, Bottom-Left] in normalized screen coords */
  outputCorners: [Point2D, Point2D, Point2D, Point2D];
  /** Optional Bezier/Mesh warp interior grid (3x3 = 9 offset points) */
  meshWarpEnabled: boolean;
  meshCols: number; // e.g., 3
  meshRows: number; // e.g., 3
  /** Offsets added to base bilinear/homography grid points (length = meshCols * meshRows) */
  meshOffsets: Point2D[];
  /** Optional polygon cutout mask in normalized slice-output or screen space */
  maskEnabled: boolean;
  maskInverted: boolean;
  maskPoints: Point2D[];
  edgeBlend: EdgeBlendConfig;
  color: SliceColorConfig;
  flipH: boolean;
  flipV: boolean;
  showTracingGrid: boolean;
  tracingGridDivisions: number; // 4..20
}

export interface ProjectorScreen {
  id: string;
  name: string;
  enabled: boolean;
  width: number; // e.g., 1920
  height: number; // e.g., 1080
  testPattern: boolean;
  wallAssetId: string | null;
  wallOpacity: number; // 0..1
  slices: MappingSlice[];
}

export type RigPresetId =
  | "dual-blended"
  | "triple-stage"
  | "multi-surface-mural"
  | "single-ar-mural";

export interface MappingProjectState {
  projectId: string;
  compositionWidth: number;
  compositionHeight: number;
  bpm: number;
  masterOpacity: number;
  blackout: boolean;
  columnCount: number;
  columnNames: string[];
  activeColumn: number | null;
  layers: CompositionLayer[];
  screens: ProjectorScreen[];
  selectedScreenId: string;
  selectedSliceId: string | null;
  updatedAt: number;
}

export function createDefaultMeshOffsets(cols = 3, rows = 3): Point2D[] {
  return Array.from({ length: cols * rows }, () => ({ x: 0, y: 0 }));
}

export function createSlice(
  name: string,
  overrides: Partial<MappingSlice> = {},
): MappingSlice {
  return {
    id: uuidv4(),
    name,
    enabled: true,
    locked: false,
    inputSource: "composition",
    inputRect: { x: 0, y: 0, w: 1, h: 1 },
    outputCorners: [
      { x: 0.05, y: 0.05 },
      { x: 0.95, y: 0.05 },
      { x: 0.95, y: 0.95 },
      { x: 0.05, y: 0.95 },
    ],
    meshWarpEnabled: false,
    meshCols: 3,
    meshRows: 3,
    meshOffsets: createDefaultMeshOffsets(3, 3),
    maskEnabled: false,
    maskInverted: false,
    maskPoints: [
      { x: 0.35, y: 0.35 },
      { x: 0.65, y: 0.35 },
      { x: 0.65, y: 0.65 },
      { x: 0.35, y: 0.65 },
    ],
    edgeBlend: {
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      gamma: 1.8,
      power: 2.0,
    },
    color: {
      opacity: 1,
      brightness: 1,
      contrast: 1,
      red: 1,
      green: 1,
      blue: 1,
    },
    flipH: false,
    flipV: false,
    showTracingGrid: false,
    tracingGridDivisions: 10,
    ...overrides,
  };
}

export function buildPresetScreens(
  preset: RigPresetId,
  defaultWallId: string | null = null,
): {
  screens: ProjectorScreen[];
  compositionWidth: number;
  compositionHeight: number;
} {
  if (preset === "dual-blended") {
    const s1Id = uuidv4();
    const s2Id = uuidv4();
    return {
      compositionWidth: 3456,
      compositionHeight: 1080,
      screens: [
        {
          id: s1Id,
          name: "Projector 1 — Left",
          enabled: true,
          width: 1920,
          height: 1080,
          testPattern: false,
          wallAssetId: defaultWallId,
          wallOpacity: 0.45,
          slices: [
            createSlice("Left Blend Slice", {
              inputRect: { x: 0, y: 0, w: 0.56, h: 1 },
              outputCorners: [
                { x: 0, y: 0 },
                { x: 1, y: 0 },
                { x: 1, y: 1 },
                { x: 0, y: 1 },
              ],
              edgeBlend: {
                left: 0,
                right: 0.16,
                top: 0,
                bottom: 0,
                gamma: 1.8,
                power: 2.0,
              },
            }),
          ],
        },
        {
          id: s2Id,
          name: "Projector 2 — Right",
          enabled: true,
          width: 1920,
          height: 1080,
          testPattern: false,
          wallAssetId: defaultWallId,
          wallOpacity: 0.45,
          slices: [
            createSlice("Right Blend Slice", {
              inputRect: { x: 0.44, y: 0, w: 0.56, h: 1 },
              outputCorners: [
                { x: 0, y: 0 },
                { x: 1, y: 0 },
                { x: 1, y: 1 },
                { x: 0, y: 1 },
              ],
              edgeBlend: {
                left: 0.16,
                right: 0,
                top: 0,
                bottom: 0,
                gamma: 1.8,
                power: 2.0,
              },
            }),
          ],
        },
      ],
    };
  }

  if (preset === "triple-stage") {
    return {
      compositionWidth: 5760,
      compositionHeight: 1080,
      screens: [
        {
          id: uuidv4(),
          name: "Screen 1 — Left Wing",
          enabled: true,
          width: 1920,
          height: 1080,
          testPattern: false,
          wallAssetId: null,
          wallOpacity: 0.4,
          slices: [
            createSlice("Left Wing Quad", {
              inputRect: { x: 0, y: 0, w: 0.34, h: 1 },
              outputCorners: [
                { x: 0.04, y: 0.08 },
                { x: 0.96, y: 0.02 },
                { x: 0.96, y: 0.98 },
                { x: 0.04, y: 0.92 },
              ],
              edgeBlend: {
                left: 0,
                right: 0.08,
                top: 0,
                bottom: 0,
                gamma: 1.8,
                power: 2.0,
              },
            }),
          ],
        },
        {
          id: uuidv4(),
          name: "Screen 2 — Center Main",
          enabled: true,
          width: 1920,
          height: 1080,
          testPattern: false,
          wallAssetId: defaultWallId,
          wallOpacity: 0.4,
          slices: [
            createSlice("Center Main Quad", {
              inputRect: { x: 0.33, y: 0, w: 0.34, h: 1 },
              outputCorners: [
                { x: 0, y: 0 },
                { x: 1, y: 0 },
                { x: 1, y: 1 },
                { x: 0, y: 1 },
              ],
              edgeBlend: {
                left: 0.08,
                right: 0.08,
                top: 0,
                bottom: 0,
                gamma: 1.8,
                power: 2.0,
              },
            }),
          ],
        },
        {
          id: uuidv4(),
          name: "Screen 3 — Right Wing",
          enabled: true,
          width: 1920,
          height: 1080,
          testPattern: false,
          wallAssetId: null,
          wallOpacity: 0.4,
          slices: [
            createSlice("Right Wing Quad", {
              inputRect: { x: 0.66, y: 0, w: 0.34, h: 1 },
              outputCorners: [
                { x: 0.04, y: 0.02 },
                { x: 0.96, y: 0.08 },
                { x: 0.96, y: 0.92 },
                { x: 0.04, y: 0.98 },
              ],
              edgeBlend: {
                left: 0.08,
                right: 0,
                top: 0,
                bottom: 0,
                gamma: 1.8,
                power: 2.0,
              },
            }),
          ],
        },
      ],
    };
  }

  if (preset === "multi-surface-mural") {
    return {
      compositionWidth: 1920,
      compositionHeight: 1080,
      screens: [
        {
          id: uuidv4(),
          name: "Facade Projector 1",
          enabled: true,
          width: 1920,
          height: 1080,
          testPattern: false,
          wallAssetId: defaultWallId,
          wallOpacity: 0.6,
          slices: [
            createSlice("Left Architectural Panel", {
              inputRect: { x: 0, y: 0, w: 0.33, h: 1 },
              outputCorners: [
                { x: 0.04, y: 0.12 },
                { x: 0.31, y: 0.06 },
                { x: 0.31, y: 0.94 },
                { x: 0.04, y: 0.88 },
              ],
              showTracingGrid: true,
              tracingGridDivisions: 8,
            }),
            createSlice("Center Main Wall", {
              inputRect: { x: 0.33, y: 0, w: 0.34, h: 1 },
              outputCorners: [
                { x: 0.34, y: 0.06 },
                { x: 0.66, y: 0.06 },
                { x: 0.66, y: 0.94 },
                { x: 0.34, y: 0.94 },
              ],
              showTracingGrid: true,
              tracingGridDivisions: 10,
            }),
            createSlice("Right Architectural Panel", {
              inputRect: { x: 0.67, y: 0, w: 0.33, h: 1 },
              outputCorners: [
                { x: 0.69, y: 0.06 },
                { x: 0.96, y: 0.12 },
                { x: 0.96, y: 0.88 },
                { x: 0.69, y: 0.94 },
              ],
              showTracingGrid: true,
              tracingGridDivisions: 8,
            }),
          ],
        },
      ],
    };
  }

  // single-ar-mural
  return {
    compositionWidth: 1920,
    compositionHeight: 1080,
    screens: [
      {
        id: uuidv4(),
        name: "Mural Projector 1",
        enabled: true,
        width: 1920,
        height: 1080,
        testPattern: false,
        wallAssetId: defaultWallId,
        wallOpacity: 0.65,
        slices: [
          createSlice("Primary Wall Surface", {
            inputRect: { x: 0, y: 0, w: 1, h: 1 },
            outputCorners: [
              { x: 0.1, y: 0.1 },
              { x: 0.9, y: 0.1 },
              { x: 0.9, y: 0.9 },
              { x: 0.1, y: 0.9 },
            ],
            showTracingGrid: true,
            tracingGridDivisions: 10,
          }),
        ],
      },
    ],
  };
}

export function createDefaultMappingState(
  projectId: string,
  assets: { id: string; type: "image" | "video" | "wall"; prompt?: string }[] = [],
  preset: RigPresetId = "dual-blended",
): MappingProjectState {
  const mediaAssets = assets.filter(
    (a) => a.type === "image" || a.type === "video",
  );
  const wallAssets = assets.filter((a) => a.type === "wall");
  const defaultWallId = wallAssets[0]?.id ?? null;
  const { screens, compositionWidth, compositionHeight } = buildPresetScreens(
    preset,
    defaultWallId,
  );

  const columnCount = 6;
  const layer1Clips: (ClipSlot | null)[] = Array(columnCount).fill(null);
  const layer2Clips: (ClipSlot | null)[] = Array(columnCount).fill(null);
  const layer3Clips: (ClipSlot | null)[] = Array(columnCount).fill(null);

  // Populate Layer 1 with project assets first, then procedural starters
  mediaAssets.slice(0, 4).forEach((asset, idx) => {
    layer1Clips[idx] = {
      id: uuidv4(),
      name: asset.prompt
        ? asset.prompt.slice(0, 24)
        : asset.type === "video"
          ? `Video ${idx + 1}`
          : `Artwork ${idx + 1}`,
      sourceType: "asset",
      assetId: asset.id,
      speed: 1,
      bpmSync: false,
    };
  });

  if (!layer1Clips[0]) {
    layer1Clips[0] = {
      id: uuidv4(),
      name: "Plasma Field",
      sourceType: "generator",
      generatorKind: "plasma",
      speed: 1,
      bpmSync: true,
    };
  }
  if (!layer1Clips[1]) {
    layer1Clips[1] = {
      id: uuidv4(),
      name: "Geometric Tunnel",
      sourceType: "generator",
      generatorKind: "tunnel",
      speed: 1,
      bpmSync: true,
    };
  }
  layer1Clips[4] = {
    id: uuidv4(),
    name: "Test Card 16:9",
    sourceType: "generator",
    generatorKind: "testcard",
    speed: 1,
    bpmSync: false,
  };
  layer1Clips[5] = {
    id: uuidv4(),
    name: "Mural Trace Grid",
    sourceType: "generator",
    generatorKind: "mural-grid",
    speed: 1,
    bpmSync: false,
  };

  // Layer 2 kinetic overlays
  layer2Clips[0] = {
    id: uuidv4(),
    name: "Kinetic Stripes",
    sourceType: "generator",
    generatorKind: "stripes",
    speed: 1,
    bpmSync: true,
  };
  layer2Clips[1] = {
    id: uuidv4(),
    name: "Pulse Matrix",
    sourceType: "generator",
    generatorKind: "grid-pulse",
    speed: 1,
    bpmSync: true,
  };

  // Layer 3 accent / solid tint
  layer3Clips[0] = {
    id: uuidv4(),
    name: "Warm Wash",
    sourceType: "generator",
    generatorKind: "solid",
    color: "#10b981",
    speed: 1,
    bpmSync: false,
  };

  const layer1: CompositionLayer = {
    id: uuidv4(),
    name: "Layer 1 — Base Art",
    opacity: 1,
    blendMode: "normal",
    muted: false,
    solo: false,
    activeClipId: layer1Clips[0]?.id ?? null,
    clips: layer1Clips,
    scale: 1,
    posX: 0,
    posY: 0,
    rotation: 0,
    brightness: 1,
    contrast: 1,
    hueRotate: 0,
  };

  const layer2: CompositionLayer = {
    id: uuidv4(),
    name: "Layer 2 — Motion FX",
    opacity: 0.45,
    blendMode: "add",
    muted: false,
    solo: false,
    activeClipId: mediaAssets.length > 0 ? null : (layer2Clips[0]?.id ?? null),
    clips: layer2Clips,
    scale: 1,
    posX: 0,
    posY: 0,
    rotation: 0,
    brightness: 1,
    contrast: 1,
    hueRotate: 0,
  };

  const layer3: CompositionLayer = {
    id: uuidv4(),
    name: "Layer 3 — Accent",
    opacity: 0.3,
    blendMode: "screen",
    muted: false,
    solo: false,
    activeClipId: null,
    clips: layer3Clips,
    scale: 1,
    posX: 0,
    posY: 0,
    rotation: 0,
    brightness: 1,
    contrast: 1,
    hueRotate: 0,
  };

  return {
    projectId,
    compositionWidth,
    compositionHeight,
    bpm: 120,
    masterOpacity: 1,
    blackout: false,
    columnCount,
    columnNames: [
      "Cue 1",
      "Cue 2",
      "Cue 3",
      "Cue 4",
      "Align",
      "Trace",
    ],
    activeColumn: 0,
    layers: [layer1, layer2, layer3],
    screens,
    selectedScreenId: screens[0].id,
    selectedSliceId: screens[0].slices[0]?.id ?? null,
    updatedAt: Date.now(),
  };
}
