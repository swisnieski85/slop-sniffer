// popup.js

// Saves the display mode chosen in the toolbar popup. content.js listens for the change.
const DEFAULT_DISPLAY_MODE = "overlay";
const radios = document.querySelectorAll('input[name="displayMode"]');

chrome.storage.sync.get({ displayMode: DEFAULT_DISPLAY_MODE }).then(({ displayMode }) => {
  const selected = [...radios].find((radio) => radio.value === displayMode)
    || [...radios].find((radio) => radio.value === DEFAULT_DISPLAY_MODE);
  selected.checked = true;
});

radios.forEach((radio) => {
  radio.addEventListener("change", () => {
    chrome.storage.sync.set({ displayMode: radio.value });
  });
});
