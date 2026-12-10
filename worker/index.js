// Worker del sitio «Punto de Control de Alertas Externas ESMAX» (antes Puntos Críticos Chile) en Cloudflare.
// El acceso se restringe con Cloudflare Access (solo personas autorizadas).
// - Sirve la app (assets estáticos de dist/).
// - /data/*.json: datos frescos desde la rama "datos" del repo (la actualiza GitHub Actions
//   cada 3 h). Si GitHub no responde, usa la copia incluida en el sitio.
// - /api/* y /health: se reenvían al Worker owm-proxy (tiles OpenWeatherMap y NASA FIRMS),
//   que guarda las claves como secretos.
// - /marca/esmax.png: logo ESMAX guardado en Cloudflare KV (MARCA), fuera del repositorio público.
// Fuente de datos: rama "datos" del repo (ya no se publica una copia en GitHub Pages).
const FUENTES = [
  ['github-datos', 'https://raw.githubusercontent.com/robinson21/puntos-criticos-chile/datos/'],
];
const CACHE_DATOS_S = 300;

async function datos(request, env, ctx, archivo) {
  const cache = caches.default;
  const clave = new Request(new URL('/data/' + archivo, request.url).toString());
  const enCache = await cache.match(clave);
  if (enCache) return enCache;
  for (const [nombre, base] of FUENTES) {
    try {
      const r = await fetch(base + archivo, { cf: { cacheTtl: CACHE_DATOS_S } });
      if (!r.ok) continue;
      const resp = new Response(r.body, {
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': `public, max-age=${CACHE_DATOS_S}`,
          'x-fuente-datos': nombre,
        },
      });
      ctx.waitUntil(cache.put(clave, resp.clone()));
      return resp;
    } catch { /* probar la siguiente fuente */ }
  }
  return env.ASSETS.fetch(request); // copia incluida en el último despliegue
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/data\/([a-z0-9_]+\.json)$/);
    if (m && request.method === 'GET') return datos(request, env, ctx, m[1]);
    if (url.pathname.startsWith('/api/') || url.pathname === '/health') return env.OWM_PROXY.fetch(request);
    if (url.pathname === '/marca/esmax.png') {
      const logo = env.MARCA && await env.MARCA.get('esmax.png', 'arrayBuffer');
      if (!logo) return new Response('Sin logo', { status: 404 });
      return new Response(logo, { headers: { 'content-type': 'image/png', 'cache-control': 'private, max-age=86400' } });
    }
    return env.ASSETS.fetch(request);
  },
};
