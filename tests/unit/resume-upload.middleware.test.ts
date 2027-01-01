import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import express, { type RequestHandler } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RESUME_CONFIG, RESUME_UPLOAD_LIMITS } from '../../src/constants/index.js';
import type { IResumeController } from '../../src/controllers/interfaces/resume.controller.interface.js';
import { errorMiddleware } from '../../src/middlewares/error.middleware.js';
import { createResumeRouter } from '../../src/routes/resume.routes.js';
import { createValidPdfFixture } from '../helpers/resume-fixtures.js';

function createTestServer() {
  const controller: IResumeController = {
    getRules: vi.fn(async (_req, res) => {
      res.status(200).json({ success: true });
    }),
    listResumes: vi.fn(async (_req, res) => {
      res.status(200).json({ success: true });
    }),
    uploadResume: vi.fn(async (_req, res) => {
      res.status(201).json({ success: true });
    }),
    replaceResume: vi.fn(async (_req, res) => {
      res.status(200).json({ success: true });
    }),
    activateResume: vi.fn(async (_req, res) => {
      res.status(200).json({ success: true });
    }),
    deleteResume: vi.fn(async (_req, res) => {
      res.status(200).json({ success: true });
    }),
    downloadResume: vi.fn(async (_req, res) => {
      res.status(200).json({ success: true });
    }),
  };

  const guard: RequestHandler = (req, res, next) => {
    const candidateId = req.get('x-test-candidate-id') ?? 'cand-default';
    res.locals.user = {
      id: candidateId,
      name: 'Candidate',
      email: 'cand@example.test',
      role: 'CANDIDATE',
      status: 'ACTIVE',
    };
    next();
  };

  const app = express();
  app.use('/api/v1/resumes', createResumeRouter(controller, guard));
  app.use(errorMiddleware);

  const server = app.listen(0, '127.0.0.1');
  return { server, controller };
}

function makePdfBlob(): Blob {
  const bytes = new Uint8Array(createValidPdfFixture('Sample Resume'));
  return new Blob([bytes], { type: 'application/pdf' });
}

describe('resume upload limits and rate limiting', () => {
  const servers: Array<ReturnType<typeof express> extends never ? never : { close: () => void }> =
    [];

  afterEach(() => {
    for (const s of servers.splice(0)) {
      s.close();
    }
  });

  async function start() {
    const { server, controller } = createTestServer();
    servers.push(server);
    await once(server, 'listening');
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Missing server address');
    }
    return { baseUrl: `http://127.0.0.1:${addr.port}/api/v1/resumes`, controller };
  }

  it('rejects extra multipart text fields before reaching the controller', async () => {
    const { baseUrl, controller } = await start();
    const form = new FormData();
    form.append('extraField', 'spam');
    form.append('file', makePdfBlob(), 'resume.pdf');

    const res = await fetch(baseUrl, { method: 'POST', body: form });
    expect(res.status).toBe(400);
    expect(controller.uploadResume).not.toHaveBeenCalled();
  });

  it('rejects multiple file parts before reaching the controller', async () => {
    const { baseUrl, controller } = await start();
    const form = new FormData();
    form.append('file', makePdfBlob(), 'resume-1.pdf');
    form.append('file', makePdfBlob(), 'resume-2.pdf');

    const res = await fetch(baseUrl, { method: 'POST', body: form });
    expect(res.status).toBe(400);
    expect(controller.uploadResume).not.toHaveBeenCalled();
  });

  it('rejects unsupported file type in multer fileFilter before buffering', async () => {
    const { baseUrl, controller } = await start();
    const form = new FormData();
    form.append('file', new Blob(['binary'], { type: 'application/octet-stream' }), 'malware.exe');

    const res = await fetch(baseUrl, { method: 'POST', body: form });
    expect(res.status).toBe(400);
    expect(controller.uploadResume).not.toHaveBeenCalled();
  });

  it('rejects oversized files exceeding MAX_SIZE_BYTES', async () => {
    const { baseUrl, controller } = await start();
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(RESUME_CONFIG.MAX_SIZE_BYTES + 1)], { type: 'application/pdf' }),
      'big.pdf',
    );

    const res = await fetch(baseUrl, { method: 'POST', body: form });
    expect(res.status).toBe(400);
    expect(controller.uploadResume).not.toHaveBeenCalled();
  });

  it('enforces upload-specific per-candidate rate limiting without blocking GET routes', async () => {
    const { baseUrl, controller } = await start();
    const candA = randomUUID();
    const candB = randomUUID();
    const resumeId = randomUUID();

    for (let i = 0; i < RESUME_UPLOAD_LIMITS.PER_CANDIDATE; i += 1) {
      const form = new FormData();
      form.append('file', makePdfBlob(), `cv-${i}.pdf`);
      const targetUrl = i === 0 ? `${baseUrl}/${resumeId}` : baseUrl;
      const method = i === 0 ? 'PUT' : 'POST';
      const res = await fetch(targetUrl, {
        method,
        headers: { 'x-test-candidate-id': candA },
        body: form,
      });
      expect(res.status).toBe(i === 0 ? 200 : 201);
    }

    // Next upload from candidate A is rate-limited with 429 and RateLimit header
    const blockedForm = new FormData();
    blockedForm.append('file', makePdfBlob(), 'over-limit.pdf');
    const blockedRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'x-test-candidate-id': candA },
      body: blockedForm,
    });
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get('ratelimit')).toBeTruthy();

    // Non-upload GET endpoints remain unaffected for candidate A
    const listRes = await fetch(baseUrl, { headers: { 'x-test-candidate-id': candA } });
    expect(listRes.status).toBe(200);
    const rulesRes = await fetch(`${baseUrl}/rules`, {
      headers: { 'x-test-candidate-id': candA },
    });
    expect(rulesRes.status).toBe(200);

    // Candidate B has an independent upload quota
    const candBForm = new FormData();
    candBForm.append('file', makePdfBlob(), 'cand-b.pdf');
    const candBRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'x-test-candidate-id': candB },
      body: candBForm,
    });
    expect(candBRes.status).toBe(201);
    expect(controller.uploadResume).toHaveBeenCalledTimes(RESUME_UPLOAD_LIMITS.PER_CANDIDATE);
  });
});
