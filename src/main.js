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
const passwordInput = document.querySelector("#auth-password");
const passwordField = document.querySelector("#password-field");
const codeInput = document.querySelector("#email-code");
const otpActions = document.querySelector("#otp-actions");
const resendCodeButton = document.querySelector("#resend-code");
const changeEmailButton = document.querySelector("#change-email");
const switchPrompt = document.querySelector("#auth-switch");
const feedEmpty = document.querySelector(".feed-empty");
const profileView = document.querySelector("#profile-view");
const profileStatus = document.querySelector("#profile-status");
const profileCard = document.querySelector("#profile-card");
const profileEditor = document.querySelector("#profile-editor");
const forgotPasswordButton = document.querySelector("#forgot-password-button");
const accountSettingsPanel = document.querySelector("#account-settings-panel");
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
let profileViewRequest = 0;
let followRequestRows = [];
let activeConversationId = null;
let messageRealtimeChannel = null;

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
  followRequestRows = [];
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
  profileView.hidden = true;
  document.querySelector("#messages-view").hidden = true;
  profileEditor.hidden = true;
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
  passwordField.hidden = false;
  passwordInput.required = true;
  passwordInput.autocomplete = registering ? "new-password" : "current-password";
  passwordInput.value = "";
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
    ? ["YOUR PEOPLE ARE HERE", "Let’s get you in.", "Create your account and verify your email or phone.", "Create account"]
    : ["WELCOME BACK", "Good to see you.", "Sign in securely with your password.", "Log in"];

  document.querySelector("#auth-eyebrow").textContent = content[0];
  document.querySelector("#auth-title").textContent = content[1];
  document.querySelector("#auth-subtitle").textContent = content[2];
  submitButton.innerHTML = `${content[3]} <span aria-hidden="true">↗</span>`;
  submitButton.disabled = !supabaseConfigured;
  forgotPasswordButton.hidden = registering || getAuthIdentifier(emailInput.value)?.type !== "email";
  authForm.hidden = false;
  setStatus();
}

function openAuth(mode) {
  homeView.hidden = true;
  authView.hidden = false;
  appView.hidden = true;
  profileView.hidden = true;
  document.querySelector("#messages-view").hidden = true;
  window.scrollTo({ top: 0, behavior: "smooth" });
  configNotice.hidden = supabaseConfigured;
  if (!supabaseConfigured) {
    configNotice.textContent = "Authentication is not connected yet. Add your Supabase project URL and publishable key to config.js. Never put a service-role or secret key in this frontend.";
  } else {
    window.setTimeout(() => document.querySelector("#email").focus(), 0);
  }
  setAuthMode(mode);
}

function getAuthIdentifier(value) {
  const identifier = value.trim();
  if (identifier.includes("@")) {
    return { type: "email", value: identifier.toLowerCase() };
  }

  let phone = identifier.replace(/[\s().-]/g, "");
  if (phone.startsWith("00")) phone = `+${phone.slice(2)}`;
  if (!phone.startsWith("+")) phone = `+${phone}`;
  return /^\+[0-9]{8,15}$/.test(phone)
    ? { type: "phone", value: phone }
    : null;
}

function friendlyError(error) {
  const message = error?.message?.toLowerCase() || "";
  if (error?.name === "TimeoutError" || error?.name === "AbortError" || message.includes("timed out")) return "Supabase did not respond within 15 seconds. Check your connection and project status, then try again.";
  if (message.includes("invalid login credentials")) return "The email/phone or password is incorrect.";
  if (message.includes("email not confirmed")) return "Verify your email first. Use Create account to receive a verification code.";
  if (message.includes("invalid otp") || message.includes("otp expired") || message.includes("token has expired")) return "That code is invalid or expired. Request a new code and try again.";
  if (message.includes("phone") && message.includes("invalid")) return "Enter a valid phone number with its country code, such as +1 555 123 4567.";
  if (message.includes("user not found") || message.includes("not found")) return "No account was found for that email or phone. Choose Create account first.";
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
  profileView.hidden = true;
  document.querySelector("#messages-view").hidden = true;
  feedEmpty.hidden = true;
  feedStatus.textContent = "Loading your profile…";
  document.querySelector("#account-email").textContent = user.phone || user.email || "";
  document.querySelector("#email-verified-badge").hidden = !(user.phone_confirmed_at || user.email_confirmed_at);

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name, handle")
    .eq("id", user.id)
    .maybeSingle();

  if (requestId !== profileRequest) return;
  if (error || !profile) {
    if (error?.code === "PGRST205" || error?.code === "42P01") {
      feedStatus.textContent = "Profile tables are not active yet. Apply migration 010 in Supabase, then sign in again.";
      return;
    }

    const repaired = await supabase.rpc("ensure_my_profile");
    if (!repaired.error) {
      const retry = await supabase
        .from("profiles")
        .select("display_name, handle")
        .eq("id", user.id)
        .maybeSingle();
      if (!retry.error && retry.data) {
        await showAuthenticatedHome(user);
        return;
      }
    }
    feedStatus.textContent = "We couldn’t load your profile. Confirm migration 010 is applied and try signing in again.";
    return;
  }

  document.querySelector("#profile-display-name").textContent = profile.display_name;
  document.querySelector("#profile-handle").textContent = `@${profile.handle}`;
  feedStatus.textContent = "";
  if (window.location.hash.startsWith("#profile") || window.location.hash === "#settings") await routeProfile();
  feedEmpty.hidden = false;
  await refreshPeopleDashboard(user);
  await refreshFollowRequests(user);
  await loadPersonalizedFeed();
}

