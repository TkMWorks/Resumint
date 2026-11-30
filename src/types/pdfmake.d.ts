// Minimal typings for pdfmake 0.3 (the bundled/DefinitelyTyped ones lag the release).
declare module 'pdfmake' {
  interface PdfOutput {
    getBuffer(): Promise<Uint8Array>;
    getBlob?(): Promise<Blob>;
    write(path: string): Promise<void>;
  }
  interface PdfMake {
    setFonts(fonts: Record<string, Record<string, string>>): void;
    addFonts(fonts: Record<string, Record<string, string>>): void;
    addVirtualFileSystem(vfs: Record<string, string>): void;
    setUrlAccessPolicy(cb: (url: string) => boolean): void;
    setLocalAccessPolicy(cb: (path: string) => boolean): void;
    createPdf(doc: Record<string, unknown>): PdfOutput;
  }
  const pdfmake: PdfMake;
  export default pdfmake;
}
declare module 'pdfmake/build/pdfmake' {
  import pdfmake from 'pdfmake';
  export default pdfmake;
}
