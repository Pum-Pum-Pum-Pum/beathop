import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { AppRoutes } from './App';
import { buildStaticHeadTags, GUIDE_PATH } from './lib/seoConfig';

export const PRERENDER_ROUTES: readonly string[] = [
  '/',
  '/compare',
  GUIDE_PATH,
  '/setup',
  '/privacy',
  '/support',
  '/app',
  '/callback',
];

export function renderRoute(url: string): { head: string; html: string } {
  const html = renderToString(
    <StaticRouter location={url}>
      <AppRoutes />
    </StaticRouter>
  );
  const head = buildStaticHeadTags(url);
  return { head, html };
}
