import type { RequestHandler } from 'express';
import { prisma } from '../db/prisma';
import { verifyAccessToken } from '../utils/tokens';
import { AppError } from './error';

export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const payload = verifyAccessToken(header.slice(7));
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true },
    });
    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'User account no longer exists');
    }
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};
