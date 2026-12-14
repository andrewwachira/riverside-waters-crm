This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.js`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/basic-features/font-optimization) to automatically optimize and load Inter, a custom Google Font.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.

## Google Calendar

The Scheduler's site visits and filter due dates are copied to one Google calendar (never back). Visits are sent
when they are booked or changed; everything is checked by each `/api/queue-processor` call. It is off until two
environment variables are set:

- `GOOGLE_CALENDAR_ID`: the calendar's ID (Google Calendar > the calendar's settings > Integrate calendar)
- `GOOGLE_SERVICE_ACCOUNT_KEY`: the whole JSON key file of a service account, from { to }

Setup: in Google Cloud, turn on the Google Calendar API, create a service account (no roles needed) and a JSON key
for it. In Google Calendar, create a calendar and share it with the service account's email with "Make changes and see
all event details". Set the variables on Vercel (Production only), redeploy, then press "Update now" in Settings.

Don't set them for local development: the test copy would overwrite the office's calendar.
