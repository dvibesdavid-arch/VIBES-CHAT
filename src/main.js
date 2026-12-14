import { supabase, supabaseConfigured } from "./lib/supabase.js";

const homeView = document.querySelector("#home-view");
const authView = document.querySelector("#auth-view");
const appView = document.querySelector("#app-view");
const authForm = document.querySelector("#auth-form");
const authTabs = document.querySelector(".auth-tabs");
const authStatus = document.querySelector("#form-status");
const configNotice = document.querySelector("#configuration-notice");
const nameField = document.querySelector("#name-field");
const handleField = document.querySelector("#handle-field");
const codeField = document.querySelector("#code-field");
const submitButton = document.querySelector("#auth-submit");
const emailInput = document.querySelector("#email");
const codeInput = document.querySelector("#email-code");
const otpActions = document.querySelector("#otp-actions");
const resendCodeButton = document.querySelector("#resend-code");
const changeEmailButton = document.querySelector("#change-email");
const switchPrompt = document.querySelector("#auth-switch");
const feedEmpty = document.querySelector(".feed-empty");
const feedStatus = document.querySelector("#feed-status");
const peopleSearchForm = document.querySelector("#people-search-form");
const peopleQueryInput = document.querySelector("#people-query");
const peopleSearchButton = peopleSearchForm.querySelector("button[type='submit']");
const peopleStatus = document.querySelector("#people-status");
const peopleResults = document.querySelector("#people-results");
const requestsStatus = document.querySelector("#requests-status");
const incomingRequests = document.querySelector("#incoming-requests");
const requestCount = document.querySelector("#request-count");
const friendsStatus = document.querySelector("#friends-status");
const friendsList = document.querySelector("#friends-list");
const friendCount = document.querySelector("#friend-count");
let authMode = "login";
let authPhase = "request";
let pendingMode = "login";
let pendingProfile = null;
let profileRequest = 0;
let resendCooldownUntil = 0;
let signedInUser = null;
let relationshipRows = [];
let followingIds = new Set();
let friendshipsAvailable = false;
let followsAvailable = false;
let peopleSearchRequest = 0;

function setStatus(message = "", kind = "error") {
  authStatus.textContent = message;
  authStatus.dataset.kind = message ? kind : "";
}

function updateResendButton() {
  const secondsRemaining = Math.max(0, Math.ceil((resendCooldownUntil - Date.now()) / 1000));
  resendCodeButton.disabled = secondsRemaining > 0;
  resendCodeButton.textContent = secondsRemaining ? `Resend in ${secondsRemaining}s` : "Resend code";
  if (secondsRemaining) window.setTimeout(updateResendButton, 1000);
}

