import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Calculator, Plus, Trash2, Beaker, FlaskConical, Download, Settings, Info } from "lucide-react";

/**
 * Topraksız Tarım — Elemental PPM Hesaplayıcı (Pro)
 * 
 * Profesyonel sera kullanımı için ileri düzey besin çözeltisi hesaplayıcı.
 * Özellikler:
 * - Gübre seç + miktar gir → Elemental (saf) PPM otomatik hesap.
 * - NO3-N ve NH4-N ayrı, N_total ayrıca hesaplanır.
 * - Oksit→element dönüşümleri otomatik (P2O5→P, K2O→K, CaO→Ca, MgO→Mg, SO3/SO4→S).
 * - Tank hacmi serbest (L). PPM=mg/L temelinde hesaplanır.
 * - Özel gübre ekleyip veritabanına dahil edebilirsiniz (oksit/element işaretleyin).
 * - Koyu/açık tema uyumlu, modern UI.
 */

// --- Bilimsel sabitler & dönüştürme katsayıları --- //
const OXIDE_TO_ELEMENT = {
  P2O5_to_P: 30.973762 * 2 / 141.944, // ≈ 0.4364
  K2O_to_K: (39.0983 * 2) / 94.196, // ≈ 0.8301
  CaO_to_Ca: 40.078 / 56.077, // ≈ 0.7147 (≈0.715)
  MgO_to_Mg: 24.305 / 40.304, // ≈ 0.6031
  SO3_to_S: 32.065 / 80.063, // ≈ 0.4006 (EU etiketleri sıkça SO3 verir)
  SO4_to_S: 32.065 / 96.06, // ≈ 0.3332
};

// Besin anahtarları ve gösterim sırası
const NUTRIENT_ORDER: { key: NutrientKey; label: string }[] = [
  { key: "N_NO3", label: "NO3-N" },
  { key: "N_NH4", label: "NH4-N" },
  { key: "N_total", label: "Toplam N" },
  { key: "P", label: "P" },
  { key: "K", label: "K" },
  { key: "Ca", label: "Ca" },
  { key: "Mg", label: "Mg" },
  { key: "S", label: "S" },
  // Mikro besinler (örnek)
  { key: "Fe", label: "Fe" },
  { key: "Mn", label: "Mn" },
  { key: "Zn", label: "Zn" },
  { key: "Cu", label: "Cu" },
  { key: "B", label: "B" },
  { key: "Mo", label: "Mo" },
];

// Türler
type OxideForm = "elemental" | "oxide";
type NutrientKey =
  | "N_NO3"
  | "N_NH4"
  | "P" | "P2O5"
  | "K" | "K2O"
  | "Ca" | "CaO"
  | "Mg" | "MgO"
  | "S" | "SO3" | "SO4"
  | "Fe" | "Mn" | "Zn" | "Cu" | "B" | "Mo"
  | "N_total"; // sanal, hesaplanan

type NutrientSpec = { form: OxideForm; percent: number };

export type Fertilizer = {
  id: string;
  name: string;
  nutrients: Partial<Record<NutrientKey, NutrientSpec>>; // yüzde (% w/w)
  note?: string;
};

