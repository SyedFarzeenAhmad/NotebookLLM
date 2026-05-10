declare module "pdf-parse/lib/pdf-parse.js" {
  interface PDFInfo {
    text: string;
    numpages: number;
    numrender: number;
    info: Record<string, unknown>;
    metadata: unknown;
    version: string;
  }
  function pdf(dataBuffer: Buffer): Promise<PDFInfo>;
  export default pdf;
}
