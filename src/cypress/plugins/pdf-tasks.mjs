// cy.task('pdf:text', base64) – the text of a PDF, read with pdf-parse (UC-14 tests, SCRUM-289). Owner: Tài.
import { PDFParse } from 'pdf-parse';

export function pdfTasks() {
  return {
    async 'pdf:text'(base64) {
      const parser = new PDFParse({ data: new Uint8Array(Buffer.from(String(base64), 'base64')) });
      try {
        const result = await parser.getText();
        return result.text;
      } finally {
        await parser.destroy();
      }
    },
  };
}