// --- Yerleşik gübre veritabanı (marka farklılıkları değişebilir; tipik değerler) --- //
const STOCK_FERTILIZERS: Fertilizer[] = [
  {
    id: "ca_nitrate_tetra",
    name: "Kalsiyum Nitrat (CN, tetrahidrat)",
    nutrients: {
      N_NO3: { form: "elemental", percent: 14.4 },
      N_NH4: { form: "elemental", percent: 1.1 },
      CaO: { form: "oxide", percent: 26.3 }, // ≈18.8% Ca
    },
    note: "Tipik: 15.5% N (14.4 NO3, 1.1 NH4) ve ~26.3% CaO",
  },
  {
    id: "kno3",
    name: "Potasyum Nitrat (KNO3)",
    nutrients: {
      N_NO3: { form: "elemental", percent: 13.0 },
      K2O: { form: "oxide", percent: 46.0 }, // ≈38.2% K
    },
    note: "Tipik: 13% N, 46% K2O",
  },
  {
    id: "mkp",
    name: "Monopotasyum Fosfat (MKP, KH2PO4)",
    nutrients: {
      P2O5: { form: "oxide", percent: 52.0 }, // ≈22.7% P
      K2O: { form: "oxide", percent: 34.0 }, // ≈28.2% K
    },
    note: "Tipik: 52% P2O5, 34% K2O",
  },
  {
    id: "mgso4_7h2o",
    name: "Magnezyum Sülfat Heptahidrat (Epsom)",
    nutrients: {
      MgO: { form: "oxide", percent: 16.2 }, // ≈9.8% Mg
      SO3: { form: "oxide", percent: 32.5 }, // ≈13.0% S
    },
    note: "Tipik: 16.2% MgO, 32.5% SO3",
  },
  {
    id: "map",
    name: "Mono Amonyum Fosfat (MAP)",
    nutrients: {
      N_NH4: { form: "elemental", percent: 12.0 },
      P2O5: { form: "oxide", percent: 61.0 }, // ≈26.6% P
    },
  },
  {
    id: "dap",
    name: "Di Amonyum Fosfat (DAP)",
    nutrients: {
      N_NH4: { form: "elemental", percent: 18.0 },
      P2O5: { form: "oxide", percent: 46.0 }, // ≈20.1% P
    },
  },
  {
    id: "k2so4",
    name: "Potasyum Sülfat (SOP, K2SO4)",
    nutrients: {
      K2O: { form: "oxide", percent: 50.0 }, // ≈41.5% K
      SO3: { form: "oxide", percent: 45.0 }, // ≈18.0% S
    },
  },
  {
    id: "kcl",
    name: "Potasyum Klorür (MOP, KCl)",
    nutrients: {
      K2O: { form: "oxide", percent: 60.0 }, // ≈49.8% K
    },
  },
  {
    id: "cacl2",
    name: "Kalsiyum Klorür (CaCl2)",
    nutrients: {
      Ca: { form: "elemental", percent: 27.0 },
    },
  },
  {
    id: "fe_edta",
    name: "Demir EDTA (Fe-EDTA)",
    nutrients: { Fe: { form: "elemental", percent: 13.0 } },
  },
  {
    id: "zn_edta",
    name: "Çinko EDTA (Zn-EDTA)",
    nutrients: { Zn: { form: "elemental", percent: 14.0 } },
  },
  {
    id: "mn_edta",
    name: "Manganez EDTA (Mn-EDTA)",
    nutrients: { Mn: { form: "elemental", percent: 13.0 } },
  },
  {
    id: "cu_edta",
    name: "Bakır EDTA (Cu-EDTA)",
    nutrients: { Cu: { form: "elemental", percent: 14.0 } },
  },
  {
    id: "b_boric",
    name: "Borik Asit (H3BO3)",
    nutrients: { B: { form: "elemental", percent: 17.5 } },
  },
  {
    id: "mo_sodium",
    name: "Sodyum Molibdat (Na2MoO4·2H2O)",
    nutrients: { Mo: { form: "elemental", percent: 39.0 } },
  },
];

