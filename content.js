// content.js

console.log("SlopSniffer content script loaded!");

// Debounce function to limit how often we process posts
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

function findLinkedInPosts() {
  // New SDUI/React feed
  const newPosts = document.querySelectorAll('[data-testid="mainFeed"] [role="listitem"]');
  if (newPosts.length > 0) return newPosts;
  // Legacy Ember direct post page
  return document.querySelectorAll('div.feed-shared-update-v2');
}

function findLinkedInComments() {
  // New SDUI/React feed
  const newComments = document.querySelectorAll('[componentkey^="replaceableComment_"][viewtrackingspecs]');
  if (newComments.length > 0) return newComments;
  // Legacy Ember direct post page
  return document.querySelectorAll('article.comments-comment-entity');
}

function isJobPosting(postElement) {
  // Check 1: Look for job-specific URL (most reliable)
  if (postElement.querySelector('a[href*="linkedin.com/jobs/view"]')) {
    return true;
  }

  // Check 2: Look for "View job" button text (class-agnostic)
  const buttons = postElement.querySelectorAll('button, [role="button"]');
  for (let button of buttons) {
    if (button.textContent.trim() === 'View job') {
      return true;
    }
  }

  return false;
}

// Applies the full (stacked) or compact (side-by-side) layout to a post overlay.
function setPostOverlayLayout(parts, compact) {
  const { overlay, img, textBlock, text, reasonText, version } = parts;

  Object.assign(overlay.style, {
    flexDirection: compact ? "row" : "column",
    justifyContent: compact ? "center" : "flex-start",
    padding: compact ? "8px 16px" : "20px 8px 8px",
    gap: compact ? "16px" : "0",
  });

  // Width and height are both set so the layout can be measured before the image loads
  img.style.width = compact ? "48px" : "80px";
  img.style.height = compact ? "48px" : "80px";
  img.style.marginBottom = compact ? "0" : "10px";
  img.style.flexShrink = "0";

  textBlock.style.alignItems = compact ? "flex-start" : "center";
  textBlock.style.textAlign = compact ? "left" : "center";

  text.style.fontSize = compact ? "14px" : "";
  reasonText.style.fontSize = compact ? "12px" : "13px";
  reasonText.style.marginBottom = compact ? "6px" : "12px";
  version.style.display = compact ? "none" : "";
}

// Picks the largest layout that fits inside the post, so the reveal button stays visible.
function fitPostOverlay(parts, postElement, originalMinHeight) {
  const { overlay, img, textBlock } = parts;

  postElement.style.minHeight = originalMinHeight;

  setPostOverlayLayout(parts, false);
  // Column layout starts at the top, so any overflow shows up in scrollHeight
  if (overlay.scrollHeight <= overlay.clientHeight) {
    return;
  }

  setPostOverlayLayout(parts, true);
  // Row layout centers its items vertically, so measure the tallest one directly
  const styles = getComputedStyle(overlay);
  const neededHeight =
    Math.max(img.offsetHeight, textBlock.offsetHeight) +
    parseFloat(styles.paddingTop) +
    parseFloat(styles.paddingBottom);
  if (neededHeight <= overlay.clientHeight) {
    return;
  }

  // Too short even for the compact layout: make the post tall enough to show it
  const borders = parseFloat(styles.borderTopWidth) + parseFloat(styles.borderBottomWidth);
  postElement.style.minHeight = `${Math.ceil(neededHeight + borders)}px`;
}

