# Ski planner

A shared calendar showing who is in the ski apartment, when, and how many of the 8 beds are free.
Static page on GitHub Pages; data in Supabase.

## Run it locally

    npm install
    npm run dev     # http://localhost:8123/?k=test-key, throwaway in-memory database
    npm test

## How access works

The page and its Supabase anon key are public, but on their own they can read nothing. Tables are
closed to the public role, and each database function first checks the secret key in the family
link (`?k=...`). Only a hash of the key is stored. Never commit the key.

Anyone holding the link can view, change and delete trips. If it leaks, run `scripts/new-key.sh`
and follow its output. Everyone then needs the new link and must re-add calendar subscriptions
and home-screen icons.

## Deploy

    npx supabase login
    npx supabase db push --remote=<ref>
    npx supabase functions deploy calendar --remote=<ref> --use-api
    scripts/new-key.sh        # then run the SQL it prints
    node --env-file=.env scripts/check-live.js    # needs FAMILY_LINK=<link> in .env

Put the project URL and anon key in `js/config.js`. GitHub Pages serves the root of `main`.

## Good to know

- Beds are counted per night, so the departure day is free for the next arrivals.
- Supabase pauses free projects after about a week without use. Subscribed phones check the feed
  regularly, which should count as use; if it does pause, restore it from the Supabase dashboard.
- Family names appear in `js/occupancy.js` and in the `known_members` database constraint. The
  colours are in `css/app.css` and the header runs in `drawRoutes()` in `js/app.js`.
