import * as z from 'zod';

export const labSettings = {
  LAB_GRAFANA_URL: z
    .url({ protocol: /^https?$/ })
    .optional()
    .describe("The address of the Grafana that holds this app's telemetry, for the lab's links"),
};
