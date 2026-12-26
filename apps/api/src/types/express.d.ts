import type { Project } from '@prisma/client';
import type { WorkspaceRole } from '@teamflow/shared';

declare global {
  namespace Express {
    interface AuthUser {
      id: string;
      email: string;
      name: string;
    }
    interface Request {
      id: string;
      user?: AuthUser;
      workspaceRole?: WorkspaceRole;
      project?: Project;
    }
  }
}

export {};
