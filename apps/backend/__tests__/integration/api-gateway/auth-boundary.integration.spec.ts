/**
 * The auth boundary, end to end.
 *
 * - Every subgraph accepts only requests the gateway signed. A request with
 *   no signature, or one signed for a client the service holds no key for,
 *   is refused before any resolver runs, whatever `user` header it carries.
 * - A passkey can only be added to the signed-in account.
 */
import crypto from 'node:crypto';
import {
  SERVICE_URLS,
  cleanDatabase,
  createUser,
  directServiceRequest,
  disconnectDatabase,
  getDbService,
  graphqlRequest,
} from '../utils';

const SUBGRAPHS = ['users', 'documents', 'knowledge', 'region'] as const;

/** A request header claiming to be an admin, as a forger would send. */
const FORGED_ADMIN = JSON.stringify({
  id: 'forged-admin',
  email: 'forged@example.com',
  roles: ['Admin'],
  department: '',
  clearance: '',
});

/** An X-HMAC-Auth for a client the services hold no key for, signed with ''. */
function unknownClientHeader(): string {
  const signature = crypto
    .createHmac('sha256', '')
    .update('post /graphql')
    .digest('base64');
  return `hmac ${JSON.stringify({
    username: 'anyone',
    algorithm: 'hmac-sha256',
    headers: '@request-target',
    signature,
  })}`;
}

async function post(
  service: (typeof SUBGRAPHS)[number],
  headers: Record<string, string>,
): Promise<number> {
  const response = await fetch(`${SERVICE_URLS[service]}/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ query: '{ __typename }' }),
  });
  return response.status;
}

describe('Auth boundary', () => {
  beforeEach(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  describe.each(SUBGRAPHS)('the %s subgraph', (service) => {
    it('refuses a request with no signature, even claiming to be an admin', async () => {
      expect(await post(service, { user: FORGED_ADMIN })).toBe(401);
    });

    it('refuses any X-HMAC-Auth it cannot verify', async () => {
      expect(
        await post(service, { 'X-HMAC-Auth': 'hmac x', user: FORGED_ADMIN }),
      ).toBe(401);
    });

    it('refuses a client it holds no key for, signed with an empty key', async () => {
      expect(
        await post(service, {
          'X-HMAC-Auth': unknownClientHeader(),
          user: FORGED_ADMIN,
        }),
      ).toBe(401);
    });

    it("accepts the gateway's signature", async () => {
      const result = await directServiceRequest<{ __typename: string }>(
        SERVICE_URLS[service],
        '{ __typename }',
      );
      expect(result.data?.__typename).toBe('Query');
    });
  });

  it('refuses to start a passkey for an account the caller is not signed in to', async () => {
    const victim = await createUser({ email: 'passkey-victim@example.com' });

    const result = await graphqlRequest(
      `mutation ($input: GeneratePasskeyRegistrationOptionsDto!) {
        generatePasskeyRegistrationOptions(input: $input) { options }
      }`,
      { input: { email: victim.email } },
    );

    expect(result.errors?.length).toBeGreaterThan(0);
    const db = await getDbService();
    const challenges = await db.webAuthnChallenge.count();
    expect(challenges).toBe(0);
  });

  it('refuses to look up a user by email for anyone but an admin', async () => {
    await createUser({ email: 'lookup-target@example.com' });

    const result = await graphqlRequest<{ findUser: unknown }>(
      `query { findUser(email: "lookup-target@example.com") { firstName } }`,
    );

    expect(result.errors?.length).toBeGreaterThan(0);
    expect(result.data?.findUser ?? null).toBeNull();
  });
});
