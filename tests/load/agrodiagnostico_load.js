import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

/**
 * AgroDiagnóstico V1 — Prueba de carga reproducible con k6
 *
 * Evalúa contra el borde real (Cloudflare CDN + Nginx + Identity + Diagnosis + Notification):
 * 1. Tráfico público y caché CDN en estáticos `/assets/*` (CF-Cache-Status: HIT) y bloqueo `/internal/*`.
 * 2. APIs síncronas autenticadas (perfil, catálogo de cultivos/problemas, historial keyset, notificaciones)
 *    hasta 100 usuarios virtuales concurrentes (40 borde/CDN + 60 API autenticada).
 * 3. Verificación de cabeceras defensivas (`no-store` en APIs privadas, `immutable` en `/assets/*`).
 *
 * Nunca hardcodear credenciales: pasar vía variables de entorno K6_TEST_EMAIL / K6_TEST_PASSWORD
 * o K6_AUTH_TOKEN.
 */

const BASE_URL = (__ENV.K6_BASE_URL || 'https://agrodiagnostico.tech').replace(/\/+$/, '');
const PROFILE = (__ENV.K6_PROFILE || 'standard').toLowerCase();

// Métricas personalizadas alineadas con docs/TESTING.md
const apiSyncDuration = new Trend('api_sync_duration', true);
const identityDuration = new Trend('api_identity_duration', true);
const diagnosisDuration = new Trend('api_diagnosis_duration', true);
const notificationDuration = new Trend('api_notification_duration', true);
const cdnAssetDuration = new Trend('cdn_asset_duration', true);
const cdnCacheHitRate = new Rate('cdn_cache_hit_rate');
const apiNoStoreRate = new Rate('api_no_store_rate');

const STAGE_PROFILES = {
  smoke: {
    edge: [
      { duration: '10s', target: 5 },
      { duration: '15s', target: 5 },
      { duration: '5s', target: 0 },
    ],
    api: [
      { duration: '10s', target: 5 },
      { duration: '15s', target: 5 },
      { duration: '5s', target: 0 },
    ],
  },
  // Pico combinado de 100 VUs concurrentes (40 borde/CDN + 60 API síncrona autenticada)
  standard: {
    edge: [
      { duration: '15s', target: 10 },
      { duration: '25s', target: 25 },
      { duration: '35s', target: 40 },
      { duration: '20s', target: 40 },
      { duration: '15s', target: 0 },
    ],
    api: [
      { duration: '15s', target: 15 },
      { duration: '25s', target: 35 },
      { duration: '35s', target: 60 },
      { duration: '20s', target: 60 },
      { duration: '15s', target: 0 },
    ],
  },
};

const selectedStages = STAGE_PROFILES[PROFILE] || STAGE_PROFILES.standard;

