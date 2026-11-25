"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Search,
  Printer,
  ExternalLink,
  CheckCircle2,
  ShieldAlert,
  Clock,
  ChevronRight,
  Maximize2,
  X,
  FileText,
} from "lucide-react";
import { POPS_CATALOG, type PopImage, type PopModule } from "@/data/pops-catalog";

function AnnotatedPopImage({
  img,
  showArrows = true,
  className = "",
}: {
  img: PopImage;
  showArrows?: boolean;
  className?: string;
}) {
  const annotations = img.annotations || [];
  return (
    <div className={`relative w-full overflow-hidden ${className}`}>
      <img src={img.src} alt={img.caption} className="w-full h-auto block" />
      {showArrows && annotations.length > 0 && (
        <svg
          viewBox="0 0 1400 860"
          className="absolute inset-0 w-full h-full pointer-events-none"
          preserveAspectRatio="none"
        >
          <defs>
            <marker
              id="pop-arrowhead"
              markerWidth="10"
              markerHeight="8"
              refX="8"
              refY="4"
              orient="auto"
            >
              <polygon points="0 0, 10 4, 0 8" fill="#ea580c" stroke="#ffffff" strokeWidth="1" />
            </marker>
          </defs>
          {annotations.map((ann) => {
            const boxWidth = Math.max(180, ann.label.length * 10.5 + 52);
            const boxCenterX = ann.lx + boxWidth / 2;
            const boxCenterY = ann.ly + 22;
            return (
              <g key={ann.num}>
                {/* Linha branca de contorno para contraste */}
                <line
                  x1={boxCenterX}
                  y1={boxCenterY}
                  x2={ann.tx}
                  y2={ann.ty}
                  stroke="#ffffff"
                  strokeWidth="7"
                  strokeLinecap="round"
                  opacity="0.9"
                />
                {/* Seta laranja */}
                <line
                  x1={boxCenterX}
                  y1={boxCenterY}
                  x2={ann.tx}
                  y2={ann.ty}
                  stroke="#ea580c"
                  strokeWidth="4"
                  strokeLinecap="round"
                  markerEnd="url(#pop-arrowhead)"
                />
                {/* Ponto alvo */}
                <circle cx={ann.tx} cy={ann.ty} r="7" fill="#ea580c" stroke="#ffffff" strokeWidth="2.5" />
                {/* Caixa da etiqueta */}
                <rect
                  x={ann.lx}
                  y={ann.ly}
                  width={boxWidth}
                  height="42"
                  rx="12"
                  fill="#0f172a"
                  stroke="#ea580c"
                  strokeWidth="2.5"
                />
                {/* Número */}
                <circle cx={ann.lx + 22} cy={ann.ly + 21} r="13" fill="#ea580c" />
                <text
                  x={ann.lx + 22}
                  y={ann.ly + 26}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="15"
                  fontWeight="900"
                >
                  {ann.num}
                </text>
                {/* Texto da etiqueta */}
                <text
                  x={ann.lx + 42}
                  y={ann.ly + 26}
                  fill="#ffffff"
                  fontSize="16"
                  fontWeight="700"
                >
                  {ann.label}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

function PopDetailBody({
  pop,
  onZoom,
  showArrows = true,
  hideOpenLink = false,
}: {
  pop: PopModule;
  onZoom: (img: PopImage) => void;
  showArrows?: boolean;
  hideOpenLink?: boolean;
}) {
  return (
    <div className="space-y-6">
      <div className="border-b border-gray-100 pb-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="bg-blue-600 text-white text-xs font-black px-2.5 py-1 rounded-lg">
              {pop.code}
            </span>
            <span className="bg-gray-100 text-gray-700 text-xs font-bold px-2.5 py-1 rounded-lg">
              Setor: {pop.sector}
            </span>
            <span className="bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold px-2.5 py-1 rounded-lg inline-flex items-center gap-1">
              <Clock size={12} /> {pop.frequency}
            </span>
          </div>
          <h2 className="text-xl font-black text-gray-900 pt-1">{pop.moduleName}</h2>
          <p className="text-sm text-gray-600 leading-relaxed">{pop.objective}</p>
        </div>
        {!hideOpenLink && (
          <Link
            href={pop.route}
            className="shrink-0 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 print:hidden"
          >
            Abrir Módulo <ExternalLink size={13} />
          </Link>
        )}
      </div>

      {/* Imagens Reais */}
      <div className="space-y-3">
        <h3 className="text-xs font-black uppercase tracking-wider text-gray-500">
          Telas Reais &amp; Fluxo Visual ({pop.images.length})
        </h3>
        <div
          className={`grid gap-4 ${
            pop.images.length > 1 ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"
          }`}
        >
          {pop.images.map((img, idx) => (
            <div
              key={idx}
              className="bg-gray-50 border border-gray-200 rounded-2xl overflow-hidden group"
            >
              <div className="relative bg-slate-100">
                <AnnotatedPopImage img={img} showArrows={showArrows} />
                <button
                  type="button"
                  onClick={() => onZoom(img)}
                  className="absolute top-2.5 right-2.5 bg-white/95 hover:bg-white text-gray-800 border border-gray-200 rounded-lg p-1.5 shadow-sm opacity-90 group-hover:opacity-100 cursor-pointer print:hidden"
                  title="Ampliar imagem"
                >
                  <Maximize2 size={14} />
                </button>
              </div>
              <div className="px-3.5 py-2.5 border-t border-gray-200 bg-white">
                <p className="text-xs font-bold text-gray-700">{img.caption}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Passo a Passo Operacional */}
      <div className="space-y-3">
        <h3 className="text-xs font-black uppercase tracking-wider text-gray-500">
          Passo a Passo Operacional
        </h3>
        <div className="grid grid-cols-1 gap-3">
          {pop.steps.map((step, sIdx) => (
            <div
              key={sIdx}
              className="bg-gray-50/70 border border-gray-200 rounded-2xl p-4 space-y-2"
            >
              <h4 className="text-sm font-black text-gray-900">{step.title}</h4>
              <ul className="space-y-1.5">
                {step.items.map((item, iIdx) => (
                  <li key={iIdx} className="text-xs text-gray-700 flex items-start gap-2 leading-relaxed">
                    <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* Regras de Ouro */}
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
        <h3 className="text-xs font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
          <ShieldAlert size={15} className="text-amber-600" /> Regras de Ouro &amp; Boas Práticas
        </h3>
        <ul className="space-y-1.5">
          {pop.goldenRules.map((rule, rIdx) => (
            <li key={rIdx} className="text-xs font-semibold text-amber-950 flex items-start gap-2">
              <span>•</span>
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function PopsPage() {
  const [selectedId, setSelectedId] = useState<string>(POPS_CATALOG[0].id);
  const [search, setSearch] = useState("");
  const [zoomImage, setZoomImage] = useState<PopImage | null>(null);
  const [printAllMode, setPrintAllMode] = useState(false);
  const [showArrows, setShowArrows] = useState(true);

  const filteredPops = POPS_CATALOG.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.moduleName.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      p.sector.toLowerCase().includes(q) ||
      p.objective.toLowerCase().includes(q) ||
      p.steps.some(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.items.some((i) => i.toLowerCase().includes(q))
      )
    );
  });

  const activePop: PopModule =
    filteredPops.find((p) => p.id === selectedId) || filteredPops[0] || POPS_CATALOG[0];

  const handlePrint = (all: boolean) => {
    setPrintAllMode(all);
    setTimeout(() => {
      window.print();
    }, 100);
  };

  return (
    <div className="w-full flex flex-col gap-5 pb-16">
      {/* Cabeçalho */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2.5">
            <BookOpen className="text-blue-600" size={24} />
            POPs &amp; Manuais Operacionais
          </h1>
          <p className="text-gray-500 text-sm mt-0.5">
            Procedimento Operacional Padrão com telas reais de todos os {POPS_CATALOG.length} módulos do sistema Empório Agrobelém.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative w-60">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar POP ou tarefa..."
              className="w-full bg-gray-50 border border-gray-200 focus:border-blue-500 focus:bg-white rounded-xl pl-9 pr-3 py-2 text-xs font-medium outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowArrows((v) => !v)}
            className={`px-3.5 py-2 rounded-xl font-bold text-xs border cursor-pointer ${
              showArrows
                ? "bg-orange-50 text-orange-800 border-orange-300"
                : "bg-gray-50 text-gray-600 border-gray-200"
            }`}
          >
            {showArrows ? "Setas: Visíveis" : "Setas: Ocultas"}
          </button>
          <button
            type="button"
            onClick={() => handlePrint(false)}
            className="bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Printer size={14} /> Imprimir este POP
          </button>
          <button
            type="button"
            onClick={() => handlePrint(true)}
            className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <FileText size={14} /> Manual Completo ({POPS_CATALOG.length})
          </button>
        </div>
      </div>

      {/* Layout Principal na Tela */}
      <div className={`grid grid-cols-1 lg:grid-cols-12 gap-5 items-start ${printAllMode ? "print:hidden" : ""}`}>
        {/* Menu Lateral de POPs */}
        <aside className="lg:col-span-4 bg-white border border-gray-200 rounded-2xl p-3 shadow-sm space-y-1.5 print:hidden">
          <div className="px-2 py-1.5 flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Módulos ({filteredPops.length})
            </span>
          </div>
          {filteredPops.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">
              Nenhum POP encontrado para &quot;{search}&quot;.
            </p>
          ) : (
            filteredPops.map((pop) => {
              const isSelected = activePop.id === pop.id;
              return (
                <button
                  key={pop.id}
                  type="button"
                  onClick={() => setSelectedId(pop.id)}
                  className={`w-full text-left px-3.5 py-3 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? "bg-blue-50 border-blue-300 text-blue-950 shadow-xs"
                      : "bg-white border-transparent hover:bg-gray-50 hover:border-gray-200 text-gray-700"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                          isSelected ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {pop.code}
                      </span>
                      <span className="text-[10px] font-bold uppercase text-gray-400 truncate">
                        {pop.sector}
                      </span>
                    </div>
                    <p className="text-xs font-bold mt-1 truncate">{pop.moduleName}</p>
                  </div>
                  <ChevronRight
                    size={15}
                    className={isSelected ? "text-blue-600 shrink-0" : "text-gray-300 shrink-0"}
                  />
                </button>
              );
            })
          )}
        </aside>

        {/* Conteúdo do POP Selecionado */}
        <main className="lg:col-span-8 bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
          <PopDetailBody pop={activePop} onZoom={setZoomImage} showArrows={showArrows} />
        </main>
      </div>

      {/* Área de Impressão do Manual Completo (visível apenas quando imprimir tudo) */}
      {printAllMode && (
        <div className="hidden print:block space-y-10">
          {POPS_CATALOG.map((pop, idx) => (
            <div key={pop.id} className={idx > 0 ? "break-before-page pt-4" : ""}>
              <PopDetailBody pop={pop} onZoom={setZoomImage} showArrows={showArrows} hideOpenLink />
            </div>
          ))}
        </div>
      )}

      {/* Modal de Zoom da Imagem */}
      {zoomImage && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={() => setZoomImage(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-6xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
              <p className="text-xs font-black text-gray-800">{zoomImage.caption}</p>
              <button
                type="button"
                onClick={() => setZoomImage(null)}
                className="p-1 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex justify-center">
              <AnnotatedPopImage img={zoomImage} showArrows={showArrows} className="max-w-5xl rounded-lg shadow-sm" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
