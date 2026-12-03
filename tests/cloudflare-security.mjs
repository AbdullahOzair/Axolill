import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const origin = new URL(process.env.AXONILL_TEST_URL ?? "http://localhost:8791");
assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname), "Use an isolated local Worker");

if (process.argv.includes("--prepare")) {
  const directory = path.join(root, ".wrangler", "security-check-" + randomUUID());
  mkdirSync(directory, { recursive: true });
  const configFile = path.join(root, "wrangler.jsonc");
  const { config } = ts.parseConfigFileTextToJson(configFile, readFileSync(configFile, "utf8"));
  delete config.account_id;
  delete config.routes;
  delete config.$schema;
  config.name = "axonill-security-test";
  config.workers_dev = false;
  config.main = path.resolve(root, config.main);
  config.assets.directory = path.resolve(root, config.assets.directory);
  config.d1_databases[0].migrations_dir = path.resolve(root, config.d1_databases[0].migrations_dir);
  writeFileSync(path.join(directory, "wrangler.json"), JSON.stringify(config, null, 2));
  writeFileSync(path.join(directory, ".dev.vars"), [
    "BETTER_AUTH_URL=" + origin.origin,
    "GOOGLE_CLIENT_ID=local-test-id",
    "GOOGLE_CLIENT_SECRET=" + randomBytes(32).toString("hex"),
    "BETTER_AUTH_SECRET=" + randomBytes(32).toString("hex"),
    "GOOGLE_CALENDAR_TOKEN_KEY=" + randomBytes(32).toString("hex"),
    "CAL_WEBHOOK_SECRET=" + randomBytes(32).toString("hex"),
  ].join("\n") + "\n");
  execFileSync(process.execPath, [
    path.join(root, "node_modules", "wrangler", "bin", "wrangler.js"),
    "d1", "migrations", "apply", "DB", "--local",
  ], { cwd: directory, stdio: ["ignore", "pipe", "pipe"] });
  console.log(directory);
  process.exit(0);
}

const fixture = path.resolve(process.env.AXONILL_TEST_FIXTURE ?? "");
assert.equal(path.dirname(fixture), path.join(root, ".wrangler"));
assert.ok(path.basename(fixture).startsWith("security-check-"));
const config = JSON.parse(readFileSync(path.join(fixture, "wrangler.json"), "utf8"));
assert.ok(config.workers_dev === false && !config.account_id && !config.routes,
  "Use an isolated Wrangler config without production routes");

