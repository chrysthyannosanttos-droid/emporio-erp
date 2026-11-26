"use server";

import { prisma } from "@emporio/database";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";

export interface StaffTaskDTO {
  id: string;
  title: string;
  description: string | null;
  priority: "NORMAL" | "IMPORTANT" | "URGENT";
  status: "PENDING" | "IN_PROGRESS" | "DONE";
  recurrence: "NONE" | "DAILY" | "WEEKLY" | "MONTHLY";
  dueAt: string;
  remindAt: string;
  assignedToId: string | null;
  assignedToName: string | null;
  createdById: string;
  createdByName: string;
  startedAt: string | null;
  completedAt: string | null;
  completedByName: string | null;
  completionNote: string | null;
  createdAt: string;
}

function serializeTask(t: any): StaffTaskDTO {
  return {
    id: t.id,
    title: t.title,
    description: t.description ?? null,
    priority: (t.priority as any) || "NORMAL",
    status: (t.status as any) || "PENDING",
    recurrence: (t.recurrence as any) || "NONE",
    dueAt: new Date(t.dueAt).toISOString(),
    remindAt: new Date(t.remindAt).toISOString(),
    assignedToId: t.assignedToId ?? null,
    assignedToName: t.assignedToName ?? null,
    createdById: t.createdById,
    createdByName: t.createdByName,
    startedAt: t.startedAt ? new Date(t.startedAt).toISOString() : null,
    completedAt: t.completedAt ? new Date(t.completedAt).toISOString() : null,
    completedByName: t.completedByName ?? null,
    completionNote: t.completionNote ?? null,
    createdAt: new Date(t.createdAt).toISOString(),
  };
}

export async function getTasksWorkspaceData() {
  try {
    const session = await getSession();
    if (!session?.companyId) {
      return { success: false, error: "Não autorizado", tasks: [], users: [], canManage: false, currentUserId: "" };
    }

    const roleUpper = (session.role || "").trim().toUpperCase();
    const canManage = roleUpper === "ADMIN" || roleUpper === "MANAGER" || Boolean(session.isSuperAdmin);

    const [rawTasks, users] = await Promise.all([
      prisma.staffTask.findMany({
        where: {
          companyId: session.companyId,
          ...(canManage
            ? {}
            : {
                OR: [{ assignedToId: null }, { assignedToId: session.userId }],
              }),
        },
        orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
      }),
      prisma.user.findMany({
        where: { companyId: session.companyId, active: true },
        select: { id: true, name: true, role: true },
        orderBy: { name: "asc" },
      }),
    ]);

    return {
      success: true,
      tasks: rawTasks.map(serializeTask),
      users,
      canManage,
      currentUserId: session.userId,
    };
  } catch (err: any) {
    console.error("Erro em getTasksWorkspaceData:", err);
    return { success: false, error: err.message, tasks: [], users: [], canManage: false, currentUserId: "" };
  }
}

