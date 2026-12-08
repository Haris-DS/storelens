# Security policy

Please **do not** open a public issue for security problems.

## Reporting

Report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on this
repository. Include steps to reproduce and the affected URL or file. We aim to reply within
three business days. There is no bug bounty.

Never include real credentials, customer data or personal information in a report. If you find a
credential, tell us which service it belongs to and where you found it, not its value.

## Scope

In scope: the StoreLens web app and its API, the audit worker, and the code in this repository.

Out of scope: vulnerabilities in the third-party services we use (hosting, database, payments, AI
providers), which belong with those providers; denial of service and load testing; social
engineering; findings that need a compromised device or browser.

## Testing rules

- Test only with your own account and your own store, or a store you are allowed to test.
- Never access, change or delete other people's data. If you reach any, stop and report it.
- No load tests, mass automated scanning or anything else that degrades the service for others.
- Give us reasonable time to fix a problem before you disclose it.