function localRequest(route, { cookies, method = "GET", body, headers = {} } = {}) {
  const outgoing = new Headers(headers);
  outgoing.set("connection", "close");
  if (cookies?.size) outgoing.set("cookie", [...cookies].map(([name, value]) => `${name}=${value}`).join("; "));
  if (method !== "GET" && !outgoing.has("origin")) outgoing.set("origin", origin.origin);
  if (body && !(body instanceof FormData) && !outgoing.has("content-type")) {
    outgoing.set("content-type", "application/json");
  }
  return fetch(new URL(route, origin), {
    method,
    body: body instanceof FormData || typeof body === "string" ? body : JSON.stringify(body),
    headers: outgoing,
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
}

function updateCookies(jar, response) {
  for (const header of response.headers.getSetCookie()) {
    const pair = header.split(";")[0];
    const separator = pair.indexOf("=");
    const name = pair.slice(0, separator);
    const value = pair.slice(separator + 1);
    if (value) jar.set(name, value);
    else jar.delete(name);
  }
}

async function expectStatus(route, status, options) {
  const response = await localRequest(route, options);
  assert.equal(response.status, status, `${options?.method ?? "GET"} ${route}`);
  return response;
}

function provision(email, ...flags) {
  let stdout;
  try {
    stdout = execFileSync(process.execPath, [
      path.join(root, "node_modules", "tsx", "dist", "cli.mjs"),
      path.join(root, "scripts", "create-admin.ts"),
      email,
      ...flags,
    ], { cwd: fixture, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const reason = String(error.stderr ?? "").match(/^Wrangler could not execute the database batch.*$/m)?.[0];
    throw new Error(reason ?? "The local admin provisioning command failed.");
  }
  const generated = stdout.match(/Generated password \(shown once\): ([\w-]+)/)?.[1];
  assert.ok(generated, "Admin provisioning did not return a generated credential");
  return generated;
}

async function recoverLocalAdmin(email) {
  // Wrangler opens the same local SQLite state in a separate Workerd process.
  // Give the running local Worker time to finish its previous database request.
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    await delay(1500);
    try {
      return provision(email, "--reset-mfa");
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function authenticatorCode(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes = [];
  let buffer = 0;
  let bits = 0;
  for (const character of secret.toUpperCase().replace(/=+$/, "")) {
    const value = alphabet.indexOf(character);
    assert.ok(value >= 0, "Authenticator setup key was not base32");
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  return String((digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const run = randomUUID();
const homepage = await expectStatus("/", 200);
assert.equal(homepage.headers.get("x-content-type-options"), "nosniff");
assert.equal(homepage.headers.get("x-frame-options"), "DENY");
assert.ok(homepage.headers.has("content-security-policy-report-only"));
assert.match(homepage.headers.get("content-security-policy"), /frame-ancestors 'none'/);
const html = await homepage.text();
assert.ok(html.includes("Axonill") && html.includes("services") && html.includes("contact"));
await expectStatus("/admin", 307);
await expectStatus("/portal", 307);
const accessInventory = readFileSync(path.join(root, "docs", "security", "PROTECTED_ROUTES.md"), "utf8");
const protectedMethods = [...accessInventory.matchAll(/^\|\s*([A-Z, ]+)\|\s*`(\/api\/[^'`]+)`\s*\|\s*(?:Admin|Client|Session)\b/gm)]
  .filter(([, methods]) => /\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/.test(methods))
  .flatMap(([, methods, route]) => methods.split(",").map(method => ({
    method: method.trim(),
    route: route.replace(/\/\[\[\.\.\.[^\]]+\]\]/g, "").replace(/\[[^\]]+\]/g, "security-fixture"),
  })));
assert.ok(protectedMethods.length > 30, "The access inventory should supply the protected API cases");
for (const { route, method } of protectedMethods) await expectStatus(route, 401, { method });
await expectStatus("/api/media/leads/synthetic-unavailable-file", 401);
console.log(`Public homepage and security headers verified. Signed-out requests rejected across ${protectedMethods.length} protected API methods plus the mixed media route.`);

const client = new Map();
const clientEmail = `client-${run}@example.com`;
const signup = await expectStatus("/api/auth/sign-up/email", 200, {
  method: "POST",
  body: { name: "Security Test Client", email: clientEmail, password: randomBytes(24).toString("hex"), role: "admin" },
});
updateCookies(client, signup);
const registeredClient = (await signup.json()).user;
assert.equal(registeredClient.role, "client");
await expectStatus("/api/clients", 403, { cookies: client });
await expectStatus("/api/auth/two-factor/enable", 403, { method: "POST", cookies: client, body: {} });
await expectStatus("/portal", 200, { cookies: client });
await expectStatus("/portal/book", 200, { cookies: client });

const admin = new Map();
const preparedPath = path.join(fixture, "quotation-test-admin.json");
const preparedAdmin = existsSync(preparedPath) ? JSON.parse(readFileSync(preparedPath, "utf8")) : null;
const adminEmail = preparedAdmin?.email ?? `admin-${run}@example.com`;
let password = preparedAdmin?.password ?? provision(adminEmail);
const signIn = () => expectStatus("/api/auth/sign-in/email", 200, {
  method: "POST", cookies: admin, body: { email: adminEmail, password },
});
const login = await signIn();
const sessionCookies = login.headers.getSetCookie();
assert.ok(sessionCookies.some((header) => /HttpOnly/i.test(header) && /SameSite=Lax/i.test(header)));
if (origin.protocol === "https:") {
  assert.ok(sessionCookies.some((header) => /;\s*Secure(?:;|$)/i.test(header)));
}
updateCookies(admin, login);
if (process.env.AXONILL_TEST_ADMIN_MFA === "1") {
  await expectStatus("/api/clients", 401, { cookies: admin });
  await expectStatus("/api/messages/ticket", 401, { method: "POST", cookies: admin });
  const landing = await expectStatus("/admin", 307, { cookies: admin });
  assert.equal(landing.headers.get("location"), "/admin/enroll-mfa");
  await expectStatus("/admin/enroll-mfa", 200, { cookies: admin });
  const passwordOnly = new Map(admin);
  const setupResponse = await expectStatus("/api/auth/two-factor/enable", 200, {
    method: "POST", cookies: admin, body: { password },
  });
  updateCookies(admin, setupResponse);
  const setup = await setupResponse.json();
  const key = new URL(setup.totpURI).searchParams.get("secret");
  updateCookies(admin, await expectStatus("/api/auth/two-factor/verify-totp", 200, {
    method: "POST", cookies: admin, body: { code: authenticatorCode(key) },
  }));
  await expectStatus("/api/clients", 401, { cookies: passwordOnly });
  await expectStatus("/api/clients", 200, { cookies: admin });
  await expectStatus("/api/auth/two-factor/disable", 403, { method: "POST", cookies: admin, body: { password } });
  updateCookies(admin, await expectStatus("/api/auth/sign-out", 200, { method: "POST", cookies: admin }));
  const challenge = await signIn();
  updateCookies(admin, challenge);
  assert.equal((await challenge.json()).twoFactorRedirect, true);
  await expectStatus("/api/clients", 401, { cookies: admin });
  updateCookies(admin, await expectStatus("/api/auth/two-factor/verify-backup-code", 200, {
    method: "POST", cookies: admin, body: { code: setup.backupCodes[0] },
  }));
  await expectStatus("/api/clients", 200, { cookies: admin });
  await expectStatus("/admin", 200, { cookies: admin });
  console.log("Mandatory administrator MFA verified for enrollment, revoked sessions, API access, backup-code sign-in, and disable protection.");
  process.exit(0);
}
const clients = await expectStatus("/api/clients", 200, { cookies: admin });
assert.match(clients.headers.get("cache-control"), /private.*no-store/);
const dashboard = await expectStatus("/admin", 200, { cookies: admin });
assert.match(dashboard.headers.get("cache-control"), /private.*no-store/);

const privateProject = (await (await expectStatus("/api/projects", 201, {
  method: "POST", cookies: admin, body: {
    clientId: registeredClient.id, name: "Security fixture", service: "Test",
    startDate: "2026-01-01", targetDate: "2026-02-01",
  },
})).json()).project;
const uploadPath = `/api/projects/${privateProject.id}/files`;
const fileForm = new FormData();
fileForm.append("file", new Blob(["Security test document"], { type: "text/plain" }), "fixture.txt");
const privateUpload = await expectStatus(uploadPath, 201, { method: "POST", cookies: client, body: fileForm });
const downloadPath = `${uploadPath}/${(await privateUpload.json()).file.id}`;
const privateDownload = await expectStatus(downloadPath, 200, { cookies: client });
assert.equal(await privateDownload.text(), "Security test document");
assert.match(privateDownload.headers.get("content-disposition"), /^attachment/);
assert.match(privateDownload.headers.get("cache-control"), /private.*no-store/);
await expectStatus(downloadPath, 401);
const unrelatedClient = new Map();
const unrelatedSignup = await expectStatus("/api/auth/sign-up/email", 200, {
  method: "POST",
  body: { name: "Unrelated Test Client", email: `unrelated-${run}@example.com`, password: randomBytes(24).toString("hex") },
});
updateCookies(unrelatedClient, unrelatedSignup);
await expectStatus(downloadPath, 404, { cookies: unrelatedClient });
const ownedProjectPath = `/api/projects/${privateProject.id}`;
for (const route of [ownedProjectPath, uploadPath, `${ownedProjectPath}/milestones`]) {
  await expectStatus(route, 200, { cookies: client });
  await expectStatus(route, 404, { cookies: unrelatedClient });
}
assert.ok(!(await (await expectStatus("/api/projects", 200, { cookies: unrelatedClient })).json())
  .projects.some(item => item.id === privateProject.id));
const dueDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const milestoneResponse = await expectStatus(`${ownedProjectPath}/milestones`, 201, {
  method: "POST", cookies: admin, body: { title: "Private review", dueDate, status: "awaiting_approval" },
});
const milestonePath = `${ownedProjectPath}/milestones/${(await milestoneResponse.json()).milestone.id}`;
await expectStatus(milestonePath, 404, { method: "PATCH", cookies: unrelatedClient, body: { status: "approved" } });
await expectStatus(milestonePath, 200, { method: "PATCH", cookies: client, body: { status: "approved" } });
const invoiceResponse = await expectStatus("/api/invoices", 201, {
  method: "POST", cookies: admin, body: { projectId: privateProject.id, number: `SEC-${run}`, amount: 50, dueDate },
});
const invoiceId = (await invoiceResponse.json()).invoice.id;
await expectStatus(`/api/invoices/${invoiceId}`, 200, { cookies: client });
await expectStatus(`/api/invoices/${invoiceId}`, 404, { cookies: unrelatedClient });
assert.deepEqual((await (await expectStatus(`/api/invoices?projectId=${privateProject.id}`, 200,
  { cookies: unrelatedClient })).json()).invoices, []);
const requested = await expectStatus("/api/meetings/request", 201, {
  method: "POST", cookies: client, body: {
    title: "Private meeting", projectId: privateProject.id, preferredAt: new Date(Date.now() + 86400000).toISOString(),
  },
});
const meetingId = (await requested.json()).meeting.id;
await expectStatus(`/api/meetings/${meetingId}`, 404, {
  method: "PATCH", cookies: unrelatedClient, body: { action: "acknowledge" },
});
assert.ok(!(await (await expectStatus("/api/meetings", 200, { cookies: unrelatedClient })).json())
  .meetings.some(item => item.id === meetingId));
console.log("Cross-client checks passed for project, milestone, invoice, and meeting boundaries.");
const extraFileForm = new FormData();
extraFileForm.append("file", new Blob(["First document"]), "first.txt");
extraFileForm.append("file", new Blob(["Second document"]), "second.txt");
await expectStatus(uploadPath, 400, { method: "POST", cookies: client, body: extraFileForm });
for (let attempt = 0; attempt < 3; attempt++) {
  await expectStatus(uploadPath, 400, { method: "POST", cookies: client, body: new FormData() });
}
await expectStatus(uploadPath, 429, { method: "POST", cookies: client, body: new FormData() });
console.log("Private project download controls and project upload request limits verified.");

const service = { icon: "Sparkles", title: "Security test draft" };
await expectStatus("/api/services", 403, { method: "POST", cookies: client, body: service });
await expectStatus("/api/services", 403, {
  method: "POST", cookies: admin, body: service, headers: { origin: "https://example.invalid" },
});
await expectStatus("/api/services", 400, { method: "POST", cookies: admin, body: { title: 1 } });
const draft = await expectStatus("/api/services", 201, { method: "POST", cookies: admin, body: service });
const draftId = (await draft.json()).service.id;
const services = await expectStatus("/api/services", 200);
assert.ok(!(await services.json()).services.some((item) => item.id === draftId));

const technology = { category: "Frontend", name: "Technology icon test", order: 8 };
const firstIcon = "https://assets.example.invalid/logo.svg?version=1";
const secondIcon = "https://assets.example.invalid/logo.webp?version=2";
const technologyPath = "/api/technologies";
const createTechnology = (body, status = 201, cookies = admin) =>
  expectStatus(technologyPath, status, { method: "POST", cookies, body });

await createTechnology({ ...technology, iconUrl: firstIcon }, 403, client);
for (const iconUrl of ["http://example.com/icon.svg", "data:image/svg+xml,icon", "javascript:void(0)",
  "file:///icon.svg", "https://user:pass@example.com/icon.svg", "https://example.com/" + "a".repeat(2048)]) {
  const rejected = await createTechnology({ ...technology, iconUrl }, 400);
  assert.equal((await rejected.json()).details[0].path[0], "iconUrl");
}
const createdTechnology = (await (await createTechnology({ ...technology, iconUrl: ` ${firstIcon} ` })).json()).technology;
const privateTechnologies = await expectStatus(technologyPath, 200, { cookies: admin });
assert.match(privateTechnologies.headers.get("cache-control"), /private.*no-store/);
assert.ok((await privateTechnologies.json()).technologies.some(({ id }) => id === createdTechnology.id));
const sharedTechnologies = await expectStatus(`${technologyPath}?scope=published`, 200, { cookies: admin });
assert.equal(sharedTechnologies.headers.get("cache-control"), "public, max-age=15, s-maxage=30");
assert.equal(sharedTechnologies.headers.get("set-cookie"), null);
assert.ok((await sharedTechnologies.json()).technologies.every(({ published }) => published));
const decoratedTechnologies = await expectStatus(`${technologyPath}?scope=published&other=1`, 200, { cookies: admin });
assert.match(decoratedTechnologies.headers.get("cache-control"), /private.*no-store/);
const itemPath = `${technologyPath}/${createdTechnology.id}`;
assert.equal(createdTechnology.iconUrl, firstIcon);
await expectStatus(itemPath, 404);
await expectStatus(itemPath, 404, { cookies: client });
const adminTechnology = await expectStatus(itemPath, 200, { cookies: admin });
assert.equal((await adminTechnology.json()).technology.iconUrl, firstIcon);
const patchTechnology = async (body, status = 200) => {
  const response = await expectStatus(itemPath, status, { method: "PATCH", cookies: admin, body });
  return (await response.json()).technology;
};
await patchTechnology({ iconUrl: "//example.com/icon.svg" }, 400);
assert.equal((await patchTechnology({ iconUrl: secondIcon })).iconUrl, secondIcon);
assert.equal((await patchTechnology({ published: true })).iconUrl, secondIcon);
const alternateTechnology = (await (await createTechnology({ ...technology, order: 2, published: true })).json()).technology;
assert.equal(alternateTechnology.iconUrl, null);
const publishedTechnologies = (await (await expectStatus(technologyPath, 200)).json()).technologies;
assert.deepEqual(publishedTechnologies.filter((item) => [createdTechnology.id, alternateTechnology.id].includes(item.id))
  .map((item) => [item.id, item.category, item.iconUrl]), [
  [alternateTechnology.id, "Frontend", null], [createdTechnology.id, "Frontend", secondIcon],
]);
assert.equal((await patchTechnology({ iconUrl: "  " })).iconUrl, null);
const publicTechnology = await expectStatus(itemPath, 200);
assert.match(publicTechnology.headers.get("cache-control"), /private.*no-store/);
assert.equal((await publicTechnology.json()).technology.iconUrl, null);
assert.equal((await patchTechnology({ iconUrl: null })).iconUrl, null);
await expectStatus(itemPath, 200, { method: "DELETE", cookies: admin });
await expectStatus(`${technologyPath}/${alternateTechnology.id}`, 200, { method: "DELETE", cookies: admin });
await expectStatus(itemPath, 404);
console.log("Technology icon URL validation, authenticated CRUD, visibility, ordering, and persistence verified.");

const upload = new FormData();
upload.append("file", new Blob(["plain text"], { type: "image/png" }), "sample.png");
await expectStatus("/api/media", 400, { method: "POST", cookies: admin, body: upload });
const image = new FormData();
image.append("file", new Blob([readFileSync(path.join(root, "app", "icon.png"))], {
  type: "image/png",
}), "sample.png");
const uploaded = await expectStatus("/api/media", 201, { method: "POST", cookies: admin, body: image });
const uploadedMedia = await uploaded.json();
const asset = await expectStatus(uploadedMedia.url, 200);
assert.equal(asset.headers.get("content-type"), "image/png");

const project = { title: "Portfolio preview test", category: "Web Development", tags: ["Next.js"], order: 2 };
const portfolioPath = "/api/portfolio";
await expectStatus(portfolioPath, 403, { method: "POST", cookies: client, body: project });
for (const fields of [
  { liveUrl: "javascript:void(0)" },
  { liveUrl: "https://user:password@example.com/" },
  { caseStudyUrl: "//example.com/case-study" },
  { screenshotImage: "projects/private-test.png" },
]) {
  await expectStatus(portfolioPath, 400, { method: "POST", cookies: admin, body: { ...project, ...fields } });
}
const previewFields = {
  coverImage: uploadedMedia.key,
  screenshotImage: uploadedMedia.key,
  liveUrl: "https://example.com/portfolio",
  caseStudyUrl: "/work/test-case-study",
  caseStudyDetails: { location: "Local test location", highlights: ["Verified screenshot viewport"], technologyStack: ["Next.js"] },
};
const createdPortfolio = await expectStatus(portfolioPath, 201, {
  method: "POST", cookies: admin, body: { ...project, ...previewFields },
});
const { item: previewProject } = await createdPortfolio.json();
const projectPath = `${portfolioPath}/${previewProject.id}`;
for (const [field, value] of Object.entries(previewFields)) assert.deepEqual(previewProject[field], value);
const publicCaseStudyPath = `/portfolio/portfolio-preview-test~${previewProject.id}`;
await expectStatus(publicCaseStudyPath, 404);
const portfolioRows = async () => (await (await expectStatus(portfolioPath, 200)).json()).portfolio;
assert.ok(!(await portfolioRows()).some((item) => item.id === previewProject.id));
const publishedProject = await expectStatus(projectPath, 200, { method: "PATCH", cookies: admin, body: { published: true } });
assert.equal((await publishedProject.json()).item.screenshotImage, uploadedMedia.key);
const publicProject = (await portfolioRows()).find((item) => item.id === previewProject.id);
assert.ok(publicProject);
for (const [field, value] of Object.entries(previewFields)) assert.deepEqual(publicProject[field], value);
const caseStudyPage = await expectStatus(publicCaseStudyPath, 200);
const caseStudyHtml = await caseStudyPage.text();
assert.ok(caseStudyHtml.includes(project.title) && caseStudyHtml.includes("Verified screenshot viewport") && caseStudyHtml.includes("Local test location"));
await expectStatus(projectPath, 200, { method: "PATCH", cookies: admin, body: { title: "Renamed portfolio project" } });
assert.ok((await (await expectStatus(publicCaseStudyPath, 200)).text()).includes("Renamed portfolio project"));
const clearedProject = await expectStatus(projectPath, 200, {
  method: "PATCH", cookies: admin, body: { screenshotImage: null, liveUrl: "", caseStudyUrl: null },
});
const { item: cleared } = await clearedProject.json();
assert.equal(cleared.coverImage, uploadedMedia.key);
assert.deepEqual([cleared.screenshotImage, cleared.liveUrl, cleared.caseStudyUrl], [null, null, null]);
await expectStatus(projectPath, 200, { method: "DELETE", cookies: admin });
await expectStatus(publicCaseStudyPath, 404);
assert.ok(!(await portfolioRows()).some((item) => item.id === previewProject.id));
console.log("Portfolio screenshot and link validation, authenticated CRUD, publication, and legacy cover verified.");

const intake = new FormData();
for (const [key, value] of Object.entries({
  projectName: "Security test project",
  projectType: "Website",
  description: "Synthetic project intake",
  features: "[]",
  budgetRange: "Undecided",
  timeline: "Flexible",
  wantsCall: "false",
})) intake.set(key, value);
intake.append("files", new Blob(["Private test attachment"], { type: "text/plain" }), "intake.txt");
const submitted = await expectStatus("/api/portal/intake", 201, {
  method: "POST", cookies: client, body: intake,
});
const leadId = (await submitted.json()).leadId;
const lead = await expectStatus(`/api/admin/leads/${leadId}`, 200, { cookies: admin });
const download = `/api/media/${(await lead.json()).attachments[0].r2Key}`;
await expectStatus(download, 401);
await expectStatus(download, 403, { cookies: client });
const attachment = await expectStatus(download, 200, { cookies: admin });
assert.match(attachment.headers.get("content-disposition"), /^attachment/);
assert.match(attachment.headers.get("cache-control"), /private.*no-store/);
console.log("Client and admin authorization, CSRF, validation, CMS media, and private intake attachments verified.");

const connection = await expectStatus("/api/admin/google-calendar/connect", 302, { cookies: admin });
updateCookies(admin, connection);
const calendarLocation = new URL(connection.headers.get("location"));
assert.equal(calendarLocation.origin, "https://accounts.google.com");
assert.equal(calendarLocation.searchParams.get("redirect_uri"), `${origin.origin}/api/admin/google-calendar/callback`);
await expectStatus("/api/admin/google-calendar/callback?state=invalid", 302, { cookies: admin });
const googleLogin = await expectStatus("/api/auth/sign-in/social", 200, {
  method: "POST", body: { provider: "google", callbackURL: "/portal" },
});
const googleUrl = new URL((await googleLogin.json()).url);
assert.equal(googleUrl.origin, "https://accounts.google.com");
assert.equal(googleUrl.searchParams.get("redirect_uri"), `${origin.origin}/api/auth/callback/google`);
const webhookSecret = readFileSync(path.join(fixture, ".dev.vars"), "utf8")
  .match(/^CAL_WEBHOOK_SECRET=(.+)$/m)?.[1].trim();
assert.ok(webhookSecret, "Local webhook fixture is missing its signing key");
const webhook = JSON.stringify({ triggerEvent: "TEST_EVENT", payload: { uid: run, startTime: new Date().toISOString() } });
await expectStatus("/api/meetings", 403, { method: "POST", body: webhook });
await expectStatus("/api/meetings", 200, {
  method: "POST", body: webhook,
  headers: { "x-cal-signature-256": createHmac("sha256", webhookSecret).update(webhook).digest("hex") },
});
console.log("Google OAuth redirect destinations, Calendar state rejection, and Cal.com webhook signature verified.");

const beforeMfa = new Map(admin);
const enrollment = await expectStatus("/api/auth/two-factor/enable", 200, {
  method: "POST", cookies: admin, body: { password },
});
updateCookies(admin, enrollment);
const setup = await enrollment.json();
const secret = new URL(setup.totpURI).searchParams.get("secret");
const verification = await expectStatus("/api/auth/two-factor/verify-totp", 200, {
  method: "POST", cookies: admin, body: { code: authenticatorCode(secret) },
});
updateCookies(admin, verification);
await expectStatus("/api/clients", 401, { cookies: beforeMfa });
await expectStatus("/api/clients", 200, { cookies: admin });
await expectStatus("/admin/settings/security", 200, { cookies: admin });

const signOut = await expectStatus("/api/auth/sign-out", 200, { method: "POST", cookies: admin });
updateCookies(admin, signOut);
const challenge = await signIn();
updateCookies(admin, challenge);
assert.equal((await challenge.json()).twoFactorRedirect, true);
await expectStatus("/api/clients", 401, { cookies: admin });
const recovery = await expectStatus("/api/auth/two-factor/verify-backup-code", 200, {
  method: "POST", cookies: admin, body: { code: setup.backupCodes[0] },
});
updateCookies(admin, recovery);
await expectStatus("/api/clients", 200, { cookies: admin });
password = await recoverLocalAdmin(adminEmail);
await expectStatus("/api/clients", 401, { cookies: admin });
admin.clear();
updateCookies(admin, await signIn());
await expectStatus("/api/clients", 200, { cookies: admin });
console.log("MFA enrollment, recovery code, session revocation, and CLI recovery verified.");

await expectStatus("/api/contact", 413, { method: "POST", body: JSON.stringify({ message: "x".repeat(70_000) }) });
for (let i = 0; i < 4; i++) {
  await expectStatus("/api/contact", 201, {
    method: "POST", body: { name: "Security Check", email: "test@example.com", message: `Test message ${i}` },
  });
}
await expectStatus("/api/contact", 429, {
  method: "POST", body: { name: "Security Check", email: "test@example.com", message: "Rate limit check" },
});
console.log("Contact validation, bounded request parsing, and rate limiting verified.");

if (process.env.AXONILL_TEST_ROLE_TRANSITION === "1") {
  const before = await (await expectStatus("/api/connect", 200, { cookies: admin })).json();
  assert.ok(before.notifications.some(notice => notice.event === "contact_received"));
  assert.match(adminEmail, /^(admin|quotation)-[a-f0-9-]+@example\.com$/);
  const workerCli = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    await delay(1000);
    try {
      execFileSync(process.execPath, [workerCli, "d1", "execute", "DB", "--local", "--command",
        `UPDATE user SET role='client' WHERE email='${adminEmail}'`], { cwd: fixture, stdio: "pipe" });
      lastError = undefined;
      break;
    } catch (error) {
      lastError = error;
    }
  }
  assert.ok(!lastError, "Could not change the synthetic account role");
  await expectStatus("/api/clients", 403, { cookies: admin });
  const after = await (await expectStatus("/api/connect", 200, { cookies: admin })).json();
  const count = await (await expectStatus("/api/connect?count=1", 200, { cookies: admin })).json();
  assert.ok(!after.notifications.some(notice => notice.event === "contact_received"));
  assert.ok(count.unread < before.unread);
  console.log("Demoted synthetic administrator lost access to retained staff notifications and their badge counts.");
}
