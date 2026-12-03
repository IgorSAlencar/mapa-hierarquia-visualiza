import type { OrganogramPage, OrganogramScene, SceneShape, SceneText } from "./teamOrganogramScene";
import { fitOrganogramPage, organogramSvg, paperMillimeters, xmlEscape } from "./teamOrganogramScene";

export const ORGANOGRAM_DPI = 300;

async function svgCanvas(svg: string, width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width); canvas.height = Math.round(height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Seu navegador não disponibilizou a imagem para exportação.");
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally { URL.revokeObjectURL(url); }
}
const canvasBlob = (canvas: HTMLCanvasElement, type: string) => new Promise<Blob>((resolve, reject) => {
  canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Não foi possível gerar a imagem.")), type, 0.98);
});

// Browsers write 96dpi in JFIF regardless of pixel count. Correct the density
// metadata too, so the 300dpi image retains its A4/A3 size in other applications.
export function setJpegDpi(bytes: Uint8Array, dpi = ORGANOGRAM_DPI) {
  const data = bytes.slice();
  for (let i = 2; i + 17 < data.length && data[i] === 255;) {
    const marker = data[i + 1], length = (data[i + 2] << 8) | data[i + 3];
    if (marker === 224 && String.fromCharCode(...data.slice(i + 4, i + 9)) === "JFIF\0") {
      data[i + 11] = 1;
      data[i + 12] = data[i + 14] = dpi >> 8;
      data[i + 13] = data[i + 15] = dpi & 255;
      return data;
    }
    if (length < 2 || marker === 218) break;
    i += length + 2;
  }
  const header = new Uint8Array([255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0]);
  const result = new Uint8Array(data.length + header.length);
  result.set(data.slice(0, 2)); result.set(header, 2); result.set(data.slice(2), 2 + header.length);
  return result;
}

export async function exportOrganogramJpeg(scene: OrganogramScene, page: OrganogramPage) {
  const paper = paperMillimeters(page);
  const canvas = await svgCanvas(organogramSvg(scene, page), paper.width / 25.4 * ORGANOGRAM_DPI, paper.height / 25.4 * ORGANOGRAM_DPI);
  try {
    const blob = await canvasBlob(canvas, "image/jpeg");
    return new Blob([setJpegDpi(new Uint8Array(await blob.arrayBuffer()))], { type: "image/jpeg" });
  } finally { canvas.width = canvas.height = 0; }
}

export async function exportOrganogramPdf(scene: OrganogramScene, page: OrganogramPage) {
  const { PDFDocument } = await import("pdf-lib");
  const paper = paperMillimeters(page);
  const canvas = await svgCanvas(organogramSvg(scene, page), paper.width / 25.4 * ORGANOGRAM_DPI, paper.height / 25.4 * ORGANOGRAM_DPI);
  try {
    const pdf = await PDFDocument.create();
    pdf.setTitle("Organograma da equipe");
    pdf.setAuthor("Gestão de Equipe");
    pdf.setSubject(`${page.paper} · ${page.orientation === "landscape" ? "Paisagem" : "Retrato"} · 300 dpi`);
    const image = await pdf.embedPng(await (await canvasBlob(canvas, "image/png")).arrayBuffer());
    const sheet = pdf.addPage([paper.width / 25.4 * 72, paper.height / 25.4 * 72]);
    sheet.drawImage(image, { x: 0, y: 0, width: sheet.getWidth(), height: sheet.getHeight() });
    return new Blob([await pdf.save()], { type: "application/pdf" });
  } finally { canvas.width = canvas.height = 0; }
}

const DRAWING_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PRESENTATION_NS = "http://schemas.openxmlformats.org/presentationml/2006/main";
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const clr = (color: string) => color.replace("#", "").toUpperCase();
const solid = (color: string) => `<a:solidFill><a:srgbClr val="${clr(color)}"/></a:solidFill>`;
const gradient = (start: string, end: string) => `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${clr(start)}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${clr(end)}"/></a:gs></a:gsLst><a:lin ang="0" scaled="1"/></a:gradFill>`;

