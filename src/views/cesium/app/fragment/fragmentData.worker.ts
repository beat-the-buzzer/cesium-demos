import { FRAGMENT_COUNT, FRAGMENT_FIELDS, FRAGMENT_STRIDE } from './fragmentData';

const EARTH_RADIUS = 6378137;
const GM = 3.986004418e14;
const COLORS: Array<[number, number, number, number]> = [
  [0.13, 0.77, 0.37, 0.95],
  [0.09, 0.64, 0.27, 0.95],
  [0.94, 0.27, 0.27, 0.95],
  [0.96, 0.62, 0.04, 0.95],
  [0.92, 0.7, 0.03, 0.95],
  [0.13, 0.83, 0.93, 0.95],
  [0.9, 0.92, 0.95, 0.95],
];
const COLOR_WEIGHTS = [0.4, 0.25, 0.13, 0.1, 0.05, 0.04, 0.03];

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickColor(): [number, number, number, number] {
  const random = Math.random();
  let accumulatedWeight = 0;
  for (let i = 0; i < COLORS.length; i++) {
    accumulatedWeight += COLOR_WEIGHTS[i];
    if (random <= accumulatedWeight) return COLORS[i];
  }
  return COLORS[0];
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: Float64Array, transfer: Transferable[]): void;
};

workerScope.onmessage = () => {
  const values = new Float64Array(FRAGMENT_COUNT * FRAGMENT_STRIDE);

  for (let i = 0; i < FRAGMENT_COUNT; i++) {
    const offset = i * FRAGMENT_STRIDE;
    const altitudeRandom = Math.random();
    let altitude: number;
    if (altitudeRandom < 0.6) altitude = rand(400, 900);
    else if (altitudeRandom < 0.85) altitude = rand(900, 1500);
    else if (altitudeRandom < 0.95) altitude = rand(1500, 2500);
    else altitude = rand(2500, 4500);

    const semiMajorAxis = EARTH_RADIUS + altitude * 1000;
    const inclination =
      Math.random() < 0.5 ? rand(0, Math.PI / 4) : rand(0, (Math.PI * 3) / 4);
    const meanMotion = Math.sqrt(GM / (semiMajorAxis * semiMajorAxis * semiMajorAxis));
    const color = pickColor();

    values[offset + FRAGMENT_FIELDS.semiMajorAxis] = semiMajorAxis;
    values[offset + FRAGMENT_FIELDS.inclination] = inclination;
    values[offset + FRAGMENT_FIELDS.raan] = rand(0, Math.PI * 2);
    values[offset + FRAGMENT_FIELDS.phase] = rand(0, Math.PI * 2);
    values[offset + FRAGMENT_FIELDS.speed] = meanMotion * rand(0.6, 1.4);
    values[offset + FRAGMENT_FIELDS.red] = color[0];
    values[offset + FRAGMENT_FIELDS.green] = color[1];
    values[offset + FRAGMENT_FIELDS.blue] = color[2];
    values[offset + FRAGMENT_FIELDS.alpha] = color[3];
    values[offset + FRAGMENT_FIELDS.width] = rand(2, 4);
    values[offset + FRAGMENT_FIELDS.height] = rand(2, 4);
  }

  workerScope.postMessage(values, [values.buffer as ArrayBuffer]);
};