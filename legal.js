// Fills the organisation name and contact email on the policy pages from config.js.
(function () {
  var c = window.EXPENSES_CONFIG || {};
  var org = String(c.companyName || '').trim().slice(0, 60);
  var legal = String(c.legalName || '').trim().slice(0, 80) || org;
  var mail = String(c.contactEmail || '').trim();
  if (legal) document.querySelectorAll('[data-org]').forEach(function (e) { e.textContent = legal; });
  if (org) {
    document.querySelectorAll('[data-org-short]').forEach(function (e) { e.textContent = org; });
    document.querySelectorAll('[data-app-name]').forEach(function (e) { e.textContent = org + ' expenses'; });
  }
  if (/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(mail)) {
    document.querySelectorAll('[data-contact]').forEach(function (e) { e.textContent = mail; e.setAttribute('href', 'mailto:' + mail); });
  }
})();
