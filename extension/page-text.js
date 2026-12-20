document.documentElement.lang = chrome.i18n.getUILanguage()
for (const node of document.querySelectorAll('[data-text]')) node.textContent = chrome.i18n.getMessage(node.dataset.text)
for (const node of document.querySelectorAll('[data-label]')) node.setAttribute('aria-label', chrome.i18n.getMessage(node.dataset.label))
const text = (key, ...values) => chrome.i18n.getMessage(key, values)
const hostOf = origin => new URL(origin).host
