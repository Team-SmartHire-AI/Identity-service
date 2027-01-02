import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../../src/app';
import { API_ROUTES as routes, RESUME_CONFIG } from '../../src/constants/index';
import { createContainer } from '../../src/container';
import type { IResumeEventPublisher } from '../../src/services/interfaces/resume-event-publisher.interface';
import { LocalFileStorageService } from '../../src/services/local-file-storage.service';
import { InMemoryRefreshTokenRepository } from '../repositories/in-memory-refresh-token.repository';
import { InMemoryResumeRepository } from '../repositories/in-memory-resume.repository';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository';
import { createValidDocxFixture, createValidPdfFixture } from '../helpers/resume-fixtures';

const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function pdfBuffer(label = 'cv'): Buffer {
  return createValidPdfFixture(label);
}

function docxBuffer(label = 'cv'): Buffer {
  return createValidDocxFixture(label);
}

test('resume workflow enforces validation, max 5 limit, atomic replace, headers, and candidate isolation', async ({
  request,
}) => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'smarthire-resume-test-'));
  const users = new InMemoryUserRepository();
  const refreshTokens = new InMemoryRefreshTokenRepository(users);
  const resumeRepo = new InMemoryResumeRepository();
  const uploadedEvents: string[] = [];
  const replacedEvents: string[] = [];

  const resumeEventPublisher: IResumeEventPublisher = {
    publishResumeUploaded: async (payload) => {
      uploadedEvents.push(payload.resumeId);
    },
    publishResumeReplaced: async (payload) => {
      replacedEvents.push(payload.resumeId);
    },
  };

  const container = createContainer({
    userRepository: users,
    candidateAccountRepository: { findByUserId: (id) => users.findById(id) },
    refreshTokenRepository: refreshTokens,
    resumeRepository: resumeRepo,
    fileStorageService: new LocalFileStorageService(tempDir),
    resumeEventPublisher,
  });

  const passwordHash = await container.passwordHasher.hash('Candidate@123');
  await users.createUser({
    name: 'Candidate A',
    email: 'cand-a@example.test',
    password: passwordHash,
    role: 'CANDIDATE',
    status: 'ACTIVE',
  });
  await users.createUser({
    name: 'Candidate B',
    email: 'cand-b@example.test',
    password: passwordHash,
    role: 'CANDIDATE',
    status: 'ACTIVE',
  });
  await users.createUser({
    name: 'Recruiter User',
    email: 'recruiter@example.test',
    password: passwordHash,
    role: 'RECRUITER',
    status: 'ACTIVE',
  });

  const server = createApp(container).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Missing server address');
    }

    const api = `http://127.0.0.1:${address.port}${routes.API_V1_PREFIX}`;
    const resumesUrl = `${api}${routes.RESUMES_PREFIX}`;

    const login = async (email: string) => {
      const res = await request.post(`${api}${routes.AUTH_PREFIX}${routes.AUTH_LOGIN}`, {
        data: { email, password: 'Candidate@123' },
      });
      expect(res.status()).toBe(200);
      return (await res.json()).data.accessToken as string;
    };

    const tokenA = await login('cand-a@example.test');
    const tokenB = await login('cand-b@example.test');
    const recruiterToken = await login('recruiter@example.test');
    const authA = { Authorization: `Bearer ${tokenA}` };
    const authB = { Authorization: `Bearer ${tokenB}` };

    // 1. Auth & origin guards: untrusted origin -> 403, unauthenticated -> 401, non-candidate -> 403
    expect(
      (
        await request.get(resumesUrl, {
          headers: { ...authA, Origin: 'https://untrusted.example' },
        })
      ).status(),
    ).toBe(403);
    expect((await request.get(resumesUrl)).status()).toBe(401);
    expect(
      (
        await request.get(resumesUrl, { headers: { Authorization: `Bearer ${recruiterToken}` } })
      ).status(),
    ).toBe(403);

    // 2. Upload rules before selection
    const rulesRes = await request.get(`${resumesUrl}${routes.RESUME_RULES}`, { headers: authA });
    expect(rulesRes.status()).toBe(200);
    expect((await rulesRes.json()).data.rules).toEqual({
      acceptedFormats: ['.pdf', '.docx'],
      acceptedMimeTypes: [PDF_MIME, DOCX_MIME],
      maxSizeBytes: RESUME_CONFIG.MAX_SIZE_BYTES,
      maxResumesPerUser: 5,
    });

    // 3. Invalid uploads return 400 (empty, spoofed PDF, oversized)
    const emptyRes = await request.post(resumesUrl, {
      headers: authA,
      multipart: { file: { name: 'empty.pdf', mimeType: PDF_MIME, buffer: Buffer.alloc(0) } },
    });
    expect(emptyRes.status()).toBe(400);

    const fakePdfRes = await request.post(resumesUrl, {
      headers: authA,
      multipart: {
        file: {
          name: 'fake.pdf',
          mimeType: PDF_MIME,
          buffer: Buffer.from('%PDF-1.7 fake header only'),
        },
      },
    });
    expect(fakePdfRes.status()).toBe(400);

    const fakeDocxRes = await request.post(resumesUrl, {
      headers: authA,
      multipart: {
        file: {
          name: 'fake.docx',
          mimeType: DOCX_MIME,
          buffer: Buffer.concat([
            Buffer.from([0x50, 0x4b, 0x03, 0x04]),
            Buffer.from('[Content_Types].xml word/document.xml'),
          ]),
        },
      },
    });
    expect(fakeDocxRes.status()).toBe(400);

    const oversizedRes = await request.post(resumesUrl, {
      headers: authA,
      multipart: {
        file: {
          name: 'big.pdf',
          mimeType: PDF_MIME,
          buffer: Buffer.alloc(RESUME_CONFIG.MAX_SIZE_BYTES + 1, 0x25),
        },
      },
    });
    expect(oversizedRes.status()).toBe(400);

    // 4. Upload valid PDF -> 201, current, hides internal fields, emits event
    const uploadRes = await request.post(resumesUrl, {
      headers: authA,
      multipart: { file: { name: 'first-cv.pdf', mimeType: PDF_MIME, buffer: pdfBuffer('1') } },
    });
    expect(uploadRes.status()).toBe(201);
    const first = (await uploadRes.json()).data.resume;
    expect(first.fileName).toBe('first-cv.pdf');
    expect(first.isCurrent).toBe(true);
    expect(first.fileUrl).toBeUndefined();
    expect(first.checksumSha256).toBeUndefined();
    expect(uploadedEvents).toContain(first.id);

    // 5. Failed replacement keeps the previous resume current
    const badReplaceRes = await request.put(`${resumesUrl}/${first.id}`, {
      headers: authA,
      multipart: {
        file: { name: 'bad.pdf', mimeType: PDF_MIME, buffer: Buffer.from('corrupt') },
      },
    });
    expect(badReplaceRes.status()).toBe(400);
    const afterBadReplace = await (await request.get(resumesUrl, { headers: authA })).json();
    expect(afterBadReplace.data.currentResume.id).toBe(first.id);

    // 6. Valid replacement switches current resume to new DOCX and emits replaced event
    const replaceRes = await request.put(`${resumesUrl}/${first.id}`, {
      headers: authA,
      multipart: { file: { name: 'updated.docx', mimeType: DOCX_MIME, buffer: docxBuffer('2') } },
    });
    expect(replaceRes.status()).toBe(200);
    const replaced = (await replaceRes.json()).data.resume;
    expect(replaced.fileName).toBe('updated.docx');
    expect(replaced.isCurrent).toBe(true);
    expect(replacedEvents).toContain(replaced.id);

    // 7. Download returns secure headers
    const downloadRes = await request.get(`${resumesUrl}/${replaced.id}/download`, {
      headers: authA,
    });
    expect(downloadRes.status()).toBe(200);
    expect(downloadRes.headers()['content-disposition']).toMatch(
      /attachment;\s*filename="?updated\.docx"?/,
    );
    expect(downloadRes.headers()['x-content-type-options']).toBe('nosniff');
    expect(downloadRes.headers()['cache-control']).toContain('no-store');

    // 8. Candidate B cannot access, replace, activate, download, or delete Candidate A's resume
    expect(
      (await request.get(`${resumesUrl}/${replaced.id}/download`, { headers: authB })).status(),
    ).toBe(404);
    expect(
      (
        await request.put(`${resumesUrl}/${replaced.id}`, {
          headers: authB,
          multipart: { file: { name: 'steal.pdf', mimeType: PDF_MIME, buffer: pdfBuffer('x') } },
        })
      ).status(),
    ).toBe(404);
    expect(
      (await request.patch(`${resumesUrl}/${replaced.id}/activate`, { headers: authB })).status(),
    ).toBe(404);
    expect(
      (await request.delete(`${resumesUrl}/${replaced.id}`, { headers: authB })).status(),
    ).toBe(404);

    // 9. Max 5 resumes limit enforced (already have 1, add 4 more, 6th fails with 409)
    let secondId = '';
    for (let i = 2; i <= 5; i += 1) {
      const res = await request.post(resumesUrl, {
        headers: authA,
        multipart: {
          file: { name: `cv-${i}.pdf`, mimeType: PDF_MIME, buffer: pdfBuffer(String(i)) },
        },
      });
      expect(res.status()).toBe(201);
      if (i === 2) {
        secondId = (await res.json()).data.resume.id as string;
      }
    }
    const sixthRes = await request.post(resumesUrl, {
      headers: authA,
      multipart: { file: { name: 'cv-6.pdf', mimeType: PDF_MIME, buffer: pdfBuffer('6') } },
    });
    expect(sixthRes.status()).toBe(409);

    // 10. Activate an earlier resume, replace an inactive resume (preserves isCurrent=false),
    // delete an inactive resume, then delete the active resume
    const activateRes = await request.patch(`${resumesUrl}/${secondId}/activate`, {
      headers: authA,
    });
    expect(activateRes.status()).toBe(200);
    expect((await activateRes.json()).data.resume.isCurrent).toBe(true);

    const replaceInactiveRes = await request.put(`${resumesUrl}/${replaced.id}`, {
      headers: authA,
      multipart: {
        file: { name: 'secondary-v2.docx', mimeType: DOCX_MIME, buffer: docxBuffer('sec-v2') },
      },
    });
    expect(replaceInactiveRes.status()).toBe(200);
    const replacedInactive = (await replaceInactiveRes.json()).data.resume;
    expect(replacedInactive.isCurrent).toBe(false);
    const afterInactiveReplace = await (await request.get(resumesUrl, { headers: authA })).json();
    expect(afterInactiveReplace.data.currentResume.id).toBe(secondId);

    // Deleting an inactive resume keeps the active resume unchanged
    const deleteInactiveRes = await request.delete(`${resumesUrl}/${replacedInactive.id}`, {
      headers: authA,
    });
    expect(deleteInactiveRes.status()).toBe(200);
    const afterInactiveDelete = await (await request.get(resumesUrl, { headers: authA })).json();
    expect(afterInactiveDelete.data.totalCount).toBe(4);
    expect(afterInactiveDelete.data.currentResume.id).toBe(secondId);

    // Deleting the active resume promotes another remaining resume automatically
    const deleteActiveRes = await request.delete(`${resumesUrl}/${secondId}`, { headers: authA });
    expect(deleteActiveRes.status()).toBe(200);
    const finalList = await (await request.get(resumesUrl, { headers: authA })).json();
    expect(finalList.data.totalCount).toBe(3);
    expect(finalList.data.currentResume).not.toBeNull();
    expect(finalList.data.currentResume.id).not.toBe(secondId);
    expect(
      finalList.data.resumes.filter((item: { isCurrent: boolean }) => item.isCurrent),
    ).toHaveLength(1);
  } finally {
    server.close();
    await rm(tempDir, { recursive: true, force: true });
  }
});