// "Overlay" mode for posts. Returns { node, teardown } like the other presentation functions.
function overlayPost(postElement, reason, onReveal) {
  const overlay = document.createElement("div");
  overlay.className = "slop-sniffer-overlay";

  const img = document.createElement("img");
  img.src = chrome.runtime.getURL("logo.png");
  img.alt = "SlopSniffer logo";

  const textBlock = document.createElement("div");
  textBlock.style.display = "flex";
  textBlock.style.flexDirection = "column";
  textBlock.style.minWidth = "0";

  const text = document.createElement("p");
  text.innerText = "Woof! AI-Generated Content Detected!";
  text.style.fontWeight = "bold";

  const reasonText = document.createElement("p");
  reasonText.innerText = `AI Content Pattern Detected: ${reason}`;
  reasonText.style.color = "#DAA520";
  reasonText.style.fontWeight = "500";
  reasonText.style.fontStyle = "italic";

  const version = document.createElement("p");
  const fullVersion = chrome.runtime.getManifest().version;
  const majorMinor = fullVersion.split('.').slice(0, 2).join('.');
  version.innerText = `Post hidden courtesy of SlopSniffer v${majorMinor}`;
  version.style.fontSize = "12px";
  version.style.color = "#666";
  version.style.marginBottom = "10px";

  const button = document.createElement("button");
  button.innerText = "Show me the slop, anyway!";
  button.style.cursor = "pointer";
  button.style.border = "1px solid #ccc";
  button.style.padding = "6px 12px";
  button.style.background = "#f9f9f9";

  const originalMinHeight = postElement.style.minHeight;
  const originalPosition = postElement.style.position;
  const parts = { overlay, img, textBlock, text, reasonText, version };

  // Re-fit when the post changes size, e.g. when its images finish loading
  const resizeObserver = new ResizeObserver(() => {
    fitPostOverlay(parts, postElement, originalMinHeight);
  });

  button.addEventListener("click", onReveal);

  textBlock.appendChild(text);
  textBlock.appendChild(reasonText);
  textBlock.appendChild(version);
  textBlock.appendChild(button);
  overlay.appendChild(img);
  overlay.appendChild(textBlock);

  // Style the overlay
  Object.assign(overlay.style, {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    backgroundColor: "white",
    border: "3px solid gold",
    display: "flex",
    alignItems: "center",
    zIndex: 50,
  });

  // Position the overlay over the entire post
  // Always use the main post element, not a sub-container
  postElement.style.position = "relative";
  postElement.appendChild(overlay);

  fitPostOverlay(parts, postElement, originalMinHeight);
  resizeObserver.observe(postElement);

  return {
    node: overlay,
    teardown: () => {
      resizeObserver.disconnect();
      overlay.remove();
      postElement.style.minHeight = originalMinHeight;
      postElement.style.position = originalPosition;
    },
  };
}

function overlayComment(commentElement, reason, onReveal) {
  const overlay = document.createElement("div");
  overlay.className = "slop-sniffer-comment-overlay";

  const text = document.createElement("p");
  text.innerText = "Woof! AI-Generated Comment Detected!";
  text.style.fontWeight = "bold";
  text.style.fontSize = "13px";
  text.style.color = "#DAA520";
  text.style.marginBottom = "8px";

  const button = document.createElement("button");
  button.innerText = "Show me the slop, anyway!";
  button.style.cursor = "pointer";
  button.style.border = "1px solid #ccc";
  button.style.padding = "4px 8px";
  button.style.background = "#f9f9f9";
  button.style.fontSize = "11px";

  button.addEventListener("click", onReveal);

  overlay.appendChild(text);
  overlay.appendChild(button);

  // Style the overlay - more compact for comments
  Object.assign(overlay.style, {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
    backgroundColor: "rgba(255, 255, 255, 0.98)",
    border: "2px solid gold",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    padding: "8px",
    zIndex: 50,
    fontSize: "12px",
  });

  // Apply overlay to entire comment article (covers profile pic, name, and content)
  const originalPosition = commentElement.style.position;
  commentElement.style.position = "relative";
  commentElement.appendChild(overlay);

  return {
    node: overlay,
    teardown: () => {
      overlay.remove();
      commentElement.style.position = originalPosition;
    },
  };
}

// Sets inline styles with !important and returns a function that puts the previous values back.
function overrideStyles(element, styles) {
  const saved = Object.keys(styles).map((property) => [
    property,
    element.style.getPropertyValue(property),
    element.style.getPropertyPriority(property),
  ]);
  for (const [property, value] of Object.entries(styles)) {
    element.style.setProperty(property, value, "important");
  }
  return () => {
    for (const [property, value, priority] of saved) {
      if (value) {
        element.style.setProperty(property, value, priority);
      } else {
        element.style.removeProperty(property);
      }
    }
  };
}

