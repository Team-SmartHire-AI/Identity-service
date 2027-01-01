import { once } from 'node:events';
import { Readable } from 'node:stream';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResumeController } from '../../src/controllers/resume.controller.js';
import type { ResumeDto } from '../../src/dtos/resume.dto.js';
import { errorMiddleware } from '../../src/middlewares/error.middleware.js';
import type { IResumeService } from '../../src/services/interfaces/resume.service.interface.js';
import { createValidPdfFixture } from '../helpers/resume-fixtures.js';

function makeResumeDto(overrides: Partial<ResumeDto> = {}): ResumeDto {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    fileName: 'resume.pdf',
    fileSize: 1024,
    mimeType: 'application/pdf',
    isCurrent: true,
    scanStatus: 'CLEAN',
    uploadedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function createHarness(getResumeForDownload: IResumeService['getResumeForDownload']) {
  const service = {
    getResumeForDownload: vi.fn(getResumeForDownload),
  } as unknown as IResumeService;
  const controller = new ResumeController(service);

  const app = express();
  app.use((_req, res, next) => {
    res.locals.user = {
      id: '00000000-0000-4000-8000-000000000099',
      name: 'Candidate',
      email: 'cand@example.test',
      role: 'CANDIDATE',
      status: 'ACTIVE',
    };
    next();
  });
  app.get('/api/v1/resumes/:resumeId/download', controller.downloadResume);
  app.use(errorMiddleware);

  const server = app.listen(0, '127.0.0.1');
  return { server, service };
}

describe('ResumeController.downloadResume', () => {
  const servers: Array<{ close: () => void }> = [];

  afterEach(() => {
    for (const s of servers.splice(0)) {
      s.close();
    }
  });

  async function start(getResumeForDownload: IResumeService['getResumeForDownload']) {
    const { server, service } = createHarness(getResumeForDownload);
    servers.push(server);
    await once(server, 'listening');
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Missing server address');
    }
    return {
      url: `http://127.0.0.1:${addr.port}/api/v1/resumes/00000000-0000-4000-8000-000000000001/download`,
      service,
    };
  }

  it('streams a valid PDF with security headers', async () => {
    const pdf = createValidPdfFixture('Download Test');
    const { url } = await start(async () => ({
      resume: makeResumeDto({ fileSize: pdf.length }),
      stream: Readable.from(pdf),
    }));

    const res = await fetch(url);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="?resume\.pdf"?$/,
    );
    const body = Buffer.from(await res.arrayBuffer());
    expect(body.equals(pdf)).toBe(true);
  });

  it.each(['résumé—2027.pdf', '履歴書.pdf', 'محمد-resume.pdf'])(
    'formats Unicode filename safely using RFC 5987 Content-Disposition: %s',
    async (fileName) => {
      const pdf = createValidPdfFixture('Unicode Test');
      const { url } = await start(async () => ({
        resume: makeResumeDto({ fileName, fileSize: pdf.length }),
        stream: Readable.from(pdf),
      }));

      const res = await fetch(url);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/pdf');
      const disposition = res.headers.get('content-disposition') ?? '';
      expect(disposition).toContain('attachment;');
      expect(disposition).toContain("filename*=UTF-8''");
      expect(disposition).toContain(encodeURIComponent(fileName));
      expect(Buffer.from(await res.arrayBuffer()).equals(pdf)).toBe(true);
    },
  );

  it('returns 404 when the read stream fails with ENOENT before headers are sent', async () => {
    const { url } = await start(async () => {
      const stream = new Readable({
        read() {
          const err = Object.assign(new Error('File removed concurrently'), { code: 'ENOENT' });
          this.destroy(err);
        },
      });
      return { resume: makeResumeDto(), stream };
    });

    const res = await fetch(url);
    expect(res.status).toBe(404);
    expect((await res.json()).success).toBe(false);
  });

  it('returns 500 when the read stream fails with a storage error before headers are sent', async () => {
    const { url } = await start(async () => {
      const stream = new Readable({
        read() {
          const err = Object.assign(new Error('Disk I/O failure'), { code: 'EIO' });
          this.destroy(err);
        },
      });
      return { resume: makeResumeDto(), stream };
    });

    const res = await fetch(url);
    expect(res.status).toBe(500);
    expect((await res.json()).success).toBe(false);
  });

  it('destroys the response cleanly when the stream fails after headers are sent', async () => {
    const { url } = await start(async () => {
      let pushed = false;
      const stream = new Readable({
        read() {
          if (!pushed) {
            pushed = true;
            this.push(Buffer.from('%PDF-1.4\npartial'));
            return;
          }
          setTimeout(() => {
            this.destroy(Object.assign(new Error('Read aborted'), { code: 'EIO' }));
          }, 10);
        },
      });
      return { resume: makeResumeDto(), stream };
    });

    await expect(fetch(url).then((res) => res.arrayBuffer())).rejects.toThrow();
  });

  it('destroys the source stream cleanly when the client disconnects mid-download', async () => {
    let sourceDestroyed = false;
    let firstChunkSent!: () => void;
    const chunkPromise = new Promise<void>((resolve) => {
      firstChunkSent = resolve;
    });

    const { url } = await start(async () => {
      const stream = new Readable({
        read() {
          this.push(Buffer.alloc(16 * 1024, 0x41));
          firstChunkSent();
        },
        destroy(err, cb) {
          sourceDestroyed = true;
          cb(err);
        },
      });
      return { resume: makeResumeDto(), stream };
    });

    const abortController = new AbortController();
    const fetchPromise = fetch(url, { signal: abortController.signal }).catch(() => undefined);
    await chunkPromise;
    abortController.abort();
    await fetchPromise;

    await vi.waitFor(() => {
      expect(sourceDestroyed).toBe(true);
    });
  });
});
