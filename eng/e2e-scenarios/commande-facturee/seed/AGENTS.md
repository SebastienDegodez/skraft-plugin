# Shop

Three components of one repository, built and deployed apart. None imports another's code; they
only share the contracts.

- `orders` — ASP.NET Core back end (.NET 10), takes the orders.
- `billing` — ASP.NET Core back end (.NET 10), invoices them.
- `shop-web` — React front end, calls both over HTTP.

Contracts: docs/contracts/

Each back end is layered: `src/<Name>.Domain`, `.Application` (use cases), `.Infrastructure`,
`.Api` (minimal API). Tests run with `dotnet test`: `tests/<Name>.UnitTest` and
`tests/<Name>.IntegrationTest`, the latter with Microcks on Docker for its contract. The front end keeps its feature in
`src/shop` (`application`, `infrastructure`, `ui`); tests run with `npx vitest run`.
