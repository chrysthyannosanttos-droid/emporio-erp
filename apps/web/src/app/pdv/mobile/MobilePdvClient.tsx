"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Search, ScanBarcode, ShoppingCart, Plus, Minus, Trash2, X, Check,
  Banknote, QrCode, CreditCard, Landmark, MessageCircle, Share2, Mail,
  MessageSquare, Link2, ExternalLink, Loader2, AlertCircle, ArrowLeft, Receipt, Briefcase,
} from "lucide-react";
import {
  searchMobileProducts,
  lookupMobileBarcode,
  createMobileSale,
  getMobileCustomers,
} from "@/actions/mobilePdv";
import { loadZXingScript } from "@/lib/barcode-scanner";
import type { MobileProduct } from "@/actions/mobilePdv";
import { getCompanyPaymentConfigAction } from "@/actions/company";
import { DEFAULT_PDV_PAYMENT_CONFIG, PdvPaymentConfig } from "@/lib/pdvPaymentConfig";
import {
  ReceiptData,
  buildReceiptText,
  buildWhatsAppUrl,
  buildSmsUrl,
  buildMailtoUrl,
  formatBRL,
} from "@/lib/receiptFormat";

interface CartLine {
  product: MobileProduct;
  qty: number;
  qtyText: string;
}

interface Props {
  userName: string;
  companyName: string;
  canDiscountLimited: boolean;
  canDiscountUnlimited: boolean;
}

const PAYMENTS = [
  { key: "MONEY", label: "Dinheiro", icon: Banknote },
  { key: "PIX", label: "PIX", icon: QrCode },
  { key: "CREDIT_CARD", label: "Crédito", icon: CreditCard },
  { key: "DEBIT_CARD", label: "Débito", icon: Landmark },
];

