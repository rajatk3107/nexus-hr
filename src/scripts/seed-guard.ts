/**
 * The seed script wipes every collection. Only let it run against a local
 * database unless the operator explicitly passes --force.
 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'mongo', 'mongodb']);

function getHosts(uri: string): string[] {
  const withoutScheme = uri.replace(/^mongodb(\+srv)?:\/\//, '');
  const authority = withoutScheme.split('/')[0];
  const hostPart = authority.includes('@')
    ? authority.slice(authority.lastIndexOf('@') + 1)
    : authority;
  return hostPart
    .split(',')
    .map((h) => h.replace(/:\d+$/, '').toLowerCase())
    .filter(Boolean);
}

export function checkSeedTarget(options: {
  uri: string;
  nodeEnv?: string;
  force?: boolean;
}): { allowed: boolean; reason?: string } {
  if (options.force) return { allowed: true };

  if (options.nodeEnv === 'production') {
    return {
      allowed: false,
      reason:
        'Refusing to seed: NODE_ENV is "production". Seeding deletes ALL data. Re-run with --force if you are sure.',
    };
  }

  const hosts = getHosts(options.uri);
  const remote = hosts.filter((h) => !LOCAL_HOSTS.has(h));
  if (options.uri.startsWith('mongodb+srv://') || remote.length > 0) {
    return {
      allowed: false,
      reason: `Refusing to seed remote database host(s) ${remote.join(', ') || hosts.join(', ')}: seeding deletes ALL data. Re-run with --force if you are sure.`,
    };
  }

  return { allowed: true };
}
