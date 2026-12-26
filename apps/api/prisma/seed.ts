import { PrismaClient, TaskPriority, TaskStatus, WorkspaceRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('Password123!', 10);

  const userSeeds = [
    { name: 'Priya Nair', email: 'priya@teamflow.dev' },
    { name: 'Sam Chen', email: 'sam@teamflow.dev' },
    { name: 'Alex Rivera', email: 'alex@teamflow.dev' },
    { name: 'Jordan Lee', email: 'jordan@teamflow.dev' },
  ];

  const users = [];
  for (const seed of userSeeds) {
    users.push(
      await prisma.user.upsert({
        where: { email: seed.email },
        update: {},
        create: { ...seed, passwordHash },
      }),
    );
  }

  const workspace = await prisma.workspace.upsert({
    where: { slug: 'acme-dev' },
    update: {},
    create: { name: 'Acme Dev Team', slug: 'acme-dev' },
  });

  const roles: WorkspaceRole[] = [
    WorkspaceRole.OWNER,
    WorkspaceRole.ADMIN,
    WorkspaceRole.MEMBER,
    WorkspaceRole.VIEWER,
  ];

  for (const [index, user] of users.entries()) {
    await prisma.membership.upsert({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: user.id } },
      update: {},
      create: { workspaceId: workspace.id, userId: user.id, role: roles[index] },
    });
  }

  const project = await prisma.project.upsert({
    where: { workspaceId_slug: { workspaceId: workspace.id, slug: 'mobile-app-v2' } },
    update: {},
    create: {
      workspaceId: workspace.id,
      name: 'Mobile App v2',
      slug: 'mobile-app-v2',
      key: 'MOB',
      description: 'Revamp the mobile client, authentication, and offline sync.',
      createdById: users[0].id,
    },
  });

  const existingTasks = await prisma.task.count({ where: { projectId: project.id } });
  if (existingTasks === 0) {
    const taskSeeds: Array<{
      number: number;
      title: string;
      status: TaskStatus;
      priority: TaskPriority;
      position: string;
      assigneeId: string;
      storyPoints: number;
    }> = [
      { number: 1, title: 'Design onboarding flow', status: TaskStatus.DONE, priority: TaskPriority.HIGH, position: 'a0', assigneeId: users[1].id, storyPoints: 5 },
      { number: 2, title: 'Set up CI pipeline', status: TaskStatus.DONE, priority: TaskPriority.MEDIUM, position: 'a0V', assigneeId: users[2].id, storyPoints: 3 },
      { number: 3, title: 'Implement JWT authentication', status: TaskStatus.IN_PROGRESS, priority: TaskPriority.URGENT, position: 'a0i', assigneeId: users[1].id, storyPoints: 8 },
      { number: 4, title: 'Build offline task cache', status: TaskStatus.IN_PROGRESS, priority: TaskPriority.HIGH, position: 'a0v', assigneeId: users[2].id, storyPoints: 8 },
      { number: 5, title: 'Write API integration tests', status: TaskStatus.IN_REVIEW, priority: TaskPriority.MEDIUM, position: 'a1', assigneeId: users[0].id, storyPoints: 5 },
      { number: 6, title: 'Add push notification handling', status: TaskStatus.TODO, priority: TaskPriority.MEDIUM, position: 'a1V', assigneeId: users[1].id, storyPoints: 5 },
      { number: 7, title: 'Audit accessibility on settings page', status: TaskStatus.TODO, priority: TaskPriority.LOW, position: 'a1i', assigneeId: users[2].id, storyPoints: 3 },
      { number: 8, title: 'Prepare beta release notes', status: TaskStatus.TODO, priority: TaskPriority.LOW, position: 'a1v', assigneeId: users[0].id, storyPoints: 2 },
    ];

    await prisma.task.createMany({
      data: taskSeeds.map((task) => ({
        ...task,
        projectId: project.id,
        reporterId: users[0].id,
      })),
    });
  }

  console.log('Seed complete: 4 users, 1 workspace, 1 project, 8 tasks');
  console.log('Demo credentials: priya@teamflow.dev / Password123!');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
