# Ledger · Personal Expense Tracker

Ledger tracks income, expenses, and monthly spending limits in INR. The React and Tailwind dashboard displays a transaction history, income and expenditure totals, a monthly bar chart, and a category pie chart. Users can filter by date, category, or type, export results as CSV, and switch between light and dark themes.

## Run locally

Use Java 21, Maven 3.9+, Node.js 24, and MongoDB. Set `MONGODB_URI` in the backend process if your database uses a different URI than `mongodb://127.0.0.1:27017/personal_ledger`.

```sh
cd server
mvn spring-boot:run
```

```sh
cd client
npm ci
npm run dev
```

Open the Vite URL and register an account. The Java backend uses Spring Data MongoDB, the Java data-access layer for MongoDB. It stores currency as integer paise and scopes every transaction, budget, report, and export to the signed-in user. JWT sessions can be revoked on logout.

## Deployment

- **Backend**. Deploy the [Render Blueprint](render.yaml) with a MongoDB Atlas URI, backend JWT secret, and the exact frontend origin. Atlas must allow the Render service's outbound addresses.
- **Frontend**. Import the repository in Vercel with `client` as the root. Set `VITE_API_BASE` to the HTTPS backend origin, without `/api`. Set the deployed Vercel origin in the backend's `APP_ORIGIN` and redeploy the backend.
- A single Docker service can also serve the compiled frontend and API together. Set the Render profile, MongoDB URI, and JWT signing secret.

## Verification and walkthrough

`TEST_MONGO_URI` enables the Maven integration suite. From `client`, install Playwright Chromium, Firefox, and WebKit, then run `npm run test:e2e` after packaging the Java backend. The browser tests exercise authentication, transaction changes, budgets, filters, charts, persistence, and CSV export.

[Dashboard screenshot](docs/dashboard.jpg) · [Short walkthrough](docs/ledger-walkthrough.webm) · [API overview](docs/API.md)
