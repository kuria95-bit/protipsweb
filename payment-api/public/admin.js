let config = null;
const loginPanel = document.getElementById("login-panel");
const dashboardPanel = document.getElementById("dashboard-panel");
const loginForm = document.getElementById("login-form");
const loginButton = document.getElementById("login-button");
const loginMessage = document.getElementById("login-message");
const tokenKey = "pt_admin_access_token";

function showLogin(message = "") {
  dashboardPanel.classList.add("hidden");
  document.getElementById("package-manager").classList.add("hidden");
  document.getElementById("schedule-manager").classList.add("hidden");
  document.getElementById("records-manager").classList.add("hidden");
  document.getElementById("payments-manager").classList.add("hidden");
  loginPanel.classList.remove("hidden");
  loginMessage.textContent = message;
}
function showDashboard(admin) {
  loginPanel.classList.add("hidden");
  document.getElementById("package-manager").classList.remove("hidden");
  document.getElementById("schedule-manager").classList.remove("hidden");
  document.getElementById("records-manager").classList.remove("hidden");
  document.getElementById("payments-manager").classList.remove("hidden");
  dashboardPanel.classList.remove("hidden");
  document.getElementById("admin-email").textContent = admin.email + " · " + admin.role;
}
async function verifyToken(token) {
  const response = await fetch("/admin/me", {
    headers: { Authorization: "Bearer " + token }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.authenticated) throw new Error(data.error || "Admin verification failed.");
  return data.admin;
}


async function apiRequest(url, options = {}) {
  const token = sessionStorage.getItem(tokenKey);
  const response = await fetch(url, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: "Bearer " + token,
      ...(options.body ? { "Content-Type": "application/json" } : {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}
function renderPackages(packages) {
  const list = document.getElementById("package-list");
  list.replaceChildren();
  if (!packages.length) {
    list.textContent = "No packages found.";
    return;
  }
  packages.forEach((pkg) => {
    const form = document.createElement("form");
    form.className = "package-row";
    form.dataset.id = pkg.id;
    const name = document.createElement("input");
    name.value = pkg.name; name.maxLength = 60; name.required = true;
    name.setAttribute("aria-label", "Package name");
    const price = document.createElement("input");
    price.type = "number"; price.min = "1"; price.max = "1000000"; price.step = "1";
    price.value = pkg.price_kes; price.required = true; price.setAttribute("aria-label", "Price in KSh");
    const days = document.createElement("input");
    days.type = "number"; days.min = "1"; days.max = "365"; days.step = "1";
    days.value = pkg.duration_days; days.required = true; days.setAttribute("aria-label", "Access days");
    const activeLabel = document.createElement("label");
    activeLabel.className = "active-toggle";
    const active = document.createElement("input");
    active.type = "checkbox"; active.checked = pkg.active;
    active.setAttribute("aria-label", "Package active");
    activeLabel.append(active, document.createTextNode(" Active"));
    const save = document.createElement("button");
    save.type = "submit"; save.textContent = "Save";
    form.append(name, price, days, activeLabel, save);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      save.disabled = true; save.textContent = "Saving…";
      const message = document.getElementById("package-message");
      message.textContent = "";
      try {
        await apiRequest("/admin/packages/" + encodeURIComponent(pkg.id), {
          method: "PUT",
          body: JSON.stringify({ name: name.value, price_kes: Number(price.value),
            duration_days: Number(days.value), active: active.checked })
        });
        message.textContent = pkg.name + " saved successfully.";
        await loadPackages();
      } catch (error) { message.textContent = error.message; }
      finally { save.disabled = false; save.textContent = "Save"; }
    });
    list.append(form);
  });
}
async function loadPackages() {
  const message = document.getElementById("package-message");
  try {
    const data = await apiRequest("/admin/packages");
    renderPackages(data.packages || []);
    if (message && !message.textContent) message.textContent = "Packages loaded.";
  } catch (error) {
    document.getElementById("package-list").textContent = error.message;
  }
}

document.getElementById("refresh-packages").addEventListener("click", loadPackages);
document.getElementById("check-daraja").addEventListener("click", async () => {
  const button = document.getElementById("check-daraja");
  const message = document.getElementById("daraja-message");
  button.disabled = true; button.textContent = "Checking…"; message.textContent = "";
  try {
    const result = await apiRequest("/admin/daraja-check");
    message.textContent = result.message || "Daraja connection verified.";
  } catch (error) { message.textContent = error.message; }
  finally { button.disabled = false; button.textContent = "Check Daraja"; }
});
function toLocalInputValue(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}
function renderSchedules(schedules) {
  const list = document.getElementById("schedule-list");
  list.replaceChildren();
  schedules.forEach((schedule) => {
    const form = document.createElement("form");
    form.className = "schedule-row";
    const details = document.createElement("div");
    const heading = document.createElement("strong");
    heading.textContent = schedule.display_name;
    const limit = document.createElement("small");
    limit.textContent = "Maximum access: " + schedule.max_access_days + " days";
    details.append(heading, limit);
    const dateLabel = document.createElement("label");
    dateLabel.textContent = "Closing date & time (Kenya time)";
    const date = document.createElement("input");
    date.type = "datetime-local";
    date.value = toLocalInputValue(schedule.closes_at);
    dateLabel.append(date);
    const activeLabel = document.createElement("label");
    activeLabel.className = "active-toggle";
    const active = document.createElement("input");
    active.type = "checkbox"; active.checked = schedule.active;
    activeLabel.append(active, document.createTextNode(" Active"));
    const save = document.createElement("button");
    save.type = "submit"; save.textContent = "Save schedule";
    form.append(details, dateLabel, activeLabel, save);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      save.disabled = true; save.textContent = "Saving…";
      const message = document.getElementById("schedule-message");
      try {
        const closesAt = date.value ? new Date(date.value).toISOString() : null;
        await apiRequest("/admin/jackpot-schedules/" + encodeURIComponent(schedule.jackpot_code), {
          method: "PUT", body: JSON.stringify({ closes_at: closesAt, active: active.checked })
        });
        message.textContent = schedule.display_name + " schedule saved.";
        await loadSchedules();
      } catch (error) { message.textContent = error.message; }
      finally { save.disabled = false; save.textContent = "Save schedule"; }
    });
    list.append(form);
  });
  if (!schedules.length) list.textContent = "No jackpot schedules found.";
}
async function loadSchedules() {
  try {
    const data = await apiRequest("/admin/jackpot-schedules");
    renderSchedules(data.schedules || []);
  } catch (error) { document.getElementById("schedule-list").textContent = error.message; }
}
document.getElementById("refresh-schedules").addEventListener("click", loadSchedules);



