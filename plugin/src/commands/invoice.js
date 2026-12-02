import { ButtonComponent, FuzzySuggestModal, getFrontMatterInfo, Modal, moment, Notice, parseYaml, Platform, Setting, TextComponent } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { FuzzyMatch, TFile } from "obsidian" */
/** @import { Fold, FoldInfo, FoldView, MomentFn } from "../host.js" */
/** @import TimeReport from "./timeReport.js" */
/** @import { Entry, HeaderFreeze, Model, Money, ReportIndex } from "./timeReport.js" */
/** @import Billing from "../shared/billing.js" */
/** @import { BilledChange, BilledRow, BillingEntry, HeldBack, InvoiceChange, InvoiceLine, Selection } from "../shared/billing.js" */
/** @import Settings from "../shared/settings.js" */
/**
 * An invoice note as Billing reads it (Billing's `Invoice`, the name of this class here).
 * @typedef {import("../shared/billing.js").Invoice} InvoiceNote
 *
 * Your details from Settings → Plainday → Invoices.
 * @typedef {ReturnType<Settings["get"]>["invoices"]} InvoiceSettings
 *
 * Who an invoice bills (readBillTo): the note, its name, its code ("" when not set yet), billing name
 * and address, and the nearest `client` (`path` null when it isn't a note); or `error`, why it can't be
 * told, with `need` saying what would tell it (OBS-369): "client" when nothing names one, "note" when
 * what's named isn't a note. `key` and `on` say which property named it, on which note, and `target` the
 * name it links. `outside` marks a billed note outside the client folders, whose properties aren't read.
 * @typedef {{ path: string | null, written: string }} Client
 * @typedef {{
 *   path?: string, name?: string, code?: string, billingName?: string, address?: string[], client?: Client | null, error?: string,
 *   need?: "client" | "note", key?: "bill_to" | "client", on?: string, target?: string, alias?: string, outside?: boolean,
 * }} BillTo
 *
 * A name and address, as the invoice prints who it's from and who it bills.
 * @typedef {{ name: string, address: string[] }} Party
 *
 * An invoice line (lines): Billing.rows's, with its label, rate and description.
 * @typedef {InvoiceLine & { label: string, rate: string, description: string }} Line
 *
 * What an invoice note is written from (noteText): its properties, who it's from and who it bills,
 * the facts it prints, its Billed entries with the link text for a project, the descriptions you
 * typed, the check block's lines, and the freezes a rebuilt draft's tables held.
 * @typedef {{
 *   id?: string, name: string, status?: string, parent?: string, clientLink?: string, billToLink?: string,
 *   invoiceDate: string, periodStart?: string, periodEnd?: string, minutes: number, cents: number, paid?: string | null,
 *   from: Party, billTo: Party, projectCode: string, requestedBy: string, terms: string, paymentNote: string,
 *   billed: BilledRow[], linkText: (path: string) => string, descriptions?: Map<string, string>,
 *   check: string[] | null, freezes?: Map<string, HeaderFreeze[]>,
 * }} Draft
 */
export default class Invoice {
    // Command "Invoice" (OBS-5): makes an invoice note from the time logged in daily notes, and moves
    // one along once it's made. Run on a project note (or pick a project), it asks "Bill through" a
    // date, shows what it would bill and what needs fixing first, and writes a draft into the invoice
    // folder (Settings → Plainday → Invoices, OBS-281). Its number is one past the highest ever given
    // (the last number given, kept in the settings, or the highest invoice note's number), so a deleted
    // invoice's number is never used again, or the first invoice number there when that's higher (numberedFrom). Run on an invoice note, it offers what fits
    // the invoice's status: Rebuild or Mark sent for a draft, Check for changes, Mark paid or Cancel
    // invoice once it's sent.
    //
    // The note is the invoice: its properties say what the Invoices base lists (its status is
    // `invoice_status`, OBS-117, and its project is the one `parent` links to, OBS-114), its body is what
    // Export to PDF prints (laid out by styles.css, with no links in it), and a folded Billed
    // entries callout at its end, which doesn't print, is its own copy of every entry it bills
    // (Billing reads and writes it). Your details come from Settings → Plainday (plainday.Settings),
    // which a new invoice needs your name and the invoice folder from; the code, billing name and address of whoever is billed from the note the project's
    // `bill_to` links to, else its `client` (OBS-109). They're copied in when the invoice is made, so a
    // sent invoice never changes.
    //
    // Who it bills, when it can't tell, it asks (OBS-369): a client picked or made goes into the project's
    // `client`, and a billed note outside the client folders or not tagged `client` can be moved or tagged.
    // Otherwise only the invoice note (and the billed note's `client_code` once, and the last invoice number in
    // Plainday's settings) is written. Daily notes are only read. The pure methods come first, tested with vm; everything that touches `app`
    // is at the bottom.
    static SETTINGS_PLACE = "Settings → Plainday → Invoices";
    static CHECK = "pm-invoice-check";
    static CHECK_START = "%% invoice-check:start %%";
    static CHECK_END = "%% invoice-check:end %%";
    static CODE = /^[A-Z0-9]{2,8}$/;
    static HEADING = "## Billable hours";
    // Through this, everything logged is in scope: for the first unbilled entry after a date
    static LAST_DAY = "9999-12-31";
    // The invoice's status property, as Billing reads it (Billing.STATUS; a test keeps the two equal)
    static STATUS = "invoice_status";

    // ---------------------------------------------------------------- pure

    // A date as Plainday writes one (Dates, OBS-309): "9/14", "14.9."
    /** @param {string} date */
    md(date) {
        return plainday.Dates.day(date);
    }

    // A line item's date: "9/14", or "9/14/26" when the invoice spans two years
    /**
     * @param {string} date
     * @param {boolean} span
     */
    label(date, span) {
        return span ? plainday.Dates.year(date) : this.md(date);
    }

    // "9/12/2026", as the header prints the invoice date
    /** @param {string} date */
    dateText(date) {
        return plainday.Dates.year(date, true);
    }

