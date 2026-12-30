import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { User } from '../src/modules/users/user.model';
import { bearer, makeUser, startTestApp, tokenFor, type TestCtx } from './helpers';

let ctx: TestCtx;
let admin: string;
const search = (qs: string, token = admin) => request(ctx.app).get(`/api/v1/admin/users?${qs}`).set(bearer(token));

beforeAll(async () => {
  ctx = await startTestApp();
  admin = tokenFor(ctx, (await makeUser(ctx, { role: 'SUPER_ADMIN', twoFactorEnabled: true })).user);
  for (const [loginId, name] of [['asha.patil', 'Asha Patil'], ['asha.k', 'Asha Kulkarni'], ['bhavesh.k', 'Bhavesh Kulkarni']] as const) {
    const { user } = await makeUser(ctx, { loginId, role: 'STUDENT' });
    await User.updateOne({ _id: user._id }, { $set: { name } });
  }
});
afterAll(async () => {
  await ctx.stop();
});

describe('admin user search', () => {
  it('finds people by part of the login ID or the name, ignoring capitals', async () => {
    const ids = async (q: string) => ((await search(`q=${encodeURIComponent(q)}`)).body.items as Array<{ loginId: string }>).map((u) => u.loginId).sort();
    expect(await ids('asha')).toEqual(['asha.k', 'asha.patil']);
    expect(await ids('KULKARNI')).toEqual(['asha.k', 'bhavesh.k']); // matches the name
    expect(await ids('patil')).toEqual(['asha.patil']);
    expect(await ids('bhavesh.k')).toEqual(['bhavesh.k']);
    expect(await ids('nobody-by-this-name')).toEqual([]);
  });

  it('combines with the other filters and reports the total', async () => {
    const r = await search('q=asha&role=STUDENT&pageSize=1');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ total: 2, page: 1, pageSize: 1 });
    expect(r.body.items).toHaveLength(1);
    expect((await search('q=asha&role=TEACHER')).body.total).toBe(0);
  });

  it('treats what is typed as plain text, never as a pattern', async () => {
    for (const q of ['.*', '^asha', 'asha|bhavesh', '(', '[a-z]+', '\\']) {
      const r = await search(`q=${encodeURIComponent(q)}`);
      expect(r.status, q).toBe(200); // no server error from a broken pattern
      expect(r.body.total, q).toBe(0); // and no accidental "match everything"
    }
  });

  it('refuses an empty, over-long or object-shaped search, and anyone but a SUPER_ADMIN', async () => {
    expect((await search('q=')).status).toBe(400);
    expect((await search(`q=${'x'.repeat(101)}`)).status).toBe(400);
    expect((await search('q[$ne]=x')).status).toBe(400);
    const teacher = tokenFor(ctx, (await makeUser(ctx, { role: 'TEACHER' })).user);
    expect((await search('q=asha', teacher)).status).toBe(403);
  });
});
