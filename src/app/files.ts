// Dokumente vorbereiten: Fotos werden verkleinert (max. 2200 px, JPEG), damit der Speicher und die
// Austauschdatei handlich bleiben. PDFs bleiben unverändert. Alles geschieht auf dem iPhone.
export const MAX_BYTES = 25 * 1024 * 1024;

export async function prepareFile(file: File): Promise<{ bytes: Uint8Array; mime: string }> {
  if (file.type.startsWith('image/') || /\.(heic|heif|jpe?g|png)$/i.test(file.name)) {
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
      const w = Math.round(bmp.width * scale), hgt = Math.round(bmp.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = hgt;
      canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, hgt);
      bmp.close?.();
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
      if (blob) return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: 'image/jpeg' };
    } catch { /* Original speichern */ }
  }
  return { bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : 'application/octet-stream') };
}

export function formatSize(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export const extensionFor = (mime: string) => (mime === 'application/pdf' ? 'pdf' : mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'bin');
