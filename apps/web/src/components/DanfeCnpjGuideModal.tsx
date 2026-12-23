"use client";

import { useState, useEffect } from "react";
import {
  FileText,
  Printer,
  Mail,
  Download,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  X,
  Sparkles,
  Building2,
} from "lucide-react";

const GUIDE_STORAGE_KEY = "CYBERTECH_DANFE_CNPJ_GUIDE_V1";

interface DanfeCnpjGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = [
  {
    badge: "Passo 1 de 4 · Identificação no PDV",
    title: "Cliente CNPJ gera DANFE (NF-e 55) automaticamente",
    description:
      "Ao selecionar um cliente cadastrado com CNPJ (14 dígitos) ou digitar o CNPJ no caixa, a opção \"Gerar DANFE (NF-e Modelo 55)\" já fica ativada na tela de pagamento.",
    highlight: "Não gera cupom fiscal (NFC-e) para esse cliente — a venda sai direto como NF-e.",
    icon: Building2,
    color: "indigo",
    previewTitle: "Na tela de Pagamento do PDV:",
    previewLines: [
      "✓ Cliente CNPJ identificado (14 dígitos)",
      "✓ Opção \"Gerar DANFE (NF-e Modelo 55)\" ativada",
      "✕ Cupom NFC-e desativado para esta venda",
    ],
  },
  {
    badge: "Passo 2 de 4 · Impressora do Caixa",
    title: "No caixa imprime só o Comprovante de Retirada",
    description:
      "Para não gastar bobina com cupom fiscal indevido, a impressora térmica (80mm) imprime apenas um pequeno Comprovante de Retirada de DANFE com o número da NF-e e a chave de acesso.",
    highlight: "Simples, rápido e claro para o operador e para o cliente.",
    icon: Printer,
    color: "blue",
    previewTitle: "Resumo impresso na bobina 80mm:",
    previewLines: [
      "COMPROVANTE DE RETIRADA — DANFE (NF-e 55)",
      "NF-e Nº 000123 · Série 001 · Total R$ 471,89",
      "Chave de Acesso + aviso de envio por e-mail / PDF",
    ],
  },
  {
    badge: "Passo 3 de 4 · Envio Automático ou Manual",
    title: "DANFE em PDF por E-mail ou Download na hora",
    description:
      "Se o cliente tiver e-mail cadastrado, o sistema envia o PDF da DANFE anexado automaticamente ao finalizar a venda. Se não tiver, você pode digitar um e-mail na hora ou baixar o PDF.",
    highlight: "Ideal para enviar rapidamente pelo WhatsApp ou e-mail manual.",
    icon: Mail,
    color: "emerald",
    previewTitle: "Na tela de Venda Concluída:",
    previewLines: [
      "✉ Envio automático para o e-mail do cadastro",
      "📥 Botão \"Baixar PDF\" (arquivo DANFE-NFe.pdf)",
      "✉ Campo rápido para enviar/reenviar por e-mail",
    ],
  },
  {
    badge: "Passo 4 de 4 · Reimpressão a qualquer momento",
    title: "Reimprimir DANFE no PDV ou no módulo Fiscal",
    description:
      "Precisa reimprimir a folha A4 da DANFE ou o comprovante de retirada? Use o botão \"Reimprimir DANFE\" logo após a venda no PDV ou acesse o menu Fiscal > Notas Emitidas.",
    highlight: "Tudo pronto para impressão A4, download em PDF ou envio.",
    icon: Download,
    color: "amber",
    previewTitle: "Onde reimprimir:",
    previewLines: [
      "🖨 PDV (Venda Concluída): Reimprimir DANFE / Retirada",
      "📄 Menu Fiscal > Notas Emitidas: Reimprimir & Baixar PDF",
      "🌐 Página da DANFE: Impressão direta em A4",
    ],
  },
] as const;

export function DanfeCnpjGuideModal({ open, onClose }: DanfeCnpjGuideModalProps) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  if (!open) return null;

  const current = STEPS[step];
  const Icon = current.icon;
  const isLast = step === STEPS.length - 1;

  const handleFinish = () => {
    try {
      localStorage.setItem(GUIDE_STORAGE_KEY, "seen");
    } catch {}
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-gray-200 rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Cabeçalho */}
        <div className="bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 px-6 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-white/15 rounded-xl">
              <Sparkles size={18} />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-100">
                Novidade no Sistema
              </div>
              <h2 className="text-base font-black leading-tight">
                Guia Rápido: DANFE para Cliente CNPJ
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={handleFinish}
            className="p-1.5 rounded-xl hover:bg-white/15 text-white/80 hover:text-white transition-colors cursor-pointer"
            title="Fechar guia"
          >
            <X size={18} />
          </button>
        </div>

        {/* Barra de progresso */}
        <div className="px-6 pt-4 flex gap-1.5">
          {STEPS.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              onClick={() => setStep(idx)}
              className={`h-1.5 flex-1 rounded-full transition-all cursor-pointer ${
                idx <= step ? "bg-indigo-600" : "bg-gray-200"
              }`}
              title={`Ir para passo ${idx + 1}`}
            />
          ))}
        </div>

        {/* Conteúdo */}
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center shrink-0">
              <Icon size={22} />
            </div>
            <div>
              <div className="text-[11px] font-extrabold text-indigo-600 uppercase tracking-wider">
                {current.badge}
              </div>
              <h3 className="text-lg font-black text-gray-900 leading-snug">
                {current.title}
              </h3>
            </div>
          </div>

          <p className="text-sm text-gray-600 leading-relaxed">
            {current.description}
          </p>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
            <div className="text-xs font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <FileText size={13} className="text-indigo-600" />
              <span>{current.previewTitle}</span>
            </div>
            <ul className="space-y-1.5">
              {current.previewLines.map((line) => (
                <li key={line} className="text-xs font-semibold text-slate-700">
                  {line}
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            <span>{current.highlight}</span>
          </div>
        </div>

        {/* Rodapé */}
        <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="px-3.5 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-200 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft size={15} /> Anterior
          </button>

          {!isLast ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
              className="px-5 py-2.5 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <span>Próximo</span>
              <ChevronRight size={15} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="px-5 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <CheckCircle2 size={15} />
              <span>Entendi, começar a usar!</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function useAutoDanfeCnpjGuide() {
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(GUIDE_STORAGE_KEY)) {
        setGuideOpen(true);
      }
    } catch {}
  }, []);

  return { guideOpen, setGuideOpen };
}
