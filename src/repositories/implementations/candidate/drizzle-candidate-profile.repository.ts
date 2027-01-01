import { eq } from 'drizzle-orm';
import { RESPONSE_MESSAGES } from '../../../constants/index.js';
import type { Database } from '../../../db/index.js';
import { candidateProfiles } from '../../../db/schema/candidate-profiles.schema.js';
import { users } from '../../../db/schema/users.schema.js';
import { AppError } from '../../../errors/app.error.js';
import { CandidateProfileMapper } from '../../../mappers/candidate-profile.mapper.js';
import type {
  CandidateProfile,
  CreateCandidateProfileInput,
  UpdateCandidateProfileInput,
} from '../../../models/candidate-profile.model.js';
import { hasPostgresErrorCode } from '../../../utils/postgres-error.util.js';
import type { ICandidateProfileRepository } from '../../interfaces/candidate/candidate-profile.repository.interface.js';

export class DrizzleCandidateProfileRepository implements ICandidateProfileRepository {
  constructor(private readonly db: Database) {}

  async findByUserId(userId: string): Promise<CandidateProfile | null> {
    const [row] = await this.db
      .select({
        profile: candidateProfiles,
        userName: users.name,
        userEmail: users.email,
      })
      .from(candidateProfiles)
      .innerJoin(users, eq(candidateProfiles.userId, users.id))
      .where(eq(candidateProfiles.userId, userId))
      .limit(1);

    if (!row) return null;
    return CandidateProfileMapper.toDomain(row.profile, {
      name: row.userName,
      email: row.userEmail,
    });
  }

  async create(data: CreateCandidateProfileInput): Promise<CandidateProfile> {
    try {
      return await this.db.transaction(async (tx) => {
        let userRow: { name: string; email: string } | undefined;

        if (data.name !== undefined) {
          const [updatedUser] = await tx
            .update(users)
            .set({ name: data.name })
            .where(eq(users.id, data.userId))
            .returning({ name: users.name, email: users.email });
          userRow = updatedUser;
        } else {
          const [existingUser] = await tx
            .select({ name: users.name, email: users.email })
            .from(users)
            .where(eq(users.id, data.userId))
            .limit(1);
          userRow = existingUser;
        }

        if (!userRow) {
          throw AppError.notFound(RESPONSE_MESSAGES.ACCOUNT_NOT_FOUND);
        }

        const [created] = await tx
          .insert(candidateProfiles)
          .values({
            userId: data.userId,
            headline: data.headline ?? null,
            phone: data.phone ?? null,
            location: data.location ?? null,
            dateOfBirth: data.dateOfBirth ?? null,
            portfolioUrl: data.portfolioUrl ?? null,
            linkedinUrl: data.linkedinUrl ?? null,
            githubUrl: data.githubUrl ?? null,
            about: data.about ?? null,
          })
          .returning();

        return CandidateProfileMapper.toDomain(created, userRow);
      });
    } catch (error) {
      if (hasPostgresErrorCode(error, '23505')) {
        throw AppError.conflict(RESPONSE_MESSAGES.CANDIDATE_PROFILE_ALREADY_EXISTS);
      }
      throw error;
    }
  }

  async updateByUserId(
    userId: string,
    data: UpdateCandidateProfileInput,
  ): Promise<CandidateProfile | null> {
    return this.db.transaction(async (tx) => {
      const [existingProfile] = await tx
        .select()
        .from(candidateProfiles)
        .where(eq(candidateProfiles.userId, userId))
        .limit(1);

      if (!existingProfile) {
        return null;
      }

      let userRow: { name: string; email: string } | undefined;
      if (data.name !== undefined) {
        const [updatedUser] = await tx
          .update(users)
          .set({ name: data.name })
          .where(eq(users.id, userId))
          .returning({ name: users.name, email: users.email });
        userRow = updatedUser;
      } else {
        const [existingUser] = await tx
          .select({ name: users.name, email: users.email })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);
        userRow = existingUser;
      }

      if (!userRow) {
        return null;
      }

      const profileUpdates = {
        ...(data.headline !== undefined ? { headline: data.headline } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.location !== undefined ? { location: data.location } : {}),
        ...(data.dateOfBirth !== undefined ? { dateOfBirth: data.dateOfBirth } : {}),
        ...(data.portfolioUrl !== undefined ? { portfolioUrl: data.portfolioUrl } : {}),
        ...(data.linkedinUrl !== undefined ? { linkedinUrl: data.linkedinUrl } : {}),
        ...(data.githubUrl !== undefined ? { githubUrl: data.githubUrl } : {}),
        ...(data.about !== undefined ? { about: data.about } : {}),
      };

      const hasProfileFieldUpdates = Object.keys(profileUpdates).length > 0;
      const updatedProfile = hasProfileFieldUpdates
        ? (
            await tx
              .update(candidateProfiles)
              .set(profileUpdates)
              .where(eq(candidateProfiles.userId, userId))
              .returning()
          )[0]
        : existingProfile;

      if (!updatedProfile) {
        return null;
      }

      return CandidateProfileMapper.toDomain(updatedProfile, userRow);
    });
  }
}
