// The menu behind the hamburger button in the top right: a panel that slides in from the right edge
// with your account, more pages, settings (menu sounds) and the legal links.
// Closes with the X, Escape, a click outside it, or by following one of its links.

let account = { me: null, logout: null };

function accountHtml() {
  const me = account.me;
  if (!me) {
    return `
      <a class="menu-link" href="/login" data-link>Log in</a>
      <a class="menu-link" href="/signup" data-link>Create an account</a>`;
  }
  const profile = me.minecraft ? `<a class="menu-link" href="/p/${encodeURIComponent(me.minecraft.name)}" data-link>My profile</a>` : "";
  return `
    <a class="menu-link" href="/account" data-link>Account</a>
    ${profile}
    <button class="menu-link" type="button" data-menu-logout>Log out</button>`;
}

/** Called whenever who is signed in changes. */
export function setMenuAccount(me, logout) {
  account = { me, logout };
  const box = document.getElementById("menu-account");
  if (box) box.innerHTML = accountHtml();
}

export function setUpMenu() {
  const button = document.getElementById("menu-button");
  const panel = document.getElementById("site-menu");
  const backdrop = document.getElementById("menu-backdrop");
  if (!button || !panel || !backdrop) return;
  let lastFocus = null;

  const isOpen = () => panel.classList.contains("open");
  const open = () => {
    if (isOpen()) return;
    lastFocus = document.activeElement;
    panel.hidden = false;
    backdrop.hidden = false;
    // next frame, so the slide starts from off-screen instead of jumping straight to open
    requestAnimationFrame(() => requestAnimationFrame(() => {
      panel.classList.add("open");
      backdrop.classList.add("open");
    }));
    button.setAttribute("aria-expanded", "true");
    document.body.classList.add("menu-open");
    panel.querySelector(".menu-close")?.focus({ preventScroll: true });
  };
  const close = (restoreFocus = true) => {
    if (!isOpen()) return;
    panel.classList.remove("open");
    backdrop.classList.remove("open");
    button.setAttribute("aria-expanded", "false");
    document.body.classList.remove("menu-open");
    const hide = () => { if (!isOpen()) { panel.hidden = true; backdrop.hidden = true; } };
    const slow = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (slow) hide(); else setTimeout(hide, 260);
    if (restoreFocus && lastFocus?.focus) lastFocus.focus({ preventScroll: true });
  };

  button.addEventListener("click", () => (isOpen() ? close() : open()));
  backdrop.addEventListener("click", () => close());
  panel.querySelector(".menu-close")?.addEventListener("click", () => close());
  panel.addEventListener("click", async (e) => {
    if (e.target.closest("a")) { close(false); return; }
    if (e.target.closest("[data-menu-logout]") && account.logout) {
      close(false);
      await account.logout();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (!isOpen()) return;
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key !== "Tab") return;
    // keep Tab inside the open menu
    const items = [...panel.querySelectorAll("a, button, [tabindex]:not([tabindex='-1'])")]
      .filter((el) => !el.hidden && el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  setMenuAccount(account.me, account.logout);
}
