import { createHash, randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AppError } from '../middleware/error';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  name: string;
  type: 'access';
}

export function signAccessToken(user: { id: string; email: string; name: string }): string {
  return jwt.sign(
    { email: user.email, name: user.name, type: 'access' },
    env.JWT_ACCESS_SECRET,
    {
      subject: user.id,
      expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'],
    },
  );
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    if (typeof decoded === 'string' || decoded.type !== 'access' || !decoded.sub) {
      throw new Error('Unexpected token payload');
    }
    return {
      sub: decoded.sub,
      email: String(decoded.email),
      name: String(decoded.name),
      type: 'access',
    };
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Your session has expired. Please log in again.');
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function generateRefreshToken() {
  const token = randomBytes(48).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export function newFamilyId(): string {
  return randomUUID();
}

/** Signed URL token for inline previews and persisted AI/chat download links (presigned-URL pattern). */
export function signAttachmentToken(attachmentId: string): string {
  return jwt.sign({ type: 'attachment', attachmentId }, env.JWT_ACCESS_SECRET, {
    // Persisted conversation history keeps these links; 10m expired before users could reopen old files.
    expiresIn: '24h',
  });
}

export function verifyAttachmentToken(token: string, attachmentId: string): void {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    if (
      typeof decoded === 'string' ||
      decoded.type !== 'attachment' ||
      decoded.attachmentId !== attachmentId
    ) {
      throw new Error('Invalid attachment token');
    }
  } catch {
    throw new AppError(401, 'INVALID_ATTACHMENT_TOKEN', 'This file preview link is invalid or expired');
  }
}

export function ttlToMs(ttl: string): number {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(ttl.trim());
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const factors: Record<string, number> = {
    ms: 1,
    s: 1000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  return Number(match[1]) * factors[match[2]];
}