// Yardımcı: oksit → elemental yüzde çevir
function toElementalPercent(key: NutrientKey, spec: NutrientSpec): { elemKey: NutrientKey; percent: number } | null {
  if (!spec || isNaN(spec.percent)) return null;
  const p = spec.percent;
  if (key === "P" || key === "K" || key === "Ca" || key === "Mg" || key === "S" || key === "Fe" || key === "Mn" || key === "Zn" || key === "Cu" || key === "B" || key === "Mo" || key === "N_NO3" || key === "N_NH4") {
    return { elemKey: key, percent: p };
  }
  switch (key) {
    case "P2O5":
      return { elemKey: "P", percent: p * OXIDE_TO_ELEMENT.P2O5_to_P };
    case "K2O":
      return { elemKey: "K", percent: p * OXIDE_TO_ELEMENT.K2O_to_K };
    case "CaO":
      return { elemKey: "Ca", percent: p * OXIDE_TO_ELEMENT.CaO_to_Ca };
    case "MgO":
      return { elemKey: "Mg", percent: p * OXIDE_TO_ELEMENT.MgO_to_Mg };
    case "SO3":
      return { elemKey: "S", percent: p * OXIDE_TO_ELEMENT.SO3_to_S };
    case "SO4":
      return { elemKey: "S", percent: p * OXIDE_TO_ELEMENT.SO4_to_S };
    default:
      return null;
  }
}

// Gübre satırı tipi
type Line = {
  id: string;
  fertilizerId: string | null;
  grams: number; // tank hacmi için toplam gram
};

// Rastgele id
const rid = () => Math.random().toString(36).slice(2, 9);

// Chip
const Chip: React.FC<{ label: string }> = ({ label }) => (
  <span className="inline-flex items-center rounded-2xl px-3 py-1 text-xs font-semibold ring-1 ring-black/10 shadow-sm">
    {label}
  </span>
);

// Sayı kutusu
const NumberInput: React.FC<{
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
}> = ({ label, value, onChange, step = 1, min = 0 }) => (
  <label className="flex flex-col gap-1 text-sm">
    <span className="text-muted-foreground">{label}</span>
    <input
      type="number"
      className="w-full rounded-2xl border border-black/10 bg-white/60 dark:bg-neutral-900/60 px-3 py-2 shadow-inner focus:outline-none focus:ring-2 focus:ring-indigo-500"
      value={Number.isFinite(value) ? value : 0}
      min={min}
      step={step}
      onChange={(e) => onChange(parseFloat(e.target.value))}
    />
  </label>
);

// Seçim kutusu
const Select: React.FC<{
  label: string;
  value: string | null;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}> = ({ label, value, onChange, options }) => (
  <label className="flex flex-col gap-1 text-sm">
    <span className="text-muted-foreground">{label}</span>
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-2xl border border-black/10 bg-white/60 dark:bg-neutral-900/60 px-3 py-2 shadow-inner focus:outline-none focus:ring-2 focus:ring-indigo-500"
    >
      <option value="" disabled>
        Seçiniz…
      </option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  </label>
);