    /** @param {unknown} text */
    escape(text) {
        return String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    // A list property, or a string with one item per line: trimmed, blanks dropped
    /**
     * @param {unknown} value
     * @returns {string[]}
     */
    list(value) {
        return /** @type {unknown[]} */ ([]).concat(value ?? []).flatMap((v) => String(v ?? "").split(/\r?\n/)).map((v) => v.trim()).filter(Boolean);
    }

    // What the next invoice number goes one past, besides the highest invoice in the vault: the last
    // number given, or one less than the first invoice number when that's higher (Settings → Plainday)
    /** @param {InvoiceSettings} invoices */
    numberedFrom(invoices) {
        return Math.max(invoices.lastNumber, (invoices.firstNumber ?? 0) - 1);
    }

    // What a new invoice still needs from Settings → Plainday → Invoices, as the notice that says so,
    // or null when it has it: your name, and, unless `folder` is false (a rebuild, whose draft is
    // already filed), the invoice folder
    /**
     * @param {InvoiceSettings} invoices
     * @param {{ folder?: boolean }} [options]
     * @returns {string | null}
     */
    missing(invoices, { folder = true } = {}) {
        const asks = [!invoices.name && "add your name", folder && !invoices.folder && "choose an invoice folder"].filter(Boolean);
        if (!asks.length) return null;
        const text = asks.join(" and ");
        return `${text[0].toUpperCase()}${text.slice(1)} in ${Invoice.SETTINGS_PLACE}, then run Invoice again`;
    }

    // The note a project's invoices bill (OBS-109): the one the nearest `bill_to` links to, the project's
    // own or a parent's, so a sub-project that repeats its parent's `client` still bills the parent's
    // `bill_to`; with no `bill_to` up the chain, the nearest `client`'s. { path, name, code, billingName,
    // address, client } or { error, need }. `code` is upper-cased, "" when not set yet. `client` is the
    // nearest `client`, the end client the invoice records: { path, written }, with `path` null when it
    // isn't a note (it stops the invoice only when it's the one billed), or null when there's none.
    // Plainday reads a client only in a client folder (OBS-369): a billed note elsewhere comes back with
    // `outside` and its name, and none of its properties. `inClientFolder(path)` says which are in one.
    /**
     * @param {string} project
     * @param {TimeReport} tr
     * @param {ReportIndex} index
     * @param {{ inClientFolder?: (path: string) => boolean }} [options]
     * @returns {BillTo}
     */
    readBillTo(project, tr, index, { inClientFolder = (path) => !!plainday.Settings.clientFolderOf(path) } = {}) {
        const nearest = (/** @type {"bill_to" | "client"} */ key) => {
            for (let p = project, /** @type {Set<string>} */ seen = new Set(); p && !seen.has(p); p = tr.parentProject(p, index)) {
                seen.add(p);
                const v = /** @type {unknown[]} */ ([]).concat(tr.prop(index.props?.(p) ?? {}, key) ?? [])[0];
                if (v === undefined || v === null || String(v).trim() === "") continue;
                const raw = String(v).trim();
                const target = raw.match(/\[\[([^\]|#]+)/)?.[1]?.trim() ?? raw;
                // The link as written, alias and all, for a client that isn't a note
                const written = raw.match(/^\[\[([^\]]+)\]\]$/)?.[1] ?? raw.replace(/[[\]|]/g, "").trim();
                const alias = raw.match(/^\[\[[^\]|]*\|([^\]]*)\]\]$/)?.[1] ?? "";
                return { key, on: p, raw, target, written, alias, path: index.linkDest(target, p) };
            }
            return null;
        };
        const billTo = nearest("bill_to"), client = nearest("client");
        const billed = billTo ?? client;
        if (!billed) return { need: "client", error: `${tr.basename(project)} has no \`client\` or \`bill_to\`; link the note to bill from the project first` };
        const where = { key: billed.key, on: billed.on, target: billed.target, alias: billed.alias };
        if (!billed.path) return { need: "note", ...where, error: `The ${billTo ? "bill-to" : "client"} ${billed.raw} isn't a note yet; make it with New client, then run Invoice again` };
        const name = tr.basename(billed.path);
        const recorded = client ? { path: client.path, written: client.written } : null;
        if (!inClientFolder(billed.path)) return { path: billed.path, name, outside: true, client: recorded, ...where };
        const props = index.props?.(billed.path) ?? {};
        return {
            path: billed.path, name,
            code: String(tr.prop(props, "client_code") ?? "").trim().toUpperCase(),
            billingName: String(tr.prop(props, "billing_name") ?? "").trim() || name,
            address: this.list(tr.prop(props, "address")),
            client: recorded,
        };
    }

    // The link text of the invoice's `client` and `bill_to`: the client's as written when it isn't a
    // note, "" with no client; `linkText(path)` makes the rest
    /**
     * @param {BillTo} billed
     * @param {(path: string) => string} linkText
     * @returns {{ clientLink: string, billToLink: string }}
     */
    partyLinks(billed, linkText) {
        const c = billed.client;
        return { clientLink: c ? (c.path ? linkText(c.path) : c.written) : "", billToLink: linkText(billed.path) };
    }

    // A link as a frontmatter value: quoted, or blank with no link text
    /** @param {string} text */
    linkValue(text) {
        return text ? JSON.stringify(`[[${text}]]`) : "";
    }

    // A code to suggest for a client: the first letters of its words, or its first three letters
    /** @param {string} name */
    suggestCode(name) {
        const words = String(name).replace(/^@/, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
        const initials = words.map((w) => w[0]).join("").toUpperCase();
        return (words.length > 1 ? initials : (words[0] ?? "INV").slice(0, 3).toUpperCase()).slice(0, 8);
    }

    /**
     * @param {number} number
     * @param {string} code
     */
    nameFor(number, code) {
        return `${number}-${code}`;
    }

    // The invoice's lines (Billing.rows) with their labels and descriptions: a description you typed
    // for that label and rate in `descriptions`, else the day's tasks
    /**
     * @param {BilledRow[]} billed
     * @param {Billing} billing
     * @param {TimeReport} tr
     * @param {Map<string, string>} [descriptions]
     * @returns {Line[]}
     */
    lines(billed, billing, tr, descriptions = new Map()) {
        const rows = billing.rows(billed);
        const span = rows.length > 0 && rows[0].date.slice(0, 4) !== rows.at(-1).date.slice(0, 4);
        return rows.map((r) => {
            const label = this.label(r.date, span);
            const rate = tr.money(r.cents);
            return { ...r, label, rate, description: descriptions.get(`${label} ${rate}`) ?? billing.tableText(tr.defuse(r.tasks.join(", "))) };
        });
    }

    // The note's frontmatter, as lines between the --- markers
    /**
     * @param {Draft} d
     * @param {TimeReport} tr
     * @returns {string[]}
     */
    frontmatter(d, tr) {
        const q = (/** @type {string} */ s) => JSON.stringify(String(s));
        return [
            "---",
            `id: ${d.id}`,
            "aliases:",
            `  - ${q(`Invoice ${d.name}`)}`,
            "tags:",
            "  - invoice",
            "cssclasses:",
            "  - pm-invoice",
            `parent: ${q(d.parent)}`,
            `${Invoice.STATUS}: ${d.status}`,
            `number: ${q(d.name)}`,
            `client: ${this.linkValue(d.clientLink)}`.trimEnd(),
            `bill_to: ${this.linkValue(d.billToLink)}`,
            `invoice_date: ${d.invoiceDate}`,
            `period_start: ${d.periodStart}`,
            `period_end: ${d.periodEnd}`,
            `hours: ${tr.hours(d.minutes)}`,
            `total: ${(d.cents / 100).toFixed(2)}`,
            `paid: ${d.paid ?? ""}`.trimEnd(),
            "---",
        ];
    }

    // What prints: the header, Billable hours and the payment note; then the Billed entries, which
    // don't. Nothing printed is a link. `d.check` (lines) goes first, between its markers.
    /**
     * @param {Draft} d
     * @param {TimeReport} tr
     * @param {Billing} billing
     * @returns {string}
     */
    body(d, tr, billing) {
        const e = (/** @type {unknown} */ s) => this.escape(tr.defuse(s));
        const lines = (/** @type {string[]} */ list) => list.map(e).join("<br>");
        const fact = (/** @type {string} */ label, /** @type {string} */ value, strong = false) => `<p><span class="pm-invoice-label">${label}</span><br>${strong ? `<strong>${e(value)}</strong>` : e(value)}</p>`;
        const items = this.lines(d.billed, billing, tr, d.descriptions);
        // The two tables, each under its heading, keep the freezes a rebuilt draft's tables held
        // (`d.freezes`, TimeReport.freezesIn, OBS-238), so a freeze you set stays, and one Plainday set as
        // its default before OBS-351 comes out. A table of yours in the payment note is left alone.
        const frozen = (/** @type {string[]} */ lines) => tr.withFreezes(lines, d.freezes ?? /** @type {Map<string, HeaderFreeze[]>} */ (new Map()));
        const facts = [
            ...(d.requestedBy ? [fact("Requested by", d.requestedBy)] : []),
            ...(d.projectCode ? [fact("Project code", d.projectCode)] : []),
            ...(d.terms ? [fact("Terms", d.terms)] : []),
            fact("Total hours", tr.hours(d.minutes), true),
            fact("Total due", tr.money(d.cents), true),
        ];
        const out = [
            ...(d.check ?? []),
            `# Invoice No. ${d.name}`,
            "",
            "<div class=\"pm-invoice-parties\">",
            `<div class="pm-invoice-party"><p class="pm-invoice-name">${e(d.from.name)}</p>${d.from.address.length ? `<p>${lines(d.from.address)}</p>` : ""}</div>`,
            `<div class="pm-invoice-facts">${fact("Invoice date", this.dateText(d.invoiceDate))}</div>`,
            "</div>",
            "<div class=\"pm-invoice-parties\">",
            `<div class="pm-invoice-party"><p class="pm-invoice-label">Bill to</p><p class="pm-invoice-name">${e(d.billTo.name)}</p>${d.billTo.address.length ? `<p>${lines(d.billTo.address)}</p>` : ""}</div>`,
            `<div class="pm-invoice-facts">${facts.join("")}</div>`,
            "</div>",
            "",
            ...frozen([Invoice.HEADING, "", ...tr.table(["Line item", "Qty", "Rate", "Amount"], [null, "right", "right", "right"], [
                ...items.map((r) => [`${r.label} — ${r.description}`, tr.hours(r.minutes), r.rate, tr.money(r.amount)]),
                ["**Total**", `**${tr.hours(d.minutes)}**`, "", `**${tr.money(d.cents)}**`],
            ])]),
            "",
            ...(d.paymentNote ? [tr.defuse(d.paymentNote), ""] : []),
            ...frozen(billing.billedLines(d.billed, tr, d.linkText)),
        ];
        return out.join("\n") + "\n";
    }

    // The whole note. `d.minutes` and `d.cents` are filled in from the billed rows.
    /**
     * @param {Omit<Draft, "minutes" | "cents">} d
     * @param {TimeReport} tr
     * @param {Billing} billing
     */
    noteText(d, tr, billing) {
        const rows = billing.rows(d.billed);
        const full = { ...d, minutes: rows.reduce((s, r) => s + r.minutes, 0), cents: rows.reduce((s, r) => s + r.amount, 0) };
        return `${this.frontmatter(full, tr).join("\n")}\n${this.body(full, tr, billing)}`;
    }

    // The descriptions in a note's Billable hours table: Map("9/14 $95.00" → description)
    /**
     * @param {string} text
     * @param {Billing} billing
     */
    descriptions(text, billing) {
        /** @type {Map<string, string>} */
        const out = new Map();
        const lines = String(text ?? "").split(/\r?\n/);
        const at = lines.findIndex((l) => l.trim() === Invoice.HEADING);
        if (at === -1) return out;
        for (let i = at + 1; i < lines.length; i++) {
            const t = lines[i].trim();
            if (!t) { if (out.size || i > at + 2) break; continue; }
            if (!t.startsWith("|")) break;
            const cells = billing.cells(t);
            // A line's date in any format Plainday writes, with its year before or after when the invoice spans two
            // years (OBS-309): "9/14", "14.09.", "12/30/26", "30.12.2026", "2026-12-30"
            const item = cells[0].match(/^((?:(?:\d{4}|\d{2})[./-])?\d{1,2}[./-]\d{1,2}(?:[./-](?:\d{4}|\d{2}))?\.?) — (.*)$/);
            if (item) out.set(`${item[1]} ${cells[2]}`, item[2].replace(/\|/g, "\\|"));
        }
        return out;
    }

    // The descriptions to carry into a rebuilt draft: the ones you changed, not the defaults (the
    // day's tasks when the draft was made), so a description you never touched follows new tasks
    /**
     * @param {string} oldText
     * @param {BilledRow[]} oldBilled
     * @param {Billing} billing
     * @param {TimeReport} tr
     */
    keepDescriptions(oldText, oldBilled, billing, tr) {
        const defaults = new Map(this.lines(oldBilled, billing, tr).map((r) => /** @type {[string, string]} */ ([`${r.label} ${r.rate}`, r.description])));
        /** @type {Map<string, string>} */
        const kept = new Map();
        for (const [k, v] of this.descriptions(oldText, billing)) {
            if (defaults.get(k) !== v) kept.set(k, v);
        }
        return kept;
    }

    // The check block: a callout between its markers, which doesn't print
    /**
     * @param {string} title
     * @param {string[]} [items]
     */
    checkLines(title, items = []) {
        return [Invoice.CHECK_START, `> [!${Invoice.CHECK}] ${title}`, ...items.map((i) => `> - ${i}`), Invoice.CHECK_END];
    }

    // Where the frontmatter ends: the line index of its closing ---, or -1 with none
    /** @param {string[]} lines */
    frontmatterEnd(lines) {
        if (lines[0]?.trimEnd() !== "---") return -1;
        return lines.findIndex((l, i) => i > 0 && l.trimEnd() === "---");
    }

    // The note with its check block replaced by `lines`, or removed when `lines` is null; a new one goes
    // right after the frontmatter. Everything else stays as it was.
    /**
     * @param {string} text
     * @param {string[] | null} lines
     */
    placeCheck(text, lines) {
        const nl = String(text).includes("\r\n") ? "\r\n" : "\n";
        const all = String(text).split(/\r?\n/);
        const start = all.findIndex((l) => l.trim() === Invoice.CHECK_START);
        const end = start === -1 ? -1 : all.findIndex((l, i) => i > start && l.trim() === Invoice.CHECK_END);
        if (start !== -1 && end !== -1) all.splice(start, end - start + 1, ...(lines ?? []));
        else if (lines) all.splice(this.frontmatterEnd(all) + 1, 0, ...lines);
        return all.join(nl);
    }

    // The note with frontmatter keys set to plain values (a status, a date, a number), each on its own
    // line; a key it doesn't have yet goes last, or right after the key `after` names for it when the
    // note has that one. Null when the note has no frontmatter.
    /**
     * @param {string} text
     * @param {Record<string, string | null>} props
     * @param {{ after?: Record<string, string> }} [options]
     * @returns {string | null}
     */
    setProps(text, props, { after = {} } = {}) {
        const nl = String(text).includes("\r\n") ? "\r\n" : "\n";
        const lines = String(text).split(/\r?\n/);
        let end = this.frontmatterEnd(lines);
        if (end === -1) return null;
        const find = (/** @type {string} */ key) => lines.findIndex((l, i) => i > 0 && i < end && new RegExp(`^${this.escapeKey(key)}\\s*:`, "i").test(l));
        // The line after a key's own, and the list under it
        const past = (/** @type {number} */ at) => { let next = at + 1; while (next < end && /^\s+\S|^-\s/.test(lines[next])) next++; return next; };
        for (const [key, value] of Object.entries(props)) {
            const line = `${key}: ${value ?? ""}`.trimEnd();
            const at = find(key);
            if (at === -1) {
                const anchor = after[key] ? find(after[key]) : -1;
                lines.splice(anchor === -1 ? end : past(anchor), 0, line);
                end++;
                continue;
            }
            const next = past(at);   // a list under the key goes too
            lines.splice(at, next - at, line);
            end -= next - at - 1;
        }
        return lines.join(nl);
    }

    // A rebuilt draft's frontmatter: who it bills set from the project as it is now (`client`, then
    // `bill_to` right after it on a draft from before OBS-109), and `more`; every other property as it was
    /**
     * @param {string} front
     * @param {BillTo} billed
     * @param {(path: string) => string} linkText
     * @param {Record<string, string>} [more]
     */
    rebuiltFront(front, billed, linkText, more = {}) {
        const { clientLink, billToLink } = this.partyLinks(billed, linkText);
        return this.setProps(front, { client: this.linkValue(clientLink), bill_to: this.linkValue(billToLink), ...more }, { after: { bill_to: "client" } });
    }

    // The frontmatter without `keys` (and any list under one), or null when there's none
    /**
     * @param {string} text
     * @param {string[]} keys
     * @returns {string | null}
     */
    removeProps(text, keys) {
        const nl = String(text).includes("\r\n") ? "\r\n" : "\n";
        const lines = String(text).split(/\r?\n/);
        let end = this.frontmatterEnd(lines);
        if (end === -1) return null;
        for (const key of keys) {
            const at = lines.findIndex((l, i) => i > 0 && i < end && new RegExp(`^${this.escapeKey(key)}\\s*:`, "i").test(l));
            if (at === -1) continue;
            let next = at + 1;
            while (next < end && /^\s+\S|^-\s/.test(lines[next])) next++;
            lines.splice(at, next - at);
            end -= next - at;
        }
        return lines.join(nl);
    }

    // The date the invoice prints in its header, set to `date`; the rest of the note as it was
    /**
     * @param {string} text
     * @param {string} date
     */
    setPrintedDate(text, date) {
        return String(text).replace(/(<span class="pm-invoice-label">Invoice date<\/span><br>)[^<]*/, (_, /** @type {string} */ label) => `${label}${this.dateText(date)}`);
    }

    // A property name as a pattern that matches only itself
    /** @param {string} key */
    escapeKey(key) {
        return String(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    // An invoice's status set, with `props`. On an invoice made before OBS-117, its `status` line is
    // renamed where it stands; any other `status` is taken out, so the note never has two.
    /**
     * @param {string} text
     * @param {string} status
     * @param {Record<string, string>} [props]
     * @returns {string | null}
     */
    setStatus(text, status, props = {}) {
        const lines = String(text).split(/\r?\n/);
        const end = this.frontmatterEnd(lines);
        if (end === -1) return null;
        const has = (/** @type {string} */ key) => lines.some((l, i) => i > 0 && i < end && new RegExp(`^${this.escapeKey(key)}\\s*:`, "i").test(l));
        let base = String(text);
        if (!has(Invoice.STATUS) && has("status")) {
            const nl = base.includes("\r\n") ? "\r\n" : "\n";
            const at = lines.findIndex((l, i) => i > 0 && i < end && /^status\s*:/i.test(l));
            lines[at] = lines[at].replace(/^status(\s*:)/i, `${Invoice.STATUS}$1`);
            base = lines.join(nl);
        }
        const set = this.setProps(base, { [Invoice.STATUS]: status, ...props });
        return set === null ? null : this.removeProps(set, ["status"]);
    }

    // The note split at its frontmatter: { front: "---\n…\n---", body }
    /** @param {string} text */
    split(text) {
        const nl = String(text).includes("\r\n") ? "\r\n" : "\n";
        const lines = String(text).split(/\r?\n/);
        const end = this.frontmatterEnd(lines);
        return end === -1 ? { front: "", body: String(text) } : { front: lines.slice(0, end + 1).join(nl), body: lines.slice(end + 1).join(nl) };
    }

    // What the check says about an invoice: Billing.changes, as list items, each daily note linked by its name
    // (TimeReport.dayLinks, OBS-298)
    /**
     * @param {{ changes: BilledChange[], late: Entry[] }} result
     * @param {TimeReport} tr
     * @returns {string[]}
     */
    changeItems(result, tr) {
        const day = tr.dayLinks();
        const when = (/** @type {BillingEntry} */ r) => `[[${day(r.date)}|${tr.shortDate(r.date)}]] ${tr.formatTime(r.start)} - ${tr.formatTime(r.end)}`;
        const now = (/** @type {BilledChange} */ c) => /** @type {Record<string, string>} */ ({
            times: `now ${tr.formatTime(c.entry?.start)} - ${tr.formatTime(c.entry?.end)}`,
            free: "now 🆓",
            unassigned: "now on no project",
            project: `now on [[${tr.basename(c.entry?.project ?? "")}]]`,
            disputed: "now on a line with two projects, so it isn't counted",
            subtask: "now under a nested task, so it isn't counted",
            gone: `but now it's missing from [[${day(c.row.date)}|the daily note]]; put it back there to settle it`,
            wording: "reads differently now (not a change in what's billed)",
        })[c.kind];
        return [
            ...result.changes.map((c) => `${c.kind === "gone" ? tr.missingRow(c.row) : when(c.row)} was billed, ${now(c)}`),
            ...result.late.map((e) => `Logged in this period after the invoice, not billed: ${when(e)} ${tr.tableText(e.task)}`),
        ];
    }

    // What a draft needs before it's sent: the Problems and held-back entries select() found. A gone
    // billed entry reads as on its project's note, and one on another project's invoice names that
    // project, since its time could be on this one now (OBS-215).
    // `others: false` leaves out another project's missing rows: the confirmation warns about them, as
    // the time being billed may be one, but a draft's note is no place for another client's invoice.
    /**
     * @param {Pick<Selection, "problems" | "changed" | "heldBack"> & { scope?: Set<string> }} sel
     * @param {TimeReport} tr
     * @param {{ others?: boolean }} [options]
     * @returns {string[]}
     */
    beforeSendingItems(sel, tr, { others = true } = {}) {
        // Each daily note linked by its name (TimeReport.dayLinks, OBS-298)
        const day = tr.dayLinks();
        const when = (/** @type {BillingEntry} */ e) => `[[${day(e.date)}|${tr.shortDate(e.date)}]] ${tr.formatTime(e.start)} - ${tr.formatTime(e.end)}`;
        const why = /** @type {Record<string, (h: HeldBack) => string>} */ ({
            changed: (h) => `overlaps ${tr.formatTime(h.row.start)} - ${tr.formatTime(h.row.end)}, billed on [[${h.invoice.name}]]`,
            duplicate: () => "repeats another entry at the same times",
        });
        // Named by the row's own project, else its invoice's: a parent's invoice bills its sub-projects' time
        const whose = (/** @type {InvoiceChange} */ { invoice, change }) => change.row.projectPath ?? invoice.project;
        const other = (/** @type {InvoiceChange} */ c) => c.change.kind === "gone" && !!whose(c) && !sel.scope?.has(whose(c));
        const gone = (/** @type {InvoiceChange} */ c) => {
            const line = tr.invoiceProblem(c, (/** @type {string} */ p) => `[[${tr.basename(p)}]]`, day).replace(/^- /, "");
            return other(c) ? `${tr.basename(whose(c))}'s ${line}` : line;
        };
        return [
            // A Problem on a line in a week's, month's or year's note links that note, as the reports do, with the
            // report's opening words and quoted title where it has them (OBS-233)
            ...sel.problems.filter((p) => tr.changesBilling(p)).map((p) => `${p.lead ? `${p.lead} ` : ""}${p.note ? `[[${p.note.replace(/\.md$/, "")}|${tr.basename(p.note)}]]` : `[[${day(p.date)}|${tr.shortDate(p.date)}]]`} line ${p.line}: \`${String(p.title ?? p.text).replace(/`/g, "'")}\` ${p.message}`),
            ...sel.changed.filter((c) => others || !other(c)).map((c) => (c.change.kind === "gone" ? gone(c) : `${when(c.change.row)} on [[${c.invoice.name}]] changed since it was billed (${c.change.kind})`)),
            ...sel.heldBack.map((h) => `Held back: ${when(h.entry)} ${why[h.why](h)}`),
        ];
    }

    // ---------------------------------------------------------------- the command

    async invoke() {
        const tr = plainday.TimeReport, billing = plainday.Billing;
        if (!tr || !billing || !plainday.DatePrompt) { new Notice("Invoice: Plainday is still loading; try again in a moment"); return; }
        try {
            const file = app.workspace.getActiveFile();
            if (file && this.isInvoice(file)) { await this.actions(file, tr, billing); return; }
            const index = tr.appIndex();
            if (!this.ready(tr, index)) return;
            const project = file && tr.counts(file.path, index) ? file.path : await this.pickProject(tr, billing, index);
            // An archived project's time is never invoiced (OBS-213)
            if (project && tr.isArchived(project)) { new Notice(`${tr.basename(project)} is archived, so it isn't invoiced`); return; }
            if (project) await this.create(project, tr, billing, index);
        } catch (e) {
            // The time report already said why it waits for the one-time conversion (OBS-208)
            if (e?.oldMarks) return;
            console.error("Invoice failed", e);
            new Notice(`Invoice failed: ${e.message}`);
        }
    }

    // The vault has been indexed: projects are known, and so is every invoice (otherwise the ledger
    // would be empty, and everything would look unbilled)
    /**
     * @param {TimeReport} tr
     * @param {ReportIndex} index
     */
    ready(tr, index) {
        const cache = app.metadataCache;
        if ((cache.inProgressTaskCount ?? 0) > 0 || cache.initialized === false || !index.paths().some((p) => tr.counts(p, index))) {
            new Notice("Invoice: Obsidian is still indexing the vault; try again in a moment");
            return false;
        }
        return true;
    }

    // A note tagged `invoice` in its frontmatter
    /** @param {TFile} file */
    isInvoice(file) {
        const fm = app.metadataCache.getFileCache(file)?.frontmatter;
        return !!fm && plainday.TimeReport.tagsOf({ frontmatter: fm }).includes("invoice");
    }

    // The projects with time to bill: those with an ended, billable, hourly entry on no invoice, and the
    // projects above them that invoice their sub-projects; and the flat fees with time and no `earned`
    /**
     * @param {TimeReport} tr
     * @param {Billing} billing
     * @param {ReportIndex} index
     * @returns {Promise<string | null>}
     */
    async pickProject(tr, billing, index) {
        const working = new Notice("Working out what's unbilled…", 0);
        /** @type {Model} */
        let model;
        try { ({ model } = await tr.currentModel({ index })); } finally { working.hide(); }
        /** @type {Set<string>} */
        const candidates = new Set();
        /** @type {Map<string, Money>} */
        const money = new Map();
        const moneyOf = (/** @type {string} */ p) => { if (!money.has(p)) money.set(p, tr.moneyOf(p, index).money); return money.get(p); };
        for (const e of billing.entries(model)) {
            if (!e.project || tr.isArchived(e.project)) continue;
            if (model.money.get(e.project)?.type === "flat") {
                // Every flat fee its time is part of that isn't earned yet: its own, and any set above it
                for (let p = e.project, /** @type {Set<string>} */ seen = new Set(); p && !seen.has(p); p = tr.parentProject(p, index)) {
                    seen.add(p);
                    if (moneyOf(p).fee && !moneyOf(p).earned && !tr.isArchived(p)) candidates.add(p);
                }
                continue;
            }
            if (!e.billable || !billing.hourly(e.project, model)) continue;
            if (billing.standing(e, model.billing.ledger).kind !== "open") continue;
            candidates.add(e.project);
            for (let up = model.parent.get(e.project); up; up = model.parent.get(up)) {
                if (!tr.isArchived(up) && billing.scope(up, model, tr, index).has(e.project)) candidates.add(up);
            }
        }
        if (!candidates.size) { new Notice("Nothing unbilled on any project"); return null; }
        const aliasOf = (/** @type {string} */ p) => /** @type {string[]} */ ([]).concat(/** @type {string | string[]} */ (index.props(p)?.aliases) ?? [])[0] || tr.basename(p);
        const items = [...candidates].sort((a, b) => aliasOf(a).localeCompare(aliasOf(b)));
        return new Promise((resolve) => {
            /** @type {string | null} */
            let picked = null;
            const modal = new (class extends FuzzySuggestModal {
                getItems() { return items; }
                /** @param {string} p */
                getItemText(p) { return aliasOf(p); }
                /** @param {string} p */
                onChooseItem(p) { picked = p; }
                // Obsidian closes the modal before it reports the choice
                onClose() { window.setTimeout(() => resolve(picked), 0); }
            })(app);
            modal.setPlaceholder("Invoice which project? (Esc: cancel)");
            modal.open();
        });
    }

    // Makes a draft invoice for `project`; for a flat fee, records when it was earned instead
    /**
     * @param {string} project
     * @param {TimeReport} tr
     * @param {Billing} billing
     * @param {ReportIndex} index
     */
    async create(project, tr, billing, index) {
        if (tr.moneyOf(project, index).money.type === "flat") {
            // A flat project that invoices its sub-projects' time can do either
            const both = billing.truthy(tr.prop(index.props(project) ?? {}, "include_subprojects"));
            const pick = both ? await this.pickOne(["Record when its flat fee was earned", "Invoice its sub-projects' time"], `${tr.basename(project)}: which? (Esc: cancel)`) : 0;
            if (pick === null) return;
            if (pick === 0) { await this.earnFlat(project, tr, index); return; }
        }
        const settings = this.settings();
        if (!settings) return;
        const billed = await this.whoBills(project, tr, index);
        if (!billed) return;

        const through = await this.askDate("Bill through");
        if (!through) return;
        const working = new Notice("Working out what to bill…", 0);
        let model, sel;
        try {
            ({ model } = await tr.currentModel({ index }));
            sel = billing.select(model, tr, index, { project, through, ledger: model.billing.ledger });
        } finally { working.hide(); }
        if (!this.billable(project, model, sel, tr, billing, through)) return;
        if (!(await this.confirm(project, through, sel, model, tr, billing))) return;

        if (billed.code && !Invoice.CODE.test(billed.code)) {
            new Notice(`The \`client_code\` on ${billed.name} (${billed.code}) isn't 2 to 8 letters or digits; fix it there, then run Invoice again`, 0);
            return;
        }
        const code = billed.code || await this.askCode(billed, tr);
        if (!code) return;
        // The settings as they are now: the prompts may have been open a while, and a paste or another
        // run may have raised the number
        const now = plainday.Settings.get().invoices;
        if (!now.folder) { new Notice(this.missing(now), 0); return; }
        const next = billing.nextNumber(model.billing.invoices, this.numberedFrom(now));
        const name = this.nameFor(next, code);
        const folder = this.realFolder(now.folder);
        const path = `${folder}/${name}.md`;
        if (app.vault.getAbstractFileByPath(path)) { new Notice(`${name} already exists`); return; }

        const projectFile = app.vault.getFileByPath(project);
        const alias = /** @type {string[]} */ ([]).concat(/** @type {string | string[]} */ (app.metadataCache.getFileCache(projectFile)?.frontmatter?.aliases) ?? [])[0] || projectFile.basename;
        const linkText = (/** @type {string} */ p) => { const f = app.vault.getFileByPath(p); return f ? app.metadataCache.fileToLinktext(f, path, true) : tr.basename(p); };
        const props = index.props(project) ?? {};
        const text = this.noteText({
            id: /** @type {MomentFn} */ (moment)().format("YYYYMMDDHHmmssSS"), name, status: "draft",
            parent: `[[${linkText(project)}|${alias}]]`, ...this.partyLinks(billed, linkText),
            invoiceDate: /** @type {MomentFn} */ (moment)().format("YYYY-MM-DD"), periodStart: sel.entries[0].date, periodEnd: through,
            from: settings, billTo: { name: billed.billingName, address: billed.address },
            projectCode: String(tr.prop(props, "project_code") ?? "").trim(), requestedBy: String(tr.prop(props, "requested_by") ?? "").trim(),
            terms: String(tr.prop(props, "terms") ?? "").trim() || settings.terms, paymentNote: settings.paymentNote,
            billed: billing.snapshot(sel.entries, model, tr), linkText,
            check: this.beforeSending(sel, tr, billed),
        }, tr, billing);
        await this.makeFolders(folder);
        const file = await app.vault.create(path, text);
        // Billed entries starts folded (OBS-145), saved before the note opens
        await this.foldBilled(file, text, billing);
        // Only once the note exists, so a failure before it can't skip a number
        await this.raiseLastNumber(next, name);
        // Wait for the index to know it's an invoice, so a second run can't bill its entries again
        await this.indexed(file);
        await app.workspace.getLeaf(false).openFile(file);
        const hours = sel.entries.reduce((s, e) => s + tr.rounded(e.minutes), 0);
        new Notice(`${name}: a draft for ${tr.hours(hours)} hours`);
        await this.refreshReport();
    }

    // The note whose `rate` is the flat fee `project` is part of: itself, or the nearest project above
    // it that sets one; null when none does
    /**
     * @param {string} project
     * @param {TimeReport} tr
     * @param {ReportIndex} index
     * @returns {string | null}
     */
    feeHolder(project, tr, index) {
        for (let p = project, /** @type {Set<string>} */ seen = new Set(); p && !seen.has(p); p = tr.parentProject(p, index)) {
            seen.add(p);
            if (tr.moneyOf(p, index).money.fee) return p;
        }
        return null;
    }

    // A flat fee can't be invoiced yet (OBS-165). Until it can, Invoice asks when the fee was earned and
    // sets `earned` on the note that sets the fee: TimeReport counts the fee as that day's Earnings
    // (OBS-133). Run again, it changes the date.
    /**
     * @param {string} project
     * @param {TimeReport} tr
     * @param {ReportIndex} index
     */
    async earnFlat(project, tr, index) {
        const name = tr.basename(project);
        const holder = this.feeHolder(project, tr, index);
        if (!holder) { new Notice(`${name} is a flat fee with no \`rate\`; set its fee first`, 0); return; }
        if (holder !== project) { new Notice(`${name} is part of ${tr.basename(holder)}'s flat fee; run Invoice on ${tr.basename(holder)}`, 0); return; }
        const m = tr.moneyOf(holder, index).money;
        const fee = tr.money(Math.round(m.fee * 100)).replace(/\.00$/, "");
        const date = await this.askDate(m.earned ? `${name}'s ${fee} fee: earned on (now ${tr.shortDate(m.earned)})` : `${name}'s ${fee} fee: earned on`);
        if (!date) return;
        // A day still to come is fine (a fee invoiced ahead): the report counts it in its period now, and
        // the project's summary shows the date, so a year read wrong ("2/1" in October) is easy to see
        const file = app.vault.getFileByPath(holder);
        const read = this.nextChange(file);
        await app.fileManager.processFrontMatter(file, (/** @type {Record<string, unknown>} */ fm) => {
            // The property as it's already spelled, if it is
            const key = Object.keys(fm).find((k) => k.toLowerCase() === "earned") ?? "earned";
            fm[key] = date;
        });
        // The report reads properties from the metadata cache, which can lag the edit
        await read;
        new Notice(`${name}: its ${fee} fee counts as earned on ${tr.shortDate(date)}`);
        await this.refreshReport();
    }

    // Resolves when the metadata cache next reads `file`, or after two seconds
    /**
     * @param {TFile} file
     * @returns {Promise<void>}
     */
    nextChange(file) {
        return new Promise((resolve) => {
            const done = () => { app.metadataCache.offref(ref); window.clearTimeout(timer); resolve(); };
            const ref = app.metadataCache.on("changed", (f) => { if (f === file) done(); });
            const timer = window.setTimeout(done, 2000);
        });
    }

    // The index of the item picked from `items`, or null when dismissed
    /**
     * @param {string[]} items
     * @param {string} placeholder
     * @returns {Promise<number | null>}
     */
    pickOne(items, placeholder) {
        return new Promise((resolve) => {
            /** @type {number | null} */
            let picked = null;
            const modal = new (class extends FuzzySuggestModal {
                getItems() { return items; }
                /** @param {string} item */
                getItemText(item) { return item; }
                /** @param {string} item */
                onChooseItem(item) { picked = items.indexOf(item); }
                // Obsidian closes the modal before it reports the choice
                onClose() { window.setTimeout(() => resolve(picked), 0); }
            })(app);
            modal.setPlaceholder(placeholder);
            modal.open();
        });
    }

    // Says why nothing can be billed, and returns false; true when there's something to bill. On a
    // draft being rebuilt, nothing to bill leaves the draft as it is.
    /**
     * @param {string} project
     * @param {Model} model
     * @param {Selection} sel
     * @param {TimeReport} tr
     * @param {Billing} billing
     * @param {string} through
     * @param {{ rebuild?: boolean }} [options]
     */
    billable(project, model, sel, tr, billing, through, { rebuild = false } = {}) {
        const name = tr.basename(project);
        if (sel.bad.length) {
            const b = sel.bad[0];
            new Notice(`${b.invoice.name} ${b.problem}; fix it before invoicing ${name}`, 0);
            return false;
        }
        const type = model.money.get(project)?.type ?? String(tr.prop(model.billing.index.props(project) ?? {}, "rate_type") ?? "").trim().toLowerCase();
        if (!sel.entries.length && type && type !== "hourly") {
            new Notice(`${name} isn't billed by the hour, so there's nothing to invoice from its time`);
            return false;
        }
        if (!sel.entries.length && rebuild) {
            new Notice("Nothing left to bill on this draft, so it's unchanged. To discard it, delete its note (its number isn't given again).", 0);
            return false;
        }
        if (!sel.entries.length) {
            const held = sel.heldBack.length ? `, ${sel.heldBack.length} held back (marked ⚠️ in the project's timesheet)` : "";
            // The time is all billed, or comes later: say which, so it doesn't read as a failure (OBS-149)
            const next = billing.select(model, tr, model.billing.index, { project, through: Invoice.LAST_DAY, ledger: model.billing.ledger }).entries[0];
            const when = (/** @type {string} */ d) => (d.slice(0, 4) === through.slice(0, 4) ? this.md(d) : tr.shortDate(d));
            const after = next ? ` The next unbilled time is on ${when(next.date)}.` : " There's none after it either.";
            new Notice(`Nothing unbilled on ${name} through ${this.md(through)}${held}.${after}`);
            return false;
        }
        return true;
    }

    // The draft's check block, when there's anything to fix before it's sent: what select() found, and a
    // billed note with no address (OBS-369), which a rebuild puts in once it has one
    /**
     * @param {Selection} sel
     * @param {TimeReport} tr
     * @param {BillTo} [billed]
     */
    beforeSending(sel, tr, billed) {
        const items = [...this.beforeSendingItems(sel, tr, { others: false }), ...(billed ? this.addressItems(billed) : [])];
        return items.length ? this.checkLines("Before sending", items) : null;
    }

    // The Before sending line for a billed note with no address, or none
    /**
     * @param {BillTo} billed
     * @returns {string[]}
     */
    addressItems(billed) {
        if (!billed.path || billed.address?.length) return [];
        return [`[[${billed.name}]] has no address. Add one to its note, then run Invoice on this draft to rebuild it.`];
    }

    // Your details from Settings → Plainday → Invoices, or null after saying what a new invoice (or,
    // with `folder` false, a rebuild) still needs. Nothing is made either way.
    /** @param {{ folder?: boolean }} [options] */
    settings({ folder = true } = {}) {
        const s = plainday.Settings.get().invoices;
        const missing = this.missing(s, { folder });
        if (missing) { new Notice(missing, 0); return null; }
        return { name: s.name, address: [...s.address], terms: s.terms, paymentNote: s.paymentNote, folder: s.folder };
    }

    // A note's properties, read from its text (the metadata cache can lag an edit)
    /**
     * @param {TFile} file
     * @param {TimeReport} tr
     * @returns {Promise<Record<string, unknown>>}
     */
    async propsOf(file, tr) {
        const info = getFrontMatterInfo(await tr.textOf(file));
        try { return info.exists ? /** @type {(text: string) => Record<string, unknown> | null} */ (parseYaml)(info.frontmatter) ?? {} : {}; } catch { return app.metadataCache.getFileCache(file)?.frontmatter ?? {}; }
    }

    // Resolves once the metadata cache has read `file` (or after two seconds)
    /**
     * @param {TFile} file
     * @returns {Promise<void>}
     */
    indexed(file) {
        if (app.metadataCache.getFileCache(file)?.frontmatter) return Promise.resolve();
        return new Promise((resolve) => {
            const done = () => { app.metadataCache.offref(ref); window.clearTimeout(timer); resolve(); };
            const ref = app.metadataCache.on("changed", (f) => { if (f === file) done(); });
            const timer = window.setTimeout(done, 2000);
        });
    }

    // Refreshes the time report so the timesheets show the change: on the desktop, as at startup
    async refreshReport() {
        if (!Platform.isDesktop) { new Notice("The timesheets update the next time the desktop app runs the time report: at startup, or the TimeReport command"); return; }
        if (window.timeReportRunning) { new Notice("The timesheets update once the time report that's running now has finished, or at the next run"); return; }
        await plainday.TimeReport.refresh({ quiet: true });
    }

    // A date from the date prompt (the box starts at "today"), or null when dismissed. A month and day
    // without a year is whichever is closer, this year's or the next (OBS-143): billing looks back at
    // work done as often as ahead, so "9/16" in October is last month's.
    /**
     * @param {string} title
     * @returns {Promise<string | null>}
     */
    askDate(title) {
        return new Promise((resolve) => {
            /** @type {string | null} */
            let picked = null;
            const modal = plainday.DatePrompt.open(title, (result, m) => { picked = result.date; m.close(); }, { nearest: true });
            if (!modal) { resolve(null); return; }
            const closed = /** @type {{ bind(self: Modal): () => void }} */ (modal.onClose)?.bind(modal);
            modal.onClose = () => { closed?.(); window.setTimeout(() => resolve(picked), 0); };
            const input = modal.contentEl.querySelector("input");
            if (input) { input.value = "today"; input.dispatchEvent(new Event("input")); }
        });
    }

    // A line of text from a small prompt, or null when dismissed. `check(value)` returns an error to show.
    /**
     * @param {string} title
     * @param {string} description
     * @param {string} value
     * @param {(value: string) => string | null} check
     * @returns {Promise<string | null>}
     */
    askText(title, description, value, check) {
        return new Promise((resolve) => {
            /** @type {string | null} */
            let answer = null;
            const modal = new (class extends Modal {
                onClose() { window.setTimeout(() => resolve(answer), 0); }
                // Focused once the modal is open, a frame later (OBS-50)
                onOpen() { window.requestAnimationFrame(() => { input.inputEl.focus(); input.inputEl.select(); }); }
            })(app);
            modal.titleEl.setText(title);
            modal.contentEl.createEl("p", { text: description });
            const input = new TextComponent(modal.contentEl).setValue(value);
            input.inputEl.addClass("plainday-wide-input");
            const error = modal.contentEl.createDiv({ cls: "setting-item-description" });
            const accept = () => {
                const v = input.getValue().trim();
                const problem = check(v);
                if (problem) { error.setText(problem); return; }
                answer = v;
                modal.close();
            };
            const row = modal.contentEl.createDiv({ cls: "modal-button-container" });
            new ButtonComponent(row).setButtonText("Cancel").onClick(() => modal.close());
            new ButtonComponent(row).setButtonText("OK").setCta().onClick(accept);
            modal.scope.register([], "Enter", () => { accept(); return false; });
            modal.open();
        });
    }

    // The billed note's invoice code (its `bill_to`'s, else its client's), asked once and saved on that note
    /**
     * @param {BillTo} billed
     * @param {TimeReport} tr
     * @returns {Promise<string | null>}
     */
    async askCode(billed, tr) {
        const code = await this.askText("Invoice code", `Invoices to ${billed.name} are numbered like 1001-${this.suggestCode(billed.name)}. Its code goes on its note as \`client_code\`.`,
            this.suggestCode(billed.name), (v) => (Invoice.CODE.test(v.toUpperCase()) ? null : "2 to 8 letters or digits"));
        if (!code) return null;
        const file = app.vault.getFileByPath(billed.path);
        await app.fileManager.processFrontMatter(file, (/** @type {Record<string, unknown>} */ fm) => { fm.client_code = code.toUpperCase(); });
        return code.toUpperCase();
    }

    // ---------------------------------------------------------------- who it bills (OBS-369)

    // Who `project`'s invoices bill (readBillTo), asking what it takes to tell instead of stopping. With no
    // `client` or `bill_to` up the chain, it lists your clients to pick from or make (pickClient); with one
    // that isn't a note yet, New client's box offers to make it (makeMissing). With `ask` false (a Rebuild)
    // those two stop with a notice, as before. Either way, a billed note outside the client folders is
    // offered a move into one (moveIn), and one in them not tagged `client` a tag (tagClient): Plainday reads
    // a client only there (OBS-342), and the tag says which notes there are clients. Only the billed note
    // must be a client; the end client an invoice records beside a `bill_to` can be any note, or none.
    // Resolves to the billed note's BillTo, or null when something was cancelled or can't be done, having
    // said why.
    /**
     * @param {string} project
     * @param {TimeReport} tr
     * @param {ReportIndex} index
     * @param {{ ask?: boolean }} [options]
     * @returns {Promise<BillTo | null>}
     */
    async whoBills(project, tr, index, { ask = true } = {}) {
        let tagged = false, moved = false;
        // Each round settles one thing and reads again: a client picked or made, then moved, then tagged
        for (let round = 0; round < 5; round++) {
            const billed = this.readBillTo(project, tr, index);
            // A move rewrites a link written as a path (Absolute or Relative links) in the note that holds it, which the
            // metadata cache reads a moment later: until it has, the old link finds nothing, so wait for it once
            if (billed.need === "note" && moved) { moved = false; await this.nextChange(app.vault.getFileByPath(billed.on)); continue; }
            if (billed.need && !ask) { new Notice(billed.error); return null; }
            if (billed.need === "client") { if (!(await this.pickClient(project, tr))) return null; continue; }
            if (billed.need === "note") { if (!(await this.makeMissing(billed, tr))) return null; continue; }
            // Only a note can be a client: a link to a file of another kind (a PDF) is never written to
            if (!billed.path.endsWith(".md")) { new Notice(`${billed.path} isn't a note, so Invoice can't bill it. Link a client's note in the project's client or bill_to.`, 0); return null; }
            // A project or an area isn't moved out of Projects: it would stop counting, and its time with it
            if (billed.outside && (index.isProject(billed.path) || index.isArea(billed.path))) {
                new Notice(`${billed.name} is ${index.isArea(billed.path) ? "an area" : "a project"}, so Invoice can't bill it. Link a client's note in the project's client or bill_to, or make one with New client.`, 0);
                return null;
            }
            const file = app.vault.getFileByPath(billed.path);
            if (billed.outside) { if (!(await this.moveIn(file))) return null; tagged = true; moved = true; continue; }
            if (!tagged && !plainday.ProjectNotes.isClient(file)) { if (!(await this.tagClient(file))) return null; tagged = true; continue; }
            return billed;
        }
        new Notice("Invoice couldn't tell who this project bills; run it again", 0);
        return null;
    }

    // No `client` or `bill_to`: the list of your clients, with a last row that makes a new one from what's typed.
    // The one picked or made goes into the project's `client`. Resolves false when nothing was.
    /**
     * @param {string} project
     * @param {TimeReport} tr
     * @returns {Promise<boolean>}
     */
    async pickClient(project, tr) {
        const picked = await this.pickOrNew(plainday.ProjectNotes.clients(), `Who does ${tr.basename(project)} bill? Pick a client, or type a new one's name (Esc: cancel)`);
        if (picked === null) return false;
        const file = typeof picked === "string" ? await this.newClient(picked, plainday.ProjectNotes.problem(picked, "client")) : picked;
        if (!file) return false;
        await this.setLink(app.vault.getFileByPath(project), "client", file);
        return true;
    }

    // A `client` or `bill_to` naming a note that isn't there: New client's box, with the name it links and a line
    // saying why (or why the name can't be used). A name changed there goes into that property, on the note it
    // was found on, a parent's included. Resolves false when nothing was made.
    /**
     * @param {BillTo} billed
     * @param {TimeReport} tr
     * @returns {Promise<boolean>}
     */
    async makeMissing(billed, tr) {
        const why = plainday.ProjectNotes.problem(billed.target, "client") || `${tr.basename(billed.on)}'s ${billed.key} names ${billed.target}, which isn't a note yet.`;
        const file = await this.newClient(billed.target, why);
        if (!file) return false;
        if (app.metadataCache.getFirstLinkpathDest(billed.target, billed.on) !== file) await this.setLink(app.vault.getFileByPath(billed.on), billed.key, file, billed.alias);
        return true;
    }

    // New client's box with `name` and `reason`, then the client it makes (not opened), or null
    /**
     * @param {string} name
     * @param {string} reason
     * @returns {Promise<TFile | null>}
     */
    async newClient(name, reason) {
        const notes = plainday.ProjectNotes;
        if (!notes.folderFor("client")) { new Notice("Set a client folder in Settings → Plainday → Folders, then run Invoice again", 0); return null; }
        const answer = await notes.askClient(name, reason);
        if (!answer) return null;
        const file = await notes.make({ kind: "client", ...answer });
        // Its tag read, so the client is known as one
        await notes.read(file);
        return file;
    }

    // The billed note is outside the client folders: asks to move it into one (a choice when there's more than
    // one), then moves it as dragging it in the file list would, so links to it follow, and tags it `client`.
    // A note of its name already there stops it. Resolves false when it isn't moved.
    /**
     * @param {TFile} file
     * @returns {Promise<boolean>}
     */
    async moveIn(file) {
        const folders = plainday.Settings.clientFolders();
        if (!folders.length) { new Notice(`${file.basename} isn't in a client folder, and there's none set: set one in Settings → Plainday → Folders → Clients, then run Invoice again`, 0); return false; }
        let into = folders[0];
        const one = folders.length === 1;
        const pick = await this.choose("Move to a client folder?", `${file.basename} isn't in a client folder. Move it to ${one ? `${into}?` : "this one?"}`,
            [["cancel", "Cancel"], ["move", "Move", true]],
            one ? undefined : (el) => { new Setting(el).setName("Folder").addDropdown((d) => d.addOptions(Object.fromEntries(folders.map((f) => [f, f]))).setValue(into).onChange((f) => { into = f; })); });
        if (pick !== "move") return false;
        const folder = this.realFolder(into);
        const path = `${folder}/${file.name}`;
        const there = app.vault.getAbstractFileByPath(path);
        if (there) { new Notice(`${file.path} can't move to ${folder}: ${there.path} is already there. Rename one of them, then run Invoice again.`, 0); return false; }
        await this.makeFolders(folder);
        await app.fileManager.renameFile(file, path);
        if (!plainday.ProjectNotes.isClient(file)) await this.addClientTag(file);
        return true;
    }

    // The billed note is in a client folder but not tagged `client`: asks to tag it. Resolves false when it isn't.
    /**
     * @param {TFile} file
     * @returns {Promise<boolean>}
     */
    async tagClient(file) {
        const pick = await this.choose("Tag as a client?", `${file.basename} isn't tagged as a client yet. Tag it?`, [["cancel", "Cancel"], ["tag", "Tag it", true]]);
        if (pick !== "tag") return false;
        await this.addClientTag(file);
        return true;
    }

    // Adds `client` to a note's `tags`, keeping the ones it has, and waits for the metadata cache to read it
    /** @param {TFile} file */
    async addClientTag(file) {
        const read = this.nextChange(file);
        await app.fileManager.processFrontMatter(file, (/** @type {Record<string, unknown>} */ fm) => {
            const key = Object.keys(fm).find((k) => k.toLowerCase() === "tags") ?? "tags";
            const tags = /** @type {unknown[]} */ ([]).concat(fm[key] ?? []).filter((t) => t !== null && t !== "");
            if (!tags.some((t) => String(t).replace(/^#/, "").toLowerCase() === "client")) fm[key] = [...tags, "client"];
        });
        await read;
    }

    // Sets `key` on `file` to a link to `target`, as Obsidian would write it from `file`, with `alias` when there
    // is one: the property as it's already spelled, and the first item of a list. Waits for the metadata cache,
    // which readBillTo reads, to take it.
    /**
     * @param {TFile} file
     * @param {string} key
     * @param {TFile} target
     * @param {string} [alias]
     */
    async setLink(file, key, target, alias = "") {
        const link = `[[${[app.metadataCache.fileToLinktext(target, file.path, true), ...(alias ? [alias] : [])].join("|")}]]`;
        const read = this.nextChange(file);
        await app.fileManager.processFrontMatter(file, (/** @type {Record<string, unknown>} */ fm) => {
            const k = Object.keys(fm).find((x) => x.toLowerCase() === key) ?? key;
            const now = /** @type {unknown} */ (fm[k]);
            fm[k] = Array.isArray(now) && now.length > 1 ? [link, .../** @type {unknown[]} */ (now).slice(1)] : link;
        });
        await read;
    }

    // The list of clients to pick from, with a last row, "New client: <typed>", when what's typed isn't one of
    // their names. Resolves to the client picked, the name typed for a new one, or null.
    /**
     * @param {TFile[]} clients
     * @param {string} placeholder
     * @returns {Promise<TFile | string | null>}
     */
    pickOrNew(clients, placeholder) {
        /** @typedef {TFile | { typed: string }} Row */
        const names = new Set(clients.map((f) => f.basename.toLowerCase()));
        return new Promise((resolve) => {
            /** @type {TFile | string | null} */
            let picked = null;
            const modal = new (class extends FuzzySuggestModal {
                getItems() { return clients; }
                /** @param {Row} row */
                getItemText(row) { return "typed" in row ? `New client: ${row.typed}` : row.basename; }
                /** @param {string} query */
                getSuggestions(query) {
                    const hits = /** @type {FuzzyMatch<Row>[]} */ (super.getSuggestions(query));
                    const typed = plainday.ProjectNotes.nameOf(query);
                    if (typed && !names.has(typed.toLowerCase())) hits.push({ item: { typed }, match: { score: 0, matches: [] } });
                    return hits;
                }
                /** @param {Row} row */
                onChooseItem(row) { picked = "typed" in row ? row.typed : row; }
                // Obsidian closes the modal before it reports the choice
                onClose() { window.setTimeout(() => resolve(picked), 0); }
            })(app);
            modal.setPlaceholder(placeholder);
            modal.open();
        });
    }

    // `path` with each folder the vault already has spelled as it is there, matched in any case: on a
    // Mac, createFolder refuses a folder that differs from one it has only in case
    /**
     * @param {string} path
     * @returns {string}
     */
    realFolder(path) {
        let parent = app.vault.getRoot();
        return path.split("/").map((part) => {
            const folders = (parent?.children ?? []).filter((c) => c.children);
            const have = folders.find((c) => c.name === part) ?? folders.find((c) => c.name.toLowerCase() === part.toLowerCase());
            parent = have ?? null;
            return have ? have.name : part;
        }).join("/");
    }

    // The invoice folder changing in Settings from `from` to `to` (OBS-344): Plainday reads only the folder
    // the setting names, so the invoices (notes tagged `invoice`) in the old one and its folders move into the
    // new one, where they keep their folders under it, with Obsidian's rename so links to them follow. When
    // there are any, it asks first (Brian, 12/1: an invoice left behind stops counting, so there's no reason to
    // leave one): Cancel keeps the folder as it was, and Move calls `store`, which saves the new folder and says
    // whether it took, then moves them. With none, it only calls `store`. One whose place in the new folder is
    // taken stays, and a notice names it. Resolves to how many moved, or null when Cancel kept the old folder.
    /**
     * @param {string} from
     * @param {string} to
     * @param {() => Promise<boolean>} store
     * @returns {Promise<number | null>}
     */
    async changeFolder(from, to, store) {
        const was = from ? app.vault.getFolderByPath(this.realFolder(from)) : null;
        const tr = plainday.TimeReport;
        /** @type {TFile[]} */
        const found = [];
        /** @typedef {{ path: string, children?: Node[], extension?: string }} Node */
        const walk = (/** @type {Node} */ folder) => {
            for (const c of folder.children ?? []) {
                if (c.children) { walk(c); continue; }
                const file = /** @type {TFile} */ (/** @type {unknown} */ (c));
                const fm = c.extension === "md" ? app.metadataCache.getFileCache(file)?.frontmatter : null;
                if (fm && tr.tagsOf({ frontmatter: fm }).includes("invoice")) found.push(file);
            }
        };
        if (was && to) walk(/** @type {Node} */ (/** @type {unknown} */ (was)));
        if (was && found.length) {
            const pick = await this.choose("Move your invoices?", [
                `${found.length === 1 ? "1 invoice" : `${found.length} invoices`} will be moved from ${was.path} to ${to}.`,
            ], [["cancel", "Cancel"], ["move", "Move", true]]);
            if (pick !== "move") return null;
        }
        if (!(await store()) || !was || !found.length) return 0;
        const into = this.realFolder(to);
        /** @type {string[]} */
        const stayed = [];
        let moved = 0;
        for (const file of found) {
            const path = `${into}/${file.path.slice(was.path.length + 1)}`;
            if (app.vault.getAbstractFileByPath(path)) { stayed.push(file.basename); continue; }
            try {
                await this.makeFolders(path.slice(0, path.lastIndexOf("/")));
                await app.fileManager.renameFile(file, path);
                moved++;
            } catch (e) {
                console.error(`Invoice: couldn't move ${file.path}`, e);
                stayed.push(file.basename);
            }
        }
        if (stayed.length) new Notice(`${stayed.join(", ")} stayed in ${was.path}: ${into} already has ${stayed.length === 1 ? "a note of that name" : "notes of those names"}, or the move failed. Move ${stayed.length === 1 ? "it" : "them"} yourself.`, 0);
        return moved;
    }

    // Makes the folders `path` needs, one at a time
    /** @param {string} path */
    async makeFolders(path) {
        let at = "";
        for (const part of path.split("/")) {
            at = at ? `${at}/${part}` : part;
            const have = app.vault.getAbstractFileByPath(at);
            if (!have) await app.vault.createFolder(at);
            else if (!have.children) throw new Error(`${at} is a file, not a folder`);
        }
    }

    // Raises the last invoice number in Plainday's settings to `n`, never lowering it. Should that fail,
    // the new note still holds its number, which the next run counts, so no number is given twice.
    /**
     * @param {number} n
     * @param {string} name
     */
    async raiseLastNumber(n, name) {
        try {
            await plainday.Settings.raiseLastNumber(n);
        } catch (e) {
            console.error("Invoice: couldn't raise the last invoice number", e);
            new Notice(`${name} is made, but the last invoice number in ${Invoice.SETTINGS_PLACE} couldn't be set to ${n} (${e.message}); set it there by hand`, 0);
        }
    }

    // A confirmation item's text around its links: [{ text }] and [{ link, text }], a [[link|alias]]
    // showing its alias
    /** @param {string} text */
    linkParts(text) {
        const s = String(text), /** @type {{ text: string, link?: string }[]} */ out = [], re = /\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g;
        let at = 0, /** @type {RegExpExecArray | null} */ m;
        while ((m = re.exec(s))) {
            if (m.index > at) out.push({ text: s.slice(at, m.index) });
            out.push({ link: m[1], text: m[2] ?? m[1] });
            at = m.index + m[0].length;
        }
        if (at < s.length) out.push({ text: s.slice(at) });
        return out;
    }

    // Shows what an invoice would bill, and asks. Resolves true to create it.
    /**
     * @param {string} project
     * @param {string} through
     * @param {Selection} sel
     * @param {Model} model
     * @param {TimeReport} tr
     * @param {Billing} billing
     * @returns {Promise<boolean>}
     */
    confirm(project, through, sel, model, tr, billing) {
        const hours = sel.entries.reduce((s, e) => s + tr.rounded(e.minutes), 0);
        const rows = billing.rows(billing.snapshot(sel.entries, model, tr));
        const cents = rows.reduce((s, r) => s + r.amount, 0);
        const fix = [...this.beforeSendingItems({ ...sel, heldBack: [] }, tr), ...tr.problemLines(model, [], sel.projectProblems.filter((p) => tr.changesBilling(p)), [], (/** @type {string} */ p) => tr.basename(p)).map((l) => l.replace(/^- /, ""))];
        return new Promise((resolve) => {
            let go = false, /** @type {string | null} */ opening = null;
            const modal = new (class extends Modal {
                onClose() {
                    window.setTimeout(() => {
                        resolve(go);
                        if (!opening) return;
                        // Only a note that's there: opening a missing one would make it, outside its
                        // folder. A heading or block after # is kept for opening, not for finding it.
                        const path = opening.split("#")[0];
                        if (!path) return;
                        if (app.metadataCache.getFirstLinkpathDest(path, "")) app.workspace.openLinkText(opening, "", false);
                        else new Notice(`There's no note ${path} in the vault`);
                    }, 0);
                }
                // Focused once the modal is open, a frame later (OBS-50): Cancel when something needs fixing
                onOpen() { window.requestAnimationFrame(() => (fix.length ? cancel : create).buttonEl.focus()); }
            })(app);
            modal.titleEl.setText(`Invoice ${tr.basename(project)} through ${this.md(through)}?`);
            // Selectable, so a missing entry's task and note can be copied back into its daily note
            modal.contentEl.addClass("plainday-selectable");
            const section = (/** @type {string} */ title, /** @type {string[]} */ items) => {
                if (!items.length) return;
                modal.contentEl.createEl("h4", { text: title });
                const ul = modal.contentEl.createEl("ul");
                for (const i of items) {
                    const li = ul.createEl("li");
                    for (const part of this.linkParts(i)) {
                        if (!part.link) {
                            // Quoted text, a line or a billed task, shows as code, as in a note
                            part.text.split(/`([^`]*)`/).forEach((t, n) => (n % 2 ? li.createEl("code", { text: t }) : li.appendText(t)));
                            continue;
                        }
                        // A link closes this without making the draft, and opens its note (OBS-215)
                        li.createEl("a", { text: part.text, cls: "internal-link" }).addEventListener("click", (ev) => {
                            ev.preventDefault();
                            opening = part.link;
                            modal.close();
                        });
                    }
                }
            };
            section("Fix first?", fix);
            section("Held back", this.beforeSendingItems({ problems: [], changed: [], heldBack: sel.heldBack }, tr).map((i) => i.replace(/^Held back: /, "")));
            section("Not billed by the hour", sel.notHourly.map((p) => tr.basename(p)));
            section("To bill", [
                `${this.md(sel.entries[0].date)} – ${this.md(through)}: ${sel.entries.length} ${sel.entries.length === 1 ? "entry" : "entries"}, ${tr.hours(hours)} hours, ${tr.money(cents)}`,
                ...(sel.cap ? [`This brings ${tr.basename(project)} to ${tr.hours(sel.cap.used)} of its ${tr.hours(sel.cap.cap)} hours`] : []),
            ]);
            const row = modal.contentEl.createDiv({ cls: "modal-button-container" });
            const cancel = new ButtonComponent(row).setButtonText("Cancel").onClick(() => modal.close());
            const create = new ButtonComponent(row).setButtonText(fix.length ? "Create anyway" : "Create draft").setCta().onClick(() => { go = true; modal.close(); });
            modal.open();
        });
    }

    // Asks a yes-or-no question with named buttons. Resolves to the picked button's key, or null. `more`
    // adds to the box below the text (a choice of folder).
    /**
     * @param {string} title
     * @param {string | string[]} text
     * @param {[key: string, label: string, cta?: boolean][]} buttons
     * @param {(el: HTMLElement) => void} [more]
     * @returns {Promise<string | null>}
     */
    choose(title, text, buttons, more) {
        return new Promise((resolve) => {
            /** @type {string | null} */
            let picked = null;
            /** @type {ButtonComponent[]} */
            const made = [];
            const modal = new (class extends Modal {
                onClose() { window.setTimeout(() => resolve(picked), 0); }
                // Focused once the modal is open, a frame later (OBS-50): the last button
                onOpen() { window.requestAnimationFrame(() => made.at(-1)?.buttonEl.focus()); }
            })(app);
            modal.titleEl.setText(title);
            for (const line of /** @type {string[]} */ ([]).concat(text)) modal.contentEl.createEl("p", { text: line });
            more?.(modal.contentEl);
            const row = modal.contentEl.createDiv({ cls: "modal-button-container" });
            for (const [key, label, cta] of buttons) {
                const b = new ButtonComponent(row).setButtonText(label).onClick(() => { picked = key; modal.close(); });
                if (cta) b.setCta();
                made.push(b);
            }
            modal.open();
        });
    }

    // ---------------------------------------------------------------- on an invoice note

    /**
     * @param {TFile} file
     * @param {TimeReport} tr
     * @param {Billing} billing
     */
    async actions(file, tr, billing) {
        const text = await tr.textOf(file);
        if (!billing.hasBilled(text)) {
            new Notice("This note has no Billed entries, so Invoice leaves it alone");
            return;
        }
        const index = tr.appIndex();
        const invoice = billing.readInvoice({ path: file.path, props: await this.propsOf(file, tr), text }, tr, index);
        const choices = /** @type {Record<string, [string, string][]>} */ ({
            draft: [["rebuild", "Rebuild from the daily notes"], ["sent", "Mark sent"]],
            sent: [["check", "Check for changes"], ["paid", "Mark paid"], ["cancel", "Cancel invoice"]],
            paid: [["check", "Check for changes"]],
        })[invoice.status] ?? [["check", "Check for changes"]];
        if (invoice.status === "canceled") { new Notice(`${invoice.name} is canceled; its entries are unbilled again`); return; }
        const pick = await this.pickAction(invoice, choices);
        if (!pick) return;
        if (!this.ready(tr, index)) return;
        if (pick === "rebuild") await this.rebuild(file, invoice, text, tr, billing, index);
        if (pick === "sent") await this.markSent(file, invoice, tr, billing, index);
        if (pick === "paid") await this.mark(file, invoice, tr, { status: "paid", key: "paid", title: "Paid on" }, billing);
        if (pick === "cancel") await this.cancel(file, invoice, tr, billing);
        if (pick === "check") await this.check(file, invoice, tr, billing, index);
    }

    /**
     * @param {InvoiceNote} invoice
     * @param {[string, string][]} choices
     * @returns {Promise<string | null>}
     */
    pickAction(invoice, choices) {
        return new Promise((resolve) => {
            /** @type {string | null} */
            let picked = null;
            const modal = new (class extends FuzzySuggestModal {
                getItems() { return choices; }
                /** @param {[string, string]} c */
                getItemText(c) { return c[1]; }
                /** @param {[string, string]} c */
                onChooseItem(c) { picked = c[0]; }
                onClose() { window.setTimeout(() => resolve(picked), 0); }
            })(app);
            modal.setPlaceholder(`${invoice.name} is ${invoice.status}: what next? (Esc: cancel)`);
            modal.open();
        });
    }

    // Writes the whole new text of an invoice note: through its editor when it's open (the editor can be
    // ahead of the file), else in one step that refuses if the file changed since `before` was read.
    // An open editor that doesn't take the change, as with a table cell selected (OBS-238), says so.
    /**
     * @param {TFile} file
     * @param {string} before
     * @param {string} after
     * @param {TimeReport} tr
     * @returns {Promise<boolean>}
     */
    async write(file, before, after, tr) {
        if (before === after) return true;
        const view = this.editorOf(file);
        if (view) {
            if (view.editor.getValue() !== before) { new Notice("The invoice changed while Invoice was working; run it again"); return false; }
            if (tr.applyInEditor(view.editor, [this.changed(before, after)])) return true;
            new Notice("The open invoice didn't take the change; click outside its tables and run Invoice again", 0);
            return false;
        }
        let ok = true;
        await app.vault.process(file, (current) => {
            if (current !== before) { ok = false; return current; }
            return after;
        });
        if (!ok) new Notice("The invoice changed while Invoice was working; run it again");
        return ok;
    }

    // The open editor showing `file`, or null
    /**
     * @param {TFile} file
     * @returns {FoldView | null}
     */
    editorOf(file) {
        return app.workspace.getLeavesOfType("markdown").map((l) => /** @type {FoldView} */ (l.view)).find((v) => v?.file === file && v.editor) ?? null;
    }

    // The part of `before` that `after` replaces: before[start, end) becomes `text`
    /**
     * @param {string} before
     * @param {string} after
     */
    changed(before, after) {
        let start = 0;
        while (start < before.length && start < after.length && before[start] === after[start]) start++;
        let tail = 0;
        while (tail < before.length - start && tail < after.length - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
        return { start, end: before.length - tail, text: after.slice(start, after.length - tail) };
    }

    // write(), keeping the note's folds, Billed entries' among them. An open editor moves them itself;
    // a closed note's saved folds are for its old lines (a check block, a property), so they move here,
    // as TimeReport moves a report's.
    /**
     * @param {TFile} file
     * @param {string} before
     * @param {string} after
     * @param {TimeReport} tr
     * @param {Billing} billing
     * @returns {Promise<boolean>}
     */
    async writeKeepingFold(file, before, after, tr, billing) {
        const saved = this.editorOf(file) ? null : app.foldManager.load(file);
        if (!(await this.write(file, before, after, tr))) return false;
        if (!saved || saved.lines !== before.split("\n").length) return true;
        let { start, end, text } = this.changed(before, after);
        // shiftFolds reads an insert as going in after its line: lines put in at the start of one (a new
        // check block, above the title) go in at the end of the line before, the same text
        if (start === end && start > 0 && before[start - 1] === "\n" && text.endsWith("\n")) {
            start--; end--;
            text = `\n${text.slice(0, -1)}`;
        }
        await app.foldManager.save(file, { folds: tr.shiftFolds(saved.folds ?? [], before, start, end, text), lines: after.split("\n").length });
        return true;
    }

    // ---------------------------------------------------------------- folding Billed entries (OBS-145)

    // The Billed entries heading's fold in `text`, as Obsidian keeps folds: { from, to }, 0-based lines
    // from the heading to its section's last line that isn't blank. Null without one.
    /**
     * @param {string} text
     * @param {Billing} billing
     * @returns {Fold | null}
     */
    billedFold(text, billing) {
        const lines = String(text ?? "").split("\n");
        const from = lines.findIndex((l) => billing.isHeading(l));
        if (from === -1) return null;
        let to = from + 1;
        while (to < lines.length && !/^#{1,2}\s/.test(lines[to])) to++;
        to--;
        while (to > from && !lines[to].trim()) to--;
        return to > from ? { from, to } : null;
    }

    // The note's folds as shown, when it's open, else as last saved: { folds, lines }, or null
    /**
     * @param {TFile} file
     * @returns {FoldInfo | null}
     */
    foldInfo(file) {
        const view = app.workspace.getLeavesOfType("markdown").map((l) => /** @type {FoldView} */ (l.view)).find((v) => v?.file === file);
        return (view ? view.currentMode.getFoldInfo?.() : app.foldManager.load(file)) ?? null;
    }

    // Folds Billed entries in `text`, the note's new text. An open view folds it too, keeping the folds
    // its editor moved with the write; a closed note keeps only its folded properties, since its saved
    // folds were for the old text (and Obsidian takes saved folds only for a note of as many lines).
    /**
     * @param {TFile} file
     * @param {string} text
     * @param {Billing} billing
     */
    async foldBilled(file, text, billing) {
        const fold = this.billedFold(text, billing);
        if (!fold) return;
        const lines = String(text).split("\n").length;
        const view = this.editorOf(file);
        const now = this.foldInfo(file);
        const kept = (now?.folds ?? []).filter((f) => f.from !== fold.from && ((view && now.lines === lines) || (f.from === 0 && f.to === 0)));
        const info = { folds: [...kept, fold].sort((a, b) => a.from - b.from), lines };
        if (view) window.setTimeout(() => view.currentMode.applyFoldInfo?.(info), 50);
        await app.foldManager.save(file, info);
    }

    // A draft rebuilt from the daily notes as they are now, through its period_end, keeping the
    // descriptions you changed and anything you added to its frontmatter
    /**
     * @param {TFile} file
     * @param {InvoiceNote} invoice
     * @param {string} text
     * @param {TimeReport} tr
     * @param {Billing} billing
     * @param {ReportIndex} index
     */
    async rebuild(file, invoice, text, tr, billing, index) {
        if (!invoice.periodEnd) { new Notice(`${invoice.name} has no period_end to rebuild through; set it first`); return; }
        if (!invoice.project) { new Notice(`${invoice.name} has no project`); return; }
        if (tr.isArchived(invoice.project)) { new Notice(`${tr.basename(invoice.project)} is archived, so it isn't invoiced`); return; }
        const settings = this.settings({ folder: false });
        if (!settings) return;
        // Offers to tag or move the billed note, as a new invoice does, and asks nothing else (OBS-369)
        const billed = await this.whoBills(invoice.project, tr, index, { ask: false });
        if (!billed) return;
        // Read again: a move can rewrite the draft's own link to who it bills
        text = await tr.textOf(file);
        const working = new Notice("Rebuilding…", 0);
        let model, sel;
        try {
            ({ model } = await tr.currentModel({ index }));
            const ledger = billing.ledger(model.billing.invoices, { except: file.path });
            sel = billing.select(model, tr, index, { project: invoice.project, through: invoice.periodEnd, ledger });
        } finally { working.hide(); }
        if (!this.billable(invoice.project, model, sel, tr, billing, invoice.periodEnd, { rebuild: true })) return;
        const linkText = (/** @type {string} */ p) => { const f = app.vault.getFileByPath(p); return f ? app.metadataCache.fileToLinktext(f, file.path, true) : tr.basename(p); };
        const props = index.props(invoice.project) ?? {};
        const entries = billing.snapshot(sel.entries, model, tr);
        const rows = billing.rows(entries);
        const minutes = rows.reduce((s, r) => s + r.minutes, 0), cents = rows.reduce((s, r) => s + r.amount, 0);
        const d = {
            name: invoice.name, invoiceDate: invoice.invoiceDate ?? /** @type {MomentFn} */ (moment)().format("YYYY-MM-DD"), minutes, cents,
            from: settings, billTo: { name: billed.billingName, address: billed.address },
            projectCode: String(tr.prop(props, "project_code") ?? "").trim(), requestedBy: String(tr.prop(props, "requested_by") ?? "").trim(),
            terms: String(tr.prop(props, "terms") ?? "").trim() || settings.terms, paymentNote: settings.paymentNote,
            billed: entries, linkText, descriptions: this.keepDescriptions(text, invoice.rows.map((r) => ({ ...r })), billing, tr),
            check: this.beforeSending(sel, tr, billed),
            // The freezes its tables hold now, so one you set or took off stays (OBS-238)
            freezes: tr.freezesIn(this.split(text).body.split(/\r?\n/)),
        };
        // Who it bills too, so a draft from before OBS-109 moves to its project's `bill_to`; its name stays
        const front = this.rebuiltFront(this.split(text).front, billed, linkText, { period_start: sel.entries[0].date, hours: tr.hours(minutes), total: (cents / 100).toFixed(2) });
        const nl = text.includes("\r\n") ? "\r\n" : "\n";
        const after = `${front}${nl}${this.body(d, tr, billing).replace(/\n/g, nl)}`;
        if (!(await this.write(file, text, after, tr))) return;
        await this.foldBilled(file, after, billing);
        new Notice(`${invoice.name} rebuilt: ${tr.hours(minutes)} hours, ${tr.money(cents)}`);
        await this.refreshReport();
    }

    // Marks a draft sent, after offering to rebuild one that no longer matches the daily notes
    /**
     * @param {TFile} file
     * @param {InvoiceNote} invoice
     * @param {TimeReport} tr
     * @param {Billing} billing
     * @param {ReportIndex} index
     */
    async markSent(file, invoice, tr, billing, index) {
        const { model } = await tr.currentModel({ index });
        const result = billing.changes(invoice, model, tr, index, model.billing.ledger);
        const stale = result.changes.filter((c) => c.kind !== "wording").length + result.late.length;
        // An archived project's draft can't be rebuilt (OBS-213), so it isn't offered
        if (stale && !tr.isArchived(invoice.project)) {
            const pick = await this.choose(`${invoice.name} is out of date`, [
                `${stale} ${stale === 1 ? "entry has" : "entries have"} changed or been logged in its period since the draft was made.`,
                "Rebuild it first, so it bills what the daily notes say now?",
            ], [["cancel", "Cancel"], ["send", "Mark sent anyway"], ["rebuild", "Rebuild", true]]);
            if (pick === "rebuild") { await this.rebuild(file, invoice, await tr.textOf(file), tr, billing, index); return; }
            if (pick !== "send") return;
        }
        // The invoice date is the day it's sent: set with the status, on the property and where it prints
        await this.mark(file, invoice, tr, { status: "sent", key: "invoice_date", title: "Invoice date (the day it's sent)", dropCheck: true, printed: true }, billing);
    }

    // Sets the status, and the date it happened, then refreshes the timesheets. `printed` also puts the
    // date where the invoice prints it.
    /**
     * @param {TFile} file
     * @param {InvoiceNote} invoice
     * @param {TimeReport} tr
     * @param {{ status: string, key: string, title: string, dropCheck?: boolean, printed?: boolean }} how
     * @param {Billing} billing
     */
    async mark(file, invoice, tr, { status, key, title, dropCheck = false, printed = false }, billing) {
        const date = await this.askDate(title);
        if (!date) return;
        const before = await tr.textOf(file);
        let after = this.setStatus(before, status, { [key]: date });
        if (after === null) { new Notice(`${invoice.name} has no frontmatter`); return; }
        if (printed) after = this.setPrintedDate(after, date);
        if (dropCheck) after = this.placeCheck(after, null);
        if (!(await this.writeKeepingFold(file, before, after, tr, billing))) return;
        new Notice(`${invoice.name} marked ${status} on ${this.md(date)}`);
        await this.refreshReport();
    }

    /**
     * @param {TFile} file
     * @param {InvoiceNote} invoice
     * @param {TimeReport} tr
     * @param {Billing} billing
     */
    async cancel(file, invoice, tr, billing) {
        const pick = await this.choose(`Cancel ${invoice.name}?`, "Its entries become unbilled again, for the next invoice. The note stays, marked canceled.",
            [["keep", "Keep it"], ["cancel", "Cancel invoice", true]]);
        if (pick !== "cancel") return;
        const before = await tr.textOf(file);
        const after = this.setStatus(before, "canceled");
        if (after === null) { new Notice(`${invoice.name} has no frontmatter`); return; }
        if (!(await this.writeKeepingFold(file, before, after, tr, billing))) return;
        new Notice(`${invoice.name} canceled`);
        await this.refreshReport();
    }

    // Writes what changed since the invoice was made into its check block
    /**
     * @param {TFile} file
     * @param {InvoiceNote} invoice
     * @param {TimeReport} tr
     * @param {Billing} billing
     * @param {ReportIndex} index
     */
    async check(file, invoice, tr, billing, index) {
        if (tr.isArchived(invoice.project)) { new Notice(`${invoice.name} is archived; not checked`); return; }
        if (invoice.problem) { new Notice(`${invoice.name} ${invoice.problem}; fix it first`, 0); return; }
        const { model } = await tr.currentModel({ index });
        const result = billing.changes(invoice, model, tr, index, model.billing.ledger);
        const items = this.changeItems(result, tr);
        const billingChanges = result.changes.filter((c) => c.kind !== "wording").length;
        const stamp = tr.shortDate(/** @type {MomentFn} */ (moment)().format("YYYY-MM-DD"));
        const title = billingChanges || result.late.length ? `Changed since invoiced · checked ${stamp}` : `No changes since invoiced · checked ${stamp}`;
        const before = await tr.textOf(file);
        if (!(await this.writeKeepingFold(file, before, this.placeCheck(before, this.checkLines(title, items)), tr, billing))) return;
        new Notice(billingChanges || result.late.length ? `${invoice.name}: ${billingChanges} changed, ${result.late.length} logged since` : `${invoice.name}: no changes since invoiced`);
    }
}
