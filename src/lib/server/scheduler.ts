import { promises as fs } from "fs";
import path from "path";
import { deleteOldErrors, deleteOldDesignEmails, deleteOldEvents, deleteUnorderedDesigns, deleteUnusedPhotos, listOrdersByStatus, listOrdersDueForPrint, rendersDir, updateOrder } from "./db";
import { processPaidOrders, ROLE, sendToPrint } from "./fulfil";
import { alertAdmin, sendOrderEmail } from "./email";
import { publicUrl } from "./urls";
import { getCosts, refreshCosts } from "./prodigiCosts";
import { logError } from "./log";
import { etsyJob } from "./etsy";
import { watchProdigiCatalogue } from "./prodigiCheck";

// Background jobs, started once when the server boots (see src/instrumentation.ts).
// State lives in the database, so nothing is lost if the server restarts.
let started = false;

async function sendDueOrders() {
  for (const o of await listOrdersDueForPrint(new Date().toISOString())) await sendToPrint(o.id);
}

/** Retention promised in the privacy policy. */
async function cleanUp() {
  const day = 24 * 3600_000;
  const designs = await deleteUnorderedDesigns(new Date(Date.now() - 90 * day).toISOString());
  // Photos go with the last map that uses them (a photo never saved in a map: 90 days after it was added).
  const photos = await deleteUnusedPhotos(new Date(Date.now() - 90 * day).toISOString());
  await deleteOldEvents(new Date(Date.now() - 400 * day).toISOString()); // analytics: about 13 months
  await deleteOldErrors(new Date(Date.now() - 365 * day).toISOString());
  await deleteOldDesignEmails(new Date(Date.now() - 365 * day).toISOString()); // "email me my design": 12 months
  const dir = await rendersDir();
  let files = 0;
  for (const f of await fs.readdir(dir)) {
    const st = await fs.stat(path.join(dir, f));
    if (Date.now() - st.mtimeMs > 365 * day) {
      await fs.unlink(path.join(dir, f));
      files++;
    }
  }
  if (designs || files || photos) console.log(`[cleanup] removed ${designs} unordered designs, ${photos} unused photos, ${files} old print files`);
}

/**
 * A render interrupted by a restart: put it back in the queue. Only one worker runs, so this is safe.
 * Running out of memory kills the whole process, so the render's own lighter retry never runs: count
 * the crashes, render lighter next time (fulfil.ts), and stop after three rather than crash forever
 * (which would also hold up every other order).
 */
async function requeueInterrupted() {
  for (const o of await listOrdersByStatus("rendering")) {
    const crashes = (o.renderCrashes ?? 0) + 1;
    if (crashes < 3) {
      await updateOrder(o.id, { status: "paid", renderCrashes: crashes });
      continue;
    }
    await updateOrder(o.id, { status: "failed", renderCrashes: crashes, error: "The print file kept running out of memory (3 tries)" });
    await alertAdmin(`Order ${o.id}: print file keeps running out of memory`, `The worker restarted 3 times while making the print file for order ${o.id}, so it has stopped trying.\n\nRetry it from the admin page once there's more memory (or lighter settings).`);
    await sendOrderEmail(o.id, "delayed");
  }
}

/**
 * Uptime: the worker checks the public site every 5 minutes and emails us after 3 failures
 * in a row (about 15 minutes down), then again when it's back. If Render itself is down the
 * worker is too, so an outside monitor on /api/health is still worth having.
 */
