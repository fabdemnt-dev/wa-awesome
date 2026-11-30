// Public release source (production profile). This source gate alone does not
// open reception: trialruntime and the server-side config must also permit it.
export const PUBLIC_POLICY = Object.freeze({
  "schemaVersion": 1,
  "enabled": true,
  "projectId": "wa-awesome",
  "region": "asia-northeast1",
  "origin": "https://fabdemnt-dev.github.io",
  "epochId": "public-production-20261023-v1",
  "maxRooms": 20,
  "roomTtlMillis": 86400000,
  "retentionMillis": 604800000
});
