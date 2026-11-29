import { describe, expect, it } from 'vitest';
import { checkSeedTarget } from '@/scripts/seed-guard';

describe('seed target guard', () => {
  it('allows local databases', () => {
    expect(checkSeedTarget({ uri: 'mongodb://127.0.0.1:27017/nexushr' }).allowed).toBe(true);
    expect(checkSeedTarget({ uri: 'mongodb://localhost/nexushr' }).allowed).toBe(true);
  });

  it('refuses remote databases such as Atlas', () => {
    const result = checkSeedTarget({
      uri: 'mongodb+srv://user:pass@cluster0.abcd.mongodb.net/nexushr',
    });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/--force/);
    expect(result.reason).not.toContain('pass@'); // never echo credentials
  });

  it('refuses when NODE_ENV is production even for localhost', () => {
    expect(
      checkSeedTarget({ uri: 'mongodb://localhost/nexushr', nodeEnv: 'production' }).allowed
    ).toBe(false);
  });

  it('allows remote targets only with an explicit --force', () => {
    expect(
      checkSeedTarget({
        uri: 'mongodb+srv://cluster0.abcd.mongodb.net/staging',
        force: true,
      }).allowed
    ).toBe(true);
  });
});
