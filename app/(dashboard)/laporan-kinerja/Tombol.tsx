"use client";
import * as XLSX from "xlsx";

export default function Tombol({ baris, nama }: { baris: Record<string, string | number>[]; nama: string }) {
  return (
    <div className="flex gap-2 print:hidden">
      <button className="btn-primary" onClick={() => window.print()}>Cetak / simpan PDF</button>
      <button className="btn-secondary" disabled={!baris.length} onClick={() => {
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(baris), "Bukti Dukung");
        XLSX.writeFile(wb, `${nama}.xlsx`);
      }}>Unduh Excel</button>
    </div>
  );
}
