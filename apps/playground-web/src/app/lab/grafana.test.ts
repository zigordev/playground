import { describe, expect, it } from 'vitest';
import {
  browserLink,
  dashboardLink,
  emailMetricLink,
  exploreLink,
  isTraceId,
  pushMetricLink,
  traceLink,
  traceLogsLink,
} from './grafana.ts';

const grafana = 'https://example.grafana.net';
const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';

function paneOf(link: string) {
  const url = new URL(link);
  expect(`${url.origin}${url.pathname}`).toBe(`${grafana}/explore`);
  expect(url.searchParams.get('schemaVersion')).toBe('1');
  expect(url.searchParams.get('orgId')).toBe('1');
  const panes = JSON.parse(url.searchParams.get('panes') ?? '{}');
  return panes.lab;
}

describe("the lab's links into Grafana", () => {
  it('open Explore on one data source, over the last hour', () => {
    expect(paneOf(exploreLink(grafana, { source: 'prometheus', query: 'up' }))).toEqual({
      datasource: 'prometheus',
      queries: [
        {
          refId: 'A',
          datasource: { type: 'prometheus', uid: 'prometheus' },
          range: true,
          expr: 'up',
        },
      ],
      range: { from: 'now-1h', to: 'now' },
    });
  });

  it("find a trace by its id, and the API's and the notifications service's lines on it", () => {
    expect(paneOf(traceLink(grafana, traceId)).queries).toEqual([
      {
        refId: 'A',
        datasource: { type: 'tempo', uid: 'tempo' },
        queryType: 'traceql',
        query: traceId,
      },
    ]);
    expect(paneOf(traceLogsLink(grafana, traceId)).queries[0]).toMatchObject({
      datasource: { type: 'loki', uid: 'loki' },
      expr: `{service_name=~"playground-api|notifications-api"} | trace_id="${traceId}"`,
    });
  });

  it("count the API's emails by outcome, with the metric the alert reads", () => {
    expect(paneOf(emailMetricLink(grafana)).queries[0].expr).toBe(
      'sum by (outcome) (increase(notifications_email_deliveries_total{producer="playground-api"}[1h]))'
    );
  });

  it("count the API's pushes by outcome, with the metric the alert reads", () => {
    expect(paneOf(pushMetricLink(grafana)).queries[0].expr).toBe(
      'sum by (outcome) (increase(notifications_push_deliveries_total{producer="playground-api"}[1h]))'
    );
  });

  it("read the web app's browser data by kind", () => {
    expect(paneOf(browserLink(grafana, 'exception')).queries[0].expr).toBe(
      '{source="browser", app_name="playground-web", kind="exception"}'
    );
    expect(paneOf(browserLink(grafana, 'measurement')).queries[0].expr).toBe(
      '{source="browser", app_name="playground-web", kind="measurement"}'
    );
  });

  it('open the App dashboard on one app', () => {
    expect(dashboardLink('http://grafana.localhost', 'playground-web')).toBe(
      'http://grafana.localhost/d/app?var-app=playground-web'
    );
  });

  it('take only a trace id of 32 hexadecimal digits', () => {
    expect(isTraceId(traceId)).toBe(true);
    expect(isTraceId(null)).toBe(false);
    expect(isTraceId(undefined)).toBe(false);
    expect(isTraceId('"} or {x="')).toBe(false);
    expect(isTraceId(traceId.toUpperCase())).toBe(false);
  });
});
