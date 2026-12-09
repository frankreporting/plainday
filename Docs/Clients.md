---
publish: true
---
A client is a note tagged `client` in one of your client folders (*Settings → Plainday → Folders → Clients*). The folders can hold notes that aren't clients, such as your people and organizations: the tag says which are. *New client* makes one. A project's `client` links the note for whoever the work is for, and its `bill_to` the one that pays, when that's someone else. The demo's Kestrel Outfitters 2026 has `client: "[[Kestrel Outfitters]]"`, and its client note holds:

```yaml
tags:
  - client
client_code: KES
address:
  - 40 Trailhead Road
  - Pinecrest, ST 00000
```

- **The note needs nothing in it,** only the tag and the folder. *Invoice* helps with the rest: it asks who a project bills when nothing says, makes a client that's named but isn't a note yet, and offers to tag or move in a note it bills that isn't a client yet (see *Who it bills* under *Invoices → Making one*). Plainday reads no client note outside the client folders.
- **What an invoice reads from it,** all optional:
	- `billing_name`: the name on the invoice, when it isn't the note's name (the demo's Friends of Pinecrest Library);
	- `address`: a list, a line each;
	- `client_code`: the letters after an invoice's number (`1001-KES`). *Invoice* asks for it the first time and saves it here. It isn't named `code`, so Obsidian doesn't suggest values from other notes' `code`.
- **Which note an invoice bills,** the project's or a parent's: see *Invoices → Making one*.
- **The demo's client folders** are `Reference/Entities` and `Reference/People`. Its three organizations are tagged `client`; its two people, contacts at them, aren't. Each folder has its own template: `Config/Templates/Client Organization.md` (`email`, `phone`, `website`) and `Client Person.md` (`email`, `phone`, `role`).

A line to check CI; this PR is never merged.
