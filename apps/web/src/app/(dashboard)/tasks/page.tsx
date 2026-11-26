"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Plus,
  CheckCircle2,
  Clock,
  Play,
  Trash2,
  AlertTriangle,
  Users,
  X,
  ChevronLeft,
  ChevronRight,
  Repeat,
} from "lucide-react";
import {
  getTasksWorkspaceData,
  createStaffTaskAction,
  updateStaffTaskStatusAction,
  deleteStaffTaskAction,
  type StaffTaskDTO,
} from "@/actions/tasks";

function toIsoDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function TasksPage() {
  const [tasks, setTasks] = useState<StaffTaskDTO[]>([]);
  const [users, setUsers] = useState<Array<{ id: string; name: string; role: string }>>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);

  const [viewMonth, setViewMonth] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<string>(() => toIsoDate(new Date()));
  const [showAllMonth, setShowAllMonth] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "IN_PROGRESS" | "DONE" | "OVERDUE">("ALL");
  const [userFilter, setUserFilter] = useState<string>("ALL");

  // Modal Nova Tarefa
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState(() => toIsoDate(new Date()));
  const [dueTime, setDueTime] = useState("09:00");
  const [priority, setPriority] = useState<"NORMAL" | "IMPORTANT" | "URGENT">("NORMAL");
  const [recurrence, setRecurrence] = useState<"NONE" | "DAILY" | "WEEKLY" | "MONTHLY">("NONE");
  const [recurrenceCount, setRecurrenceCount] = useState("4");
  const [assignedToId, setAssignedToId] = useState<string>("ALL");
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    const res = await getTasksWorkspaceData();
    if (res.success) {
      setTasks(res.tasks || []);
      setUsers(res.users || []);
      setCanManage(Boolean(res.canManage));
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push({ iso: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
        dayNum: d,
      });
    }
    return cells;
  }, [viewMonth]);

  const tasksByDay = useMemo(() => {
    const map = new Map<string, StaffTaskDTO[]>();
    for (const t of tasks) {
      const iso = toIsoDate(new Date(t.dueAt));
      if (!map.has(iso)) map.set(iso, []);
      map.get(iso)!.push(t);
    }
    return map;
  }, [tasks]);

  const nowMs = Date.now();
  const stats = useMemo(() => {
    const pending = tasks.filter((t) => t.status === "PENDING").length;
    const inProgress = tasks.filter((t) => t.status === "IN_PROGRESS").length;
    const done = tasks.filter((t) => t.status === "DONE").length;
    const overdue = tasks.filter((t) => t.status !== "DONE" && new Date(t.dueAt).getTime() < nowMs).length;
    return { pending, inProgress, done, overdue };
  }, [tasks, nowMs]);

  const filteredTasks = useMemo(() => {
    const monthPrefix = `${viewMonth.getFullYear()}-${String(viewMonth.getMonth() + 1).padStart(2, "0")}`;
    return tasks.filter((t) => {
      const iso = toIsoDate(new Date(t.dueAt));
      if (!showAllMonth && iso !== selectedDay) return false;
      if (showAllMonth && !iso.startsWith(monthPrefix)) return false;
      if (userFilter !== "ALL") {
        if (userFilter === "TEAM" && t.assignedToId !== null) return false;
        if (userFilter !== "TEAM" && t.assignedToId !== userFilter) return false;
      }
      const isOverdue = t.status !== "DONE" && new Date(t.dueAt).getTime() < nowMs;
      if (statusFilter === "OVERDUE") return isOverdue;
      if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
      return true;
    });
  }, [tasks, showAllMonth, selectedDay, viewMonth, userFilter, statusFilter, nowMs]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    const res = await createStaffTaskAction({
      title,
      description,
      dueDate,
      dueTime,
      priority,
      recurrence,
      recurrenceCount: parseInt(recurrenceCount, 10) || 4,
      assignedToId: assignedToId === "ALL" ? null : assignedToId,
    });
    setSaving(false);
    if (!res.success) {
      alert(res.error || "Erro ao criar tarefa");
      return;
    }
    setTitle("");
    setDescription("");
    setPriority("NORMAL");
    setRecurrence("NONE");
    setIsModalOpen(false);
    setSelectedDay(dueDate);
    await loadData();
  };

  const handleStatus = async (id: string, status: "PENDING" | "IN_PROGRESS" | "DONE") => {
    let completionNote: string | undefined;
    if (status === "DONE") {
      const note = prompt("Observação da conclusão (opcional - deixe em branco se não precisar):");
      if (note === null) return;
      completionNote = note;
    }
    await updateStaffTaskStatusAction({ id, status, completionNote });
    await loadData();
  };

  const handleDelete = async (id: string, label: string) => {
    if (!confirm(`Excluir a tarefa "${label}"?`)) return;
    await deleteStaffTaskAction(id);
    await loadData();
  };

  return (
    <div className="w-full flex flex-col gap-5 pb-16">
      {/* Header */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2.5">
            <Calendar className="text-indigo-600" size={24} />
            Tarefas &amp; Agenda da Equipe
          </h1>
          <p className="text-gray-500 text-sm mt-0.5">
            Calendário de tarefas delegadas pelos gerentes com lembrete automático por balão flutuante.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setDueDate(selectedDay);
              setIsModalOpen(true);
            }}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 shadow-md shadow-indigo-500/20 cursor-pointer"
          >
            <Plus size={16} /> Nova Tarefa / Lembrete
          </button>
        )}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-gray-200 rounded-2xl p-4">
          <span className="text-[10px] font-bold uppercase text-gray-400 block">Pendentes</span>
          <span className="text-2xl font-black font-mono text-amber-600">{stats.pending}</span>
        </div>
        <div className="bg-white border border-gray-200 rounded-2xl p-4">
          <span className="text-[10px] font-bold uppercase text-gray-400 block">Em Andamento</span>
          <span className="text-2xl font-black font-mono text-blue-600">{stats.inProgress}</span>
        </div>
        <div className="bg-white border border-gray-200 rounded-2xl p-4">
          <span className="text-[10px] font-bold uppercase text-gray-400 block">Concluídas</span>
          <span className="text-2xl font-black font-mono text-emerald-600">{stats.done}</span>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
          <span className="text-[10px] font-bold uppercase text-red-700 block">Atrasadas</span>
          <span className="text-2xl font-black font-mono text-red-700">{stats.overdue}</span>
        </div>
      </div>

      {/* Calendário + Lista */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Calendário Mensal */}
        <div className="lg:col-span-5 bg-white border border-gray-200 rounded-2xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}
              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600 cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <h2 className="text-sm font-black text-gray-900 capitalize">
              {viewMonth.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
            </h2>
            <button
              type="button"
              onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}
              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600 cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-black uppercase text-gray-400">
            {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((cell, idx) => {
              if (!cell.iso || !cell.dayNum) return <div key={idx} className="h-12" />;
              const dayTasks = tasksByDay.get(cell.iso) || [];
              const hasOverdue = dayTasks.some((t) => t.status !== "DONE" && new Date(t.dueAt).getTime() < nowMs);
              const hasOpen = dayTasks.some((t) => t.status !== "DONE");
              const isSelected = !showAllMonth && selectedDay === cell.iso;
              const isToday = cell.iso === toIsoDate(new Date());

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => {
                    setSelectedDay(cell.iso!);
                    setShowAllMonth(false);
                  }}
                  className={`h-12 rounded-xl border text-xs font-bold flex flex-col items-center justify-center relative cursor-pointer transition-all ${
                    isSelected
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                      : isToday
                      ? "bg-blue-50 text-blue-800 border-blue-300"
                      : "bg-gray-50/70 hover:bg-gray-100 text-gray-800 border-gray-200"
                  }`}
                >
                  <span>{cell.dayNum}</span>
                  {dayTasks.length > 0 && (
                    <span
                      className={`mt-0.5 text-[9px] px-1.5 rounded-full font-black ${
                        isSelected
                          ? "bg-white/25 text-white"
                          : hasOverdue
                          ? "bg-red-100 text-red-700"
                          : hasOpen
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {dayTasks.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowAllMonth((v) => !v)}
            className={`w-full py-2 rounded-xl text-xs font-bold border cursor-pointer ${
              showAllMonth
                ? "bg-indigo-50 text-indigo-700 border-indigo-300"
                : "bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100"
            }`}
          >
            {showAllMonth ? "Mostrando Todo o Mês (clique p/ filtrar por dia)" : "Ver Todas as Tarefas do Mês"}
          </button>
        </div>

        {/* Lista de Tarefas */}
        <div className="lg:col-span-7 bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
            <h3 className="text-sm font-black text-gray-900">
              {showAllMonth
                ? "Tarefas do Mês"
                : `Tarefas de ${selectedDay.split("-").reverse().join("/")}`}{" "}
              ({filteredTasks.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {canManage && (
                <select
                  value={userFilter}
                  onChange={(e) => setUserFilter(e.target.value)}
                  className="bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                >
                  <option value="ALL">Todos Usuários</option>
                  <option value="TEAM">Para Toda Equipe</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
              >
                <option value="ALL">Todos Status</option>
                <option value="PENDING">Pendentes</option>
                <option value="IN_PROGRESS">Em Andamento</option>
                <option value="DONE">Concluídas</option>
                <option value="OVERDUE">Atrasadas</option>
              </select>
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-gray-400 py-8 text-center">Carregando agenda...</p>
          ) : filteredTasks.length === 0 ? (
            <div className="text-center py-10 space-y-2">
              <p className="text-xs text-gray-400 font-medium">Nenhuma tarefa encontrada para este filtro.</p>
              {canManage && (
                <button
                  type="button"
                  onClick={() => {
                    setDueDate(selectedDay);
                    setIsModalOpen(true);
                  }}
                  className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                >
                  + Criar tarefa para este dia
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTasks.map((t) => {
                const isOverdue = t.status !== "DONE" && new Date(t.dueAt).getTime() < nowMs;
                return (
                  <div
                    key={t.id}
                    className={`border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      t.status === "DONE"
                        ? "bg-emerald-50/40 border-emerald-200"
                        : isOverdue
                        ? "bg-red-50/50 border-red-200"
                        : "bg-gray-50/60 border-gray-200"
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                            t.priority === "URGENT"
                              ? "bg-red-600 text-white"
                              : t.priority === "IMPORTANT"
                              ? "bg-amber-500 text-white"
                              : "bg-gray-200 text-gray-700"
                          }`}
                        >
                          {t.priority === "URGENT"
                            ? "URGENTE"
                            : t.priority === "IMPORTANT"
                            ? "IMPORTANTE"
                            : "NORMAL"}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            t.status === "DONE"
                              ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                              : isOverdue
                              ? "bg-red-100 text-red-800 border-red-200"
                              : t.status === "IN_PROGRESS"
                              ? "bg-blue-100 text-blue-800 border-blue-200"
                              : "bg-amber-100 text-amber-800 border-amber-200"
                          }`}
                        >
                          {t.status === "DONE"
                            ? "Concluída"
                            : isOverdue
                            ? "Atrasada"
                            : t.status === "IN_PROGRESS"
                            ? "Em Andamento"
                            : "Pendente"}
                        </span>
                        {t.recurrence !== "NONE" && (
                          <span className="text-[10px] font-bold text-indigo-700 inline-flex items-center gap-0.5">
                            <Repeat size={10} /> {t.recurrence}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-black text-gray-900">{t.title}</h4>
                      {t.description && <p className="text-xs text-gray-600">{t.description}</p>}
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-500 pt-1">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Clock size={12} />
                          {new Date(t.dueAt).toLocaleString("pt-BR", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users size={12} /> Para: <strong>{t.assignedToName || "Todos"}</strong>
                        </span>
                        <span>Por: {t.createdByName}</span>
                      </div>
                      {t.status === "DONE" && t.completedAt && (
                        <p className="text-[11px] font-bold text-emerald-700">
                          ✓ Concluída por {t.completedByName} em{" "}
                          {new Date(t.completedAt).toLocaleString("pt-BR")}
                          {t.completionNote ? ` — "${t.completionNote}"` : ""}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {t.status === "PENDING" && (
                        <button
                          type="button"
                          onClick={() => handleStatus(t.id, "IN_PROGRESS")}
                          className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play size={12} /> Iniciar
                        </button>
                      )}
                      {t.status !== "DONE" && (
                        <button
                          type="button"
                          onClick={() => handleStatus(t.id, "DONE")}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 size={12} /> Concluir
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleDelete(t.id, t.title)}
                          className="p-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer"
                          title="Excluir tarefa"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal Nova Tarefa */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-gray-100 flex justify-between items-center bg-indigo-50">
              <h3 className="text-base font-black text-indigo-950 flex items-center gap-2">
                <AlertTriangle size={17} className="text-indigo-600" /> Nova Tarefa / Lembrete
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg hover:bg-indigo-100 text-indigo-700 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-gray-600 uppercase mb-1">Título da Tarefa *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Conferir validade dos frios, Enviar carga balança..."
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 font-medium"
                />
              </div>
              <div>
                <label className="block font-bold text-gray-600 uppercase mb-1">Instruções / Detalhes</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Opcional..."
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-medium"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Para Quem?</label>
                  <select
                    value={assignedToId}
                    onChange={(e) => setAssignedToId(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-bold"
                  >
                    <option value="ALL">Todos da Equipe</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Prioridade</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as any)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-bold"
                  >
                    <option value="NORMAL">Normal</option>
                    <option value="IMPORTANT">Importante</option>
                    <option value="URGENT">Urgente (Com Alerta)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Data do Lembrete</label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Horário</label>
                  <input
                    type="time"
                    required
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-600 uppercase mb-1">Repetição</label>
                  <select
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value as any)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-bold"
                  >
                    <option value="NONE">Única (não repete)</option>
                    <option value="DAILY">Diária</option>
                    <option value="WEEKLY">Semanal</option>
                    <option value="MONTHLY">Mensal</option>
                  </select>
                </div>
                {recurrence !== "NONE" && (
                  <div>
                    <label className="block font-bold text-gray-600 uppercase mb-1">Repetições (Qtd)</label>
                    <input
                      type="number"
                      min={2}
                      max={12}
                      value={recurrenceCount}
                      onChange={(e) => setRecurrenceCount(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 font-mono font-bold"
                    />
                  </div>
                )}
              </div>
              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-2.5 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {saving ? "Salvando..." : "Enviar Tarefa"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
