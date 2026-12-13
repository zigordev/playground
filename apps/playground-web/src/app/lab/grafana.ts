export const apps = {
  api: 'playground-api',
  web: 'playground-web',
  notifications: 'notifications-api',
} as const;

export type App = typeof apps.api | typeof apps.web;

type Source = 'prometheus' | 'loki' | 'tempo';

interface Query {
  readonly source: Source;
  readonly query: string;
}

const traceIdPattern = /^[0-9a-f]{32}$/;

function queryOf({ source, query }: Query): Record<string, unknown> {
  const datasource = { type: source, uid: source };
  switch (source) {
    case 'tempo':
      return { refId: 'A', datasource, queryType: 'traceql', query };
    case 'loki':
      return { refId: 'A', datasource, queryType: 'range', expr: query };
    case 'prometheus':
      return { refId: 'A', datasource, range: true, expr: query };
  }
}

export function exploreLink(grafana: string, query: Query): string {
  const url = new URL('/explore', grafana);
  url.searchParams.set('schemaVersion', '1');
  url.searchParams.set(
    'panes',
    JSON.stringify({
      lab: {
        datasource: query.source,
        queries: [queryOf(query)],
        range: { from: 'now-1h', to: 'now' },
      },
    })
  );
  url.searchParams.set('orgId', '1');
  return url.toString();
}

export function isTraceId(value: string | null | undefined): value is string {
  return typeof value === 'string' && traceIdPattern.test(value);
}

export function traceLink(grafana: string, traceId: string): string {
  return exploreLink(grafana, { source: 'tempo', query: traceId });
}

export function traceLogsLink(grafana: string, traceId: string): string {
  return exploreLink(grafana, {
    source: 'loki',
    query: `{service_name=~"${apps.api}|${apps.notifications}"} | trace_id="${traceId}"`,
  });
}

export function emailMetricLink(grafana: string): string {
  return exploreLink(grafana, {
    source: 'prometheus',
    query: `sum by (outcome) (increase(notifications_email_deliveries_total{producer="${apps.api}"}[1h]))`,
  });
}

export function pushMetricLink(grafana: string): string {
  return exploreLink(grafana, {
    source: 'prometheus',
    query: `sum by (outcome) (increase(notifications_push_deliveries_total{producer="${apps.api}"}[1h]))`,
  });
}

export function browserLink(grafana: string, kind: 'exception' | 'measurement'): string {
  return exploreLink(grafana, {
    source: 'loki',
    query: `{source="browser", app_name="${apps.web}", kind="${kind}"}`,
  });
}

export function dashboardLink(grafana: string, app: App): string {
  const url = new URL('/d/app', grafana);
  url.searchParams.set('var-app', app);
  return url.toString();
}
