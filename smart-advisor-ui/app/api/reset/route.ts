import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Removed on purpose. This route used to TRUNCATE every table (users,
 * progress, semesters...) and was only held back by a NODE_ENV check.
 * No API may ever wipe the database.
 */
export async function POST() {
    return NextResponse.json({ error: 'Not available' }, { status: 404 });
}