function showHome() {
  profileRequest += 1;
  peopleSearchRequest += 1;
  signedInUser = null;
  relationshipRows = [];
  followingIds = new Set();
  friendshipsAvailable = false;
  followsAvailable = false;
  peopleResults.replaceChildren();
  incomingRequests.replaceChildren();
  friendsList.replaceChildren();
  peopleQueryInput.value = "";
  peopleSearchButton.disabled = true;
  peopleStatus.textContent = "Sign in to find people.";
  requestsStatus.textContent = "Sign in to see friend requests.";
  friendsStatus.textContent = "Sign in to see friends.";
  homeView.hidden = false;
  authView.hidden = true;
  appView.hidden = true;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setAuthMode(mode) {
  authMode = mode;
  authPhase = "request";
  const registering = mode === "register";
  nameField.hidden = !registering;
  handleField.hidden = !registering;
  document.querySelector("#display-name").required = registering;
  document.querySelector("#handle").required = registering;
  emailInput.readOnly = false;
  codeField.hidden = true;
  codeInput.required = false;
  codeInput.value = "";
  otpActions.hidden = true;
  authTabs.hidden = false;
  switchPrompt.hidden = false;
  switchPrompt.innerHTML = registering
    ? 'Already have an account? <button type="button" data-auth-mode="login">Log in</button>'
    : 'New to Vibe? <button type="button" data-auth-mode="register">Create an account</button>';
  document.querySelector("#login-tab").classList.toggle("is-active", !registering);
  document.querySelector("#register-tab").classList.toggle("is-active", registering);
  document.querySelector("#login-tab").setAttribute("aria-selected", String(!registering));
  document.querySelector("#register-tab").setAttribute("aria-selected", String(registering));

  const content = registering
    ? ["YOUR PEOPLE ARE HERE", "Let’s get you in.", "Create your account and choose a username.", "Send signup code"]
    : ["WELCOME BACK", "Good to see you.", "We’ll email you a one-time sign-in code.", "Send login code"];

  document.querySelector("#auth-eyebrow").textContent = content[0];
  document.querySelector("#auth-title").textContent = content[1];
  document.querySelector("#auth-subtitle").textContent = content[2];
  submitButton.innerHTML = `${content[3]} <span aria-hidden="true">↗</span>`;
  submitButton.disabled = !supabaseConfigured;
  authForm.hidden = false;
  setStatus();
}

function openAuth(mode) {
  homeView.hidden = true;
  authView.hidden = false;
  appView.hidden = true;
  window.scrollTo({ top: 0, behavior: "smooth" });
  configNotice.hidden = supabaseConfigured;
  if (!supabaseConfigured) {
    configNotice.textContent = "Authentication is not connected yet. Add your Supabase project URL and publishable key to config.js. Never put a service-role or secret key in this frontend.";
  } else {
    window.setTimeout(() => document.querySelector("#email").focus(), 0);
  }
  setAuthMode(mode);
}

function friendlyError(error) {
  const message = error?.message?.toLowerCase() || "";
  if (error?.name === "TimeoutError" || error?.name === "AbortError" || message.includes("timed out")) return "Supabase did not respond within 15 seconds. Check your connection and project status, then try again.";
  if (message.includes("invalid otp") || message.includes("otp expired") || message.includes("token has expired")) return "That code is invalid or expired. Request a new code and try again.";
  if (message.includes("user not found") || message.includes("not found")) return "No account was found for that email. Choose Create account first.";
  if (message.includes("profiles_handle_key") || message.includes("duplicate key")) return "That username is already in use. Choose another one.";
  if (message.includes("rate limit") || message.includes("too many requests")) return "Too many codes were requested. Wait a little before trying again.";
  if (message.includes("failed to fetch") || message.includes("network")) return "Could not reach Supabase. Check your connection and project URL.";
  return "We couldn’t complete that request. Check the details and try again.";
}

async function showAuthenticatedHome(user) {
  const requestId = ++profileRequest;
  signedInUser = user;
  homeView.hidden = true;
  authView.hidden = true;
  appView.hidden = false;
  feedEmpty.hidden = true;
  feedStatus.textContent = "Loading your profile…";
  document.querySelector("#account-email").textContent = user.email || "";
  document.querySelector("#email-verified-badge").hidden = !user.email_confirmed_at;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name, handle")
    .eq("id", user.id)
    .maybeSingle();

  if (requestId !== profileRequest) return;
  if (error || !profile) {
    feedStatus.textContent = "We couldn’t load your profile. Confirm the database migration is applied and try signing in again.";
    return;
  }

  document.querySelector("#profile-display-name").textContent = profile.display_name;
  document.querySelector("#profile-handle").textContent = `@${profile.handle}`;
  feedStatus.textContent = "";
  feedEmpty.hidden = false;
  await refreshPeopleDashboard(user);
}

function makePersonCard(profile) {
  const card = document.createElement("article");
  card.className = "person-card";
  const avatar = document.createElement("span");
  avatar.className = "person-avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = (profile.display_name || profile.handle).slice(0, 1).toUpperCase();

  const details = document.createElement("div");
  details.className = "person-details";
  const name = document.createElement("div");
  name.className = "person-name";
  name.textContent = profile.display_name;
  const handle = document.createElement("div");
  handle.className = "person-handle";
  handle.textContent = `@${profile.handle}`;
  details.append(name, handle);

  const actions = document.createElement("div");
  actions.className = "person-actions";
  card.append(avatar, details, actions);
  return { card, actions };
}

function addRelationshipButton(actions, label, variant, callback, disabled = false) {
  const button = document.createElement("button");
  button.className = `relationship-action${variant ? ` ${variant}` : ""}`;
  button.type = "button";
  button.textContent = label;
  button.disabled = disabled;
  button.addEventListener("click", () => void runRelationshipAction(button, callback));
  actions.append(button);
}

function relationshipError(error) {
  const message = error?.message?.toLowerCase() || "";
  if (message.includes("duplicate key") || message.includes("unique constraint")) return "That connection already changed. Refreshing the list may resolve it.";
  if (message.includes("failed to fetch") || message.includes("network")) return "Could not reach Supabase. Check your connection and try again.";
  return "Could not update that connection. Check your database migration and try again.";
}

async function runRelationshipAction(button, operation) {
  const previousLabel = button.textContent;
  button.disabled = true;
  button.textContent = "Working…";
  try {
    const { error } = await operation();
    if (error) throw error;
    if (signedInUser) {
      await refreshPeopleDashboard(signedInUser);
      if (peopleQueryInput.value.trim()) await searchPeople();
    }
  } catch (error) {
    peopleStatus.textContent = relationshipError(error);
    button.disabled = false;
    button.textContent = previousLabel;
  }
}

async function refreshPeopleDashboard(user) {
  requestsStatus.textContent = "Loading your requests…";
  friendsStatus.textContent = "Loading your friends…";
  peopleSearchButton.disabled = true;
  incomingRequests.replaceChildren();
  friendsList.replaceChildren();
  requestCount.textContent = "0";
  friendCount.textContent = "0";

  let friendshipResult;
  let followingResult;
  try {
    [friendshipResult, followingResult] = await Promise.all([
      supabase
        .from("friendships")
        .select("id, requester_id, addressee_id, status, created_at")
        .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase.from("follows").select("following_id").eq("follower_id", user.id).limit(1000),
    ]);
  } catch {
    requestsStatus.textContent = "Could not load friend requests.";
    friendsStatus.textContent = "Could not load friends.";
    peopleSearchButton.disabled = false;
    return;
  }
  if (signedInUser?.id !== user.id) return;

  friendshipsAvailable = !friendshipResult.error;
  followsAvailable = !followingResult.error;
  relationshipRows = friendshipResult.data || [];
  followingIds = new Set((followingResult.data || []).map((row) => row.following_id));
  peopleSearchButton.disabled = false;
  if (followingResult.error) peopleStatus.textContent = "Could not load follow status. Check the follows table policies.";
  if (!friendshipsAvailable) {
    requestsStatus.textContent = "Friend requests need the friendships migration.";
    friendsStatus.textContent = "Friends need the friendships migration.";
    requestCount.textContent = "-";
    friendCount.textContent = "-";
    return;
  }

  const incoming = relationshipRows.filter((row) => row.addressee_id === user.id && row.status === "pending");
  const friends = relationshipRows.filter((row) => row.status === "accepted");
  requestCount.textContent = String(incoming.length);
  friendCount.textContent = String(friends.length);

  const profileIds = [...new Set([
    ...incoming.map((row) => row.requester_id),
    ...friends.map((row) => row.requester_id === user.id ? row.addressee_id : row.requester_id),
  ])];
  let profiles = [];
  if (profileIds.length) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, display_name, handle")
      .in("id", profileIds);
    if (error) {
      requestsStatus.textContent = "Could not load requester profiles.";
      friendsStatus.textContent = "Could not load friend profiles.";
      return;
    }
    profiles = data || [];
  }
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));

  incomingRequests.replaceChildren();
  if (!incoming.length) {
    requestsStatus.textContent = "No pending friend requests.";
  } else {
    requestsStatus.textContent = "Review requests from real accounts.";
    for (const request of incoming) {
      const profile = profilesById.get(request.requester_id);
      if (!profile) continue;
      const { card, actions } = makePersonCard(profile);
      addRelationshipButton(actions, "Accept", "is-primary", () =>
        supabase.from("friendships").update({ status: "accepted" }).eq("id", request.id));
      addRelationshipButton(actions, "Decline", "is-danger", () =>
        supabase.from("friendships").delete().eq("id", request.id));
      incomingRequests.append(card);
    }
  }

  friendsList.replaceChildren();
  if (!friends.length) {
    friendsStatus.textContent = "Friends you accept will appear here.";
  } else {
    friendsStatus.textContent = "Your accepted connections.";
    for (const friendship of friends) {
      const friendId = friendship.requester_id === user.id ? friendship.addressee_id : friendship.requester_id;
      const profile = profilesById.get(friendId);
      if (!profile) continue;
      const { card, actions } = makePersonCard(profile);
      addRelationshipButton(actions, "Remove friend", "is-danger", () =>
        supabase.from("friendships").delete().eq("id", friendship.id));
      friendsList.append(card);
    }
  }
}

