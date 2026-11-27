/**
 * Renders a DOM node to a PNG and shares it (Web Share with files) or falls
 * back to a download. Same approach as ShareCard. Returns "shared" | "downloaded".
 * Throws on render failure; user cancelling the share sheet resolves "cancelled".
 */
export async function shareNodeAsPng(node, { filename, title }) {
  const htmlToImage = await import("html-to-image");
  const blob = await htmlToImage.toBlob(node, { cacheBust: true, pixelRatio: 2.5 });
  if (!blob) throw new Error("render failed");
  const file = new File([blob], filename, { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (err) {
      if (err?.name === "AbortError") return "cancelled";
      throw err;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = filename;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}
