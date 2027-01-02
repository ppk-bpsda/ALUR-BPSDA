import { TAHUN_OPTIONS, TAHAPAN_OPTIONS } from "@/lib/periode";
import LoginForm from "./LoginForm";

export default async function LoginPage(props: {
  searchParams: Promise<{ error?: string }>;
}) {
  const searchParams = await props.searchParams;
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-ink-950 px-4 py-10">
      <div className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(#f472b6_1px,transparent_1px),linear-gradient(90deg,#f472b6_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(circle,black,transparent_75%)]" />
      <div className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-pink-500/40 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-fuchsia-400/30 blur-3xl" />
      <div className="relative grid w-full max-w-5xl items-center gap-10 lg:grid-cols-2">
        <div className="text-center text-white lg:text-left">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="ALUR-BPSDA" width={88} height={88} className="mx-auto rounded-2xl bg-white p-2 lg:mx-0" />
          <h1 className="mt-6 text-4xl font-extrabold leading-tight tracking-tight lg:text-5xl">Sistem Administrasi Penyusunan SPJ</h1>
          <p className="mx-auto mt-4 max-w-md text-brand-200 lg:mx-0">Kelola pagu, anggaran kas, dokumen belanja, dan perjalanan dinas dalam satu alur.</p>
          <p className="mt-8 text-sm text-pink-200">Bagian Perekonomian &amp; SDA, Setda Kota Batu</p>
        </div>
        <div className="mx-auto w-full max-w-md rounded-3xl bg-white/95 p-8 shadow-[0_0_80px_-20px_#f472b6] ring-1 ring-white/40">
          <h2 className="text-2xl font-bold text-ink-900">Masuk</h2>
          <p className="mb-6 mt-1 text-sm text-slate-500">Gunakan akun Admin Anda.</p>
          {searchParams?.error && (
            <div role="alert" className="mb-5 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              {searchParams.error}
            </div>
          )}

          <LoginForm
            tahunOptions={TAHUN_OPTIONS.map((y) => ({ value: y, label: String(y) }))}
            tahapanOptions={TAHAPAN_OPTIONS.map((t) => ({ value: t.value, label: t.label }))}
          />

          <p className="mt-6 text-xs text-slate-400 leading-relaxed">
            Lupa kata sandi? Hubungi administrator sistem. Tahun Anggaran &amp; Tahapan yang dipilih
            menjadi periode aktif selama sesi ini dan dapat diganti lewat menu akun.
          </p>
        </div>
      </div>
    </div>
  );
}