function renderProfileResult(profile, user) {
  const friendship = relationshipRows.find((row) =>
    (row.requester_id === user.id && row.addressee_id === profile.id)
    || (row.addressee_id === user.id && row.requester_id === profile.id));
  const isFollowing = followingIds.has(profile.id);
  const { card, actions } = makePersonCard(profile);

  if (followsAvailable) {
    addRelationshipButton(actions, isFollowing ? "Following" : "Follow", isFollowing ? "is-primary" : "", () => {
      const query = supabase.from("follows");
      return isFollowing
        ? query.delete().eq("follower_id", user.id).eq("following_id", profile.id)
        : query.insert({ follower_id: user.id, following_id: profile.id });
    });
  }

  if (friendshipsAvailable && friendship?.status === "accepted") {
    addRelationshipButton(actions, "Remove friend", "is-danger", () =>
      supabase.from("friendships").delete().eq("id", friendship.id));
  } else if (friendshipsAvailable && friendship?.status === "pending" && friendship.requester_id === user.id) {
    addRelationshipButton(actions, "Cancel request", "is-danger", () =>
      supabase.from("friendships").delete().eq("id", friendship.id));
  } else if (friendshipsAvailable && friendship?.status === "pending") {
    addRelationshipButton(actions, "Accept request", "is-primary", () =>
      supabase.from("friendships").update({ status: "accepted" }).eq("id", friendship.id));
    addRelationshipButton(actions, "Decline", "is-danger", () =>
      supabase.from("friendships").delete().eq("id", friendship.id));
  } else if (friendshipsAvailable) {
    addRelationshipButton(actions, "Add friend", "", () =>
      supabase.from("friendships").insert({ requester_id: user.id, addressee_id: profile.id }));
  }

  peopleResults.append(card);
}