// Native DrawingML paths, including the open red ring. No flattened chart image
// is put in the PPTX: every capsule, avatar, label, line and text stays editable.
function nativeGeometry(shape: SceneShape) {
  if (shape.kind === "curve") {
    const path = shape.commands!.map((command) => {
      const points = command.slice(1).map(Number), name = command[0] === "C" ? "cubicBezTo" : command[0] === "M" ? "moveTo" : "lnTo";
      let xml = "";
      for (let i = 0; i < points.length; i += 2) xml += `<a:pt x="${Math.round(points[i] * 1000)}" y="${Math.round(points[i + 1] * 1000)}"/>`;
      return `<a:${name}>${xml}</a:${name}>`;
    }).join("");
    return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst><a:path w="24000" h="24000" fill="none">${path}</a:path></a:pathLst></a:custGeom>`;
  }
  if (shape.kind !== "arc") {
    const preset = shape.kind === "ellipse" ? "ellipse" : shape.radius ? "roundRect" : "rect";
    return `<a:prstGeom prst="${preset}"><a:avLst>${shape.radius ? '<a:gd name="adj" fmla="val 50000"/>' : ""}</a:avLst></a:prstGeom>`;
  }
  const radius = 50000, center = 50000, k = 4 / 3 * Math.tan(Math.PI / 8);
  const point = (x: number, y: number) => `<a:pt x="${Math.round(x)}" y="${Math.round(y)}"/>`;
  let angle = Math.PI / 4;
  let path = `<a:moveTo>${point(center + radius * Math.cos(angle), center + radius * Math.sin(angle))}</a:moveTo>`;
  for (let i = 0; i < 3; i++) {
    const next = angle + Math.PI / 2;
    path += `<a:cubicBezTo>${point(center + radius * (Math.cos(angle) - k * Math.sin(angle)), center + radius * (Math.sin(angle) + k * Math.cos(angle)))}${point(center + radius * (Math.cos(next) + k * Math.sin(next)), center + radius * (Math.sin(next) - k * Math.cos(next)))}${point(center + radius * Math.cos(next), center + radius * Math.sin(next))}</a:cubicBezTo>`;
    angle = next;
  }
  return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst><a:path w="100000" h="100000" fill="none">${path}</a:path></a:pathLst></a:custGeom>`;
}

export async function buildOrganogramPowerPoint(scene: OrganogramScene, page: OrganogramPage, template: ArrayBuffer, backgroundPng?: Uint8Array) {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(template);
  const fit = fitOrganogramPage(scene, page), emu = (value: number) => Math.round(value * fit.scale * 36000);
  const shapeXml = (element: SceneShape | SceneText, index: number) => {
    const x = Math.round(fit.x * 36000) + emu(element.x), y = Math.round(fit.y * 36000) + emu(element.y);
    const w = Math.max(1, emu(element.w)), h = Math.max(1, emu(element.h));
    const xfrm = `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`;
    const name = element.kind === "text" ? element.text : `Organograma ${element.kind} ${index + 1}`;
    const nonVisual = `<p:nvSpPr><p:cNvPr id="${index + 2}" name="${xmlEscape(name)}"/><p:cNvSpPr${element.kind === "text" ? ' txBox="1"' : ""}/><p:nvPr/></p:nvSpPr>`;
    if (element.kind === "text") {
      const size = Math.max(100, Math.round(element.size * fit.scale / 25.4 * 72 * 100));
      return `<p:sp>${nonVisual}<p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="0"/></a:spcAft></a:pPr><a:r><a:rPr lang="pt-BR" sz="${size}" b="${element.bold ? 1 : 0}">${solid(element.color)}<a:latin typeface="${xmlEscape(element.font)}"/><a:ea typeface="${xmlEscape(element.font)}"/><a:cs typeface="${xmlEscape(element.font)}"/></a:rPr><a:t xml:space="preserve">${xmlEscape(element.text)}</a:t></a:r></a:p></p:txBody></p:sp>`;
    }
    const fill = element.fill === "none" ? "<a:noFill/>" : element.gradient ? gradient(element.fill, element.gradient) : solid(element.fill);
    const line = element.stroke ? `<a:ln w="${Math.max(1, emu(element.strokeWidth || 1))}">${solid(element.stroke)}<a:prstDash val="solid"/></a:ln>` : "<a:ln><a:noFill/></a:ln>";
    const shadow = element.shadow ? `<a:effectLst><a:outerShdw blurRad="${emu(8)}" dist="${emu(5)}" dir="3542179" algn="ctr" rotWithShape="0"><a:srgbClr val="34202A"><a:alpha val="4500"/></a:srgbClr></a:outerShdw></a:effectLst>` : "";
    return `<p:sp>${nonVisual}<p:spPr>${xfrm}${nativeGeometry(element)}${fill}${line}${shadow}</p:spPr></p:sp>`;
  };
  const bg = backgroundPng ? '<a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="rIdOrganogramBackground"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>' : solid("#ffffff");
  const root = `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;
  zip.file("ppt/slides/slide1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="${DRAWING_NS}" xmlns:r="${REL_NS}" xmlns:p="${PRESENTATION_NS}"><p:cSld name="Organograma"><p:bg><p:bgPr>${bg}<a:effectLst/></p:bgPr></p:bg><p:spTree>${root}${scene.elements.map(shapeXml).join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`);
  const presentation = await zip.file("ppt/presentation.xml")!.async("string");
  zip.file("ppt/presentation.xml", presentation.replace(/<p:sldSz\b[^>]*\/?\s*>/, `<p:sldSz cx="${Math.round(fit.width * 36000)}" cy="${Math.round(fit.height * 36000)}" type="custom"/>`));
  if (backgroundPng) {
    zip.file("ppt/media/organogram-background.png", backgroundPng);
    const rels = await zip.file("ppt/slides/_rels/slide1.xml.rels")!.async("string");
    zip.file("ppt/slides/_rels/slide1.xml.rels", rels.replace("</Relationships>", `<Relationship Id="rIdOrganogramBackground" Type="${REL_NS}/image" Target="../media/organogram-background.png"/></Relationships>`));
    const types = await zip.file("[Content_Types].xml")!.async("string");
    if (!types.includes('Extension="png"')) zip.file("[Content_Types].xml", types.replace("</Types>", '<Default Extension="png" ContentType="image/png"/></Types>'));
  }
  zip.file("docProps/core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Organograma da equipe</dc:title><dc:creator>Gestão de Equipe</dc:creator><dc:description>${page.paper} ${page.orientation}; formas e textos editáveis</dc:description></cp:coreProperties>`);
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", compression: "DEFLATE" });
}

export async function exportOrganogramPowerPoint(scene: OrganogramScene, page: OrganogramPage) {
  const response = await fetch(`${import.meta.env.BASE_URL}organogram-blank.pptx`);
  if (!response.ok) throw new Error("Não foi possível carregar o modelo de exportação do PowerPoint.");
  let background: Uint8Array | undefined;
  if (scene.background === "pattern") {
    const size = paperMillimeters(page);
    const canvas = await svgCanvas(organogramSvg({ ...scene, elements: [] }, page), size.width / 25.4 * ORGANOGRAM_DPI, size.height / 25.4 * ORGANOGRAM_DPI);
    try { background = new Uint8Array(await (await canvasBlob(canvas, "image/png")).arrayBuffer()); }
    finally { canvas.width = canvas.height = 0; }
  }
  return buildOrganogramPowerPoint(scene, page, await response.arrayBuffer(), background);
}

export function downloadOrganogram(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function organogramPrintHtml(scene: OrganogramScene, page: OrganogramPage) {
  const size = paperMillimeters(page);
  const svg = organogramSvg(scene, page);
  const image = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Organograma ${page.paper}</title><style>@page{size:${size.width}mm ${size.height}mm;margin:0}*{box-sizing:border-box}html,body{margin:0;width:${size.width}mm;height:${size.height}mm}body{print-color-adjust:exact;-webkit-print-color-adjust:exact}img{display:block;width:100%;height:100%;object-fit:contain}</style></head><body><img alt="Organograma da equipe" src="${image}"></body></html>`;
}

export async function printOrganogram(scene: OrganogramScene, page: OrganogramPage) {
  const previousFocus = document.activeElement as HTMLElement | null;
  const iframe = document.createElement("iframe");
  iframe.title = "Impressão do organograma";
  iframe.style.cssText = "position:fixed;left:-10000px;top:0;width:1px;height:1px;border:0";
  const cleanup = () => iframe.remove();
  try {
    await new Promise<void>((resolve, reject) => {
      iframe.onload = () => resolve(); iframe.onerror = () => reject(new Error("Não foi possível preparar a impressão."));
      iframe.srcdoc = organogramPrintHtml(scene, page);
      document.body.append(iframe);
    });
    await Promise.all(Array.from(iframe.contentDocument!.images, (image) => image.decode()));
    const printWindow = iframe.contentWindow!;
    printWindow.addEventListener("afterprint", () => { cleanup(); previousFocus?.focus(); }, { once: true });
    printWindow.focus(); printWindow.print();
    previousFocus?.focus();
    setTimeout(cleanup, 60_000);
  } catch (error) { cleanup(); throw error; }
}