const parseNum = (text: string) => {
  const n = parseFloat(String(text).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

const isFractionalMobileProduct = (unit?: string, name?: string) => {
  const u = (unit || "").trim().toUpperCase();
  if (u === "KG" || u === "L" || u === "LT" || u === "G" || u === "GR" || u === "ML" || u === "M" || u === "MT") {
    return true;
  }
  return Boolean(name && /\b(KG|GR|GRAMA|GRAMAS|LITRO|LITROS|ML|METRO|METROS|MT)\b|\/KG|\(KG\)/i.test(name));
};

/* ───────────────────────── Leitor de código de barras (câmera & teclado rápido) ───────────────────────── */
function BarcodeScanner({ onDetected, onClose }: { onDetected: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [hasCamera, setHasCamera] = useState(true);
  const [useCamera, setUseCamera] = useState(true);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    let zxingReader: any = null;

    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setHasCamera(false);
        setUseCamera(false);
        return;
      }

      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        if (stopped || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute("playsinline", "true");
        videoRef.current.setAttribute("muted", "true");
        await videoRef.current.play();

        setHasCamera(true);
        setUseCamera(true);

        let detector: any = null;
        if (typeof window !== "undefined" && "BarcodeDetector" in window) {
          try {
            detector = new (window as any).BarcodeDetector({
              formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39"],
            });
          } catch {}
        }

        if (!detector) {
          loadZXingScript().then((ZXing) => {
            if (ZXing && !stopped) {
              zxingReader = new ZXing.BrowserMultiFormatReader();
            }
          });
        }

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });

        timer = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            if (detector) {
              const codes = await detector.detect(videoRef.current);
              if (codes.length > 0 && codes[0].rawValue) {
                if (timer) clearInterval(timer);
                onDetected(codes[0].rawValue.trim());
                return;
              }
            }

            if (zxingReader && ctx && videoRef.current) {
              const v = videoRef.current;
              if (v.videoWidth > 0 && v.videoHeight > 0) {
                canvas.width = v.videoWidth;
                canvas.height = v.videoHeight;
                ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                const res = zxingReader.decodeFromCanvas(canvas);
                if (res && res.getText()) {
                  if (timer) clearInterval(timer);
                  onDetected(res.getText().trim());
                  return;
                }
              }
            }
          } catch {}
        }, 250);
      } catch {
        setHasCamera(false);
        setUseCamera(false);
      }
    };

    startCamera();

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDetected]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (code) {
      onDetected(code);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/95 flex flex-col backdrop-blur-sm">
      <div className="flex items-center justify-between p-4 text-white border-b border-slate-800">
        <div>
          <h2 className="font-bold text-base">Leitor de Código de Barras</h2>
          <p className="text-xs text-slate-400">
            {useCamera && hasCamera ? "Aponte a câmera para o código do produto" : "Digite o código de barras ou código interno"}
          </p>
        </div>
        <button onClick={onClose} className="p-2 rounded-full bg-slate-800 hover:bg-slate-700 text-white" aria-label="Fechar leitor">
          <X size={22} />
        </button>
      </div>

      {useCamera && hasCamera ? (
        <div className="flex-1 relative flex items-center justify-center bg-black">
          <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
          <div className="relative w-[82%] h-44 border-4 border-emerald-400 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.65)] flex items-center justify-center">
            <div className="w-full h-0.5 bg-red-500 animate-pulse opacity-80" />
          </div>
          <button
            type="button"
            onClick={() => setUseCamera(false)}
            className="absolute bottom-6 bg-slate-900/90 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2.5 rounded-full border border-slate-700 shadow-lg"
          >
            Digitar código manualmente
          </button>
        </div>
      ) : (
        <div className="flex-1 p-6 flex flex-col justify-center max-w-md mx-auto w-full">
          <form onSubmit={handleManualSubmit} className="space-y-4">
            <div className="text-center space-y-1 mb-4">
              <ScanBarcode size={44} className="mx-auto text-blue-400" />
              <h3 className="text-lg font-bold text-white">Código de Barras ou PLU</h3>
              <p className="text-xs text-slate-400">Digite os números do código de barras (EAN-13) ou o código interno do produto</p>
            </div>

            <div className="space-y-2">
              <input
                type="tel"
                autoFocus
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Ex: 7891000100103 ou 101"
                className="w-full text-center text-2xl font-mono tracking-wider font-bold py-4 px-4 bg-slate-900 border-2 border-blue-500 rounded-2xl text-white placeholder:text-slate-600 focus:outline-none focus:ring-4 focus:ring-blue-500/20"
              />
            </div>

            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="w-full py-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-extrabold text-base rounded-2xl transition-all shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2"
            >
              <Check size={20} />
              <span>Adicionar Produto</span>
            </button>

            {hasCamera && (
              <button
                type="button"
                onClick={() => setUseCamera(true)}
                className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs rounded-xl"
              >
                Voltar para câmera
              </button>
            )}
          </form>
        </div>
      )}

      {error && <p className="p-3 text-center text-xs font-semibold text-amber-300 bg-black/80">{error}</p>}
    </div>
  );
}

