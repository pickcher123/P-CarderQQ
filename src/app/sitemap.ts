import { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = 'https://p-carder.com';
  const now = new Date();

  return [
    { url: baseUrl, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${baseUrl}/wish-pack`, lastModified: now, changeFrequency: 'daily', priority: 0.95 },
    { url: `${baseUrl}/draw`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/exhibitions`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${baseUrl}/fairness`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/guide`, lastModified: now, changeFrequency: 'weekly', priority: 0.75 },
    { url: `${baseUrl}/news`, lastModified: now, changeFrequency: 'daily', priority: 0.75 },
    { url: `${baseUrl}/vip`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${baseUrl}/about`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${baseUrl}/changelog`, lastModified: now, changeFrequency: 'weekly', priority: 0.5 },
  ];
}
