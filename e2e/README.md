# Order journey test (Playwright)

One browser test of a whole Delivez Now order, the way people use the apps:

1. **Customer app**: a new customer signs up, adds a dish, adds an address and pays (test payment gateway).
2. **Partner app**: the shop accepts the order, ticks the packing checklist and marks it ready.
3. **Admin console**: a driver is assigned, and the driver assignment board shows them on the order.
4. **Rider** (through the API the rider app uses): goes to the shop and reads out the 4-digit handover code, which the shop types in.
5. **Rider and customer app**: a wrong delivery code is refused, the customer's code is accepted, and the customer sees "Delivered".

## Run it on your laptop

Start the API and the three web apps first (`pnpm dev` at the root, with `PAYMENT_GATEWAY=dummy`), then:

```
cd e2e
npm install
npx playwright install chromium
npx playwright test
```

- It uses the seeded test accounts and the seeded shop (Meghana Foods – Indiranagar). If the shop is closed, the test opens it for the run, then puts the hours and the Closed switch back.
- Sign-in codes are limited to 5 an hour per phone number, so the shop owner's and the Founder's sessions are kept in `e2e/.auth/` (git-ignored) and reused on the next run.
- Point it at other addresses with `E2E_API`, `E2E_LOCAL`, `E2E_PARTNERS` and `E2E_ADMIN`.
- When a step fails, the screenshot and trace are in `e2e/test-results/`. Open a trace with `npx playwright show-trace <file>`.

## In CI

The published **delivez-partners-frontend** repo runs this test on every push (the "Order journey in a browser" job). It fetches the API from the public **delivez-partners-backend** repo, builds it on a fresh seeded database, starts the three web apps and runs the test. When it fails, the report, screenshots and traces are attached to the run.