let failures = 0;
let alerted = false;
async function checkSite() {
  let ok = false;
  try {
    const r = await fetch(`${publicUrl()}/api/health`, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    ok = r.ok && (await r.json()).ok === true;
  } catch {}
  if (ok) {
    if (alerted) await alertAdmin("mapsie.shop is back up", `The site answered its health check again at ${new Date().toISOString()}.`);
    failures = 0;
    alerted = false;
    return;
  }
  failures++;
  if (failures >= 3 && !alerted) {
    alerted = true;
    await alertAdmin("mapsie.shop looks down", `${publicUrl()}/api/health has failed ${failures} checks in a row (5 minutes apart). Check the Render dashboard.`);
  }
}

/**
 * The one reminder people asked for when they emailed themselves their design: a day
 * later, unless they've ordered or unsubscribed. Only the latest request per address.
 */
async function sendDesignReminders() {
  const { listDueReminders, markReminded, isOptedOut, orderedSince, getDesign } = await import("./db");
  const { sendDesignReminderEmail } = await import("./email");
  const day = 24 * 3600_000;
  const due = await listDueReminders(new Date(Date.now() - 7 * day).toISOString(), new Date(Date.now() - day).toISOString());
  const latest = new Map<string, (typeof due)[number]>();
  for (const r of due) latest.set(r.email, r); // oldest first, so the last wins
  for (const r of due) if (latest.get(r.email) !== r) await markReminded(r.id);
  for (const r of latest.values()) {
    await markReminded(r.id); // first, so a failure never means two emails
    if ((await isOptedOut(r.email)) || (await orderedSince(r.email, r.createdAt))) continue;
    const d = await getDesign(r.designId);
    if (d) await sendDesignReminderEmail(r, d.title ?? "");
  }
}

/** Checkout follow-ups (opted in at checkout): one email an hour after, unless they've paid since. */
async function sendCheckoutFollowups() {
  const { listDueFollowups, markReminded, isOptedOut, orderedSince, getDesign } = await import("./db");
  const { sendCheckoutFollowupEmail } = await import("./email");
  const hour = 3600_000;
  const due = await listDueFollowups(new Date(Date.now() - 48 * hour).toISOString(), new Date(Date.now() - hour).toISOString());
  for (const r of due) {
    await markReminded(r.id); // first, so a failure never means two emails
    if ((await isOptedOut(r.email)) || (await orderedSince(r.email, r.createdAt))) continue;
    const d = await getDesign(r.designId);
    if (d) await sendCheckoutFollowupEmail(r, d.title ?? "");
  }
}

/** Runs on the worker (or the single server): renders, sends due orders, tidies up. */
export function startScheduler() {
  if (started) return;
  started = true;
  const safe = (fn: () => Promise<unknown>, name: string) => () => fn().catch((e) => logError(`job.${name}`, e));
  setTimeout(safe(async () => { await requeueInterrupted(); await processPaidOrders(); }, "render-queue"), 3_000);
  setInterval(safe(processPaidOrders, "render-queue"), 5_000);
  setInterval(safe(sendDueOrders, "print-queue"), 60_000);
  setInterval(safe(cleanUp, "cleanup"), 6 * 3600_000);
  // Prodigi's prices, once a day (also spots their promotions: see prodigiCosts.ts).
  setInterval(safe(refreshCosts, "costs"), 24 * 3600_000);
  // Everything we sell still matches Prodigi's catalogue (a renamed option would fail every such order).
  if (ROLE !== "web") {
    setInterval(safe(watchProdigiCatalogue, "prodigi-check"), 24 * 3600_000);
    setTimeout(safe(watchProdigiCatalogue, "prodigi-check"), 180_000);
  }
  setTimeout(safe(async () => { if (!(await getCosts())) await refreshCosts(); }, "costs"), 120_000);
  setTimeout(safe(sendDueOrders, "print-queue"), 5_000);
  setTimeout(safe(cleanUp, "cleanup"), 60_000);
  // Etsy: new orders and design reminders (does nothing until a shop is connected).
  setInterval(safe(etsyJob, "etsy"), 5 * 60_000);
  if (ROLE === "worker") setInterval(safe(checkSite, "uptime"), 5 * 60_000);
  setInterval(safe(sendDesignReminders, "design-reminders"), 30 * 60_000);
  setInterval(safe(sendCheckoutFollowups, "checkout-followups"), 10 * 60_000);
  // Review requests a few days after delivery.
  setInterval(safe(async () => (await import("./reviews")).sendReviewRequests(), "review-requests"), 3 * 3600_000);
  // Gift cards scheduled for a date (e.g. Christmas morning).
  setInterval(safe(async () => (await import("./giftcards")).sendDueGiftCards(), "gift-cards"), 15 * 60_000);
  setTimeout(safe(etsyJob, "etsy"), 30_000);
}
