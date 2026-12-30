import { NextResponse } from 'next/server';
import { getCatalogTree } from '@/shared/api/serverCatalogTree';

export const dynamic = 'force-dynamic';

export async function GET() {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    return NextResponse.json(await getCatalogTree(), { headers });
  } catch {
    return NextResponse.json(
      { error: 'Каталог временно недоступен' },
      { status: 503, headers },
    );
  }
}
