import { Font } from '@react-pdf/renderer';
import regularFont from '../assets/fonts/SourceSans3-Regular.ttf?url';
import semiBoldFont from '../assets/fonts/SourceSans3-SemiBold.ttf?url';
import boldFont from '../assets/fonts/SourceSans3-Bold.ttf?url';
import { PDF_FONT_FAMILY } from './pdfTheme';

let registered = false;

/** Registers the bundled Latin Extended font once, for browser-side PDF generation. */
export function registerPdfFonts(): void {
  if (registered) return;
  registered = true;
  Font.register({
    family: PDF_FONT_FAMILY,
    fonts: [
      { src: regularFont, fontWeight: 400 },
      { src: semiBoldFont, fontWeight: 600 },
      { src: boldFont, fontWeight: 700 },
    ],
  });
  // Disable automatic hyphenation: Czech words are not covered by react-pdf's patterns.
  Font.registerHyphenationCallback((word) => [word]);
}
