import { ambilSemua } from "@/lib/anggaran/muat";
import { createClient } from "@/lib/supabase/server";
import { formatRupiah } from "@/lib/terbilang";
import { getPeriode, tahapanLabel, tahapanUpTo } from "@/lib/periode";
import { FilePlus2, CalendarClock, Plane, BarChart3 } from "lucide-react";
import Link from "next/link";
import DashboardCharts, { type DashboardData, type Grup } from "@/components/DashboardCharts";


type GroupBy = "pptk" | "kegiatan" | "subkegiatan" | "bulan" | "triwulan";

const LAPORAN_TABS: { key: GroupBy; label: string }[] = [
  { key: "pptk", label: "Per PPTK" },
  { key: "kegiatan", label: "Per Kegiatan" },
  { key: "subkegiatan", label: "Per Sub Kegiatan" },
  { key: "bulan", label: "Per Bulan" },
  { key: "triwulan", label: "Per Triwulan" },
];

const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export default async function DashboardPage(props: { searchParams: Promise<{ laporan?: string }> }) {
  const searchParams = await props.searchParams;
  const { tahun, tahapan } = await getPeriode();
  const supabase = await createClient();

  // PERFORMA: keenam query di bawah tidak saling bergantung -> dijalankan
  // BERSAMAAN (Promise.all). Sebelumnya dijalankan satu per satu sehingga
  // waktu muat dashboard = jumlah seluruh latensi ke database.
  const bulanIni = new Date();
  const awalBulan = new Date(bulanIni.getFullYear(), bulanIni.getMonth(), 1).toISOString();

  const [
    { data: rekap },
    { data: pengajuanTerbaru },
    { count: pengajuanBulanIni },
    { data: dpaList },
    { data: realisasiList },
    kasRows,
  ] = await Promise.all([
    ambilSemua<any>((a, b) =>
      supabase.from("rekap_realisasi").select("dpa_id, pagu_anggaran, total_realisasi")
        .eq("tahun_anggaran", tahun).eq("tahapan", tahapan).order("dpa_id").range(a, b)
    ).then((data) => ({ data })),
    // Diurutkan berdasarkan tanggal transaksi/Nota Dinas terbaru, lalu created_at.
    supabase
      .from("pengajuan_belanja")
      .select(
        "id, nomor_bukti, nomor_nota_dinas, tanggal, uraian_kegiatan, jumlah_pengajuan, created_at, dpa:dpa!inner(tahun_anggaran, tahapan)"
      )
      .eq("dpa.tahun_anggaran", tahun)
      .eq("dpa.tahapan", tahapan)
      .order("tanggal", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("pengajuan_belanja")
      .select("id, dpa:dpa!inner(tahun_anggaran, tahapan)", { count: "exact", head: true })
      .eq("dpa.tahun_anggaran", tahun)
      .eq("dpa.tahapan", tahapan)
      .gte("created_at", awalBulan),
    ambilSemua<any>((a, b) =>
      supabase.from("dpa")
        .select("id, pagu_anggaran, pptk:pejabat_skpd(nama), rekening:rekening_belanja(kelompok_belanja, sumber_dana, sub_kegiatan:sub_kegiatan(nama_sub_kegiatan, kegiatan:kegiatan(nama_kegiatan)))")
        .eq("tahun_anggaran", tahun).eq("tahapan", tahapan).order("id").range(a, b)
    ).then((data) => ({ data })),
    ambilSemua<any>((a, b) =>
      supabase.from("pengajuan_belanja")
        .select("id, tanggal, jumlah_pengajuan, dpa_id, dpa:dpa!inner(tahun_anggaran, tahapan, pptk:pejabat_skpd(nama), rekening:rekening_belanja(sub_kegiatan:sub_kegiatan(nama_sub_kegiatan, kegiatan:kegiatan(nama_kegiatan))))")
        .eq("dpa.tahun_anggaran", tahun).in("dpa.tahapan", tahapanUpTo(tahapan)).order("id").range(a, b)
    ).then((data) => ({ data })),
    // Rencana anggaran kas per triwulan (opsional: tabel bisa belum ada)
    ambilSemua<any>((a, b) =>
      supabase.from("anggaran_kas").select("tw1, tw2, tw3, tw4, dpa:dpa!inner(tahun_anggaran, tahapan)")
        .eq("dpa.tahun_anggaran", tahun).eq("dpa.tahapan", tahapan).order("id").range(a, b)
    ).catch(() => null),
  ]);

  const totalPagu = (rekap ?? []).reduce((s, r: any) => s + Number(r.pagu_anggaran || 0), 0);
  const totalRealisasi = (rekap ?? []).reduce((s, r: any) => s + Number(r.total_realisasi || 0), 0);
  const totalSisa = totalPagu - totalRealisasi;


  // -----------------------------------------------------------------
  // Laporan Realisasi (per PPTK/Kegiatan/Sub Kegiatan/Bulan/Triwulan) --
  // digabung ke Dashboard supaya tidak perlu pindah menu untuk melihat
  // ringkasan sekaligus rinciannya.
  // -----------------------------------------------------------------
  const by: GroupBy = (["pptk", "kegiatan", "subkegiatan", "bulan", "triwulan"].includes(searchParams.laporan || "")
    ? searchParams.laporan
    : "pptk") as GroupBy;

  type LaporanRow = { key: string; pagu: number; realisasi: number };
  const laporanRows = new Map<string, LaporanRow>();
  function bump(key: string, field: "pagu" | "realisasi", value: number) {
    const existing = laporanRows.get(key) ?? { key, pagu: 0, realisasi: 0 };
    existing[field] += value;
    laporanRows.set(key, existing);
  }

  const SEMUA_GRUP: ("pptk" | "kegiatan" | "subkegiatan")[] = ["pptk", "kegiatan", "subkegiatan"];
  const namaGrup = (g: "pptk" | "kegiatan" | "subkegiatan", dpaRow: any) => {
    const rek: any = dpaRow?.rekening;
    return g === "pptk"
      ? dpaRow?.pptk?.nama || "-- Belum ada PPTK --"
      : g === "kegiatan"
      ? rek?.sub_kegiatan?.kegiatan?.nama_kegiatan || "-- Tidak diketahui --"
      : rek?.sub_kegiatan?.nama_sub_kegiatan || "-- Tidak diketahui --";
  };
  const bangunGrup = (g: "pptk" | "kegiatan" | "subkegiatan"): Grup[] => {
    const m = new Map<string, Grup>();
    const ambil = (k: string) => m.get(k) ?? (m.set(k, { nama: k, pagu: 0, realisasi: 0 }), m.get(k)!);
    for (const d of dpaList ?? []) ambil(namaGrup(g, d)).pagu += Number((d as any).pagu_anggaran || 0);
    for (const p of realisasiList ?? []) ambil(namaGrup(g, (p as any).dpa)).realisasi += Number((p as any).jumlah_pengajuan || 0);
    return Array.from(m.values());
  };
  const grupSemua = Object.fromEntries(SEMUA_GRUP.map((g) => [g, bangunGrup(g)])) as Record<"pptk" | "kegiatan" | "subkegiatan", Grup[]>;

  if (by === "pptk" || by === "kegiatan" || by === "subkegiatan") {
    for (const g of grupSemua[by]) laporanRows.set(g.nama, { key: g.nama, pagu: g.pagu, realisasi: g.realisasi });
  } else {
    for (const p of realisasiList ?? []) {
      const bulanKe = Math.min(11, Math.max(0, Number(String((p as any).tanggal).slice(5, 7)) - 1));
      const key = by === "bulan" ? NAMA_BULAN[bulanKe] : `Triwulan ${Math.floor(bulanKe / 3) + 1}`;
      bump(key, "realisasi", Number((p as any).jumlah_pengajuan || 0));
    }
    const urutan = by === "bulan" ? NAMA_BULAN : ["Triwulan 1", "Triwulan 2", "Triwulan 3", "Triwulan 4"];
    for (const label of urutan) {
      if (!laporanRows.has(label)) laporanRows.set(label, { key: label, pagu: 0, realisasi: 0 });
    }
  }

  const showPagu = by === "pptk" || by === "kegiatan" || by === "subkegiatan";
  let sortedLaporanRows = Array.from(laporanRows.values());
  if (showPagu) {
    sortedLaporanRows.sort((a, b) => b.realisasi - a.realisasi);
  } else {
    const urutan = by === "bulan" ? NAMA_BULAN : ["Triwulan 1", "Triwulan 2", "Triwulan 3", "Triwulan 4"];
    sortedLaporanRows.sort((a, b) => urutan.indexOf(a.key) - urutan.indexOf(b.key));
  }
  const totalLaporanPagu = sortedLaporanRows.reduce((s, r) => s + r.pagu, 0);
  const totalLaporanRealisasi = sortedLaporanRows.reduce((s, r) => s + r.realisasi, 0);

  // -----------------------------------------------------------------
  // Data untuk grafik interaktif (komponen klien DashboardCharts)
  // -----------------------------------------------------------------
  const sekarang = Date.now();
  const awalTA = new Date(tahun, 0, 1).getTime();
  const akhirTA = new Date(tahun + 1, 0, 1).getTime();
  const persenWaktu = Math.min(100, Math.max(0, ((sekarang - awalTA) / (akhirTA - awalTA)) * 100));

  const perBulan = new Array(12).fill(0) as number[];
  for (const p of realisasiList ?? []) {
    const b = Math.min(11, Math.max(0, Number(String((p as any).tanggal).slice(5, 7)) - 1));
    perBulan[b] += Number((p as any).jumlah_pengajuan || 0);
  }
  const adaKas = Array.isArray(kasRows) && kasRows.length > 0;
  const kasTw = [0, 0, 0, 0];
  for (const k of kasRows ?? []) ["tw1", "tw2", "tw3", "tw4"].forEach((c, i) => (kasTw[i] += Number((k as any)[c] || 0)));

  const kelompok = new Map<string, number>();
  const sumber = new Map<string, number>();
  for (const d of dpaList ?? []) {
    const rek: any = (d as any).rekening;
    const v = Number((d as any).pagu_anggaran || 0);
    const k1 = String(rek?.kelompok_belanja || "Belum diisi");
    const k2 = String(rek?.sumber_dana || "Belum diisi");
    kelompok.set(k1, (kelompok.get(k1) ?? 0) + v);
    sumber.set(k2, (sumber.get(k2) ?? 0) + v);
  }
  const keArray = (m: Map<string, number>) => Array.from(m, ([nama, nilai]) => ({ nama, nilai })).sort((a, b) => b.nilai - a.nilai);

  const melebihiPagu = (rekap ?? []).filter((r: any) => Number(r.total_realisasi || 0) > Number(r.pagu_anggaran || 0) + 0.005).length;
  const tanpaPptk = (dpaList ?? []).filter((d: any) => !d.pptk).length;
  const perhatian: DashboardData["perhatian"] = [];
  if (melebihiPagu > 0) perhatian.push({ tingkat: "merah", teks: `${melebihiPagu} belanja realisasinya melebihi pagu — periksa Rekap Realisasi.`, href: "/rekap" });
  if (tanpaPptk > 0) perhatian.push({ tingkat: "kuning", teks: `${tanpaPptk} belanja belum memiliki PPTK.`, href: "/rekening" });

  const dashboardData: DashboardData = {
    tahun, tahapan: tahapanLabel(tahapan), totalPagu, totalRealisasi, persenWaktu,
    bulanan: NAMA_BULAN.map((n, i) => ({ label: n.slice(0, 3), realisasi: perBulan[i] })),
    triwulan: [0, 1, 2, 3].map((i) => ({
      label: `TW ${i + 1}`,
      kas: adaKas ? kasTw[i] : null,
      realisasi: perBulan.slice(i * 3, i * 3 + 3).reduce((x, y) => x + y, 0),
    })),
    adaKas,
    grup: grupSemua,
    komposisi: { kelompok: keArray(kelompok), sumber: keArray(sumber) },
    perhatian,
  };

  const rp = (n: number) => `Rp ${formatRupiah(n)}`;
  const persen = (n: number, dari: number) => (dari > 0 ? (n / dari) * 100 : 0);
  const serapan = persen(totalRealisasi, totalPagu);
  const totalKas = kasTw.reduce((a, b) => a + b, 0);
  const kurangKas = Math.round((totalPagu - totalKas) * 100) / 100;
  const aksi = [
    { href: "/pengajuan/baru", label: "Buat pengajuan", icon: FilePlus2, warna: "from-indigo-600 to-violet-600" },
    { href: "/anggaran-kas", label: "Susun anggaran kas", icon: CalendarClock, warna: "from-cyan-700 to-blue-600" },
    { href: "/perjalanan-dinas/baru", label: "Perjalanan dinas", icon: Plane, warna: "from-fuchsia-700 to-pink-600" },
    { href: "/laporan", label: "Buka laporan", icon: BarChart3, warna: "from-emerald-700 to-teal-600" },
  ];

  return (
    <div className="space-y-6">
      <section className="grid items-center gap-6 rounded-3xl bg-gradient-to-br from-ink-950 via-ink-800 to-brand-800 p-6 text-white md:grid-cols-[auto_1fr] md:p-8">
        <div className="mx-auto grid h-44 w-44 place-items-center rounded-full shadow-[0_0_60px_-12px_#22d3ee]" style={{ background: `conic-gradient(#22d3ee ${Math.min(100, serapan)}%, rgba(255,255,255,.12) 0)` }}>
          <div className="grid h-36 w-36 place-content-center rounded-full bg-ink-900 text-center">
            <span className="text-3xl font-extrabold tabular-nums">{serapan.toFixed(1)}%</span>
            <span className="text-xs text-brand-200">terserap</span>
          </div>
        </div>
        <div>
          <h1 className="text-2xl font-bold">Dashboard anggaran {tahun}</h1>
          <p className="text-sm text-brand-200">Tahapan {tahapanLabel(tahapan)}. Waktu tahun anggaran berjalan {persenWaktu.toFixed(0)}%.</p>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[["Total pagu", rp(totalPagu)], ["Realisasi", rp(totalRealisasi)], ["Sisa anggaran", rp(totalSisa)], ["Pengajuan bulan ini", String(pengajuanBulanIni ?? 0)]].map(([l, v]) => (
              <div key={l} className="border-l-2 border-cyan-400 pl-3">
                <dt className="text-xs text-brand-200">{l}</dt>
                <dd className="break-words text-lg font-bold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <nav className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {aksi.map((a) => (
          <Link key={a.href} href={a.href} className={`flex items-center gap-3 rounded-2xl bg-gradient-to-br ${a.warna} p-4 text-sm font-semibold text-white transition-transform hover:-translate-y-0.5`}>
            <a.icon className="h-6 w-6 shrink-0" /> {a.label}
          </Link>
        ))}
      </nav>

      {Array.isArray(kasRows) && (
        <Link href="/anggaran-kas" className="card block p-5">
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span className="font-semibold">Anggaran kas tersusun {persen(totalKas, totalPagu).toFixed(1)}%</span>
            <span className={kurangKas === 0 ? "text-emerald-700" : "text-rose-700"}>{kurangKas < 0 ? "Lebih input" : "Kurang input"} {rp(Math.abs(kurangKas))}</span>
          </div>
          <progress value={totalKas} max={totalPagu || 1} className="mt-2 h-2 w-full accent-violet-600" />
        </Link>
      )}

      <DashboardCharts data={dashboardData} />

      <div className="grid items-start gap-4 xl:grid-cols-5">
        <section className="card p-5 xl:col-span-2">
          <h2 className="font-bold">Pengajuan terbaru</h2>
          {(pengajuanTerbaru ?? []).length === 0 && <p className="py-6 text-sm text-slate-500">Belum ada pengajuan. Mulai dengan tombol Buat pengajuan.</p>}
          <ul className="mt-2 divide-y divide-slate-100">
            {(pengajuanTerbaru ?? []).map((row: any) => (
              <li key={row.id} className="py-3">
                <p className="truncate text-sm font-medium">{row.uraian_kegiatan}</p>
                <div className="flex justify-between gap-2 text-xs text-slate-500">
                  <span className="truncate">{row.tanggal}, {row.nomor_nota_dinas || row.nomor_bukti || "tanpa nomor"}</span>
                  <span className="whitespace-nowrap font-semibold text-brand-700">{rp(row.jumlah_pengajuan)}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="card p-5 xl:col-span-3">
          <h2 className="font-bold">Laporan realisasi</h2>
          <div className="my-3 flex flex-wrap gap-2">
            {LAPORAN_TABS.map((t) => (
              <Link key={t.key} scroll={false} href={`/?laporan=${t.key}`} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${by === t.key ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-800"}`}>{t.label}</Link>
            ))}
          </div>
          {sortedLaporanRows.length === 0 && <p className="py-6 text-sm text-slate-500">Belum ada data untuk periode ini.</p>}
          <ul className="space-y-4">
            {sortedLaporanRows.map((r) => (
              <li key={r.key} className="text-sm">
                <div className="flex justify-between gap-3">
                  <span className="font-medium">{r.key}</span>
                  <span className="whitespace-nowrap tabular-nums">{rp(r.realisasi)}</span>
                </div>
                {showPagu && (
                  <>
                    <progress value={Math.min(r.realisasi, r.pagu)} max={r.pagu || 1} className="h-1.5 w-full accent-cyan-600" />
                    <p className="text-xs text-slate-500">{persen(r.realisasi, r.pagu).toFixed(1)}% dari {rp(r.pagu)}, sisa {rp(r.pagu - r.realisasi)}</p>
                  </>
                )}
              </li>
            ))}
          </ul>
          {sortedLaporanRows.length > 0 && (
            <p className="mt-4 border-t border-slate-200 pt-3 text-sm font-bold">Total realisasi {rp(totalLaporanRealisasi)}{showPagu && ` dari pagu ${rp(totalLaporanPagu)}`}</p>
          )}
        </section>
      </div>
    </div>
  );
}
