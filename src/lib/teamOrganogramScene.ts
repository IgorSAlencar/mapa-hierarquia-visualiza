export type OrganogramBackground = "pattern" | "white";
export interface SceneBox { x: number; y: number; w: number; h: number }
export interface SceneShape extends SceneBox {
  kind: "rect" | "ellipse" | "arc" | "curve";
  fill: string;
  gradient?: string;
  radius?: number;
  stroke?: string;
  strokeWidth?: number;
  shadow?: boolean;
  commands?: Array<["M" | "L", number, number] | ["C", number, number, number, number, number, number]>;
}
export interface SceneText extends SceneBox {
  kind: "text";
  text: string;
  font: string;
  size: number;
  bold: boolean;
  weight: number;
  color: string;
  baseline: number;
}
export interface OrganogramScene {
  width: number;
  height: number;
  background: OrganogramBackground;
  elements: Array<SceneShape | SceneText>;
}
export type PaperSize = "A4" | "A3";
export type PaperOrientation = "landscape" | "portrait";
export interface OrganogramPage { paper: PaperSize; orientation: PaperOrientation }

export const ORGANOGRAM_SLIDE = { width: 338.6666666666667, height: 190.5 }; // 13⅓ × 7½ inches
type PageDimensions = typeof ORGANOGRAM_SLIDE;

export const xmlEscape = (value: string) => value.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
export function paperMillimeters(page: OrganogramPage) {
  const [short, long] = page.paper === "A4" ? [210, 297] : [297, 420];
  return page.orientation === "landscape" ? { width: long, height: short } : { width: short, height: long };
}
export function fitOrganogramPage(scene: OrganogramScene, page: OrganogramPage | PageDimensions) {
  const paper = "paper" in page ? paperMillimeters(page) : page;
  const scale = Math.min((paper.width - 20) / scene.width, (paper.height - 20) / scene.height);
  return { ...paper, scale, x: (paper.width - scene.width * scale) / 2, y: (paper.height - scene.height * scale) / 2 };
}

const length = (value: string, size: number) => value.endsWith("%") ? parseFloat(value) * size / 100 : parseFloat(value) || 0;
const hex = (color: string) => {
  const rgb = color.match(/[\d.]+/g);
  return color.startsWith("#") ? color : rgb ? `#${rgb.slice(0, 3).map((v) => Math.round(Number(v)).toString(16).padStart(2, "0")).join("")}` : "#000000";
};

