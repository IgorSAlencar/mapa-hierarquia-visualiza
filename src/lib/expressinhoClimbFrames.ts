// Source rectangles measured from the transparent atlas. The artwork has uneven
// rows, so cropping a regular grid would cut off fingertips and shoes.
export const EXPRESSINHO_CLIMB_FRAMES = [
  [32, 106, 231, 267], [296, 89, 252, 284],
  [576, 70, 243, 303], [832, 46, 232, 317],
  [49, 399, 177, 324], [298, 401, 244, 333],
  [550, 405, 220, 327], [823, 425, 242, 299],
  [49, 807, 230, 247], [302, 770, 245, 281],
  [580, 770, 211, 289], [874, 744, 177, 313],
  [21, 1086, 245, 320], [303, 1085, 240, 303],
  [598, 1139, 226, 267], [872, 1082, 177, 324],
] as const;

/** Draw a frame at the same character scale, registering soles and reaching hands. */
export function drawExpressinhoClimb(canvas: HTMLCanvasElement, image: HTMLImageElement, frame: number) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const [x, y, width, height] = EXPRESSINHO_CLIMB_FRAMES[frame];
  const scale = .245;
  const drawnWidth = width * scale;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.save();
  context.scale(canvas.width / 72, canvas.height / 96);
  const left = frame >= 1 && frame <= 9 ? 70 - drawnWidth : (72 - drawnWidth) / 2;
  context.drawImage(image, x, y, width, height, left, 92 - height * scale, drawnWidth, height * scale);
  context.restore();
}