export const options = {
  scenarios: {
    public_edge_cdn: {
      executor: 'ramping-vus',
      exec: 'publicEdgeScenario',
      startVUs: 0,
      stages: selectedStages.edge,
      gracefulRampDown: '10s',
    },
    authenticated_api_read: {
      executor: 'ramping-vus',
      exec: 'authenticatedApiScenario',
      startVUs: 0,
      stages: selectedStages.api,
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    // Meta de docs/TESTING.md: API síncrona p95 <= 500 ms
    api_sync_duration: ['p(95)<500'],
    cdn_asset_duration: ['p(95)<300'],
    'http_req_failed': ['rate<0.01'],
    checks: ['rate>0.99'],
    api_no_store_rate: ['rate==1.0'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const status404Expected = http.expectedStatuses(404);

function headerValue(headers, targetLower) {
  if (!headers) return '';
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === targetLower) {
      return String(headers[key] || '');
    }
  }
  return '';
}

export function setup() {
  // 1. Descubrir dinámicamente el bundle JS con hash en index.html
  const homeRes = http.get(`${BASE_URL}/`, {
    tags: { endpoint: 'spa_index' },
  });
  let assetPath = null;
  if (homeRes.status === 200 && typeof homeRes.body === 'string') {
    const match = homeRes.body.match(/\/assets\/[^"'\s>]+\.js/);
    if (match) {
      assetPath = match[0];
    }
  }

  // Calentamiento único del activo estático en Cloudflare CDN antes de medir HITs
  if (assetPath) {
    http.get(`${BASE_URL}${assetPath}`, { tags: { endpoint: 'cdn_warmup' } });
  }

  // 2. Obtener token Bearer una sola vez en setup() para reutilizar en VUs sin disparar protección de login
  let token = __ENV.K6_AUTH_TOKEN || '';
  if (!token && __ENV.K6_TEST_EMAIL && __ENV.K6_TEST_PASSWORD) {
    const loginRes = http.post(
      `${BASE_URL}/api/v1/auth/login`,
      JSON.stringify({
        email: __ENV.K6_TEST_EMAIL,
        password: __ENV.K6_TEST_PASSWORD,
      }),
      {
        headers: {
          'Content-Type': 'application/json',
          Origin: BASE_URL,
          Accept: 'application/json',
        },
        tags: { endpoint: 'auth_login_setup' },
      },
    );
    if (loginRes.status === 200) {
      const parsed = loginRes.json();
      token = parsed && parsed.access_token ? String(parsed.access_token) : '';
    } else {
      throw new Error(`setup() login falló con HTTP ${loginRes.status}`);
    }
  }

  if (!token) {
    throw new Error('Se requiere K6_AUTH_TOKEN o K6_TEST_EMAIL + K6_TEST_PASSWORD para ejecutar la prueba autenticada.');
  }

  return {
    baseUrl: BASE_URL,
    assetPath,
    token,
  };
}

export function publicEdgeScenario(data) {
  group('edge_spa_and_cdn', () => {
    const spaRes = http.get(`${data.baseUrl}/`, {
      tags: { endpoint: 'spa_index' },
    });
    check(spaRes, {
      'SPA / responde 200': (r) => r.status === 200,
    });

    if (data.assetPath) {
      const assetRes = http.get(`${data.baseUrl}${data.assetPath}`, {
        tags: { endpoint: 'cdn_asset' },
      });
      cdnAssetDuration.add(assetRes.timings.duration);
      const cfStatus = headerValue(assetRes.headers, 'cf-cache-status').toUpperCase();
      const cacheControl = headerValue(assetRes.headers, 'cache-control').toLowerCase();
      if (cfStatus) {
        cdnCacheHitRate.add(cfStatus === 'HIT');
      }
      check(assetRes, {
        'Asset /assets/* responde 200': (r) => r.status === 200,
        'Asset /assets/* declara immutable': () => cacheControl.includes('immutable'),
      });
    }

    const provRes = http.get(`${data.baseUrl}/api/v1/auth/providers`, {
      headers: { Accept: 'application/json' },
      tags: { endpoint: 'auth_providers' },
    });
    apiSyncDuration.add(provRes.timings.duration);
    identityDuration.add(provRes.timings.duration);
    const provCc = headerValue(provRes.headers, 'cache-control').toLowerCase();
    apiNoStoreRate.add(provCc.includes('no-store'));
    check(provRes, {
      'GET /api/v1/auth/providers responde 200': (r) => r.status === 200,
      'GET /api/v1/auth/providers no se cachea (no-store)': () => provCc.includes('no-store'),
    });

    // Guardia de seguridad de borde: rutas internas jamás se exponen
    const internalRes = http.get(`${data.baseUrl}/internal/diagnoses`, {
      responseCallback: status404Expected,
      tags: { endpoint: 'edge_block_internal' },
    });
    check(internalRes, {
      'GET /internal/* bloqueado con 404 en borde': (r) => r.status === 404,
    });
  });

  sleep(0.6);
}

export function authenticatedApiScenario(data) {
  const authHeaders = {
    Authorization: `Bearer ${data.token}`,
    Accept: 'application/json',
  };

  group('sync_business_apis', () => {
    // 1. Identity: perfil del usuario autenticado
    const profRes = http.get(`${data.baseUrl}/api/v1/profile`, {
      headers: authHeaders,
      tags: { endpoint: 'profile' },
    });
    apiSyncDuration.add(profRes.timings.duration);
    identityDuration.add(profRes.timings.duration);
    apiNoStoreRate.add(headerValue(profRes.headers, 'cache-control').toLowerCase().includes('no-store'));
    check(profRes, {
      'GET /api/v1/profile responde 200': (r) => r.status === 200,
    });

    // 2. Diagnosis: catálogo de cultivos y problemas soportados
    const cropsRes = http.get(`${data.baseUrl}/api/v1/crops`, {
      headers: authHeaders,
      tags: { endpoint: 'crops' },
    });
    apiSyncDuration.add(cropsRes.timings.duration);
    diagnosisDuration.add(cropsRes.timings.duration);
    apiNoStoreRate.add(headerValue(cropsRes.headers, 'cache-control').toLowerCase().includes('no-store'));
    check(cropsRes, {
      'GET /api/v1/crops responde 200': (r) => r.status === 200,
    });

    const probsRes = http.get(`${data.baseUrl}/api/v1/crops/POTATO/problems`, {
      headers: authHeaders,
      tags: { endpoint: 'crop_problems' },
    });
    apiSyncDuration.add(probsRes.timings.duration);
    diagnosisDuration.add(probsRes.timings.duration);
    check(probsRes, {
      'GET /api/v1/crops/POTATO/problems responde 200': (r) => r.status === 200,
    });

    // 3. Diagnosis: historial paginado por cursor HMAC
    const histRes = http.get(`${data.baseUrl}/api/v1/diagnoses?limit=20`, {
      headers: authHeaders,
      tags: { endpoint: 'diagnoses_history' },
    });
    apiSyncDuration.add(histRes.timings.duration);
    diagnosisDuration.add(histRes.timings.duration);
    apiNoStoreRate.add(headerValue(histRes.headers, 'cache-control').toLowerCase().includes('no-store'));
    check(histRes, {
      'GET /api/v1/diagnoses responde 200': (r) => r.status === 200,
    });

    // 4. Notification: bandeja de avisos + contador no leídos
    const notifRes = http.get(`${data.baseUrl}/api/v1/notifications?limit=20`, {
      headers: authHeaders,
      tags: { endpoint: 'notifications' },
    });
    apiSyncDuration.add(notifRes.timings.duration);
    notificationDuration.add(notifRes.timings.duration);
    apiNoStoreRate.add(headerValue(notifRes.headers, 'cache-control').toLowerCase().includes('no-store'));
    check(notifRes, {
      'GET /api/v1/notifications responde 200': (r) => r.status === 200,
    });

    const unreadRes = http.get(`${data.baseUrl}/api/v1/notifications/unread-count`, {
      headers: authHeaders,
      tags: { endpoint: 'notifications_unread' },
    });
    apiSyncDuration.add(unreadRes.timings.duration);
    notificationDuration.add(unreadRes.timings.duration);
    check(unreadRes, {
      'GET /api/v1/notifications/unread-count responde 200': (r) => r.status === 200,
    });

    // 5. Seguridad bajo carga: recurso inexistente devuelve 404 genérico
    const missingRes = http.get(`${data.baseUrl}/api/v1/diagnoses/00000000-0000-4000-8000-000000000000`, {
      headers: authHeaders,
      responseCallback: status404Expected,
      tags: { endpoint: 'diagnoses_not_found_404' },
    });
    check(missingRes, {
      'GET diagnóstico inexistente responde 404 genérico': (r) => r.status === 404,
    });
  });

  sleep(0.8);
}

export function handleSummary(summary) {
  const out = {
    stdout: formatConsoleSummary(summary),
  };
  if (__ENV.K6_SUMMARY_OUT) {
    const sanitized = JSON.parse(JSON.stringify(summary));
    if (sanitized && sanitized.setup_data && sanitized.setup_data.token) {
      sanitized.setup_data.token = '[REDACTED]';
    }
    out[__ENV.K6_SUMMARY_OUT] = JSON.stringify(sanitized, null, 2) + '\n';
  }
  return out;
}

function fmt(val) {
  return typeof val === 'number' && Number.isFinite(val) ? `${val.toFixed(2)} ms` : 'n/a';
}

function formatConsoleSummary(summary) {
  const m = summary.metrics || {};
  const reqs = m.http_reqs ? m.http_reqs.values.count : 0;
  const rps = m.http_reqs ? m.http_reqs.values.rate.toFixed(2) : '0';
  const checksRate = m.checks ? (m.checks.values.rate * 100).toFixed(2) : '0';
  const lines = [
    '\n================ AGRODIAGNOSTICO V1 — K6 LOAD SUMMARY ================',
    `Base URL             : ${BASE_URL}`,
    `Profile              : ${PROFILE}`,
    `Total HTTP Requests  : ${reqs} (${rps} req/s)`,
    `Checks Passed        : ${checksRate}%`,
    `API Sync (p50/p95/p99): ${fmt(m.api_sync_duration?.values?.med)} / ${fmt(m.api_sync_duration?.values?.['p(95)'])} / ${fmt(m.api_sync_duration?.values?.['p(99)'])}`,
    `  - Identity         : p50=${fmt(m.api_identity_duration?.values?.med)}, p95=${fmt(m.api_identity_duration?.values?.['p(95)'])}`,
    `  - Diagnosis        : p50=${fmt(m.api_diagnosis_duration?.values?.med)}, p95=${fmt(m.api_diagnosis_duration?.values?.['p(95)'])}`,
    `  - Notification     : p50=${fmt(m.api_notification_duration?.values?.med)}, p95=${fmt(m.api_notification_duration?.values?.['p(95)'])}`,
    `CDN Asset /assets/*  : p50=${fmt(m.cdn_asset_duration?.values?.med)}, p95=${fmt(m.cdn_asset_duration?.values?.['p(95)'])}`,
    `CDN CF-Cache HIT     : ${m.cdn_cache_hit_rate ? (m.cdn_cache_hit_rate.values.rate * 100).toFixed(2) + '%' : 'n/a (local)'}`,
    `API Cache no-store   : ${m.api_no_store_rate ? (m.api_no_store_rate.values.rate * 100).toFixed(2) + '%' : 'n/a'}`,
    '======================================================================\n',
  ];
  return lines.join('\n');
}
