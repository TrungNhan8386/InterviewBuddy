import { beforeEach, test, expect, vi } from 'vitest';
const parser = vi.hoisted(() => ({ text: 'x'.repeat(60), fail: false, destroyed: vi.fn() }));
vi.mock('pdf-parse', () => ({ PDFParse: class {
  async getText() { if (parser.fail) throw new Error('encrypted PDF'); return { text: parser.text, total: 2 }; }
  async destroy() { parser.destroyed(); }
} }));
import { POST } from '../../../app/api/extract-cv/route';
import { CV_MAX_FILE_BYTES } from '../../../lib/analysis/types';
const request = (size: number) => {
  const form = new FormData();
  form.append('file', new File([new Uint8Array(size)], 'cv.pdf', { type: 'application/pdf' }));
  return new Request('http://localhost/api/extract-cv', { method: 'POST', body: form });
};
beforeEach(() => { parser.text = 'x'.repeat(60); parser.fail = false; vi.clearAllMocks(); });
for (const delta of [-1, 0, 1]) {
  test(`PDF size boundary 5 MB ${delta >= 0 ? '+' : ''}${delta} bytes`, async () => {
    expect((await POST(request(CV_MAX_FILE_BYTES + delta))).status).toBe(delta > 0 ? 400 : 200);
    expect(parser.destroyed).toHaveBeenCalledTimes(delta > 0 ? 0 : 1);
  });
}
for (const length of [49, 50, 19999, 20000, 20001]) {
  test(`PDF extracted text boundary ${length}`, async () => {
    parser.text = 'x'.repeat(length);
    const result = await (await POST(request(50))).json();
    expect(result.noText).toBe(length < 50);
    expect(result.truncated).toBe(length > 20000);
    expect(result.text).toHaveLength(length < 50 ? 0 : Math.min(length, 20000));
    expect(result.pages).toBe(2);
  });
}
test('encrypted or broken parser results are reported as a readable file error', async () => {
  parser.fail = true;
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    const result = await POST(request(50));
    expect(result.status).toBe(400);
    expect((await result.json()).error.code).toBe('BAD_FILE');
    expect(parser.destroyed).toHaveBeenCalledOnce();
  } finally { log.mockRestore(); }
});
