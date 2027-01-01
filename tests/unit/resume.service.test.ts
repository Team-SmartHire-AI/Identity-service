import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { RESUME_CONFIG } from '../../src/constants/index';
import type { UploadedResumeFile } from '../../src/dtos/resume.dto';
import type { IFileStorageService } from '../../src/services/interfaces/file-storage.interface';
import type { IResumeEventPublisher } from '../../src/services/interfaces/resume-event-publisher.interface';
import { ResumeService } from '../../src/services/resume.service';
import { InMemoryResumeRepository } from '../repositories/in-memory-resume.repository';
import { createValidDocxFixture, createValidPdfFixture } from '../helpers/resume-fixtures';

const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function makePdf(fileName = 'resume.pdf', content = 'sample resume'): UploadedResumeFile {
  const buffer = createValidPdfFixture(content);
  return { fileName, mimeType: PDF_MIME, fileSize: buffer.length, buffer };
}

function makeDocx(fileName = 'resume.docx', content = 'sample resume'): UploadedResumeFile {
  const buffer = createValidDocxFixture(content);
  return { fileName, mimeType: DOCX_MIME, fileSize: buffer.length, buffer };
}

function createHarness() {
  const repo = new InMemoryResumeRepository();
  const files = new Map<string, Buffer>();

  const storage: IFileStorageService = {
    save: vi.fn(async (key, content) => {
      files.set(key, content);
    }),
    delete: vi.fn(async (key) => {
      files.delete(key);
    }),
    getReadStream: vi.fn(async (key) => {
      const content = files.get(key);
      if (!content) {
        throw new Error('File not found');
      }
      return Readable.from(content);
    }),
  };

  const publisher: IResumeEventPublisher = {
    publishResumeUploaded: vi.fn(async () => undefined),
    publishResumeReplaced: vi.fn(async () => undefined),
  };

  const service = new ResumeService(repo, storage, publisher);
  return { repo, files, storage, publisher, service };
}