// "Collapsed" mode: shrinks the post or comment to a one-line bar with a Show button.
function collapseElement(element, kind, reason, onReveal) {
  const barHeight = kind === "post" ? 44 : 36;

  const bar = document.createElement("div");
  bar.className = "slop-sniffer-collapsed";

  const img = document.createElement("img");
  img.src = chrome.runtime.getURL("logo.png");
  img.alt = "SlopSniffer logo";
  Object.assign(img.style, { width: "24px", height: "24px", flexShrink: "0" });

  const label = document.createElement("span");
  label.innerText = `${kind === "post" ? "Post" : "Comment"} hidden by SlopSniffer: ${reason}`;
  label.title = label.innerText;
  Object.assign(label.style, {
    flex: "1",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: "#666",
  });

  const button = document.createElement("button");
  button.innerText = "Show";
  Object.assign(button.style, {
    cursor: "pointer",
    border: "1px solid #ccc",
    padding: "2px 10px",
    background: "#f9f9f9",
    flexShrink: "0",
  });
  button.addEventListener("click", onReveal);

  bar.appendChild(img);
  bar.appendChild(label);
  bar.appendChild(button);

  Object.assign(bar.style, {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    padding: "0 12px",
    backgroundColor: "white",
    border: "2px solid gold",
    fontSize: "13px",
    zIndex: 50,
  });

  const restoreStyles = overrideStyles(element, {
    position: "relative",
    "box-sizing": "border-box",
    height: `${barHeight}px`,
    "min-height": "0",
    "max-height": `${barHeight}px`,
    overflow: "hidden",
  });
  element.appendChild(bar);

  return {
    node: bar,
    teardown: () => {
      bar.remove();
      restoreStyles();
    },
  };
}

// "Removed" mode: hides the post or comment completely.
function removeElement(element) {
  return { node: null, teardown: overrideStyles(element, { display: "none" }) };
}

function markRevealedComment(commentElement) {
  // Add gold border box around revealed comment
  commentElement.style.setProperty('border', '2px solid gold', 'important');
  commentElement.style.setProperty('border-radius', '4px', 'important');
  commentElement.style.setProperty('padding', '8px', 'important');
}

// ---- Display mode ----
// The user picks a mode in the toolbar popup (popup.html). It applies to posts and comments.

const DISPLAY_MODES = ["overlay", "collapsed", "removed"];
const DEFAULT_DISPLAY_MODE = "overlay";
let displayMode = DEFAULT_DISPLAY_MODE;

// How each flagged element is currently hidden: { node, teardown }
const presentations = new WeakMap();
// Flagged elements hidden on the current page, for the toolbar badge in "removed" mode
const hiddenElements = new Set();

function normalizeDisplayMode(mode) {
  return DISPLAY_MODES.includes(mode) ? mode : DEFAULT_DISPLAY_MODE;
}

function updateBadge() {
  const count = displayMode === "removed" ? hiddenElements.size : 0;
  try {
    chrome.runtime.sendMessage({ type: "slopCount", count }).catch(() => {});
  } catch (error) {
    // The extension was reloaded and this content script is orphaned; nothing to update
  }
}

// Hides an element in the current display mode, replacing any earlier presentation.
function applyDisplayMode(element) {
  presentations.get(element)?.teardown();

  const kind = element.dataset.slopKind;
  const reason = element.dataset.slopReason;
  const onReveal = () => revealFlagged(element);

  let presentation;
  if (displayMode === "removed") {
    presentation = removeElement(element);
  } else if (displayMode === "collapsed") {
    presentation = collapseElement(element, kind, reason, onReveal);
  } else if (kind === "post") {
    presentation = overlayPost(element, reason, onReveal);
  } else {
    presentation = overlayComment(element, reason, onReveal);
  }
  presentations.set(element, presentation);
}

function hideFlagged(element, kind, reason) {
  // The user already chose to see this one
  if (element.dataset.slopState === "revealed") {
    return;
  }
  element.dataset.slopKind = kind;
  element.dataset.slopReason = reason;
  element.dataset.slopState = "hidden";
  hiddenElements.add(element);
  applyDisplayMode(element);
  updateBadge();
}

function revealFlagged(element) {
  const presentation = presentations.get(element);
  if (!presentation) {
    return;
  }
  presentations.delete(element);
  hiddenElements.delete(element);
  element.dataset.slopState = "revealed";
  updateBadge();

  const finish = () => {
    presentation.teardown();
    if (element.dataset.slopKind === "post") {
      // Add persistent gold border and feedback buttons
      addFeedbackUI(element, element.dataset.slopReason);
    } else {
      markRevealedComment(element);
    }
  };

  if (presentation.node) {
    presentation.node.style.transition = "opacity 0.3s ease";
    presentation.node.style.opacity = 0;
    setTimeout(finish, 300);
  } else {
    finish();
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync" || !changes.displayMode) {
    return;
  }
  displayMode = normalizeDisplayMode(changes.displayMode.newValue);
  document.querySelectorAll('[data-slop-state="hidden"]').forEach(applyDisplayMode);
  updateBadge();
});