async function searchPeople() {
  if (!signedInUser || !supabase) return;
  const user = signedInUser;
  const query = peopleQueryInput.value.trim().replace(/^@/, "");
  if (query.length < 2 || query.length > 50) {
    peopleResults.replaceChildren();
    peopleStatus.textContent = "Enter at least 2 characters to search names and usernames.";
    return;
  }

  const requestId = ++peopleSearchRequest;
  const escapedQuery = query.replace(/[\\%_]/g, "\\$&");
  const pattern = `%${escapedQuery}%`;
  peopleStatus.textContent = "Searching profiles…";
  peopleResults.replaceChildren();
  peopleSearchButton.disabled = true;

  try {
    const [handleResult, nameResult] = await Promise.all([
      supabase.from("profiles").select("id, display_name, handle").ilike("handle", pattern).limit(10),
      supabase.from("profiles").select("id, display_name, handle").ilike("display_name", pattern).limit(10),
    ]);
    if (requestId !== peopleSearchRequest || signedInUser?.id !== user.id) return;
    if (handleResult.error || nameResult.error) {
      peopleStatus.textContent = "Could not search profiles. Check the profiles table policies and connection.";
      return;
    }

    const matches = new Map();
    for (const profile of [...(handleResult.data || []), ...(nameResult.data || [])]) {
      if (profile.id !== user.id) matches.set(profile.id, profile);
    }
    const profiles = [...matches.values()];
    if (!profiles.length) {
      peopleStatus.textContent = `No visible profiles match “${query}”.`;
      return;
    }

    for (const profile of profiles) renderProfileResult(profile, user);
    peopleStatus.textContent = `${profiles.length} profile${profiles.length === 1 ? "" : "s"} found.`;
  } catch (error) {
    peopleStatus.textContent = friendlyError(error);
  } finally {
    if (signedInUser?.id === user.id) peopleSearchButton.disabled = false;
  }
}

