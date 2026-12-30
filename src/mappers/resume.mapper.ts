import type { ResumeDto } from '../dtos/resume.dto.js';
import type { ResumeRecord } from '../models/resume.model.js';

export class ResumeMapper {
  public static toDto(record: ResumeRecord): ResumeDto {
    // Intentionally omit internal fields (fileUrl, checksumSha256).
    return {
      id: record.id,
      fileName: record.fileName,
      fileSize: record.fileSize,
      mimeType: record.mimeType,
      isCurrent: record.isCurrent,
      scanStatus: record.scanStatus,
      uploadedAt: record.uploadedAt.toISOString(),
    };
  }
}
