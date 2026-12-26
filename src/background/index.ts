import { createPongResponse, isPingRequest } from '../shared/messages';

chrome.runtime.onInstalled.addListener(() => {
  // Foundation phase: no persistent state or migrations required yet.
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) {
    return false;
  }

  if (!isPingRequest(message)) {
    return false;
  }

  sendResponse(createPongResponse());
  return false;
});
