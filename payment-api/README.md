# Pro Tipsters Payment API

This service is intentionally separate from the existing static website.

## Deploy on Render

- Create a new **Web Service** from this repository.
- Select branch: `payment-integration`.
- Set **Root Directory** to `payment-api`.
- Runtime: Node.
- Build command: `npm install`.
- Start command: `npm start`.

## Environment variables

Add these in the new Render service's Environment page:

- `NODE_ENV=production`
- `ALLOWED_ORIGINS=https://protipsweb.onrender.com`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_ANON_KEY` (public anon/publishable key used by the admin sign-in page)

Use the Supabase project URL and the server-side **service_role secret** key. Never put the service-role key in frontend code, GitHub, or chat.

## Initial checks

- `GET /` returns service status.
- `GET /health` checks that the API process is running.
- `GET /health/database` checks access to the packages table.

No payment initiation or subscription activation endpoint is exposed yet. Those will be added only after Firebase customer authentication and Daraja callback verification are implemented and tested.