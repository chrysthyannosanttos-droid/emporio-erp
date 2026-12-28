"use client";

import { useState, useEffect, useRef, Suspense, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Search, ShoppingCart, Trash2, CreditCard, Banknote, QrCode,
  Keyboard, Plus, Minus, X, FileText, Check, AlertCircle,
  TrendingDown, Package, Clock, User, Users, ChevronRight, Monitor,
  DollarSign, BarChart2, LogOut, RefreshCw, Zap, Download, Settings,
  Maximize2, Minimize2, Wifi, Volume2, Battery, Barcode, Tag, Key,
  Smartphone, Share2, MessageCircle, Mail, Copy, ExternalLink, Printer,
  Lock, Eye, EyeOff, ShieldCheck, BedDouble, Briefcase, ArrowLeft, LayoutDashboard, Loader2
} from "lucide-react";
import {
  buildReceiptText,
  buildWhatsAppUrl,
  buildSmsUrl,
  buildMailtoUrl,
  shortSaleNumber,
  ReceiptData,
} from "@/lib/receiptFormat";
import {
  getProductByBarcode,
  searchProducts,
  lookupBarcodeOnline,
  getProductsByCategory,
  getFullCatalogForOfflineSync
} from "@/actions/product";
import { getOrderById, getOrders } from "@/actions/order";
import { getHotelTabsWorkspace, addItemsToRoomTab, closeRoomTabFutureSale } from "@/actions/hotelTabs";
import { createSale } from "@/actions/sale";
import { sendDanfeEmailAction } from "@/actions/invoice";
import { saveCashClosing, openCashRegisterSessionAction, registerCashMovementAction } from "@/actions/cashClosing";
import { useHotkeys, hotkeyLabels, PDVHotkeys, defaultHotkeys } from "@/hooks/useHotkeys";
import { PdvSplashScreen } from "@/components/PdvSplashScreen";
import { CybertechBrand } from "@/components/CybertechBrand";
import { PdvConfigModal } from "@/components/PdvConfigModal";
import { DanfeCnpjGuideModal, useAutoDanfeCnpjGuide } from "@/components/DanfeCnpjGuideModal";
import { PdvAdjustSaleModal } from "@/components/PdvAdjustSaleModal";
import { ConcurrentSessionWatcher } from "@/components/ConcurrentSessionWatcher";
import { playScannerBeep, playDuplicateWarningSound } from "@/lib/pdvHardwareConfig";
import { activateTerminalOnline } from "@/actions/terminals";
import { getPdvOperators, verifyPdvPin, verifySupervisorPin } from "@/actions/users";
import { getCustomers } from "@/actions/customer";
import { logout } from "@/actions/auth";
import { testSefazConnectionAction, getFiscalConfig } from "@/actions/fiscalConfig";
import { getPdvScreensaverConfig } from "@/actions/pdvScreensaver";
import { getCompanyPaymentConfigAction } from "@/actions/company";
import {
  loadPdvPaymentConfig,
  savePdvPaymentConfig,
  PdvPaymentConfig,
  DEFAULT_PDV_PAYMENT_CONFIG,
  ALL_SUGGESTED_ACQUIRERS,
  ALL_SUGGESTED_BRANDS,
} from "@/lib/pdvPaymentConfig";

/* ─────────────────────────────────────────────
   Types
───────────────────────────────────────────── */
const PROMOTIONAL_ADS = [
  { title: "LEVE 3 PAGUE 2 HEINEKEN", desc: "Cerveja Heineken Long Neck 330ml - O item de menor valor sai inteiramente grátis!", badge: "OFERTA BOGO", color: "from-emerald-600 to-teal-500", imageUrl: "https://images.unsplash.com/photo-1600788886242-5c96aabe3757?q=80&w=600" },
  { title: "QUARTA DO HORTIFRÚTI", desc: "Toda a seção de FLV (Frutas, Legumes e Verduras) com 20% de desconto direto na balança!", badge: "DESCONTO ESPECIAL", color: "from-amber-600 to-orange-500", imageUrl: "https://images.unsplash.com/photo-1542838132-92c53300491e?q=80&w=600" },
  { title: "CADASTRE SEU CPF NA NOTA", desc: "Participe do nosso Clube de Vantagens e ganhe até 3% de cashback creditado na hora!", badge: "CASHBACK CRM", color: "from-indigo-600 to-purple-500", imageUrl: "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?q=80&w=600" },
  { title: "OFERTA RELÂMPAGO DO DIA", desc: "Leite UHT Integral (diversas marcas) com limite de 12 unidades por cliente por apenas R$ 3,89!", badge: "PROMO LIMITADA", color: "from-rose-600 to-pink-500", imageUrl: "https://images.unsplash.com/photo-1550583724-b2692b85b150?q=80&w=600" }
];


interface CartItem {
  id: string;
  name: string;
  price: number;
  basePrice?: number;
  unitsPerPack?: number;
  boxPrice?: number | null;
  isBoxPrice?: boolean;
  quantity: number;
  barcode: string;
  unit?: string;
}

function applyBoxPricing(item: CartItem, nextQty: number): CartItem {
  const basePrice = item.basePrice ?? item.price;
  const packQty = Number(item.unitsPerPack || 1);
  const boxTotal = Number(item.boxPrice || 0);
  if (packQty > 1 && boxTotal > 0 && nextQty >= packQty) {
    const unitFromBox = Number((boxTotal / packQty).toFixed(4));
    return { ...item, basePrice, quantity: nextQty, price: unitFromBox, isBoxPrice: true };
  }
  return { ...item, basePrice, quantity: nextQty, price: basePrice, isBoxPrice: false };
}

interface CashierSession {
  id: string;
  number: number;
  operator: string;
  openedAt: Date;
  initialBalance: number;
  sales: SessionSale[];
  withdrawals: Withdrawal[];
  supplements: Supplement[];
}

interface SessionSale {
  id: string;
  total: number;
  paymentMethod: string;
  at: Date;
}

interface Withdrawal {
  id: string;
  amount: number;
  reason: string;
  at: Date;
}

interface Supplement {
  id: string;
  amount: number;
  reason: string;
  at: Date;
}

interface OrderListItem {
  id: string;
  total: any;
  status: string;
  createdAt: Date;
  customer?: { name: string } | null;
  seller?: { name: string } | null;
}

/* ─────────────────────────────────────────────
   Constants
───────────────────────────────────────────── */
const PAYMENT_LABELS: Record<string, string> = {
  MONEY: "Dinheiro",
  PIX: "PIX",
  CREDIT_CARD: "Crédito",
  DEBIT_CARD: "Débito",
  VOUCHER: "Voucher",
  CREDIARIO: "Crediário Funcionário",
};

const PAYMENT_COLORS: Record<string, string> = {
  MONEY: "text-emerald-500",
  PIX: "text-sky-500",
  CREDIT_CARD: "text-violet-500",
  DEBIT_CARD: "text-blue-500",
  VOUCHER: "text-amber-500",
  CREDIARIO: "text-amber-600",
};

/* ─────────────────────────────────────────────
   Helpers
───────────────────────────────────────────── */
function fmt(v: number) {
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function useClock() {
  const [time, setTime] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return time;
}

function findInOfflineCatalog(query: string) {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem("CYBERTECH_OFFLINE_CATALOG") : null;
    if (!raw) return { product: null, products: [] };
    const catalog: any[] = JSON.parse(raw);
    const qClean = query.trim().toLowerCase();

    // 1. Código de barras exato ou código interno
    const exact = catalog.find(p => String(p.barcode || "").trim() === query || String(p.internalCode || "").trim() === query);
    if (exact) return { product: exact, products: [exact] };

    // 2. Busca por nome aproximado
    const matches = catalog.filter(p =>
      String(p.name || "").toLowerCase().includes(qClean) ||
      String(p.barcode || "").includes(query)
    );
    if (matches.length > 0) {
      return { product: matches.length === 1 ? matches[0] : null, products: matches };
    }
  } catch {}
  return { product: null, products: [] };
}

async function syncOfflineCatalog(companyId?: string) {
  try {
    const res = await getFullCatalogForOfflineSync(companyId);
    if (res.success && res.products) {
      localStorage.setItem("CYBERTECH_OFFLINE_CATALOG", JSON.stringify(res.products));
      localStorage.setItem("CYBERTECH_OFFLINE_CATALOG_SYNC_AT", new Date().toISOString());
      console.log(`[CyberSync] Catálogo offline atualizado: ${res.products.length} itens.`);
      return res.products;
    }
  } catch (err) {
    console.warn("[CyberSync] Não foi possível atualizar catálogo offline (offline):", err);
  }
  return [];
}

/* ─────────────────────────────────────────────
   Sugestão Visual de Troco (Notas e Moedas BR)
───────────────────────────────────────────── */
interface CurrencyPiece {
  value: number;
  label: string;
  shortLabel: string;
  type: 'note' | 'coin';
  gradientFrom: string;
  gradientTo: string;
  accentColor: string;
  textColor: string;
  borderColor: string;
}

const CURRENCY_PIECES: CurrencyPiece[] = [
  { value: 200, label: 'R$ 200', shortLabel: '200', type: 'note', gradientFrom: '#8B9DAF', gradientTo: '#C4CED8', accentColor: '#6B7F94', textColor: '#3B4A5A', borderColor: '#7B8FA2' },
  { value: 100, label: 'R$ 100', shortLabel: '100', type: 'note', gradientFrom: '#4DB8C7', gradientTo: '#A8DDE5', accentColor: '#2A9AAD', textColor: '#1A6B78', borderColor: '#3BAABB' },
  { value: 50, label: 'R$ 50', shortLabel: '50', type: 'note', gradientFrom: '#E8955A', gradientTo: '#F5C9A0', accentColor: '#D47835', textColor: '#8B4513', borderColor: '#D98C52' },
  { value: 20, label: 'R$ 20', shortLabel: '20', type: 'note', gradientFrom: '#E8C54A', gradientTo: '#F5E4A0', accentColor: '#D4A827', textColor: '#8B7000', borderColor: '#D9B63E' },
  { value: 10, label: 'R$ 10', shortLabel: '10', type: 'note', gradientFrom: '#E07070', gradientTo: '#F5B8B8', accentColor: '#C04040', textColor: '#8B2020', borderColor: '#D06060' },
  { value: 5, label: 'R$ 5', shortLabel: '5', type: 'note', gradientFrom: '#B080D0', gradientTo: '#D8C0E8', accentColor: '#9060B0', textColor: '#5A3070', borderColor: '#A070C0' },
  { value: 2, label: 'R$ 2', shortLabel: '2', type: 'note', gradientFrom: '#7090C0', gradientTo: '#B8CCE0', accentColor: '#5070A0', textColor: '#2A4060', borderColor: '#6080B0' },
  { value: 1, label: 'R$ 1', shortLabel: '1', type: 'coin', gradientFrom: '#D4A844', gradientTo: '#F0D080', accentColor: '#B88C2A', textColor: '#705010', borderColor: '#C89838' },
  { value: 0.50, label: 'R$ 0,50', shortLabel: '0,50', type: 'coin', gradientFrom: '#C0C0C0', gradientTo: '#E8E8E8', accentColor: '#A0A0A0', textColor: '#606060', borderColor: '#B0B0B0' },
  { value: 0.25, label: 'R$ 0,25', shortLabel: '0,25', type: 'coin', gradientFrom: '#B8B0A0', gradientTo: '#D8D0C4', accentColor: '#989080', textColor: '#585048', borderColor: '#A8A090' },
  { value: 0.10, label: 'R$ 0,10', shortLabel: '0,10', type: 'coin', gradientFrom: '#C8A838', gradientTo: '#E8D078', accentColor: '#A88C20', textColor: '#685010', borderColor: '#B89830' },
  { value: 0.05, label: 'R$ 0,05', shortLabel: '0,05', type: 'coin', gradientFrom: '#B08040', gradientTo: '#D0A868', accentColor: '#906828', textColor: '#604018', borderColor: '#A07038' },
];

function getChangeBreakdown(amount: number): { piece: CurrencyPiece; count: number }[] {
  const result: { piece: CurrencyPiece; count: number }[] = [];
  let remaining = Math.round(amount * 100);
  for (const piece of CURRENCY_PIECES) {
    const cents = Math.round(piece.value * 100);
    const count = Math.floor(remaining / cents);
    if (count > 0) {
      result.push({ piece, count });
      remaining -= count * cents;
    }
  }
  return result;
}

function NoteMini({ piece, count }: { piece: CurrencyPiece; count: number }) {
  return (
    <div className="relative group">
      <div
        style={{
          background: `linear-gradient(135deg, ${piece.gradientFrom} 0%, ${piece.gradientTo} 60%, ${piece.gradientFrom} 100%)`,
          borderColor: piece.borderColor,
          width: '100px',
          height: '52px',
        }}
        className="border-2 rounded-md relative overflow-hidden shadow-md hover:shadow-lg transition-shadow cursor-default"
      >
        {/* Watermark circle pattern */}
        <div
          style={{
            background: `radial-gradient(circle at 25% 50%, ${piece.gradientTo}80 0%, transparent 45%)`,
          }}
          className="absolute inset-0 pointer-events-none"
        />
        {/* Effigy silhouette (left side) */}
        <div
          style={{
            background: `radial-gradient(ellipse at 50% 40%, ${piece.accentColor}40 0%, transparent 70%)`,
            width: '32px',
            height: '40px',
            left: '6px',
            top: '6px',
          }}
          className="absolute rounded-full pointer-events-none"
        />
        {/* Head silhouette */}
        <svg viewBox="0 0 30 40" style={{ position: 'absolute', left: '8px', top: '6px', width: '24px', height: '36px', opacity: 0.25 }}>
          <ellipse cx="15" cy="12" rx="8" ry="10" fill={piece.textColor} />
          <path d="M7 22 Q15 18 23 22 L23 38 Q15 35 7 38 Z" fill={piece.textColor} />
          <path d="M10 6 Q12 2 15 1 Q18 2 20 6" fill="none" stroke={piece.textColor} strokeWidth="1.5" />
        </svg>
        {/* Denomination number (top right) */}
        <div
          style={{ color: piece.textColor }}
          className="absolute top-1 right-2 font-black leading-none"
        >
          <span className="text-lg">{piece.shortLabel}</span>
        </div>
        {/* "REAIS" text */}
        <div
          style={{ color: piece.textColor }}
          className="absolute bottom-1 left-2"
        >
          <span className="text-[6px] font-bold tracking-widest opacity-60">REAIS</span>
        </div>
        {/* Value bottom-right */}
        <div
          style={{ color: piece.textColor }}
          className="absolute bottom-0.5 right-2"
        >
          <span className="text-[7px] font-bold opacity-50">{piece.label}</span>
        </div>
        {/* Decorative line pattern */}
        <div
          style={{
            background: `repeating-linear-gradient(90deg, ${piece.accentColor}08, ${piece.accentColor}08 1px, transparent 1px, transparent 4px)`,
          }}
          className="absolute inset-0 pointer-events-none"
        />
        {/* Inner border decoration */}
        <div
          style={{ borderColor: `${piece.accentColor}30` }}
          className="absolute inset-[3px] border border-dashed rounded-sm pointer-events-none"
        />
      </div>
      {/* Count badge */}
      {count > 1 && (
        <span
          style={{ background: piece.accentColor }}
          className="absolute -top-2 -right-2 text-white text-[10px] font-black w-6 h-6 rounded-full flex items-center justify-center shadow-lg z-20 border-2 border-white/30"
        >
          {count}x
        </span>
      )}
    </div>
  );
}

function CoinMini({ piece, count }: { piece: CurrencyPiece; count: number }) {
  return (
    <div className="relative">
      <div
        style={{
          background: `radial-gradient(circle at 40% 35%, ${piece.gradientTo} 0%, ${piece.gradientFrom} 70%, ${piece.accentColor} 100%)`,
          borderColor: piece.borderColor,
          boxShadow: `inset 0 2px 6px ${piece.gradientTo}80, inset 0 -2px 4px ${piece.accentColor}60, 0 3px 8px rgba(0,0,0,0.4)`,
          width: '44px',
          height: '44px',
        }}
        className="border-2 rounded-full flex flex-col items-center justify-center relative overflow-hidden cursor-default"
      >
        {/* Inner ring */}
        <div
          style={{ borderColor: `${piece.accentColor}50` }}
          className="absolute inset-[4px] rounded-full border pointer-events-none"
        />
        {/* Value */}
        <span style={{ color: piece.textColor }} className="text-[9px] font-black leading-none relative z-10">
          {piece.shortLabel}
        </span>
        {/* Star pattern */}
        <div
          style={{ color: piece.textColor }}
          className="absolute bottom-[6px] text-[5px] opacity-40 font-bold"
        >
          ★
        </div>
      </div>
      {count > 1 && (
        <span
          style={{ background: piece.accentColor }}
          className="absolute -top-1 -right-1 text-white text-[10px] font-black w-5 h-5 rounded-full flex items-center justify-center shadow-lg z-20 border border-white/30"
        >
          {count}x
        </span>
      )}
    </div>
  );
}

