import { NextResponse } from 'next/server';
import { registrySummary } from '@/lib/skills/registry';

export const runtime = 'nodejs';

// Skill registry introspection — powers /api/skills for clients that want to
// discover the app's document skills and their capabilities.

export async function GET() {
  try {
    return NextResponse.json(registrySummary(), {
      headers: { 'Cache-Control': 'public, max-age=3600' },
    });
  } catch (err) {
    console.error('[skills:list]', err);
    return NextResponse.json({ error: 'Could not load the skill registry' }, { status: 500 });
  }
}
