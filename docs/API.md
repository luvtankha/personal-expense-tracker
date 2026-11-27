# Ledger API

Use a bearer JWT returned by `POST /api/auth/signup` or `POST /api/auth/login`. `POST /api/auth/logout` revokes it. `GET /api/auth/me` returns profile data.

| Method | Route | Behavior |
| --- | --- | --- |
| GET | /api/transactions | List records with zero-based pagination |
| POST | /api/transactions | Create an income or expense |
| PUT, DELETE | /api/transactions/{id} | Edit or remove an owned record |
| GET | /api/summary | Total income, expenses, balance and chart data |
| GET, PUT | /api/budgets/{YYYY-MM} | Read or set the monthly limit |
| GET | /api/transactions/export | Download the filtered records as CSV |

Use `from` and `to` as inclusive ISO dates, `type` as `INCOME` or `EXPENSE`, and `category` as a category label. Create or edit with `type`, `category`, `amount`, `date`, and optional `note`. Input amounts use INR with up to two decimal places. Output values suffixed `Minor` and summary/chart totals use integer paise. An amount of zero clears the monthly budget limit.
