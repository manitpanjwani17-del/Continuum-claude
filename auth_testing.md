# Auth-gated app testing playbook (Emergent Google Auth)

## Test User Setup (Mongo direct)
```bash
mongosh mongodb://localhost:27017/continuum_db --eval "
var uid='test-google-'+Date.now();
db.users.insertOne({
  id: uid, email: 'test.google.'+Date.now()+'@example.com',
  name: 'Test Google', picture: 'https://placehold.co/64',
  password_hash: '', demos_used: 0, created_at: new Date().toISOString(),
  google_id: 'g-'+uid
});
print('user id: '+uid);
"
```

## Backend endpoint (this app)
POST /api/auth/google/session — accepts JSON `{session_id}` from the URL fragment returned by Emergent, verifies with `https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data`, upserts user in Mongo, returns our own JWT `{token, user}` — same shape as /api/auth/login.

## Frontend flow
1. User clicks "Sign in with Google" — window.location.href redirects to `https://auth.emergentagent.com/?redirect=<encoded window.location.origin + '/auth/callback'>`.
2. Emergent returns them to `/auth/callback#session_id=<opaque>`.
3. App.js checks `location.hash.includes('session_id=')` DURING RENDER (not in useEffect) — if true, mounts `<AuthCallback/>` which reads the fragment, POSTs to `/api/auth/google/session`, saves the returned JWT to localStorage via `saveAuth()`, navigates to `/account`.
4. AuthProvider's checkAuth is skipped when `window.location.hash` includes `session_id=` (avoids race).

## Test identities
No pre-seeded Google users. Use a real Google account via the live redirect flow. For automated tests, insert a user + call the backend with a fake session_id that the test can't actually verify against Emergent — instead, hit /api/auth/signup + /api/auth/login (still supported alongside Google).
