import { createClient } from "@/lib/supabase/server";
import { ambilSemua } from "@/lib/anggaran/muat";
import { formatRupiah } from "@/lib/terbilang";
import { getPeriode } from "@/lib/periode";
import { simpanPenugasan } from "./actions";
import Tombol from "./Tombol";

export default async function Page(props: { searchParams: Promise<{ operator?: string; periode?: string; galat?: string }> }) {
  const sp = await props.searchParams;
  const { tahun } = await getPeriode();
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  const [akun, ops, tugas, pptk, sub] = await Promise.all([
    db.from("profiles").select("id, nama, username").order("username"),
    db.from("operator").select("user_id"),
    db.from("penugasan").select("user_id, pptk_id, sub_kegiatan_id"),
    db.from("pejabat_skpd").select("id, nama").order("nama"),
    db.from("sub_kegiatan").select("id, nama_sub_kegiatan").eq("tahun_anggaran", tahun).order("nama_sub_kegiatan"),
  ]);
  if (ops.error) return <p className="card p-6">Fitur operator belum aktif. Jalankan migrasi <code>20270102000000_operator.sql</code> di Supabase.</p>;

  const admin = !ops.data.some((o) => o.user_id === user?.id);
  const id = (admin && sp.operator) || user!.id;
  const orang = akun.data?.find((a) => a.id === id);
  const nama = orang?.nama || orang?.username || "-";
  const dibatasi = ops.data.some((o) => o.user_id === id);
  const milik = (tugas.data ?? []).filter((t) => t.user_id === id);
  const kini = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  const twKini = Number(kini.slice(0, 4)) === tahun ? String(Math.ceil(Number(kini.slice(5, 7)) / 3)) : "tahunan";
  const periode = ["1", "2", "3", "4", "tahunan"].includes(sp.periode ?? "") ? sp.periode! : twKini;
  const tw = Number(periode) || 0; // 0 = tahunan
  const batas = (bulanKe: number) => new Date(Date.UTC(tahun, bulanKe, 1)).toISOString().slice(0, 10);
  const ROMAWI = ["I", "II", "III", "IV"];
  const semua = await ambilSemua<any>((a, b) =>
    db.from("pengajuan_belanja")
      .select("id, tanggal, nomor_bukti, nomor_nota_dinas, uraian_kegiatan, jumlah_pengajuan, dpa:dpa!inner(pptk_id, pptk:pejabat_skpd(nama), rekening:rekening_belanja(sub_kegiatan_id, sub_kegiatan:sub_kegiatan(nama_sub_kegiatan)))")
      .gte("tanggal", batas(tw ? (tw - 1) * 3 : 0)).lt("tanggal", batas(tw ? tw * 3 : 12))
      .order("tanggal").order("id").range(a, b));
  const data = semua.filter((p) => !dibatasi || milik.some((t) => t.pptk_id === p.dpa?.pptk_id || t.sub_kegiatan_id === p.dpa?.rekening?.sub_kegiatan_id));
  const baris = data.map((p, i) => ({
    No: i + 1,
    Tanggal: String(p.tanggal),
    "Nomor Dokumen": String(p.nomor_nota_dinas || p.nomor_bukti || "-"),
    "Uraian Pekerjaan": `Administrasi SPJ: ${p.uraian_kegiatan}`,
    "Sub Kegiatan": String(p.dpa?.rekening?.sub_kegiatan?.nama_sub_kegiatan ?? "-"),
    PPTK: String(p.dpa?.pptk?.nama ?? "-"),
    "Nilai (Rp)": Number(p.jumlah_pengajuan || 0),
  }));
  const namaPptk = (pptk.data ?? []).filter((p) => milik.some((t) => t.pptk_id === p.id)).map((p) => p.nama);
  const label = tw ? `Triwulan ${ROMAWI[tw - 1]} Tahun ${tahun}` : `Tahun ${tahun}`;
  const rekap = (tw ? [tw] : [1, 2, 3, 4]).map((q) => {
    const isi = data.filter((p) => Math.ceil(Number(String(p.tanggal).slice(5, 7)) / 3) === q);
    return { q, jumlah: isi.length, nilai: isi.reduce((n, p) => n + Number(p.jumlah_pengajuan || 0), 0) };
  });
  const kolom = ["No", "Tanggal", "Nomor Dokumen", "Uraian Pekerjaan", "Sub Kegiatan", "PPTK", "Nilai (Rp)"] as const;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <h1 className="page-title">Laporan Kinerja Operator 🌸</h1>
        <form className="flex flex-wrap gap-2">
          {admin && (
            <select name="operator" defaultValue={id} className="field !w-auto">
              {akun.data?.map((a) => <option key={a.id} value={a.id}>{a.nama || a.username}</option>)}
            </select>
          )}
          <select name="periode" defaultValue={periode} key={periode} className="field !w-auto">
            {ROMAWI.map((r, i) => <option key={r} value={i + 1}>Triwulan {r}</option>)}
            <option value="tahunan">Tahunan</option>
          </select>
          <button className="btn-secondary">Tampilkan</button>
        </form>
      </div>
      {sp.galat && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800 print:hidden">{sp.galat}</p>}
      <Tombol baris={baris} nama={`bukti-kinerja-${tahun}-${tw ? `TW${tw}` : "tahunan"}-${nama.replace(/\W+/g, "-")}`} />

      <section className="card p-5 print:border-0 print:p-0 print:shadow-none">
        <h2 className="text-center font-bold uppercase">Bukti Dukung Kinerja, {label}</h2>
        <p className="mt-3 text-sm">Nama: {nama}<br />Penugasan PPTK: {namaPptk.join(", ") || (dibatasi ? "Sub kegiatan tertentu / belum ada" : "Admin (semua data)")}<br />Jumlah dokumen: {baris.length}</p>
        <table className="mt-3 text-xs">
          <thead><tr>{["Triwulan", "Jumlah dokumen", "Nilai (Rp)"].map((k) => <th key={k} className="border p-2 text-left">{k}</th>)}</tr></thead>
          <tbody>{rekap.map((r) => <tr key={r.q}><td className="border p-2">{ROMAWI[r.q - 1]}</td><td className="border p-2 text-right">{r.jumlah}</td><td className="border p-2 text-right">{formatRupiah(r.nilai)}</td></tr>)}</tbody>
        </table>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr>{kolom.map((k) => <th key={k} className="border p-2 text-left">{k}</th>)}</tr></thead>
            <tbody>
              {baris.map((b) => <tr key={b.No}>{kolom.map((k) => <td key={k} className="border p-2 align-top">{k === "Nilai (Rp)" ? formatRupiah(b[k]) : b[k]}</td>)}</tr>)}
              {!baris.length && <tr><td colSpan={7} className="border p-4 text-center">Tidak ada dokumen pada periode ini.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="mt-10 flex justify-between text-center text-sm [break-inside:avoid]">
          <p>Mengetahui,<br />PPTK<br /><br /><br /><br />{namaPptk.length === 1 ? namaPptk[0] : "(..............................)"}</p>
          <p>Operator<br /><br /><br /><br /><br />{nama}</p>
        </div>
      </section>

      {admin && id !== user?.id && (
        <form action={simpanPenugasan} key={id} className="card space-y-3 p-5 print:hidden">
          <h2 className="font-bold">Atur penugasan {nama}</h2>
          <p className="text-sm text-slate-500">Menyimpan akan membatasi akun ini hanya pada pilihan berikut. Centang sub kegiatan untuk penugasan khusus di luar PPTK utamanya.</p>
          <input type="hidden" name="user_id" value={id} />
          <div className="grid gap-4 md:grid-cols-2">
            {([["pptk", "PPTK", (pptk.data ?? []).map((p) => [p.id, p.nama])], ["sub", "Sub kegiatan tambahan", (sub.data ?? []).map((s) => [s.id, s.nama_sub_kegiatan])]] as const).map(([n, judul, opsi]) => (
              <fieldset key={n} className="max-h-60 overflow-y-auto text-sm">
                <legend className="font-semibold">{judul}</legend>
                {opsi.map(([v, t]) => <label key={v} className="flex gap-2 py-1"><input type="checkbox" name={n} value={v} defaultChecked={milik.some((x) => x.pptk_id === v || x.sub_kegiatan_id === v)} />{t}</label>)}
              </fieldset>
            ))}
          </div>
          <button className="btn-primary">Simpan penugasan</button>
        </form>
      )}
    </div>
  );
}
