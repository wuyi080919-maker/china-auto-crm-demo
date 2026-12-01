# China Auto Export CRM Pages

GitHub Pages browser edition of the China Auto Export CRM. It contains fictional sample customers only and does not connect to the Mac CRM server or its database.

The complete Mac-local application source is kept separately in [`mac-local/`](mac-local/README.md). The Pages app remains at the repository root and is published as before.

Pages is a public website, and the demo login is not a security boundary. The CRM app stores imported and edited customer data in the current browser's local storage; it does not send that data to GitHub. Use **Settings → Export mobile data package** before leaving Pages, then import that package into the Mac CRM to hand off changes. Import replaces the current browser data; the browser can also clear local storage. Keep the exported package somewhere safe and do not commit it to this repository.

The Mac-only database restore, scheduled desktop backups, and server-side Excel import/export are not available in this static Pages edition. Do not commit customer databases or `.crmdata` packages to this repository.

This repository contains program files only. It does not contain the private Mac database, backups, login key, or customer data.