function getAvatarUrl(profile) {
  if (!profile?.avatar_path || !supabase) return null;
  return supabase.storage.from("profile-avatars").getPublicUrl(profile.avatar_path).data.publicUrl;
}

function setAvatarElement(container, profile) {
  container.replaceChildren();
  const avatarUrl = getAvatarUrl(profile);
  if (avatarUrl) {
    const image = document.createElement("img");
    image.src = avatarUrl;
    image.alt = "";
    image.loading = "lazy";
    container.append(image);
  } else {
    container.textContent = (profile.display_name || profile.handle || "V").slice(0, 1).toUpperCase();
  }
}

function makePersonCard(profile) {
  const card = document.createElement("article");
  card.className = "person-card is-profile-link";
  card.tabIndex = 0;
  card.setAttribute("role", "link");
  card.setAttribute("aria-label", `View ${profile.display_name || profile.handle}'s profile`);
  card.addEventListener("click", (event) => {
    if (event.target.closest("button")) return;
    openProfileByHandle(profile.handle);
  });
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openProfileByHandle(profile.handle);
    }
  });
  const avatar = document.createElement("span");
  avatar.className = "person-avatar";
  avatar.setAttribute("aria-hidden", "true");
  setAvatarElement(avatar, profile);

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
      await refreshFollowRequests(signedInUser);
      await loadPersonalizedFeed();
      if (peopleQueryInput.value.trim()) await searchPeople();
    }
  } catch (error) {
    peopleStatus.textContent = relationshipError(error);
    button.disabled = false;
    button.textContent = previousLabel;
  }
}

async function refreshFollowRequests(user) {
  const list = document.querySelector("#follow-requests-list");
  if (!list) return;
  list.replaceChildren();
  const { data, error } = await supabase
    .from("follow_requests")
    .select("id, requester_id, requested_id, status, created_at")
    .or(`requester_id.eq.${user.id},requested_id.eq.${user.id}`)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    document.querySelector("#requests-status").textContent = "Follow requests need migration 006.";
    return;
  }
  followRequestRows = data || [];
  const incoming = followRequestRows.filter((row) => row.requested_id === user.id);
  const count = document.querySelector("#request-count");
  count.textContent = String(incoming.length);
  document.querySelector("#requests-status").textContent = incoming.length
    ? "Private follow requests waiting for review."
    : "No pending follow requests.";

  if (!incoming.length) return;
  const ids = incoming.map((row) => row.requester_id);
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, display_name, handle, avatar_path")
    .in("id", ids);
  const profilesById = new Map((profiles || []).map((profile) => [profile.id, profile]));

  for (const request of incoming) {
    const profile = profilesById.get(request.requester_id);
    if (!profile) continue;
    const { card, actions } = makePersonCard(profile);
    addRelationshipButton(actions, "Accept", "is-primary", () =>
      supabase.rpc("accept_follow_request", { request_id: request.id }));
    addRelationshipButton(actions, "Decline", "is-danger", () =>
      supabase.from("follow_requests").delete().eq("id", request.id));
    list.append(card);
  }
}

async function createPost(event) {
  event.preventDefault();
  if (!signedInUser || !supabase) return;
  const input = document.querySelector("#post-body");
  const status = document.querySelector("#post-composer-status");
  const button = document.querySelector("#post-submit-button");
  const body = input.value.trim();
  if (!body || body.length > 5000) {
    status.textContent = "Write between 1 and 5000 characters.";
    return;
  }
  button.disabled = true;
  status.textContent = "";
  try {
    const { error } = await supabase.from("posts").insert({
      author_id: signedInUser.id,
      body,
    });
    if (error) throw error;
    input.value = "";
    document.querySelector("#post-body-count").textContent = "0/5000";
    await loadPersonalizedFeed();
  } catch {
    status.textContent = "Could not publish the post. Check migrations and RLS, then try again.";
  } finally {
    button.disabled = false;
  }
}

