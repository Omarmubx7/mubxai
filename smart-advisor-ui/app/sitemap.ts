import { MetadataRoute } from 'next';
import { majorSlug, visibleMajors } from '@/lib/majors';
import { getContent, getMajors } from '@/lib/content-server';
import type { CalendarDoc } from '@/lib/academic-calendar';
import { isOn, type FeaturesDoc } from '@/lib/features';
import { SITE_URL } from '@/lib/seo';

const LAST_UPDATED = new Date('2026-10-30');

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const [majorList, calendar, features] = await Promise.all([
        getMajors().then(visibleMajors),
        getContent<CalendarDoc>('academic.calendar'),
        getContent<FeaturesDoc>('site.features'),
    ]);
    const publicPages: Array<{
        path: string;
        priority: number;
        changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'];
    }> = [
        { path: '', priority: 1.0, changeFrequency: 'weekly' },
        ...(isOn(features, 'gpaCalculator') ? [{ path: '/gpa-calculator', priority: 0.95, changeFrequency: 'monthly' as const }] : []),
        { path: '/courses', priority: 0.9, changeFrequency: 'monthly' },
        { path: '/majors', priority: 0.85, changeFrequency: 'monthly' },
        { path: '/resources', priority: 0.8, changeFrequency: 'weekly' },
        { path: '/how-it-works', priority: 0.7, changeFrequency: 'monthly' },
        { path: '/faq', priority: 0.7, changeFrequency: 'monthly' },
        // Listed once the admin has published semester dates.
        ...(calendar.semesters?.length && isOn(features, 'calendar') ? [{ path: '/calendar', priority: 0.7, changeFrequency: 'weekly' as const }] : []),
        { path: '/about', priority: 0.6, changeFrequency: 'monthly' },
        { path: '/ai-transparency', priority: 0.5, changeFrequency: 'monthly' },
        { path: '/for-ai', priority: 0.5, changeFrequency: 'monthly' },
        { path: '/privacy', priority: 0.3, changeFrequency: 'yearly' },
        { path: '/terms', priority: 0.3, changeFrequency: 'yearly' },
    ];

    const majorPages = majorList.map((major) => ({
        path: `/majors/${majorSlug(major.key)}`,
        priority: 0.75,
        changeFrequency: 'monthly' as const,
    }));

    return [...publicPages, ...majorPages].map((page) => ({
        url: `${SITE_URL}${page.path}`,
        lastModified: LAST_UPDATED,
        changeFrequency: page.changeFrequency,
        priority: page.priority,
    }));
}