// Özel gübre ekleme modülü
const CustomFertilizerForm: React.FC<{
  onAdd: (f: Fertilizer) => void;
}> = ({ onAdd }) => {
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<{ nkey: NutrientKey; form: OxideForm; percent: number }[]>([
    { nkey: "K2O", form: "oxide", percent: 46 },
  ]);

  const addRow = () => setRows((r) => [...r, { nkey: "K2O", form: "oxide", percent: 0 }]);
  const removeRow = (i: number) => setRows((r) => r.filter((_, idx) => idx !== i));

  const canSave = name.trim().length > 1 && rows.every((r) => Number.isFinite(r.percent) && r.percent >= 0);

  const save = () => {
    if (!canSave) return;
    const nutrients: Partial<Record<NutrientKey, NutrientSpec>> = {};
    rows.forEach((r) => {
      nutrients[r.nkey] = { form: r.form, percent: r.percent } as NutrientSpec;
    });
    onAdd({ id: rid(), name, nutrients, note });
    setName("");
    setNote("");
    setRows([{ nkey: "K2O", form: "oxide", percent: 46 }]);
  };

  return (
    <div className="rounded-3xl border border-black/10 bg-white/60 dark:bg-neutral-900/60 p-4 shadow-sm">
      <div className="flex items-center gap-2 mb-3">
        <Settings className="h-4 w-4" />
        <h3 className="font-semibold">Özel Gübre Tanımı</h3>
        <Chip label="oksit/element seçimi" />
      </div>
      <div className="grid md:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted-foreground">Gübre Adı</span>
          <input
            className="rounded-2xl border border-black/10 bg-white/80 dark:bg-neutral-900/60 px-3 py-2"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Örn: Kalsiyum Nitrat (özel lot)"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted-foreground">Not (opsiyonel)</span>
          <input
            className="rounded-2xl border border-black/10 bg-white/80 dark:bg-neutral-900/60 px-3 py-2"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Analiz sertifikası referansı vb."
          />
        </label>
      </div>

      <div className="mt-3">
        <div className="grid grid-cols-12 gap-2 text-xs font-medium text-muted-foreground mb-1">
          <div className="col-span-5">Besin</div>
          <div className="col-span-3">Form</div>
          <div className="col-span-3">% (w/w)</div>
          <div className="col-span-1"></div>
        </div>
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-12 gap-2 items-center mb-2">
            <select
              className="col-span-5 rounded-xl border border-black/10 bg-white/70 dark:bg-neutral-900/60 px-2 py-2"
              value={r.nkey}
              onChange={(e) =>
                setRows((prev) => prev.map((x, idx) => (idx === i ? { ...x, nkey: e.target.value as NutrientKey } : x)))
              }
            >
              {["N_NO3","N_NH4","P2O5","P","K2O","K","CaO","Ca","MgO","Mg","SO3","SO4","S","Fe","Mn","Zn","Cu","B","Mo"].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <select
              className="col-span-3 rounded-xl border border-black/10 bg-white/70 dark:bg-neutral-900/60 px-2 py-2"
              value={r.form}
              onChange={(e) => setRows((prev) => prev.map((x, idx) => (idx === i ? { ...x, form: e.target.value as OxideForm } : x)))}
            >
              <option value="elemental">element</option>
              <option value="oxide">oksit</option>
            </select>
            <input
              type="number"
              className="col-span-3 rounded-xl border border-black/10 bg-white/70 dark:bg-neutral-900/60 px-2 py-2"
              value={r.percent}
              min={0}
              step={0.01}
              onChange={(e) => setRows((prev) => prev.map((x, idx) => (idx === i ? { ...x, percent: parseFloat(e.target.value) } : x)))}
            />
            <button
              className="col-span-1 inline-flex items-center justify-center rounded-xl border border-black/10 px-2 py-2 hover:bg-red-50 dark:hover:bg-red-900/20"
              onClick={() => removeRow(i)}
              title="Satırı sil"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <div className="flex gap-2 mt-2">
          <button
            onClick={addRow}
            className="inline-flex items-center gap-2 rounded-2xl bg-black text-white px-3 py-2 shadow hover:shadow-md dark:bg-white dark:text-black"
          >
            <Plus className="h-4 w-4" /> Satır ekle
          </button>
          <button
            onClick={save}
            disabled={!canSave}
            className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 text-white px-3 py-2 shadow hover:shadow-md disabled:opacity-50"
          >
            <Beaker className="h-4 w-4" /> Özel Gübreden Ekle
          </button>
        </div>
      </div>
    </div>
  );
};

// Ana hesaplayıcı bileşeni
export default function App() {
  const [fertDB, setFertDB] = useState<Fertilizer[]>(STOCK_FERTILIZERS);
  const [lines, setLines] = useState<Line[]>([{ id: rid(), fertilizerId: null, grams: 0 }]);
  const [volumeL, setVolumeL] = useState<number>(1000);

  // Elemental ppm hesaplayıcı
  const totals = useMemo(() => {
    const acc: Record<NutrientKey, number> = {
      N_NO3: 0, N_NH4: 0, N_total: 0,
      P: 0, K: 0, Ca: 0, Mg: 0, S: 0,
      Fe: 0, Mn: 0, Zn: 0, Cu: 0, B: 0, Mo: 0,
      // oksit anahtarlar hesapta kullanılmıyor
      P2O5: 0, K2O: 0, CaO: 0, MgO: 0, SO3: 0, SO4: 0,
    } as any;

    for (const line of lines) {
      if (!line.fertilizerId || !Number.isFinite(line.grams) || line.grams <= 0) continue;
      const fert = fertDB.find((f) => f.id === line.fertilizerId);
      if (!fert) continue;
      // her besin için elemental % hesapla ve ppm katkısını ekle
      Object.entries(fert.nutrients).forEach(([k, spec]) => {
        if (!spec) return;
        const conv = toElementalPercent(k as NutrientKey, spec);
        if (!conv) return;
        const elemKey = conv.elemKey as NutrientKey;
        const elemPercent = conv.percent; // % w/w
        // grams * (%/100) = gram element; *1000 → mg; / Litre → ppm
        const ppm = (line.grams * (elemPercent / 100) * 1000) / Math.max(volumeL, 0.0001);
        acc[elemKey] = (acc[elemKey] || 0) + ppm;
      });
    }
    acc["N_total"] = (acc["N_NO3"] || 0) + (acc["N_NH4"] || 0);
    return acc;
  }, [lines, fertDB, volumeL]);

  const addLine = () => setLines((l) => [...l, { id: rid(), fertilizerId: null, grams: 0 }]);
  const removeLine = (id: string) => setLines((l) => (l.length > 1 ? l.filter((x) => x.id !== id) : l));
  const reset = () => {
    setLines([{ id: rid(), fertilizerId: null, grams: 0 }]);
    setVolumeL(1000);
  };

  // CSV indir
  const downloadCSV = () => {
    const headers = ["Besin","PPM"];
    const rows = NUTRIENT_ORDER.map(({ key, label }) => [label, (totals[key] || 0).toFixed(2)]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `elemental_ppm_${volumeL}L.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-neutral-50 to-neutral-200/40 dark:from-neutral-950 dark:to-neutral-900 text-neutral-900 dark:text-neutral-100">
      <div className="max-w-6xl mx-auto px-4 py-8">
        <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6">
          <div>
            <motion.h1
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.4 }}
              className="text-3xl md:text-4xl font-black tracking-tight"
            >
              Elemental PPM Hesaplayıcı <span className="opacity-60">(Pro)</span>
            </motion.h1>
            <p className="text-sm text-muted-foreground mt-1 flex items-center gap-2">
              <FlaskConical className="h-4 w-4" />
              Tank hacmine göre gübre isimlerinden saf element PPM hesabı.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <NumberInput label="Tank Hacmi (L)" value={volumeL} onChange={setVolumeL} step={1} min={1} />
            <button
              onClick={reset}
              className="h-10 mt-6 inline-flex items-center gap-2 rounded-2xl border border-black/10 bg-white/70 dark:bg-neutral-900/60 px-4 hover:shadow"
            >
              Sıfırla
            </button>
          </div>
        </header>

        {/* Girdi satırları */}
        <div className="rounded-3xl border border-black/10 bg-white/60 dark:bg-neutral-900/60 p-4 shadow-sm">
          <div className="grid grid-cols-12 gap-2 text-xs font-medium text-muted-foreground mb-1">
            <div className="col-span-6">Gübre</div>
            <div className="col-span-4">Miktar (g/tank)</div>
            <div className="col-span-2">Sil</div>
          </div>
          {lines.map((line) => (
            <div key={line.id} className="grid grid-cols-12 gap-2 items-center mb-2">
              <select
                className="col-span-6 rounded-xl border border-black/10 bg-white/70 dark:bg-neutral-900/60 px-2 py-2"
                value={line.fertilizerId ?? ""}
                onChange={(e) =>
                  setLines((prev) => prev.map((x) => (x.id === line.id ? { ...x, fertilizerId: e.target.value } : x)))
                }
              >
                <option value="" disabled>
                  Gübre seçiniz…
                </option>
                {fertDB.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                className="col-span-4 rounded-xl border border-black/10 bg-white/70 dark:bg-neutral-900/60 px-2 py-2"
                value={line.grams}
                min={0}
                step={0.01}
                onChange={(e) =>
                  setLines((prev) => prev.map((x) => (x.id === line.id ? { ...x, grams: parseFloat(e.target.value) } : x)))
                }
              />
              <button
                className="col-span-2 inline-flex items-center justify-center rounded-xl border border-black/10 px-2 py-2 hover:bg-red-50 dark:hover:bg-red-900/20"
                onClick={() => removeLine(line.id)}
                title="Satırı sil"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <div className="flex items-center gap-2 mt-3">
            <button
              onClick={addLine}
              className="inline-flex items-center gap-2 rounded-2xl bg-black text-white px-3 py-2 shadow hover:shadow-md dark:bg-white dark:text-black"
            >
              <Plus className="h-4 w-4" /> Satır Ekle
            </button>
            <span className="text-xs text-muted-foreground">PPM = (gram × yüzde × 10³) / Litre</span>
          </div>
        </div>

        {/* Sonuç paneli */}
        <section className="mt-6 grid md:grid-cols-3 gap-4">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="md:col-span-2 rounded-3xl border border-black/10 bg-white/60 dark:bg-neutral-900/60 p-4 shadow-sm"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Calculator className="h-5 w-5" />
                <h3 className="font-semibold">Elemental PPM Çıktısı</h3>
              </div>
              <button
                onClick={downloadCSV}
                className="inline-flex items-center gap-2 rounded-2xl border border-black/10 bg-white px-3 py-2 hover:shadow dark:bg-neutral-800"
                title="CSV indir"
              >
                <Download className="h-4 w-4" /> Dışa Aktar
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {NUTRIENT_ORDER.map(({ key, label }) => (
                <div key={key} className="rounded-2xl border border-black/10 bg-white/70 dark:bg-neutral-800 px-3 py-3 text-sm shadow-inner">
                  <div className="text-xs text-muted-foreground">{label}</div>
                  <div className="text-lg font-bold tabular-nums">{(totals[key] || 0).toFixed(2)} <span className="text-xs font-medium opacity-70">ppm</span></div>
                </div>
              ))}
            </div>
          </motion.div>

          <motion.aside
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="rounded-3xl border border-black/10 bg-white/60 dark:bg-neutral-900/60 p-4 shadow-sm"
          >
            <div className="flex items-center gap-2 mb-2">
              <Info className="h-4 w-4" />
              <h3 className="font-semibold">İpucu & Bilimsel Not</h3>
            </div>
            <ul className="list-disc pl-5 text-sm space-y-2 text-muted-foreground">
              <li>NO3-N ve NH4-N ayrı takip edilir; <b>Toplam N</b> bunların toplamıdır.</li>
              <li>Oksit → element dönüşümleri otomatik: P2O5→P (×0.4364), K2O→K (×0.8301), CaO→Ca (×0.7147), MgO→Mg (×0.6031), SO3→S (×0.4006), SO4→S (×0.3332).</li>
              <li>PPM hesabı: <i>ppm = (gram × (yüzde/100) × 1000) / litre</i>.</li>
              <li>Özel gübre tanımıyla etiket analizindeki oksit ya da element yüzdelerini doğrudan girebilirsiniz.</li>
            </ul>

            <div className="mt-4">
              <CustomFertilizerForm onAdd={(f) => setFertDB((db) => [...db, f])} />
            </div>
          </motion.aside>
        </section>

        {/* Alt bilgi */}
        <footer className="mt-8 text-xs text-muted-foreground flex flex-col sm:flex-row gap-2 items-start sm:items-center justify-between">
          <div>
            İleri Görüşlü Mod: Elemental hesap; marka/lot farklılıklarına göre analiz değerlerini özelleştirebilirsiniz.
          </div>
          <div className="opacity-70">v1.0 • Topraksız çilek seraları için optimize edilmiştir.</div>
        </footer>
      </div>
    </div>
  );
}
