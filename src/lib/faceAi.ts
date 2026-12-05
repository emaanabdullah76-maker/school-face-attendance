import Human, { Config } from '@vladmandic/human';

export interface FacePoseResult {
  embedding: number[];
  yaw: number; // degrees: negative = turn left, positive = turn right
  pitch: number; // degrees: negative = tilt up, positive = tilt down
  score: number;
}

const humanConfig: Partial<Config> = {
  backend: 'webgl',
  modelBasePath: 'https://cdn.jsdelivr.net/npm/@vladmandic/human/models/',
  async: true,
  warmup: 'none',
  cacheSensitivity: 0.7,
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
 * Detect primary face from a live HTMLVideoElement and return its 1024-D embedding
 * along with 3D head pose rotation (yaw and pitch in degrees).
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

  return {
    embedding: Array.from(face.embedding),
    yaw,
    pitch,
    score: face.score ?? face.faceScore ?? 0.9,
  };
}
