declare module "mammoth/mammoth.browser" {
  export function convertToHtml(input: { arrayBuffer: ArrayBuffer }): Promise<{
    value: string
    messages: ReadonlyArray<{ type: string; message: string }>
  }>
  const mammoth: {
    convertToHtml: typeof convertToHtml
  }
  export default mammoth
}

declare module "pdfjs-dist/build/pdf.worker.min.mjs?url" {
  const src: string
  export default src
}