// Sample the entire rendered canvas in logical coordinates. Viewport pan, zoom
// and off-screen cards never change the exported content or its resolution.
export async function captureOrganogramScene(canvas: HTMLElement, background: OrganogramBackground): Promise<OrganogramScene> {
  await document.fonts.ready;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const origin = canvas.getBoundingClientRect();
  const zoom = origin.width / canvas.offsetWidth;
  if (!zoom || !canvas.offsetWidth || !canvas.offsetHeight) throw new Error("O organograma ainda não está pronto para exportar.");
  const scene: OrganogramScene = { width: canvas.offsetWidth, height: canvas.offsetHeight, background, elements: [] };
  const box = (element: Element): SceneBox => {
    const r = element.getBoundingClientRect();
    return { x: (r.left - origin.left) / zoom, y: (r.top - origin.top) / zoom, w: r.width / zoom, h: r.height / zoom };
  };
  const pseudoBox = (element: Element, pseudo: string) => {
    const base = box(element), style = getComputedStyle(element, pseudo);
    if (style.content === "none" || style.display === "none") return null;
    return { style, x: base.x + length(style.left, base.w), y: base.y + length(style.top, base.h),
      w: length(style.width, base.w), h: length(style.height, base.h) };
  };
  const rectangle = (bounds: SceneBox, fill: string, radius = 0, extra: Partial<SceneShape> = {}) => {
    if (bounds.w > 0 && bounds.h > 0) scene.elements.push({ kind: "rect", ...bounds, fill: hex(fill), radius, ...extra });
  };
  const connectors: Array<[string, string]> = [
    [".tm-org-overview-area--linked", "::after"], [".tm-org-overview-coordination-group", "::before"], [".tm-org-overview-coordination-tile", "::before"],
    [".tm-org-root", "::after"], [".tm-org-branch", "::before"], [".tm-org-branch", "::after"],
    [".tm-org-reports", "::before"], [".tm-org-reports", "::after"], [".tm-org-report-stack > li", "::before"],
  ];
  for (const [selector, pseudo] of connectors) for (const element of canvas.querySelectorAll(selector)) {
    const p = pseudoBox(element, pseudo);
    if (p) rectangle(p, p.style.backgroundColor);
  }
  for (const element of canvas.querySelectorAll(".tm-org-report-stack")) {
    const style = getComputedStyle(element), r = box(element);
    rectangle({ ...r, w: parseFloat(style.borderLeftWidth) }, style.borderLeftColor);
  }
  for (const element of canvas.querySelectorAll(".tm-org-area-label, .tm-org-branch__head h3")) {
    const r = box(element), style = getComputedStyle(element);
    rectangle(r, style.backgroundColor, r.h / 2);
  }
  for (const element of canvas.querySelectorAll(".tm-org-person__content, .tm-org-placeholder > div")) {
    const p = pseudoBox(element, "::before");
    if (p) rectangle(p, "#faf9fa", p.h / 2, { gradient: "#ffffff", stroke: hex(p.style.borderTopColor), strokeWidth: 1, shadow: true });
  }
  for (const element of canvas.querySelectorAll(".tm-org-avatar > span")) {
    const r = box(element);
    scene.elements.push({ kind: "ellipse", ...r, fill: "#ede9ec", gradient: "#f8f5f6" });
  }
  for (const element of canvas.querySelectorAll(".tm-org-avatar")) {
    const r = box(element), style = getComputedStyle(element), strokeWidth = parseFloat(style.borderTopWidth);
    scene.elements.push({ kind: "arc", x: r.x + strokeWidth / 2, y: r.y + strokeWidth / 2,
      w: r.w - strokeWidth, h: r.h - strokeWidth, fill: "none", stroke: hex(style.borderTopColor), strokeWidth });
  }
  // Lucide Users on unavailable assignments is kept as editable vector paths.
  for (const element of canvas.querySelectorAll(".tm-org-placeholder .tm-org-avatar svg")) {
    const r = box(element), stroke = hex(getComputedStyle(element).color), unit = r.w / 24;
    scene.elements.push({ kind: "ellipse", x: r.x + 5 * unit, y: r.y + 3 * unit, w: 8 * unit, h: 8 * unit, fill: "none", stroke, strokeWidth: 2 * unit });
    const paths: SceneShape["commands"][] = [
      [["M", 16, 21], ["L", 16, 19], ["C", 16, 16.791, 14.209, 15, 12, 15], ["L", 6, 15], ["C", 3.791, 15, 2, 16.791, 2, 19], ["L", 2, 21]],
      [["M", 22, 21], ["L", 22, 19], ["C", 22, 17.184, 20.777, 15.595, 19, 15.13]],
      [["M", 16, 3.13], ["C", 17.777, 3.589, 19, 5.18, 19, 7], ["C", 19, 8.82, 17.777, 10.411, 16, 10.87]],
    ];
    for (const commands of paths) scene.elements.push({ ...r, kind: "curve", fill: "none", stroke, strokeWidth: 2 * unit, commands });
  }
  for (const element of canvas.querySelectorAll(".tm-org-role")) {
    const r = box(element), style = getComputedStyle(element);
    rectangle(r, style.backgroundColor, r.h / 2);
  }
  for (const element of canvas.querySelectorAll(".tm-org-network__badge, .tm-org-manager-count")) {
    const r = box(element), style = getComputedStyle(element);
    scene.elements.push({ kind: "ellipse", ...r, fill: hex(style.backgroundColor),
      stroke: hex(style.borderTopColor), strokeWidth: parseFloat(style.borderTopWidth) });
  }

  const context = document.createElement("canvas").getContext("2d")!;
  const fonts = new Map<string, string>();
  const actualFont = (family: string) => {
    if (fonts.has(family)) return fonts.get(family)!;
    context.font = "16px monospace";
    const fallback = context.measureText("mmmmWWWWiiii0123").width;
    const chosen = family.split(",").map((f) => f.trim().replace(/^['"]|['"]$/g, "")).find((f) => {
      context.font = `16px "${f}", monospace`;
      return Math.abs(context.measureText("mmmmWWWWiiii0123").width - fallback) > 0.1;
    }) || "Arial";
    fonts.set(family, chosen);
    return chosen;
  };
  const textSelectors = [".tm-org-area-label", ".tm-org-branch__head h3", ".tm-org-level-title", ".tm-org-level-hint", ".tm-org-overview-parent", ".tm-org-person__name > span", ".tm-org-person__name > strong",
    ".tm-org-role", ".tm-org-avatar > span", ".tm-org-person__situation > span", ".tm-org-person__period", ".tm-org-network__label", ".tm-org-network__value",
    ".tm-org-manager-count > span", ".tm-org-placeholder strong", ".tm-org-placeholder > div > span:not(.tm-org-avatar)"].join(",");
  for (const element of canvas.querySelectorAll(textSelectors)) {
    const style = getComputedStyle(element);
    const copy = element.closest<HTMLElement>(".tm-org-person__copy");
    const textScale = copy ? copy.getBoundingClientRect().width / copy.offsetWidth / zoom : 1;
    const size = parseFloat(style.fontSize) * textScale, font = actualFont(style.fontFamily);
    const weight = Number(style.fontWeight) || (style.fontWeight === "bold" ? 700 : 400);
    const bold = weight >= 600;
    context.font = `${weight} ${size}px "${font}"`;
    const metrics = context.measureText("Hg");
    const lines: Array<{ text: string; x: number; y: number; right: number; h: number }> = [];
    for (const node of element.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
      const range = document.createRange();
      for (let i = 0; i < node.textContent.length; i++) {
        range.setStart(node, i); range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const y = (r.top - origin.top) / zoom, x = (r.left - origin.left) / zoom;
        let line = lines.find((l) => Math.abs(l.y - y) < 0.5);
        if (!line) { line = { text: "", x, y, right: x, h: r.height / zoom }; lines.push(line); }
        line.text += style.textTransform === "uppercase" ? node.textContent[i].toUpperCase() : node.textContent[i];
        line.right = Math.max(line.right, (r.right - origin.left) / zoom);
      }
    }
    for (const line of lines) if (line.text.trim()) {
      const ascent = metrics.fontBoundingBoxAscent ?? size * 0.8, descent = metrics.fontBoundingBoxDescent ?? size * 0.2;
      scene.elements.push({ kind: "text", x: line.x, y: line.y, w: line.right - line.x, h: line.h,
        text: line.text.trim(), font, size, bold, weight, color: hex(style.color), baseline: line.y + (line.h - ascent - descent) / 2 + ascent });
    }
  }
  return scene;
}

export function arcSvg(shape: SceneShape) {
  const rx = shape.w / 2, ry = shape.h / 2, k = Math.SQRT1_2;
  return `M ${shape.x + rx + rx * k} ${shape.y + ry + ry * k} A ${rx} ${ry} 0 1 1 ${shape.x + rx + rx * k} ${shape.y + ry - ry * k}`;
}

export function organogramSvg(scene: OrganogramScene, page?: OrganogramPage | PageDimensions) {
  const layout = page ? fitOrganogramPage(scene, page) : { width: scene.width, height: scene.height, x: 0, y: 0, scale: 1 };
  const shapes = scene.elements.map((element, index) => {
    const r = element;
    if (r.kind === "text") return `<text x="${r.x}" y="${r.baseline}" font-family="${xmlEscape(r.font)}" font-size="${r.size}" font-weight="${r.weight}" fill="${r.color}" xml:space="preserve">${xmlEscape(r.text)}</text>`;
    const fill = r.gradient ? `url(#g${index})` : r.fill;
    const gradient = r.gradient ? `<defs><linearGradient id="g${index}"><stop stop-color="${r.fill}"/><stop offset="1" stop-color="${r.gradient}"/></linearGradient></defs>` : "";
    const stroke = r.stroke ? `stroke="${r.stroke}" stroke-width="${r.strokeWidth}"` : "";
    const shadow = r.shadow ? 'filter="url(#shadow)"' : "";
    if (r.kind === "arc") return `<path d="${arcSvg(r)}" fill="none" ${stroke}/>`;
    if (r.kind === "curve") {
      const path = r.commands!.map((command) => `${command[0]} ${command.slice(1).map((value, index) => (index % 2 ? r.y : r.x) + Number(value) * (index % 2 ? r.h : r.w) / 24).join(" ")}`).join(" ");
      return `<path d="${path}" fill="none" ${stroke} stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    if (r.kind === "ellipse") return `${gradient}<ellipse cx="${r.x + r.w / 2}" cy="${r.y + r.h / 2}" rx="${r.w / 2}" ry="${r.h / 2}" fill="${fill}" ${stroke}/>`;
    return `${gradient}<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${r.radius || 0}" fill="${fill}" ${stroke} ${shadow}/>`;
  }).join("");
  const pattern = scene.background === "pattern" ? `<defs><pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse"><rect width="20" height="20" fill="#fafbfc"/><circle cx="10" cy="10" r="0.8" fill="#dde0e7"/></pattern></defs><rect width="${scene.width}" height="${scene.height}" fill="url(#dots)"/>` : `<rect width="${scene.width}" height="${scene.height}" fill="#fff"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}"><defs><filter id="shadow" x="-20%" y="-30%" width="140%" height="180%"><feDropShadow dx="3" dy="5" stdDeviation="4" flood-color="#34202a" flood-opacity="0.045"/></filter></defs><rect width="100%" height="100%" fill="${scene.background === "white" ? "#fff" : "#fafbfc"}"/><g transform="translate(${layout.x} ${layout.y}) scale(${layout.scale})">${pattern}${shapes}</g></svg>`;
}