async function requestEmailCode(isResend = false) {
  if (!supabaseConfigured || !supabase) {
    setStatus("Supabase is not configured. Add the project URL and publishable key to config.js.");
    return;
  }
  if (!isResend && !authForm.reportValidity()) return;

  if (!isResend) {
    pendingMode = authMode;
    pendingProfile = pendingMode === "register"
      ? {
          display_name: document.querySelector("#display-name").value.trim(),
          handle: document.querySelector("#handle").value.trim().toLowerCase(),
        }
      : null;
  }

  const email = emailInput.value.trim().toLowerCase();
  const actionButton = isResend ? resendCodeButton : submitButton;
  actionButton.disabled = true;
  actionButton.textContent = isResend ? "Sending…" : "Sending code…";
  let codeSent = false;

  try {
    const options = { shouldCreateUser: pendingMode === "register" };
    if (pendingProfile) options.data = pendingProfile;
    const { error } = await supabase.auth.signInWithOtp({ email, options });
    if (error) throw error;

    codeSent = true;
    resendCooldownUntil = Date.now() + 60_000;
    updateResendButton();
    authPhase = "verify";
    authMode = pendingMode;
    nameField.hidden = true;
    handleField.hidden = true;
    document.querySelector("#display-name").required = false;
    document.querySelector("#handle").required = false;
    emailInput.readOnly = true;
    codeField.hidden = false;
    codeInput.required = true;
    authTabs.hidden = true;
    otpActions.hidden = false;
    switchPrompt.hidden = true;
    document.querySelector("#auth-eyebrow").textContent = "CHECK YOUR INBOX";
    document.querySelector("#auth-title").textContent = "Enter your login code.";
    document.querySelector("#auth-subtitle").textContent = `We sent a 6-digit code to ${email}.`;
    submitButton.innerHTML = 'Verify code <span aria-hidden="true">↗</span>';
    setStatus("Enter the one-time code from your email.", "success");
    codeInput.focus();
  } catch (error) {
    setStatus(friendlyError(error));
  } finally {
    if (!isResend) {
      actionButton.disabled = !supabaseConfigured;
      submitButton.innerHTML = authPhase === "verify"
        ? 'Verify code <span aria-hidden="true">↗</span>'
        : `${pendingMode === "register" ? "Send signup code" : "Send login code"} <span aria-hidden="true">↗</span>`;
    } else if (!codeSent) {
      actionButton.disabled = false;
      resendCodeButton.textContent = "Resend code";
    }
  }
}

async function verifyEmailCode() {
  const token = codeInput.value.trim();
  if (!/^\d{6}$/.test(token)) {
    setStatus("Enter the 6-digit code from your email.");
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Verifying…";
  try {
    const { error } = await supabase.auth.verifyOtp({
      email: emailInput.value.trim().toLowerCase(),
      token,
      type: "email",
    });
    if (error) throw error;
  } catch (error) {
    setStatus(friendlyError(error));
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Verify code <span aria-hidden="true">↗</span>';
  }
}

async function submitAuth(event) {
  event.preventDefault();
  setStatus();
  if (authPhase === "verify") {
    await verifyEmailCode();
  } else {
    await requestEmailCode();
  }
}

async function signOut() {
  if (!supabase) return;
  const button = document.querySelector("#signout-button");
  button.disabled = true;
  feedStatus.textContent = "Signing out…";
  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
  } catch {
    feedStatus.textContent = "Sign-out failed. Check your connection and try again.";
  } finally {
    button.disabled = false;
  }
}

document.addEventListener("click", (event) => {
  const authTrigger = event.target.closest("[data-open-auth]");
  const modeTrigger = event.target.closest("[data-auth-mode]");
  const homeTrigger = event.target.closest("[data-home-link]");

  if (authTrigger) openAuth(authTrigger.dataset.openAuth);
  if (modeTrigger) setAuthMode(modeTrigger.dataset.authMode);
  if (homeTrigger) {
    event.preventDefault();
    showHome();
  }
});

codeInput.addEventListener("input", () => {
  codeInput.value = codeInput.value.replace(/\D/g, "").slice(0, 6);
});

authForm.addEventListener("submit", submitAuth);
peopleSearchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void searchPeople();
});
resendCodeButton.addEventListener("click", () => requestEmailCode(true));
changeEmailButton.addEventListener("click", () => setAuthMode(pendingMode));
document.querySelector("#signout-button").addEventListener("click", signOut);

if (supabaseConfigured && supabase) {
  supabase.auth.onAuthStateChange((event, session) => {
    window.setTimeout(() => {
      if (session?.user) {
        void showAuthenticatedHome(session.user);
      } else if (event === "SIGNED_OUT" || event === "INITIAL_SESSION") {
        showHome();
      }
    }, 0);
  });

  const { data, error } = await supabase.auth.getSession();
  if (error) {
    showHome();
  } else if (data.session?.user) {
    await showAuthenticatedHome(data.session.user);
  }
} else {
  showHome();
}
