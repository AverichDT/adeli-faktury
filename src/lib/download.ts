/** Triggers a browser download for a blob. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export interface SequentialDownloadOptions {
  /** Delay between individual file downloads so the browser can process them. */
  delayMs?: number;
  onProgress?: (current: number, total: number) => void;
}

/**
 * Generates and downloads several files one after another. Browsers may ask
 * for permission to download multiple files the first time.
 */
export async function downloadSequentially(
  count: number,
  getNext: (index: number) => Promise<{ blob: Blob; fileName: string }>,
  options: SequentialDownloadOptions = {},
): Promise<void> {
  const delayMs = options.delayMs ?? 250;
  for (let index = 0; index < count; index += 1) {
    options.onProgress?.(index + 1, count);
    const { blob, fileName } = await getNext(index);
    downloadBlob(blob, fileName);
    if (index < count - 1) await wait(delayMs);
  }
}
