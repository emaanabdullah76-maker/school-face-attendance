import Human, { Config } from '@vladmandic/human';

export interface FacePoseResult {
  embedding: number[];
  yaw: number; // degrees: negative = turn left, positive = turn right
  pitch: number; // degrees: negative = tilt up, positive = tilt down
  score: number;
  boxScore: number;
  faceScore: number;
  boxWidth: number;
  boxHeight: number;
  boxRatio: number; // minimum normalized dimension (0..1) relative to video frame
  centerX: number; // normalized face center X (0..1)
  centerY: number; // normalized face center Y (0..1)
}

const humanConfig: Partial<Config> = {
  backend: 'webgl',
  modelBasePath: 'https://cdn.jsdelivr.net/npm/@vladmandic/human/models/',
  async: true,
  warmup: 'none',
  cacheSensitivity: 0.45,
  filter: {
    enabled: true,
    equalization: false,
    flip: false,
  },
  face: {
    enabled: true,
    detector: { enabled: true, maxDetected: 1, rotation: true },
    mesh: { enabled: true },
    description: { enabled: true },
    iris: { enabled: false },
    emotion: { enabled: false },
    antispoof: { enabled: false },
    liveness: { enabled: false },
  },
  body: { enabled: false },
  hand: { enabled: false },
  object: { enabled: false },
  gesture: { enabled: false },
};

let humanInstance: Human | null = null;
let loadPromise: Promise<Human> | null = null;

export async function getHumanInstance(): Promise<Human> {
  if (humanInstance) return humanInstance;
  if (!loadPromise) {
    loadPromise = (async () => {
      const instance = new Human(humanConfig);
      await instance.load();
      await instance.warmup();
      humanInstance = instance;
      return instance;
    })();
  }
  return loadPromise;
}

/**
 * Eagerly loads and warms up @vladmandic/human models on app startup
 * so camera recognition starts immediately without model-loading lag.
 */
export function preloadFaceAi(): Promise<Human> {
  return getHumanInstance();
}

export function isFaceAiReady(): boolean {
  return humanInstance !== null;
}

/**
 * Detect primary face from a live HTMLVideoElement and return its 1024-D embedding,
 * 3D head pose rotation (yaw and pitch in degrees), and frame quality scores.
 */
export async function detectFaceAndPose(
  videoElement: HTMLVideoElement,
): Promise<FacePoseResult | null> {
  if (
    !videoElement ||
    videoElement.readyState < 2 ||
    videoElement.videoWidth === 0 ||
    videoElement.videoHeight === 0
  ) {
    return null;
  }

  const human = await getHumanInstance();
  const result = await human.detect(videoElement);

  const face = result.face?.[0];
  if (!face || !face.embedding || face.embedding.length === 0) {
    return null;
  }

  const yawRad = face.rotation?.angle?.yaw ?? 0;
  const pitchRad = face.rotation?.angle?.pitch ?? 0;

  const yaw = Math.round(((yawRad * 180) / Math.PI) * 10) / 10;
  const pitch = Math.round(((pitchRad * 180) / Math.PI) * 10) / 10;

  const boxScore = face.boxScore ?? face.score ?? 0;
  const faceScore = face.faceScore ?? face.score ?? 0;
  const boxWidth = face.box?.[2] ?? face.size?.[0] ?? 0;
  const boxHeight = face.box?.[3] ?? face.size?.[1] ?? 0;
  const rawX =
    face.boxRaw?.[0] ??
    (videoElement.videoWidth > 0 && face.box ? face.box[0] / videoElement.videoWidth : 0.25);
  const rawY =
    face.boxRaw?.[1] ??
    (videoElement.videoHeight > 0 && face.box ? face.box[1] / videoElement.videoHeight : 0.25);
  const rawW =
    face.boxRaw?.[2] ?? (videoElement.videoWidth > 0 ? boxWidth / videoElement.videoWidth : 0);
  const rawH =
    face.boxRaw?.[3] ?? (videoElement.videoHeight > 0 ? boxHeight / videoElement.videoHeight : 0);

  return {
    embedding: Array.from(face.embedding),
    yaw,
    pitch,
    score: face.score ?? faceScore ?? 0.9,
    boxScore,
    faceScore,
    boxWidth,
    boxHeight,
    boxRatio: Math.min(rawW, rawH),
    centerX: rawX + rawW / 2,
    centerY: rawY + rawH / 2,
  };
}

/**
 * L2-normalize each embedding vector, average them component-wise, and L2-normalize the result.
 */
export function averageNormalizedEmbeddings(embeddings: number[][]): number[] {
  if (embeddings.length === 0) return [];
  if (embeddings.length === 1) return embeddings[0];

  const dim = embeddings[0].length;
  const accum = new Float64Array(dim);
  let validCount = 0;

  for (const vec of embeddings) {
    if (vec.length !== dim) continue;
    let sumSq = 0;
    for (let i = 0; i < dim; i++) {
      sumSq += vec[i] * vec[i];
    }
    if (sumSq <= 0) continue;
    const invNorm = 1 / Math.sqrt(sumSq);
    for (let i = 0; i < dim; i++) {
      accum[i] += vec[i] * invNorm;
    }
    validCount += 1;
  }

  if (validCount === 0) return embeddings[0];

  let outSq = 0;
  for (let i = 0; i < dim; i++) {
    outSq += accum[i] * accum[i];
  }
  if (outSq <= 0) return embeddings[0];

  const outInvNorm = 1 / Math.sqrt(outSq);
  const averaged = new Array<number>(dim);
  for (let i = 0; i < dim; i++) {
    averaged[i] = accum[i] * outInvNorm;
  }
  return averaged;
}
