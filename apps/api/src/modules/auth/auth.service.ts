import bcrypt from 'bcryptjs';
import type { LoginInput, RegisterInput, UserDto } from '@teamflow/shared';
import { env } from '../../config/env';
import { prisma } from '../../db/prisma';
import { AppError } from '../../middleware/error';
import {
  generateRefreshToken,
  hashToken,
  newFamilyId,
  signAccessToken,
  ttlToMs,
} from '../../utils/tokens';

const BCRYPT_ROUNDS = 10;

interface UserRecord {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  createdAt: Date;
}

function toUserDto(user: UserRecord): UserDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt.toISOString(),
  };
}

async function issueSession(user: UserRecord) {
  const accessToken = signAccessToken(user);
  const { token, tokenHash } = generateRefreshToken();
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      familyId: newFamilyId(),
      expiresAt: new Date(Date.now() + ttlToMs(env.JWT_REFRESH_TTL)),
    },
  });
  return { user: toUserDto(user), accessToken, refreshToken: token };
}

export async function register(input: RegisterInput) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: { name: input.name, email: input.email, passwordHash },
    });
    const baseSlug =
      input.email
        .split('@')[0]
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .slice(0, 30) || 'team';
    await tx.workspace.create({
      data: {
        name: `${input.name}'s Workspace`,
        slug: `${baseSlug}-${created.id.slice(-5)}`,
        memberships: { create: { userId: created.id, role: 'OWNER' } },
      },
    });
    return created;
  });

  return issueSession(user);
}

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  // Same error for unknown email and wrong password to avoid account enumeration.
  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }
  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }
  return issueSession(user);
}

export async function refreshSession(rawToken?: string) {
  if (!rawToken) {
    throw new AppError(401, 'NO_REFRESH_TOKEN', 'Please log in again');
  }

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: { user: true },
  });
  if (!stored) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token');
  }

  // Reuse detection: if a rotated (already revoked) token is presented again,
  // someone may have stolen it – revoke the entire token family.
  if (stored.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { familyId: stored.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new AppError(401, 'TOKEN_REUSE_DETECTED', 'Session compromised. Please log in again.');
  }

  if (stored.expiresAt < new Date()) {
    throw new AppError(401, 'REFRESH_EXPIRED', 'Session expired. Please log in again.');
  }

  const accessToken = signAccessToken(stored.user);
  const { token, tokenHash } = generateRefreshToken();
  await prisma.$transaction(async (tx) => {
    const replacement = await tx.refreshToken.create({
      data: {
        userId: stored.userId,
        tokenHash,
        familyId: stored.familyId,
        expiresAt: new Date(Date.now() + ttlToMs(env.JWT_REFRESH_TTL)),
      },
    });
    await tx.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date(), replacedById: replacement.id },
    });
  });

  return { user: toUserDto(stored.user), accessToken, refreshToken: token };
}

export async function revokeSession(rawToken?: string) {
  if (!rawToken) return;
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
  });
  if (stored) {
    await prisma.refreshToken.updateMany({
      where: { familyId: stored.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