async function loadPersonalizedFeed() {
  if (!signedInUser || !supabase) return;
  const feed = document.querySelector("#feed-posts");
  const loading = document.querySelector("#feed-loading-status");
  const empty = document.querySelector("#feed-empty");
  loading.textContent = "Loading your feed…";
  loading.hidden = false;
  empty.hidden = true;

  const { data: following } = await supabase
    .from("follows")
    .select("following_id")
    .eq("follower_id", signedInUser.id);
  const authorIds = [signedInUser.id, ...(following || []).map((row) => row.following_id)];

  const { data: posts, error } = await supabase
    .from("posts")
    .select("id, author_id, body, created_at")
    .in("author_id", [...new Set(authorIds)])
    .order("created_at", { ascending: false })
    .limit(100);

  loading.hidden = true;
  feed.querySelectorAll(".feed-post").forEach((item) => item.remove());
  if (error) {
    loading.textContent = "Could not load your feed. Check database migrations and RLS.";
    loading.hidden = false;
    return;
  }
  if (!posts?.length) {
    empty.hidden = false;
    return;
  }

  const profileIds = [...new Set(posts.map((post) => post.author_id))];
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, display_name, handle, avatar_path")
    .in("id", profileIds);
  const profilesById = new Map((profiles || []).map((profile) => [profile.id, profile]));

  for (const post of posts) {
    const profile = profilesById.get(post.author_id);
    const article = document.createElement("article");
    article.className = "feed-post";
    const header = document.createElement("div");
    header.className = "feed-post-header";
    const avatar = document.createElement("span");
    avatar.className = "person-avatar";
    setAvatarElement(avatar, profile || { display_name: "V", handle: "vibe" });
    const author = document.createElement("div");
    author.className = "feed-post-author";
    author.textContent = profile?.display_name || "VIBE CHAT member";
    const time = document.createElement("time");
    time.className = "feed-post-time";
    time.dateTime = post.created_at;
    time.textContent = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(
      Math.round((new Date(post.created_at).getTime() - Date.now()) / 60000),
      "minute",
    );
    header.append(avatar, author, time);
    const body = document.createElement("p");
    body.className = "feed-post-body";
    body.textContent = post.body;
    article.append(header, body);
    feed.append(article);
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
      .select("id, display_name, handle, bio, avatar_path")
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

  const outgoingRequest = followRequestRows.find((row) =>
    row.requester_id === user.id && row.requested_id === profile.id && row.status === "pending");

  if (followsAvailable) {
    if (isFollowing) {
      addRelationshipButton(actions, "Following", "is-primary", () =>
        supabase.from("follows").delete().eq("follower_id", user.id).eq("following_id", profile.id));
    } else if (profile.is_private && outgoingRequest) {
      addRelationshipButton(actions, "Request sent", "is-primary", () =>
        supabase.from("follow_requests").delete().eq("id", outgoingRequest.id));
    } else if (profile.is_private) {
      addRelationshipButton(actions, "Request follow", "", () =>
        supabase.from("follow_requests").insert({
          requester_id: user.id,
          requested_id: profile.id,
          status: "pending",
        }));
    } else {
      addRelationshipButton(actions, "Follow", "", () =>
        supabase.from("follows").insert({ follower_id: user.id, following_id: profile.id }));
    }
  }

  addRelationshipButton(actions, "Message", "is-primary", () =>
    startDirectConversation(profile.id));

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
      supabase.from("profiles").select("id, display_name, handle, bio, avatar_path, cover_path, is_private").ilike("handle", pattern).limit(10),
      supabase.from("profiles").select("id, display_name, handle, bio, avatar_path, cover_path, is_private").ilike("display_name", pattern).limit(10),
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

async function loginWithPassword() {
  const identifier = getAuthIdentifier(emailInput.value);
  if (!identifier) {
    setStatus("Enter a valid email address or phone number with country code, such as +1 555 123 4567.");
    return;
  }
  if (passwordInput.value.length < 8) {
    setStatus("Your password must be at least 8 characters.");
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Logging in…";
  try {
    const credentials = identifier.type === "phone"
      ? { phone: identifier.value, password: passwordInput.value }
      : { email: identifier.value, password: passwordInput.value };
    const { error } = await supabase.auth.signInWithPassword(credentials);
    if (error) throw error;
  } catch (error) {
    setStatus(friendlyError(error));
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Log in <span aria-hidden="true">↗</span>';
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

  const identifier = getAuthIdentifier(emailInput.value);
  if (!identifier) {
    setStatus("Enter a valid email address or phone number with country code, such as +1 555 123 4567.");
    return;
  }
  emailInput.value = identifier.value;
  const actionButton = isResend ? resendCodeButton : submitButton;
  actionButton.disabled = true;
  actionButton.textContent = isResend ? "Sending…" : "Sending code…";
  let codeSent = false;

  try {
    if (passwordInput.value.length < 8) {
      setStatus("Choose a password with at least 8 characters.");
      actionButton.disabled = false;
      return;
    }
    const options = { data: pendingProfile || undefined };
    const signupParams = identifier.type === "phone"
      ? { phone: identifier.value, password: passwordInput.value, options }
      : { email: identifier.value, password: passwordInput.value, options };
    const { error } = await supabase.auth.signUp(signupParams);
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
    document.querySelector("#auth-eyebrow").textContent = identifier.type === "phone" ? "VERIFY YOUR PHONE" : "VERIFY YOUR EMAIL";
    document.querySelector("#auth-title").textContent = "Enter your verification code.";
    document.querySelector("#auth-subtitle").textContent = `We sent a 6-digit code to ${identifier.value}.`;
    submitButton.innerHTML = 'Verify code <span aria-hidden="true">↗</span>';
    setStatus(identifier.type === "phone" ? "Enter the one-time code from your text message." : "Enter the one-time code from your email.", "success");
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
    setStatus("Enter the 6-digit login code.");
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Verifying…";
  try {
    const identifier = getAuthIdentifier(emailInput.value);
    if (!identifier) throw new Error("Invalid sign-in identifier");
    const verification = identifier.type === "phone"
      ? { phone: identifier.value, token, type: "sms" }
      : { email: identifier.value, token, type: "signup" };
    const { error } = await supabase.auth.verifyOtp(verification);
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
  } else if (authMode === "login") {
    await loginWithPassword();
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

function setProfileAvatarElements(profile) {
  const avatarUrl = getAvatarUrl(profile);
  const mainFallback = document.querySelector("#profile-avatar-fallback");
  const mainImage = document.querySelector("#profile-avatar-image");
  const miniFallback = document.querySelector("#profile-avatar-mini-fallback");
  const miniImage = document.querySelector("#profile-avatar-mini-image");
  const initial = (profile?.display_name || profile?.handle || "V").slice(0, 1).toUpperCase();

  for (const [fallback, image] of [[mainFallback, mainImage], [miniFallback, miniImage]]) {
    fallback.textContent = initial;
    if (avatarUrl) {
      image.src = avatarUrl;
      image.alt = `${profile.display_name || profile.handle}'s profile picture`;
      image.hidden = false;
      fallback.hidden = true;
    } else {
      image.hidden = true;
      fallback.hidden = false;
    }
  }
}

async function loadProfile(profile, isOwnProfile) {
  const requestId = ++profileViewRequest;
  profileStatus.textContent = "Loading profile…";
  profileCard.hidden = false;
  profileEditor.hidden = true;
  document.querySelector("#profile-display-name").textContent = profile.display_name;
  document.querySelector("#profile-public-handle").textContent = `@${profile.handle}`;
  document.querySelector("#profile-detail-handle").textContent = `@${profile.handle}`;
  document.querySelector("#profile-bio").textContent = profile.bio?.trim() || "No biography yet.";
  document.querySelector("#profile-detail-created").textContent = profile.created_at
    ? new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(new Date(profile.created_at))
    : "Account details unavailable";
  document.querySelector("#profile-edit-button").hidden = !isOwnProfile;
  document.querySelector("#profile-settings-button").hidden = !isOwnProfile;
  document.querySelector("#profile-detail-email-row").hidden = !isOwnProfile;
  if (isOwnProfile) document.querySelector("#profile-detail-email").textContent = signedInUser?.phone || signedInUser?.email || "Not available";
  setProfileAvatarElements(profile);
  const coverImage = document.querySelector("#profile-cover-image");
  if (profile.cover_path && supabase) {
    coverImage.src = supabase.storage.from("profile-covers").getPublicUrl(profile.cover_path).data.publicUrl;
    coverImage.hidden = false;
  } else {
    coverImage.hidden = true;
  }

  const [{ count: followerCount }, { count: followingCount }] = await Promise.all([
    supabase.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", profile.id),
    supabase.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", profile.id),
  ]);
  document.querySelector("#profile-follower-count").textContent = String(followerCount || 0);
  document.querySelector("#profile-following-count").textContent = String(followingCount || 0);

  if (isOwnProfile) {
    document.querySelector("#profile-display-name-input").value = profile.display_name || "";
    document.querySelector("#profile-handle-input").value = profile.handle || "";
    document.querySelector("#profile-bio-input").value = profile.bio || "";
    document.querySelector("#profile-bio-count").textContent = String(profile.bio?.length || 0);
    document.querySelector("#private-account-toggle").checked = Boolean(profile.is_private);
    document.querySelector("#message-access-select").value = profile.message_access || "everyone";
  }

  if (requestId !== profileViewRequest) return;
  profileStatus.textContent = isOwnProfile ? "Your profile" : `Viewing @${profile.handle}`;
}

async function openProfileByHandle(handle) {
  if (!signedInUser || !supabase || !handle) return;
  window.location.hash = `profile/${encodeURIComponent(handle)}`;
}

async function openOwnProfile() {
  if (!signedInUser || !supabase) return;
  window.location.hash = "profile";
}

async function routeProfile() {
  if (!signedInUser || !supabase) return;
  if (!window.location.hash.startsWith("#profile") && window.location.hash !== "#settings") return;

  appView.hidden = true;
  profileView.hidden = false;
  homeView.hidden = true;
  authView.hidden = true;
  profileCard.hidden = true;
  profileStatus.textContent = "Loading profile…";

  if (window.location.hash === "#settings") {
    const result = await supabase
      .from("profiles")
      .select("is_private, message_access")
      .eq("id", signedInUser.id)
      .maybeSingle();
    if (result.error) {
      profileStatus.textContent = "Could not load account settings. Apply the account settings migration first.";
      return;
    }
    document.querySelector("#private-account-toggle").checked = Boolean(result.data?.is_private);
    document.querySelector("#message-access-select").value = result.data?.message_access || "everyone";
    accountSettingsPanel.hidden = false;
    profileStatus.textContent = "Account settings";
    return;
  }

  const hashParts = window.location.hash.slice(1).split("/");
  let result;
  if (hashParts[1]) {
    const handle = decodeURIComponent(hashParts[1]).replace(/^@/, "").toLowerCase();
    result = await supabase
      .from("profiles")
      .select("id, display_name, handle, bio, avatar_path, cover_path, is_private, message_access, created_at")
      .eq("handle", handle)
      .maybeSingle();
  } else {
    result = await supabase
      .from("profiles")
      .select("id, display_name, handle, bio, avatar_path, cover_path, is_private, message_access, created_at")
      .eq("id", signedInUser.id)
      .maybeSingle();
  }

  if (result.error) {
    profileCard.hidden = true;
    profileStatus.textContent = "Could not load this profile. Check the database connection and try again.";
    return;
  }
  if (!result.data) {
    profileCard.hidden = true;
    profileStatus.textContent = "That profile could not be found or is not visible to you.";
    return;
  }
  await loadProfile(result.data, result.data.id === signedInUser.id);
}

async function requestPasswordReset() {
  const identifier = getAuthIdentifier(emailInput.value);
  if (!supabase || identifier?.type !== "email") {
    setStatus("Enter your email address to reset a password.");
    return;
  }
  forgotPasswordButton.disabled = true;
  forgotPasswordButton.textContent = "Sending reset email…";
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(identifier.value, {
      redirectTo: window.location.origin,
    });
    if (error) throw error;
    setStatus("Check your email for a secure password reset link.", "success");
  } catch (error) {
    setStatus(friendlyError(error));
  } finally {
    forgotPasswordButton.disabled = false;
    forgotPasswordButton.textContent = "Forgot password?";
  }
}

async function savePrivacySettings() {
  if (!signedInUser || !supabase) return;
  const button = document.querySelector("#privacy-save-button");
  const status = document.querySelector("#privacy-status");
  button.disabled = true;
  status.textContent = "";
  try {
    const { error } = await supabase
      .from("profiles")
      .update({
        is_private: document.querySelector("#private-account-toggle").checked,
        message_access: document.querySelector("#message-access-select").value,
        updated_at: new Date().toISOString(),
      })
      .eq("id", signedInUser.id);
    if (error) throw error;
    status.dataset.kind = "success";
    status.textContent = "Privacy settings saved.";
  } catch {
    status.dataset.kind = "error";
    status.textContent = "Could not save privacy settings. Check the database migration and try again.";
  } finally {
    button.disabled = false;
  }
}

async function updateAccountPassword() {
  if (!supabase) return;
  const input = document.querySelector("#new-password-input");
  const status = document.querySelector("#password-status");
  const button = document.querySelector("#password-save-button");
  const password = input.value;
  if (password.length < 8) {
    status.textContent = "Password must be at least 8 characters.";
    return;
  }
  button.disabled = true;
  status.textContent = "";
  try {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    input.value = "";
    status.dataset.kind = "success";
    status.textContent = "Password updated.";
  } catch (error) {
    status.dataset.kind = "error";
    status.textContent = error?.message?.toLowerCase().includes("password")
      ? "The password could not be updated. Use the reset email link if this account has no password yet."
      : "Could not update the password. Try again after signing in normally.";
  } finally {
    button.disabled = false;
  }
}

async function uploadProfileCover(file) {
  if (!signedInUser || !supabase) return;
  const status = document.querySelector("#profile-editor-status");
  const saveButton = document.querySelector("#profile-save-button");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    status.textContent = "Choose a JPEG, PNG, or WebP cover image.";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    status.textContent = "Cover photos must be 5 MB or smaller.";
    return;
  }
  saveButton.disabled = true;
  saveButton.textContent = "Uploading cover…";
  const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
  const path = `${signedInUser.id}/${Date.now()}.${extension}`;
  try {
    const { error: uploadError } = await supabase.storage
      .from("profile-covers")
      .upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
    if (uploadError) throw uploadError;

    const { data: currentProfile } = await supabase
      .from("profiles")
      .select("cover_path")
      .eq("id", signedInUser.id)
      .maybeSingle();
    const oldPath = currentProfile?.cover_path;

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ cover_path: path, updated_at: new Date().toISOString() })
      .eq("id", signedInUser.id);
    if (updateError) throw updateError;
    if (oldPath && oldPath !== path) await supabase.storage.from("profile-covers").remove([oldPath]);
    status.textContent = "Cover photo uploaded.";
    await routeProfile();
  } catch {
    status.textContent = "Could not upload the cover photo. Apply the account settings migration first.";
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = "Save profile";
  }
}

async function deleteMyAccount() {
  if (!signedInUser || !supabase) return;
  const status = document.querySelector("#delete-account-status");
  const button = document.querySelector("#delete-account-button");
  const confirmed = window.confirm("Delete VIBE CHAT permanently? This cannot be undone.");
  if (!confirmed) return;
  button.disabled = true;
  status.textContent = "Deleting account…";
  try {
    const { error } = await supabase.rpc("delete_my_account");
    if (error) throw error;
    await supabase.auth.signOut({ scope: "local" });
    showHome();
  } catch {
    status.textContent = "Could not delete the account. Apply the account settings migration first and try again.";
  } finally {
    button.disabled = false;
  }
}

function openAccountSettings() {
  if (!signedInUser) return;
  window.location.hash = "settings";
  appView.hidden = true;
  profileView.hidden = false;
  accountSettingsPanel.hidden = false;
  profileCard.hidden = true;
  void routeProfile();
}

async function openMessagesView() {
  if (!signedInUser || !supabase) return;
  homeView.hidden = true;
  authView.hidden = true;
  appView.hidden = true;
  profileView.hidden = true;
  document.querySelector("#messages-view").hidden = false;
  await loadConversations();
}

async function loadConversations(query = "") {
  if (!signedInUser || !supabase) return;
  const status = document.querySelector("#conversation-status");
  const list = document.querySelector("#conversation-list");
  status.textContent = "Loading conversations…";
  list.replaceChildren();

  try {
    const { data, error } = await supabase
      .from("conversations")
      .select("id, kind, created_at, conversation_members(user_id)")
      .eq("kind", "direct")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;

    const matches = (data || []).filter((conversation) => {
      const other = (conversation.conversation_members || []).find((member) => member.user_id !== signedInUser.id);
      if (!query) return Boolean(other);
      const profile = other?.profiles;
      return [profile?.display_name, profile?.handle].some((value) =>
        value?.toLowerCase().includes(query.toLowerCase()));
    });

    const memberIds = [...new Set(matches.flatMap((conversation) =>
      (conversation.conversation_members || []).map((member) => member.user_id)))];
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name, handle, avatar_path")
      .in("id", memberIds);
    const profilesById = new Map((profiles || []).map((profile) => [profile.id, profile]));

    for (const conversation of matches) {
      const otherMember = (conversation.conversation_members || []).find((member) => member.user_id !== signedInUser.id);
      if (otherMember) otherMember.profiles = profilesById.get(otherMember.user_id);
    }

    if (!matches.length) {
      status.textContent = query ? "No matching conversations." : "No conversations yet. Open a profile to start one.";
      return;
    }

    status.textContent = `${matches.length} conversation${matches.length === 1 ? "" : "s"}`;
    for (const conversation of matches) {
      const otherMember = conversation.conversation_members.find((member) => member.user_id !== signedInUser.id);
      const profile = otherMember?.profiles;
      const button = document.createElement("button");
      button.className = `conversation-item${activeConversationId === conversation.id ? " is-active" : ""}`;
      button.type = "button";
      const name = document.createElement("strong");
      name.textContent = profile?.display_name || `@${profile?.handle || "member"}`;
      const handle = document.createElement("span");
      handle.textContent = `@${profile?.handle || "member"}`;
      button.append(name, handle);
      button.addEventListener("click", () => void openConversation(conversation.id, profile));
      list.append(button);
    }
  } catch {
    status.textContent = "Could not load conversations. Apply migration 007 and enable Realtime.";
  }
}

async function openConversation(conversationId, profile) {
  if (!signedInUser || !supabase) return;
  activeConversationId = conversationId;
  document.querySelector("#chat-title").textContent = profile?.display_name || `@${profile?.handle || "member"}`;
  document.querySelector("#chat-composer").hidden = false;
  await loadConversationMessages(conversationId);
  await supabase
    .from("conversation_members")
    .update({ last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", signedInUser.id);

  if (messageRealtimeChannel) await supabase.removeChannel(messageRealtimeChannel);
  messageRealtimeChannel = supabase
    .channel(`conversation:${conversationId}`)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "messages",
      filter: `conversation_id=eq.${conversationId}`,
    }, () => void loadConversationMessages(conversationId))
    .subscribe();
  await loadConversations(document.querySelector("#conversation-search").value.trim());
}

async function loadConversationMessages(conversationId) {
  const container = document.querySelector("#chat-messages");
  container.textContent = "Loading messages…";
  const { data, error } = await supabase
    .from("messages")
    .select("id, sender_id, body, created_at, deleted_at")
    .eq("conversation_id", conversationId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true })
    .limit(500);

  if (error) {
    container.textContent = "Could not load messages. Check conversation policies and migration 007.";
    return;
  }
  container.replaceChildren();
  if (!data?.length) {
    const empty = document.createElement("p");
    empty.className = "people-status";
    empty.textContent = "No messages yet. Start the conversation below.";
    container.append(empty);
    return;
  }

  for (const message of data) {
    const row = document.createElement("article");
    row.className = `chat-message${message.sender_id === signedInUser.id ? " is-own" : ""}`;
    const bubble = document.createElement("div");
    bubble.className = "chat-message-bubble";
    const body = document.createElement("div");
    body.className = "chat-message-body";
    body.textContent = message.body;
    const meta = document.createElement("div");
    meta.className = "chat-message-meta";
    meta.textContent = new Date(message.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    bubble.append(body, meta);
    if (message.sender_id === signedInUser.id) {
      const remove = document.createElement("button");
      remove.className = "chat-message-delete";
      remove.type = "button";
      remove.textContent = "Delete";
      remove.addEventListener("click", () => void deleteChatMessage(message.id));
      bubble.append(remove);
    }
    row.append(bubble);
    container.append(row);
  }
  container.scrollTop = container.scrollHeight;
}

async function sendChatMessage(event) {
  event.preventDefault();
  if (!activeConversationId || !signedInUser) return;
  const input = document.querySelector("#chat-message-input");
  const button = document.querySelector("#chat-send-button");
  const body = input.value.trim();
  if (!body || body.length > 5000) return;
  button.disabled = true;
  try {
    const { error } = await supabase.from("messages").insert({
      conversation_id: activeConversationId,
      sender_id: signedInUser.id,
      body,
    });
    if (error) throw error;
    input.value = "";
  } catch (error) {
    const container = document.querySelector("#chat-messages");
    const status = document.createElement("p");
    status.className = "people-status";
    status.textContent = error?.message?.includes("blocked")
      ? "This conversation is blocked or no longer available."
      : "Could not send the message. Check your connection and conversation access.";
    container.prepend(status);
  } finally {
    button.disabled = false;
  }
}

async function deleteChatMessage(messageId) {
  const { error } = await supabase.rpc("delete_my_message", { message_id: messageId });
  if (!error && activeConversationId) await loadConversationMessages(activeConversationId);
}

async function startDirectConversation(targetUserId) {
  if (!signedInUser || !supabase) return;
  const { data, error } = await supabase.rpc("start_direct_conversation", { target_user_id: targetUserId });
  if (error) {
    document.querySelector("#people-status").textContent = "Could not start this conversation. Check messaging privacy and migration 007.";
    return;
  }
  await openMessagesView();
  await openConversation(data, null);
}

function closeProfileEditor() {
  profileEditor.hidden = true;
  document.querySelector("#profile-editor-status").textContent = "";
}

async function saveProfile(event) {
  event.preventDefault();
  if (!signedInUser || !supabase) return;

  const displayName = document.querySelector("#profile-display-name-input").value.trim();
  const handle = document.querySelector("#profile-handle-input").value.trim().toLowerCase();
  const bio = document.querySelector("#profile-bio-input").value.trim();
  const status = document.querySelector("#profile-editor-status");
  const saveButton = document.querySelector("#profile-save-button");

  if (!/^[a-z0-9_]{3,24}$/.test(handle)) {
    status.textContent = "Username must be 3-24 characters using letters, numbers, or underscores.";
    return;
  }
  if (!displayName || displayName.length > 50) {
    status.textContent = "Display name must contain 1-50 characters.";
    return;
  }
  if (bio.length > 280) {
    status.textContent = "Biography must be 280 characters or fewer.";
    return;
  }

  saveButton.disabled = true;
  saveButton.textContent = "Saving…";
  status.textContent = "";

  try {
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: displayName, handle, bio, updated_at: new Date().toISOString() })
      .eq("id", signedInUser.id);
    if (error) throw error;
    closeProfileEditor();
    await routeProfile();
  } catch (error) {
    const message = error?.message?.toLowerCase() || "";
    status.textContent = message.includes("duplicate") || message.includes("unique")
      ? "That username is already in use. Choose another username."
      : "Could not save your profile. Check your connection and try again.";
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = "Save profile";
  }
}

async function uploadProfileAvatar(file) {
  if (!signedInUser || !supabase) return;
  const status = document.querySelector("#profile-editor-status");
  const saveButton = document.querySelector("#profile-save-button");
  const fileStatus = document.querySelector("#profile-avatar-file-status");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    status.textContent = "Choose a JPEG, PNG, or WebP image.";
    fileStatus.textContent = "JPEG, PNG or WebP · 5 MB max";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    status.textContent = "Profile pictures must be 5 MB or smaller.";
    fileStatus.textContent = "JPEG, PNG or WebP · 5 MB max";
    return;
  }

  fileStatus.textContent = file.name;
  const previewUrl = URL.createObjectURL(file);
  const miniImage = document.querySelector("#profile-avatar-mini-image");
  const miniFallback = document.querySelector("#profile-avatar-mini-fallback");
  miniImage.src = previewUrl;
  miniImage.hidden = false;
  miniFallback.hidden = true;

  saveButton.disabled = true;
  saveButton.textContent = "Uploading picture…";
  status.textContent = "";
  const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
  const path = `${signedInUser.id}/${Date.now()}.${extension}`;

  try {
    const { error: uploadError } = await supabase.storage
      .from("profile-avatars")
      .upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
    if (uploadError) throw uploadError;

    const { data: currentProfile } = await supabase
      .from("profiles")
      .select("avatar_path")
      .eq("id", signedInUser.id)
      .maybeSingle();
    const oldPath = currentProfile?.avatar_path;

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_path: path, updated_at: new Date().toISOString() })
      .eq("id", signedInUser.id);
    if (updateError) throw updateError;

    if (oldPath && oldPath !== path) {
      await supabase.storage.from("profile-avatars").remove([oldPath]);
    }
    status.textContent = "Profile picture uploaded.";
    await routeProfile();
  } catch (error) {
    const message = error?.message?.toLowerCase() || "";
    status.textContent = message.includes("bucket")
      ? "Avatar storage is not configured yet. Ask the project owner to apply the profile storage migration."
      : "Could not upload the profile picture. Check the file and try again.";
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = "Save profile";
    URL.revokeObjectURL(previewUrl);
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
emailInput.addEventListener("input", () => {
  if (authPhase !== "verify") {
    forgotPasswordButton.hidden = authMode === "register" || getAuthIdentifier(emailInput.value)?.type !== "email";
  }
});

authForm.addEventListener("submit", submitAuth);
peopleSearchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void searchPeople();
});
resendCodeButton.addEventListener("click", () => requestEmailCode(true));
changeEmailButton.addEventListener("click", () => setAuthMode(pendingMode));
document.querySelector("#signout-button").addEventListener("click", signOut);
document.querySelector("#profile-signout-button").addEventListener("click", signOut);
document.querySelector("#messages-signout-button").addEventListener("click", signOut);
document.querySelector("#messages-nav-button").addEventListener("click", openMessagesView);
document.querySelector("#messages-back-button").addEventListener("click", () => {
  if (messageRealtimeChannel) void supabase.removeChannel(messageRealtimeChannel);
  messageRealtimeChannel = null;
  activeConversationId = null;
  window.location.hash = "feed";
  if (signedInUser) void showAuthenticatedHome(signedInUser);
});
document.querySelector("#conversation-search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void loadConversations(document.querySelector("#conversation-search").value.trim());
});
document.querySelector("#chat-composer").addEventListener("submit", sendChatMessage);
document.querySelector("#profile-nav-button").addEventListener("click", openOwnProfile);
document.querySelector("#profile-back-button").addEventListener("click", () => {
  window.location.hash = "feed";
  if (signedInUser) void showAuthenticatedHome(signedInUser);
});
document.querySelector("#profile-edit-button").addEventListener("click", () => {
  profileEditor.hidden = false;
  document.querySelector("#profile-editor-status").textContent = "";
  document.querySelector("#profile-display-name-input").focus();
});
document.querySelector("#profile-editor-close").addEventListener("click", closeProfileEditor);
profileEditor.addEventListener("submit", saveProfile);
document.querySelector("#post-composer").addEventListener("submit", createPost);
document.querySelector("#post-body").addEventListener("input", (event) => {
  document.querySelector("#post-body-count").textContent = `${event.target.value.length}/5000`;
});
document.querySelector("#profile-bio-input").addEventListener("input", (event) => {
  document.querySelector("#profile-bio-count").textContent = String(event.target.value.length);
});
document.querySelector("#profile-avatar-input").addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (file) void uploadProfileAvatar(file);
  event.target.value = "";
});
document.querySelector("#profile-cover-input").addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (file) void uploadProfileCover(file);
});
forgotPasswordButton.addEventListener("click", () => void requestPasswordReset());
document.querySelector("#privacy-save-button").addEventListener("click", () => void savePrivacySettings());
document.querySelector("#password-save-button").addEventListener("click", () => void updateAccountPassword());
document.querySelector("#delete-account-button").addEventListener("click", () => void deleteMyAccount());
document.querySelector("#account-settings-button").addEventListener("click", openAccountSettings);
document.querySelector("#profile-settings-button").addEventListener("click", openAccountSettings);
document.querySelector("#account-settings-close").addEventListener("click", () => {
  accountSettingsPanel.hidden = true;
  window.location.hash = "profile";
  void routeProfile();
});
window.addEventListener("hashchange", () => {
  if (window.location.hash.startsWith("#profile")) void routeProfile();
});

if (supabaseConfigured && supabase) {
  supabase.auth.onAuthStateChange((event, session) => {
    window.setTimeout(() => {
      if (event === "PASSWORD_RECOVERY" && session?.user) {
        signedInUser = session.user;
        openAccountSettings();
        document.querySelector("#password-status").textContent = "Choose a new password below.";
      } else if (session?.user) {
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
