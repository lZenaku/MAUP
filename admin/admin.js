"use strict";

const views = document.querySelectorAll(".content > section");
const loginForm = document.getElementById("login-form");
const loginControls = document.getElementById("login-controls");
const loginMessage = document.getElementById("login-message");
const passwordForm = document.getElementById("password-form");
const passwordControls = document.getElementById("password-controls");
const accountMessage = document.getElementById("account-message");
const currentPassword = document.getElementById("current-password");
const currentPasswordRow = document.getElementById("current-password-row");
const logoutButton = document.getElementById("sign-out");
const passwordPanel = document.getElementById("password-panel");
const passwordToggle = document.getElementById("toggle-password");
const sessionMessage = document.getElementById("session-message");
const inviteButton = document.getElementById("accept-invite");
const cancelInviteButton = document.getElementById("cancel-invite");
const inviteKey = "maup-admin-password-setup";
function readInvite() {
  const callback = new URLSearchParams(location.hash.slice(1));
  return callback.get("type") === "invite" ? callback.get("token_hash") : null;
}

let inviteToken = readInvite();
if (location.hash) history.replaceState(null, "", location.pathname + location.search);
window.addEventListener("hashchange", () => {
  if (readInvite()) location.reload();
});

let auth;
let settings;
let authorizedUser;
let accountRequest = 0;
let stopAnimation = () => {};

function announce(element, message, isError = false) {
  element.hidden = !message;
  element.toggleAttribute("data-error", isError);
  element.textContent = message;
}

function show(view, focus = false) {
  stopAnimation();
  stopAnimation = () => {};
  for (const section of views) section.hidden = section.id !== view;
  document.querySelector(".admin-layout").classList.toggle("is-dashboard", view === "account");
  if (view === "loading") stopAnimation = playZenaida(document.getElementById("zenaida"));
  if (focus) document.querySelector("#" + view + " h1")?.focus();
}

function setPasswordVisibility(visible) {
  passwordPanel.hidden = !visible;
  passwordToggle.setAttribute("aria-expanded", String(visible));
}

function configurePasswordForm(isSetup) {
  currentPasswordRow.hidden = isSetup;
  currentPassword.disabled = isSetup;
  currentPassword.required = !isSetup;
  passwordToggle.textContent = isSetup ? "Crear contraseña" : "Cambiar contraseña";
  document.getElementById("password-heading").textContent = isSetup ? "Crea tu contraseña" : "Cambiar contraseña";
}

passwordToggle.addEventListener("click", () => {
  const open = passwordPanel.hidden;
  setPasswordVisibility(open);
  if (open) passwordPanel.querySelector("input:not(:disabled)").focus();
  else {
    passwordForm.reset();
    announce(accountMessage, "");
  }
});

function clearAccount() {
  accountRequest++;
  authorizedUser = null;
  settings?.reset();
  sessionStorage.removeItem(inviteKey);
  passwordForm.reset();
  setPasswordVisibility(false);
  document.getElementById("account-email").textContent = "";
  announce(accountMessage, "");
  announce(sessionMessage, "");
}

function displayAccount(user) {
  authorizedUser = user;
  const isSetup = sessionStorage.getItem(inviteKey) === user.id;
  configurePasswordForm(isSetup);
  setPasswordVisibility(isSetup);
  document.getElementById("account-email").textContent = user.email;
  show("account", true);
  settings.open();
}

async function openAccount({ fromInvite = false, minimumMs = 0 } = {}) {
  const request = ++accountRequest;
  show("loading");
  const visibleSince = performance.now();
  const { data, error } = await auth.getUser();
  if (request !== accountRequest) return;
  const user = data?.user;
  if (error || user?.app_metadata?.maup_role !== "admin") {
    await auth.signOut({ scope: "local" });
    clearAccount();
    show("login", true);
    announce(loginMessage, error ? "No se pudo verificar tu sesión. Intenta ingresar de nuevo." : "Esta cuenta no tiene acceso a Administración.", true);
    return;
  }
  const remaining = minimumMs - (performance.now() - visibleSince);
  if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
  if (request !== accountRequest) return;
  if (fromInvite) sessionStorage.setItem(inviteKey, user.id);
  displayAccount(user);
}

loginForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!auth || loginControls.disabled) return;
  const fields = new FormData(loginForm);
  loginControls.disabled = true;
  announce(loginMessage, "Verificando acceso…");
  try {
    const { error } = await auth.signInWithPassword({
      email: fields.get("email").trim(),
      password: fields.get("password"),
    });
    if (error) {
      announce(loginMessage, "No se pudo iniciar sesión. Revisa tu correo y contraseña e inténtalo de nuevo.", true);
      return;
    }
    announce(loginMessage, "");
    await openAccount({ minimumMs: 2000 });
  } catch {
    show("login");
    announce(loginMessage, "No se pudo conectar con el servicio de acceso. Intenta de nuevo.", true);
  } finally {
    loginForm.elements.password.value = "";
    loginControls.disabled = false;
  }
});

inviteButton.addEventListener("click", async () => {
  if (!auth || !inviteToken || inviteButton.disabled) return;
  inviteButton.disabled = true;
  cancelInviteButton.disabled = true;
  try {
    const { error } = await auth.verifyOtp({ token_hash: inviteToken, type: "invite" });
    if (error) throw error;
    await openAccount({ fromInvite: true, minimumMs: 2000 });
  } catch {
    show("login", true);
    announce(loginMessage, "No se pudo aceptar la invitación. Solicita un enlace nuevo si el anterior caducó.", true);
  } finally {
    inviteToken = null;
    inviteButton.disabled = false;
    cancelInviteButton.disabled = false;
  }
});

cancelInviteButton.addEventListener("click", () => {
  inviteToken = null;
  show("login", true);
});

passwordForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!authorizedUser || passwordControls.disabled) return;
  const fields = new FormData(passwordForm);
  const password = fields.get("newPassword");
  if (password !== fields.get("confirmation")) {
    announce(accountMessage, "Las contraseñas nuevas deben coincidir.", true);
    document.getElementById("confirm-password").focus();
    return;
  }
  const attributes = { password };
  if (!currentPassword.disabled) attributes.current_password = fields.get("currentPassword");
  passwordControls.disabled = true;
  logoutButton.disabled = true;
  announce(accountMessage, "Guardando contraseña…");
  try {
    const { data, error } = await auth.updateUser(attributes);
    if (error) {
      announce(accountMessage, currentPassword.disabled
        ? "No se pudo guardar la contraseña. Prueba una distinta o solicita una invitación nueva."
        : "No se pudo guardar la contraseña. Verifica tu contraseña actual y prueba una nueva distinta.", true);
      return;
    }
    sessionStorage.removeItem(inviteKey);
    passwordForm.reset();
    if (!authorizedUser || authorizedUser.id !== data.user.id) return;
    authorizedUser = data.user;
    configurePasswordForm(false);
    announce(accountMessage, "Contraseña actualizada.");
  } catch {
    announce(accountMessage, "No se pudo conectar con el servicio de acceso. Intenta de nuevo.", true);
  } finally {
    passwordControls.disabled = false;
    logoutButton.disabled = false;
  }
});

logoutButton.addEventListener("click", async () => {
  if (!authorizedUser || logoutButton.disabled) return;
  logoutButton.disabled = true;
  passwordControls.disabled = true;
  try {
    const { error } = await auth.signOut({ scope: "local" });
    if (error) throw error;
    announce(loginMessage, "");
  } catch {
    announce(sessionMessage, "No se pudo cerrar la sesión. Intenta de nuevo.", true);
  } finally {
    logoutButton.disabled = false;
    passwordControls.disabled = false;
  }
});

async function initialize() {
  const { projectUrl, publishableKey } = window.MAUP_AUTH ?? {};
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(projectUrl) || !/^sb_publishable_[\w-]+$/.test(publishableKey)) {
    announce(loginMessage, "El acceso se habilitará cuando se conecte el servicio de cuentas.");
    return;
  }
  if (!window.supabase) {
    announce(loginMessage, "No se pudo cargar el servicio de acceso. Recarga la página para volver a intentar.", true);
    return;
  }
  try {
    const client = window.supabase.createClient(projectUrl, publishableKey, {
      auth: { detectSessionInUrl: false, storage: sessionStorage, storageKey: "maup-admin-auth" },
    });
    auth = client.auth;
    settings = bindMaupSettings(client);
    auth.onAuthStateChange(event => {
      if (event !== "SIGNED_OUT") return;
      clearAccount();
      show("login", true);
    });
    if (inviteToken) {
      show("invite", true);
    } else {
      const { data, error } = await auth.getSession();
      if (error) throw error;
      if (data.session) await openAccount();
    }
  } catch {
    show("login");
    announce(loginMessage, "No se pudo verificar la sesión. Intenta ingresar de nuevo.", true);
  } finally {
    loginControls.disabled = !auth;
  }
}

initialize();
