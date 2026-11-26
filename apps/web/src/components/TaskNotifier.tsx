"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCircle2,
  Clock,
  Play,
  AlarmClock,
  X,
  AlertTriangle,
  Calendar,
} from "lucide-react";
import {
  getPendingFloatingTasksAction,
  updateStaffTaskStatusAction,
  snoozeStaffTaskAction,
  type StaffTaskDTO,
} from "@/actions/tasks";

function playGentleBeep() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(784, ctx.currentTime);
    osc.frequency.setValueAtTime(987.77, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {}
}

export function TaskNotifier() {
  const [tasks, setTasks] = useState<StaffTaskDTO[]>([]);
  const [minimized, setMinimized] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());

  const pollTasks = async () => {
    const res = await getPendingFloatingTasksAction();
    const next = res.tasks || [];
    const hasNewUrgent = next.some(
      (t) => !seenIdsRef.current.has(t.id) && (t.priority === "URGENT" || t.priority === "IMPORTANT")
    );
    if (next.some((t) => !seenIdsRef.current.has(t.id))) {
      setMinimized(false);
    }
    if (hasNewUrgent) {
      playGentleBeep();
    }
    next.forEach((t) => seenIdsRef.current.add(t.id));
    setTasks(next);
  };

  useEffect(() => {
    pollTasks();
    const timer = setInterval(pollTasks, 20_000);
    return () => clearInterval(timer);
  }, []);

  if (tasks.length === 0) return null;

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        className="fixed bottom-5 left-5 z-50 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-full shadow-xl shadow-indigo-900/30 flex items-center gap-2 text-xs font-black animate-bounce cursor-pointer print:hidden"
      >
        <Bell size={15} />
        <span>{tasks.length} Lembrete(s) de Tarefa</span>
      </button>
    );
  }

  const current = tasks[0];
  const isOverdue = new Date(current.dueAt).getTime() < Date.now();
  const isUrgent = current.priority === "URGENT";

  const handleAction = async (
    action: "START" | "DONE" | "SNOOZE",
    taskId: string
  ) => {
    setBusyId(taskId);
    if (action === "START") {
      await updateStaffTaskStatusAction({ id: taskId, status: "IN_PROGRESS" });
    } else if (action === "DONE") {
      await updateStaffTaskStatusAction({ id: taskId, status: "DONE" });
    } else {
      await snoozeStaffTaskAction(taskId, 15);
    }
    setBusyId(null);
    await pollTasks();
  };

  return (
    <div className="fixed bottom-5 left-5 z-50 w-[360px] max-w-[calc(100vw-2rem)] bg-white border-2 border-indigo-500 rounded-2xl shadow-2xl shadow-indigo-950/25 overflow-hidden animate-in slide-in-from-bottom-4 print:hidden">
      <div
        className={`px-4 py-2.5 flex items-center justify-between text-white ${
          isUrgent ? "bg-red-600" : isOverdue ? "bg-amber-600" : "bg-indigo-600"
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide">
          {isUrgent ? <AlertTriangle size={15} /> : <Bell size={15} />}
          <span>
            {isUrgent
              ? "Tarefa Urgente!"
              : isOverdue
              ? "Lembrete Atrasado"
              : "Lembrete de Tarefa"}
          </span>
          {tasks.length > 1 && (
            <span className="bg-white/25 px-1.5 py-0.5 rounded-full text-[10px]">
              +{tasks.length - 1}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setMinimized(true)}
          className="p-1 rounded-lg hover:bg-white/20 text-white cursor-pointer"
          title="Minimizar balão"
        >
          <X size={15} />
        </button>
      </div>

      <div className="p-4 space-y-3">
        <div>
          <p className="text-[11px] font-bold text-gray-400">
            Solicitado por <strong className="text-gray-700">{current.createdByName}</strong> •{" "}
            {current.assignedToName || "Todos"}
          </p>
          <h4 className="text-sm font-black text-gray-900 mt-1">{current.title}</h4>
          {current.description && (
            <p className="text-xs text-gray-600 mt-1 leading-relaxed">{current.description}</p>
          )}
        </div>

        <div className="flex items-center justify-between text-[11px] font-bold text-gray-500 bg-gray-50 border border-gray-200 rounded-xl px-3 py-1.5">
          <span className="inline-flex items-center gap-1">
            <Clock size={12} className="text-indigo-600" />
            Prazo:{" "}
            {new Date(current.dueAt).toLocaleString("pt-BR", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          <Link href="/tasks" className="text-indigo-600 hover:underline inline-flex items-center gap-1">
            <Calendar size={12} /> Ver Agenda
          </Link>
        </div>

        <div className="flex items-center gap-1.5 pt-1">
          {current.status === "PENDING" && (
            <button
              type="button"
              disabled={busyId === current.id}
              onClick={() => handleAction("START", current.id)}
              className="flex-1 py-2 px-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Play size={12} /> Iniciar
            </button>
          )}
          <button
            type="button"
            disabled={busyId === current.id}
            onClick={() => handleAction("DONE", current.id)}
            className="flex-1 py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 size={13} /> Concluir
          </button>
          <button
            type="button"
            disabled={busyId === current.id}
            onClick={() => handleAction("SNOOZE", current.id)}
            className="py-2 px-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
            title="Lembrar novamente em 15 minutos"
          >
            <AlarmClock size={13} /> +15m
          </button>
        </div>
      </div>
    </div>
  );
}
