const API_BASE = "https://nthits-api.onrender.com";
let csrfToken = "";
let selectedVideo = null;
let maxDurationSeconds = null;
let creatorCanPublish = false;
let appAudited = false;
let polling = false;

const $ = (id) => document.getElementById(id);
const connectButton = $("connectButton");
const disconnectButton = $("disconnectButton");
const publishButton = $("publishButton");
const privacy = $("privacy");
const accountName = $("tiktok-account-name");
const accountStatus = $("tiktok-account-status");
const accountMark = document.querySelector(".account-mark");
const comments = $("comment");
const duet = $("duet");
const stitch = $("stitch");
const videoFile = $("videoFile");
const videoPreview = $("videoPreview");
const publishStatus = $("publishStatus");
const publishMode = $("publishMode");
const scheduleFields = $("scheduleFields");
const commercialDisclosure = $("commercialDisclosure");
const ownBrand = $("ownBrand");
const brandedContent = $("brandedContent");
const musicConsent = $("musicConsent");
const brandedConsent = $("brandedConsent");
const accountPrivateConsent = $("accountPrivateConsent");

function showPublishStatus(message, type = "info") {
  publishStatus.textContent = message;
  publishStatus.className = `status-message ${type}`;
}

function resetPublishStatus() {
  publishStatus.textContent = "";
  publishStatus.className = "status-message";
}

function updateCommercialControls() {
  const enabled = commercialDisclosure.checked;
  if (!enabled) {
    ownBrand.checked = false;
    brandedContent.checked = false;
    brandedConsent.checked = false;
  }
  if (!brandedContent.checked) brandedConsent.checked = false;
  $("commercialOptions").hidden = !enabled;
  $("musicConsentPanel").hidden = brandedContent.checked;
  $("brandedConsentPanel").hidden = !brandedContent.checked;
  const brandedPrivacyAllowed = ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS"].includes(privacy.value);
  brandedContent.disabled = !enabled || !brandedPrivacyAllowed;
  const privateOption = [...privacy.options].find((option) => option.value === "SELF_ONLY");
  if (privateOption) {
    privateOption.disabled = enabled && brandedContent.checked;
    privateOption.title = privateOption.disabled ? "Branded content visibility cannot be set to private." : "";
  }
  const disclosureResult = $("disclosureResult");
  if (enabled && !ownBrand.checked && !brandedContent.checked) {
    disclosureResult.textContent = "You need to indicate if your content promotes yourself, a third party, or both.";
    disclosureResult.title = disclosureResult.textContent;
  } else if (enabled && brandedContent.checked) {
    disclosureResult.textContent = "Your photo/video will be labeled as 'Paid partnership'.";
    disclosureResult.removeAttribute("title");
  } else if (enabled && ownBrand.checked) {
    disclosureResult.textContent = "Your photo/video will be labeled as 'Promotional content'.";
    disclosureResult.removeAttribute("title");
  } else {
    disclosureResult.textContent = "Select whether this promotes your own brand, a third party, or both.";
    disclosureResult.removeAttribute("title");
  }
  $("brandedNotice").textContent = brandedPrivacyAllowed
    ? "Branded content requires the matching TikTok disclosure and policy consent."
    : "Branded content is available only with Everyone or Friends privacy.";
}

function updatePublishButton() {
  const requiredMusicConsent = brandedContent.checked ? brandedConsent.checked : musicConsent.checked;
  const brandedPrivacyAllowed = !brandedContent.checked || ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS"].includes(privacy.value);
  const ready = selectedVideo && privacy.value && creatorCanPublish && maxDurationSeconds > 0 && requiredMusicConsent
    && brandedPrivacyAllowed
    && (!commercialDisclosure.checked || ownBrand.checked || brandedContent.checked)
    && (!brandedContent.checked || brandedConsent.checked)
    && (appAudited || accountPrivateConsent.checked);
  publishButton.disabled = !ready || polling || publishMode.value === "schedule";
}

function setPrivacyMessage(message) {
  const option = document.createElement("option");
  option.value = "";
  option.textContent = message;
  option.disabled = true;
  option.selected = true;
  privacy.replaceChildren(option);
  privacy.disabled = true;
  updatePublishButton();
}

