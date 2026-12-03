import { NextResponse } from 'next/server';
import { creditSummary } from '@/lib/credits';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const summary = await creditSummary();
    return NextResponse.json(summary);
  } catch (err) {
    console.error('[credits]', err);
    return NextResponse.json({ error: 'Could not load credits' }, { status: 500 });
  }
}
