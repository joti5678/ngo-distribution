import { NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';

export async function GET() {
  try {
    const supabase = getGdtAdminSupabase();
    const { data } = await supabase
      .from('app_settings')
      .select('settings')
      .eq('id', 'login_page_design')
      .maybeSingle();

    return NextResponse.json(
      { ok: true, settings: data?.settings || null },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch {
    return NextResponse.json(
      { ok: true, settings: null },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}