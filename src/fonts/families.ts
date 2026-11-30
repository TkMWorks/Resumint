/**
 * Font files (Inter, SIL Open Font License) keyed by pdfmake family.
 * Browser: fetched lazily from the hashed asset URLs (src/pdf.ts).
 * Node:    read straight from disk (scripts/render-sample.ts, tests).
 */
export const FONT_FILES = {
  Inter: {
    normal: 'Inter_400Regular.ttf',
    bold: 'Inter_600SemiBold.ttf',
    italics: 'Inter_400Regular_Italic.ttf',
    bolditalics: 'Inter_600SemiBold_Italic.ttf',
  },
  InterHeading: {
    normal: 'Inter_700Bold.ttf',
    bold: 'Inter_700Bold.ttf',
    italics: 'Inter_700Bold.ttf',
    bolditalics: 'Inter_700Bold.ttf',
  },
} as const;
