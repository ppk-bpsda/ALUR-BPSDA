"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Ganti penugasan satu akun. Tanpa pilihan = akun operator tanpa akses data (bukan Admin). */
export async function simpanPenugasan(f: FormData) {
  const db = await createClient();
  const user_id = String(f.get("user_id"));
  const { data: { user } } = await db.auth.getUser();
  if (!user || user_id === user.id) redirect("/laporan-kinerja?galat=Akun+sendiri+tidak+bisa+dijadikan+operator");
  const baris = [
    ...f.getAll("pptk").map((v) => ({ user_id, pptk_id: String(v) })),
    ...f.getAll("sub").map((v) => ({ user_id, sub_kegiatan_id: String(v) })),
  ];
  let { error } = await db.from("operator").upsert({ user_id });
  if (!error) ({ error } = await db.from("penugasan").delete().eq("user_id", user_id));
  if (!error && baris.length) ({ error } = await db.from("penugasan").insert(baris));
  revalidatePath("/laporan-kinerja");
  redirect(`/laporan-kinerja?operator=${user_id}${error ? "&galat=Gagal+menyimpan+penugasan" : ""}`);
}
