// Start page for reviewers, and the phone frame page. No library, no tracking, nothing stored.
// Everything it shows comes from this demo itself: the sample people from the API, the films and
// documents from /review/media/manifest.json. What is not there is left out, never faked.
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const el = (tag, props = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === "text") node.textContent = value;
      else if (key === "class") node.className = value;
      else node.setAttribute(key, value);
    }
    for (const child of children) node.append(child);
    return node;
  };
  const getJson = async (url) => {
    const answer = await fetch(url, { headers: { Accept: "application/json" }, credentials: "omit" });
    if (!answer.ok) {
      await answer.body?.cancel();          // an answer nobody reads would keep its request open
      throw new Error(String(answer.status));
    }
    return answer.json();
  };
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------------------------------------------------------------- the sample people
  // Keyed by the role label the sign-in screens show.
  const GOOD_FOR = {
    "manager": "Approvals, users and the month's numbers",
    "executive": "The overview, reports and documents",
    "employee": "Sending a request and following it",
    "service desk": "The queue, the chat and security reports",
    "account manager": "Their clients, approvals and reports",
    "administrator": "Organizations, users, publishing and the audit log",
    "super administrator": "Everything, and the accounts of the administrators",
  };
  const OWN = "your own work email";   // a demo set up for named people: their addresses are never shown here
  const IN_THE_FILMS = { "employee": "R. Gomez" };      // the person the phone app film signs in as

  function pick(people, kind, role) {
    const all = people.filter((p) => p.kind === kind && p.role_label.toLowerCase() === role);
    return all.find((p) => p.name === IN_THE_FILMS[role]) ?? all[0];
  }
  function named(person, as) {
    return [el("b", { text: person.name }), `, ${as}`];
  }
  function fillWho(people, ownAddress) {
    const manager = pick(people, "client", "manager");
    const employee = pick(people, "client", "employee");
    const technician = pick(people, "staff", "service desk");
    const administrator = pick(people, "staff", "administrator");
    const set = (key, parts) => { const node = $(`[data-who="${key}"]`); if (node && parts) node.replaceChildren(...parts); };
    if (manager) set("portal", ["Sign in as ", ...named(manager, "manager.")]);
    if (technician && administrator) set("staff", ["Sign in as ", ...named(technician, "technician, or "), ...named(administrator, "administrator.")]);
    else if (ownAddress) set("staff", [`Sign in with ${OWN}.`]);
    if (employee) set("phone", ["Sign in as ", ...named(employee, "employee.")]);
    const names = { manager, employee, technician, administrator };
    for (const node of $$("[data-who-name]")) {
      const person = names[node.dataset.whoName];
      if (person) node.textContent = `as ${person.name}`;
      else if (ownAddress && ["technician", "administrator"].includes(node.dataset.whoName)) node.textContent = `with ${OWN}`;
    }
  }
  async function people() {
    const table = $("[data-people]"), note = $("[data-people-note]");
    if (!table && !$("[data-who]")) return;
    try {
      const options = await getJson("/api/v1/auth/options");
      const list = options.demo_mode ? options.demo_accounts ?? [] : [];
      if (!list.length) throw new Error("no sample people");
      const ownAddress = Boolean(options.demo_mode && options.own_address_accounts);
      fillWho(list, ownAddress);
      if (ownAddress) for (const node of $$("[data-own-address]")) node.hidden = false;
      if (!table) return;
      const body = $("tbody", table);
      // The roles keep it a table for screen readers where the narrow layout shows it as a list.
      const cell = (text) => el("td", { role: "cell", text });
      const group = (title) => body.append(el("tr", { class: "group", role: "row" }, [el("td", { colspan: "3", role: "cell", text: title })]));
      const rows = (kind) => list.filter((p) => p.kind === kind).forEach((p) => body.append(el("tr", { role: "row" }, [
        cell(p.name), cell(p.role_label), cell(GOOD_FOR[p.role_label.toLowerCase()] ?? ""),
      ])));
      group("Sample Client LLC, in the portal and the phone app"); rows("client");
      if (list.some((p) => p.kind === "staff")) { group("Staff, in the staff console"); rows("staff"); }
      table.hidden = false;
      note.textContent = "Invented people of an invented company. The same list is on every sign-in screen.";
    } catch {
      if (note) note.textContent = "The list of sample people is on every sign-in screen.";
    }
  }

  // ---------------------------------------------------------------- films, documents and the loop
  const media = (file) => "/review/media/" + encodeURIComponent(file);

  function film(item) {
    const video = el("video", { controls: "", preload: "none", playsinline: "", poster: media(item.poster),
      width: String(item.width), height: String(item.height), "aria-label": `${item.title}. Screen recording without sound, ${item.length}.` });
    video.append(el("source", { src: media(item.file), type: "video/mp4" }));
    return el("article", { class: `film ${item.shape}` }, [
      video, el("h3", { text: item.title }), el("p", { text: item.text }),
      el("p", { class: "meta", text: `${item.length}, no sound` }),
    ]);
  }
  function documentCard(item) {
    return el("a", { class: "document", href: media(item.file), target: "_blank", rel: "noopener" }, [
      el("img", { src: media(item.cover), alt: "", width: String(item.cover_width), height: String(item.cover_height) }),
      el("div", {}, [
        el("h3", { text: item.title }), el("p", { text: item.text }),
        el("p", { class: "meta", text: `Open the PDF (${item.pages} pages, ${item.size})` }),
      ]),
    ]);
  }
  function loop(item) {
    const figure = $("[data-loop]"), toggle = $("[data-loop-toggle]");
    if (!figure || !item) return;
    const video = $("video", figure);
    video.poster = media(item.poster);
    video.src = media(item.file);
    const show = () => {
      const playing = !video.paused;
      toggle.textContent = playing ? "Pause" : "Play";
      toggle.setAttribute("aria-pressed", String(!playing));
    };
    toggle.addEventListener("click", () => { if (video.paused) video.play().catch(() => {}); else video.pause(); });
    video.addEventListener("play", show); video.addEventListener("pause", show);
    figure.hidden = false;
    if (calm) show(); else video.play().then(show, show);   // moving pictures only for those who have not asked for calm
  }
  async function reviewMedia() {
    if (!$("[data-films]")) return;
    let manifest;
    try { manifest = await getJson("/review/media/manifest.json"); } catch { return; }   // this copy has no films: the sections stay out
    loop(manifest.loop);
    if (manifest.films?.length) {
      $("[data-films-list]").append(...manifest.films.map(film));
      $("[data-films]").hidden = false;
    }
    if (manifest.documents?.length) {
      $("[data-documents-list]").append(...manifest.documents.map(documentCard));
      $("[data-documents]").hidden = false;
    }
  }

  async function settings() {
    const note = $("[data-sleeps]");
    if (!note) return;
    try { if ((await getJson("/review/config.json")).sleeps_when_idle) note.hidden = false; } catch { /* the note stays out */ }
  }

  // ---------------------------------------------------------------- the phone app, by size of screen
  const small = window.matchMedia("(max-width: 40rem)");
  function phoneDoor() {
    const door = $("[data-phone-door]");
    if (door) door.href = small.matches ? "/app/" : "/review/phone";   // on a phone the preview is opened full screen
  }
  function fitDevice() {
    const box = $("[data-device-fit]");
    if (!box) return;
    const room = window.innerHeight - box.getBoundingClientRect().top - 24;
    const fit = Math.max(0.55, Math.min(1, room / 862, (window.innerWidth - 32) / 408));
    box.style.setProperty("--fit", fit.toFixed(3));
  }

  phoneDoor(); small.addEventListener("change", phoneDoor);
  fitDevice(); window.addEventListener("resize", fitDevice);
  void people(); void reviewMedia(); void settings();
})();
