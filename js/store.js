// Browser "backend": the data lives in LocalStorage
const DB_KEY = "meadcycle", SESSION = "meadcycle_user", HOUR = 3600000;

async function hash(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function readDb() {
  const saved = localStorage.getItem(DB_KEY);
  if (saved) return JSON.parse(saved);
  const email = "admin@meadcycle.local";
  return { nextId: 2, donations: [], messages: [], users: [
    { id: 1, name: "Admin", email, password: await hash(email + "admin12345"), role: "admin", verified: 1 }] };
}
const writeDb = (db) => localStorage.setItem(DB_KEY, JSON.stringify(db));
const clean = (v) => String(v || "").trim();
const stop = (message) => { throw new Error(message); };
const signIn = (user, remember) => {
  localStorage.removeItem(SESSION);
  sessionStorage.setItem(SESSION, user.id);
  if (remember) localStorage.setItem(SESSION, user.id);
  return { role: user.role };
};

async function backend(url, body = {}) {
  const db = await readDb();
  const id = Number(sessionStorage.getItem(SESSION) || localStorage.getItem(SESSION));
  const me = db.users.find((u) => u.id === id);
  const need = (...roles) => {
    if (!me) stop("Please log in first.");
    if (roles.length && !roles.includes(me.role)) stop("Access denied.");
    if (roles.length && !me.verified) stop("Your account is not verified. Contact the admin.");
  };
  const nameOf = (userId) => db.users.find((u) => u.id === userId)?.name;
  const email = clean(body.email).toLowerCase();

  if (url === "/register") {
    const name = clean(body.name);
    if (!name || !email.includes("@") || String(body.password || "").length < 8)
      stop("Enter a name, a valid email and a password of 8+ characters.");
    if (!["donor", "volunteer"].includes(body.role)) stop("Choose a valid role.");
    if (db.users.some((u) => u.email === email)) stop("This email is already registered.");
    const user = { id: db.nextId++, name, email, password: await hash(email + body.password), role: body.role, verified: 1 };
    db.users.push(user);
    writeDb(db);
    return signIn(user);
  }
  if (url === "/login") {
    const password = await hash(email + body.password);
    const user = db.users.find((u) => u.email === email && u.password === password);
    if (!user) stop("Wrong email or password.");
    writeDb(db);
    return signIn(user, body.remember);
  }
  if (url === "/logout") {
    sessionStorage.removeItem(SESSION);
    localStorage.removeItem(SESSION);
    return {};
  }
  if (url === "/me") {
    need();
    return { id: me.id, name: me.name, role: me.role, verified: me.verified };
  }
  if (url === "/stats") {
    const done = db.donations.filter((d) => d.status === "Delivered");
    return {
      total: db.donations.length,
      meals: done.reduce((sum, d) => sum + d.quantity, 0),
      pickups: db.donations.filter((d) => ["Collected", "Delivered"].includes(d.status)).length,
      users: db.users.filter((u) => u.role !== "admin").length
    };
  }
  if (url === "/available")
    return db.donations.filter((d) => d.status === "Available" && d.deadline > Date.now())
      .slice(0, 6).map(({ food, quantity, location, deadline }) => ({ food, quantity, location, deadline }));

  if (url === "/donations" && !body.food && !("quantity" in body)) {
    need("donor", "volunteer", "admin");
    return db.donations.filter((d) =>
      me.role === "admin" || (me.role === "donor" ? d.donorId === me.id :
      d.volunteerId === me.id || (d.status === "Available" && d.deadline > Date.now())))
      .map((d) => ({ ...d, donor: nameOf(d.donorId), volunteer: nameOf(d.volunteerId),
        contact: me.role === "volunteer" && d.volunteerId !== me.id ? undefined : d.contact }))
      .reverse();
  }
  if (url === "/donations") {
    need("donor");
    const food = clean(body.food), location = clean(body.location), contact = clean(body.contact);
    const quantity = Number(body.quantity), prepared = Number(body.prepared), deadline = Number(body.deadline);
    if (!food || !location || !Number.isInteger(quantity) || quantity < 1 || !/^(\+92|0)\d{10}$/.test(contact))
      stop("Fill in every field (phone like 03001234567).");
    if (!body.safe) stop("Please confirm that the food is safe.");
    if (!(prepared <= Date.now() && deadline > Date.now() && deadline <= prepared + 2 * HOUR))
      stop("The deadline must be in the future and within 2 hours of cooking.");
    db.donations.push({ id: db.nextId++, donorId: me.id, food, quantity, location, contact, prepared, deadline, status: "Available" });
    writeDb(db);
    return {};
  }

  const action = url.match(/^\/donations\/(\d+)\/(accept|collect|deliver|cancel)$/);
  if (action) {
    const [, donationId, step] = action;
    need(step === "cancel" ? "donor" : "volunteer");
    const d = db.donations.find((x) => x.id === Number(donationId));
    const inTime = d && d.deadline > Date.now(), mine = d && d.volunteerId === me.id;
    const allowed = d && {
      accept: d.status === "Available" && inTime,
      collect: d.status === "Accepted" && mine && inTime,
      deliver: d.status === "Collected" && mine && Date.now() < d.prepared + 4 * HOUR,
      cancel: d.status === "Available" && d.donorId === me.id
    }[step];
    if (!allowed) stop("This action is no longer possible (expired or already changed).");
    if (step === "accept") d.volunteerId = me.id;
    d.status = { accept: "Accepted", collect: "Collected", deliver: "Delivered", cancel: "Cancelled" }[step];
    writeDb(db);
    return {};
  }

  if (url === "/contact") {
    const name = clean(body.name), message = clean(body.message);
    if (!name || !email.includes("@") || !message) stop("Please fill in all fields.");
    db.messages.unshift({ name, email, message });
    writeDb(db);
    return {};
  }

  need("admin");
  if (url === "/messages") return db.messages;
  if (url === "/users")
    return db.users.filter((u) => u.role !== "admin").map(({ password, ...u }) => u);
  const verify = url.match(/^\/users\/(\d+)\/verify$/);
  const user = verify && db.users.find((u) => u.id === Number(verify[1]) && u.role !== "admin");
  if (!user) stop("Not found.");
  user.verified = user.verified ? 0 : 1;
  writeDb(db);
  return {};
}
