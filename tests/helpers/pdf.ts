import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface ExtractedPdf {
  text: string;
  pages: string[];
  numPages: number;
}

/** Extracts selectable text from a PDF with pdf.js. Used by PDF and E2E tests. */
export async function extractPdfText(bytes: Uint8Array): Promise<ExtractedPdf> {
  const loadingTask = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  try {
    const document = await loadingTask.promise;
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ');
      pages.push(pageText);
      page.cleanup();
    }
    return { text: pages.join('\n'), pages, numPages: document.numPages };
  } finally {
    await loadingTask.destroy();
  }
}
