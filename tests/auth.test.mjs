import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAuthDatabase } from '../backend/auth.mjs';
import { startServer } from '../backend/server.mjs';

test('auth: registro, login, validación de sesión y cierre de sesión', () => {
  const auth = openAuthDatabase(':memory:');
  try {
    const reg = auth.register({
      name: 'Ana Pérez',
      email: 'ANA@Example.com',
      password: 'password123',
    });
    assert.equal(reg.user.email, 'ana@example.com');
    assert.ok(reg.token);

    assert.throws(
      () => auth.register({ name: 'Otra', email: 'ana@example.com', password: 'password123' }),
      /Ya existe/
    );

    const validated = auth.validateSession(reg.token);
    assert.equal(validated?.id, reg.user.id);

    assert.throws(() => auth.login({ email: 'ana@example.com', password: 'wrongpassword' }), /incorrectos/);

    const logged = auth.login({ email: 'ana@example.com', password: 'password123' });
    assert.equal(logged.user.id, reg.user.id);

    auth.logout(logged.token);
    assert.equal(auth.validateSession(logged.token), null);
  } finally {
    auth.close();
  }
});

test('multi-tenant server: aislamiento total entre usuarios, respaldos y cabeceras PWA', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'quincena-mt-'));
  const srv = await startServer({ dataDir: dir, host: '127.0.0.1', port: 0, trustProxy: true });
  try {
    // 1. Unauthenticated request is rejected
    const unauth = await fetch(`${srv.url}/api/state`);
    assert.equal(unauth.status, 401);

    // 2. Register User A
    const regA = await fetch(`${srv.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Usuario A', email: 'a@quincena.test', password: 'secretpasswordA' }),
    });
    assert.equal(regA.status, 201);
    const dataA = await regA.json();
    assert.ok(dataA.token);
    assert.ok(regA.headers.get('set-cookie')?.includes('quincena_session='));

    // 3. User A creates an account
    const createAccA = await fetch(`${srv.url}/api/mutate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dataA.token}` },
      body: JSON.stringify({ action: 'account.create', payload: { name: 'Banco A', kind: 'corriente', opening: 5000 } }),
    });
    assert.equal(createAccA.status, 200);
    const stateA = await createAccA.json();
    assert.equal(stateA.accounts.length, 1);
    assert.equal(stateA.accounts[0].balance, 500000);

    // 4. Register User B and verify complete tenant isolation
    const regB = await fetch(`${srv.url}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Usuario B', email: 'b@quincena.test', password: 'secretpasswordB' }),
    });
    assert.equal(regB.status, 201);
    const dataB = await regB.json();

    const stateBRes = await fetch(`${srv.url}/api/state`, {
      headers: { Authorization: `Bearer ${dataB.token}` },
    });
    assert.equal(stateBRes.status, 200);
    const stateB = await stateBRes.json();
    assert.equal(stateB.accounts.length, 0);

    // Verify separate SQLite files exist
    assert.equal(existsSync(join(dir, 'tenants', `${dataA.user.id}.sqlite`)), true);
    assert.equal(existsSync(join(dir, 'tenants', `${dataB.user.id}.sqlite`)), true);

    // 5. User A backup goes into tenant-scoped backup folder
    const backupRes = await fetch(`${srv.url}/api/backup`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${dataA.token}` },
    });
    assert.equal(backupRes.status, 200);
    const backupData = await backupRes.json();
    assert.ok(backupData.path.includes(dataA.user.id));
    assert.equal(existsSync(backupData.path), true);

    // 6. Logout invalidates token
    const logoutRes = await fetch(`${srv.url}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${dataA.token}` },
    });
    assert.equal(logoutRes.status, 200);
    const meAfterLogout = await fetch(`${srv.url}/api/auth/me`, {
      headers: { Authorization: `Bearer ${dataA.token}` },
    });
    assert.equal(meAfterLogout.status, 401);

    // 7. PWA headers (manifest and sw.js from dist/)
    if (existsSync(join(process.cwd(), 'dist', 'manifest.webmanifest'))) {
      const manifestRes = await fetch(`${srv.url}/manifest.webmanifest`);
      assert.equal(manifestRes.status, 200);
      assert.ok(manifestRes.headers.get('content-type')?.includes('application/manifest+json'));

      const swRes = await fetch(`${srv.url}/sw.js`);
      assert.equal(swRes.status, 200);
      assert.equal(swRes.headers.get('cache-control'), 'no-cache');
    }
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
