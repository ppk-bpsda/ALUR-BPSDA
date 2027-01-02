"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { parseAngka } from "@/lib/anggaran/angka";
import { simpanKas } from "./actions";

type Row = { id: string; sub: string; kode: string; uraian: string; sumber: string; pagu: number; tw: number[] };
const rp = (n: number) => "Rp " + n.toLocaleString("id-ID", { maximumFractionDigits: 2 });
const kurang = (pagu: number, tw: number[]) => Math.round((pagu - tw.reduce((a, b) => a + b, 0)) * 100) / 100;
const sah = (pagu: number, tw: number[]) => pagu > 0 && tw.every((n) => n >= 0) && kurang(pagu, tw) === 0;
const NAMA = ["Triwulan I", "Triwulan II", "Triwulan III", "Triwulan IV"];
const WARNA = ["border-sky-400", "border-emerald-400", "border-amber-400", "border-rose-400"];

export default function Penyusunan({ rows, tahapan, tahun }: { rows: Row[]; tahapan: string; tahun: number }) {
  const router = useRouter();
  const [mode, setMode] = useState<"form" | "excel">("form");
  const [cari, setCari] = useState("");
  const [pilih, setPilih] = useState(rows[0]?.id ?? "");
  const [isi, setIsi] = useState<Record<string, string[]>>({});
  const [unggah, setUnggah] = useState<{ row: Row; tw: number[] }[]>([]);
  const [pesan, setPesan] = useState("");
  const [proses, mulai] = useTransition();

  const row = rows.find((r) => r.id === pilih);
  const teks = row ? isi[row.id] ?? row.tw.map((n) => (n ? n.toLocaleString("id-ID") : "")) : [];
  // Isian yang bukan angka dianggap -1 supaya tombol simpan tidak muncul.
  const nilai = teks.map((t) => (t.trim() ? parseAngka(t) ?? -1 : 0));
  const sisa = row ? kurang(row.pagu, nilai) : 0;
  const selesai = rows.filter((r) => sah(r.pagu, r.tw)).length;
  const siap = unggah.filter((u) => sah(u.row.pagu, u.tw));

  // Rekap semua belanja, termasuk isian di form yang belum disimpan.
  const totalPagu = rows.reduce((s, r) => s + r.pagu, 0);
  const totalInput = rows.reduce((s, r) => s + (isi[r.id]?.map((t) => Math.max(0, parseAngka(t) ?? 0)) ?? r.tw).reduce((a, b) => a + b, 0), 0);
  const totalKurang = Math.round((totalPagu - totalInput) * 100) / 100;

  const simpan = (items: { dpa_id: string; tw: number[] }[]) =>
    mulai(async () => {
      try {
        const h = await simpanKas(tahapan, items);
        setPesan(h.pesan);
        if (h.ok) { setUnggah([]); router.refresh(); }
      } catch {
        setPesan("Gagal menyimpan. Periksa koneksi lalu coba lagi.");
      }
    });

  function unduhTemplate() {
    const ws = XLSX.utils.aoa_to_sheet([
      ["ID (jangan diubah)", "Sub Kegiatan", "Kode Rekening", "Uraian", "Sumber Dana", "Pagu", "TW I", "TW II", "TW III", "TW IV", "Kurang Input"],
      ...rows.map((r) => [r.id, r.sub, r.kode, r.uraian, r.sumber, r.pagu, ...r.tw]),
    ]);
    rows.forEach((r, i) => { const n = i + 2; ws[`K${n}`] = { t: "n", f: `F${n}-SUM(G${n}:J${n})`, v: kurang(r.pagu, r.tw) }; });
    ws["!ref"] = `A1:K${rows.length + 1}`;
    ws["!cols"] = [12, 35, 24, 45, 16, 18, 16, 16, 16, 16, 18].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Anggaran Kas");
    XLSX.writeFile(wb, `template-anggaran-kas-${tahun}-${tahapan}.xlsx`);
  }

  async function baca(file?: File) {
    if (!file) return;
    setPesan("");
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const data = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: "" });
      const peta = new Map(rows.map((r) => [r.id, r]));
      const hasil = new Map<string, { row: Row; tw: number[] }>();
      for (const d of data) {
        const r = peta.get(String(d["ID (jangan diubah)"]));
        const tw = ["TW I", "TW II", "TW III", "TW IV"].map((k) => (d[k] === "" ? 0 : parseAngka(d[k]) ?? -1));
        if (r && tw.some((n) => n !== 0)) hasil.set(r.id, { row: r, tw });
      }
      setUnggah([...hasil.values()]);
      if (!hasil.size) setPesan("Tidak ada baris terisi yang cocok. Gunakan template untuk tahapan ini.");
    } catch {
      setPesan("File tidak bisa dibaca. Unggah file .xlsx dari template.");
    }
  }

  if (!rows.length) return <p className="card p-8 text-center text-slate-500">Belum ada pagu pada tahapan ini. Isi dulu di menu Input Anggaran.</p>;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        {([["Pagu anggaran", totalPagu, "border-brand-500 text-brand-800"], ["Input anggaran kas", totalInput, "border-cyan-500 text-cyan-800"], [totalKurang < 0 ? "Lebih input" : "Kurang input", Math.abs(totalKurang), totalKurang === 0 ? "border-emerald-500 text-emerald-700" : "border-rose-500 text-rose-700"]] as const).map(([l, v, g]) => (
          <div key={l} className={`card border-l-4 p-4 ${g}`}>
            <p className="text-sm text-slate-500">{l}</p>
            <p className="break-words text-2xl font-extrabold tabular-nums">{rp(v)}</p>
          </div>
        ))}
      </div>
      {Object.keys(isi).length > 0 && <p className="text-xs text-slate-500">Rekap termasuk isian form yang mungkin belum disimpan.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {(["form", "excel"] as const).map((m) => (
            <button key={m} onClick={() => { setMode(m); setPesan(""); }} className={mode === m ? "btn-primary" : "btn-secondary"}>{m === "form" ? "Isi manual" : "Unggah Excel"}</button>
          ))}
        </div>
        <p className="text-sm font-semibold text-violet-700">{selesai} dari {rows.length} belanja sudah sesuai pagu</p>
      </div>
      <progress value={selesai} max={rows.length} className="h-2 w-full accent-violet-600" />
      {pesan && <p role="status" className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">{pesan}</p>}

      {mode === "form" && row ? (
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="card p-3 lg:col-span-2">
            <input className="field" placeholder="Cari rekening atau sub kegiatan" value={cari} onChange={(e) => setCari(e.target.value)} />
            <ul className="mt-2 max-h-[28rem] space-y-1 overflow-y-auto">
              {rows.filter((r) => `${r.kode} ${r.uraian} ${r.sub}`.toLowerCase().includes(cari.toLowerCase())).map((r) => (
                <li key={r.id}>
                  <button onClick={() => { setPilih(r.id); setPesan(""); }} className={`w-full rounded-lg border-l-4 px-3 py-2 text-left text-sm ${r.id === pilih ? "border-violet-600 bg-violet-50" : sah(r.pagu, r.tw) ? "border-emerald-400 hover:bg-slate-50" : "border-amber-400 hover:bg-slate-50"}`}>
                    <span className="block font-medium">{r.uraian}</span>
                    <span className="block text-xs text-slate-500">{r.kode}, {rp(r.pagu)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="card space-y-4 p-5 lg:col-span-3">
            <div>
              <h2 className="font-bold">{row.uraian}</h2>
              <p className="text-xs text-slate-500">{row.sub}. {row.kode}, {row.sumber}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {([["Pagu", row.pagu, "from-indigo-600 to-blue-500"], ["Input anggaran kas", Math.round((row.pagu - sisa) * 100) / 100, "from-violet-600 to-fuchsia-500"], [sisa < 0 ? "Lebih input" : "Kurang input", Math.abs(sisa), sisa === 0 ? "from-emerald-700 to-teal-600" : "from-rose-600 to-orange-600"]] as const).map(([l, v, g]) => (
                <div key={l} className={`rounded-xl bg-gradient-to-br ${g} p-3 text-white`}>
                  <p className="text-xs">{l}</p>
                  <p className="text-lg font-bold tabular-nums break-words">{rp(v)}</p>
                </div>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {NAMA.map((n, i) => (
                <label key={n} className={`border-l-4 pl-3 ${WARNA[i]}`}>
                  <span className="field-label">{n}</span>
                  <input inputMode="decimal" className="field text-right" placeholder="0" value={teks[i]} aria-invalid={nilai[i] < 0}
                    onChange={(e) => { setPesan(""); setIsi({ ...isi, [row.id]: teks.map((t, j) => (j === i ? e.target.value : t)) }); }} />
                </label>
              ))}
            </div>
            {sah(row.pagu, nilai) ? (
              <button disabled={proses} className="btn-primary btn-lg w-full" onClick={() => simpan([{ dpa_id: row.id, tw: nilai }])}>{proses ? "Menyimpan..." : "Simpan anggaran kas"}</button>
            ) : (
              <p className="text-center text-sm text-slate-500">Tombol simpan muncul saat kurang input = 0.</p>
            )}
          </div>
        </div>
      ) : (
        <div className="card space-y-4 p-5">
          <p className="text-sm text-slate-600">Unduh template (sudah berisi daftar belanja dan pagu), isi kolom TW I sampai TW IV, lalu unggah.</p>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-accent" onClick={unduhTemplate}>Unduh template Excel</button>
            <input type="file" accept=".xlsx,.xls" className="text-sm" onChange={(e) => { baca(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          {unggah.length > 0 && (
            <>
              <div className="max-h-96 overflow-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left"><th className="p-2">Belanja</th><th className="p-2 text-right">Pagu</th><th className="p-2 text-right">Nilai input</th><th className="p-2 text-right">Kurang input</th></tr></thead>
                  <tbody>
                    {unggah.map(({ row: r, tw }) => (
                      <tr key={r.id} className={sah(r.pagu, tw) ? "bg-emerald-50" : "bg-rose-50"}>
                        <td className="p-2">{r.uraian}<span className="block text-xs text-slate-500">{r.kode}</span></td>
                        <td className="p-2 text-right">{rp(r.pagu)}</td>
                        <td className="p-2 text-right">{tw.some((n) => n < 0) ? "Tidak valid" : rp(tw.reduce((a, b) => a + b, 0))}</td>
                        <td className="p-2 text-right">{tw.some((n) => n < 0) ? "Periksa angka" : rp(kurang(r.pagu, tw))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {siap.length === unggah.length ? (
                <button disabled={proses} className="btn-primary btn-lg" onClick={() => simpan(siap.map((u) => ({ dpa_id: u.row.id, tw: u.tw })))}>{proses ? "Menyimpan..." : `Simpan ${siap.length} belanja`}</button>
              ) : (
                <p className="text-sm text-rose-700">{unggah.length - siap.length} baris belum sesuai pagu. Perbaiki di Excel lalu unggah ulang.</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
