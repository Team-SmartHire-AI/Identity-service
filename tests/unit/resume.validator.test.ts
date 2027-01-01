import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  detectVerifiedResumeType,
  isValidDocxStructure,
  isValidPdfStructure,
  resumeIdParamsSchema,
  sanitizeResumeFilename,
} from '../../src/validators/resume.validator.js';
import {
  buildZipFixture,
  createValidDocxFixture,
  createValidPdfFixture,
} from '../helpers/resume-fixtures.js';

describe('resume.validator', () => {
  it('accepts valid UUID resumeId and rejects invalid values', () => {
    expect(resumeIdParamsSchema.safeParse({ resumeId: randomUUID() }).success).toBe(true);
    expect(resumeIdParamsSchema.safeParse({ resumeId: 'not-a-uuid' }).success).toBe(false);
  });

  it('sanitizes directory traversal and unsafe header characters from filenames', () => {
    expect(sanitizeResumeFilename('../../etc/passwd.pdf')).toBe('passwd.pdf');
    expect(sanitizeResumeFilename('C:\\Users\\test\\my"cv;.pdf')).toBe('my_cv_.pdf');
    expect(sanitizeResumeFilename('')).toBe('resume');

    const longName = `${'a'.repeat(300)}.pdf`;
    const sanitized = sanitizeResumeFilename(longName);
    expect(sanitized.length).toBe(255);
    expect(sanitized.endsWith('.pdf')).toBe(true);
  });

  it('accepts genuine PDF and DOCX document structures', () => {
    const pdf = createValidPdfFixture('Jane Doe - Software Engineer');
    expect(isValidPdfStructure(pdf)).toBe(true);
    expect(detectVerifiedResumeType(pdf, '.pdf')).toEqual({
      extension: '.pdf',
      mimeType: 'application/pdf',
    });

    const docx = createValidDocxFixture('Jane Doe - Software Engineer');
    expect(isValidDocxStructure(docx)).toBe(true);
    expect(detectVerifiedResumeType(docx, '.docx')).toEqual({
      extension: '.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
  });

  it('rejects synthetic, truncated, or malformed PDF buffers', () => {
    // Previously accepted synthetic header-only buffer
    expect(detectVerifiedResumeType(Buffer.from('%PDF-1.7 fake content'), '.pdf')).toBeNull();
    // Plain text
    expect(detectVerifiedResumeType(Buffer.from('plain text disguised as pdf'), '.pdf')).toBeNull();
    // Truncated genuine PDF (missing %%EOF / trailer)
    const genuinePdf = createValidPdfFixture();
    expect(
      detectVerifiedResumeType(genuinePdf.subarray(0, genuinePdf.length - 20), '.pdf'),
    ).toBeNull();
    // Corrupt startxref offset
    const badXref = Buffer.from(
      genuinePdf.toString('latin1').replace(/startxref\n\d+/, 'startxref\n999999'),
      'latin1',
    );
    expect(detectVerifiedResumeType(badXref, '.pdf')).toBeNull();
  });

  it('rejects synthetic, incomplete, macro-enabled, or unsafe DOCX/ZIP archives', () => {
    // Previously accepted synthetic PK + substring buffer
    const fakeDocx = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('[Content_Types].xml word/document.xml'),
    ]);
    expect(detectVerifiedResumeType(fakeDocx, '.docx')).toBeNull();

    // Valid ZIP missing WordprocessingML parts
    const randomZip = buildZipFixture([{ name: 'hello.txt', content: Buffer.from('hello world') }]);
    expect(detectVerifiedResumeType(randomZip, '.docx')).toBeNull();

    // Valid ZIP with spoofed empty XML parts
    const spoofedDocx = buildZipFixture([
      { name: '[Content_Types].xml', content: Buffer.from('<Types></Types>') },
      { name: '_rels/.rels', content: Buffer.from('<Relationships></Relationships>') },
      { name: 'word/document.xml', content: Buffer.from('<w:document><w:body/></w:document>') },
    ]);
    expect(detectVerifiedResumeType(spoofedDocx, '.docx')).toBeNull();

    // Macro-enabled DOCX archive containing vbaProject.bin
    const macroDocx = buildZipFixture([
      {
        name: '[Content_Types].xml',
        content: Buffer.from(
          '<Types><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        ),
      },
      {
        name: '_rels/.rels',
        content: Buffer.from(
          '<Relationships><Relationship Type="officeDocument" Target="word/document.xml"/></Relationships>',
        ),
      },
      {
        name: 'word/document.xml',
        content: Buffer.from('<w:document><w:body></w:body></w:document>'),
      },
      { name: 'word/vbaProject.bin', content: Buffer.from('macro') },
    ]);
    expect(detectVerifiedResumeType(macroDocx, '.docx')).toBeNull();

    // XML entity / DOCTYPE payload
    const xxeDocx = buildZipFixture([
      {
        name: '[Content_Types].xml',
        content: Buffer.from(
          '<!DOCTYPE foo [<!ENTITY xxe "bad">]><Types><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        ),
      },
      {
        name: '_rels/.rels',
        content: Buffer.from(
          '<Relationships><Relationship Type="officeDocument" Target="word/document.xml"/></Relationships>',
        ),
      },
      {
        name: 'word/document.xml',
        content: Buffer.from('<w:document><w:body></w:body></w:document>'),
      },
    ]);
    expect(detectVerifiedResumeType(xxeDocx, '.docx')).toBeNull();
  });
});
