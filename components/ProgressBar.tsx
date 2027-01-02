"use client";

import { useEffect, useState } from "react";

/** Garis proses di atas layar selama ada permintaan ke server (pindah menu, simpan, unggah). */
export default function ProgressBar() {
  const [jumlah, setJumlah] = useState(0);
  useEffect(() => {
    const asli = window.fetch;
    window.fetch = async (input, init) => {
      const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      if (h.has("next-router-prefetch")) return asli(input, init);
      setJumlah((n) => n + 1);
      try {
        return await asli(input, init);
      } finally {
        setJumlah((n) => n - 1);
      }
    };
    return () => { window.fetch = asli; };
  }, []);
  if (!jumlah) return null;
  return <div role="progressbar" aria-label="Memproses" className="fixed inset-x-0 top-0 z-[100] h-1 animate-pulse bg-gradient-to-r from-cyan-400 via-violet-500 to-fuchsia-500 print:hidden" />;
}
