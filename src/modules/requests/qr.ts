// Save or print the portal's QR code, which is drawn on screen as SVG.
const dataUrl = (svg: SVGElement) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;

export function downloadQr(svg: SVGElement | null | undefined, fileName: string) {
  if (!svg) return;
  const image = new Image();
  image.onload = () => {
    const size = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    // A white quiet zone, so the code still scans on a dark page or label.
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(image, 64, 64, size - 128, size - 128);
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = fileName;
    link.click();
  };
  image.src = dataUrl(svg);
}

export function printQr(svg: SVGElement | null | undefined, title: string, url: string) {
  const page = svg && window.open("", "_blank");
  if (!page) return;
  // Built with DOM calls: the portal title is user text and must not be parsed as HTML.
  const doc = page.document;
  doc.title = title;
  doc.body.style.cssText = "text-align:center;font-family:sans-serif;margin:48px";
  const heading = doc.createElement("h1");
  heading.textContent = title;
  const image = doc.createElement("img");
  image.width = image.height = 360;
  image.alt = url;
  const address = doc.createElement("p");
  address.textContent = url;
  doc.body.append(heading, image, address);
  image.onload = () => {
    page.focus();
    page.print();
  };
  image.src = dataUrl(svg);
}
