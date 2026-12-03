"use client";

import { useEffect, useState } from "react";
import {
  Monitor,
  Plus,
  Trash2,
  Save,
  Upload,
  Eye,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
  Image as ImageIcon,
} from "lucide-react";
import {
  getPdvScreensaverConfig,
  savePdvScreensaverConfig,
  type PdvScreensaverAd,
  type PdvScreensaverConfig,
} from "@/actions/pdvScreensaver";

const GRADIENT_OPTIONS = [
  { label: "Azul / Índigo", value: "from-indigo-600 to-blue-600" },
  { label: "Esmeralda / Verde", value: "from-emerald-600 to-teal-500" },
  { label: "Laranja / Âmbar", value: "from-amber-600 to-orange-500" },
  { label: "Rosa / Pink", value: "from-rose-600 to-pink-500" },
  { label: "Roxo / Violeta", value: "from-purple-600 to-fuchsia-600" },
];

export default function PdvScreensaverPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [config, setConfig] = useState<PdvScreensaverConfig>({
    idleTimeoutSec: 15,
    rotationSpeedSec: 4,
    ads: [],
  });
  const [previewIdx, setPreviewIdx] = useState(0);

  useEffect(() => {
    getPdvScreensaverConfig().then((res) => {
      setConfig(res.config);
      setLoading(false);
    });
  }, []);

  const activeAds = config.ads.filter((a) => a.active);
  useEffect(() => {
    if (activeAds.length <= 1) return;
    const t = setInterval(() => {
      setPreviewIdx((p) => (p + 1) % activeAds.length);
    }, Math.max(2, config.rotationSpeedSec) * 1000);
    return () => clearInterval(t);
  }, [activeAds.length, config.rotationSpeedSec]);

  const handleImageUpload = (idx: number, file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const maxW = 1280;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.82);

        setConfig((prev) => {
          const ads = [...prev.ads];
          ads[idx] = { ...ads[idx], imageUrl: dataUrl };
          return { ...prev, ads };
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const addBanner = () => {
    setConfig((prev) => ({
      ...prev,
      ads: [
        ...prev.ads,
        {
          id: `ad-${Date.now()}`,
          title: "NOVA OFERTA DO DIA",
          desc: "Confira nossas promoções especiais direto no caixa!",
          badge: "DESTAQUE",
          color: "from-indigo-600 to-blue-600",
          imageUrl: "",
          active: true,
        },
      ],
    }));
  };

  const moveBanner = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= config.ads.length) return;
    setConfig((prev) => {
      const ads = [...prev.ads];
      const [item] = ads.splice(idx, 1);
      ads.splice(target, 0, item);
      return { ...prev, ads };
    });
  };

  const removeBanner = (idx: number) => {
    setConfig((prev) => ({
      ...prev,
      ads: prev.ads.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    setSuccess("");
    const res = await savePdvScreensaverConfig(config);
    setSaving(false);

    if (res.ok && res.config) {
      try {
        localStorage.setItem("EMPORIO_PDV_PROMOTIONAL_ADS", JSON.stringify(res.config.ads));
        localStorage.setItem("EMPORIO_PDV_AD_SPEED", String(res.config.rotationSpeedSec));
        localStorage.setItem("EMPORIO_PDV_IDLE_TIMEOUT", String(res.config.idleTimeoutSec));
      } catch {}
      setSuccess("Configuração salva na nuvem! Todos os PDVs da empresa receberão as novas imagens automaticamente.");
    } else {
      setError(res.error || "Erro ao salvar configuração.");
    }
  };

  const previewAd: PdvScreensaverAd | undefined = activeAds[previewIdx % Math.max(1, activeAds.length)];

  return (
    <div className="space-y-6 pb-16 text-slate-800">
      {/* Header */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 flex items-center gap-3">
            <Monitor className="text-blue-600" size={28} />
            Descanso de Tela dos PDVs (Banners & Ofertas)
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Configure as imagens promocionais exibidas automaticamente quando os caixas ficam livres/ociosos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={addBanner}
            className="px-4 py-2.5 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-800 border border-gray-300 flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={15} /> Adicionar Imagem
          </button>
          <button
            type="button"
            disabled={saving || loading}
            onClick={handleSave}
            className="px-5 py-2.5 rounded-xl text-xs font-black bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-sm flex items-center gap-2 cursor-pointer"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            Salvar e Sincronizar PDVs
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-bold flex items-center gap-2">
          <AlertCircle size={18} /> {error}
        </div>
      )}
      {success && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold flex items-center gap-2">
          <CheckCircle2 size={18} /> {success}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-16 text-center text-gray-500">
          Carregando imagens configuradas...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Coluna Esquerda: Temporização + Lista de Banners */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-bold text-gray-500 uppercase flex items-center gap-1.5 mb-1.5">
                  <Clock size={13} className="text-blue-600" /> Entrar no descanso após (segundos)
                </label>
                <input
                  type="number"
                  min={5}
                  max={300}
                  value={config.idleTimeoutSec}
                  onChange={(e) => setConfig({ ...config, idleTimeoutSec: Number(e.target.value) })}
                  className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-sm font-bold outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-500 uppercase flex items-center gap-1.5 mb-1.5">
                  <Clock size={13} className="text-indigo-600" /> Trocar imagem a cada (segundos)
                </label>
                <input
                  type="number"
                  min={2}
                  max={60}
                  value={config.rotationSpeedSec}
                  onChange={(e) => setConfig({ ...config, rotationSpeedSec: Number(e.target.value) })}
                  className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-sm font-bold outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {config.ads.map((ad, idx) => (
              <div key={ad.id} className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-0.5 rounded-full">
                      Banner #{idx + 1}
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ad.active}
                        onChange={(e) => {
                          const ads = [...config.ads];
                          ads[idx] = { ...ads[idx], active: e.target.checked };
                          setConfig({ ...config, ads });
                        }}
                        className="rounded text-blue-600"
                      />
                      Ativo no PDV
                    </label>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveBanner(idx, -1)}
                      className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 cursor-pointer"
                      title="Subir ordem"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveBanner(idx, 1)}
                      className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 cursor-pointer"
                      title="Descer ordem"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeBanner(idx)}
                      className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer ml-1"
                      title="Remover banner"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-6">
                    <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Título do Banner</label>
                    <input
                      type="text"
                      value={ad.title}
                      onChange={(e) => {
                        const ads = [...config.ads];
                        ads[idx] = { ...ads[idx], title: e.target.value };
                        setConfig({ ...config, ads });
                      }}
                      className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Etiqueta (Badge)</label>
                    <input
                      type="text"
                      value={ad.badge}
                      onChange={(e) => {
                        const ads = [...config.ads];
                        ads[idx] = { ...ads[idx], badge: e.target.value };
                        setConfig({ ...config, ads });
                      }}
                      className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-xs font-semibold outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Cor do Card</label>
                    <select
                      value={ad.color}
                      onChange={(e) => {
                        const ads = [...config.ads];
                        ads[idx] = { ...ads[idx], color: e.target.value };
                        setConfig({ ...config, ads });
                      }}
                      className="w-full bg-gray-50 border border-gray-300 rounded-xl px-2.5 py-2 text-xs font-semibold outline-none focus:border-blue-600"
                    >
                      {GRADIENT_OPTIONS.map((g) => (
                        <option key={g.value} value={g.value}>{g.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Texto / Descrição</label>
                  <input
                    type="text"
                    value={ad.desc}
                    onChange={(e) => {
                      const ads = [...config.ads];
                      ads[idx] = { ...ads[idx], desc: e.target.value };
                      setConfig({ ...config, ads });
                    }}
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-600"
                  />
                </div>

                <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
                  <div className="flex-1">
                    <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">URL da Imagem ou Upload</label>
                    <input
                      type="text"
                      placeholder="https://... ou envie um arquivo ao lado"
                      value={ad.imageUrl}
                      onChange={(e) => {
                        const ads = [...config.ads];
                        ads[idx] = { ...ads[idx], imageUrl: e.target.value };
                        setConfig({ ...config, ads });
                      }}
                      className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-blue-600"
                    />
                  </div>
                  <label className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                    <Upload size={14} /> Enviar Foto
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(idx, e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>

          {/* Coluna Direita: Pré-visualização ao vivo do PDV */}
          <div className="lg:col-span-5">
            <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm sticky top-20 space-y-3">
              <h3 className="text-sm font-black text-gray-900 flex items-center gap-2">
                <Eye size={16} className="text-blue-600" /> Pré-visualização no Monitor do PDV
              </h3>
              <p className="text-xs text-gray-500">
                Exibindo {activeAds.length} banner(s) ativo(s) alternando a cada {config.rotationSpeedSec}s.
              </p>

              {previewAd ? (
                <div className="rounded-2xl overflow-hidden bg-[#070a1e] text-white p-6 relative min-h-[340px] flex items-center justify-center">
                  {previewAd.imageUrl && (
                    <img
                      src={previewAd.imageUrl}
                      alt={previewAd.title}
                      className="absolute inset-0 w-full h-full object-cover opacity-40 blur-[3px]"
                    />
                  )}
                  <div className={`relative z-10 w-full rounded-2xl bg-gradient-to-r ${previewAd.color} p-6 text-center space-y-3 border border-white/15 shadow-xl`}>
                    <span className="inline-block text-[9px] font-black uppercase tracking-widest bg-white/20 px-2.5 py-1 rounded-full">
                      {previewAd.badge}
                    </span>
                    {previewAd.imageUrl ? (
                      <img
                        src={previewAd.imageUrl}
                        alt={previewAd.title}
                        className="max-h-36 mx-auto rounded-xl object-cover border border-white/20 shadow-lg"
                      />
                    ) : (
                      <div className="h-24 flex items-center justify-center text-white/60 text-xs">
                        <ImageIcon size={28} />
                      </div>
                    )}
                    <h4 className="text-lg font-black">{previewAd.title}</h4>
                    <p className="text-xs text-white/90">{previewAd.desc}</p>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-gray-100 p-12 text-center text-xs text-gray-500">
                  Nenhum banner ativo. Adicione ou ative ao menos 1 imagem.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

