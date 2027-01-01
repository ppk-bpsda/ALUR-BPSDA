import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getPeriode, TAHAPAN_OPTIONS } from "@/lib/periode";
import { ambilSemua } from "@/lib/anggaran/muat";
import { bagiRataKas, salinKasDariTahapan } from "./actions";
import Penyusunan from "./Penyusunan";

export default async function AnggaranKasPage(props: { searchParams: Promise<{ ok?: string; tahapan?: string }> }) {
  const sp = await props.searchParams;
  const periode = await getPeriode();
  const { tahun } = periode;
  const tahapan = TAHAPAN_OPTIONS.find((t) => t.value === sp.tahapan)?.value ?? periode.tahapan;
  const supabase = await createClient();

  let rows: any[] = [];
  let tabelBelumAda = false;
  try {
    rows = await ambilSemua<any>((a, b) =>
      supabase.from("dpa")
        .select("id, pagu_anggaran, kas:anggaran_kas(tw1, tw2, tw3, tw4), rekening:rekening_belanja(kode_rekening, jenis_belanja, sumber_dana, sub_kegiatan:sub_kegiatan(kode_sub_kegiatan, nama_sub_kegiatan))")
        .eq("tahun_anggaran", tahun).eq("tahapan", tahapan).order("id").range(a, b)
    );
  } catch (e: any) {
    if (/anggaran_kas/.test(e?.message || "")) tabelBelumAda = true; else throw e;
  }
  rows = rows
    .map((r) => ({ ...r, kas: Array.isArray(r.kas) ? r.kas[0] ?? null : r.kas }))
    .sort((a, b) => `${a.rekening?.sub_kegiatan?.kode_sub_kegiatan}${a.rekening?.kode_rekening}`.localeCompare(`${b.rekening?.sub_kegiatan?.kode_sub_kegiatan}${b.rekening?.kode_rekening}`));

  const data = rows.map((r) => ({
    id: r.id as string,
    sub: String(r.rekening?.sub_kegiatan?.nama_sub_kegiatan ?? ""),
    kode: String(r.rekening?.kode_rekening ?? ""),
    uraian: String(r.rekening?.jenis_belanja ?? ""),
    sumber: String(r.rekening?.sumber_dana ?? ""),
    pagu: Number(r.pagu_anggaran || 0),
    tw: [1, 2, 3, 4].map((i) => Number(r.kas?.[`tw${i}`] || 0)),
  }));

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-br from-indigo-700 via-violet-600 to-fuchsia-600 p-6 text-white">
        <h1 className="text-2xl font-bold">Anggaran Kas {tahun}</h1>
        <p className="mt-1 text-sm text-white/85">Susun rencana kas per triwulan sampai totalnya sama dengan pagu.</p>
        <nav className="mt-4 flex flex-wrap gap-2">
          {TAHAPAN_OPTIONS.map((t) => (
            <Link key={t.value} href={`/anggaran-kas?tahapan=${t.value}`} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${t.value === tahapan ? "bg-white text-violet-800" : "bg-white/15 hover:bg-white/25"}`}>{t.label}</Link>
          ))}
        </nav>
      </div>

      {sp.ok && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {tabelBelumAda ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">Tabel <code>anggaran_kas</code> belum ada. Jalankan migrasi <code>20260806000000_anggaran_kas.sql</code> di Supabase.</p>
      ) : (
        <>
          {tahapan === periode.tahapan && (
            <div className="flex flex-wrap gap-3">
              <form action={bagiRataKas}><button className="btn-secondary">Isi merata yang masih kosong</button></form>
              <form action={salinKasDariTahapan} className="flex gap-2">
                <select name="dari_tahapan" className="field !w-auto">
                  {TAHAPAN_OPTIONS.filter((t) => t.value !== tahapan).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <button className="btn-secondary">Salin kas dari tahapan ini</button>
              </form>
            </div>
          )}
          <Penyusunan key={tahapan} rows={data} tahapan={tahapan} tahun={tahun} />
        </>
      )}
    </div>
  );
}