function loadCreatorInfo(data) {
  creatorCanPublish = data.creator_can_publish === true;
  appAudited = data.app_audited === true;
  maxDurationSeconds = Number(data.max_video_post_duration_sec) || null;
  $("durationNotice").textContent = maxDurationSeconds
    ? `TikTok currently allows videos up to ${maxDurationSeconds} seconds for this account.`
    : "TikTok did not return a video duration limit; publishing will remain disabled.";
  const options = Array.isArray(data.privacy_level_options) ? data.privacy_level_options : [];
  if (!creatorCanPublish) {
    setPrivacyMessage("TikTok says this account cannot publish right now.");
    $("privacyNotice").textContent = data.creator_publish_block_reason || "TikTok reported that publishing is unavailable. Try again later.";
  } else if (!options.length) {
    setPrivacyMessage("TikTok did not return privacy options. Reconnect and try again.");
  } else {
    const labels = { PUBLIC_TO_EVERYONE: "Everyone", FOLLOWER_OF_CREATOR: "Followers", MUTUAL_FOLLOW_FRIENDS: "Friends", SELF_ONLY: "Only me" };
    const placeholder = new Option("Select a privacy setting", "", true, true);
    placeholder.disabled = true;
    privacy.replaceChildren(placeholder);
    options.forEach((value) => {
      const option = new Option(labels[value] || value, value);
      if (!appAudited && value !== "SELF_ONLY") {
        option.disabled = true;
        option.textContent += " (available after TikTok audit)";
      }
      privacy.appendChild(option);
    });
    privacy.value = "";
    privacy.disabled = false;
    $("privacyNotice").textContent = appAudited
      ? "Choose one of the privacy options currently returned by TikTok."
      : "TikTok has not audited this app yet. Only “Only me” is available, and the creator account must be private.";
  }
  [comments, duet, stitch].forEach((checkbox) => { checkbox.checked = false; });
  comments.disabled = data.comment_disabled === true;
  duet.disabled = data.duet_disabled === true;
  stitch.disabled = data.stitch_disabled === true;
  $("unauditedNotice").hidden = appAudited;
  updateCommercialControls();
  updatePublishButton();
}

async function checkTikTokConnection() {
  try {
    const response = await fetch(`${API_BASE}/status`, { credentials: "include" });
    const data = await response.json();
    csrfToken = data.csrf_token || "";
    if (response.status === 403 && data.authorized === false) {
      connectButton.hidden = false;
      disconnectButton.hidden = true;
      accountName.textContent = "TikTok account";
      accountStatus.textContent = "This account is not authorized. Visit Request access to contact NT_Hits.";
      creatorCanPublish = false;
      setPrivacyMessage("Access approval is required.");
      return;
    }
    if (!response.ok) throw new Error(data.error || "Status request failed");
    if (!data.connected) {
      connectButton.hidden = false;
      disconnectButton.hidden = true;
      accountName.textContent = "TikTok account";
      accountStatus.textContent = "Connect your TikTok account to continue.";
      creatorCanPublish = false;
      setPrivacyMessage("Connect TikTok to load privacy options.");
      return;
    }
    connectButton.hidden = true;
    disconnectButton.hidden = false;
    accountName.textContent = data.creator_nickname || "TikTok creator";
    accountStatus.textContent = `${data.creator_username ? `@${data.creator_username} · ` : ""}Connected TikTok creator`;
    accountMark.replaceChildren();
    if (data.creator_avatar_url) {
      const avatar = document.createElement("img");
      avatar.src = data.creator_avatar_url;
      avatar.alt = "TikTok creator avatar";
      avatar.referrerPolicy = "no-referrer";
      accountMark.appendChild(avatar);
    } else {
      accountMark.textContent = "T";
    }
    loadCreatorInfo(data);
  } catch (error) {
    connectButton.hidden = false;
    disconnectButton.hidden = true;
    accountStatus.textContent = "Unable to check TikTok connection.";
    creatorCanPublish = false;
    setPrivacyMessage("Unable to load privacy options. Check your connection and retry.");
    console.error("TikTok connection error:", error);
  }
}

async function pollPublishStatus(publishId) {
  const maxAttempts = 30;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(`${API_BASE}/video-status`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        credentials: "include",
        body: JSON.stringify({ publish_id: publishId })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Status lookup failed");
      const status = data.tiktok?.data?.status || data.status;
      if (status === "PUBLISH_COMPLETE") {
        showPublishStatus("TikTok confirmed that the video was published.", "success");
        return;
      }
      if (status === "FAILED") throw new Error(data.tiktok?.data?.fail_reason || "TikTok could not process this video.");
      showPublishStatus(`TikTok is processing this video. Check ${attempt}/${maxAttempts} · Publish ID: ${publishId}`, "info");
    } catch (error) {
      showPublishStatus(`Could not confirm publication status: ${error.message} · Publish ID: ${publishId}`, "error");
      return;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 3000));
  }
  showPublishStatus(`TikTok is still processing the video. No completion is assumed. Publish ID: ${publishId}`, "info");
}

videoFile.addEventListener("change", () => {
  resetPublishStatus();
  selectedVideo = videoFile.files[0] || null;
  if (!selectedVideo) {
    videoPreview.innerHTML = "<div><strong>Video preview</strong><p class='muted'>Select an MP4 video to preview it before publishing.</p></div>";
    updatePublishButton();
    return;
  }
  if (selectedVideo.type !== "video/mp4" && !selectedVideo.name.toLowerCase().endsWith(".mp4")) {
    selectedVideo = null;
    videoFile.value = "";
    videoPreview.innerHTML = "<div><strong>Invalid file</strong><p class='muted'>Only MP4 videos are accepted.</p></div>";
    showPublishStatus("Select an MP4 video.", "error");
    updatePublishButton();
    return;
  }
  const video = document.createElement("video");
  video.controls = true;
  video.preload = "metadata";
  video.src = URL.createObjectURL(selectedVideo);
  video.addEventListener("loadedmetadata", () => {
    if (maxDurationSeconds && video.duration > maxDurationSeconds) {
      showPublishStatus(`This video is ${Math.ceil(video.duration)} seconds; this account limit is ${maxDurationSeconds} seconds.`, "error");
      selectedVideo = null;
      updatePublishButton();
    }
  }, { once: true });
  videoPreview.replaceChildren(video);
  updatePublishButton();
});

