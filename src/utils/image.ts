export interface ProcessedImageResult {
  blob: Blob;
  thumbnailBlob: Blob;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}

function loadImage(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('画像の読み込みに失敗しました。'));
    };
    img.src = url;
  });
}

function resizeToBlob(
  img: HTMLImageElement,
  maxSide: number,
  quality: number
): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(
    1,
    maxSide / Math.max(img.naturalWidth, img.naturalHeight)
  );
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Promise.reject(
      new Error('画像処理用の描画領域を作成できませんでした。')
    );
  }

  ctx.drawImage(img, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('画像の変換に失敗しました。'));
          return;
        }
        resolve({ blob, width, height });
      },
      'image/webp',
      quality
    );
  });
}

/**
 * アップロード画像を表示用WebP（長辺1400px）と一覧用サムネイル（長辺300px）に変換する
 */
export async function processImageFile(
  file: File
): Promise<ProcessedImageResult> {
  const img = await loadImage(file);
  const [main, thumb] = await Promise.all([
    resizeToBlob(img, 1400, 0.85),
    resizeToBlob(img, 300, 0.78),
  ]);

  return {
    blob: main.blob,
    thumbnailBlob: thumb.blob,
    mimeType: main.blob.type || 'image/webp',
    width: main.width,
    height: main.height,
    sizeBytes: main.blob.size + thumb.blob.size,
  };
}
