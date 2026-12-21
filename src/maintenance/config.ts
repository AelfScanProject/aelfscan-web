export const maintenanceConfig = {
  enabled: true,
  nodeLookup: true,
  nodes: {
    AELF: 'https://aelf-public-node.aelf.io',
    tDVV: 'https://tdvv-public-node.aelf.io',
  },
  retryAfterSeconds: 300,
  title: 'AelfScan is temporarily unavailable',
  description: 'We are restoring our data services. Blockchain explorer queries are temporarily unavailable.',
  caution:
    'Previously displayed data may be incomplete or out of date. Please do not rely on it to confirm current balances or transaction status.',
  status: 'Data recovery in progress',
  update: 'This page will be updated when service is restored. Thank you for your patience.',
};
