import createQueryHooks from 'openapi-react-query';
import { createPlaygroundApiClient } from 'playground-api-client';
import { apiUrl } from './config';
import { withTimeout } from './timeout';

export function createApi(fetcher = withTimeout()) {
  const client = createPlaygroundApiClient({ baseUrl: apiUrl(), fetch: fetcher });
  return { client, ...createQueryHooks(client) };
}

export type Api = ReturnType<typeof createApi>;