function addFeedbackUI(postElement, reason) {
  // Add gold border to the post with !important to override LinkedIn's styles
  postElement.style.setProperty('border', '3px solid gold', 'important');
  postElement.style.setProperty('border-radius', '8px', 'important');
  postElement.style.setProperty('box-sizing', 'border-box', 'important');
  
  // Create feedback container
  const feedbackContainer = document.createElement("div");
  feedbackContainer.className = "slop-feedback-container";
  feedbackContainer.style.cssText = `
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 8px;
    background: #fff9e6;
    margin: 8px;
    border-radius: 4px;
    border: 1px solid #ffd700;
  `;
  
  if (reason) {
    const reasonDisplay = document.createElement("p");
    reasonDisplay.innerText = `AI Content Pattern Detected: ${reason}`;
    reasonDisplay.style.cssText = `
      font-size: 13px;
      justify-content: center;
      font-style: italic;
      color: #b8860b; /* goldenrod */
      margin: 0 0 6px 0;
      font-weight: 500;
    `;
    feedbackContainer.appendChild(reasonDisplay);
  }
  
  // Buttons container for horizontal layout
  const buttonsRow = document.createElement("div");
  buttonsRow.style.cssText = `
    display: flex;
    justify-content: center;
    gap: 10px;
    width: 100%;
  `;

  const correctBtn = document.createElement("button");
  correctBtn.innerText = "✅ Good catch!";
  correctBtn.style.cssText = `
    padding: 4px 8px;
    border: 1px solid #28a745;
    background: #d4edda;
    color: #155724;
    border-radius: 4px;
    cursor: pointer;
    font-size: 12px;
    flex: 1;
  `;

  const incorrectBtn = document.createElement("button");
  incorrectBtn.innerText = "❌ False positive";
  incorrectBtn.style.cssText = `
    padding: 4px 8px;
    border: 1px solid #dc3545;
    background: #f8d7da;
    color: #721c24;
    border-radius: 4px;
    cursor: pointer;
    font-size: 12px;
    flex: 1;
  `;
  
  correctBtn.addEventListener("click", () => {
    sendFeedback(postElement, true);
    feedbackContainer.remove();
    postElement.style.setProperty('border', '3px solid #28a745', 'important'); // Green border for confirmed
  });
  
  incorrectBtn.addEventListener("click", () => {
    sendFeedback(postElement, false);
    feedbackContainer.remove();
    postElement.style.setProperty('border', 'none', 'important'); // Remove border for false positive
  });
  
  buttonsRow.appendChild(correctBtn);
  buttonsRow.appendChild(incorrectBtn);
  feedbackContainer.appendChild(buttonsRow);
  postElement.appendChild(feedbackContainer);
}

function sendFeedback(postElement, isCorrect) {
  let postId = null;

  // Method 1: Check the post element itself
  const directUrn = postElement.getAttribute('data-urn');
  if (directUrn && directUrn.includes('urn:li:')) {
    postId = directUrn;
  }

  // Method 2: Check for entity URNs
  if (!postId) {
    const entityUrn = postElement.getAttribute('data-entity-urn');
    if (entityUrn && entityUrn.includes('urn:li:')) {
      postId = entityUrn;
    }
  }

  // Method 3: Find URN in link hrefs
  if (!postId) {
    const anchors = postElement.querySelectorAll('a[href*="linkedin.com/feed/update/"]');
    for (const a of anchors) {
      const match = a.href.match(/urn:li:(activity|ugcPost):\d+/);
      if (match) {
        postId = match[0];
        break;
      }
    }
  }

  // Method 4: Extract URN from SDUI componentkey attribute
  if (!postId) {
    const componentKey = postElement.getAttribute('componentkey');
    if (componentKey) {
      const match = componentKey.match(/urn:li:(activity|ugcPost):\d+/);
      if (match) postId = match[0];
    }
  }

  // Fallback
  if (!postId) {
    postId = `urn-unknown`;
  }

  const feedback = {
    postId: postId,
    isCorrect: isCorrect,
    timestamp: new Date().toISOString(),
    version: chrome.runtime.getManifest().version
  };
  
  // Send to Firebase Firestore using REST API
  fetch(`https://firestore.googleapis.com/v1/projects/${CONFIG.firebaseProjectId}/databases/(default)/documents/feedback`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fields: {
        postId: { stringValue: feedback.postId },
        isCorrect: { booleanValue: feedback.isCorrect },
        timestamp: { stringValue: feedback.timestamp },
        version: { stringValue: feedback.version }
      }
    })
  }).then(response => {
    if (response.ok) {
      console.log("Feedback sent successfully!");
    } else {
      console.log("Failed to send feedback");
    }
  }).catch(error => {
    console.log("Error sending feedback:", error);
  });
}

