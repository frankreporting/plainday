---
publish: true
---
On the device that syncs calendars (*Settings → Plainday → Calendars → Sync calendars using this device*), downloads every calendar that's on and has a link there, and writes their events into daily notes, as far ahead as *Sync range* says. For now it runs when you run it; syncing on a schedule is coming. A calendar it couldn't sync, an event it couldn't read and lines it couldn't write also go in the error log, with a toast when they're new (see *The error log*). With no calendars, it says to add one, and nothing goes over the network. See *Calendar sync*.
