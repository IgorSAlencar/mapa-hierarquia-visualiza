// Eight generated frames, four 384×512 cells per row. Each collar grip is
// registered separately so the shirt stays pinned while arms and legs swing.
export const EXPRESSINHO_HELD_GRIPS = [
  [264, 227], [263, 230], [261, 237], [259, 244],
  [264, 228], [267, 232], [269, 230], [260, 228],
] as const;

export function expressinhoHeldFrame(elapsed: number, reducedMotion = false): number {
  if (reducedMotion) return 1;
  if (elapsed < 120) return 0;
  if (elapsed < 280) return 1;
  return 2 + Math.floor((elapsed - 280) / 200) % 6;
}

export function drawExpressinhoHeld(canvas: HTMLCanvasElement, image: HTMLImageElement, frame: number) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const [gripX, gripY] = EXPRESSINHO_HELD_GRIPS[frame];
  const width = image.naturalWidth / 4, height = image.naturalHeight / 2;
  const scale = .19;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.save();
  context.scale(canvas.width / 96, canvas.height / 120);
  context.imageSmoothingEnabled = true;
  context.drawImage(image, frame % 4 * width, Math.floor(frame / 4) * height, width, height,
    48 - gripX * scale, 52 - gripY * scale, width * scale, height * scale);
  context.restore();
}
