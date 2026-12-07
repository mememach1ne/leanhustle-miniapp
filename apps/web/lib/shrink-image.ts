/**
 * Shrinks a photo in the browser before upload: longest side ≤ `max` px,
 * JPEG — a 4 MB phone photo becomes ~100–200 KB, enough for recognition.
 */
export async function shrinkImage(file: File, max = 1024, quality = 0.82): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Не получилось открыть фото'));
      image.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Не получилось обработать фото');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    // nginx takes up to 1 MB per request — keep the photo well under it.
    let q = quality;
    let data = canvas.toDataURL('image/jpeg', q);
    while (data.length > 700_000 && q > 0.4) {
      q -= 0.15;
      data = canvas.toDataURL('image/jpeg', q);
    }
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}
