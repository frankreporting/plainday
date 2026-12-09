---
publish: true
---
On a project note, makes a draft invoice from its unbilled time through a date you pick. On a flat-fee project, which can't be invoiced yet, it asks when the fee was earned and sets `earned` on its note, so the time report counts it (see *Making one*). On an invoice note, rebuilds it, checks it for changes, or marks it sent, paid or canceled. It never invoices an archived project, rebuilds or checks its invoices, or sets its `earned`: it says the project is archived. See *Invoices*.