export async function createStaffTaskAction(input: {
  title: string;
  description?: string;
  dueDate: string; // YYYY-MM-DD
  dueTime: string; // HH:mm
  priority: "NORMAL" | "IMPORTANT" | "URGENT";
  recurrence: "NONE" | "DAILY" | "WEEKLY" | "MONTHLY";
  recurrenceCount?: number;
  assignedToId: string | null; // null = Todos
}) {
  try {
    const session = await getSession();
    if (!session?.companyId) {
      return { success: false, error: "Não autorizado" };
    }

    const roleUpper = (session.role || "").trim().toUpperCase();
    if (roleUpper !== "ADMIN" && roleUpper !== "MANAGER" && !session.isSuperAdmin) {
      return { success: false, error: "Apenas gerentes ou administradores podem criar tarefas." };
    }

    const title = (input.title || "").trim();
    if (!title) return { success: false, error: "Informe o título da tarefa." };

    let assignedToName: string | null = "Todos da Equipe";
    if (input.assignedToId) {
      const targetUser = await prisma.user.findFirst({
        where: { id: input.assignedToId, companyId: session.companyId },
        select: { name: true },
      });
      assignedToName = targetUser?.name || "Colaborador";
    }

    const baseDate = new Date(`${input.dueDate}T${input.dueTime || "09:00"}:00`);
    const count =
      input.recurrence === "NONE"
        ? 1
        : Math.min(12, Math.max(2, Number(input.recurrenceCount || 4)));

    const rows = Array.from({ length: count }, (_, idx) => {
      const d = new Date(baseDate);
      if (idx > 0) {
        if (input.recurrence === "DAILY") d.setDate(d.getDate() + idx);
        else if (input.recurrence === "WEEKLY") d.setDate(d.getDate() + idx * 7);
        else if (input.recurrence === "MONTHLY") d.setMonth(d.getMonth() + idx);
      }

      return {
        companyId: session.companyId!,
        title,
        description: input.description?.trim() || null,
        priority: input.priority || "NORMAL",
        status: "PENDING",
        recurrence: input.recurrence || "NONE",
        dueAt: d,
        // A primeira ocorrência já notifica/lembra no horário programado (ou imediatamente se for para hoje)
        remindAt: d,
        assignedToId: input.assignedToId || null,
        assignedToName,
        createdById: session.userId,
        createdByName: session.name,
      };
    });

    await prisma.staffTask.createMany({ data: rows });
    revalidatePath("/tasks");
    return { success: true, createdCount: rows.length };
  } catch (err: any) {
    console.error("Erro em createStaffTaskAction:", err);
    return { success: false, error: err.message || "Erro ao criar tarefa." };
  }
}

export async function updateStaffTaskStatusAction(input: {
  id: string;
  status: "PENDING" | "IN_PROGRESS" | "DONE";
  completionNote?: string;
}) {
  try {
    const session = await getSession();
    if (!session?.companyId) return { success: false, error: "Não autorizado" };

    const now = new Date();
    await prisma.staffTask.updateMany({
      where: { id: input.id, companyId: session.companyId },
      data: {
        status: input.status,
        ...(input.status === "IN_PROGRESS" ? { startedAt: now } : {}),
        ...(input.status === "DONE"
          ? {
              completedAt: now,
              completedById: session.userId,
              completedByName: session.name,
              completionNote: input.completionNote?.trim() || null,
            }
          : {}),
        ...(input.status === "PENDING"
          ? { startedAt: null, completedAt: null, completedById: null, completedByName: null }
          : {}),
      },
    });

    revalidatePath("/tasks");
    return { success: true };
  } catch (err: any) {
    console.error("Erro em updateStaffTaskStatusAction:", err);
    return { success: false, error: err.message };
  }
}

export async function snoozeStaffTaskAction(id: string, minutes = 15) {
  try {
    const session = await getSession();
    if (!session?.companyId) return { success: false, error: "Não autorizado" };

    const nextRemind = new Date(Date.now() + minutes * 60_000);
    await prisma.staffTask.updateMany({
      where: { id, companyId: session.companyId },
      data: { remindAt: nextRemind },
    });

    revalidatePath("/tasks");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteStaffTaskAction(id: string) {
  try {
    const session = await getSession();
    if (!session?.companyId) return { success: false, error: "Não autorizado" };

    await prisma.staffTask.deleteMany({
      where: { id, companyId: session.companyId },
    });

    revalidatePath("/tasks");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function getPendingFloatingTasksAction(): Promise<{
  tasks: StaffTaskDTO[];
}> {
  try {
    const session = await getSession();
    if (!session?.companyId || session.isSuperAdmin) {
      return { tasks: [] };
    }

    const now = new Date();
    // Mostra tarefas atribuídas ao usuário (ou para todos) cujo lembrete já chegou ou vence hoje
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const rows = await prisma.staffTask.findMany({
      where: {
        companyId: session.companyId,
        status: { in: ["PENDING", "IN_PROGRESS"] },
        OR: [{ assignedToId: null }, { assignedToId: session.userId }],
        remindAt: { lte: now },
      },
      orderBy: [{ priority: "desc" }, { dueAt: "asc" }],
      take: 5,
    });

    return { tasks: rows.map(serializeTask) };
  } catch {
    return { tasks: [] };
  }
}