privacy.addEventListener("change", () => { resetPublishStatus(); updateCommercialControls(); updatePublishButton(); });
[commercialDisclosure, ownBrand, brandedContent, musicConsent, brandedConsent, accountPrivateConsent, comments, duet, stitch].forEach((element) => {
  element.addEventListener("change", () => { updateCommercialControls(); updatePublishButton(); });
});
publishMode.addEventListener("change", () => {
  resetPublishStatus();
  scheduleFields.style.display = publishMode.value === "schedule" ? "block" : "none";
  if (publishMode.value === "schedule") showPublishStatus("Scheduling is not available yet. Choose Publish now.", "info");
  updatePublishButton();
});
connectButton.addEventListener("click", () => { window.location.href = `${API_BASE}/oauth/login`; });
disconnectButton.addEventListener("click", async () => {
  if (!window.confirm("Disconnect this TikTok account from NT_Hits?")) return;
  disconnectButton.disabled = true;
  accountStatus.textContent = "Disconnecting TikTok account...";
  try {
    const response = await fetch(`${API_BASE}/disconnect`, {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": csrfToken }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not disconnect TikTok.");
    csrfToken = "";
    creatorCanPublish = false;
    maxDurationSeconds = null;
    accountName.textContent = "TikTok account";
    accountStatus.textContent = data.revoked
      ? "TikTok account disconnected. You can connect again at any time."
      : "Disconnected from NT_Hits. TikTok could not confirm token revocation; review connected apps in TikTok settings.";
    accountMark.replaceChildren(document.createTextNode("T"));
    connectButton.hidden = false;
    disconnectButton.hidden = true;
    setPrivacyMessage("Connect TikTok to load privacy options.");
    $("durationNotice").textContent = "Select a video to check its duration limit.";
    updatePublishButton();
  } catch (error) {
    accountStatus.textContent = error.message;
    console.error("TikTok disconnect error:", error);
  } finally {
    disconnectButton.disabled = false;
  }
});

publishButton.addEventListener("click", async () => {
  if (!selectedVideo || !privacy.value) return;
  if (publishMode.value === "schedule") {
    showPublishStatus("Scheduling is not available yet. Choose Publish now.", "error");
    return;
  }
  const requiredMusicConsent = brandedContent.checked ? brandedConsent.checked : musicConsent.checked;
  if (!requiredMusicConsent || (!appAudited && !accountPrivateConsent.checked)) {
    showPublishStatus("Complete the required declarations before continuing.", "error");
    return;
  }
  if (commercialDisclosure.checked && !ownBrand.checked && !brandedContent.checked) {
    showPublishStatus("Select Your brand, Branded content, or both.", "error");
    return;
  }
  if (brandedContent.checked && !brandedConsent.checked) {
    showPublishStatus("Accept the Branded Content Policy before publishing branded content.", "error");
    return;
  }
  const confirmation = window.confirm(`Review complete. Send this video to TikTok for ${accountName.textContent} with ${privacy.options[privacy.selectedIndex].text}? TikTok may take several minutes to process it.`);
  if (!confirmation) return;

  polling = true;
  updatePublishButton();
  showPublishStatus("Sending video to TikTok. Processing may take several minutes.", "info");
  const formData = new FormData();
  formData.append("video", selectedVideo, selectedVideo.name);
  formData.append("title", $("title").value.trim());
  formData.append("privacy_level", privacy.value);
  formData.append("disable_comment", String(!comments.checked));
  formData.append("disable_duet", String(!duet.checked));
  formData.append("disable_stitch", String(!stitch.checked));
  formData.append("publish_consent", "true");
  formData.append("music_usage_consent", String(brandedContent.checked ? brandedConsent.checked : musicConsent.checked));
  formData.append("branded_content_consent", String(brandedConsent.checked));
  formData.append("commercial_disclosure_enabled", String(commercialDisclosure.checked));
  formData.append("brand_organic_toggle", String(ownBrand.checked));
  formData.append("brand_content_toggle", String(brandedContent.checked));
  formData.append("account_private_confirm", String(accountPrivateConsent.checked));
  try {
    const response = await fetch(`${API_BASE}/publish-video`, {
      method: "POST", body: formData, credentials: "include", headers: { "X-CSRF-Token": csrfToken }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "TikTok rejected the publishing request.");
    if (!data.publish_id) throw new Error("TikTok did not return a publish_id.");
    showPublishStatus("Video uploaded. Waiting for TikTok to confirm publication.", "info");
    await pollPublishStatus(data.publish_id);
  } catch (error) {
    console.error("Publish error:", error);
    showPublishStatus(`Publishing error: ${error.message}`, "error");
  } finally {
    polling = false;
    updatePublishButton();
  }
});

updateCommercialControls();
checkTikTokConnection();
