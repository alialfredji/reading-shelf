#!/usr/bin/env python3
"""Set up the reading shelf's login on mac13. Idempotent. Never prints secrets.

Adds to the existing Keycloak realm `vault` (does not change the realm itself):
  client scope `reading`, confidential client `claude-reading` (PKCE, Claude callbacks only,
  tokens scoped to the reading connector URL).
Writes, mode 600:
  secrets/reading-shelf/client_secret     paste into Claude's connector settings
  secrets/apps/reading-shelf.app.env      app settings (keeps an existing JOB_TOKEN)

Usage: CF_ACCESS_AUD=... ALLOWED_EMAILS=... python3 scripts/setup-mac13.py
"""
import json, os, secrets, subprocess
from pathlib import Path

DOCKER = '/Users/admin/.orbstack/bin/docker'
CONTAINER, CFG = 'ps-later-auth', '/tmp/kc-reading-setup.cfg'
REALM, CLIENT_ID, USERNAME = 'vault', 'claude-reading', 'ali'
RESOURCE = 'https://reading-mcp.alfredji.com/mcp'
ISSUER = f'https://later-auth.alfredji.com/realms/{REALM}'
REDIRECTS = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback',
             'http://localhost:33418/callback']  # Claude Code: --callback-port 33418
ROOT = Path('/Users/admin/dev/personal-server/secrets')


def kc(*args, payload=None, ok=(0,)):
    r = subprocess.run([DOCKER, 'exec', '-i', CONTAINER, '/opt/keycloak/bin/kcadm.sh', *args, '--config', CFG],
                       input=json.dumps(payload) if payload is not None else None, capture_output=True, text=True, timeout=60)
    if r.returncode not in ok:
        raise SystemExit(f'kcadm {" ".join(args[:2])} failed: {r.stderr.strip()[:300]}')
    return r


def get(path, *extra):
    out = kc('get', path, *extra).stdout.strip()
    return json.loads(out) if out else None


def write_secret(path, text):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    path.touch(mode=0o600, exist_ok=True)
    path.chmod(0o600)
    path.write_text(text)


def main():
    aud, emails = os.environ.get('CF_ACCESS_AUD', ''), os.environ.get('ALLOWED_EMAILS', '')
    if not aud or not emails:
        raise SystemExit(__doc__)
    login = subprocess.run([DOCKER, 'exec', CONTAINER, 'sh', '-c',
        f'/opt/keycloak/bin/kcadm.sh config credentials --config {CFG} --server http://localhost:8080 '
        '--realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD"'],
        capture_output=True, text=True, timeout=60)
    if login.returncode:
        raise SystemExit('Keycloak admin login failed')
    try:
        reconcile(aud, emails)
    finally:
        subprocess.run([DOCKER, 'exec', CONTAINER, 'rm', '-f', CFG], capture_output=True)


def reconcile(aud, emails):
    scope = {'name': 'reading', 'protocol': 'openid-connect', 'attributes': {
        'include.in.token.scope': 'true', 'display.on.consent.screen': 'true',
        'consent.screen.text': 'Read and add to your reading shelf'}}
    found = [s for s in get('client-scopes', '-r', REALM) if s['name'] == 'reading']
    if found:
        kc('update', f'client-scopes/{found[0]["id"]}', '-r', REALM, '-f', '-', payload={**found[0], **scope})
    else:
        kc('create', 'client-scopes', '-r', REALM, '-f', '-', payload=scope)
    ids = {s['name']: s['id'] for s in get('client-scopes', '-r', REALM) if s['name'] in ('basic', 'offline_access', 'reading')}

    client = {
        'clientId': CLIENT_ID, 'name': 'Reading shelf connector', 'enabled': True, 'protocol': 'openid-connect',
        'publicClient': False, 'clientAuthenticatorType': 'client-secret', 'standardFlowEnabled': True,
        'implicitFlowEnabled': False, 'directAccessGrantsEnabled': False, 'serviceAccountsEnabled': False,
        'frontchannelLogout': False, 'consentRequired': False, 'fullScopeAllowed': False,
        'redirectUris': REDIRECTS, 'webOrigins': [],
        'attributes': {'pkce.code.challenge.method': 'S256', 'use.refresh.tokens': 'true',
                       'oauth2.device.authorization.grant.enabled': 'false', 'oidc.ciba.grant.enabled': 'false',
                       'post.logout.redirect.uris': ''},
    }
    found = get('clients', '-r', REALM, '-q', f'clientId={CLIENT_ID}')
    if found:
        uuid = found[0]['id']
        kc('update', f'clients/{uuid}', '-r', REALM, '-f', '-', payload=client)
    else:
        kc('create', 'clients', '-r', REALM, '-f', '-', payload=client)
        uuid = get('clients', '-r', REALM, '-q', f'clientId={CLIENT_ID}')[0]['id']
        print('client created')

    for kind, wanted in [('default-client-scopes', {'basic', 'reading'}), ('optional-client-scopes', {'offline_access'})]:
        current = {s['name']: s['id'] for s in get(f'clients/{uuid}/{kind}', '-r', REALM)}
        for name, sid in current.items():
            if name not in wanted:
                kc('delete', f'clients/{uuid}/{kind}/{sid}', '-r', REALM)
        for name in wanted - current.keys():
            kc('update', f'clients/{uuid}/{kind}/{ids[name]}', '-r', REALM)

    mapper = {'name': 'reading-mcp-audience', 'protocol': 'openid-connect', 'protocolMapper': 'oidc-audience-mapper',
              'config': {'included.custom.audience': RESOURCE, 'access.token.claim': 'true',
                         'id.token.claim': 'false', 'introspection.token.claim': 'true'}}
    m = [x for x in get(f'clients/{uuid}/protocol-mappers/models', '-r', REALM) if x['name'] == mapper['name']]
    if m:
        kc('update', f'clients/{uuid}/protocol-mappers/models/{m[0]["id"]}', '-r', REALM, '-f', '-', payload={**m[0], **mapper})
    else:
        kc('create', f'clients/{uuid}/protocol-mappers/models', '-r', REALM, '-f', '-', payload=mapper)

    secret = get(f'clients/{uuid}/client-secret', '-r', REALM).get('value')
    if not secret:
        kc('create', f'clients/{uuid}/client-secret', '-r', REALM)
        secret = get(f'clients/{uuid}/client-secret', '-r', REALM)['value']
    write_secret(ROOT / 'reading-shelf' / 'client_secret', secret)

    users = get('users', '-r', REALM, '-q', f'username={USERNAME}', '-q', 'exact=true')
    if not users:
        raise SystemExit(f'user {USERNAME} not found in realm {REALM}')

    env_path = ROOT / 'apps' / 'reading-shelf.app.env'
    old = {}
    if env_path.exists():
        for line in env_path.read_text().splitlines():
            if '=' in line and not line.startswith('#'):
                k, v = line.split('=', 1); old[k] = v
    env = {
        'CF_ACCESS_TEAM': 'alfredji', 'CF_ACCESS_AUD': aud, 'ALLOWED_EMAILS': emails,
        'KC_ISSUER': ISSUER, 'KC_CLIENTS': CLIENT_ID, 'KC_OWNER_SUB': users[0]['id'],
        'JOB_TOKEN': old.get('JOB_TOKEN') or secrets.token_urlsafe(48),
    }
    write_secret(env_path, ''.join(f'{k}={v}\n' for k, v in env.items()))
    print('client, scope, audience mapper and app env reconciled')


if __name__ == '__main__':
    main()
