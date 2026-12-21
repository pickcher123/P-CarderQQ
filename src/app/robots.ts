import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/admin',
        '/admin/',
        '/api/',
        '/draw/open',
        '/consignment-sign/',
        '/payment/',
        '/profile',
        '/collection',
        '/login',
      ],
    },
    sitemap: 'https://p-carder.com/sitemap.xml',
  };
}