describe('ResumeService', () => {
  it('returns upload rules before file selection', () => {
    const { service } = createHarness();
    expect(service.getRules()).toEqual({
      acceptedFormats: ['.pdf', '.docx'],
      acceptedMimeTypes: [PDF_MIME, DOCX_MIME],
      maxSizeBytes: RESUME_CONFIG.MAX_SIZE_BYTES,
      maxResumesPerUser: RESUME_CONFIG.MAX_RESUMES_PER_USER,
    });
  });

  it('uploads a valid PDF, hides internal fields, and publishes upload event', async () => {
    const { service, files, publisher } = createHarness();
    const candidateId = randomUUID();

    const uploaded = await service.uploadResume(candidateId, makePdf('../cv.pdf'));

    expect(uploaded.fileName).toBe('cv.pdf');
    expect(uploaded.isCurrent).toBe(true);
    expect(uploaded.scanStatus).toBe('PENDING');
    expect('fileUrl' in uploaded).toBe(false);
    expect('checksumSha256' in uploaded).toBe(false);
    expect(files.size).toBe(1);
    expect(publisher.publishResumeUploaded).toHaveBeenCalledOnce();
  });

  it('rejects empty, oversized, and spoofed files without saving to storage', async () => {
    const { service, files } = createHarness();
    const candidateId = randomUUID();

    await expect(
      service.uploadResume(candidateId, {
        fileName: 'empty.pdf',
        mimeType: PDF_MIME,
        fileSize: 0,
        buffer: Buffer.alloc(0),
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    const oversized = Buffer.alloc(RESUME_CONFIG.MAX_SIZE_BYTES + 1, 0x25);
    await expect(
      service.uploadResume(candidateId, {
        fileName: 'huge.pdf',
        mimeType: PDF_MIME,
        fileSize: oversized.length,
        buffer: oversized,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    const fakePdf = Buffer.from('%PDF-1.7 fake content without structure');
    await expect(
      service.uploadResume(candidateId, {
        fileName: 'fake.pdf',
        mimeType: PDF_MIME,
        fileSize: fakePdf.length,
        buffer: fakePdf,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    const fakeDocx = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('[Content_Types].xml word/document.xml'),
    ]);
    await expect(
      service.uploadResume(candidateId, {
        fileName: 'fake.docx',
        mimeType: DOCX_MIME,
        fileSize: fakeDocx.length,
        buffer: fakeDocx,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(files.size).toBe(0);
  });

  it('enforces max 5 resumes per candidate and cleans up rejected file', async () => {
    const { service, files } = createHarness();
    const candidateId = randomUUID();

    for (let i = 1; i <= 5; i += 1) {
      await service.uploadResume(candidateId, makePdf(`cv-${i}.pdf`, `content-${i}`));
    }

    await expect(service.uploadResume(candidateId, makePdf('cv-6.pdf'))).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(files.size).toBe(5);
  });

  it('replaces a resume atomically and cleans up the new file if DB replacement fails', async () => {
    const { service, repo, files, publisher } = createHarness();
    const candidateId = randomUUID();

    const first = await service.uploadResume(candidateId, makePdf('first.pdf'));

    // Simulate DB error during replace: old resume must stay current and new file removed
    vi.spyOn(repo, 'replaceAtomic').mockRejectedValueOnce(new Error('DB failure'));
    await expect(service.replaceResume(candidateId, first.id, makeDocx('v2.docx'))).rejects.toThrow(
      'DB failure',
    );
    expect(files.size).toBe(1);
    expect((await service.listResumes(candidateId)).currentResume?.id).toBe(first.id);

    // Valid replace of active resume keeps it current, deletes old file, and publishes replaced event
    const replaced = await service.replaceResume(candidateId, first.id, makeDocx('v2.docx'));
    expect(replaced.fileName).toBe('v2.docx');
    expect(replaced.isCurrent).toBe(true);
    expect(files.size).toBe(1);
    expect(publisher.publishResumeReplaced).toHaveBeenCalledOnce();
  });

  it('preserves isCurrent=false when replacing an inactive resume', async () => {
    const { service } = createHarness();
    const candidateId = randomUUID();

    const inactive = await service.uploadResume(candidateId, makePdf('old.pdf', '1'));
    const active = await service.uploadResume(candidateId, makePdf('primary.pdf', '2'));

    const replacedInactive = await service.replaceResume(
      candidateId,
      inactive.id,
      makeDocx('updated-secondary.docx'),
    );

    expect(replacedInactive.fileName).toBe('updated-secondary.docx');
    expect(replacedInactive.isCurrent).toBe(false);

    const list = await service.listResumes(candidateId);
    expect(list.currentResume?.id).toBe(active.id);
    expect(list.resumes.filter((item) => item.isCurrent)).toHaveLength(1);
  });

  it('prevents one candidate from accessing or replacing another candidate resume', async () => {
    const { service } = createHarness();
    const candidateA = randomUUID();
    const candidateB = randomUUID();

    const resumeA = await service.uploadResume(candidateA, makePdf('a.pdf'));

    await expect(
      service.replaceResume(candidateB, resumeA.id, makeDocx('hijack.docx')),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.activateResume(candidateB, resumeA.id)).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(service.deleteResume(candidateB, resumeA.id)).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(service.getResumeForDownload(candidateB, resumeA.id)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('blocks downloading an INFECTED resume', async () => {
    const { service, repo } = createHarness();
    const candidateId = randomUUID();

    const uploaded = await service.uploadResume(candidateId, makePdf('infected.pdf'));
    repo.setScanStatus(uploaded.id, 'INFECTED');

    await expect(service.getResumeForDownload(candidateId, uploaded.id)).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('keeps upload successful even if RabbitMQ event publishing fails', async () => {
    const { service, publisher } = createHarness();
    vi.mocked(publisher.publishResumeUploaded).mockRejectedValueOnce(new Error('RabbitMQ down'));

    const uploaded = await service.uploadResume(randomUUID(), makePdf('ok.pdf'));
    expect(uploaded.isCurrent).toBe(true);
  });

  it('promotes the most recent remaining resume when deleting the active resume', async () => {
    vi.useFakeTimers();
    try {
      const { service, files } = createHarness();
      const candidateId = randomUUID();

      vi.setSystemTime(new Date('2026-12-01T10:00:00.000Z'));
      const oldest = await service.uploadResume(candidateId, makePdf('oldest.pdf', '1'));
      vi.setSystemTime(new Date('2026-12-02T10:00:00.000Z'));
      const latestBackup = await service.uploadResume(candidateId, makePdf('backup.pdf', '2'));
      vi.setSystemTime(new Date('2026-12-03T10:00:00.000Z'));
      const current = await service.uploadResume(candidateId, makePdf('current.pdf', '3'));

      await service.deleteResume(candidateId, current.id);

      const list = await service.listResumes(candidateId);
      expect(list.totalCount).toBe(2);
      expect(list.currentResume?.id).toBe(latestBackup.id);
      expect(list.resumes.filter((r) => r.isCurrent)).toHaveLength(1);
      expect(list.resumes.find((r) => r.id === oldest.id)?.isCurrent).toBe(false);
      expect(files.size).toBe(2);

      // Deleting the last two resumes eventually leaves no current resume
      await service.deleteResume(candidateId, oldest.id);
      expect((await service.listResumes(candidateId)).currentResume?.id).toBe(latestBackup.id);
      await service.deleteResume(candidateId, latestBackup.id);
      const empty = await service.listResumes(candidateId);
      expect(empty.totalCount).toBe(0);
      expect(empty.currentResume).toBeNull();
      expect(files.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the active resume unchanged when deleting an inactive resume', async () => {
    const { service, files } = createHarness();
    const candidateId = randomUUID();

    const inactive = await service.uploadResume(candidateId, makePdf('old.pdf', '1'));
    const active = await service.uploadResume(candidateId, makePdf('active.pdf', '2'));

    await service.deleteResume(candidateId, inactive.id);

    const list = await service.listResumes(candidateId);
    expect(list.totalCount).toBe(1);
    expect(list.currentResume?.id).toBe(active.id);
    expect(list.resumes[0]?.isCurrent).toBe(true);
    expect(files.size).toBe(1);
  });
});
