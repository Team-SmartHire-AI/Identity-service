import { and, desc, eq } from 'drizzle-orm';
import { RESPONSE_MESSAGES } from '../../../constants/index.js';
import type { Database } from '../../../db/index.js';
import { candidateEducations } from '../../../db/schema/candidate-educations.schema.js';
import { candidateExperiences } from '../../../db/schema/candidate-experiences.schema.js';
import { candidateProfiles } from '../../../db/schema/candidate-profiles.schema.js';
import { users } from '../../../db/schema/users.schema.js';
import { AppError } from '../../../errors/app.error.js';
import { CandidateProfileMapper } from '../../../mappers/candidate-profile.mapper.js';
import type {
  CandidateEducation,
  CandidateExperience,
  CandidateProfile,
  CreateCandidateEducationInput,
  CreateCandidateExperienceInput,
  CreateCandidateProfileInput,
  UpdateCandidateEducationInput,
  UpdateCandidateExperienceInput,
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

    const [experienceRows, educationRows] = await Promise.all([
      this.db
        .select()
        .from(candidateExperiences)
        .where(eq(candidateExperiences.userId, userId))
        .orderBy(desc(candidateExperiences.isCurrent), desc(candidateExperiences.startDate)),
      this.db
        .select()
        .from(candidateEducations)
        .where(eq(candidateEducations.userId, userId))
        .orderBy(desc(candidateEducations.isCurrent), desc(candidateEducations.startDate)),
    ]);

    return CandidateProfileMapper.toDomain(
      row.profile,
      {
        name: row.userName,
        email: row.userEmail,
      },
      experienceRows.map((item) => CandidateProfileMapper.toExperienceDomain(item)),
      educationRows.map((item) => CandidateProfileMapper.toEducationDomain(item)),
    );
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
            skills: data.skills ?? [],
          })
          .returning();

        const [experienceRows, educationRows] = await Promise.all([
          tx
            .select()
            .from(candidateExperiences)
            .where(eq(candidateExperiences.userId, data.userId))
            .orderBy(desc(candidateExperiences.isCurrent), desc(candidateExperiences.startDate)),
          tx
            .select()
            .from(candidateEducations)
            .where(eq(candidateEducations.userId, data.userId))
            .orderBy(desc(candidateEducations.isCurrent), desc(candidateEducations.startDate)),
        ]);

        return CandidateProfileMapper.toDomain(
          created,
          userRow,
          experienceRows.map((item) => CandidateProfileMapper.toExperienceDomain(item)),
          educationRows.map((item) => CandidateProfileMapper.toEducationDomain(item)),
        );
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
        ...(data.skills !== undefined ? { skills: data.skills } : {}),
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

      const [experienceRows, educationRows] = await Promise.all([
        tx
          .select()
          .from(candidateExperiences)
          .where(eq(candidateExperiences.userId, userId))
          .orderBy(desc(candidateExperiences.isCurrent), desc(candidateExperiences.startDate)),
        tx
          .select()
          .from(candidateEducations)
          .where(eq(candidateEducations.userId, userId))
          .orderBy(desc(candidateEducations.isCurrent), desc(candidateEducations.startDate)),
      ]);

      return CandidateProfileMapper.toDomain(
        updatedProfile,
        userRow,
        experienceRows.map((item) => CandidateProfileMapper.toExperienceDomain(item)),
        educationRows.map((item) => CandidateProfileMapper.toEducationDomain(item)),
      );
    });
  }

  async createExperience(
    userId: string,
    data: CreateCandidateExperienceInput,
  ): Promise<CandidateExperience> {
    const [created] = await this.db
      .insert(candidateExperiences)
      .values({
        userId,
        companyName: data.companyName,
        jobRole: data.jobRole,
        startDate: data.startDate,
        endDate: data.isCurrent ? null : data.endDate,
        isCurrent: data.isCurrent,
      })
      .returning();

    return CandidateProfileMapper.toExperienceDomain(created);
  }

  async updateExperience(
    userId: string,
    experienceId: string,
    data: UpdateCandidateExperienceInput,
  ): Promise<CandidateExperience | null> {
    const [updated] = await this.db
      .update(candidateExperiences)
      .set({
        companyName: data.companyName,
        jobRole: data.jobRole,
        startDate: data.startDate,
        endDate: data.isCurrent ? null : data.endDate,
        isCurrent: data.isCurrent,
      })
      .where(
        and(eq(candidateExperiences.id, experienceId), eq(candidateExperiences.userId, userId)),
      )
      .returning();

    return updated ? CandidateProfileMapper.toExperienceDomain(updated) : null;
  }

  async deleteExperience(userId: string, experienceId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(candidateExperiences)
      .where(
        and(eq(candidateExperiences.id, experienceId), eq(candidateExperiences.userId, userId)),
      )
      .returning({ id: candidateExperiences.id });

    return deleted.length > 0;
  }

  async createEducation(
    userId: string,
    data: CreateCandidateEducationInput,
  ): Promise<CandidateEducation> {
    const [created] = await this.db
      .insert(candidateEducations)
      .values({
        userId,
        institute: data.institute,
        course: data.course,
        startDate: data.startDate,
        endDate: data.isCurrent ? null : data.endDate,
        isCurrent: data.isCurrent,
      })
      .returning();

    return CandidateProfileMapper.toEducationDomain(created);
  }

  async updateEducation(
    userId: string,
    educationId: string,
    data: UpdateCandidateEducationInput,
  ): Promise<CandidateEducation | null> {
    const [updated] = await this.db
      .update(candidateEducations)
      .set({
        institute: data.institute,
        course: data.course,
        startDate: data.startDate,
        endDate: data.isCurrent ? null : data.endDate,
        isCurrent: data.isCurrent,
      })
      .where(and(eq(candidateEducations.id, educationId), eq(candidateEducations.userId, userId)))
      .returning();

    return updated ? CandidateProfileMapper.toEducationDomain(updated) : null;
  }

  async deleteEducation(userId: string, educationId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(candidateEducations)
      .where(and(eq(candidateEducations.id, educationId), eq(candidateEducations.userId, userId)))
      .returning({ id: candidateEducations.id });

    return deleted.length > 0;
  }
}