function renderDataTable(targetId, rows, columns) {
  const target = document.getElementById(targetId);
  target.replaceChildren();
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No records found yet.";
    target.append(empty);
    return;
  }
  const table = document.createElement("table");
  table.className = "records-table";
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  columns.forEach(([key, label]) => {
    const th = document.createElement("th");
    th.textContent = label;
    headRow.append(th);
  });
  head.append(headRow);
  const body = document.createElement("tbody");
  rows.forEach((record) => {
    const tr = document.createElement("tr");
    columns.forEach(([key]) => {
      const td = document.createElement("td");
      const value = record[key];
      td.textContent = value == null || value === "" ? "—" :
        (key.endsWith("_at") ? new Date(value).toLocaleString() : String(value));
      tr.append(td);
    });
    body.append(tr);
  });
  table.append(head, body);
  target.append(table);
}
async function loadRecords() {
  const message = document.getElementById("records-message");
  message.textContent = "Loading records…";
  try {
    const [customers, subscriptions] = await Promise.all([
      apiRequest("/admin/customers"), apiRequest("/admin/subscriptions")
    ]);
    renderDataTable("customer-list", customers.customers || [], [
      ["email","Email"],["phone","Phone"],["firebase_uid","Firebase UID"],["created_at","Registered"]
    ]);
    renderDataTable("subscription-list", subscriptions.subscriptions || [], [
      ["id","Subscription ID"],["customer_id","Customer ID"],["package_id","Package ID"],["payment_id","Payment ID"]
    ]);
    message.textContent = "Customer and subscription records loaded.";
  } catch (error) { message.textContent = error.message; }
}
async function loadPayments() {
  const message = document.getElementById("payments-message");
  message.textContent = "Loading payments…";
  try {
    const data = await apiRequest("/admin/payments");
    renderDataTable("payment-list", data.payments || [], [
      ["phone","Phone"],["amount_kes","Amount (KSh)"],["status","Status"],
      ["mpesa_receipt","M-Pesa receipt"],["created_at","Created"],["completed_at","Completed"]
    ]);
    message.textContent = "Payment history loaded.";
  } catch (error) { message.textContent = error.message; }
}
document.getElementById("refresh-records").addEventListener("click", loadRecords);
document.getElementById("refresh-payments").addEventListener("click", loadPayments);

async function start() {
  try {
    const response = await fetch("/admin/config");
    config = await response.json();
    if (!response.ok || !config.supabaseUrl || !config.anonKey) {
      throw new Error("Admin login is not configured yet. Please contact the site administrator.");
    }
    const existingToken = sessionStorage.getItem(tokenKey);
    if (existingToken) {
      try {
        const admin = await verifyToken(existingToken);
        showDashboard(admin);
        await loadPackages();
        await loadSchedules();
        await loadRecords();
        await loadPayments();
        return;
      } catch (_) {
        sessionStorage.removeItem(tokenKey);
      }
    }
    showLogin();
  } catch (error) {
    showLogin(error.message);
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!config) return;
  loginButton.disabled = true;
  loginButton.textContent = "Checking account…";
  loginMessage.textContent = "";
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  try {
    const response = await fetch(config.supabaseUrl + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: config.anonKey
      },
      body: JSON.stringify({ email, password })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.access_token) {
      throw new Error(result.msg || result.message || result.error_description || "Email or password is incorrect.");
    }
    const admin = await verifyToken(result.access_token);
    sessionStorage.setItem(tokenKey, result.access_token);
    document.getElementById("password").value = "";
    showDashboard(admin);
    await loadPackages();
    await loadSchedules();
    await loadRecords();
    await loadPayments();
  } catch (error) {
    sessionStorage.removeItem(tokenKey);
    showLogin(error.message);
  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "Sign in securely";
  }
});

document.getElementById("logout-button").addEventListener("click", () => {
  sessionStorage.removeItem(tokenKey);
  showLogin("You have signed out.");
});

start();
