import { ambilSemua } from "@/lib/anggaran/muat";
import { createClient } from "@/lib/supabase/server";
import { formatRupiah } from "@/lib/terbilang";
import { getPeriode, tahapanLabel, tahapanUpTo } from "@/lib/periode";
import Link from "next/link";
import { Plus, Upload } from "lucide-react";
import GenerateButtons from "./GenerateButtons";
import RowActions from "./RowActions";
import PengajuanFilter from "./PengajuanFilter";

export default async function PengajuanPage(props: {
  searchParams: Promise<{
    kegiatan?: string;
    sub_kegiatan?: string;
    rekening?: string;
    dari?: string;
    sampai?: string;
  }>;
}) {
  const searchParams = await props.searchParams;
  const { tahun, tahapan } = await getPeriode();
  const supabase = await createClient();
  const kegiatanFilter = searchParams.kegiatan || undefined;
  const subKegiatanFilter = searchParams.sub_kegiatan || undefined;
  const rekeningFilter = searchParams.rekening || undefined;
  const dariFilter = searchParams.dari || undefined;
  const sampaiFilter = searchParams.sampai || undefined;

  const [{ data: kegiatanList }, { data: subKegiatanList }, { data: rekeningList }] = await Promise.all([
    supabase
      .from("kegiatan")
      .select("id, nama_kegiatan")
      .eq("tahun_anggaran", tahun)
      .order("kode_kegiatan"),
    supabase
      .from("sub_kegiatan")
      .select("id, nama_sub_kegiatan, kegiatan_id")
      .eq("tahun_anggaran", tahun)
      .order("kode_sub_kegiatan"),
    ambilSemua<any>((a, b) =>
      supabase.from("rekening_belanja").select("id, jenis_belanja, sub_kegiatan_id, sub_kegiatan!inner(tahun_anggaran)")
        .eq("sub_kegiatan.tahun_anggaran", tahun).order("jenis_belanja").order("id").range(a, b)
    ).then((data) => ({ data })),
  ]);

  // Realisasi MENGAKUMULASI tahapan sebelumnya sampai dengan tahapan yang
  // sedang dipilih (Murni -> Pergeseran -> Perubahan) -- lihat
  // tahapanUpTo() di lib/periode.ts. Contoh: tahapan Murni hanya
  // menampilkan realisasi Murni; tahapan Pergeseran menampilkan
  // Murni + Pergeseran; tahapan Perubahan menampilkan ketiganya.
  const bangunQuery = () => {
  let query = supabase
    .from("pengajuan_belanja")
    .select(
      "id, nomor_bukti, metode_pembayaran, tanggal, uraian_kegiatan, jumlah_pengajuan, dpa:dpa!inner(tahun_anggaran, tahapan, rekening_id, rekening:rekening_belanja!inner(kode_rekening, sub_kegiatan_id, sub_kegiatan:sub_kegiatan!inner(kegiatan_id)))"
    )
    .eq("dpa.tahun_anggaran", tahun)
    .in("dpa.tahapan", tahapanUpTo(tahapan))
    .order("tanggal", { ascending: false })
    .order("id");
  if (kegiatanFilter) query = query.eq("dpa.rekening.sub_kegiatan.kegiatan_id", kegiatanFilter);
  if (subKegiatanFilter) query = query.eq("dpa.rekening.sub_kegiatan_id", subKegiatanFilter);
  if (rekeningFilter) query = query.eq("dpa.rekening_id", rekeningFilter);
  if (dariFilter) query = query.gte("tanggal", dariFilter);
  if (sampaiFilter) query = query.lte("tanggal", sampaiFilter);
  return query;
  };
  // semua halaman (PostgREST memotong 1000 baris) -- total & daftar harus lengkap
  const list = await ambilSemua<any>((a, b) => bangunQuery().range(a, b));

  // Setiap pengajuan yang diinput langsung dihitung sebagai realisasi.
  const nominalRealisasi = (list ?? []).reduce((s: number, row: any) => s + Number(row.jumlah_pengajuan || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-serif text-xl text-slate-900">Pengajuan Belanja</h1>
          <p className="text-sm text-slate-500">
            Tahun Anggaran {tahun}, Tahapan {tahapanLabel(tahapan)} -- dicetak jadi dokumen dari sini.
            Realisasi mengakumulasi tahapan sebelumnya sampai dengan tahapan ini (Murni {"->"} Pergeseran {"->"} Perubahan).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/pengajuan/import"
            className="flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-sm font-medium rounded-lg px-4 py-2"
          >
            <Upload className="h-4 w-4" /> Import
          </Link>
          <Link
            href="/pengajuan/baru"
            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg px-4 py-2"
          >
            <Plus className="h-4 w-4" /> Pengajuan Baru
          </Link>
        </div>
      </div>

      <PengajuanFilter
        kegiatanList={kegiatanList ?? []}
        subKegiatanList={subKegiatanList ?? []}
        rekeningList={rekeningList ?? []}
      />

      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <p className="text-sm text-slate-500">Total realisasi sesuai filter</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">Rp {formatRupiah(nominalRealisasi)}</p>
        </div>
        <p className="text-sm text-slate-500">{(list ?? []).length} pengajuan</p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm min-w-[900px]">
          <thead>
            <tr className="text-left text-xs text-slate-500 border-b border-slate-200 bg-slate-50">
              <th className="font-medium px-4 py-2.5">Tanggal</th>
              <th className="font-medium px-4 py-2.5">Kode Rekening</th>
              <th className="font-medium px-4 py-2.5">Uraian</th>
              <th className="font-medium px-4 py-2.5">Jumlah</th>
              <th className="font-medium px-4 py-2.5">Tahapan</th>
              <th className="font-medium px-4 py-2.5">Metode</th>
              <th className="font-medium px-4 py-2.5">Dokumen</th>
              <th className="font-medium px-4 py-2.5">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {(list ?? []).length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-slate-400 text-sm">
                  Belum ada pengajuan.
                </td>
              </tr>
            )}
            {(list ?? []).map((row: any) => (
              <tr key={row.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <td className="px-4 py-3 text-slate-500 text-xs">{row.tanggal}</td>
                <td className="px-4 py-3 font-mono text-xs text-slate-500">
                  {row.dpa?.rekening?.kode_rekening}
                </td>
                <td className="px-4 py-3 text-slate-700 max-w-sm truncate">{row.uraian_kegiatan}</td>
                <td className="px-4 py-3 text-slate-900 font-medium tabular-nums whitespace-nowrap">Rp {formatRupiah(row.jumlah_pengajuan)}</td>
                <td className="px-4 py-3">
                  <span className="text-[11px] font-medium rounded-full px-2 py-0.5 bg-slate-100 text-slate-600">
                    {tahapanLabel(row.dpa?.tahapan)}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`text-[11px] font-medium rounded-full px-2 py-0.5 ${
                      row.metode_pembayaran === "LS"
                        ? "bg-amber-50 text-amber-700"
                        : "bg-sky-50 text-sky-700"
                    }`}
                  >
                    {row.metode_pembayaran || "GU"}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <GenerateButtons pengajuanId={row.id} metodePembayaran={row.metode_pembayaran || "GU"} />
                </td>
                <td className="px-4 py-3">
                  <RowActions pengajuanId={row.id} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