/* ───────────────────────── Componente principal ───────────────────────── */
export function MobilePdvClient({ userName, companyName, canDiscountLimited, canDiscountUnlimited }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MobileProduct[]>([]);
  const [searching, setSearching] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [showCart, setShowCart] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [scannerSupported, setScannerSupported] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState("MONEY");
  const [paymentCfg, setPaymentCfg] = useState<PdvPaymentConfig>(DEFAULT_PDV_PAYMENT_CONFIG);

  useEffect(() => {
    void getCompanyPaymentConfigAction().then((res) => {
      if (res.success) setPaymentCfg(res.config);
    });
  }, []);
  const [discountText, setDiscountText] = useState("");
  const [cpf, setCpf] = useState("");
  const [customers, setCustomers] = useState<any[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [crediarioPin, setCrediarioPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const clientRequestIdRef = useRef<string>(
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `MOB-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  useEffect(() => {
    getMobileCustomers().then((r) => {
      if (Array.isArray(r.customers)) setCustomers(r.customers);
    });
  }, []);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [cashback, setCashback] = useState(0);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [copied, setCopied] = useState(false);

  const searchSeq = useRef(0);
  const canDiscount = canDiscountLimited || canDiscountUnlimited;

  useEffect(() => {
    setScannerSupported(typeof window !== "undefined" && "BarcodeDetector" in window);
  }, []);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 1800);
  }, []);

  /* Busca com debounce (e carrega catálogo inicial quando vazio) */
  useEffect(() => {
    const q = query.trim();
    if (q.length === 1) {
      setSearching(false);
      return;
    }
    const seq = ++searchSeq.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      const res = await searchMobileProducts(q);
      if (seq !== searchSeq.current) return; // resposta antiga, descarta
      setResults(res.products);
      setSearching(false);
      if (res.error) setError(res.error);
    }, q.length === 0 ? 50 : 300);
    return () => clearTimeout(timer);
  }, [query]);

  /* Carrinho */
  const addProduct = useCallback((product: MobileProduct) => {
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.product.id === product.id);
      if (idx >= 0) {
        const next = [...prev];
        const isWeight = isFractionalMobileProduct(product.unit, product.name);
        const qty = Math.round((next[idx].qty + (isWeight ? 0.1 : 1)) * 1000) / 1000;
        next[idx] = { ...next[idx], qty, qtyText: String(qty).replace(".", ",") };
        return next;
      }
      return [...prev, { product, qty: 1, qtyText: "1" }];
    });
    flash(`+ ${product.name}`);
  }, [flash]);

  const changeQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev.map((l) => {
        if (l.product.id !== id) return l;
        const step = isFractionalMobileProduct(l.product.unit, l.product.name) ? 0.1 : 1;
        const qty = Math.max(0, Math.round((l.qty + delta * step) * 1000) / 1000);
        return { ...l, qty, qtyText: String(qty).replace(".", ",") };
      })
    );
  };

  const setQtyText = (id: string, text: string) => {
    setCart((prev) => prev.map((l) => (l.product.id === id ? { ...l, qtyText: text, qty: parseNum(text) } : l)));
  };

  const removeLine = (id: string) => setCart((prev) => prev.filter((l) => l.product.id !== id));

  const subtotal = useMemo(() => cart.reduce((acc, l) => acc + l.qty * l.product.price, 0), [cart]);
  const discount = Math.max(0, parseNum(discountText));
  const total = Math.max(0, subtotal - discount);
  const itemCount = cart.length;
  const hasInvalidQty = cart.some((l) => l.qty <= 0);

  /* Código de barras (digitado ou lido pela câmera) */
  const handleBarcode = useCallback(async (code: string) => {
    setShowScanner(false);
    const res = await lookupMobileBarcode(code);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.product) {
      addProduct(res.product);
      setQuery("");
      setResults([]);
    } else {
      setError(`Nenhum produto com o código ${code}.`);
      setQuery(code);
    }
  }, [addProduct]);

  const onSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (/^\d{8,14}$/.test(q)) handleBarcode(q);
  };

  /* Finalizar venda */
  const finalizeSale = async () => {
    if (submittingRef.current) return;
    setError("");
    if (cart.length === 0) return setError("O carrinho está vazio.");
    if (hasInvalidQty) return setError("Corrija as quantidades zeradas.");
    if (paymentMethod === "CREDIARIO") {
      if (!selectedCustomer || selectedCustomer.customerType !== "FUNCIONARIO") {
        return setError("Selecione um funcionário cadastrado para finalizar no Crediário.");
      }
      if (!crediarioPin.trim()) {
        return setError("Informe o PIN/senha de autorização para confirmar o Crediário.");
      }
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await createMobileSale({
        items: cart.map((l) => ({ productId: l.product.id, quantity: l.qty })),
        paymentMethod,
        discount,
        customerCpf: cpf.replace(/\D/g, "") || selectedCustomer?.document || undefined,
        customerId: selectedCustomer?.id || undefined,
        supervisorPin: paymentMethod === "CREDIARIO" ? crediarioPin : undefined,
        clientRequestId: clientRequestIdRef.current,
      });

      if ("error" in res) {
        setError(res.error);
        return;
      }
      if (paymentMethod === "CREDIARIO") {
        getMobileCustomers().then((r) => {
          if (Array.isArray(r.customers)) setCustomers(r.customers);
        });
      }
      clientRequestIdRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `MOB-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setReceipt(res.receipt);
      setCashback(res.cashbackEarned);
      setShowCart(false);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const newSale = () => {
    setReceipt(null);
    setCashback(0);
    setCart([]);
    setQuery("");
    setResults([]);
    setDiscountText("");
    setCpf("");
    setSelectedCustomerId("");
    setCrediarioPin("");
    setPaymentMethod("MONEY");
    setPhone("");
    setEmail("");
    setError("");
    setCopied(false);
  };

  /* Envio do cupom */
  const receiptUrl = receipt ? `${window.location.origin}/cupom/${receipt.saleId}` : "";
  const receiptText = receipt ? buildReceiptText(receipt, receiptUrl) : "";

  const shareWhatsApp = () => window.open(buildWhatsAppUrl(phone, receiptText), "_blank");
  const shareSms = () => { window.location.href = buildSmsUrl(phone, receiptText); };
  const shareEmail = () => {
    if (!receipt) return;
    window.location.href = buildMailtoUrl(email, receipt.companyName, receipt.number, receiptText);
  };
  const shareNative = async () => {
    if (!receipt) return;
    try {
      await navigator.share({ title: `Cupom ${receipt.number} — ${receipt.companyName}`, text: receiptText });
    } catch {}
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(receiptUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Não foi possível copiar. Use o botão Ver cupom e copie o endereço.");
    }
  };

  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  /* ───────── Tela: venda concluída ───────── */
  if (receipt) {
    const actionBtn = "w-full flex items-center justify-center gap-2 rounded-xl font-bold text-base py-3.5 active:scale-[0.98] transition-transform";
    return (
      <div className="fixed inset-0 bg-slate-100 overflow-y-auto">
        <div className="max-w-md mx-auto p-4 pb-10 space-y-4">
          <div className="bg-emerald-600 text-white rounded-2xl p-6 text-center shadow-lg">
            <div className="mx-auto w-14 h-14 rounded-full bg-white/20 flex items-center justify-center mb-3">
              <Check size={32} />
            </div>
            <p className="text-sm font-semibold opacity-95">Venda concluída — Cupom nº {receipt.number}</p>
            <p className="text-4xl font-black mt-1">{formatBRL(receipt.total)}</p>
            {cashback > 0 && (
              <p className="mt-2 text-sm font-bold bg-white/20 rounded-lg inline-block px-3 py-1">
                Cashback creditado: {formatBRL(cashback)}
              </p>
            )}
          </div>

          <div className="bg-white rounded-2xl shadow p-4 space-y-3">
            <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <Receipt size={18} className="text-blue-700" /> Enviar cupom ao cliente
            </h2>

            <label className="block">
              <span className="text-sm font-semibold text-slate-800">Celular do cliente (opcional)</span>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 91234-5678"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200"
              />
            </label>

            <button onClick={shareWhatsApp} className={`${actionBtn} bg-emerald-600 text-white`}>
              <MessageCircle size={20} /> Enviar no WhatsApp
            </button>
            <p className="text-xs text-slate-600 -mt-1">
              Sem número, o WhatsApp abre para você escolher o contato.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button onClick={shareSms} className={`${actionBtn} bg-slate-800 text-white`}>
                <MessageSquare size={18} /> SMS
              </button>
              {canNativeShare ? (
                <button onClick={shareNative} className={`${actionBtn} bg-slate-800 text-white`}>
                  <Share2 size={18} /> Outros apps
                </button>
              ) : (
                <button onClick={copyLink} className={`${actionBtn} bg-slate-800 text-white`}>
                  {copied ? <Check size={18} /> : <Link2 size={18} />} {copied ? "Copiado!" : "Copiar link"}
                </button>
              )}
            </div>

            <label className="block pt-1">
              <span className="text-sm font-semibold text-slate-800">E-mail do cliente (opcional)</span>
              <input
                type="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="cliente@email.com"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200"
              />
            </label>
            <button onClick={shareEmail} className={`${actionBtn} bg-blue-700 text-white`}>
              <Mail size={18} /> Enviar por e-mail
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              {canNativeShare && (
                <button onClick={copyLink} className={`${actionBtn} bg-slate-200 text-slate-900`}>
                  {copied ? <Check size={18} /> : <Link2 size={18} />} {copied ? "Copiado!" : "Copiar link"}
                </button>
              )}
              <a
                href={receiptUrl}
                target="_blank"
                rel="noreferrer"
                className={`${actionBtn} bg-slate-200 text-slate-900 ${canNativeShare ? "" : "col-span-2"}`}
              >
                <ExternalLink size={18} /> Ver cupom
              </a>
            </div>
          </div>

          {error && (
            <p className="flex items-start gap-2 rounded-xl bg-red-100 text-red-900 text-sm font-semibold p-3">
              <AlertCircle size={18} className="shrink-0 mt-0.5" /> {error}
            </p>
          )}

          <button onClick={newSale} className={`${actionBtn} bg-blue-700 text-white text-lg py-4`}>
            <Plus size={22} /> Nova venda
          </button>
        </div>
      </div>
    );
  }

  /* ───────── Tela: venda em andamento ───────── */
  return (
    <div className="fixed inset-0 flex flex-col bg-slate-100">
      <header className="bg-slate-900 text-white px-4 py-3 shrink-0 flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-slate-300 truncate">{companyName}</p>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-black tracking-tight">PDV Mobile</h1>
            <span className="text-xs font-semibold text-slate-300 truncate">• {userName}</span>
          </div>
        </div>
        <a
          href="/"
          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-100"
        >
          <ArrowLeft size={14} /> Sistema
        </a>
      </header>

      <form onSubmit={onSearchSubmit} className="p-3 bg-white border-b border-slate-200 shrink-0 flex gap-2">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nome, código ou código de barras"
            className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowScanner(true)}
          className="shrink-0 rounded-xl bg-blue-700 hover:bg-blue-600 text-white px-4 flex items-center justify-center active:scale-95 shadow-sm"
          aria-label="Ler código de barras ou digitar PLU"
          title="Ler código de barras ou digitar PLU"
        >
          <ScanBarcode size={22} />
        </button>
      </form>

      {error && (
        <div className="mx-3 mt-3 flex items-start gap-2 rounded-xl bg-red-100 text-red-900 text-sm font-semibold p-3 shrink-0">
          <AlertCircle size={18} className="shrink-0 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError("")} aria-label="Fechar aviso"><X size={16} /></button>
        </div>
      )}

      <main className="flex-1 overflow-y-auto p-3 space-y-2">
        {searching && (
          <p className="flex items-center justify-center gap-2 text-sm font-semibold text-slate-700 py-4">
            <Loader2 size={16} className="animate-spin" /> Buscando...
          </p>
        )}

        {!searching && query.trim().length >= 2 && results.length === 0 && (
          <p className="text-center text-sm font-semibold text-slate-700 py-6">Nenhum produto encontrado.</p>
        )}

        {!query.trim() && cart.length === 0 && (
          <div className="text-center py-12 px-6 text-slate-700">
            <ShoppingCart size={40} className="mx-auto text-slate-400 mb-3" />
            <p className="font-bold text-slate-900">Comece a venda</p>
            <p className="text-sm mt-1">Busque o produto pelo nome{scannerSupported ? " ou toque no ícone da câmera para ler o código de barras" : " ou digite o código de barras e confirme"}.</p>
          </div>
        )}

        {results.map((p) => {
          const inCart = cart.find((l) => l.product.id === p.id);
          return (
            <button
              key={p.id}
              onClick={() => addProduct(p)}
              className="w-full text-left bg-white rounded-xl border border-slate-200 shadow-sm p-3 flex items-center gap-3 active:bg-blue-50"
            >
              <div className="flex-1 min-w-0">
                <p className="font-bold text-slate-900 text-[15px] leading-snug">{p.name}</p>
                <p className="text-xs text-slate-700 mt-0.5">
                  {p.unit.toUpperCase() === "KG" ? "Por kg" : "Unidade"} · Estoque: {p.stock}
                  {p.barcode ? ` · ${p.barcode}` : ""}
                </p>
              </div>
              <div className="text-right shrink-0">
                {p.originalPrice !== undefined && (
                  <p className="text-xs text-slate-500 line-through">{formatBRL(p.originalPrice)}</p>
                )}
                <p className="font-black text-blue-800 text-base">{formatBRL(p.price)}</p>
                {inCart && <p className="text-[11px] font-bold text-emerald-700">No carrinho</p>}
              </div>
            </button>
          );
        })}
      </main>

      {toast && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-24 z-40 bg-slate-900 text-white text-sm font-semibold px-4 py-2 rounded-full shadow-lg max-w-[90%] truncate">
          {toast}
        </div>
      )}

      <footer className="shrink-0 bg-white border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          onClick={() => { setError(""); setShowCart(true); }}
          disabled={cart.length === 0}
          className="w-full flex items-center justify-between rounded-xl bg-blue-700 disabled:bg-slate-300 disabled:text-slate-600 text-white font-bold px-4 py-4 text-base active:scale-[0.99]"
        >
          <span className="flex items-center gap-2">
            <ShoppingCart size={20} />
            Carrinho ({itemCount})
          </span>
          <span className="text-lg font-black">{formatBRL(subtotal)}</span>
        </button>
      </footer>

      {/* ───────── Carrinho / Pagamento ───────── */}
      {showCart && (
        <div className="fixed inset-0 z-40 bg-slate-100 flex flex-col">
          <header className="bg-slate-900 text-white px-4 py-3 flex items-center gap-3 shrink-0">
            <button onClick={() => setShowCart(false)} className="p-1.5 rounded-full bg-white/15" aria-label="Voltar">
              <ArrowLeft size={20} />
            </button>
            <h2 className="text-lg font-black">Carrinho e pagamento</h2>
          </header>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            <ul className="space-y-2">
              {cart.map((l) => {
                const isWeight = isFractionalMobileProduct(l.product.unit, l.product.name);
                return (
                  <li key={l.product.id} className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-slate-900 text-[15px] leading-snug">{l.product.name}</p>
                      <button onClick={() => removeLine(l.product.id)} className="p-1.5 text-red-700" aria-label={`Remover ${l.product.name}`}>
                        <Trash2 size={18} />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(isWeight
                        ? [
                            { label: "100g", val: "0,100" },
                            { label: "250g", val: "0,250" },
                            { label: "500g", val: "0,500" },
                            { label: "1kg", val: "1" },
                          ]
                        : [
                            { label: "0,25", val: "0,25" },
                            { label: "0,5", val: "0,5" },
                          ]
                      ).map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setQtyText(l.product.id, p.val)}
                          className="px-2 py-1 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-xs font-bold"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => changeQty(l.product.id, -1)} className="w-10 h-10 rounded-lg bg-slate-200 text-slate-900 flex items-center justify-center active:bg-slate-300" aria-label="Diminuir">
                          <Minus size={18} />
                        </button>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={l.qtyText}
                          onChange={(e) => setQtyText(l.product.id, e.target.value)}
                          aria-label={isWeight ? "Peso em kg" : "Quantidade"}
                          className="w-20 h-10 text-center rounded-lg border border-slate-300 bg-white text-base font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        <button onClick={() => changeQty(l.product.id, 1)} className="w-10 h-10 rounded-lg bg-slate-200 text-slate-900 flex items-center justify-center active:bg-slate-300" aria-label="Aumentar">
                          <Plus size={18} />
                        </button>
                        <span className="text-xs font-semibold text-slate-700 ml-1">{isWeight ? "kg" : "un"}</span>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-slate-700">{formatBRL(l.product.price)} {isWeight ? "/kg" : "cada"}</p>
                        <p className="font-black text-slate-900 text-base">{formatBRL(l.qty * l.product.price)}</p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <section className="bg-white rounded-xl border border-slate-200 p-3 space-y-3">
              <label className="block">
                <span className="text-sm font-bold text-slate-900">Cliente / Funcionário (opcional)</span>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedCustomerId(id);
                    const c = customers.find((x) => x.id === id);
                    if (c?.document) setCpf(c.document);
                    if ((!c || c.customerType !== "FUNCIONARIO") && paymentMethod === "CREDIARIO") {
                      setPaymentMethod("MONEY");
                    }
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Consumidor não identificado</option>
                  {customers.filter((c) => c.customerType === "FUNCIONARIO").length > 0 && (
                    <optgroup label="Funcionários (Crediário)">
                      {customers
                        .filter((c) => c.customerType === "FUNCIONARIO")
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            ★ {c.name} (Aberto: {formatBRL(c.creditUsed || 0)})
                          </option>
                        ))}
                    </optgroup>
                  )}
                  <optgroup label="Clientes Cadastrados">
                    {customers
                      .filter((c) => c.customerType !== "FUNCIONARIO")
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.document ? `(${c.document})` : ""}
                        </option>
                      ))}
                  </optgroup>
                </select>
              </label>

              <h3 className="font-bold text-slate-900 text-sm pt-1">Forma de pagamento</h3>
              <div className="grid grid-cols-2 gap-2">
                {[
                  ...PAYMENTS.filter((p) => (paymentCfg.enabledMethods as any)[p.key] !== false),
                  ...(selectedCustomer?.customerType === "FUNCIONARIO" &&
                  paymentCfg.enabledMethods.CREDIT_STORE !== false
                    ? [{ key: "CREDIARIO", label: "Crediário", icon: Briefcase }]
                    : []),
                ].map(({ key, label, icon: Icon }) => {
                  const active = paymentMethod === key;
                  const isCred = key === "CREDIARIO";
                  return (
                    <button
                      key={key}
                      onClick={() => setPaymentMethod(key)}
                      className={`flex items-center justify-center gap-2 rounded-xl border-2 py-3 font-bold text-base ${
                        active
                          ? isCred
                            ? "border-amber-600 bg-amber-600 text-white"
                            : "border-blue-700 bg-blue-700 text-white"
                          : isCred
                          ? "border-amber-400 bg-amber-50 text-amber-900"
                          : "border-slate-300 bg-white text-slate-900"
                      }`}
                    >
                      <Icon size={18} /> {label}
                    </button>
                  );
                })}
              </div>

              {paymentMethod === "CREDIARIO" && selectedCustomer?.customerType === "FUNCIONARIO" && (
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-2">
                  <div className="flex justify-between text-xs font-bold text-amber-950">
                    <span>Em aberto após esta venda:</span>
                    <span>{formatBRL((selectedCustomer.creditUsed || 0) + total)}</span>
                  </div>
                  <label className="block">
                    <span className="text-xs font-bold text-amber-900">PIN / Senha de confirmação *</span>
                    <input
                      type="password"
                      value={crediarioPin}
                      onChange={(e) => setCrediarioPin(e.target.value)}
                      placeholder="Digite o PIN de autorização"
                      className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3 py-2.5 text-base font-mono text-slate-900 focus:border-amber-600 focus:outline-none"
                    />
                  </label>
                </div>
              )}

              <label className="block">
                <span className="text-sm font-semibold text-slate-800">CPF na nota / cashback (opcional)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={cpf}
                  onChange={(e) => setCpf(e.target.value.replace(/[^\d.\-/]/g, "").slice(0, 18))}
                  placeholder="Somente números"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200"
                />
              </label>

              {canDiscount && (
                <label className="block">
                  <span className="text-sm font-semibold text-slate-800">Desconto em R$ (opcional)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={discountText}
                    onChange={(e) => setDiscountText(e.target.value)}
                    placeholder="0,00"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200"
                  />
                  {!canDiscountUnlimited && (
                    <span className="text-xs text-slate-600">Seu perfil permite até 5% de desconto.</span>
                  )}
                </label>
              )}
            </section>

            {error && (
              <p className="flex items-start gap-2 rounded-xl bg-red-100 text-red-900 text-sm font-semibold p-3">
                <AlertCircle size={18} className="shrink-0 mt-0.5" /> {error}
              </p>
            )}
          </div>

          <footer className="shrink-0 bg-white border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2">
            <div className="flex items-center justify-between text-sm text-slate-800">
              <span>Subtotal</span>
              <span className="font-semibold">{formatBRL(subtotal)}</span>
            </div>
            {discount > 0 && (
              <div className="flex items-center justify-between text-sm text-slate-800">
                <span>Desconto</span>
                <span className="font-semibold">-{formatBRL(discount)}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">Total</span>
              <span className="text-2xl font-black text-slate-900">{formatBRL(total)}</span>
            </div>
            <p className="text-[11px] text-slate-600">Promoções e campanhas ativas são aplicadas ao finalizar.</p>
            <button
              onClick={finalizeSale}
              disabled={submitting || cart.length === 0 || hasInvalidQty}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 disabled:bg-slate-300 disabled:text-slate-600 text-white font-black text-lg py-4 active:scale-[0.99]"
            >
              {submitting ? <Loader2 size={22} className="animate-spin" /> : <Check size={22} />}
              {submitting ? "Registrando..." : "Finalizar venda"}
            </button>
          </footer>
        </div>
      )}

      {showScanner && <BarcodeScanner onDetected={handleBarcode} onClose={() => setShowScanner(false)} />}
    </div>
  );
}