function ChangeVisual({ amount }: { amount: number }) {
  if (amount <= 0) return null;
  const breakdown = getChangeBreakdown(amount);
  if (breakdown.length === 0) return null;
  const notes = breakdown.filter(b => b.piece.type === 'note');
  const coins = breakdown.filter(b => b.piece.type === 'coin');

  return (
    <div className="mt-4 space-y-4">
      <div className="text-slate-500 text-[10px] font-bold tracking-widest text-center uppercase">Sugestão de Troco</div>
      {notes.length > 0 && (
        <div className="flex flex-wrap gap-3 justify-center">
          {notes.map(({ piece, count }) => (
            <NoteMini key={piece.value} piece={piece} count={count} />
          ))}
        </div>
      )}
      {coins.length > 0 && (
        <div className="flex flex-wrap gap-2 justify-center">
          {coins.map(({ piece, count }) => (
            <CoinMini key={piece.value} piece={piece} count={count} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   Select Cashier Screen
───────────────────────────────────────────── */
function SelectCashierScreen({ onSelect, autoCaixa }: { onSelect: (session: CashierSession, pausedData?: any) => void, autoCaixa: string | null }) {
  const [cashiers] = useState<CashierSession[]>([
    { id: "cx1", number: 1, operator: "Maria Silva", openedAt: new Date(), initialBalance: 200, sales: [], withdrawals: [], supplements: [] },
    { id: "cx2", number: 2, operator: "João Santos", openedAt: new Date(), initialBalance: 200, sales: [], withdrawals: [], supplements: [] },
    { id: "cx3", number: 3, operator: "Ana Costa", openedAt: new Date(), initialBalance: 150, sales: [], withdrawals: [], supplements: [] },
    { id: "cx4", number: 4, operator: "Carlos Lima", openedAt: new Date(), initialBalance: 200, sales: [], withdrawals: [], supplements: [] },
    { id: "cx5", number: 5, operator: "Livre", openedAt: new Date(), initialBalance: 0, sales: [], withdrawals: [], supplements: [] },
    { id: "cx6", number: 6, operator: "Livre", openedAt: new Date(), initialBalance: 0, sales: [], withdrawals: [], supplements: [] },
  ]);

  const OPERATORS = [
    { name: "Maria Silva", pin: "1234", role: "Operador Líder" },
    { name: "João Santos", pin: "2345", role: "Operador de Caixa" },
    { name: "Ana Costa", pin: "3456", role: "Operador de Caixa" },
    { name: "Carlos Lima", pin: "4567", role: "Fiscal de Caixa" },
  ];

  const [operatorsList, setOperatorsList] = useState<any[]>(OPERATORS);
  const [selectedTerminal, setSelectedTerminal] = useState<CashierSession | null>(null);
  const [configuredTerminalNum, setConfiguredTerminalNum] = useState<string | null>(null);
  const [isChangingTerminal, setIsChangingTerminal] = useState(false);
  const [operatorLogin, setOperatorLogin] = useState("");
  const [operatorPassword, setOperatorPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [pausedMap, setPausedMap] = useState<Record<string, any>>({});
  const time = useClock();
  const [host, setHost] = useState("");

  // Estado de Ativação Online do Terminal por Código
  const [terminalConfig, setTerminalConfig] = useState<{
    id?: string;
    code?: string;
    name?: string;
    cashierNumber?: number;
    companyName?: string;
    storeName?: string;
    token?: string | null;
  } | null>(null);
  const [activationCodeInput, setActivationCodeInput] = useState("");
  const [isActivating, setIsActivating] = useState(false);
  const [activationError, setActivationError] = useState("");
  const [showManualSelection, setShowManualSelection] = useState(false);

  useEffect(() => {
    setHost(window.location.hostname);
    try {
      const saved = localStorage.getItem("EMPORIO_PAUSED_SESSIONS");
      if (saved) setPausedMap(JSON.parse(saved));
    } catch { }

    // Carrega operadores reais cadastrados na nuvem para este cliente
    getPdvOperators().then(res => {
      if (res.operators && res.operators.length > 0) {
        setOperatorsList(res.operators);
        try {
          localStorage.setItem("CYBERTECH_PDV_OPERATORS", JSON.stringify(res.operators));
        } catch {}
      } else {
        const cached = localStorage.getItem("CYBERTECH_PDV_OPERATORS");
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (parsed.length > 0) {
              setOperatorsList(parsed);
            }
          } catch {}
        }
      }
    }).catch(() => {
      const cached = localStorage.getItem("CYBERTECH_PDV_OPERATORS");
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed.length > 0) {
            setOperatorsList(parsed);
          }
        } catch {}
      }
    });

    // 1. Tenta carregar ativação oficial por código
    try {
      const savedConfig = localStorage.getItem("CYBERTECH_TERMINAL_CONFIG");
      if (savedConfig) {
        const parsed = JSON.parse(savedConfig);
        setTerminalConfig(parsed);
        syncOfflineCatalog(parsed.companyId);
        const cxNum = String(parsed.cashierNumber || 1);
        setConfiguredTerminalNum(cxNum);
        const cx = cashiers.find(c => c.number.toString() === cxNum) || {
          id: `cx-${cxNum}`,
          number: parsed.cashierNumber || 1,
          operator: OPERATORS[0].name,
          openedAt: new Date(),
          initialBalance: 200,
          sales: [],
          withdrawals: [],
          supplements: []
        };
        setSelectedTerminal(cx);
        return;
      }
    } catch { }

    // 2. Se houver parâmetro na URL ou número fixo antigo
    const initialCaixa = autoCaixa || (typeof window !== "undefined" ? localStorage.getItem("EMPORIO_TERMINAL_CAIXA") : null);
    if (initialCaixa) {
      setConfiguredTerminalNum(initialCaixa);
      try {
        localStorage.setItem("EMPORIO_TERMINAL_CAIXA", initialCaixa);
      } catch { }
      const cx = cashiers.find(c => c.number.toString() === initialCaixa);
      if (cx) setSelectedTerminal(cx);
    }
  }, [autoCaixa, cashiers]);

  const handleActivationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activationCodeInput.trim()) return;
    setIsActivating(true);
    setActivationError("");

    const res = await activateTerminalOnline(activationCodeInput.trim());
    setIsActivating(false);

    if (res.success && res.terminal) {
      setTerminalConfig(res.terminal);
      const cxNum = String(res.terminal.cashierNumber || 1);
      setConfiguredTerminalNum(cxNum);
      try {
        localStorage.setItem("CYBERTECH_TERMINAL_CONFIG", JSON.stringify(res.terminal));
        localStorage.setItem("EMPORIO_TERMINAL_CAIXA", cxNum);
      } catch {}

      // Baixa catálogo completo para permitir vendas 100% offline no caixa
      syncOfflineCatalog(res.terminal.companyId);

      const cx = cashiers.find(c => c.number.toString() === cxNum) || {
        id: `cx-${cxNum}`,
        number: res.terminal.cashierNumber || 1,
        operator: OPERATORS[0].name,
        openedAt: new Date(),
        initialBalance: 200,
        sales: [],
        withdrawals: [],
        supplements: []
      };
      setSelectedTerminal(cx);
      setIsChangingTerminal(false);
    } else {
      setActivationError(res.error || "Código de ativação inválido.");
    }
  };

  const handleUnlinkTerminal = () => {
    if (confirm("Deseja realmente desvincular este terminal? O caixa precisará de um novo código de ativação para operar.")) {
      try {
        localStorage.removeItem("CYBERTECH_TERMINAL_CONFIG");
        localStorage.removeItem("EMPORIO_TERMINAL_CAIXA");
      } catch {}
      setTerminalConfig(null);
      setSelectedTerminal(null);
      setConfiguredTerminalNum(null);
      setIsChangingTerminal(false);
      setActivationCodeInput("");
      setActivationError("");
    }
  };

  const handleSelectCashier = (cx: CashierSession) => {
    setSelectedTerminal(cx);
    setConfiguredTerminalNum(cx.number.toString());
    try {
      localStorage.setItem("EMPORIO_TERMINAL_CAIXA", cx.number.toString());
    } catch { }
    setIsChangingTerminal(false);
    setOperatorPassword("");
    setLoginError("");
    onSelect(cx);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTerminal) return;

    const opLogin = operatorLogin.trim();
    if (!opLogin) {
      setLoginError("Informe o usuário ou login");
      return;
    }

    if (!operatorPassword.trim()) {
      setLoginError("Digite sua senha ou PIN de acesso");
      return;
    }

    setIsLoggingIn(true);
    setLoginError("");

    try {
      const verifyRes = await verifyPdvPin({ userName: opLogin, pin: operatorPassword.trim() });
      if (!verifyRes.success) {
        setIsLoggingIn(false);
        setLoginError(verifyRes.error || "Usuário ou senha incorretos.");
        return;
      }

      const confirmedOperatorName = verifyRes.userName || opLogin;
      const paused = pausedMap[confirmedOperatorName] || pausedMap[opLogin];
      if (paused) {
        const updated = { ...pausedMap };
        delete updated[confirmedOperatorName];
        delete updated[opLogin];
        setPausedMap(updated);
        try {
          localStorage.setItem("EMPORIO_PAUSED_SESSIONS", JSON.stringify(updated));
        } catch { }
      }

      setIsLoggingIn(false);
      onSelect({
        ...selectedTerminal,
        operator: confirmedOperatorName,
        sales: paused?.session?.sales || selectedTerminal.sales,
        initialBalance: paused?.session?.initialBalance || (selectedTerminal.initialBalance || 200)
      }, paused);
    } catch (err: any) {
      setIsLoggingIn(false);
      setLoginError(err.message || "Erro de conexão ao autenticar.");
    }
  };

  const downloadShortcut = (cx: CashierSession, e: React.MouseEvent) => {
    e.stopPropagation();
    const url = `${window.location.origin}/pdv?caixa=${cx.number}`;
    const content = `[InternetShortcut]\nURL=${url}\nIconIndex=0`;
    const blob = new Blob([content], { type: "application/octet-stream" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.style.display = "none";
    a.href = href;
    a.download = `Caixa_${String(cx.number).padStart(2, "0")}.url`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(href);
    }, 100);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#dce7f7] text-gray-800 overflow-hidden relative select-none">

      {/* Top bar */}
      <div className="relative z-10 bg-white border-b border-gray-200 px-4 sm:px-8 py-3 sm:py-4 flex justify-between items-center shadow-sm">
        <div className="flex items-center gap-3 sm:gap-4">
          <CybertechBrand size="sm" />
          <span className="hidden sm:inline text-gray-400 text-sm border-l border-gray-200 pl-3 font-medium">Abertura de Turno / Caixa</span>
          <a
            href="/"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition-colors"
          >
            <ArrowLeft size={14} />
            <span>Voltar ao Sistema</span>
          </a>
        </div>
        <div className="text-right">
          <div className="text-gray-800 text-lg sm:text-2xl font-black tracking-tight" suppressHydrationWarning>
            {time.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          </div>
          <div className="text-gray-400 text-[10px] sm:text-xs font-semibold capitalize" suppressHydrationWarning>
            {time.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })}
          </div>
        </div>
      </div>

      {/* DEDICATED DIRECT LOGIN SCREEN (When terminal is configured) */}
      {selectedTerminal && !isChangingTerminal ? (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-6 animate-in fade-in duration-200">
          <div className="bg-white border border-gray-200 rounded-3xl p-8 shadow-2xl max-w-md w-full text-gray-800 space-y-6">

            {/* Header info */}
            <div className="text-center space-y-2 pb-4 border-b border-gray-100">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-extrabold uppercase tracking-widest shadow-2xs">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse"></span>
                Terminal Caixa {String(selectedTerminal.number).padStart(2, "0")} Vinculado
                {terminalConfig?.companyName ? ` — ${terminalConfig.companyName}` : ""}
              </div>
              <h2 className="text-2xl font-black text-gray-900 tracking-tight">Identificação do Operador</h2>
              <p className="text-xs text-gray-500">Informe seu login e senha para iniciar o atendimento.</p>
            </div>

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {/* Usuário / Login */}
              <div>
                <label className="block text-xs font-black text-gray-700 uppercase tracking-wider mb-1.5">
                  Usuário / Login
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                    <User size={18} />
                  </div>
                  <input
                    type="text"
                    value={operatorLogin}
                    onChange={e => {
                      setOperatorLogin(e.target.value);
                      setLoginError("");
                    }}
                    placeholder="Digite seu usuário ou e-mail"
                    autoFocus
                    required
                    className="w-full pl-10 pr-4 py-3 bg-gray-50 border-2 border-gray-200 focus:border-blue-600 focus:bg-white rounded-2xl outline-none font-semibold text-gray-900 text-sm shadow-2xs transition-all placeholder:text-gray-400"
                  />
                </div>
              </div>

              {/* Senha / PIN */}
              <div>
                <label className="block text-xs font-black text-gray-700 uppercase tracking-wider mb-1.5">
                  Senha / PIN de Acesso
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                    <Lock size={18} />
                  </div>
                  <input
                    type={showPassword ? "text" : "password"}
                    value={operatorPassword}
                    onChange={e => {
                      setOperatorPassword(e.target.value);
                      setLoginError("");
                    }}
                    placeholder="Digite sua senha ou PIN"
                    required
                    className="w-full pl-10 pr-11 py-3 bg-gray-50 border-2 border-gray-200 focus:border-blue-600 focus:bg-white rounded-2xl outline-none font-semibold text-gray-900 text-sm shadow-2xs transition-all placeholder:text-gray-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Turno pausado detectado */}
              {operatorLogin.trim() && pausedMap[operatorLogin.trim()] && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-900 flex items-center gap-3">
                  <span className="text-xl">🔄</span>
                  <div>
                    <strong className="font-bold">Turno pausado detectado!</strong>
                    <p className="text-[11px] text-amber-800">
                      Seu carrinho anterior e vendas serão restaurados ao entrar.
                    </p>
                  </div>
                </div>
              )}

              {/* Mensagem de Erro */}
              {loginError && (
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 text-xs font-bold text-rose-700 flex items-center gap-2">
                  <AlertCircle size={16} className="shrink-0 text-rose-600" />
                  <span>{loginError}</span>
                </div>
              )}

              {/* Botão de Entrar */}
              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-extrabold text-sm uppercase tracking-wider rounded-2xl transition-all shadow-md shadow-blue-500/20 cursor-pointer flex items-center justify-center gap-2"
              >
                {isLoggingIn ? (
                  <>
                    <RefreshCw size={18} className="animate-spin" />
                    <span>Entrando...</span>
                  </>
                ) : (
                  <>
                    <Check size={18} />
                    <span>Entrar no Caixa {String(selectedTerminal.number).padStart(2, "0")}</span>
                  </>
                )}
              </button>
            </form>

            <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-xs font-bold text-gray-500">
              <button
                type="button"
                onClick={handleUnlinkTerminal}
                className="hover:text-red-600 transition-colors cursor-pointer flex items-center gap-1.5"
                title="Desvincular esta máquina do cliente"
              >
                <span>Desvincular Máquina</span>
              </button>
              <button
                type="button"
                onClick={() => setIsChangingTerminal(true)}
                className="hover:text-blue-600 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Settings size={14} />
                <span>Trocar Código / Terminal</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* SELEÇÃO DIRETA DO TERMINAL SEM CÓDIGO DE ATIVAÇÃO */
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-8 animate-in fade-in duration-150">
          <div className="w-full max-w-5xl">
            <div className="text-center mb-8">
              <span className="text-xs font-black text-blue-600 uppercase tracking-widest bg-blue-50 px-3 py-1 rounded-full border border-blue-200">
                Seleção de Caixa PDV
              </span>
              <h1 className="text-gray-900 text-3xl font-black tracking-tight mt-2 mb-1">Selecione o Caixa para Iniciar</h1>
              <p className="text-gray-500 text-sm">
                Clique no caixa desejado para entrar imediatamente no sistema de vendas.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
              {cashiers.map(cx => (
                <button
                  key={cx.id}
                  onClick={() => handleSelectCashier(cx)}
                  className={`relative overflow-hidden border-2 p-6 rounded-2xl transition-all text-left group shadow-sm bg-white cursor-pointer hover:border-blue-500 hover:shadow-lg ${configuredTerminalNum === cx.number.toString()
                      ? "border-blue-600 ring-2 ring-blue-100 shadow-md"
                      : "border-gray-200"
                    }`}
                >
                  <div className="flex items-start justify-between mb-4 relative z-10">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-xl flex items-center justify-center text-xl font-black bg-blue-600 text-white shadow-md shadow-blue-500/20">
                        {String(cx.number).padStart(2, "0")}
                      </div>
                      <div>
                        <div className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">TERMINAL</div>
                        <div className="text-gray-900 font-black text-lg">Caixa {String(cx.number).padStart(2, "0")}</div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5">
                      <span className="text-xs font-bold text-blue-600 group-hover:translate-x-1 transition-transform">
                        Fixar nesta máquina ➔
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 relative z-10 pt-2 border-t border-gray-100">
                    <User size={15} className="text-gray-400" />
                    <span className="text-xs font-semibold text-gray-600">Padrão: {cx.operator}</span>
                  </div>
                </button>
              ))}
            </div>

            {selectedTerminal && isChangingTerminal && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setIsChangingTerminal(false)}
                  className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  Cancelar e voltar para Caixa {String(selectedTerminal.number).padStart(2, "0")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   Main PDV Container
───────────────────────────────────────────── */
function PDVContainer() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialOrderId = searchParams.get("orderId");
  const autoCaixa = searchParams.get("caixa");

  // Splash Screen desativada para carregamento instantâneo do PDV
  const [showSplash, setShowSplash] = useState(false);

  const genClientReqId = () =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `PDV-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const [isFinalizing, setIsFinalizing] = useState(false);
  const isFinalizingRef = useRef(false);
  const isSyncingOfflineRef = useRef(false);
  const checkoutIdempotencyKeyRef = useRef<string>(genClientReqId());

  // Session - Inicia diretamente no PDV pronto para vendas
  const [session, setSession] = useState<CashierSession | null>(() => {
    let savedNum = 1;
    let savedOp = "Operador de Caixa";
    if (typeof window !== "undefined") {
      try {
        const savedCaixa = localStorage.getItem("EMPORIO_TERMINAL_CAIXA");
        if (savedCaixa) savedNum = parseInt(savedCaixa, 10) || 1;
        const savedConfig = localStorage.getItem("CYBERTECH_TERMINAL_CONFIG");
        if (savedConfig) {
          const parsed = JSON.parse(savedConfig);
          if (parsed.cashierNumber) savedNum = parsed.cashierNumber;
          if (parsed.companyName) savedOp = parsed.companyName;
        }
      } catch { }
    }
    return {
      id: `cx-${savedNum}`,
      number: savedNum,
      operator: savedOp,
      openedAt: new Date(),
      initialBalance: 200,
      sales: [],
      withdrawals: [],
      supplements: []
    };
  });

  useEffect(() => {
    // Sincroniza catálogo offline em segundo plano para operação ultrarrápida
    syncOfflineCatalog();

    // Obtém nome do operador autenticado na sessão web e garante abertura registrada no banco
    fetch("/api/auth/session-check")
      .then(res => res.json())
      .then(data => {
        if (data.valid && data.userName) {
          setSession(prev => prev ? { ...prev, operator: data.userName } : null);
        }
      })
      .catch(() => {});

    openCashRegisterSessionAction(200).then((regRes) => {
      if (regRes?.success && regRes.openingTime) {
        setSession(prev => prev ? { ...prev, openedAt: new Date(regRes.openingTime as string) } : null);
      }
    }).catch(() => {});
  }, []);

  // Cart
  const [cart, setCart] = useState<CartItem[]>([]);
  const [barcodeInput, setBarcodeInput] = useState("");
  const [multiplier, setMultiplier] = useState(1);
  const [discountInput, setDiscountInput] = useState("0");
  const [subtotal, setSubtotal] = useState(0);
  const [total, setTotal] = useState(0);
  const [linkedOrderId, setLinkedOrderId] = useState<string | null>(null);

  // UI state
  const [errorMessage, setErrorMessage] = useState("");
  const [duplicateWarningMsg, setDuplicateWarningMsg] = useState("");
  const [storeFiscal, setStoreFiscal] = useState<{
    companyName: string;
    tradeName?: string | null;
    cnpj: string;
    ie?: string | null;
    street?: string | null;
    number?: string | null;
    district?: string | null;
    city?: string | null;
    state?: string | null;
    zipCode?: string | null;
    phone?: string | null;
  } | null>(null);

  useEffect(() => {
    getFiscalConfig()
      .then((res) => {
        if (res?.config) {
          setStoreFiscal({
            companyName: res.config.companyName,
            tradeName: res.config.tradeName,
            cnpj: res.config.cnpj,
            ie: res.config.ie,
            street: res.config.street,
            number: res.config.number,
            district: res.config.district,
            city: res.config.city,
            state: res.config.state,
            zipCode: res.config.zipCode,
            phone: (res.config as any).phone || null,
          });
        }
      })
      .catch(() => {});
  }, []);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [onlineLookup, setOnlineLookup] = useState<{ name: string; source: string; barcode: string; imageUrl?: string } | null>(null);
  const [lookingOnline, setLookingOnline] = useState(false);

  // Category quick filter & Sample products
  const [selectedCategory, setSelectedCategory] = useState("Todos");
  const [categoryProducts, setCategoryProducts] = useState<any[]>([]);
  const [loadingCategoryProducts, setLoadingCategoryProducts] = useState(false);
  const [viewMode, setViewMode] = useState<"cart" | "catalog">("cart");

  // Pause PDV & Multi-operator shift switching
  const [isPaused, setIsPaused] = useState(false);
  const [pausePin, setPausePin] = useState("");
  const [pauseError, setPauseError] = useState("");
  const [pausedSessions, setPausedSessions] = useState<Record<string, any>>({});

  useEffect(() => {
    try {
      const saved = localStorage.getItem("EMPORIO_PAUSED_SESSIONS");
      if (saved) setPausedSessions(JSON.parse(saved));
    } catch { }
  }, []);

  const handlePausePDV = () => {
    setIsPaused(true);
    setPausePin("");
    setPauseError("");
  };

  const handleResumePDV = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (pausePin.length >= 4) {
      setIsPaused(false);
      setPausePin("");
      setPauseError("");
    } else {
      setPauseError("Digite o PIN de 4 dígitos para destravar");
    }
  };

  const handleSwitchOperator = () => {
    if (!session) return;
    const updated = {
      ...pausedSessions,
      [session.operator]: {
        session,
        cart,
        discountInput,
        linkedOrderId,
        pausedAt: new Date().toISOString()
      }
    };
    setPausedSessions(updated);
    try {
      localStorage.setItem("EMPORIO_PAUSED_SESSIONS", JSON.stringify(updated));
    } catch { }

    setSession(null);
    setCart([]);
    setIsPaused(false);
    setPausePin("");
  };

  // Sincronização automática de vendas offline quando a conexão com a nuvem é restabelecida
  useEffect(() => {
    const handleSyncOfflineSales = async () => {
      if (isSyncingOfflineRef.current) return;
      isSyncingOfflineRef.current = true;
      try {
        const raw = localStorage.getItem("CYBERTECH_OFFLINE_SALES_QUEUE");
        if (!raw) return;
        const queue: any[] = JSON.parse(raw);
        if (!Array.isArray(queue) || queue.length === 0) return;

        console.log(`[CyberSync] Sincronizando ${queue.length} vendas da contingência offline com a nuvem...`);
        const remaining: any[] = [];
        for (const item of queue) {
          try {
            const res = await createSale({
              items: item.items,
              paymentMethod: item.paymentMethod,
              payments: item.payments,
              discount: item.discount,
              orderId: item.orderId,
              customerCpf: item.customerCpf,
              customerId: item.customerId,
              clientRequestId: item.clientRequestId || item.saleId,
            });
            if (!res.success) {
              remaining.push(item);
            }
          } catch {
            remaining.push(item);
          }
        }
        localStorage.setItem("CYBERTECH_OFFLINE_SALES_QUEUE", JSON.stringify(remaining));
      } catch {
      } finally {
        isSyncingOfflineRef.current = false;
      }
    };

    window.addEventListener("online", handleSyncOfflineSales);
    handleSyncOfflineSales();
    const interval = setInterval(handleSyncOfflineSales, 60000);
    return () => {
      window.removeEventListener("online", handleSyncOfflineSales);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadCategory() {
      setLoadingCategoryProducts(true);
      const res = await getProductsByCategory(selectedCategory);
      if (active) {
        setCategoryProducts(res.products || []);
        setLoadingCategoryProducts(false);
      }
    }
    loadCategory();
    return () => { active = false; };
  }, [selectedCategory]);

  // Modals & Config
  const [modal, setModal] = useState<"" | "payment" | "success" | "order" | "closing" | "withdrawal" | "pricecheck" | "cpf" | "hotkeys" | "quantity" | "sefaz" | "roomlaunch" | "duplicate_warning">("");
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [quantityPromptInput, setQuantityPromptInput] = useState("1");
  const [ordersList, setOrdersList] = useState<OrderListItem[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Comandas de Quartos (exclusivo empresas habilitadas, ex: Empório / Fazenda Belém)
  const [hotelTabsEnabled, setHotelTabsEnabled] = useState(false);
  const [hotelRooms, setHotelRooms] = useState<any[]>([]);
  const [hotelCustomers, setHotelCustomers] = useState<any[]>([]);
  const [selectedLaunchRoomId, setSelectedLaunchRoomId] = useState("");
  const [launchingToRoom, setLaunchingToRoom] = useState(false);
  const [orderModalTab, setOrderModalTab] = useState<"orders" | "rooms">("orders");
  const [pdvRoomPayMethod, setPdvRoomPayMethod] = useState("FATURADO");
  const [pdvClosingRoomBusy, setPdvClosingRoomBusy] = useState(false);
  const [pdvRoomFeedback, setPdvRoomFeedback] = useState("");

  const refreshHotelTabs = useCallback(async () => {
    try {
      const res = await getHotelTabsWorkspace();
      if (res?.enabled && Array.isArray(res.rooms) && res.rooms.length > 0) {
        setHotelTabsEnabled(true);
        setHotelRooms(res.rooms);
        setHotelCustomers(res.customers || []);
        setSelectedLaunchRoomId((prev) => prev || res.rooms[0]?.id || "");
      } else {
        setHotelTabsEnabled(false);
        setHotelRooms([]);
        setHotelCustomers([]);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (session) {
      refreshHotelTabs();
    }
  }, [session, refreshHotelTabs]);

  // Status Real SEFAZ-AL (SVRS)
  const [sefazLiveStatus, setSefazLiveStatus] = useState<{
    checking: boolean;
    ok: boolean;
    cStat: string;
    xMotivo: string;
    latencyMs?: number;
    dhRecbto?: string;
    environment?: string;
    subjectCn?: string;
    error?: string;
    lastChecked?: string;
  }>({
    checking: false,
    ok: true,
    cStat: "107",
    xMotivo: "Serviço em Operação",
  });

  const handleCheckSefazStatus = useCallback(async () => {
    setSefazLiveStatus(prev => ({ ...prev, checking: true }));
    try {
      const res: any = await testSefazConnectionAction();
      if (res && res.ok) {
        setSefazLiveStatus({
          checking: false,
          ok: true,
          cStat: res.cStat || "107",
          xMotivo: res.xMotivo || "Serviço em Operação",
          latencyMs: res.latencyMs,
          dhRecbto: res.dhRecbto,
          environment: res.environment || "producao",
          subjectCn: res.subjectCn,
          lastChecked: new Date().toLocaleTimeString("pt-BR"),
        });
      } else {
        setSefazLiveStatus({
          checking: false,
          ok: false,
          cStat: res?.cStat || "ERR",
          xMotivo: res?.xMotivo || res?.error || "Falha na comunicação com a SEFAZ",
          error: res?.error,
          lastChecked: new Date().toLocaleTimeString("pt-BR"),
        });
      }
    } catch (err: any) {
      setSefazLiveStatus({
        checking: false,
        ok: false,
        cStat: "ERR",
        xMotivo: err.message || "Erro de conexão",
        error: err.message,
        lastChecked: new Date().toLocaleTimeString("pt-BR"),
      });
    }
  }, []);

  // Consulta status real da SEFAZ ao carregar o PDV
  useEffect(() => {
    handleCheckSefazStatus();
  }, [handleCheckSefazStatus]);

  // Registro do Service Worker para cache offline e contingência PWA
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          console.log("[PWA] Service Worker registrado com sucesso:", reg.scope);
        })
        .catch((err) => {
          console.warn("[PWA] Falha ao registrar Service Worker:", err);
        });
    }
  }, []);

  // Fullscreen helper
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => { });
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => { });
    }
  };

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  // Bloqueio de fechamento/recarregamento com venda aberta
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (cart.length > 0) {
        e.preventDefault();
        e.returnValue = "Há uma venda com itens em andamento no caixa. Deseja realmente sair?";
        return e.returnValue;
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [cart.length]);

  // Hotkeys
  const { hotkeys, saveHotkeys, isLoaded } = useHotkeys();
  const [tempHotkeys, setTempHotkeys] = useState<PDVHotkeys | null>(null);
  const [capturingKey, setCapturingKey] = useState<keyof PDVHotkeys | null>(null);

  // Payment & POS Card Metadata (Configurável por Cliente)
  const [pdvPayConfig, setPdvPayConfig] = useState<PdvPaymentConfig>(DEFAULT_PDV_PAYMENT_CONFIG);
  const [showPosConfig, setShowPosConfig] = useState(false);
  const [newAcquirerInput, setNewAcquirerInput] = useState("");
  const [newBrandInput, setNewBrandInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("MONEY");
  const [amountGiven, setAmountGiven] = useState("");
  const [splitPayments, setSplitPayments] = useState<Array<{ id: string; method: string; label: string; amount: number }>>([]);
  const [splitAmountInput, setSplitAmountInput] = useState("");
  const splitPaidTotal = splitPayments.reduce((acc, p) => acc + p.amount, 0);
  const remainingToPay = Math.max(0, Number((total - splitPaidTotal).toFixed(2)));
  const PAYMENT_METHOD_LABELS: Record<string, string> = {
    MONEY: "Dinheiro",
    PIX: "PIX",
    CREDIT_CARD: "Cartão Crédito",
    DEBIT_CARD: "Cartão Débito",
    VOUCHER: "Voucher",
    CREDIARIO: "Crediário",
  };
  const [lastSaleId, setLastSaleId] = useState("");
  const [lastReceiptData, setLastReceiptData] = useState<ReceiptData | null>(null);
  const [lastInvoiceInfo, setLastInvoiceInfo] = useState<{
    type?: string | null;
    number?: string | null;
    series?: string | null;
    accessKey?: string | null;
    status?: string | null;
    environment?: string | null;
    qrCodeUrl?: string | null;
    customerEmail?: string | null;
    danfeEmailSent?: boolean;
    danfeEmailError?: string | null;
  } | null>(null);
  const [issueDanfeForCnpj, setIssueDanfeForCnpj] = useState(true);
  const [danfeSendingEmail, setDanfeSendingEmail] = useState(false);
  const [danfeEmailFeedback, setDanfeEmailFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const { guideOpen: danfeGuideOpen, setGuideOpen: setDanfeGuideOpen } = useAutoDanfeCnpjGuide();
  const [sharePhone, setSharePhone] = useState("");
  const [shareEmail, setShareEmail] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    if (typeof navigator !== "undefined" && typeof (navigator as any).share === "function") {
      setCanNativeShare(true);
    }
  }, []);
  const troco = paymentMethod === "MONEY" && parseFloat(amountGiven) >= total
    ? parseFloat(amountGiven) - total
    : 0;
  const [posStep, setPosStep] = useState<"ACQUIRER" | "BRAND" | "AUTH">("ACQUIRER");
  const [posAcquirer, setPosAcquirer] = useState("Stone");
  const [posBrand, setPosBrand] = useState("Visa");
  const [posAuthCode, setPosAuthCode] = useState("");
  const [posInstallments, setPosInstallments] = useState("1");

  const getInitialPosStep = (cfg: PdvPaymentConfig = pdvPayConfig): "ACQUIRER" | "BRAND" | "AUTH" => {
    if (cfg.askAcquirer) return "ACQUIRER";
    if (cfg.askBrand) return "BRAND";
    return "AUTH";
  };

  useEffect(() => {
    const syncConfig = () => {
      const cfg = loadPdvPaymentConfig();
      setPdvPayConfig(cfg);
      if (cfg.acquirers.length > 0 && !cfg.acquirers.includes(posAcquirer)) {
        setPosAcquirer(cfg.acquirers[0]);
      }
      if (cfg.brands.length > 0 && !cfg.brands.includes(posBrand)) {
        setPosBrand(cfg.brands[0]);
      }
    };
    syncConfig();
    getCompanyPaymentConfigAction().then((res) => {
      if (res?.success && res.config) {
        setPdvPayConfig(res.config);
        savePdvPaymentConfig(res.config);
        if (res.config.acquirers.length > 0 && !res.config.acquirers.includes(posAcquirer)) {
          setPosAcquirer(res.config.acquirers[0]);
        }
        if (res.config.brands.length > 0 && !res.config.brands.includes(posBrand)) {
          setPosBrand(res.config.brands[0]);
        }
      }
    }).catch(() => {});
    window.addEventListener("pdv-payment-config-updated", syncConfig);
    return () => window.removeEventListener("pdv-payment-config-updated", syncConfig);
  }, []);

  const updateClientPayConfig = (next: PdvPaymentConfig) => {
    setPdvPayConfig(next);
    savePdvPaymentConfig(next);
  };

  // Cash closing (Blind)
  const [closingCounted, setClosingCounted] = useState("");
  const [closingNote, setClosingNote] = useState("");
  const [closingStep, setClosingStep] = useState<"input" | "result">("input");
  const [countedMoney, setCountedMoney] = useState("");
  const [countedCard, setCountedCard] = useState("");
  const [countedPix, setCountedPix] = useState("");

  // Network / Contingency
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [contingencySales, setContingencySales] = useState<any[]>([]);

  // Inactivity / Ads Screensaver
  const [isIdle, setIsIdle] = useState(false);
  const [priceCheckIdle, setPriceCheckIdle] = useState(false);
  const [activeAdIndex, setActiveAdIndex] = useState(0);
  const [promotionalAds, setPromotionalAds] = useState<any[]>(PROMOTIONAL_ADS);
  const [rotationSpeed, setRotationSpeed] = useState(4000); // default 4s
  const [idleTimeout, setIdleTimeout] = useState(15000); // default 15s

  useEffect(() => {
    const saved = localStorage.getItem("EMPORIO_PDV_PROMOTIONAL_ADS");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setPromotionalAds(parsed.filter(x => x.active));
        }
      } catch (e) {
        console.error(e);
      }
    }
    const savedSpeed = localStorage.getItem("EMPORIO_PDV_AD_SPEED");
    if (savedSpeed) {
      setRotationSpeed(parseInt(savedSpeed) * 1000);
    }
    const savedTimeout = localStorage.getItem("EMPORIO_PDV_IDLE_TIMEOUT");
    if (savedTimeout) {
      setIdleTimeout(parseInt(savedTimeout) * 1000);
    }

    // Sincroniza imagens e tempos do descanso de tela configurados na nuvem
    getPdvScreensaverConfig()
      .then((res) => {
        if (res?.config) {
          const activeList = (res.config.ads || []).filter((x) => x.active);
          if (activeList.length > 0) {
            setPromotionalAds(activeList);
          }
          if (res.config.rotationSpeedSec) {
            setRotationSpeed(res.config.rotationSpeedSec * 1000);
          }
          if (res.config.idleTimeoutSec) {
            setIdleTimeout(res.config.idleTimeoutSec * 1000);
          }
          try {
            localStorage.setItem("EMPORIO_PDV_PROMOTIONAL_ADS", JSON.stringify(res.config.ads));
            localStorage.setItem("EMPORIO_PDV_AD_SPEED", String(res.config.rotationSpeedSec));
            localStorage.setItem("EMPORIO_PDV_IDLE_TIMEOUT", String(res.config.idleTimeoutSec));
          } catch {}
        }
      })
      .catch(() => {});
  }, []);


  // Descanso de tela do PDV desativado conforme solicitado pelo cliente
  useEffect(() => {
    setIsIdle(false);
    setPriceCheckIdle(false);
  }, []);

  // Ads cycle timer
  useEffect(() => {
    if (promotionalAds.length === 0) return;
    const cycle = setInterval(() => {
      setActiveAdIndex(prev => (prev + 1) % promotionalAds.length);
    }, rotationSpeed); // Rotate ads dynamically
    return () => clearInterval(cycle);
  }, [promotionalAds, rotationSpeed]);




  // Withdrawal / Supplement
  const [withdrawalAmount, setWithdrawalAmount] = useState("");
  const [withdrawalReason, setWithdrawalReason] = useState("");
  const [withdrawalType, setWithdrawalType] = useState<"withdrawal" | "supplement">("withdrawal");

  // Price check
  const [priceCheckQuery, setPriceCheckQuery] = useState("");
  const [priceCheckResult, setPriceCheckResult] = useState<any>(null);
  const [priceCheckLoading, setPriceCheckLoading] = useState(false);

  // CPF & Cliente / Funcionário (Crediário)
  const [cpfInput, setCpfInput] = useState("");
  const [customersList, setCustomersList] = useState<any[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [customerSearchInput, setCustomerSearchInput] = useState("");
  const [customerModalFilter, setCustomerModalFilter] = useState<"ALL" | "FUNCIONARIO">("ALL");
  const [crediarioPin, setCrediarioPin] = useState("");
  const [crediarioError, setCrediarioError] = useState("");
  const [verifyingCrediario, setVerifyingCrediario] = useState(false);

  const loadPdvCustomers = useCallback(async () => {
    try {
      const res = await getCustomers();
      if (Array.isArray(res.customers)) {
        setCustomersList(res.customers.filter((c: any) => c.active !== false));
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadPdvCustomers();
  }, [loadPdvCustomers]);

  const inputRef = useRef<HTMLInputElement>(null);
  const discountInputRef = useRef<HTMLInputElement>(null);
  const receiptFrameRef = useRef<HTMLIFrameElement>(null);
  const time = useClock();

  // Impressão automática do cupom
  const printReceipt = useCallback((
    saleId: string,
    cartItems: CartItem[],
    saleTotal: number,
    saleSub: number,
    saleDiscount: number,
    salePay: string,
    saleGiven: number,
    saleChange: number,
    cashbackEarned: number = 0,
    generatedCoupons: { campaignName: string; code: string }[] = [],
    invoiceInfo?: {
      type?: string | null;
      number?: string | null;
      series?: string | null;
      accessKey?: string | null;
      status?: string | null;
      environment?: string | null;
      qrCodeUrl?: string | null;
    } | null
  ) => {
    const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const now = new Date();
    const dateStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    const payLabels: Record<string, string> = { MONEY: 'Dinheiro', PIX: 'PIX', CREDIT_CARD: 'Cartão de Crédito', DEBIT_CARD: 'Cartão de Débito', VOUCHER: 'Vale Alimentação/Refeição', CREDIARIO: 'Crediário Funcionário' };

    const storeTitle = storeFiscal?.tradeName || storeFiscal?.companyName || 'LOJA';
    const storeRazao = storeFiscal?.companyName || storeTitle;
    const cnpjRaw = (storeFiscal?.cnpj || '').replace(/\D/g, '');
    const cnpjFmt = cnpjRaw.length === 14
      ? cnpjRaw.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
      : (storeFiscal?.cnpj || 'Não informado');
    const ieFmt = storeFiscal?.ie || 'ISENTO';
    const addressParts = [
      storeFiscal?.street,
      storeFiscal?.number ? `Nº ${storeFiscal.number}` : null,
      storeFiscal?.district,
      storeFiscal?.city && storeFiscal?.state ? `${storeFiscal.city}/${storeFiscal.state}` : (storeFiscal?.city || storeFiscal?.state),
      storeFiscal?.zipCode ? `CEP: ${storeFiscal.zipCode}` : null,
    ].filter(Boolean);
    const storeAddressLine = addressParts.length > 0 ? addressParts.join(' - ') : 'Endereço não configurado';

    const totalQtySum = cartItems.reduce((acc, it) => acc + Number(it.quantity || 0), 0);
    const itemRows = cartItems.map((i, idx) => {
      const code = String(idx + 1).padStart(3, '0');
      const n = i.name.length > 28 ? i.name.substring(0, 28) : i.name;
      const qtyFmt = String(Math.round(Number(i.quantity || 0) * 1000) / 1000).replace('.', ',');
      const un = (i.unit || 'UN').slice(0, 4);
      return `<tr>
        <td>${code}</td>
        <td>${n}</td>
        <td style="text-align:right">${qtyFmt} ${un}</td>
        <td style="text-align:right">${fmtBRL(i.price)}</td>
        <td style="text-align:right">${fmtBRL(i.quantity * i.price)}</td>
      </tr>`;
    }).join('');

    const hasAccessKey = Boolean(invoiceInfo?.accessKey && invoiceInfo.accessKey.length === 44);
    const isDanfeNfe = invoiceInfo?.type === "NFe";
    const formattedKey = hasAccessKey
      ? invoiceInfo!.accessKey!.replace(/(\d{4})/g, '$1 ').trim()
      : '';
    const qrTarget = !isDanfeNfe
      ? (invoiceInfo?.qrCodeUrl || (hasAccessKey ? `http://nfce.sefaz.al.gov.br/QRCode/consultarNFCe.jsp?p=${invoiceInfo!.accessKey}|2|1|1` : ''))
      : '';
    const qrImgUrl = qrTarget ? `https://api.qrserver.com/v1/create-qr-code/?size=165x165&margin=2&data=${encodeURIComponent(qrTarget)}` : '';

    const destDocRaw = (selectedCustomer?.document || cpfInput || '').replace(/\D/g, '');
    const destDocFmt = destDocRaw.length === 14
      ? destDocRaw.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
      : destDocRaw.length === 11
      ? destDocRaw.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
      : (selectedCustomer?.document || cpfInput || 'Não informado');

    const html = isDanfeNfe
      ? `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Comprovante de Retirada DANFE</title>
<style>
@page{size:80mm auto;margin:0}
*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;color:#000!important}
body{font-family:'Courier New',monospace;font-size:11px;font-weight:700;width:80mm;padding:4mm 2.5mm;color:#000!important;background:#fff!important;margin:0;line-height:1.3}
.center{text-align:center}
.bold{font-weight:900}
.sep{border-top:1px dashed #000;margin:6px 0}
.sep-solid{border-top:1px solid #000;margin:6px 0}
.store{font-size:13px;font-weight:900;text-transform:uppercase}
.small{font-size:9.5px;font-weight:700}
.box{border:1px solid #000;padding:5px;margin:6px 0}
</style>
</head><body>
<div class="center">
  <div class="store">${storeTitle}</div>
  <div class="small">CNPJ: ${cnpjFmt}</div>
</div>
<div class="sep-solid"></div>
<div class="center bold" style="font-size:11.5px;">COMPROVANTE DE RETIRADA</div>
<div class="center bold" style="font-size:10.5px;">DANFE (NF-e MODELO 55)</div>
<div class="sep"></div>
<div><strong>Data/Hora:</strong> ${dateStr} ${timeStr}</div>
<div><strong>Venda:</strong> #${saleId.slice(0, 8).toUpperCase()}</div>
<div><strong>NF-e Nº:</strong> ${String(invoiceInfo?.number || '0').padStart(6, '0')} &nbsp; <strong>Série:</strong> ${String(invoiceInfo?.series || '1').padStart(3, '0')}</div>
<div><strong>Destinatário:</strong> ${selectedCustomer?.name || 'Cliente PJ'}</div>
<div><strong>CNPJ/CPF:</strong> ${destDocFmt}</div>
<div><strong>Pagamento:</strong> ${payLabels[salePay] || salePay}</div>
<div style="font-size:13px;margin-top:3px;"><strong>TOTAL: R$ ${fmtBRL(saleTotal)}</strong></div>
${hasAccessKey ? `<div class="box center"><div class="small bold">CHAVE DE ACESSO NF-e</div><div style="font-size:9px;word-break:break-all;margin-top:2px;">${formattedKey}</div></div>` : ''}
<div class="sep"></div>
<div class="center small">
  <div><strong>NÃO É CUPOM FISCAL (NFC-e).</strong></div>
  <div style="margin-top:3px;">A DANFE oficial em PDF foi enviada para o e-mail cadastrado ou pode ser baixada/impressa pelo caixa.</div>
</div>
<div style="height:6mm"></div>
</body></html>`
      : `<!DOCTYPE html><html><head><meta charset="utf-8"><title>DANFE NFC-e</title>
<style>
@page{size:80mm auto;margin:0}
*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;color:#000!important}
body{font-family:'Courier New',monospace;font-size:11px;font-weight:700;width:80mm;padding:4mm 2.5mm;color:#000!important;background:#fff!important;margin:0;line-height:1.25}
.center{text-align:center}
.bold{font-weight:900}
.sep{border-top:1px dashed #000;margin:5px 0}
.sep-solid{border-top:1px solid #000;margin:5px 0}
.store{font-size:14px;font-weight:900;text-transform:uppercase}
.small{font-size:9.5px;font-weight:700}
table{width:100%;border-collapse:collapse}
th,td{padding:2px 1px;font-size:10px;color:#000!important;vertical-align:top}
th{border-bottom:1px solid #000;font-size:9.5px}
.total-row td{font-size:13px;font-weight:900;padding-top:3px}
.qr-wrap{margin:6px auto;text-align:center}
.qr-wrap img{width:140px;height:140px;display:inline-block}
</style>
</head><body>
<div class="center">
  <div class="store">${storeTitle}</div>
  ${storeRazao !== storeTitle ? `<div class="small">${storeRazao}</div>` : ''}
  <div class="small">CNPJ: ${cnpjFmt} &nbsp;|&nbsp; IE: ${ieFmt}</div>
  <div class="small">${storeAddressLine}</div>
  ${storeFiscal?.phone ? `<div class="small">Tel: ${storeFiscal.phone}</div>` : ''}
</div>
<div class="sep-solid"></div>
<div class="center bold" style="font-size:10.5px;">
  ${hasAccessKey ? 'DOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR ELETRÔNICA' : 'COMPROVANTE DE VENDA'}
</div>
<div class="center small">Não permite aproveitamento de crédito de ICMS</div>
<div class="sep"></div>
<table>
  <thead>
    <tr>
      <th style="text-align:left">CÓD</th>
      <th style="text-align:left">DESCRIÇÃO</th>
      <th style="text-align:right">QTD</th>
      <th style="text-align:right">VL.UN</th>
      <th style="text-align:right">TOTAL</th>
    </tr>
  </thead>
  <tbody>${itemRows}</tbody>
</table>
<div class="sep"></div>
<table>
  <tr><td>Qtd. total de itens</td><td style="text-align:right">${String(Math.round(totalQtySum * 1000) / 1000).replace('.', ',')}</td></tr>
  <tr><td>Valor total R$</td><td style="text-align:right">${fmtBRL(saleSub)}</td></tr>
  ${saleDiscount > 0 ? `<tr><td>Desconto R$</td><td style="text-align:right">-${fmtBRL(saleDiscount)}</td></tr>` : ''}
  <tr class="total-row"><td>VALOR A PAGAR R$</td><td style="text-align:right">${fmtBRL(saleTotal)}</td></tr>
</table>
<div class="sep"></div>
<table>
  <tr><td class="bold">FORMA PAGAMENTO</td><td class="bold" style="text-align:right">VALOR PAGO R$</td></tr>
  <tr><td>${payLabels[salePay] || salePay}</td><td style="text-align:right">${fmtBRL(salePay === 'MONEY' && saleGiven > 0 ? saleGiven : saleTotal)}</td></tr>
  ${salePay === 'MONEY' ? `<tr><td>Troco R$</td><td style="text-align:right">${fmtBRL(saleChange)}</td></tr>` : ''}
</table>
${(salePay === 'CREDIT_CARD' || salePay === 'DEBIT_CARD' || salePay === 'VOUCHER') ? `<div class="small" style="margin-top:3px;">POS: ${posAcquirer} (${posBrand}) | NSU: ${posAuthCode || 'N/I'}${salePay === 'CREDIT_CARD' ? ` | ${posInstallments}x` : ''}</div>` : ''}
<div class="sep"></div>
${hasAccessKey ? `
<div class="center small">
  <div>Consulte pela Chave de Acesso em</div>
  <div class="bold">http://nfce.sefaz.al.gov.br/consulta</div>
  <div style="margin-top:3px;font-size:9px;letter-spacing:0.3px;">${formattedKey}</div>
</div>
<div class="sep"></div>
` : ''}
<div class="center small">
  ${selectedCustomer
    ? `<div><strong>CONSUMIDOR:</strong> ${selectedCustomer.name}</div>${selectedCustomer.document ? `<div>CPF/CNPJ: ${selectedCustomer.document}</div>` : ''}`
    : cpfInput
    ? `<div><strong>CONSUMIDOR CPF/CNPJ:</strong> ${cpfInput}</div>`
    : `<div class="bold">CONSUMIDOR NÃO IDENTIFICADO</div>`}
</div>
${selectedCustomer && salePay === 'CREDIARIO' ? `<div style="margin-top:16px;border-top:1px solid #000;padding-top:3px;text-align:center;font-size:9.5px;">Assinatura do Funcionário</div>` : ''}
<div class="sep"></div>
<div class="center small">
  <div>${hasAccessKey ? `NFC-e nº ${String(invoiceInfo?.number || '0').padStart(6, '0')} &nbsp; Série ${String(invoiceInfo?.series || '1').padStart(3, '0')}` : `Pedido/Venda: ${saleId.slice(0, 10).toUpperCase()}`} &nbsp; ${dateStr} ${timeStr}</div>
  <div>Caixa: ${String(session?.number || 1).padStart(2, '0')} &nbsp;|&nbsp; Operador: ${session?.operator || 'Operador'}</div>
  ${hasAccessKey ? `<div class="bold" style="margin-top:2px;">${invoiceInfo?.status === 'AUTHORIZED' ? 'Protocolo de Autorização SEFAZ Homologado' : 'Emitida em Contingência — Aguardando Transmissão SEFAZ'}</div>` : ''}
</div>
${qrImgUrl ? `
<div class="qr-wrap">
  <img id="nfce-qr" src="${qrImgUrl}" alt="QR Code NFC-e" />
</div>
` : ''}
${cashbackEarned > 0 ? `<div class="sep"></div><div class="center bold">FIDELIDADE • CASHBACK CREDITADO: R$ ${fmtBRL(cashbackEarned)}</div>` : ''}
${generatedCoupons.length > 0 ? generatedCoupons.map(c => `
  <div class="sep"></div>
  <div class="center bold">CUPOM DA SORTE • ${c.campaignName}</div>
  <div class="center" style="font-size:14px;font-weight:900;margin:4px 0;border:1px solid #000;padding:3px;">${c.code}</div>
`).join('') : ''}
<div class="sep"></div>
<div class="center small">
  <div>Tributos Totais Incidentes (Lei Federal 12.741/2012): aprox. R$ ${fmtBRL(saleTotal * 0.15)}</div>
  <div style="margin-top:4px;">Obrigado pela preferência! Volte sempre!</div>
</div>
<div style="height:8mm"></div>
</body></html>`;

    const iframe = receiptFrameRef.current;
    if (iframe) {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();
        let printed = false;
        const triggerPrint = () => {
          if (printed) return;
          printed = true;
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } catch (e) {
            console.error("Erro na impressão do cupom:", e);
          }
        };
        const qrImg = doc.getElementById("nfce-qr") as HTMLImageElement | null;
        if (qrImg && !qrImg.complete) {
          qrImg.onload = triggerPrint;
          qrImg.onerror = triggerPrint;
          setTimeout(triggerPrint, 900);
        } else {
          setTimeout(triggerPrint, 250);
        }
      }
    }
  }, [session, selectedCustomer, cpfInput, posAcquirer, posBrand, posAuthCode, posInstallments, storeFiscal]);

  // Totals
  useEffect(() => {
    const sub = cart.reduce((acc, item) => acc + item.price * item.quantity, 0);
    const disc = parseFloat(discountInput) || 0;
    setSubtotal(sub);
    setTotal(Math.max(0, sub - disc));
  }, [cart, discountInput]);

  // Load order from URL on mount
  useEffect(() => {
    if (initialOrderId && session) handleImportOrder(initialOrderId);
  }, [initialOrderId, session]);

  // Auto-focus (apenas no desktop para leitor USB; no celular evita abrir teclado sozinho)
  useEffect(() => {
    if (!session) return;
    const interval = setInterval(() => {
      if (typeof window !== "undefined" && window.innerWidth < 1024) return;
      if (modal !== "") return;
      if (document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
        inputRef.current?.focus();
      }
    }, 800);
    return () => clearInterval(interval);
  }, [modal, session]);

  // Busca instantânea conforme digita (especialmente útil no celular)
  useEffect(() => {
    const q = barcodeInput.trim();
    if (q.length < 2 || /^\d{8,14}$/.test(q) || /^\d+[*xX]/.test(q)) {
      setShowSearchResults(false);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await searchProducts(q);
        if (!active) return;
        const list = res.products && res.products.length > 0
          ? res.products
          : findInOfflineCatalog(q).products;
        setSearchResults(list || []);
        setShowSearchResults((list || []).length > 0);
      } catch {
        if (!active) return;
        const off = findInOfflineCatalog(q).products;
        setSearchResults(off || []);
        setShowSearchResults((off || []).length > 0);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [barcodeInput]);

  // Gerenciador Centralizado de Teclado e Atalhos do PDV
  useEffect(() => {
    if (!session || !isLoaded) return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const isInputActive =
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA" ||
        (document.activeElement as HTMLElement)?.isContentEditable;

      // Se modal de configuração estiver aberto, permite que ele capture teclas sem interferência
      if (isConfigOpen) return;

      // ── 1. PROTEÇÕES DE SISTEMA / NAVEGADOR NO PDV ──
      // F1: Bloquear Ajuda do Navegador
      if (e.key === "F1") {
        e.preventDefault();
        return;
      }

      // F5: Prevenir recarregamento acidental com venda em andamento
      if (e.key === "F5") {
        if (cart.length > 0) {
          e.preventDefault();
          if (confirm("Há uma venda em andamento no caixa. Deseja realmente atualizar a página e cancelar a venda?")) {
            window.location.reload();
          }
          return;
        }
      }

      // F11: Tela Cheia / Kiosk
      if (e.key === "F11") {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      // F12: Bloquear DevTools no ambiente de PDV
      if (e.key === "F12") {
        e.preventDefault();
        return;
      }

      // Se modal estiver aberto (exceto para atalhos de saída)
      if (modal !== "") {
        if (e.key === "Escape") {
          e.preventDefault();
          setModal("");
          setTimeout(() => inputRef.current?.focus(), 50);
          return;
        }
        if (e.key === "Enter" && modal === "cpf") {
          e.preventDefault();
          setModal("");
          setTimeout(() => inputRef.current?.focus(), 50);
          return;
        }
        return;
      }

      const keyUpper = e.key.toUpperCase();
      const match = (hk?: string) => String(hk || "").toUpperCase() === keyUpper;

      // ── 2. ATALHOS PRINCIPAIS DO PDV ──
      // F2: Buscar produto (foca input principal de busca)
      if (match(hotkeys.search) || e.key === "F2") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }

      // F3: Quantidade (Abre modal ou foca multiplicador)
      if (match(hotkeys.quantity) || e.key === "F3") {
        e.preventDefault();
        setQuantityPromptInput(String(multiplier > 1 ? multiplier : 1));
        setModal("quantity");
        return;
      }

      // F4: Consultar preço (Price check)
      if (match(hotkeys.priceCheck) || e.key === "F4") {
        e.preventDefault();
        setPriceCheckQuery("");
        setPriceCheckResult(null);
        setModal("pricecheck");
        return;
      }

      // F6: Desconto
      if (match(hotkeys.discount) || e.key === "F6") {
        e.preventDefault();
        discountInputRef.current?.focus();
        discountInputRef.current?.select();
        return;
      }

      // F7: Imprimir cupom
      if (match(hotkeys.printReceipt) || e.key === "F7") {
        e.preventDefault();
        printReceipt(
          lastSaleId || "preview",
          cart,
          total,
          subtotal,
          parseFloat(discountInput) || 0,
          paymentMethod,
          parseFloat(amountGiven) || 0,
          troco
        );
        return;
      }

      // F8: Cliente (CPF/CNPJ)
      if (match(hotkeys.customer) || match(hotkeys.cpf) || e.key === "F8") {
        e.preventDefault();
        setModal("cpf");
        return;
      }

      // F9: Consultar produto / Catálogo
      if (match(hotkeys.consultProduct) || e.key === "F9") {
        e.preventDefault();
        setViewMode(prev => (prev === "catalog" ? "cart" : "catalog"));
        return;
      }

      // F10: Pagamento / Finalizar Venda
      if (match(hotkeys.payment) || e.key === "F10") {
        e.preventDefault();
        if (cart.length > 0) {
          setModal("payment");
        }
        return;
      }

      // F11 / Shift+F8: Ajustar e Reabrir Venda Recente
      if (e.key === "F11" || (e.shiftKey && e.key === "F8")) {
        e.preventDefault();
        setIsAdjustModalOpen(true);
        return;
      }

      // ESC: Cancelar cupom atual
      if (e.key === "Escape" || match(hotkeys.cancel)) {
        e.preventDefault();
        if (cart.length > 0) {
          if (confirm("Deseja realmente cancelar a venda atual e limpar todos os itens?")) {
            setCart([]);
            setDiscountInput("0");
            setMultiplier(1);
            setLinkedOrderId(null);
            setBarcodeInput("");
            setTimeout(() => inputRef.current?.focus(), 50);
          }
        }
        return;
      }

      // Multiplicação rápida por '*' no campo de busca de produto (suporta peso fracionado ex: 0,350*)
      if (e.key === "*" && isInputActive && document.activeElement === inputRef.current) {
        const val = parseFloat(barcodeInput.replace(",", "."));
        if (!isNaN(val) && val > 0) {
          e.preventDefault();
          setMultiplier(Math.round(val * 1000) / 1000);
          setBarcodeInput("");
        }
        return;
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [
    session,
    isLoaded,
    hotkeys,
    modal,
    cart,
    barcodeInput,
    multiplier,
    total,
    subtotal,
    discountInput,
    paymentMethod,
    amountGiven,
    troco,
    lastSaleId,
    isConfigOpen,
  ]);

  // ── Actions ──────────────────────────────────
  const handleProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setOnlineLookup(null);
    let query = barcodeInput.trim();
    if (!query) return;

    let inlineQty: number | undefined = undefined;
    const match = query.match(/^(\d+(?:[.,]\d+)?)[*xX](.+)$/);
    if (match) {
      inlineQty = Math.round(parseFloat(match[1].replace(",", ".")) * 1000) / 1000;
      query = match[2];
      if (!isNaN(inlineQty) && inlineQty > 0) setMultiplier(inlineQty);
    }

    // Toledo MGV6 scale barcode decoder (13 digits starting with 2)
    // Format: 2 + CCCCC (5 digits product code) + VVVVVV (6 digits value) + X (check digit)
    const isScaleBarcode = /^2\d{12}$/.test(query);
    let scaleCode = "";
    let scaleValue = 0;
    if (isScaleBarcode) {
      scaleCode = query.substring(1, 6);
      scaleValue = parseFloat(query.substring(7, 12)) / 100;
    }

    // 1. Banco de dados por código de barras exato (online ou offline)
    const lookupCode = isScaleBarcode ? scaleCode : query;
    let product: any = null;
    try {
      const res = await getProductByBarcode(lookupCode);
      product = res.product;
    } catch {
      product = findInOfflineCatalog(lookupCode).product;
    }

    if (!product) {
      // Fallback para o catálogo offline armazenado localmente
      const off = findInOfflineCatalog(lookupCode);
      if (off.product) {
        product = off.product;
      }
    }

    if (!product && isScaleBarcode) {
      // Find product by matching code directly (short codes)
      try {
        const { products } = await searchProducts(scaleCode);
        if (products && products.length > 0) {
          product = products[0];
        }
      } catch {
        const offScale = findInOfflineCatalog(scaleCode);
        if (offScale.products && offScale.products.length > 0) {
          product = offScale.products[0];
        }
      }
    }

    if (product) {
      let finalQty = inlineQty || multiplier;
      if (isScaleBarcode && Number(product.price) > 0) {
        finalQty = scaleValue / Number(product.price);
      } else {
        const isBoxScan = Boolean(
          product.matchedBoxBarcode ||
          (product.boxBarcode && product.boxBarcode === lookupCode && product.barcode !== lookupCode)
        );
        if (isBoxScan && Number(product.unitsPerPack || 1) > 1) {
          finalQty = finalQty * Number(product.unitsPerPack);
        }
      }
      addToCart(product, finalQty);
      setBarcodeInput("");
      return;
    }

    // 2. Banco de dados por nome (com suporte a busca offline)
    let productsList: any[] = [];
    try {
      const res = await searchProducts(query);
      productsList = res.products || [];
    } catch {
      productsList = findInOfflineCatalog(query).products;
    }

    if (productsList.length === 0) {
      productsList = findInOfflineCatalog(query).products;
    }

    if (productsList.length > 0) {
      if (productsList.length === 1) { addToCart(productsList[0], inlineQty); setBarcodeInput(""); }
      else { setSearchResults(productsList); setShowSearchResults(true); }
      return;
    }

    // 3. Consulta na INTERNET
    if (/^\d{8,14}$/.test(query)) {
      setLookingOnline(true);
      const result = await lookupBarcodeOnline(query);
      setLookingOnline(false);
      if (result.found && result.name) {
        setOnlineLookup({ name: result.name, source: result.source || "Internet", barcode: query, imageUrl: result.imageUrl });
        setBarcodeInput("");
        return;
      }
    }

    setErrorMessage(`EAN ${query} não encontrado no banco nem na internet`);
  };

  const [cartQtyDraft, setCartQtyDraft] = useState<Record<string, string>>({});
  const [cartBrlMode, setCartBrlMode] = useState<Record<string, string>>({});

  const isFractionalPdvUnit = (u?: string, productName?: string) => {
    const unit = (u || "").trim().toUpperCase();
    if (
      unit === "KG" ||
      unit === "L" ||
      unit === "LT" ||
      unit === "G" ||
      unit === "GR" ||
      unit === "ML" ||
      unit === "M" ||
      unit === "MT"
    ) {
      return true;
    }
    if (productName) {
      return /\b(KG|GR|GRAMA|GRAMAS|LITRO|LITROS|ML|METRO|METROS|MT)\b|\/KG|\(KG\)|\(L\)/i.test(
        productName
      );
    }
    return false;
  };

  const roundPdvQty = (n: number) => Math.round(Number(n || 0) * 1000) / 1000;

  const formatPdvQty = (q: number, unit?: string, productName?: string) => {
    const rounded = roundPdvQty(q);
    if (isFractionalPdvUnit(unit, productName) && rounded % 1 !== 0) {
      return rounded.toFixed(3).replace(".", ",");
    }
    return String(rounded).replace(".", ",");
  };

  const setCartQtyByBRL = (id: string, rawBrl: string) => {
    const sanitized = rawBrl.replace(/[^0-9.,]/g, "");
    setCartBrlMode(prev => ({ ...prev, [id]: sanitized }));
    const parsedBrl = parseFloat(sanitized.replace(",", "."));
    const target = cart.find(i => i.id === id);
    if (!target || !Number.isFinite(parsedBrl) || parsedBrl <= 0 || target.price <= 0) return;
    const nextQty = Math.max(0.001, roundPdvQty(parsedBrl / target.price));
    setCartQtyDraft(prev => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setCart(prev => prev.map(i => (i.id === id ? applyBoxPricing(i, nextQty) : i)));
  };

  const addToCart = (product: any, qty?: number) => {
    playScannerBeep();
    const quantityToAdd = roundPdvQty(qty || multiplier);
    const prodUnit = product.unit || "UN";
    const basePrice = Number(product.price);
    const unitsPerPack = Number(product.unitsPerPack || 1);
    const boxPrice = product.boxPrice != null ? Number(product.boxPrice) : null;
    setCart(prev => {
      const existing = prev.find(i => i.id === product.id);
      if (existing) {
        const nextQty = roundPdvQty(existing.quantity + quantityToAdd);
        const merged: CartItem = {
          ...existing,
          unit: existing.unit || prodUnit,
          basePrice: existing.basePrice ?? basePrice,
          unitsPerPack: existing.unitsPerPack ?? unitsPerPack,
          boxPrice: existing.boxPrice ?? boxPrice,
        };
        return prev.map(i => i.id === product.id ? applyBoxPricing(merged, nextQty) : i);
      }
      return [...prev, applyBoxPricing({
        id: product.id,
        name: product.name,
        price: basePrice,
        basePrice,
        unitsPerPack,
        boxPrice,
        quantity: quantityToAdd,
        barcode: product.barcode || "",
        unit: prodUnit,
      }, quantityToAdd)];
    });
    setMultiplier(1);
    setBarcodeInput("");
    setSearchResults([]); setShowSearchResults(false);
    setTimeout(() => {
      if (typeof window !== "undefined" && window.innerWidth >= 1024) {
        inputRef.current?.focus();
      }
    }, 50);
  };

  const updateQty = (id: string, delta: number) => {
    setCartQtyDraft(prev => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setCart(prev => prev.map(i => i.id === id ? applyBoxPricing(i, roundPdvQty(Math.max(0, i.quantity + delta))) : i).filter(i => i.quantity > 0));
  };

  const setExactCartQty = (id: string, rawText: string, commit = false) => {
    const sanitized = rawText.replace(/[^0-9.,]/g, "");
    if (!commit) {
      setCartQtyDraft(prev => ({ ...prev, [id]: sanitized }));
      const parsed = parseFloat(sanitized.replace(",", "."));
      if (Number.isFinite(parsed) && parsed > 0) {
        setCart(prev => prev.map(i => i.id === id ? applyBoxPricing(i, roundPdvQty(parsed)) : i));
      }
      return;
    }
    setCartQtyDraft(prev => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    const parsed = parseFloat(sanitized.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setCart(prev => prev.filter(i => i.id !== id));
    } else {
      setCart(prev => prev.map(i => i.id === id ? applyBoxPricing(i, roundPdvQty(parsed)) : i));
    }
  };

  const removeItem = (id: string) => setCart(prev => prev.filter(i => i.id !== id));

  const clearSale = useCallback(() => {
    setCart([]); setCartQtyDraft({}); setCartBrlMode({}); setDiscountInput("0"); setLinkedOrderId(null);
    setSelectedCustomer(null); setCpfInput(""); setCrediarioPin(""); setCrediarioError(""); setPaymentMethod("MONEY");
    setSplitPayments([]); setSplitAmountInput("");
    setBarcodeInput(""); setErrorMessage(""); setAmountGiven("");
    checkoutIdempotencyKeyRef.current = genClientReqId();
    if (typeof window !== "undefined" && window.location.search) {
      router.replace("/pdv");
    }
    setTimeout(() => inputRef.current?.focus(), 150);
  }, [router]);

  const openOrderModal = async (initialTab: "orders" | "rooms" = "orders") => {
    setOrderModalTab(initialTab);
    setModal("order");
    setLoadingOrders(true);
    try {
      const [{ orders }] = await Promise.all([
        getOrders(),
        hotelTabsEnabled ? refreshHotelTabs() : Promise.resolve(),
      ]);
      if (orders) setOrdersList(orders.filter((o: any) => o.status === "DRAFT" || o.status === "CONFIRMED"));
    } finally {
      setLoadingOrders(false);
    }
  };

  const handleLaunchCartToRoom = async () => {
    if (!selectedLaunchRoomId || cart.length === 0) return;
    setLaunchingToRoom(true);
    try {
      const res = await addItemsToRoomTab({
        roomId: selectedLaunchRoomId,
        items: cart.map((i) => ({ productId: i.id, quantity: i.quantity })),
      });
      if (res.error) {
        setErrorMessage(res.error);
      } else {
        await refreshHotelTabs();
        setModal("");
        clearSale();
        setPdvRoomFeedback(`Itens lançados em ${res.roomName || "Quarto"} para fechamento futuro!`);
        setTimeout(() => setPdvRoomFeedback(""), 4500);
      }
    } finally {
      setLaunchingToRoom(false);
    }
  };

  const handleCloseHotelRoomsFromPdv = async (roomIds: string[]) => {
    if (roomIds.length === 0) return;
    setPdvClosingRoomBusy(true);
    try {
      const res = await closeRoomTabFutureSale({
        roomIds,
        paymentMethod: pdvRoomPayMethod,
        discount: 0,
      });
      if (res.error || !res.summary) {
        alert(res.error || "Não foi possível fechar a comanda.");
        return;
      }
      const s = res.summary;
      await refreshHotelTabs();
      if (session && pdvRoomPayMethod !== "FATURADO") {
        const mappedMethod = pdvRoomPayMethod === "DINHEIRO" ? "MONEY" : pdvRoomPayMethod;
        setSession((prev) =>
          prev
            ? {
                ...prev,
                sales: [
                  ...prev.sales,
                  { id: s.saleId, total: s.total, paymentMethod: mappedMethod, at: new Date() },
                ],
              }
            : prev
        );
      }

      const receipt: ReceiptData = {
        saleId: s.saleId,
        number: shortSaleNumber(s.saleId),
        createdAt: s.closedAt || new Date().toISOString(),
        companyName: s.companyName || "Empório",
        companyDocument: "",
        operatorName: session?.operator || "Operador",
        paymentMethod: pdvRoomPayMethod,
        subtotal: s.subtotal,
        discount: s.discount,
        total: s.total,
        items: (s.items || []).map((it: any) => ({
          name: it.name,
          unit: it.unit || "UN",
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          total: it.total,
        })),
      };
      setLastReceiptData(receipt);
      setLastSaleId(s.saleId);
      setModal("success");
      setPdvRoomFeedback(
        `Comanda fechada (${(s.roomsClosed || []).join(", ")}) — R$ ${fmt(Number(s.total || 0))}`
      );
      setTimeout(() => setPdvRoomFeedback(""), 5000);
    } finally {
      setPdvClosingRoomBusy(false);
    }
  };

  const handleImportOrder = async (orderId: string) => {
    const { order, error } = await getOrderById(orderId);
    if (error || !order) { setErrorMessage(error || "Pedido não encontrado"); return; }
    setCart(order.items.map((i: any) => ({ id: i.product.id, name: i.product.name, price: Number(i.unitPrice), quantity: Number(i.quantity), barcode: i.product.barcode || "", unit: i.product.unit || "UN" })));
    setDiscountInput(String(order.discount || 0));
    setLinkedOrderId(order.id);
    setModal("");
  };

  const handleFinalizeSale = async (forceAllowDuplicate = false) => {
    const allowDup = forceAllowDuplicate === true;
    if (isFinalizingRef.current || cart.length === 0) return;
    const isPosCard = paymentMethod === "CREDIT_CARD" || paymentMethod === "DEBIT_CARD" || paymentMethod === "VOUCHER";
    if (isPosCard && pdvPayConfig.posModeEnabled) {
      if (posStep === "ACQUIRER") {
        setPosStep(pdvPayConfig.askBrand ? "BRAND" : "AUTH");
        return;
      }
      if (posStep === "BRAND") {
        setPosStep("AUTH");
        return;
      }
      if (pdvPayConfig.requireAuthCode && !posAuthCode.trim()) {
        alert("Por favor, digite o Código de Autenticação (NSU / DOC) impresso no comprovante da maquineta POS.");
        return;
      }
    }
    const disc = parseFloat(discountInput) || 0;
    const saleGiven = parseFloat(amountGiven);
    const hasGiven = Number.isFinite(saleGiven) && saleGiven > 0;

    // Regra 9: Troco apenas para Dinheiro
    if (hasGiven && saleGiven > remainingToPay + 0.009 && paymentMethod !== "MONEY") {
      alert("Apenas pagamento em Dinheiro permite valor maior que o restante (troco).");
      return;
    }

    // Regra 12: Não permitir finalizar venda com saldo pendente
    if (hasGiven && saleGiven < remainingToPay - 0.009) {
      return;
    }
    if (!hasGiven && splitPayments.length > 0 && remainingToPay > 0.009) {
      return;
    }

    const finalPayments: Array<{ paymentMethod: string; amount: number }> =
      splitPayments.length > 0
        ? [
            ...splitPayments.map((p) => ({ paymentMethod: p.method, amount: p.amount })),
            ...(remainingToPay > 0.009 ? [{ paymentMethod, amount: remainingToPay }] : []),
          ]
        : [{ paymentMethod, amount: total }];
    const hasCrediario = finalPayments.some((p) => p.paymentMethod === "CREDIARIO");
    const saleChange =
      paymentMethod === "MONEY" && hasGiven && saleGiven > remainingToPay
        ? Number((saleGiven - remainingToPay).toFixed(2))
        : 0;

    if (hasCrediario) {
      if (!selectedCustomer || selectedCustomer.customerType !== "FUNCIONARIO") {
        setCrediarioError("Selecione um funcionário cadastrado (F8) para liberar o Crediário.");
        return;
      }
      if (isOfflineMode || (typeof navigator !== "undefined" && !navigator.onLine)) {
        setCrediarioError("Crediário de funcionário exige conexão online para validar PIN e saldo.");
        return;
      }
    }

    isFinalizingRef.current = true;
    setIsFinalizing(true);
    try {
      let creditAuthorizedBy: string | undefined = undefined;
      if (hasCrediario) {
        setVerifyingCrediario(true);
        setCrediarioError("");
        const pinCheck = await verifySupervisorPin(crediarioPin);
        setVerifyingCrediario(false);
        if (!pinCheck.success) {
          setCrediarioError(pinCheck.error || "PIN de confirmação inválido.");
          return;
        }
        creditAuthorizedBy = pinCheck.userName || "Supervisor";
      }

      const reqKey = checkoutIdempotencyKeyRef.current || genClientReqId();
      checkoutIdempotencyKeyRef.current = reqKey;

      let res: any;
      const isActuallyOffline = isOfflineMode || (typeof navigator !== "undefined" && !navigator.onLine);
      if (isActuallyOffline) {
        const mockSaleId = `OFF-${reqKey}`;
        res = {
          success: true,
          saleId: mockSaleId,
          cashbackEarned: 0,
          generatedCoupons: []
        };
        setContingencySales(prev => [...prev, {
          saleId: mockSaleId,
          items: cart.map(i => ({ productId: i.id, quantity: i.quantity, unitPrice: i.price })),
          paymentMethod,
          discount: disc,
          at: new Date()
        }]);
        try {
          const queue = JSON.parse(localStorage.getItem("CYBERTECH_OFFLINE_SALES_QUEUE") || "[]");
          queue.push({
            saleId: mockSaleId,
            clientRequestId: reqKey,
            items: cart.map(i => ({ productId: i.id, quantity: i.quantity, unitPrice: i.price })),
            paymentMethod: finalPayments[0]?.paymentMethod || paymentMethod,
            payments: finalPayments,
            discount: disc,
            orderId: linkedOrderId || undefined,
            customerCpf: cpfInput || selectedCustomer?.document || undefined,
            customerId: selectedCustomer?.id || undefined,
            at: new Date().toISOString()
          });
          localStorage.setItem("CYBERTECH_OFFLINE_SALES_QUEUE", JSON.stringify(queue));
        } catch {}
      } else {
        try {
          res = await createSale({
            items: cart.map(i => ({ productId: i.id, quantity: i.quantity, unitPrice: i.price })),
            paymentMethod: finalPayments[0]?.paymentMethod || paymentMethod,
            payments: finalPayments,
            discount: disc,
            orderId: linkedOrderId || undefined,
            customerCpf: cpfInput || selectedCustomer?.document || undefined,
            customerId: selectedCustomer?.id || undefined,
            creditAuthorizedBy,
            clientRequestId: reqKey,
            allowDuplicate: allowDup,
            issueDanfe: (cpfInput || selectedCustomer?.document || "").replace(/\D/g, "").length === 14
              ? issueDanfeForCnpj
              : undefined,
          });
        } catch {
          // Fallback instantâneo para contingência offline caso caia a rede na finalização
          const mockSaleId = `OFF-${reqKey}`;
          res = {
            success: true,
            saleId: mockSaleId,
            cashbackEarned: 0,
            generatedCoupons: []
          };
          setContingencySales(prev => [...prev, {
            saleId: mockSaleId,
            items: cart.map(i => ({ productId: i.id, quantity: i.quantity, unitPrice: i.price })),
            paymentMethod,
            discount: disc,
            at: new Date()
          }]);
          try {
            const queue = JSON.parse(localStorage.getItem("CYBERTECH_OFFLINE_SALES_QUEUE") || "[]");
            queue.push({
              saleId: mockSaleId,
              clientRequestId: reqKey,
              items: cart.map(i => ({ productId: i.id, quantity: i.quantity, unitPrice: i.price })),
              paymentMethod: finalPayments[0]?.paymentMethod || paymentMethod,
              payments: finalPayments,
              discount: disc,
              orderId: linkedOrderId || undefined,
              customerCpf: cpfInput || selectedCustomer?.document || undefined,
              customerId: selectedCustomer?.id || undefined,
              at: new Date().toISOString()
            });
            localStorage.setItem("CYBERTECH_OFFLINE_SALES_QUEUE", JSON.stringify(queue));
          } catch {}
        }
      }

      if (res.success && res.saleId) {
        checkoutIdempotencyKeyRef.current = genClientReqId();
        if (session) {
          setSession(prev => prev ? {
            ...prev,
            sales: [
              ...prev.sales,
              ...finalPayments.map((fp, idx) => ({
                id: `${res.saleId}_${idx}`,
                total: fp.amount,
                paymentMethod: fp.paymentMethod,
                at: new Date(),
              })),
            ],
          } : prev);
        }

        const cashback = res.cashbackEarned || 0;
        const finalDiscount = disc + (res.promoDiscountApplied || 0);
        const finalTotal = Math.max(0, subtotal - finalDiscount);

        const snapshotReceipt: ReceiptData = {
          saleId: res.saleId,
          number: shortSaleNumber(res.saleId),
          createdAt: new Date().toISOString(),
          companyName: storeFiscal?.tradeName || storeFiscal?.companyName || "Loja",
          companyDocument: storeFiscal?.cnpj || "",
          operatorName: session?.operator || "Operador",
          customerName: selectedCustomer?.name || undefined,
          paymentMethod,
          subtotal,
          discount: finalDiscount,
          total: finalTotal,
          amountGiven: paymentMethod === "MONEY" ? (saleGiven || finalTotal) : undefined,
          change: paymentMethod === "MONEY" ? saleChange : undefined,
          items: cart.map(i => ({
            name: i.name,
            unit: i.unit || "UN",
            quantity: i.quantity,
            unitPrice: i.price,
            total: i.price * i.quantity,
          })),
        };
        setLastReceiptData(snapshotReceipt);
        setLastInvoiceInfo(res.invoiceInfo || null);
        if (paymentMethod === "CREDIARIO") {
          loadPdvCustomers();
        }
        setSharePhone(selectedCustomer?.phone || "");
        setShareEmail(res.invoiceInfo?.customerEmail || selectedCustomer?.email || "");
        if (res.invoiceInfo?.type === "NFe") {
          if (res.invoiceInfo.danfeEmailSent) {
            setDanfeEmailFeedback({
              ok: true,
              msg: `DANFE enviada automaticamente para ${res.invoiceInfo.customerEmail}`,
            });
          } else if (res.invoiceInfo.customerEmail && res.invoiceInfo.danfeEmailError) {
            setDanfeEmailFeedback({
              ok: false,
              msg: `E-mail automático falhou: ${res.invoiceInfo.danfeEmailError}`,
            });
          } else {
            setDanfeEmailFeedback(null);
          }
        } else {
          setDanfeEmailFeedback(null);
        }
        setCopiedLink(false);

        // No desktop imprime automaticamente; no celular prioriza envio por WhatsApp/Cupom Digital
        if (typeof window !== "undefined" && window.innerWidth >= 1024) {
          printReceipt(
            res.saleId,
            cart,
            finalTotal,
            subtotal,
            finalDiscount,
            paymentMethod,
            saleGiven,
            saleChange,
            cashback,
            res.generatedCoupons || [],
            res.invoiceInfo || null
          );
        }

        // Se for venda POS Cartão/Voucher, registra internamente
        if (isPosCard && pdvPayConfig.posModeEnabled) {
          try {
            const rate = paymentMethod === "DEBIT_CARD" ? 0.85 : 1.98;
            const feeValue = Number(((finalTotal * rate) / 100).toFixed(2));
            const netValue = Number((finalTotal - feeValue).toFixed(2));

            const existing = JSON.parse(localStorage.getItem("EMPORIO_POS_CARD_SALES") || "[]");
            existing.unshift({
              id: `pos-${Date.now()}`,
              saleId: res.saleId,
              date: new Date().toLocaleDateString("pt-BR"),
              acquirer: posAcquirer,
              bank: posAcquirer,
              brand: posBrand,
              modality: paymentMethod === "DEBIT_CARD" ? "DEBITO" : "CREDITO",
              authCode: posAuthCode.trim() || "S/N",
              installments: paymentMethod === "CREDIT_CARD" ? parseInt(posInstallments) || 1 : 1,
              grossAmount: finalTotal,
              rate,
              feeAmount: feeValue,
              netAmount: netValue,
            });
            localStorage.setItem("EMPORIO_POS_CARD_SALES", JSON.stringify(existing.slice(0, 50)));
          } catch { }
        }

        setLastSaleId(res.saleId);
        setModal("success");
        setCart([]);
        setCartQtyDraft({});
        setCartBrlMode({});
        setDiscountInput("0");
        setLinkedOrderId(null);
        setBarcodeInput("");
        setErrorMessage("");
        setAmountGiven("");
        setPosAuthCode("");
        setPosInstallments("1");
        setCrediarioPin("");
        setCrediarioError("");
        setSelectedCustomer(null);
        setCpfInput("");
        setPaymentMethod("MONEY");
      } else if ((res as any).duplicateBlocked) {
        const msg = res.error || "Possível venda duplicada detectada (há menos de 2 minutos). Deseja continuar mesmo assim?";
        playDuplicateWarningSound();
        setDuplicateWarningMsg(msg);
        setErrorMessage(msg);
        setModal("duplicate_warning");
      } else {
        alert("Erro ao finalizar: " + (res.error || "Desconhecido"));
      }
    } finally {
      isFinalizingRef.current = false;
      setIsFinalizing(false);
    }
  };

  const handleWithdrawal = async () => {
    const amt = parseFloat(withdrawalAmount);
    if (!amt || amt <= 0) return;
    const typeLabel = withdrawalType === "withdrawal" ? "SANGRIA" : "SUPRIMENTO";
    const reasonText = withdrawalReason || (withdrawalType === "withdrawal" ? "Sangria" : "Suprimento");

    try {
      await registerCashMovementAction({
        type: typeLabel,
        amount: amt,
        description: reasonText,
      });
    } catch {}

    if (session) {
      setSession(prev => {
        if (!prev) return prev;
        if (withdrawalType === "withdrawal") {
          return { ...prev, withdrawals: [...prev.withdrawals, { id: Date.now().toString(), amount: amt, reason: reasonText, at: new Date() }] };
        } else {
          return { ...prev, supplements: [...prev.supplements, { id: Date.now().toString(), amount: amt, reason: reasonText, at: new Date() }] };
        }
      });
    }
    setWithdrawalAmount(""); setWithdrawalReason(""); setModal("");
  };

  const handlePriceCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = priceCheckQuery.trim();
    if (!query) return;
    setPriceCheckLoading(true); setPriceCheckResult(null);
    let product: any = null;
    try {
      const res = await getProductByBarcode(query);
      product = res?.product;
    } catch {
      product = findInOfflineCatalog(query).product;
    }
    if (!product) {
      product = findInOfflineCatalog(query).product;
    }

    if (product) {
      setPriceCheckResult(product);
    } else {
      let prods: any[] = [];
      try {
        const res = await searchProducts(query);
        prods = res?.products || [];
      } catch {
        prods = findInOfflineCatalog(query).products;
      }
      if (prods.length === 0) {
        prods = findInOfflineCatalog(query).products;
      }
      if (prods && prods.length > 0) setPriceCheckResult(prods[0]);
      else setPriceCheckResult({ name: "Produto não encontrado", price: null });
    }
    setPriceCheckLoading(false);
  };

  // Session stats for closing
  const sessionStats = session ? {
    totalSales: session.sales.reduce((a, s) => a + s.total, 0),
    byMethod: Object.entries(PAYMENT_LABELS).map(([key, label]) => ({
      key, label,
      total: session.sales.filter(s => s.paymentMethod === key).reduce((a, s) => a + s.total, 0),
      count: session.sales.filter(s => s.paymentMethod === key).length,
    })).filter(m => m.count > 0),
    totalWithdrawals: session.withdrawals.reduce((a, w) => a + w.amount, 0),
    totalSupplements: session.supplements.reduce((a, s) => a + s.amount, 0),
    expectedCash: 0,
  } : null;

  const expectedCash = session
    ? session.initialBalance
    + session.sales.filter(s => s.paymentMethod === "MONEY").reduce((a, s) => a + s.total, 0)
    + (session.supplements.reduce((a, s) => a + s.amount, 0))
    - (session.withdrawals.reduce((a, w) => a + w.amount, 0))
    : 0;

  // ── Render: Splash Screen de Inicialização ─────
  if (showSplash) {
    return <PdvSplashScreen onFinish={() => setShowSplash(false)} />;
  }

  // ── Render: Select screen ─────────────────────
  if (!session) {
    return (
      <SelectCashierScreen
        onSelect={(sess, pausedData) => {
          setSession(sess);
          if (pausedData?.cart) {
            setCart(pausedData.cart);
            if (pausedData.discountInput) setDiscountInput(pausedData.discountInput);
            if (pausedData.linkedOrderId) setLinkedOrderId(pausedData.linkedOrderId);
          }
          setViewMode("cart");
        }}
        autoCaixa={autoCaixa}
      />
    );
  }

  // ── Render: PDV ───────────────────────────────
  if (isIdle && cart.length === 0 && promotionalAds.length > 0) {
    const currentAd = promotionalAds[activeAdIndex] || promotionalAds[0];
    const adImg = currentAd.imageUrl || (
      currentAd.title.includes("HEINEKEN") ? "https://images.unsplash.com/photo-1600788886242-5c96aabe3757?q=80&w=600" :
        currentAd.title.includes("HORTIFRÚTI") ? "https://images.unsplash.com/photo-1542838132-92c53300491e?q=80&w=600" :
          currentAd.title.includes("CPF") ? "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?q=80&w=600" :
            currentAd.title.includes("LEITE") || currentAd.title.includes("RELÂMPAGO") ? "https://images.unsplash.com/photo-1550583724-b2692b85b150?q=80&w=600" :
              "https://images.unsplash.com/photo-1542838132-92c53300491e?q=80&w=600"
    );

    return (
      <div
        className="h-screen w-full flex flex-col justify-center items-center bg-[#070a1e] text-white p-12 relative overflow-hidden select-none cursor-pointer"
        onClick={() => setIsIdle(false)}
        onMouseMove={() => setIsIdle(false)}
      >
        {/* Eye-catching semi-clear backdrop with slow motion animation */}
        {adImg && (
          <div className="absolute inset-0 w-full h-full pointer-events-none z-0 overflow-hidden">
            <img
              src={adImg}
              alt="Backdrop"
              className="w-full h-full object-cover blur-[5px] scale-110 opacity-[0.55] transition-all duration-1000 ease-in-out animate-pulse"
              style={{ animationDuration: '6s' }}
            />
            {/* Elegant vignette and darkness overlay for text legibility */}
            <div className="absolute inset-0 bg-gradient-to-b from-[#070a1e]/40 via-[#070a1e]/85 to-[#070a1e]" />
          </div>
        )}

        <div className="absolute top-0 left-0 w-full h-full bg-indigo-500/[0.03] blur-[120px] pointer-events-none z-0" />
        <div className={`w-full max-w-2xl bg-gradient-to-r ${currentAd.color} border border-white/10 rounded-3xl p-12 shadow-2xl relative overflow-hidden text-center space-y-6 animate-in zoom-in-95 duration-500 z-10 hover:scale-[1.01] transition-transform`}>
          <span className="absolute top-6 right-6 text-[10px] bg-white/20 border border-white/10 font-black uppercase tracking-widest px-3.5 py-1.5 rounded-full">{currentAd.badge}</span>
          <div className="w-16 h-16 rounded-full bg-white/15 flex items-center justify-center mx-auto mb-4">
            <ShoppingCart size={28} className="text-white" />
          </div>
          {adImg && (
            <img src={adImg} alt="Anúncio" className="max-h-[160px] object-cover mx-auto rounded-2xl shadow-2xl border border-white/15 mb-4 bg-white/5" />
          )}
          <h1 className="text-4xl font-black tracking-tight leading-none text-white uppercase drop-shadow">{currentAd.title}</h1>
          <p className="text-base text-white/90 max-w-lg mx-auto font-bold drop-shadow">{currentAd.desc}</p>
          <div className="text-[10px] text-white/60 font-bold uppercase tracking-widest pt-8 border-t border-white/10">Toque na tela ou pressione qualquer tecla para continuar</div>
        </div>
      </div>
    );
  }



  return (

    <div className="h-screen w-full flex flex-col bg-[#dce7f7] overflow-hidden select-none">

      {/* ── MAIN (Sem a coluna lateral / Sidebar removida) ── */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* ── HEADER ── */}
        <div className="bg-white border-b border-gray-200 px-3 sm:px-5 py-2.5 sm:py-3 flex justify-between items-center shrink-0 shadow-sm z-10 relative overflow-hidden">
          {/* Blue diagonal accent (desktop) */}
          <div className="hidden lg:block absolute right-0 top-0 bottom-0 w-32 bg-gradient-to-l from-blue-600 to-blue-400 skew-x-[-12deg] translate-x-8 pointer-events-none opacity-90" />

          <div className="flex items-center gap-2 sm:gap-4 relative z-10 min-w-0">
            <div className="sm:hidden">
              <CybertechBrand size="sm" />
            </div>
            <div className="hidden sm:block">
              <CybertechBrand size="md" />
            </div>

            {/* Online status SEFAZ */}
            <button
              type="button"
              onClick={() => setModal("sefaz")}
              title="Clique para abrir o Monitor Fiscal SEFAZ-AL"
              className={`flex items-center gap-1.5 border px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition-all active:scale-95 shrink-0 ${
                isOfflineMode
                  ? "bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100"
                  : sefazLiveStatus.ok
                  ? "bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100"
                  : "bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isOfflineMode
                    ? "bg-amber-500 animate-pulse"
                    : sefazLiveStatus.checking
                    ? "bg-blue-500 animate-ping"
                    : sefazLiveStatus.ok
                    ? "bg-emerald-500"
                    : "bg-rose-500"
                }`}
              />
              <span className="hidden sm:inline">
                {isOfflineMode
                  ? `Contingência (${contingencySales.length})`
                  : sefazLiveStatus.checking
                  ? "Consultando SEFAZ..."
                  : sefazLiveStatus.ok
                  ? `SEFAZ Online (${sefazLiveStatus.latencyMs ? `${sefazLiveStatus.latencyMs}ms` : "107"})`
                  : "SEFAZ Instável"}
              </span>
              <span className="sm:hidden">
                {isOfflineMode ? "Contingência" : sefazLiveStatus.ok ? "SEFAZ OK" : "SEFAZ Off"}
              </span>
            </button>

            {linkedOrderId && (
              <div className="hidden md:flex items-center gap-2 text-amber-600 text-xs font-bold border border-amber-300 bg-amber-50 px-3 py-1.5 rounded-full">
                <FileText size={12} />
                PEDIDO #{linkedOrderId.slice(0, 8).toUpperCase()}
                <button onClick={() => setLinkedOrderId(null)} className="hover:text-amber-800 ml-1"><X size={10} /></button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 relative z-10 shrink-0">
            {/* Voltar ao Sistema (ERP) */}
            <button
              type="button"
              onClick={() => {
                if (cart.length > 0) {
                  if (!window.confirm("Há itens em andamento na venda. Deseja realmente voltar para o sistema?")) return;
                }
                if (document.fullscreenElement) {
                  document.exitFullscreen().catch(() => {});
                }
                window.location.href = "/";
              }}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs"
              title="Voltar ao Painel do Sistema (ERP)"
            >
              <LayoutDashboard size={14} />
              <span className="hidden md:inline">Voltar ao Sistema</span>
            </button>

            {/* Pause Button */}
            <button
              type="button"
              onClick={handlePausePDV}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs"
              title="Pausar PDV / Bloquear tela do caixa"
            >
              <span>⏸️</span>
              <span className="hidden md:inline">Pausar Caixa</span>
            </button>

            <div className="hidden md:flex items-center gap-1.5 bg-gray-50 border border-gray-200 px-3 py-1.5 rounded-xl text-xs font-bold text-gray-800">
              <User size={14} className="text-blue-600" />
              <span>{session.operator}</span>
            </div>

            <div className="hidden lg:flex items-center gap-2 bg-white/80 border border-gray-200 rounded-xl px-3 py-1.5">
              <Monitor size={14} className="text-gray-400" />
              <div className="text-gray-800 font-bold text-sm tabular-nums" suppressHydrationWarning>
                {time.toLocaleTimeString("pt-BR")}
              </div>
            </div>

            {/* Modo Kiosk / Tela Cheia */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className={`hidden sm:flex px-3 py-1.5 rounded-xl border transition-all cursor-pointer items-center gap-1.5 text-xs font-bold ${isFullscreen
                  ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                  : "bg-white hover:bg-gray-100 text-gray-700 border-gray-200"
                }`}
              title={isFullscreen ? "Sair da Tela Cheia (F11)" : "Ativar Modo Kiosk / Tela Cheia (F11)"}
            >
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span className="hidden md:inline">{isFullscreen ? "Kiosk Ativo" : "Tela Cheia"}</span>
            </button>

            {/* Guia Novidade DANFE CNPJ */}
            <button
              type="button"
              onClick={() => setDanfeGuideOpen(true)}
              className="px-2.5 py-2 bg-indigo-50 hover:bg-indigo-100 rounded-xl text-indigo-700 border border-indigo-200 transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-bold"
              title="Ver Guia da Novidade: DANFE para Cliente CNPJ"
            >
              <FileText size={14} />
              <span className="hidden lg:inline">Guia DANFE</span>
            </button>

            {/* Central de Configurações Simplificada (5 Módulos) */}
            <button
              type="button"
              onClick={() => setIsConfigOpen(true)}
              className="p-2 bg-gray-100 hover:bg-gray-200 rounded-xl text-gray-600 hover:text-gray-900 border border-gray-200 transition-colors cursor-pointer"
              title="Central de Configurações do PDV (5 Módulos)"
            >
              <Settings size={17} />
            </button>

            {/* Sair do Sistema (Logout) */}
            <button
              type="button"
              onClick={async () => {
                if (cart.length > 0) {
                  if (!window.confirm("Há itens em andamento na venda. Deseja realmente sair do caixa?")) return;
                }
                await logout();
                window.location.href = "/login";
              }}
              className="p-2 bg-red-50 hover:bg-red-100 rounded-xl text-red-600 hover:text-red-700 border border-red-200 transition-colors cursor-pointer"
              title="Sair do Caixa (Logout)"
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>

        {/* ── BODY (Empilhado no celular, lado a lado no desktop) ── */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0">

          {/* ── CENTER: Search + Table + Totals ── */}
          <div className="flex-1 flex flex-col bg-[#dce7f7] overflow-hidden min-h-0">

            {/* Search bar — Único campo principal */}
            <div className="px-3 sm:px-5 pt-3 sm:pt-4 pb-2 sm:pb-3 flex flex-col gap-2 shrink-0 relative z-20">
              <div className="flex gap-2 items-center">
                <form onSubmit={handleProductSubmit} className="flex-1 relative">
                  {roundPdvQty(multiplier) !== 1 && (
                    <div className="absolute right-12 top-1/2 -translate-y-1/2 bg-blue-600 text-white text-[11px] font-black px-2.5 py-1 rounded-lg shadow-sm animate-in zoom-in duration-150">
                      {String(roundPdvQty(multiplier)).replace(".", ",")} x
                    </div>
                  )}
                  <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={barcodeInput}
                    onChange={e => setBarcodeInput(e.target.value)}
                    placeholder="Buscar produto ou código de barras..."
                    className="w-full bg-white border border-gray-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 text-gray-800 text-sm pl-10 pr-12 py-3 rounded-2xl outline-none transition-all shadow-xs font-medium"
                  />
                  {barcodeInput ? (
                    <button
                      type="button"
                      onClick={() => {
                        setBarcodeInput("");
                        setShowSearchResults(false);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 p-1 rounded-full"
                    >
                      <X size={16} />
                    </button>
                  ) : (
                    <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 flex items-center pointer-events-none" title="Leitor de Código de Barras Pronto">
                      <Barcode size={22} className="opacity-70" />
                    </div>
                  )}

                  {/* Dropdown de resultados instantâneos da busca */}
                  {showSearchResults && searchResults.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-gray-200 rounded-2xl shadow-2xl z-30 max-h-64 overflow-y-auto divide-y divide-gray-100">
                      {searchResults.slice(0, 15).map((p: any) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => addToCart(p)}
                          className="w-full px-4 py-2.5 text-left hover:bg-blue-50/70 active:bg-blue-100 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-gray-800 truncate">{p.name}</div>
                            <div className="text-[11px] text-gray-400 font-mono">
                              {p.barcode || p.internalCode || "S/ Código"} • Est: {p.stock ?? 0} {p.unit || "UN"}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-black text-emerald-600 font-mono">
                              R$ {fmt(Number(p.price))}
                            </span>
                            <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                              <Plus size={14} />
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </form>

                {/* Botão rápido de alternar Carrinho / Catálogo no celular */}
                <button
                  type="button"
                  onClick={() => setViewMode(v => (v === "catalog" ? "cart" : "catalog"))}
                  className={`lg:hidden shrink-0 px-3.5 py-3 rounded-2xl text-xs font-extrabold border transition-all flex items-center gap-1.5 shadow-xs ${
                    viewMode === "catalog"
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-white text-blue-700 border-blue-200"
                  }`}
                >
                  {viewMode === "catalog" ? (
                    <>
                      <ShoppingCart size={15} />
                      <span>Carrinho ({String(roundPdvQty(cart.reduce((a, b) => a + b.quantity, 0))).replace(".", ",")})</span>
                    </>
                  ) : (
                    <>
                      <Package size={15} />
                      <span>Catálogo</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Error message */}
            {errorMessage && (
              <div className="mx-3 sm:mx-5 mb-2 text-red-600 text-xs font-semibold bg-red-50 border border-red-200 px-3 py-2 rounded-lg flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
                <AlertCircle size={13} className="shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Feedback lançamento / fechamento de quarto */}
            {pdvRoomFeedback && (
              <div className="mx-3 sm:mx-5 mb-2 text-emerald-800 text-xs font-bold bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
                <Check size={14} className="shrink-0 text-emerald-600" />
                <span>{pdvRoomFeedback}</span>
              </div>
            )}

            {/* Catálogo de Produtos / Categorias */}
            {viewMode === "catalog" && (
              <div className="px-3 sm:px-5 pb-2.5 flex gap-2 shrink-0 items-center overflow-x-auto animate-in fade-in">
                {["Todos", "Bebidas", "Alimentos", "Higiene", "Limpeza", "Utilidades"].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all border cursor-pointer ${selectedCategory === cat
                        ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                        : "bg-white text-gray-700 border-gray-300 hover:border-blue-400 hover:text-blue-600"
                      }`}
                  >
                    {cat}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setViewMode("cart")}
                  className="hidden lg:inline-flex ml-auto text-xs font-bold text-gray-600 hover:text-blue-600 bg-white border border-gray-200 px-3 py-1.5 rounded-full cursor-pointer shadow-2xs"
                >
                  ✕ Voltar à Venda (ESC)
                </button>
              </div>
            )}

            {/* Product Table or Catalog Grid */}
            <div className="flex-1 overflow-y-auto px-3 sm:px-5 pb-3 min-h-0">
              {viewMode === "cart" ? (
                cart.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-gray-400 py-8 sm:py-16 animate-in fade-in">
                    <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-full bg-blue-50/80 border-4 border-blue-100 flex items-center justify-center mb-4 shadow-inner">
                      <ShoppingCart size={36} className="text-blue-500 sm:hidden" />
                      <ShoppingCart size={48} className="text-blue-500 hidden sm:block" />
                    </div>
                    <div className="text-lg sm:text-2xl font-black text-gray-800 tracking-tight mb-1 text-center">
                      Nenhum item na venda
                    </div>
                    <div className="text-xs sm:text-sm text-gray-500 font-medium max-w-xs text-center mb-4">
                      Digite um produto acima ou escolha pelo catálogo rápido
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewMode("catalog")}
                      className="px-4 py-2.5 rounded-xl bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 font-bold text-xs shadow-xs flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
                    >
                      <Package size={15} className="text-blue-600" />
                      <span>Abrir Catálogo de Produtos</span>
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Lista de Cards para Mobile (< md) */}
                    <div className="md:hidden space-y-2">
                      {cart.map((item, i) => {
                        const frac = isFractionalPdvUnit(item.unit, item.name);
                        const step = frac ? 0.1 : 1;
                        const unitUpper = (item.unit || (frac ? "KG" : "UN")).toUpperCase();
                        return (
                        <div
                          key={item.id}
                          className="bg-white border border-gray-200 rounded-2xl p-3 shadow-2xs flex flex-col gap-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-mono font-bold text-[10px] shrink-0">
                                #{String(i + 1).padStart(2, "0")}
                              </span>
                              <span className="text-gray-900 font-bold text-sm leading-snug truncate">
                                {item.name}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeItem(item.id)}
                              className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                              title="Remover item"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {(frac
                              ? [
                                  { label: unitUpper === "KG" ? "100g" : "0,1", val: 0.1 },
                                  { label: unitUpper === "KG" ? "250g" : "0,25", val: 0.25 },
                                  { label: unitUpper === "KG" ? "500g" : "0,5", val: 0.5 },
                                  { label: unitUpper === "KG" ? "1kg" : "1", val: 1 },
                                ]
                              : [
                                  { label: "0,25", val: 0.25 },
                                  { label: "0,5", val: 0.5 },
                                ]
                            ).map((p) => (
                              <button
                                key={p.label}
                                type="button"
                                onClick={() => setExactCartQty(item.id, String(p.val), true)}
                                className="px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold border border-blue-200"
                              >
                                {p.label}
                              </button>
                            ))}
                            <div className="ml-auto flex items-center gap-1 bg-emerald-50 border border-emerald-200 rounded-md px-1.5 py-0.5">
                              <span className="text-[10px] font-bold text-emerald-700">R$</span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={cartBrlMode[item.id] ?? ""}
                                onChange={(e) => setCartQtyByBRL(item.id, e.target.value)}
                                placeholder="Valor"
                                className="w-12 bg-transparent text-[11px] font-mono font-bold text-emerald-800 outline-none"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-1 border-t border-gray-100">
                            <span className="text-xs text-gray-500 font-mono">
                              R$ {fmt(item.price)} / {unitUpper.toLowerCase()}
                            </span>

                            <div className="flex items-center bg-gray-100 rounded-xl border border-gray-200 p-0.5">
                              <button
                                type="button"
                                onClick={() => updateQty(item.id, -step)}
                                className="w-7 h-7 rounded-lg bg-white hover:bg-gray-50 flex items-center justify-center text-gray-700 shadow-2xs"
                              >
                                <Minus size={13} />
                              </button>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={cartQtyDraft[item.id] ?? formatPdvQty(item.quantity, item.unit, item.name)}
                                onChange={(e) => setExactCartQty(item.id, e.target.value, false)}
                                onBlur={(e) => setExactCartQty(item.id, e.target.value, true)}
                                aria-label={`Quantidade de ${item.name}`}
                                className="w-16 text-center text-gray-900 font-black text-sm font-mono bg-white rounded-md mx-0.5 py-0.5 border border-gray-200 focus:border-blue-500 outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => updateQty(item.id, step)}
                                className="w-7 h-7 rounded-lg bg-white hover:bg-gray-50 flex items-center justify-center text-gray-700 shadow-2xs"
                              >
                                <Plus size={13} />
                              </button>
                            </div>

                            <span className="text-gray-900 font-black text-sm font-mono">
                              R$ {fmt(item.price * item.quantity)}
                            </span>
                          </div>
                        </div>
                      );})}
                    </div>

                    {/* Tabela Completa para Desktop/Tablet (>= md) */}
                    <div className="hidden md:block bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-xs">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-gray-50 border-b border-gray-200 sticky top-0 z-10">
                          <tr className="text-gray-600 text-[11px] font-bold tracking-widest uppercase">
                            <th className="px-4 py-3 w-12 text-center">#</th>
                            <th className="px-4 py-3">Produto</th>
                            <th className="px-4 py-3 text-center">Código</th>
                            <th className="px-4 py-3 text-center w-36">Qtd / Peso</th>
                            <th className="px-4 py-3 text-right w-32">Valor Un.</th>
                            <th className="px-4 py-3 text-right w-36">Valor Total</th>
                            <th className="w-12" />
                          </tr>
                        </thead>
                        <tbody>
                          {cart.map((item, i) => {
                            const frac = isFractionalPdvUnit(item.unit, item.name);
                            const step = frac ? 0.1 : 1;
                            const unitUpper = (item.unit || (frac ? "KG" : "UN")).toUpperCase();
                            return (
                            <tr key={item.id} className="border-b border-gray-100 hover:bg-blue-50/40 transition-colors group">
                              <td className="px-4 py-3 text-gray-400 font-medium text-xs text-center">{String(i + 1).padStart(3, "0")}</td>
                              <td className="px-4 py-3">
                                <div className="text-gray-800 font-semibold text-sm leading-tight flex flex-wrap items-center gap-1.5">
                                  <span>{item.name}</span>
                                  {item.isBoxPrice && (
                                    <span className="text-[10px] font-bold bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-md">
                                      📦 Caixa ({item.unitsPerPack}+)
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1 mt-1">
                                  {(frac
                                    ? [
                                        { label: unitUpper === "KG" ? "100g" : "0,1", val: 0.1 },
                                        { label: unitUpper === "KG" ? "250g" : "0,25", val: 0.25 },
                                        { label: unitUpper === "KG" ? "500g" : "0,5", val: 0.5 },
                                        { label: unitUpper === "KG" ? "1kg" : "1", val: 1 },
                                      ]
                                    : [
                                        { label: "0,25", val: 0.25 },
                                        { label: "0,5", val: 0.5 },
                                      ]
                                  ).map((p) => (
                                    <button
                                      key={p.label}
                                      type="button"
                                      onClick={() => setExactCartQty(item.id, String(p.val), true)}
                                      className="px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold border border-blue-200 cursor-pointer"
                                    >
                                      {p.label}
                                    </button>
                                  ))}
                                  <div className="inline-flex items-center gap-1 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 ml-1" title="Digite o valor em reais para calcular o peso/fração automaticamente">
                                    <span className="text-[10px] font-bold text-emerald-700">R$</span>
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      value={cartBrlMode[item.id] ?? ""}
                                      onChange={(e) => setCartQtyByBRL(item.id, e.target.value)}
                                      placeholder="por R$"
                                      className="w-12 bg-transparent text-[10px] font-mono font-bold text-emerald-800 outline-none placeholder:text-emerald-600/60"
                                    />
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-center">
                                <span className="text-gray-400 text-xs font-mono">{item.barcode}</span>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center justify-center bg-gray-50 rounded-lg border border-gray-200 p-0.5 w-fit mx-auto">
                                  <button onClick={() => updateQty(item.id, -step)} className="w-6 h-6 rounded-md hover:bg-gray-200 flex items-center justify-center text-gray-500 transition-colors">
                                    <Minus size={11} />
                                  </button>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={cartQtyDraft[item.id] ?? formatPdvQty(item.quantity, item.unit, item.name)}
                                    onChange={(e) => setExactCartQty(item.id, e.target.value, false)}
                                    onBlur={(e) => setExactCartQty(item.id, e.target.value, true)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.currentTarget.blur();
                                        setTimeout(() => inputRef.current?.focus(), 20);
                                      }
                                    }}
                                    aria-label={`Quantidade de ${item.name}`}
                                    className="w-16 text-center text-gray-800 font-bold text-sm font-mono bg-white rounded mx-0.5 py-0.5 border border-gray-200 focus:border-blue-500 outline-none"
                                  />
                                  <span className="text-[10px] font-bold text-gray-400 pr-1">{unitUpper}</span>
                                  <button onClick={() => updateQty(item.id, step)} className="w-6 h-6 rounded-md hover:bg-gray-200 flex items-center justify-center text-gray-500 transition-colors">
                                    <Plus size={11} />
                                  </button>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right text-gray-500 font-mono text-sm">R$ {fmt(item.price)}</td>
                              <td className="px-4 py-3 text-right text-gray-900 font-bold text-sm font-mono">R$ {fmt(item.price * item.quantity)}</td>
                              <td className="px-3 py-3 text-center">
                                <button onClick={() => removeItem(item.id)} className="p-1.5 rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all">
                                  <Trash2 size={15} />
                                </button>
                              </td>
                            </tr>
                          );})}
                        </tbody>
                      </table>
                    </div>
                  </>
                )
              ) : (
                <div className="h-full flex flex-col">
                  <div className="flex items-center justify-between mb-3 px-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-gray-800 uppercase tracking-wider">
                        Produtos: {selectedCategory}
                      </span>
                      <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                        {categoryProducts.length} itens
                      </span>
                    </div>
                    <span className="hidden sm:inline text-xs text-gray-500 font-medium">Toque no produto para adicionar</span>
                  </div>

                  {loadingCategoryProducts ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-gray-400 py-12">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mb-2"></div>
                      <span className="text-xs font-semibold text-gray-600">Carregando catálogo...</span>
                    </div>
                  ) : categoryProducts.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-gray-400 py-12">
                      <Package size={36} className="text-blue-200 mb-2" />
                      <div className="text-sm font-bold text-gray-700">Nenhum produto cadastrado nesta categoria</div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3 pb-4">
                      {categoryProducts.map((p) => {
                        const inCart = cart.find(c => c.id === p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              addToCart(p);
                              if (typeof window !== "undefined" && window.innerWidth >= 1024) {
                                setViewMode("cart");
                              }
                            }}
                            className="bg-white border border-gray-200 hover:border-blue-500 active:scale-[0.98] hover:shadow-md rounded-xl p-3 text-left flex flex-col justify-between transition-all group cursor-pointer relative"
                          >
                            {inCart && (
                              <span className="absolute -top-2 -right-2 bg-emerald-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full shadow-xs">
                                {formatPdvQty(inCart.quantity, inCart.unit, inCart.name)}x
                              </span>
                            )}
                            <div>
                              <div className="text-[10px] font-bold text-blue-600 uppercase tracking-wider mb-1 truncate">
                                {p.category?.name || selectedCategory}
                              </div>
                              <div className="text-xs font-bold text-gray-800 line-clamp-2 leading-tight group-hover:text-blue-600 transition-colors">
                                {p.name}
                              </div>
                              {p.barcode && (
                                <div className="text-[10px] text-gray-400 mt-1 font-mono truncate">
                                  {p.barcode}
                                </div>
                              )}
                            </div>
                            <div className="mt-3 pt-2 border-t border-gray-100 flex items-center justify-between">
                              <span className="text-sm font-black text-emerald-600 font-mono">
                                R$ {fmt(Number(p.price))}
                              </span>
                              <span className="w-6 h-6 rounded-lg bg-blue-50 group-hover:bg-blue-600 text-blue-600 group-hover:text-white flex items-center justify-center transition-colors">
                                <Plus size={13} />
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ── BARRA DE FECHAMENTO MOBILE (< lg) ── */}
          <div className="lg:hidden bg-white border-t border-gray-200 px-3 pt-2.5 pb-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] z-20 shrink-0 space-y-2">
            {/* Linha compacta de Desconto, CPF, Pedido e Fechar Caixa */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <div className="flex items-center gap-1 bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-1.5 shrink-0">
                <Tag size={12} className="text-blue-600" />
                <span className="text-[11px] font-bold text-gray-600">Desc R$</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountInput}
                  onChange={e => setDiscountInput(e.target.value)}
                  className="w-14 bg-white border border-gray-200 rounded-lg px-1.5 py-0.5 text-xs font-mono font-bold text-gray-800 outline-none text-right"
                  placeholder="0"
                />
              </div>

              <button
                type="button"
                onClick={() => { loadPdvCustomers(); setModal("cpf"); }}
                className={`flex items-center gap-1 border rounded-xl px-2.5 py-1.5 text-[11px] font-bold shrink-0 ${
                  selectedCustomer?.customerType === "FUNCIONARIO"
                    ? "bg-amber-50 border-amber-300 text-amber-900"
                    : "bg-gray-50 hover:bg-gray-100 border-gray-200 text-gray-700"
                }`}
              >
                {selectedCustomer?.customerType === "FUNCIONARIO" ? (
                  <Briefcase size={12} className="text-amber-600" />
                ) : (
                  <User size={12} className="text-blue-600" />
                )}
                <span className="truncate max-w-[110px]">
                  {selectedCustomer?.name || cpfInput || "Cliente / Func."}
                </span>
              </button>

              <button
                type="button"
                onClick={() => openOrderModal("orders")}
                className="flex items-center gap-1 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-gray-700 shrink-0"
              >
                <Download size={12} className="text-blue-600" />
                <span>Pedido</span>
              </button>

              {hotelTabsEnabled && hotelRooms.length > 0 && (
                <button
                  type="button"
                  onClick={() => (cart.length > 0 ? setModal("roomlaunch") : openOrderModal("rooms"))}
                  className="flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 shrink-0"
                >
                  <BedDouble size={12} className="text-indigo-600" />
                  <span>{cart.length > 0 ? "Lançar Quarto" : "Quartos"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setModal("closing")}
                className="flex items-center gap-1 bg-gray-50 hover:bg-amber-50 border border-gray-200 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-gray-700 shrink-0 ml-auto"
              >
                <LogOut size={12} className="text-amber-600" />
                <span>Fechar</span>
              </button>
            </div>

            {/* Linha principal: Total da Venda + Botão Finalizar */}
            <div className="flex items-center gap-2.5">
              <div className="flex-1 bg-gradient-to-r from-blue-700 via-blue-600 to-blue-500 rounded-2xl px-3.5 py-2.5 text-white flex items-center justify-between shadow-sm">
                <div>
                  <span className="text-[9px] font-black uppercase tracking-wider text-blue-100 block leading-none">
                    TOTAL ({String(roundPdvQty(cart.reduce((a, b) => a + b.quantity, 0))).replace(".", ",")} un)
                  </span>
                  <span className="text-xl sm:text-2xl font-black font-mono tracking-tight leading-tight">
                    R$ {fmt(total)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => { if (cart.length > 0) setModal("payment"); }}
                disabled={cart.length === 0}
                className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-black px-5 py-3.5 rounded-2xl text-sm shadow-md shadow-emerald-600/20 active:scale-95 transition-all shrink-0 cursor-pointer"
              >
                Finalizar Venda ➔
              </button>
            </div>
          </div>

          {/* ── RIGHT PANEL: Payment & Resumo (Desktop >= lg) ── */}
          <div className="hidden lg:flex w-[280px] bg-white flex-col border-l border-gray-200 shrink-0 z-20 shadow-xl">

            {/* Total Block — Estilo Card Azul Profundo */}
            <div className="p-4">
              <div className="bg-gradient-to-br from-blue-700 via-blue-600 to-blue-500 rounded-2xl p-5 text-white text-center shadow-md">
                <span className="text-blue-200 text-[10px] font-black tracking-widest uppercase block mb-1">
                  TOTAL DA VENDA
                </span>
                <div className="font-black text-4xl font-mono tracking-tight leading-none">
                  R$ {fmt(total)}
                </div>
              </div>
            </div>

            {/* Form & Resumo — Sem duplicidades */}
            <div className="flex-1 px-4 space-y-3.5 overflow-y-auto">
              {/* Desconto (R$) — F6 */}
              <div className="space-y-1.5 bg-gray-50/70 border border-gray-200/80 p-3 rounded-2xl">
                <div className="flex items-center justify-between text-xs font-bold text-gray-700">
                  <span className="flex items-center gap-1.5">
                    <Tag size={14} className="text-blue-600" /> Desconto (R$)
                  </span>
                  <span className="text-[10px] text-gray-400 font-mono">F6</span>
                </div>
                <div className="relative">
                  <input
                    ref={discountInputRef}
                    type="number"
                    value={discountInput}
                    onChange={e => setDiscountInput(e.target.value)}
                    className="w-full bg-white border border-gray-200 focus:border-blue-500 text-gray-800 font-mono px-3 py-2 rounded-xl outline-none text-sm transition-all"
                    min="0"
                    step="0.01"
                    placeholder="0,00"
                  />
                </div>
              </div>

              {/* Cliente / Funcionário — F8 */}
              <div className="space-y-1.5 bg-gray-50/70 border border-gray-200/80 p-3 rounded-2xl">
                <div className="flex items-center justify-between text-xs font-bold text-gray-700">
                  <span className="flex items-center gap-1.5">
                    <User size={14} className="text-blue-600" /> Cliente / Funcionário
                  </span>
                  <span className="text-[10px] text-gray-400 font-mono">F8</span>
                </div>
                <button
                  type="button"
                  onClick={() => { loadPdvCustomers(); setModal("cpf"); }}
                  className={`w-full border px-3 py-2 rounded-xl outline-none text-xs transition-all flex justify-between items-center cursor-pointer shadow-2xs ${
                    selectedCustomer?.customerType === "FUNCIONARIO"
                      ? "bg-amber-50 border-amber-300 hover:border-amber-400 text-amber-950"
                      : "bg-white border-gray-200 hover:border-blue-400 text-gray-600"
                  }`}
                >
                  {selectedCustomer ? (
                    <div className="min-w-0 text-left">
                      <div className="font-bold text-gray-900 truncate flex items-center gap-1.5">
                        {selectedCustomer.name}
                      </div>
                      {selectedCustomer.customerType === "FUNCIONARIO" ? (
                        <div className="text-[10px] font-extrabold text-amber-700">
                          FUNCIONÁRIO • Crediário liberado
                        </div>
                      ) : (
                        selectedCustomer.document && (
                          <div className="text-[10px] font-mono text-gray-500">
                            {selectedCustomer.document}
                          </div>
                        )
                      )}
                    </div>
                  ) : cpfInput ? (
                    <span className="font-mono font-bold text-blue-600 truncate">{cpfInput}</span>
                  ) : (
                    <span className="text-gray-400 text-xs">Selecionar cliente...</span>
                  )}
                  <ChevronRight size={14} className="text-gray-400 shrink-0" />
                </button>
              </div>
            </div>

            {/* Action Buttons — Operações Separadas e Enxutas */}
            <div className="p-4 space-y-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => { if (cart.length > 0) setModal("payment"); }}
                disabled={cart.length === 0}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white font-extrabold py-3.5 rounded-2xl text-sm transition-all shadow-md shadow-blue-500/20 flex flex-col items-center justify-center cursor-pointer active:scale-[0.99]"
              >
                <span>Finalizar Venda</span>
                <span className="text-[10px] font-mono text-blue-200 font-medium">F10</span>
              </button>

              <button
                type="button"
                onClick={() => printReceipt(lastSaleId || "preview", cart, total, subtotal, parseFloat(discountInput) || 0, paymentMethod, parseFloat(amountGiven) || 0, troco)}
                className="w-full bg-white hover:bg-blue-50/60 text-blue-700 font-bold py-2.5 rounded-2xl text-xs transition-all border border-blue-200 flex items-center justify-center gap-2 cursor-pointer shadow-2xs active:scale-[0.99]"
              >
                <FileText size={15} className="text-blue-600" />
                <span>Imprimir Cupom</span>
                <span className="text-[10px] font-mono text-gray-400 font-normal">F7</span>
              </button>

              {hotelTabsEnabled && hotelRooms.length > 0 && cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setModal("roomlaunch")}
                  className="w-full bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold py-2.5 rounded-2xl text-xs transition-all border border-indigo-200 flex items-center justify-center gap-2 cursor-pointer shadow-2xs active:scale-[0.99]"
                >
                  <BedDouble size={15} className="text-indigo-600" />
                  <span className="truncate">
                    Lançar em Quarto ({hotelCustomers[0]?.name || "Quartos"})
                  </span>
                </button>
              )}

              <div className="pt-2 border-t border-gray-100 flex gap-2">
                <button
                  type="button"
                  onClick={() => openOrderModal("orders")}
                  className="flex-1 bg-gray-50 hover:bg-gray-100 text-gray-600 font-semibold py-1.5 rounded-xl text-[11px] transition-colors border border-gray-200 flex items-center justify-center gap-1 cursor-pointer"
                  title="Importar Pedido ou Ver Comandas de Quartos"
                >
                  <Download size={12} /> {hotelTabsEnabled ? "Pedidos / Quartos" : "Pedido"}
                </button>
                <button
                  type="button"
                  onClick={() => setModal("closing")}
                  className="flex-1 bg-gray-50 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-300 text-gray-600 font-semibold py-1.5 rounded-xl text-[11px] transition-colors border border-gray-200 flex items-center justify-center gap-1 cursor-pointer"
                  title="Fechar Turno de Caixa"
                >
                  <LogOut size={12} /> Fechar Caixa
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── RODAPÉ COM ATALHOS ESSENCIAIS (CYBERTECH RP - Desktop) ── */}
      <div className="hidden lg:flex bg-[#00245a] text-white px-5 py-2 items-center justify-between text-xs font-bold border-t border-blue-900 shrink-0 z-30 select-none">
        <div className="flex items-center gap-3 overflow-x-auto">
          <button
            type="button"
            onClick={() => inputRef.current?.focus()}
            className="flex items-center gap-1.5 hover:text-blue-200 transition-colors cursor-pointer shrink-0"
          >
            <span className="w-5 h-5 rounded bg-blue-500/30 border border-blue-400/50 flex items-center justify-center text-[10px] font-black">
              F2
            </span>
            <span>Buscar</span>
          </button>
          <span className="text-blue-400/40">|</span>

          <button
            type="button"
            onClick={() => setModal("quantity")}
            className="flex items-center gap-1.5 hover:text-blue-200 transition-colors cursor-pointer shrink-0"
          >
            <span className="w-5 h-5 rounded bg-blue-500/30 border border-blue-400/50 flex items-center justify-center text-[10px] font-black">
              F3
            </span>
            <span>Quantidade</span>
          </button>
          <span className="text-blue-400/40">|</span>

          <button
            type="button"
            onClick={() => {
              setPriceCheckQuery("");
              setPriceCheckResult(null);
              setModal("pricecheck");
            }}
            className="flex items-center gap-1.5 hover:text-blue-200 transition-colors cursor-pointer shrink-0"
          >
            <span className="w-5 h-5 rounded bg-blue-500/30 border border-blue-400/50 flex items-center justify-center text-[10px] font-black">
              F4
            </span>
            <span>Consultar</span>
          </button>
          <span className="text-blue-400/40">|</span>

          <button
            type="button"
            onClick={() => {
              discountInputRef.current?.focus();
              discountInputRef.current?.select();
            }}
            className="flex items-center gap-1.5 hover:text-blue-200 transition-colors cursor-pointer shrink-0"
          >
            <span className="w-5 h-5 rounded bg-blue-500/30 border border-blue-400/50 flex items-center justify-center text-[10px] font-black">
              F6
            </span>
            <span>Desconto</span>
          </button>
          <span className="text-blue-400/40">|</span>

          <button
            type="button"
            onClick={() =>
              printReceipt(
                lastSaleId || "preview",
                cart,
                total,
                subtotal,
                parseFloat(discountInput) || 0,
                paymentMethod,
                parseFloat(amountGiven) || 0,
                troco
              )
            }
            className="flex items-center gap-1.5 hover:text-blue-200 transition-colors cursor-pointer shrink-0"
          >
            <span className="w-5 h-5 rounded bg-blue-500/30 border border-blue-400/50 flex items-center justify-center text-[10px] font-black">
              F7
            </span>
            <span>Imprimir Cupom</span>
          </button>
          <span className="text-blue-400/40">|</span>

          <button
            type="button"
            onClick={() => setModal("cpf")}
            className="flex items-center gap-1.5 hover:text-blue-200 transition-colors cursor-pointer shrink-0"
          >
            <span className="w-5 h-5 rounded bg-blue-500/30 border border-blue-400/50 flex items-center justify-center text-[10px] font-black">
              F8
            </span>
            <span>Cliente</span>
          </button>
          <span className="text-blue-400/40">|</span>

          <button
            type="button"
            onClick={() => setViewMode((v) => (v === "catalog" ? "cart" : "catalog"))}
            className="flex items-center gap-1.5 hover:text-blue-200 transition-colors cursor-pointer shrink-0"
          >
            <span className="w-5 h-5 rounded bg-blue-500/30 border border-blue-400/50 flex items-center justify-center text-[10px] font-black">
              F9
            </span>
            <span>{viewMode === "catalog" ? "Carrinho" : "Catálogo"}</span>
          </button>
          <span className="text-blue-400/40">|</span>

          <button
            type="button"
            onClick={() => {
              if (cart.length > 0) setModal("payment");
            }}
            className="flex items-center gap-1.5 hover:text-blue-200 transition-colors cursor-pointer shrink-0"
          >
            <span className="w-5 h-5 rounded bg-blue-500/30 border border-blue-400/50 flex items-center justify-center text-[10px] font-black">
              F10
            </span>
            <span>Pagamento</span>
          </button>
          <span className="text-blue-400/40">|</span>

          <button
            type="button"
            onClick={() => setIsAdjustModalOpen(true)}
            className="flex items-center gap-1.5 hover:text-amber-200 text-amber-300 font-bold transition-colors cursor-pointer shrink-0"
            title="Ajustar Venda / Corrigir Desconto ou Erro no Caixa (F11)"
          >
            <span className="w-5 h-5 rounded bg-amber-500/30 border border-amber-400/50 flex items-center justify-center text-[10px] font-black text-amber-200">
              F11
            </span>
            <span>Ajustar Venda</span>
          </button>
          <span className="text-blue-400/40">|</span>

          <button
            type="button"
            onClick={() => {
              if (cart.length > 0 && confirm("Cancelar cupom atual e limpar itens?")) {
                setCart([]);
                setDiscountInput("0");
                setMultiplier(1);
                setBarcodeInput("");
                setTimeout(() => inputRef.current?.focus(), 50);
              }
            }}
            className="flex items-center gap-1.5 hover:text-rose-300 text-rose-200 transition-colors cursor-pointer shrink-0"
          >
            <span className="w-5 h-5 rounded bg-rose-500/30 border border-rose-400/50 flex items-center justify-center text-[10px] font-black">
              ESC
            </span>
            <span>Cancelar</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-blue-200 text-xs shrink-0 pl-3">
          <div
            className="flex items-center gap-1.5 bg-blue-950/60 px-2 py-0.5 rounded-md border border-blue-800/60"
            title="Conexão com a Nuvem e Catálogo Local"
          >
            <Wifi size={13} className={isOfflineMode ? "text-amber-400" : "text-emerald-400"} />
            <span className="text-[11px] font-medium">
              {isOfflineMode ? "Offline (Local)" : "Nuvem Conectada"}
            </span>
          </div>
          <div className="flex items-center gap-1.5" title="Bip do Leitor Ativo">
            <Volume2 size={14} className="text-blue-300" />
          </div>
          <div className="flex items-center gap-1.5" title="Alimentação / Bateria">
            <Battery size={14} className="text-emerald-400" />
            <span className="text-[11px] font-mono">100%</span>
          </div>
          <div className="text-[11px] font-mono text-white/90 hidden sm:inline">
            {new Date().toLocaleDateString("pt-BR")}
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════
          MODALS
      ══════════════════════════════════════ */}

      {/* ── Payment Modal ── */}
      {modal === "payment" && (() => {
        const typedAmt = parseFloat(amountGiven);
        const hasTyped = Number.isFinite(typedAmt) && typedAmt > 0;
        const isPartialAmt = hasTyped && typedAmt < remainingToPay - 0.009;
        const isOverNonMoney = hasTyped && typedAmt > remainingToPay + 0.009 && paymentMethod !== "MONEY";
        const canConfirmSale =
          !isPartialAmt &&
          !isOverNonMoney &&
          (remainingToPay <= 0.009 || !hasTyped || typedAmt >= remainingToPay - 0.009);
        const activeTroco =
          paymentMethod === "MONEY" && hasTyped && typedAmt > remainingToPay
            ? Math.max(0, Number((typedAmt - remainingToPay).toFixed(2)))
            : 0;
        const addPartialPayment = () => {
          if (!isPartialAmt) return;
          const amt = Number(typedAmt.toFixed(2));
          const nextRemaining = Math.max(0, Number((remainingToPay - amt).toFixed(2)));
          setSplitPayments(prev => [
            ...prev,
            {
              id: `sp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              method: paymentMethod,
              label: PAYMENT_METHOD_LABELS[paymentMethod] || paymentMethod,
              amount: amt,
            },
          ]);
          setAmountGiven(nextRemaining > 0 ? nextRemaining.toFixed(2) : "");
        };
        return (
        <ModalWrapper title="Pagamento da Venda" icon={<CreditCard size={18} />} onClose={() => { if (!isFinalizingRef.current) setModal(""); }}>
          <form onSubmit={e => {
            e.preventDefault();
            if (isFinalizingRef.current) return;
            if (isPartialAmt) {
              addPartialPayment();
            } else if (canConfirmSale) {
              handleFinalizeSale();
            }
          }} className="p-4 space-y-3.5">
            {/* Total Banner */}
            <div className="bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 rounded-xl p-3.5 text-white shadow-md flex items-center justify-between">
              <div>
                <span className="text-blue-200 text-[10px] font-black tracking-widest uppercase">VALOR TOTAL DA VENDA</span>
                <div className="text-white font-black font-mono text-3xl tracking-tight leading-none mt-1">R$ {fmt(total)}</div>
              </div>
              <div className="bg-white/10 backdrop-blur-xs border border-white/20 rounded-xl px-3 py-1.5 text-right">
                <span className="text-[10px] uppercase font-bold text-blue-100 block">ITENS</span>
                <span className="text-xs font-black text-white">{String(roundPdvQty(cart.reduce((a, b) => a + b.quantity, 0))).replace(".", ",")} un</span>
              </div>
            </div>

            {/* Forma de Pagamento */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-gray-800 text-[11px] font-black uppercase tracking-wider">
                  Forma de Pagamento
                </span>
                <button
                  type="button"
                  onClick={() => setShowPosConfig(v => !v)}
                  className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1 transition-colors cursor-pointer ${showPosConfig
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-gray-100 hover:bg-gray-200 text-gray-700 border-gray-200"
                    }`}
                >
                  <Settings size={11} /> {showPosConfig ? "Fechar Config." : "Configurar POS / Cliente"}
                </button>
              </div>

              {/* Painel Rápido de Configuração por Cliente (quando aberto) */}
              {showPosConfig && (
                <div className="mb-3 p-3.5 rounded-2xl bg-slate-50 border border-blue-200 space-y-3 text-xs animate-in fade-in duration-150">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <span className="font-black text-slate-800 uppercase text-[10px] tracking-wider">
                      Configuração de Pagamento do Cliente
                    </span>
                    <label className="flex items-center gap-1.5 font-bold text-[11px] text-blue-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pdvPayConfig.posModeEnabled}
                        onChange={e =>
                          updateClientPayConfig({ ...pdvPayConfig, posModeEnabled: e.target.checked })
                        }
                        className="rounded text-blue-600"
                      />
                      Usar Modo Maquineta POS em Cartões
                    </label>
                  </div>

                  {/* Quais etapas pedir na Maquineta POS */}
                  {pdvPayConfig.posModeEnabled && (
                    <div className="grid grid-cols-2 gap-1.5 bg-white p-2.5 rounded-xl border border-slate-200">
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pdvPayConfig.askAcquirer}
                          onChange={e =>
                            updateClientPayConfig({ ...pdvPayConfig, askAcquirer: e.target.checked })
                          }
                        />
                        Pedir Administradora (POS)
                      </label>
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pdvPayConfig.askBrand}
                          onChange={e =>
                            updateClientPayConfig({ ...pdvPayConfig, askBrand: e.target.checked })
                          }
                        />
                        Pedir Bandeira do Cartão
                      </label>
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pdvPayConfig.requireAuthCode}
                          onChange={e =>
                            updateClientPayConfig({ ...pdvPayConfig, requireAuthCode: e.target.checked })
                          }
                        />
                        Exigir Código do Comprovante
                      </label>
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pdvPayConfig.allowInstallments}
                          onChange={e =>
                            updateClientPayConfig({ ...pdvPayConfig, allowInstallments: e.target.checked })
                          }
                        />
                        Permitir Parcelamento Crédito
                      </label>
                    </div>
                  )}

                  {/* Maquinetas que o cliente trabalha */}
                  <div>
                    <div className="text-[10px] font-black text-gray-500 uppercase mb-1">
                      Maquinetas (Administradoras) deste Cliente:
                    </div>
                    <div className="flex flex-wrap gap-1 mb-1.5">
                      {Array.from(new Set([...ALL_SUGGESTED_ACQUIRERS, ...pdvPayConfig.acquirers])).map(acq => {
                        const active = pdvPayConfig.acquirers.includes(acq);
                        return (
                          <button
                            key={acq}
                            type="button"
                            onClick={() => {
                              const next = active
                                ? pdvPayConfig.acquirers.filter(a => a !== acq)
                                : [...pdvPayConfig.acquirers, acq];
                              if (next.length > 0) {
                                updateClientPayConfig({ ...pdvPayConfig, acquirers: next });
                              }
                            }}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${active
                                ? "bg-blue-600 text-white border-blue-600"
                                : "bg-white text-gray-500 border-gray-200 hover:border-gray-300"
                              }`}
                          >
                            {active ? "✓ " : "+ "}
                            {acq}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={newAcquirerInput}
                        onChange={e => setNewAcquirerInput(e.target.value)}
                        placeholder="Outra maquineta do cliente..."
                        className="flex-1 bg-white border border-gray-200 rounded-lg px-2 py-1 text-[11px] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const v = newAcquirerInput.trim();
                          if (v && !pdvPayConfig.acquirers.includes(v)) {
                            updateClientPayConfig({
                              ...pdvPayConfig,
                              acquirers: [...pdvPayConfig.acquirers, v],
                            });
                            setNewAcquirerInput("");
                          }
                        }}
                        className="px-2.5 py-1 bg-blue-600 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                      >
                        Adicionar
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {(cpfInput || selectedCustomer?.document || "").replace(/\D/g, "").length === 14 && (
                <div className="mb-3 p-3 rounded-xl bg-indigo-50 border border-indigo-200 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                      <FileText size={14} className="text-indigo-600" />
                      <span>Cliente CNPJ — Gerar DANFE (NF-e Modelo 55)</span>
                    </div>
                    <p className="text-[11px] text-indigo-700 leading-snug">
                      Não gera cupom fiscal (NFC-e). No caixa imprime apenas o comprovante de retirada e envia a DANFE por e-mail / PDF.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                    <input
                      type="checkbox"
                      checked={issueDanfeForCnpj}
                      onChange={(e) => setIssueDanfeForCnpj(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5.5 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:bg-indigo-600 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:after:translate-x-4.5" />
                  </label>
                </div>
              )}

              <div className={`grid gap-1.5 ${selectedCustomer?.customerType === "FUNCIONARIO" ? "grid-cols-2 sm:grid-cols-6" : "grid-cols-2 sm:grid-cols-5"}`}>
                {[
                  { key: "MONEY", label: "Dinheiro", icon: <Banknote size={18} /> },
                  { key: "PIX", label: "PIX", icon: <QrCode size={18} /> },
                  {
                    key: "CREDIT_CARD",
                    label: pdvPayConfig.posModeEnabled ? "Crédito POS" : "Crédito",
                    icon: <CreditCard size={18} />,
                  },
                  {
                    key: "DEBIT_CARD",
                    label: pdvPayConfig.posModeEnabled ? "Débito POS" : "Débito",
                    icon: <CreditCard size={18} />,
                  },
                  {
                    key: "VOUCHER",
                    label: pdvPayConfig.posModeEnabled ? "Voucher POS" : "Voucher",
                    icon: <Zap size={18} />,
                  },
                  ...(selectedCustomer?.customerType === "FUNCIONARIO"
                    ? [{ key: "CREDIARIO", label: "Crediário", icon: <Briefcase size={18} /> }]
                    : []),
                ]
                  .filter(p => p.key === "CREDIARIO" || pdvPayConfig.enabledMethods[p.key as keyof typeof pdvPayConfig.enabledMethods] !== false)
                  .map(p => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(p.key);
                        setCrediarioError("");
                        if (splitPayments.length > 0 || p.key !== "MONEY") {
                          setAmountGiven(remainingToPay.toFixed(2));
                        }
                        if (p.key === "CREDIT_CARD" || p.key === "DEBIT_CARD" || p.key === "VOUCHER") {
                          setPosStep(getInitialPosStep());
                        }
                      }}
                      className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl border-2 transition-all font-bold cursor-pointer ${
                        paymentMethod === p.key
                          ? p.key === "CREDIARIO"
                            ? "border-amber-600 bg-amber-600 text-white shadow-xs"
                            : "border-blue-600 bg-blue-600 text-white shadow-xs"
                          : p.key === "CREDIARIO"
                          ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                          : "border-gray-200 bg-white text-gray-700 hover:border-blue-300 hover:bg-gray-50"
                        }`}
                    >
                      {p.icon}
                      <span className="text-[11px] leading-tight">{p.label}</span>
                    </button>
                  ))}
              </div>

              {splitPayments.length > 0 && (
                <div className="mt-2.5 p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {splitPayments.map(sp => (
                      <span
                        key={sp.id}
                        className="inline-flex items-center gap-1.5 bg-white border border-amber-200 text-gray-900 px-2.5 py-1 rounded-lg text-[11px] font-bold"
                      >
                        {sp.label}: <strong className="font-mono">R$ {fmt(sp.amount)}</strong>
                        <button
                          type="button"
                          onClick={() => {
                            const nextList = splitPayments.filter(x => x.id !== sp.id);
                            const nextPaid = nextList.reduce((acc, item) => acc + item.amount, 0);
                            const nextRem = Math.max(0, Number((total - nextPaid).toFixed(2)));
                            setSplitPayments(nextList);
                            setAmountGiven(nextRem > 0 ? nextRem.toFixed(2) : "");
                          }}
                          className="text-rose-500 hover:text-rose-700 cursor-pointer"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="text-[11px] font-bold text-amber-900 flex items-center justify-between gap-2">
                    <span>
                      {remainingToPay > 0.009
                        ? "Pagamento parcial recebido. Escolha a próxima forma de pagamento para completar o valor da compra."
                        : "Valor total da compra atingido. Pode confirmar a venda!"}
                    </span>
                    <span className="font-mono font-black shrink-0">
                      Restante: R$ {fmt(remainingToPay)}
                    </span>
                  </div>
                </div>
              )}

              {selectedCustomer?.customerType !== "FUNCIONARIO" && (
                <button
                  type="button"
                  onClick={() => {
                    loadPdvCustomers();
                    setCustomerModalFilter("FUNCIONARIO");
                    setModal("cpf");
                  }}
                  className="mt-2 w-full py-1.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-bold flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Briefcase size={13} className="text-amber-700" />
                    Compra de Funcionário (Crediário)? Selecione o colaborador aqui (F8)
                  </span>
                  <ChevronRight size={13} />
                </button>
              )}
            </div>

            {/* ── PAINEL CREDIÁRIO FUNCIONÁRIO ── */}
            {paymentMethod === "CREDIARIO" && selectedCustomer?.customerType === "FUNCIONARIO" && (
              <div className="bg-amber-50/90 border border-amber-300 rounded-2xl p-4 space-y-3 animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 block">
                      Crediário em Aberto — Funcionário
                    </span>
                    <span className="text-sm font-black text-gray-900">{selectedCustomer.name}</span>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-amber-200/80 text-amber-950 font-black text-[10px] uppercase">
                    Em Aberto
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center bg-white border border-amber-200 rounded-xl p-2.5">
                  <div>
                    <span className="text-[10px] text-gray-500 block font-bold">Em Aberto</span>
                    <span className="font-mono font-black text-xs text-gray-900">
                      R$ {fmt(Number(selectedCustomer.creditUsed || 0))}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-gray-500 block font-bold">Esta Compra</span>
                    <span className="font-mono font-black text-xs text-amber-700">
                      + R$ {fmt(total)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-gray-500 block font-bold">Novo Saldo</span>
                    <span className="font-mono font-black text-xs text-red-700">
                      R$ {fmt(Number(selectedCustomer.creditUsed || 0) + total)}
                    </span>
                  </div>
                </div>

                {Number(selectedCustomer.creditLimit || 0) > 0 && (
                  <div className="text-[11px] font-bold text-amber-900 flex justify-between">
                    <span>Limite cadastrado:</span>
                    <span className="font-mono">R$ {fmt(Number(selectedCustomer.creditLimit))}</span>
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-amber-900 mb-1">
                    PIN / Senha de Confirmação *
                  </label>
                  <input
                    type="password"
                    value={crediarioPin}
                    onChange={(e) => {
                      setCrediarioPin(e.target.value);
                      setCrediarioError("");
                    }}
                    autoFocus
                    placeholder="Digite o PIN ou senha de autorização..."
                    className="w-full bg-white border-2 border-amber-300 focus:border-amber-600 rounded-xl px-3 py-2 text-sm font-mono font-bold text-gray-900 outline-none"
                  />
                </div>

                {crediarioError && (
                  <div className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {crediarioError}
                  </div>
                )}
              </div>
            )}

            {/* ── PAINEL MAQUINETA POS: UMA INFORMAÇÃO POR VEZ (PASSO A PASSO) ── */}
            {(paymentMethod === "CREDIT_CARD" || paymentMethod === "DEBIT_CARD" || paymentMethod === "VOUCHER") &&
              pdvPayConfig.posModeEnabled && (
                <div className="bg-gray-50/80 border border-gray-200 rounded-2xl p-4 animate-in fade-in slide-in-from-top-1 duration-150">
                  {/* ETAPA 1: SELECIONAR APENAS A ADMINISTRADORA (MAQUINETA POS) */}
                  {posStep === "ACQUIRER" && pdvPayConfig.askAcquirer && (
                    <div className="animate-in fade-in duration-150">
                      <div className="flex items-center justify-between mb-2.5">
                        <label className="text-gray-700 text-xs font-black uppercase tracking-wider">
                          1. Selecione a Administradora (Maquineta POS)
                        </label>
                        <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                          Passo 1 de {1 + (pdvPayConfig.askBrand ? 1 : 0) + 1}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {pdvPayConfig.acquirers.map(acq => {
                          const active = posAcquirer === acq;
                          return (
                            <button
                              key={acq}
                              type="button"
                              onClick={() => {
                                setPosAcquirer(acq);
                                setPosStep(pdvPayConfig.askBrand ? "BRAND" : "AUTH");
                              }}
                              className={`py-3 px-3.5 rounded-xl border-2 text-sm font-black flex items-center justify-between transition-all cursor-pointer ${active
                                  ? "border-blue-600 bg-blue-50 text-blue-700 shadow-xs"
                                  : "border-gray-200 bg-white text-gray-800 hover:border-blue-400 hover:bg-blue-50/40"
                                }`}
                            >
                              <span className="truncate">{acq}</span>
                              <ChevronRight size={15} className="text-gray-400 shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* ETAPA 2: SELECIONAR APENAS A BANDEIRA DO CARTÃO */}
                  {posStep === "BRAND" && pdvPayConfig.askBrand && (
                    <div className="animate-in fade-in duration-150">
                      <div className="flex items-center justify-between mb-2.5">
                        <div className="flex items-center gap-2">
                          {pdvPayConfig.askAcquirer && (
                            <button
                              type="button"
                              onClick={() => setPosStep("ACQUIRER")}
                              className="text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                            >
                              ← {posAcquirer}
                            </button>
                          )}
                          <label className="text-gray-700 text-xs font-black uppercase tracking-wider">
                            Selecione a Bandeira do Cartão
                          </label>
                        </div>
                        <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                          Passo {pdvPayConfig.askAcquirer ? 2 : 1} de{" "}
                          {1 + (pdvPayConfig.askAcquirer ? 1 : 0) + 1}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {pdvPayConfig.brands.map(brand => {
                          const active = posBrand === brand;
                          return (
                            <button
                              key={brand}
                              type="button"
                              onClick={() => {
                                setPosBrand(brand);
                                setPosStep("AUTH");
                              }}
                              className={`py-3 px-3.5 rounded-xl border-2 text-sm font-black flex items-center justify-between transition-all cursor-pointer ${active
                                  ? "border-blue-600 bg-blue-50 text-blue-700 shadow-xs"
                                  : "border-gray-200 bg-white text-gray-800 hover:border-blue-400 hover:bg-blue-50/40"
                                }`}
                            >
                              <span className="truncate">{brand}</span>
                              <ChevronRight size={15} className="text-gray-400 shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* ETAPA 3: DIGITAR APENAS O CÓDIGO DE AUTENTICAÇÃO / NSU (+ PARCELAS) */}
                  {posStep === "AUTH" && (
                    <div className="space-y-3 animate-in fade-in duration-150">
                      {(pdvPayConfig.askAcquirer || pdvPayConfig.askBrand) && (
                        <div className="flex items-center justify-between bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs">
                          <div className="flex items-center gap-2 font-bold text-gray-700">
                            {pdvPayConfig.askAcquirer && (
                              <button
                                type="button"
                                onClick={() => setPosStep("ACQUIRER")}
                                className="text-blue-700 hover:underline cursor-pointer"
                              >
                                {posAcquirer}
                              </button>
                            )}
                            {pdvPayConfig.askAcquirer && pdvPayConfig.askBrand && (
                              <span className="text-gray-300">•</span>
                            )}
                            {pdvPayConfig.askBrand && (
                              <button
                                type="button"
                                onClick={() => setPosStep("BRAND")}
                                className="text-blue-700 hover:underline cursor-pointer"
                              >
                                {posBrand}
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setPosStep(getInitialPosStep())}
                            className="text-[11px] font-bold text-gray-500 hover:text-blue-600 cursor-pointer"
                          >
                            Trocar
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-12 gap-2">
                        <div
                          className={
                            paymentMethod === "CREDIT_CARD" && pdvPayConfig.allowInstallments
                              ? "col-span-8"
                              : "col-span-12"
                          }
                        >
                          <label className="text-gray-700 text-xs font-black uppercase tracking-wider mb-1.5 block">
                            Código de Autenticação / NSU (Comprovante)
                            {pdvPayConfig.requireAuthCode ? " *" : ""}
                          </label>
                          <input
                            type="text"
                            value={posAuthCode}
                            onChange={e => setPosAuthCode(e.target.value.toUpperCase())}
                            placeholder="Digite o código impresso no comprovante"
                            autoFocus
                            className="w-full bg-white border-2 border-blue-500 focus:border-blue-600 text-gray-900 font-mono font-bold text-base px-3.5 py-2.5 rounded-xl outline-none"
                          />
                        </div>

                        {paymentMethod === "CREDIT_CARD" && pdvPayConfig.allowInstallments && (
                          <div className="col-span-4">
                            <label className="text-gray-700 text-xs font-black uppercase tracking-wider mb-1.5 block">
                              Parcelas
                            </label>
                            <select
                              value={posInstallments}
                              onChange={e => setPosInstallments(e.target.value)}
                              className="w-full bg-white border-2 border-gray-300 focus:border-blue-600 text-gray-900 font-bold text-xs px-2.5 py-3 rounded-xl outline-none"
                            >
                              <option value="1">1x À Vista</option>
                              <option value="2">2x</option>
                              <option value="3">3x</option>
                              <option value="4">4x</option>
                              <option value="5">5x</option>
                              <option value="6">6x</option>
                              <option value="10">10x</option>
                              <option value="12">12x</option>
                            </select>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

            {/* Valor (Dinheiro ou Parcela de qualquer meio) */}
            {paymentMethod !== "CREDIARIO" && (
              <div className="space-y-2 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="flex justify-between items-center">
                  <span className="text-gray-800 text-[11px] font-black uppercase tracking-wider">
                    {paymentMethod === "MONEY" ? "Valor Recebido" : `Valor em ${PAYMENT_METHOD_LABELS[paymentMethod] || paymentMethod}`}
                  </span>
                  {activeTroco > 0 ? (
                    <span className="text-emerald-700 text-xs font-black font-mono">
                      Troco: R$ {fmt(activeTroco)}
                    </span>
                  ) : isPartialAmt ? (
                    <span className="text-indigo-700 text-xs font-black font-mono">
                      Falta depois: R$ {fmt(remainingToPay - typedAmt)}
                    </span>
                  ) : null}
                </div>

                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 font-bold text-base">R$</span>
                  <input
                    type="number"
                    value={amountGiven}
                    onChange={e => setAmountGiven(e.target.value)}
                    className="w-full bg-white border-2 border-gray-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-gray-900 font-mono font-black text-2xl text-right pl-10 pr-3 py-2 rounded-xl outline-none shadow-2xs transition-all"
                    placeholder={remainingToPay.toFixed(2)}
                    autoFocus
                    step="0.01"
                  />
                </div>

                {paymentMethod === "MONEY" && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAmountGiven(String(remainingToPay))}
                      className="flex-1 py-1 px-1 bg-gray-100 hover:bg-gray-200 text-gray-800 text-[11px] font-bold rounded-lg border border-gray-200 transition-colors cursor-pointer"
                    >
                      Exato
                    </button>
                    {[10, 20, 50, 100].map(val => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAmountGiven(String(val))}
                        className="flex-1 py-1 px-1 bg-gray-100 hover:bg-gray-200 text-gray-800 text-[11px] font-bold rounded-lg border border-gray-200 transition-colors cursor-pointer"
                      >
                        R$ {val}
                      </button>
                    ))}
                  </div>
                )}

                {isOverNonMoney && (
                  <div className="bg-rose-50 border border-rose-300 rounded-xl px-3.5 py-2 text-rose-800 text-xs font-bold">
                    Apenas pagamento em Dinheiro permite valor maior que o restante (troco).
                  </div>
                )}

                {isPartialAmt && (
                  <div className="bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2">
                    <span className="text-amber-900 text-[11px] font-bold">
                      Valor parcial (Restante: R$ {fmt(remainingToPay - typedAmt)}). Confirme a parcela para escolher a próxima forma.
                    </span>
                    <button
                      type="button"
                      onClick={addPartialPayment}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black cursor-pointer"
                    >
                      + Lançar R$ {fmt(typedAmt)}
                    </button>
                  </div>
                )}

                {activeTroco > 0 && (
                  <div className="bg-emerald-50 border border-emerald-300 rounded-xl px-3.5 py-2 flex justify-between items-center shadow-2xs">
                    <div className="flex items-center gap-2">
                      <Banknote size={18} className="text-emerald-600 shrink-0" />
                      <span className="text-emerald-900 text-xs font-black uppercase tracking-wider">Troco a Devolver</span>
                    </div>
                    <span className="text-emerald-700 font-black text-xl font-mono">R$ {fmt(activeTroco)}</span>
                  </div>
                )}
              </div>
            )}

            {/* Bottom Buttons */}
            <div className="flex gap-2.5 pt-2.5 border-t border-gray-200">
              <button
                type="button"
                disabled={isFinalizing}
                onClick={() => { if (!isFinalizingRef.current) setModal(""); }}
                className="flex-1 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-gray-700 font-bold py-2.5 rounded-xl text-xs uppercase tracking-wider transition-all cursor-pointer"
              >
                Voltar (ESC)
              </button>
              <button
                type="submit"
                disabled={
                  isFinalizing ||
                  verifyingCrediario ||
                  (!isPartialAmt && !canConfirmSale) ||
                  (paymentMethod === "CREDIARIO" && !crediarioPin.trim())
                }
                className="flex-[2] bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-2.5 rounded-xl text-xs uppercase tracking-widest transition-all shadow-md shadow-emerald-600/20 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
              >
                {isFinalizing ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Finalizando &amp; Emitindo...</span>
                  </>
                ) : verifyingCrediario ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Validando PIN...</span>
                  </>
                ) : isPartialAmt ? (
                  <>
                    <Plus size={16} />
                    <span>Registrar R$ {fmt(typedAmt)} e Continuar</span>
                  </>
                ) : (
                  <>
                    <Check size={16} />
                    <span>Confirmar Venda (ENTER)</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </ModalWrapper>
        );
      })()}

      {/* ── Success Modal (com envio de Cupom por WhatsApp / SMS / Email / Link Digital) ── */}
      {modal === "success" && (
        <ModalWrapper title="Venda Concluída & Envio de Cupom" icon={<Check size={20} />} onClose={() => { setModal(""); clearSale(); }}>
          <div className="p-5 sm:p-6 space-y-4">
            <div className="text-center space-y-2">
              <div className="w-16 h-16 bg-green-50 border-4 border-green-500 rounded-full flex items-center justify-center mx-auto shadow-xs animate-in zoom-in duration-300">
                <Check size={32} className="text-green-500" />
              </div>
              <div>
                <div className="text-gray-900 text-xl font-black tracking-tight">VENDA FINALIZADA!</div>
                <div className="text-gray-500 text-xs mt-0.5">
                  Cupom #{lastSaleId.slice(0, 8).toUpperCase()} • Total:{" "}
                  <strong className="text-gray-900 font-mono">
                    R$ {fmt(lastReceiptData?.total ?? total)}
                  </strong>
                </div>
              </div>
            </div>

            {lastReceiptData && lastReceiptData.paymentMethod === "MONEY" && (lastReceiptData.change ?? 0) > 0 && (
              <div className="bg-green-50 border border-green-200 rounded-2xl p-3.5 text-center shadow-2xs">
                <div className="text-green-600 text-[10px] font-bold uppercase tracking-widest mb-0.5">Troco a Devolver</div>
                <div className="text-green-700 font-black text-2xl sm:text-3xl font-mono">
                  R$ {fmt(lastReceiptData.change || 0)}
                </div>
                <div className="hidden sm:block">
                  <ChangeVisual amount={lastReceiptData.change || 0} />
                </div>
              </div>
            )}

            {/* ── DANFE (NF-e Modelo 55) — E-mail & Download PDF ── */}
            {lastInvoiceInfo?.type === "NFe" && lastInvoiceInfo?.accessKey && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-indigo-950 uppercase tracking-wider flex items-center gap-1.5">
                    <FileText size={14} className="text-indigo-600" />
                    <span>DANFE NF-e Nº {String(lastInvoiceInfo.number || "0").padStart(6, "0")}</span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                    Comprovante de Retirada
                  </span>
                </div>

                {danfeEmailFeedback && (
                  <div
                    className={`text-xs font-semibold px-3 py-2 rounded-xl border ${
                      danfeEmailFeedback.ok
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-amber-50 border-amber-200 text-amber-800"
                    }`}
                  >
                    {danfeEmailFeedback.msg}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    value={shareEmail}
                    onChange={(e) => setShareEmail(e.target.value)}
                    placeholder="E-mail do cliente para enviar DANFE em PDF"
                    className="flex-1 bg-white border border-indigo-200 focus:border-indigo-500 rounded-xl px-3 py-2 text-xs font-medium text-gray-800 outline-none"
                  />
                  <button
                    type="button"
                    disabled={danfeSendingEmail || !shareEmail.trim()}
                    onClick={async () => {
                      if (!lastInvoiceInfo?.accessKey) return;
                      setDanfeSendingEmail(true);
                      setDanfeEmailFeedback(null);
                      const res = await sendDanfeEmailAction({
                        accessKey: lastInvoiceInfo.accessKey,
                        targetEmail: shareEmail.trim(),
                      });
                      setDanfeSendingEmail(false);
                      setDanfeEmailFeedback(
                        res.success
                          ? { ok: true, msg: `DANFE em PDF enviada para ${shareEmail.trim()}` }
                          : { ok: false, msg: res.error || "Não foi possível enviar o e-mail." }
                      );
                    }}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {danfeSendingEmail ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                    <span>{danfeSendingEmail ? "Enviando..." : "Enviar DANFE por E-mail"}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={`/invoices/danfe/${lastInvoiceInfo.accessKey}?autoprint=1`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Printer size={14} />
                    <span>Reimprimir DANFE</span>
                  </a>

                  <a
                    href={`/api/fiscal/pdf/${lastInvoiceInfo.accessKey}`}
                    download={`DANFE-NFe-${String(lastInvoiceInfo.number || "0").padStart(6, "0")}.pdf`}
                    className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Download size={14} />
                    <span>Baixar PDF</span>
                  </a>

                  <a
                    href={`/invoices/danfe/${lastInvoiceInfo.accessKey}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-3 rounded-xl bg-white hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink size={14} />
                    <span>Abrir DANFE</span>
                  </a>

                  {lastReceiptData && (
                    <button
                      type="button"
                      onClick={() =>
                        printReceipt(
                          lastReceiptData.saleId,
                          lastReceiptData.items.map((it, idx) => ({
                            id: String(idx),
                            name: it.name,
                            price: it.unitPrice,
                            quantity: it.quantity,
                            barcode: "",
                            unit: it.unit,
                          })),
                          lastReceiptData.total,
                          lastReceiptData.subtotal,
                          lastReceiptData.discount,
                          lastReceiptData.paymentMethod,
                          lastReceiptData.amountGiven || lastReceiptData.total,
                          lastReceiptData.change || 0,
                          0,
                          [],
                          lastInvoiceInfo
                        )
                      }
                      className="py-2.5 px-3 rounded-xl bg-white hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Printer size={14} />
                      <span>Reimprimir Retirada</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ── ENVIAR CUPOM DIGITAL (WHATSAPP / SMS / EMAIL / COMPARTILHAR) ── */}
            {lastReceiptData && (
              <div className="bg-slate-50 border border-gray-200 rounded-2xl p-3.5 space-y-3">
                <div className="text-xs font-extrabold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Smartphone size={14} className="text-emerald-600" />
                  <span>Enviar Cupom ao Cliente</span>
                </div>

                {/* WhatsApp Input + Button */}
                <div className="space-y-2">
                  <input
                    type="tel"
                    inputMode="tel"
                    value={sharePhone}
                    onChange={(e) => setSharePhone(e.target.value)}
                    placeholder="WhatsApp do cliente (DDD + número)"
                    className="w-full bg-white border border-gray-300 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-gray-800 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const origin = typeof window !== "undefined" ? window.location.origin : "";
                      const receiptUrl = `${origin}/cupom/${lastReceiptData.saleId}`;
                      const text = buildReceiptText(lastReceiptData, receiptUrl);
                      const url = buildWhatsAppUrl(sharePhone, text);
                      window.open(url, "_blank", "noopener,noreferrer");
                    }}
                    className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 cursor-pointer"
                  >
                    <MessageCircle size={18} />
                    <span>Enviar Cupom por WhatsApp</span>
                  </button>
                </div>

                {/* Outros canais: Compartilhar Nativo, SMS, Email, Link e Impressão */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {canNativeShare && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const origin = typeof window !== "undefined" ? window.location.origin : "";
                          const receiptUrl = `${origin}/cupom/${lastReceiptData.saleId}`;
                          const text = buildReceiptText(lastReceiptData, receiptUrl);
                          await (navigator as any).share({
                            title: `Cupom ${lastReceiptData.companyName}`,
                            text,
                            url: receiptUrl,
                          });
                        } catch {}
                      }}
                      className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Share2 size={14} />
                      <span>Compartilhar...</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const origin = typeof window !== "undefined" ? window.location.origin : "";
                      const receiptUrl = `${origin}/cupom/${lastReceiptData.saleId}`;
                      const text = buildReceiptText(lastReceiptData, receiptUrl);
                      window.location.href = buildSmsUrl(sharePhone, text);
                    }}
                    className="py-2.5 px-3 rounded-xl bg-white hover:bg-gray-100 border border-gray-200 text-gray-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MessageCircle size={14} className="text-blue-600" />
                    <span>Enviar SMS</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const origin = typeof window !== "undefined" ? window.location.origin : "";
                      const receiptUrl = `${origin}/cupom/${lastReceiptData.saleId}`;
                      const text = buildReceiptText(lastReceiptData, receiptUrl);
                      window.location.href = buildMailtoUrl(shareEmail, lastReceiptData.companyName, lastReceiptData.number, text);
                    }}
                    className="py-2.5 px-3 rounded-xl bg-white hover:bg-gray-100 border border-gray-200 text-gray-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Mail size={14} className="text-indigo-600" />
                    <span>Enviar E-mail</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const origin = typeof window !== "undefined" ? window.location.origin : "";
                        await navigator.clipboard.writeText(`${origin}/cupom/${lastReceiptData.saleId}`);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2500);
                      } catch {}
                    }}
                    className="py-2.5 px-3 rounded-xl bg-white hover:bg-gray-100 border border-gray-200 text-gray-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy size={14} className="text-gray-600" />
                    <span>{copiedLink ? "Link Copiado!" : "Copiar Link"}</span>
                  </button>

                  <a
                    href={`/cupom/${lastReceiptData.saleId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-3 rounded-xl bg-white hover:bg-gray-100 border border-gray-200 text-gray-700 font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink size={14} className="text-emerald-600" />
                    <span>Ver Cupom Digital</span>
                  </a>

                  <button
                    type="button"
                    onClick={() =>
                      printReceipt(
                        lastReceiptData.saleId,
                        lastReceiptData.items.map((it, idx) => ({
                          id: String(idx),
                          name: it.name,
                          price: it.unitPrice,
                          quantity: it.quantity,
                          barcode: "",
                          unit: it.unit,
                        })),
                        lastReceiptData.total,
                        lastReceiptData.subtotal,
                        lastReceiptData.discount,
                        lastReceiptData.paymentMethod,
                        lastReceiptData.amountGiven || lastReceiptData.total,
                        lastReceiptData.change || 0
                      )
                    }
                    className="py-2.5 px-3 rounded-xl bg-white hover:bg-gray-100 border border-gray-200 text-gray-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Printer size={14} className="text-blue-600" />
                    <span>Imprimir Cupom</span>
                  </button>
                </div>
              </div>
            )}

            <button
              onClick={() => { setModal(""); clearSale(); }}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-extrabold py-3.5 rounded-xl text-sm tracking-wider transition-all shadow-md shadow-blue-500/20 cursor-pointer"
            >
              INICIAR NOVA VENDA ↵
            </button>
          </div>
        </ModalWrapper>
      )}

      {/* ── Cash Closing Modal (Blind Closure) ── */}
      {modal === "closing" && sessionStats && (
        <ModalWrapper title="Fechamento de Caixa (Cego)" icon={<LogOut size={20} />} onClose={() => { setModal(""); setClosingStep("input"); }} wide>
          <div className="p-6 space-y-6">

            {closingStep === "input" ? (
              /* Phase 1: Blind Input */
              <div className="space-y-5">
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl flex gap-3">
                  <AlertCircle size={18} className="text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-sm font-bold text-gray-900">Fechamento às Cegas Ativo</h4>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Conte fisicamente os valores na gaveta e insira-os abaixo. Os valores esperados pelo sistema só serão exibidos após você avançar.
                    </p>
                  </div>
                </div>

                {(() => {
                  const askMoney = pdvPayConfig.closingPromptFields?.MONEY ?? true;
                  const askCard = pdvPayConfig.closingPromptFields?.CARD ?? true;
                  const askPix = pdvPayConfig.closingPromptFields?.PIX ?? true;
                  const activeCount = [askMoney, askCard, askPix].filter(Boolean).length;
                  const colsClass = activeCount === 1 ? "md:grid-cols-1 max-w-md" : activeCount === 2 ? "md:grid-cols-2" : "md:grid-cols-3";
                  return (
                    <>
                      {activeCount === 0 ? (
                        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-xs text-gray-600 font-medium">
                          Fechamento simplificado ativo: nenhum valor físico precisa ser digitado para este cliente.
                        </div>
                      ) : (
                        <div className={`grid grid-cols-1 ${colsClass} gap-5`}>
                          {askMoney && (
                            <div className="space-y-2">
                              <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-widest">Contagem Física: Dinheiro (R$)</label>
                              <input
                                type="number"
                                value={countedMoney}
                                onChange={e => setCountedMoney(e.target.value)}
                                placeholder="Total em Espécie"
                                className="w-full bg-white border border-gray-200 focus:border-blue-600 text-gray-900 font-mono text-lg text-right px-4 py-3 rounded-xl outline-none transition-all shadow-sm"
                                step="0.01"
                              />
                            </div>
                          )}
                          {askCard && (
                            <div className="space-y-2">
                              <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-widest">Contagem Física: Cartão (R$)</label>
                              <input
                                type="number"
                                value={countedCard}
                                onChange={e => setCountedCard(e.target.value)}
                                placeholder="Soma das vias de cartão"
                                className="w-full bg-white border border-gray-200 focus:border-blue-600 text-gray-900 font-mono text-lg text-right px-4 py-3 rounded-xl outline-none transition-all shadow-sm"
                                step="0.01"
                              />
                            </div>
                          )}
                          {askPix && (
                            <div className="space-y-2">
                              <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-widest">Contagem Física: PIX (R$)</label>
                              <input
                                type="number"
                                value={countedPix}
                                onChange={e => setCountedPix(e.target.value)}
                                placeholder="Relatório de PIX recebidos"
                                className="w-full bg-white border border-gray-200 focus:border-blue-600 text-gray-900 font-mono text-lg text-right px-4 py-3 rounded-xl outline-none transition-all shadow-sm"
                                step="0.01"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      <div>
                        <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5">Observações do Fechamento</label>
                        <textarea
                          value={closingNote}
                          onChange={e => setClosingNote(e.target.value)}
                          placeholder="Adicione qualquer observação ou detalhe sobre discrepâncias..."
                          className="w-full bg-white border border-gray-200 focus:border-blue-600 text-gray-800 px-4 py-3 rounded-xl outline-none text-xs resize-none transition-all shadow-sm"
                          rows={3}
                        />
                      </div>

                      <div className="flex gap-4 pt-4 border-t border-gray-100">
                        <button onClick={() => setModal("")} className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3.5 rounded-xl text-xs transition-all">
                          CANCELAR
                        </button>
                        <button
                          onClick={() => {
                            if ((askMoney && !countedMoney) || (askCard && !countedCard) || (askPix && !countedPix)) {
                              alert("Por favor, preencha os campos de contagem solicitados.");
                              return;
                            }
                            setClosingStep("result");
                          }}
                          className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl text-xs tracking-widest transition-all shadow-md shadow-blue-500/20"
                        >
                          AVANÇAR PARA CONCILIAÇÃO
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : (
              /* Phase 2: Conciliation Comparison */
              <div className="space-y-6">

                {/* General Stats summary */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
                    <div className="text-gray-400 text-[9px] uppercase font-bold tracking-widest mb-0.5">Fundo Inicial</div>
                    <div className="text-gray-900 font-bold text-base font-mono">R$ {fmt(session.initialBalance)}</div>
                  </div>
                  <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
                    <div className="text-gray-400 text-[9px] uppercase font-bold tracking-widest mb-0.5">Total Vendas</div>
                    <div className="text-gray-900 font-bold text-base font-mono">R$ {fmt(sessionStats.totalSales)}</div>
                  </div>
                  <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
                    <div className="text-gray-400 text-[9px] uppercase font-bold tracking-widest mb-0.5">Sangrias</div>
                    <div className="text-red-600 font-bold text-base font-mono">- R$ {fmt(sessionStats.totalWithdrawals)}</div>
                  </div>
                  <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
                    <div className="text-gray-400 text-[9px] uppercase font-bold tracking-widest mb-0.5">Suprimentos</div>
                    <div className="text-green-600 font-bold text-base font-mono">+ R$ {fmt(sessionStats.totalSupplements)}</div>
                  </div>
                </div>

                {/* Discrepancies Table */}
                <div className="border border-gray-200 rounded-xl overflow-hidden bg-white">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-gray-50 text-gray-500 font-bold text-[10px] uppercase border-b border-gray-200">
                      <tr>
                        <th className="px-5 py-3">Meio de Pagamento</th>
                        <th className="px-5 py-3 text-right">Esperado pelo Sistema</th>
                        <th className="px-5 py-3 text-right">Informado pelo Operador</th>
                        <th className="px-5 py-3 text-right">Diferença (Sobra/Falta)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(() => {
                        const expectedMoney = expectedCash;
                        const expectedCard = session.sales
                          .filter(s => s.paymentMethod === "CREDIT_CARD" || s.paymentMethod === "DEBIT_CARD")
                          .reduce((a, s) => a + s.total, 0);
                        const expectedPix = session.sales
                          .filter(s => s.paymentMethod === "PIX")
                          .reduce((a, s) => a + s.total, 0);
                        const expectedCrediario = session.sales
                          .filter(s => s.paymentMethod === "CREDIARIO")
                          .reduce((a, s) => a + s.total, 0);

                        const askMoney = pdvPayConfig.closingPromptFields?.MONEY ?? true;
                        const askCard = pdvPayConfig.closingPromptFields?.CARD ?? true;
                        const askPix = pdvPayConfig.closingPromptFields?.PIX ?? true;

                        const fields = [
                          { label: "Dinheiro (Espécie)", expected: expectedMoney, counted: askMoney ? (parseFloat(countedMoney) || 0) : expectedMoney, isCrediario: false },
                          { label: "Cartão (Crédito/Débito)", expected: expectedCard, counted: askCard ? (parseFloat(countedCard) || 0) : expectedCard, isCrediario: false },
                          { label: "PIX", expected: expectedPix, counted: askPix ? (parseFloat(countedPix) || 0) : expectedPix, isCrediario: false },
                          ...(expectedCrediario > 0
                            ? [{ label: "Crediário Funcionário (Em Aberto)", expected: expectedCrediario, counted: expectedCrediario, isCrediario: true }]
                            : []),
                        ];

                        return fields.map((f, idx) => {
                          const diff = f.counted - f.expected;
                          return (
                            <tr key={idx} className={`hover:bg-gray-50 ${f.isCrediario ? "bg-amber-50/50" : ""}`}>
                              <td className="px-5 py-3.5 font-bold text-gray-900">{f.label}</td>
                              <td className="px-5 py-3.5 text-right font-mono text-gray-600">R$ {fmt(f.expected)}</td>
                              <td className="px-5 py-3.5 text-right font-mono text-gray-600">
                                {f.isCrediario ? "A receber (Faturado)" : `R$ ${fmt(f.counted)}`}
                              </td>
                              <td className={`px-5 py-3.5 text-right font-mono font-black ${Math.abs(diff) < 0.05
                                ? "text-green-600"
                                : diff > 0
                                  ? "text-blue-600"
                                  : "text-red-600"
                                }`}>
                                {diff > 0 ? "+" : ""}R$ {fmt(diff)}
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>

                <div className="flex gap-4 pt-4 border-t border-gray-100">
                  <button onClick={() => setClosingStep("input")} className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3.5 rounded-xl text-xs transition-all">
                    CORRIGIR CONTAGEM
                  </button>
                  <button
                    onClick={async () => {
                      const expectedMoney = expectedCash;
                      const expectedCard = session.sales
                        .filter(s => s.paymentMethod === "CREDIT_CARD" || s.paymentMethod === "DEBIT_CARD")
                        .reduce((a, s) => a + s.total, 0);
                      const expectedPix = session.sales
                        .filter(s => s.paymentMethod === "PIX")
                        .reduce((a, s) => a + s.total, 0);

                      const askMoney = pdvPayConfig.closingPromptFields?.MONEY ?? true;
                      const askCard = pdvPayConfig.closingPromptFields?.CARD ?? true;
                      const askPix = pdvPayConfig.closingPromptFields?.PIX ?? true;

                      const cMoney = askMoney ? (parseFloat(countedMoney) || 0) : expectedMoney;
                      const cCard = askCard ? (parseFloat(countedCard) || 0) : expectedCard;
                      const cPix = askPix ? (parseFloat(countedPix) || 0) : expectedPix;

                      const totExp = expectedMoney + expectedCard + expectedPix;
                      const totCnt = cMoney + cCard + cPix;
                      const totDiff = totCnt - totExp;

                      await saveCashClosing({
                        cashierNumber: session.number,
                        operator: session.operator,
                        openedAt: session.openedAt,
                        closedAt: new Date().toISOString(),
                        initialBalance: session.initialBalance,
                        totalSales: sessionStats.totalSales,
                        totalWithdrawals: sessionStats.totalWithdrawals,
                        totalSupplements: sessionStats.totalSupplements,
                        expectedMoney,
                        countedMoney: cMoney,
                        diffMoney: cMoney - expectedMoney,
                        expectedCard,
                        countedCard: cCard,
                        diffCard: cCard - expectedCard,
                        expectedPix,
                        countedPix: cPix,
                        diffPix: cPix - expectedPix,
                        totalExpected: totExp,
                        totalCounted: totCnt,
                        totalDiff: totDiff,
                        closingNote,
                        status: Math.abs(totDiff) > 0.05 ? "DIVERGENT" : "PENDING"
                      });

                      alert("Caixa fechado com sucesso! Relatório transmitido para conferência e homologação da Tesouraria.");
                      setSession(null);
                      setModal("");
                      setClosingStep("input");
                      setCountedMoney("");
                      setCountedCard("");
                      setCountedPix("");
                      setClosingNote("");
                    }}
                    className="flex-1 bg-green-600 hover:bg-green-700 text-white font-bold py-3.5 rounded-xl text-xs tracking-widest transition-all shadow-md shadow-green-600/20 cursor-pointer"
                  >
                    CONFIRMAR &amp; FECHAR CAIXA
                  </button>
                </div>
              </div>
            )}

          </div>
        </ModalWrapper>
      )}


      {/* ── Withdrawal / Supplement Modal ── */}
      {modal === "withdrawal" && (
        <ModalWrapper
          title={withdrawalType === "withdrawal" ? "Sangria de Caixa" : "Suprimento de Caixa"}
          icon={withdrawalType === "withdrawal" ? <TrendingDown size={20} /> : <Plus size={20} />}
          onClose={() => setModal("")}
        >
          <div className="p-6 space-y-5">
            <div className={`text-center py-3 rounded-xl border text-sm font-bold tracking-widest uppercase ${withdrawalType === "withdrawal"
              ? "border-red-200 bg-red-50 text-red-600"
              : "border-green-200 bg-green-50 text-green-700"
              }`}>
              {withdrawalType === "withdrawal" ? "Retirada de Dinheiro" : "Adição de Dinheiro"}
            </div>
            <div>
              <label className="text-gray-500 text-xs font-bold uppercase tracking-widest block mb-2">Valor (R$)</label>
              <input
                type="number"
                value={withdrawalAmount}
                onChange={e => setWithdrawalAmount(e.target.value)}
                autoFocus
                className="w-full bg-white border border-gray-200 focus:border-blue-600 text-gray-900 font-black text-3xl text-right px-4 py-4 rounded-xl outline-none font-mono shadow-sm transition-all"
                placeholder="0,00"
                step="0.01"
              />
            </div>
            <div>
              <label className="text-gray-500 text-xs font-bold uppercase tracking-widest block mb-2">Motivo / Observação</label>
              <input
                type="text"
                value={withdrawalReason}
                onChange={e => setWithdrawalReason(e.target.value)}
                className="w-full bg-white border border-gray-200 focus:border-blue-600 text-gray-800 px-4 py-3 rounded-xl outline-none text-sm shadow-sm transition-all"
                placeholder="Ex: Pagamento de fornecedor, troco..."
              />
            </div>
            <div className="flex gap-4 pt-4 border-t border-gray-100">
              <button onClick={() => setModal("")} className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3.5 rounded-xl text-sm transition-all">
                CANCELAR
              </button>
              <button
                onClick={handleWithdrawal}
                disabled={!withdrawalAmount || parseFloat(withdrawalAmount) <= 0}
                className={`flex-1 font-bold py-3.5 rounded-xl text-sm tracking-widest transition-all disabled:opacity-40 text-white ${withdrawalType === "withdrawal"
                  ? "bg-red-500 hover:bg-red-600 shadow-md shadow-red-500/20"
                  : "bg-green-600 hover:bg-green-700 shadow-md shadow-green-600/20"
                  }`}
              >
                CONFIRMAR
              </button>
            </div>
          </div>
        </ModalWrapper>
      )}

      {/* ── Price Check Modal ── */}
      {modal === "pricecheck" && (
        <ModalWrapper title="Consulta de Preços" icon={<Package size={20} />} onClose={() => { setModal(""); setPriceCheckIdle(false); }}>
          <div className="p-6 space-y-6">

            {priceCheckIdle && promotionalAds.length > 0 ? (
              (() => {
                const currentAd = promotionalAds[activeAdIndex] || promotionalAds[0];
                const adImg = currentAd.imageUrl || "https://images.unsplash.com/photo-1542838132-92c53300491e?q=80&w=600";

                return (
                  <div
                    className={`w-full bg-gradient-to-r ${currentAd.color} border border-white/10 rounded-2xl p-8 text-center space-y-4 cursor-pointer transition-all duration-500 shadow-xl relative overflow-hidden`}
                    onClick={() => setPriceCheckIdle(false)}
                  >
                    {adImg && (
                      <div className="absolute inset-0 w-full h-full pointer-events-none z-0 overflow-hidden">
                        <img src={adImg} alt="Backdrop" className="w-full h-full object-cover blur-[5px] scale-105 opacity-[0.45]" />
                        <div className="absolute inset-0 bg-black/60" />
                      </div>
                    )}

                    <div className="relative z-10 text-white">
                      <div className="inline-block text-[9px] bg-white/20 font-black uppercase tracking-widest px-3 py-1 rounded-full mb-1">
                        {currentAd.badge}
                      </div>
                      <h4 className="text-xl font-black uppercase leading-tight">{currentAd.title}</h4>
                      <p className="text-xs text-white/90 font-bold max-w-md mx-auto">{currentAd.desc}</p>
                      <div className="text-[9px] text-white/60 font-bold uppercase tracking-widest pt-4 border-t border-white/10 mt-3">
                        Escaneie o código de barras ou digite para pesquisar o preço
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <>
                <form onSubmit={handlePriceCheck} className="flex gap-3">
                  <div className="relative flex-1">
                    <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      value={priceCheckQuery}
                      onChange={e => setPriceCheckQuery(e.target.value)}
                      autoFocus
                      placeholder="Código de barras ou nome do produto..."
                      className="w-full bg-white border border-gray-200 focus:border-blue-600 text-gray-800 font-mono px-4 py-3 pl-11 rounded-xl outline-none text-sm shadow-sm transition-all"
                    />
                  </div>
                  <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-3 rounded-xl text-xs tracking-widest transition-all shadow-md shadow-blue-500/20">
                    BUSCAR
                  </button>
                </form>

                {priceCheckLoading && <div className="text-center text-gray-400 py-8 animate-pulse font-medium">Buscando produto...</div>}

                {priceCheckResult && (
                  <div className={`border rounded-2xl p-8 text-center shadow-sm ${priceCheckResult.price ? "border-blue-200 bg-blue-50/40" : "border-red-200 bg-red-50/40"}`}>
                    <div className="text-gray-400 text-xs font-bold tracking-widest uppercase mb-2">Resultado da Busca</div>
                    <div className="text-gray-900 font-bold text-xl uppercase mb-4 leading-tight">{priceCheckResult.name}</div>

                    {priceCheckResult.price !== null ? (
                      <>
                        <div className="text-blue-600 text-xs font-bold tracking-widest uppercase mb-1">Preço Atual</div>
                        <div className="text-blue-600 font-black font-mono text-5xl tracking-tight mb-6">
                          R$ {fmt(Number(priceCheckResult.price))}
                        </div>
                        <button onClick={() => { addToCart(priceCheckResult); setModal(""); }} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-3.5 rounded-xl text-sm tracking-wide transition-all shadow-md shadow-blue-500/20">
                          + ADICIONAR AO CARRINHO
                        </button>
                      </>
                    ) : (
                      <div className="text-red-500 font-medium py-4">Este produto não possui preço cadastrado ou não foi encontrado.</div>
                    )}
                  </div>
                )}
              </>
            )}

          </div>
        </ModalWrapper>
      )}


      {/* ── Order & Room Tabs Modal ── */}
      {modal === "order" && (
        <ModalWrapper
          title={hotelTabsEnabled ? "Pedidos & Comandas de Quartos" : "Importar Pedido de Televenda"}
          icon={orderModalTab === "rooms" ? <BedDouble size={20} /> : <FileText size={20} />}
          onClose={() => setModal("")}
          wide
        >
          <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
            {hotelTabsEnabled && hotelRooms.length > 0 && (
              <div className="flex gap-2 border-b border-gray-200 pb-3">
                <button
                  type="button"
                  onClick={() => setOrderModalTab("orders")}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                    orderModalTab === "orders"
                      ? "bg-blue-600 text-white shadow-xs"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  Pedidos ({ordersList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOrderModalTab("rooms")}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-all flex items-center gap-1.5 ${
                    orderModalTab === "rooms"
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                  }`}
                >
                  <BedDouble size={14} />
                  <span>
                    Comandas de Quartos ({hotelRooms.filter((r: any) => Boolean(r.openOrder)).length} abertas)
                  </span>
                </button>
              </div>
            )}

            {orderModalTab === "orders" || !hotelTabsEnabled ? (
              loadingOrders ? (
                <div className="text-center text-gray-400 py-8 animate-pulse">Carregando pedidos...</div>
              ) : ordersList.length === 0 ? (
                <div className="text-center text-gray-400 py-8">Nenhum pedido pendente encontrado.</div>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {ordersList.map((o: any) => (
                    <div key={o.id} className="bg-gray-50 border border-gray-200 p-4 rounded-xl flex justify-between items-center hover:border-blue-400 transition-colors">
                      <div>
                        <div className="text-gray-900 font-bold text-sm">Pedido #{o.id.slice(0, 8).toUpperCase()}</div>
                        <div className="text-gray-500 text-xs mt-0.5">
                          Cliente: {o.customer?.name || o.customerName || "Não identificado"}
                        </div>
                        <div className="text-blue-600 font-mono font-bold text-xs mt-1">Total: R$ {Number(o.total || 0).toFixed(2)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleImportOrder(o.id)}
                        className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-lg text-xs transition-colors shadow-sm cursor-pointer"
                      >
                        IMPORTAR
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="space-y-4">
                {/* Forma de pagamento para fechamento pelo PDV */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                  <div className="text-[11px] font-black uppercase text-slate-600">
                    Forma de Pagamento para Fechamento de Quarto
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {[
                      { key: "DINHEIRO", label: "Dinheiro" },
                      { key: "PIX", label: "PIX" },
                      { key: "CREDIT_CARD", label: "Crédito" },
                      { key: "DEBIT_CARD", label: "Débito" },
                      { key: "FATURADO", label: "Faturado" },
                    ].map((pm) => (
                      <button
                        key={pm.key}
                        type="button"
                        onClick={() => setPdvRoomPayMethod(pm.key)}
                        className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                          pdvRoomPayMethod === pm.key
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-white text-gray-700 border-gray-200"
                        }`}
                      >
                        {pm.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Fechamento consolidado por cliente */}
                {hotelCustomers.map((cust: any) => {
                  const openIds = (cust.rooms || [])
                    .filter((r: any) => Boolean(r.openOrder))
                    .map((r: any) => r.id);
                  if (openIds.length === 0) return null;
                  return (
                    <div
                      key={cust.id}
                      className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-black text-indigo-900">
                          {cust.name} · {openIds.length} quarto(s) em aberto
                        </div>
                        <div className="text-sm font-black font-mono text-indigo-700">
                          Total Consolidado: R$ {fmt(Number(cust.consolidatedTotal || 0))}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={pdvClosingRoomBusy}
                        onClick={() => handleCloseHotelRoomsFromPdv(openIds)}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs cursor-pointer"
                      >
                        {pdvClosingRoomBusy ? "Fechando..." : `Fechar Todos (${cust.name})`}
                      </button>
                    </div>
                  );
                })}

                {/* Lista dos Quartos */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {hotelRooms.map((room: any) => {
                    const isOpen = Boolean(room.openOrder);
                    const items = room.openOrder?.items || [];
                    return (
                      <div
                        key={room.id}
                        className={`border rounded-2xl p-3.5 space-y-2.5 ${
                          isOpen ? "bg-white border-blue-300" : "bg-gray-50 border-gray-200"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-black text-sm text-gray-900">
                              {room.name} ({room.code})
                            </div>
                            <div className="text-[11px] text-gray-500">
                              {room.customerName}
                              {room.guestName ? ` · ${room.guestName}` : ""}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              isOpen
                                ? "bg-amber-50 text-amber-800 border-amber-300"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {isOpen ? "Aberta" : "Livre"}
                          </span>
                        </div>

                        {items.length > 0 && (
                          <div className="text-[11px] text-gray-600 bg-slate-50 rounded-xl p-2 space-y-0.5 max-h-24 overflow-y-auto">
                            {items.map((it: any) => (
                              <div key={it.id} className="flex justify-between gap-2">
                                <span className="truncate">
                                  {it.quantity}x {it.product?.name}
                                </span>
                                <span className="font-mono font-bold">
                                  R$ {fmt(Number(it.total || 0))}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1">
                          <span className="font-mono font-black text-sm text-blue-700">
                            R$ {fmt(Number(room.tabTotal || 0))}
                          </span>
                          {isOpen && (
                            <button
                              type="button"
                              disabled={pdvClosingRoomBusy}
                              onClick={() => handleCloseHotelRoomsFromPdv([room.id])}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs cursor-pointer"
                            >
                              Fechar Quarto
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </ModalWrapper>
      )}

      {/* ── Lançar Carrinho em Quarto (Exclusivo Empório / Fazenda Belém) ── */}
      {modal === "roomlaunch" && hotelTabsEnabled && (
        <ModalWrapper
          title={`Lançar Consumo em Quarto (${hotelCustomers[0]?.name || "Quartos"})`}
          icon={<BedDouble size={20} />}
          onClose={() => setModal("")}
        >
          <div className="p-5 space-y-4">
            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3.5 text-xs text-indigo-900">
              Os itens abaixo serão lançados na comanda aberta do quarto escolhido (com baixa imediata do estoque) e o carrinho do caixa será limpo sem cobrança imediata.
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {hotelRooms.map((room: any) => {
                const selected = selectedLaunchRoomId === room.id;
                const isOpen = Boolean(room.openOrder);
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setSelectedLaunchRoomId(room.id)}
                    className={`p-3 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                      selected
                        ? "border-indigo-600 bg-indigo-50 text-indigo-950 shadow-xs"
                        : "border-gray-200 bg-white text-gray-700 hover:border-indigo-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-sm">{room.name}</span>
                      <span className="text-[10px] font-mono font-bold text-gray-500">{room.code}</span>
                    </div>
                    <div className="text-[11px] text-gray-500 truncate mt-0.5">
                      {room.guestName || room.customerName}
                    </div>
                    <div className="text-xs font-mono font-black text-indigo-700 mt-1.5">
                      {isOpen ? `Aberto: R$ ${fmt(Number(room.tabTotal || 0))}` : "Livre (R$ 0,00)"}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-600">
                Carrinho atual: {String(roundPdvQty(cart.reduce((a, b) => a + b.quantity, 0))).replace(".", ",")} item(ns)
              </span>
              <span className="font-mono font-black text-base text-slate-900">
                R$ {fmt(subtotal)}
              </span>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModal("")}
                className="flex-1 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!selectedLaunchRoomId || launchingToRoom || cart.length === 0}
                onClick={handleLaunchCartToRoom}
                className="flex-[2] py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold text-xs uppercase tracking-wider cursor-pointer shadow-md"
              >
                {launchingToRoom ? "Enviando..." : "Enviar para Comanda do Quarto"}
              </button>
            </div>
          </div>
        </ModalWrapper>
      )}

      {/* ── Cliente / Funcionário Modal (F8) ── */}
      {modal === "cpf" && (
        <ModalWrapper title="Selecionar Cliente / Funcionário (F8)" icon={<Users size={20} />} onClose={() => setModal("")} wide>
          <div className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={customerSearchInput}
                  onChange={e => setCustomerSearchInput(e.target.value)}
                  placeholder="Buscar por nome, CPF ou telefone..."
                  autoFocus
                  className="w-full bg-gray-50 border border-gray-200 focus:border-blue-600 focus:bg-white text-gray-900 text-sm pl-10 pr-4 py-2.5 rounded-xl outline-none font-medium"
                />
              </div>
              <div className="flex gap-1 bg-gray-100 p-1 rounded-xl border border-gray-200 shrink-0">
                <button
                  type="button"
                  onClick={() => setCustomerModalFilter("ALL")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    customerModalFilter === "ALL" ? "bg-white text-blue-700 shadow-2xs" : "text-gray-600"
                  }`}
                >
                  Todos ({customersList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerModalFilter("FUNCIONARIO")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                    customerModalFilter === "FUNCIONARIO" ? "bg-amber-600 text-white shadow-2xs" : "text-gray-600"
                  }`}
                >
                  <Briefcase size={12} /> Funcionários ({customersList.filter(c => c.customerType === "FUNCIONARIO").length})
                </button>
              </div>
            </div>

            <div className="max-h-60 overflow-y-auto border border-gray-200 rounded-2xl divide-y divide-gray-100 bg-white">
              {customersList
                .filter(c => {
                  const q = customerSearchInput.trim().toLowerCase();
                  const matchesType = customerModalFilter === "ALL" || c.customerType === "FUNCIONARIO";
                  if (!matchesType) return false;
                  if (!q) return true;
                  return (
                    (c.name || "").toLowerCase().includes(q) ||
                    (c.document || "").toLowerCase().includes(q) ||
                    (c.phone || "").toLowerCase().includes(q)
                  );
                })
                .map((c: any) => {
                  const isFunc = c.customerType === "FUNCIONARIO";
                  const isSel = selectedCustomer?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCustomer(c);
                        setCpfInput(c.document || "");
                        if (!isFunc && paymentMethod === "CREDIARIO") {
                          setPaymentMethod("MONEY");
                        }
                        setModal("");
                      }}
                      className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isSel ? "bg-blue-50" : "hover:bg-gray-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-gray-900 truncate">{c.name}</span>
                          {isFunc && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                              FUNCIONÁRIO
                            </span>
                          )}
                          {c.customerType === "REVENDA" && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 shrink-0">
                              REVENDA
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-gray-500 font-mono mt-0.5">
                          {c.document || "Sem CPF"} {c.phone ? `• ${c.phone}` : ""}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        {isFunc && (
                          <div className="text-xs font-mono font-black text-amber-800">
                            Aberto: R$ {fmt(Number(c.creditUsed || 0))}
                          </div>
                        )}
                        <span className="text-[11px] font-bold text-blue-600">
                          {isSel ? "✓ Selecionado" : "Selecionar"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              {customersList.filter(c => customerModalFilter === "ALL" || c.customerType === "FUNCIONARIO").length === 0 && (
                <div className="p-6 text-center text-xs text-gray-400">
                  Nenhum cliente encontrado. Cadastre funcionários em Clientes → Novo Cliente.
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-gray-100 space-y-2">
              <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                Ou informe apenas CPF/CNPJ avulso na nota:
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={cpfInput}
                  onChange={e => {
                    setCpfInput(e.target.value);
                    if (selectedCustomer) setSelectedCustomer(null);
                  }}
                  placeholder="000.000.000-00"
                  className="flex-1 bg-white border border-gray-200 focus:border-blue-600 text-gray-900 font-mono text-sm px-4 py-2.5 rounded-xl outline-none"
                />
                {(selectedCustomer || cpfInput) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(null);
                      setCpfInput("");
                      if (paymentMethod === "CREDIARIO") setPaymentMethod("MONEY");
                    }}
                    className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setModal("")}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs cursor-pointer"
                >
                  Confirmar
                </button>
              </div>
            </div>
          </div>
        </ModalWrapper>
      )}

      {/* ── Quantity Modal (F3) ── */}
      {modal === "quantity" && (
        <ModalWrapper
          title="Definir Quantidade (F3)"
          icon={<Package size={20} />}
          onClose={() => {
            setModal("");
            setTimeout(() => inputRef.current?.focus(), 50);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const q = parseFloat(quantityPromptInput.replace(",", "."));
              if (!isNaN(q) && q > 0) {
                setMultiplier(roundPdvQty(q));
              }
              setModal("");
              setTimeout(() => inputRef.current?.focus(), 50);
            }}
            className="p-6 space-y-5 text-center"
          >
            <div className="text-xs text-gray-500 font-medium">
              Digite a quantidade ou peso fracionado (ex: 0,350) para o próximo item no PDV:
            </div>
            <input
              type="text"
              inputMode="decimal"
              value={quantityPromptInput}
              onChange={(e) => setQuantityPromptInput(e.target.value.replace(/[^0-9.,]/g, ""))}
              autoFocus
              className="w-full text-center text-4xl font-black font-mono py-3 bg-gray-50 border-2 border-blue-500 focus:border-blue-600 rounded-2xl outline-none shadow-inner"
            />
            <div className="grid grid-cols-4 gap-2">
              {[0.25, 0.5, 1.5, 2, 3, 5, 10].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => {
                    setMultiplier(num);
                    setModal("");
                    setTimeout(() => inputRef.current?.focus(), 50);
                  }}
                  className="py-2.5 rounded-xl bg-gray-100 hover:bg-blue-50 hover:text-blue-600 font-black text-sm transition-colors border border-gray-200 cursor-pointer"
                >
                  {num < 1 ? `${String(num).replace(".", ",")} kg` : `${String(num).replace(".", ",")}x`}
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm transition-all shadow-md shadow-blue-500/20 cursor-pointer uppercase tracking-wider"
            >
              Confirmar Quantidade (ENTER)
            </button>
          </form>
        </ModalWrapper>
      )}

      {/* ── Aviso de Venda Duplicada (Regra de 2 minutos com escolha do operador) ── */}
      {modal === "duplicate_warning" && (
        <ModalWrapper
          title="Possível Venda Duplicada"
          icon={<AlertCircle size={20} className="text-amber-600" />}
          onClose={() => {
            setModal("");
            setTimeout(() => inputRef.current?.focus(), 50);
          }}
        >
          <div className="p-5 space-y-4">
            <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 space-y-2">
              <div className="flex items-center gap-2 font-black text-sm text-amber-900">
                <AlertCircle size={18} className="text-amber-600 shrink-0" />
                <span>Atenção Operador — Venda idêntica em menos de 2 minutos</span>
              </div>
              <p className="text-sm font-medium leading-relaxed">
                {duplicateWarningMsg || "Já existe uma venda idêntica registrada há menos de 2 minutos. Deseja realmente continuar e finalizar esta venda?"}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setModal("");
                  setTimeout(() => inputRef.current?.focus(), 50);
                }}
                className="w-full py-3 rounded-xl bg-gray-200 hover:bg-gray-300 text-gray-900 font-black text-sm cursor-pointer"
              >
                Não, cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  checkoutIdempotencyKeyRef.current = genClientReqId();
                  setModal("");
                  void handleFinalizeSale(true);
                }}
                className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-sm shadow-sm cursor-pointer"
              >
                Sim, continuar
              </button>
            </div>
          </div>
        </ModalWrapper>
      )}

      {/* ── SEFAZ Monitor Modal ── */}
      {modal === "sefaz" && (
        <ModalWrapper
          title="Monitor Fiscal SEFAZ-AL (SVRS)"
          icon={<ShieldCheck size={20} className="text-emerald-600" />}
          onClose={() => {
            setModal("");
            setTimeout(() => inputRef.current?.focus(), 50);
          }}
        >
          <div className="p-5 space-y-4">
            <div
              className={`p-4 rounded-xl border ${
                isOfflineMode
                  ? "bg-amber-50 border-amber-200 text-amber-900"
                  : sefazLiveStatus.ok
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-rose-50 border-rose-200 text-rose-900"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Status do Webservice
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/90 shadow-sm">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isOfflineMode
                        ? "bg-amber-500"
                        : sefazLiveStatus.ok
                        ? "bg-emerald-500"
                        : "bg-rose-500"
                    }`}
                  />
                  {isOfflineMode
                    ? "MODO CONTINGÊNCIA"
                    : sefazLiveStatus.ok
                    ? "OPERANDO NORMALMENTE"
                    : "COMUNICAÇÃO INDISPONÍVEL"}
                </span>
              </div>
              <p className="text-base font-bold">
                {isOfflineMode ? "Contingência Offline Ativa no PDV" : sefazLiveStatus.xMotivo}
              </p>
              {sefazLiveStatus.cStat && (
                <p className="text-xs text-slate-600 mt-1">
                  Código Retorno SEFAZ: <strong className="font-mono">{sefazLiveStatus.cStat}</strong>
                  {sefazLiveStatus.latencyMs ? ` • Latência mTLS: ${sefazLiveStatus.latencyMs}ms` : ""}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-slate-500 block text-[11px]">Ambiente SEFAZ</span>
                <strong className="text-slate-800 text-sm">Produção (tpAmb = 1)</strong>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-slate-500 block text-[11px]">UF & Webservice</span>
                <strong className="text-slate-800 text-sm">Alagoas (27) - SVRS</strong>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-slate-500 block text-[11px]">Última Consulta</span>
                <strong className="text-slate-800">{sefazLiveStatus.lastChecked || "Ao abrir PDV"}</strong>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-slate-500 block text-[11px]">Certificado Digital</span>
                <strong className="text-emerald-700">A1 ICP-Brasil Ativo</strong>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleCheckSefazStatus}
                disabled={sefazLiveStatus.checking}
                className="flex-1 py-3 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition shadow"
              >
                <RefreshCw size={14} className={sefazLiveStatus.checking ? "animate-spin" : ""} />
                {sefazLiveStatus.checking ? "Consultando SEFAZ..." : "Testar Conexão Agora (Ping)"}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isOfflineMode) {
                    alert(`Modo Normal ativado! Transmitindo ${contingencySales.length} NFC-e emitidas em contingência...`);
                    setContingencySales([]);
                  }
                  setIsOfflineMode((prev) => !prev);
                  setModal("");
                  setTimeout(() => inputRef.current?.focus(), 50);
                }}
                className={`py-3 px-4 font-bold rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition border ${
                  isOfflineMode
                    ? "bg-white border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                    : "bg-white border-amber-300 text-amber-700 hover:bg-amber-50"
                }`}
              >
                {isOfflineMode ? "Voltar ao Modo Normal" : "Entrar em Contingência"}
              </button>
            </div>
          </div>
        </ModalWrapper>
      )}

      {/* ── Guia da Novidade: DANFE para Cliente CNPJ ── */}
      <DanfeCnpjGuideModal
        open={danfeGuideOpen}
        onClose={() => {
          setDanfeGuideOpen(false);
          setTimeout(() => inputRef.current?.focus(), 50);
        }}
      />

      {/* ── Central de Configurações do PDV (5 Módulos Oficiais) ── */}
      <PdvConfigModal
        isOpen={isConfigOpen}
        onClose={() => {
          setIsConfigOpen(false);
          setTimeout(() => inputRef.current?.focus(), 50);
        }}
        currentHotkeys={hotkeys}
        onSaveHotkeys={saveHotkeys}
        onTriggerTestPrint={() => {
          printReceipt(
            "TEST-PRINT",
            [{ id: "test", name: "TESTE DE IMPRESSÃO ESC/POS", price: 1.0, quantity: 1, barcode: "7890000000001" }],
            1.0,
            1.0,
            0,
            "MONEY",
            1.0,
            0
          );
        }}
      />

      {/* ── Modal de Ajuste & Reabertura de Vendas (F11) ── */}
      <PdvAdjustSaleModal
        isOpen={isAdjustModalOpen}
        onClose={() => {
          setIsAdjustModalOpen(false);
          setTimeout(() => inputRef.current?.focus(), 50);
        }}
        onSuccess={(msg) => {
          alert(msg);
        }}
      />

      {/* ── Pause / Lock Overlay ── */}
      {isPaused && (
        <div className="fixed inset-0 bg-[#0a1226]/85 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-in fade-in duration-200 text-white select-none">
          <div className="bg-white text-gray-800 border border-gray-200 rounded-3xl p-8 shadow-2xl max-w-md w-full text-center space-y-6 animate-in zoom-in-95 duration-150">
            <div className="w-16 h-16 rounded-2xl bg-amber-50 border-2 border-amber-200 text-amber-600 flex items-center justify-center mx-auto text-2xl font-black shadow-xs">
              ⏸️
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200">
                Turno em Pausa
              </span>
              <h2 className="text-2xl font-black text-gray-900 mt-2">Caixa Bloqueado</h2>
              <p className="text-xs text-gray-500 mt-1">
                Operador: <strong className="text-gray-900 font-bold">{session?.operator}</strong> (Caixa {String(session?.number).padStart(2, "0")})
              </p>
              {cart.length > 0 && (
                <div className="mt-2 text-xs font-bold text-blue-700 bg-blue-50 py-1.5 px-3 rounded-xl border border-blue-200">
                  🛒 Venda em andamento com {cart.length} itens preservada
                </div>
              )}
            </div>

            <form onSubmit={handleResumePDV} className="space-y-4">
              <div>
                <label className="block text-[11px] font-extrabold uppercase text-gray-600 mb-1.5">
                  Digite seu PIN para Destravar
                </label>
                <input
                  type="password"
                  maxLength={6}
                  value={pausePin}
                  onChange={e => setPausePin(e.target.value)}
                  placeholder="••••"
                  autoFocus
                  className="w-full text-center tracking-[0.8em] text-3xl font-mono font-black py-2.5 bg-gray-50 border-2 border-gray-300 focus:border-blue-600 rounded-xl outline-none shadow-2xs"
                />
                {pauseError && (
                  <p className="text-xs font-bold text-rose-600 mt-1.5">{pauseError}</p>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs uppercase tracking-widest rounded-xl transition-all shadow-md shadow-blue-500/20 cursor-pointer"
              >
                🔓 Desbloquear Caixa
              </button>
            </form>

            <div className="pt-4 border-t border-gray-100 space-y-2">
              <p className="text-[11px] text-gray-500">Outro operador precisa assumir este terminal?</p>
              <button
                type="button"
                onClick={handleSwitchOperator}
                className="w-full py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-xs rounded-xl transition-all border border-gray-300 cursor-pointer flex items-center justify-center gap-2"
              >
                <Users size={14} /> Pausar Meu Turno e Trocar de Usuário
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden iframe for receipt printing */}
      <iframe
        ref={receiptFrameRef}
        style={{
          position: 'fixed',
          top: '0',
          left: '-9999px',
          width: '80mm',
          height: '1000px',
          opacity: 1,
          pointerEvents: 'none',
          border: 'none',
          zIndex: -9999
        }}
        title="receipt-printer"
      />

      {/* Monitor de Acesso Simultâneo */}
      <ConcurrentSessionWatcher />
    </div>
  );
}

/* ─────────────────────────────────────────────
   Modal Wrapper
───────────────────────────────────────────── */
function ModalWrapper({ title, icon, onClose, children, wide }: {
  title: string; icon: React.ReactNode; onClose: () => void; children: React.ReactNode; wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-3 animate-in fade-in duration-150">
      <div className={`bg-white border border-gray-200 rounded-2xl shadow-2xl w-full max-h-[92vh] flex flex-col text-gray-800 ${wide ? "max-w-3xl" : "max-w-lg"}`}>
        <div className="bg-gray-50 border-b border-gray-200 px-5 py-3.5 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2.5 text-gray-900 font-extrabold text-sm tracking-wide">
            <div className="text-blue-600">{icon}</div> {title}
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 bg-white hover:bg-gray-100 border border-gray-200 p-1.5 rounded-full transition-colors cursor-pointer shadow-2xs">
            <X size={16} />
          </button>
        </div>
        <div className="overflow-y-auto flex-1 min-h-0">
          {children}
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Export
───────────────────────────────────────────── */
export default function PDVPage() {
  return (
    <Suspense fallback={
      <div className="h-screen w-full flex items-center justify-center bg-[#0c0f1a] text-indigo-400">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin mx-auto shadow-[0_0_15px_rgba(99,102,241,0.2)]" />
          <p className="font-bold tracking-widest text-sm uppercase text-slate-400">Iniciando Terminal...</p>
        </div>
      </div>
    }>
      <PDVContainer />
    </Suspense>
  );
}
