let config = null;
const loginPanel = document.getElementById("login-panel");
const dashboardPanel = document.getElementById("dashboard-panel");
const loginForm = document.getElementById("login-form");
const loginButton = document.getElementById("login-button");
const loginMessage = document.getElementById("login-message");
const tokenKey = "pt_admin_access_token";

function showLogin(message = "") {
  dashboardPanel.classList.add("hidden");
  loginPanel.classList.remove("hidden");
  loginMessage.textContent = message;
}
function showDashboard(admin) {
  loginPanel.classList.add("hidden");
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