function processComments() {
  const comments = findLinkedInComments();

  comments.forEach((comment) => {
    // Skip if we've already processed this comment
    if (comment.hasAttribute('data-slop-processed')) {
      return;
    }

    // Mark as processed immediately to avoid re-processing
    comment.setAttribute('data-slop-processed', 'true');

    // Extract comment text from the content area
    const contentSection = comment.querySelector('[data-testid="expandable-text-box"]')
      || comment.querySelector('.comments-comment-item__main-content');
    if (!contentSection) {
      return;
    }

    const text = contentSection.innerText;
    const result = SlopSniffer.sniff(text);
    if (result.detected) {
      hideFlagged(comment, "comment", result.reason);
    }
  });
}

function processPosts() {
  const posts = findLinkedInPosts();

  posts.forEach((post) => {
    // Skip if we've already processed this post
    if (post.hasAttribute('data-slop-processed')) {
      return;
    }

    // Mark as processed immediately to avoid re-processing
    post.setAttribute('data-slop-processed', 'true');

    // Skip job postings - users want to see these even if AI-generated
    if (isJobPosting(post)) {
      return;
    }

    // Get post text but exclude comment text to avoid false positives
    // Clone the post, remove comments section, then get text
    const postClone = post.cloneNode(true);
    const commentsSection = postClone.querySelector('.comments-comments-list');
    if (commentsSection) {
      commentsSection.remove();
    }
    const text = postClone.innerText;

    const result = SlopSniffer.sniff(text);
    if (result.detected) {
      hideFlagged(post, "post", result.reason);
    }
  });
}

function processAll() {
  processPosts();
  processComments();
}

// Debounced version that only runs once every 100ms max
const debouncedProcessAll = debounce(processAll, 100);

// More targeted observer - watch for new posts and comments being added
const observer = new MutationObserver((mutations) => {
  // Only process if we actually see new LinkedIn posts or comments being added
  let shouldProcess = false;

  for (const mutation of mutations) {
    if (mutation.type === 'childList') {
      for (const node of mutation.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          // Check if this is a LinkedIn post or contains LinkedIn posts
          if (node.matches && node.matches('[role="listitem"]')) {
            shouldProcess = true;
            break;
          }
          if (node.querySelector && node.querySelector('[role="listitem"]')) {
            shouldProcess = true;
            break;
          }
          // Check if this is a LinkedIn comment or contains LinkedIn comments (SDUI feed)
          if (node.matches && node.matches('[componentkey^="replaceableComment_"][viewtrackingspecs]')) {
            shouldProcess = true;
            break;
          }
          if (node.querySelector && node.querySelector('[componentkey^="replaceableComment_"][viewtrackingspecs]')) {
            shouldProcess = true;
            break;
          }
          // Check if this is a LinkedIn comment or contains LinkedIn comments (legacy Ember)
          if (node.matches && node.matches('article.comments-comment-entity')) {
            shouldProcess = true;
            break;
          }
          if (node.querySelector && node.querySelector('article.comments-comment-entity')) {
            shouldProcess = true;
            break;
          }
        }
      }
      if (shouldProcess) break;
    }
  }

  if (shouldProcess) {
    debouncedProcessAll();
  }
});

function start() {
  // More specific observation target - LinkedIn's main feed container
  const feedContainer = document.querySelector('[role="main"]') || document.querySelector('main') || document.querySelector('#workspace') || document.body;

  observer.observe(feedContainer, {
    childList: true,
    subtree: true,
  });

  // Initial processing when page loads, after a small delay to let LinkedIn finish loading.
  // The content script can run after the load event, so check whether it has already fired.
  if (document.readyState === "complete") {
    setTimeout(processAll, 1000);
  } else {
    window.addEventListener("load", () => {
      setTimeout(processAll, 1000);
    });
  }
}

// Read the display mode before processing anything, so flagged posts are hidden the right way
chrome.storage.sync.get({ displayMode: DEFAULT_DISPLAY_MODE })
  .then((settings) => {
    displayMode = normalizeDisplayMode(settings.displayMode);
  })
  .catch(() => {})
  .finally(start);

// Also process when navigating within LinkedIn (SPA behavior)
let lastUrl = location.href;
new MutationObserver(() => {
  const url = location.href;
  if (url !== lastUrl) {
    lastUrl = url;
    // The badge counts posts hidden on the current page only
    hiddenElements.clear();
    updateBadge();
    // Clear processed flags when navigating to new page
    document.querySelectorAll('[data-slop-processed]').forEach(el => {
      el.removeAttribute('data-slop-processed');
    });
    setTimeout(processAll, 1000);
  }
}).observe(document, { subtree: true, childList: true });
